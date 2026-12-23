import { test, expect } from '@playwright/test';
import { FULL_PACE, nextPace, withoutTrial, type Pace } from '../../src/scripts/scene/pace';

const LOWEST = 0.75;
const BATCH = 50;

/** The quality after each batch of frames that take as long as `gap` says for the quality they are drawn in. */
function qualities(gap: (quality: number, frame: number) => number, batches = 12, lowest = LOWEST): number[] {
  let pace: Pace = FULL_PACE;
  return Array.from({ length: batches }, (_, batch) => {
    const gaps = Array.from({ length: BATCH }, (_, i) => gap(pace.quality, batch * BATCH + i));
    pace = nextPace(pace, gaps, lowest);
    return pace.quality;
  });
}

test('steady 16 ms keep the full resolution', () => {
  expect(new Set(qualities(() => 16.7))).toEqual(new Set([1]));
});

test('a cap at 30 frames per second costs one try and then nothing', () => {
  const [tried, ...after] = qualities(() => 33.3);
  expect(tried).toBeCloseTo(0.8);
  expect(new Set(after)).toEqual(new Set([1]));
});

test('a slow device goes down as long as each step makes it faster', () => {
  const steps = qualities((quality) => 60 * quality ** 2, 12, 0.3);
  expect(steps[0]).toBeCloseTo(0.8);
  expect(steps[1]).toBeCloseTo(0.64);
  expect(steps.at(-1)).toBeCloseTo(0.64);
});

test('it never goes below the lowest quality', () => {
  const steps = qualities((quality) => 200 * quality ** 2);
  expect(Math.min(...steps)).toBe(LOWEST);
  expect(steps.at(-1)).toBe(LOWEST);
});

test('a slow device behind a cap keeps the steps that helped', () => {
  const steps = qualities((quality) => Math.max(33.3, 50 * quality ** 2), 12, 0.3);
  expect(steps.at(-1)).toBeCloseTo(0.8);
});

test('after a step without effect it tries again once frames take much longer', () => {
  const steps = qualities((quality, frame) => (frame < 6 * BATCH ? 33.3 : 90 * quality ** 2), 12, 0.3);
  expect(steps[5]).toBe(1);
  expect(steps.at(-1)).toBeLessThan(0.7);
});

test('after a step without effect and a return to short frames, the next slow ones count again', () => {
  const steps = qualities((quality, frame) => {
    if (frame < 4 * BATCH) return 33.3;
    return frame < 6 * BATCH ? 16.7 : 38 * quality ** 2;
  });
  expect(steps[3]).toBe(1);
  expect(steps[5]).toBe(1);
  expect(steps.at(-1)).toBeCloseTo(0.8);
});

test('a trial that is broken off leaves nothing behind, a step that helped stays', () => {
  const slow = (gap: number) => Array<number>(BATCH).fill(gap);
  const trial = nextPace(FULL_PACE, slow(33.3), LOWEST);
  expect(trial.quality).toBeCloseTo(0.8);
  expect(withoutTrial(trial)).toEqual(FULL_PACE);

  const helped = nextPace(nextPace(FULL_PACE, slow(40), LOWEST), slow(25), LOWEST);
  expect(withoutTrial(helped).quality).toBeCloseTo(0.8);
});

test('one long frame changes nothing', () => {
  expect(new Set(qualities((_, frame) => (frame === 60 ? 9000 : 16.7)))).toEqual(new Set([1]));
});
