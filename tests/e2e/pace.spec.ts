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

const changes = (steps: number[]) => steps.filter((quality, i) => i > 0 && quality !== steps[i - 1]).length;

test('after a short hiccup the full resolution comes back', () => {
  for (const spell of [1, 2, 3]) {
    const steps = qualities((_, frame) => (frame < spell * BATCH ? 60 - 15 * Math.floor(frame / BATCH) : 16.7), 100, 0.3);
    expect(Math.min(...steps), `${spell} slow batches`).toBeCloseTo(0.8 ** spell);
    expect(steps.at(-1), `${spell} slow batches`).toBe(1);
  }
});

test('behind a cap at 30 frames per second it comes back too', () => {
  const steps = qualities((_, frame) => (frame < BATCH ? 60 : 33.3), 100, 0.3);
  expect(Math.min(...steps)).toBeLessThan(0.81);
  expect(steps.at(-1)).toBe(1);
});

test('hiccups again and again: it comes back each time', () => {
  const steps = qualities((_, frame) => (Math.floor(frame / BATCH) % 400 === 0 ? 40 : 16.7), 2000);
  for (const end of [399, 799, 1199, 1599, 1999]) expect(steps[end], `batch ${end}`).toBe(1);
});

test('slow spells every 25 to 83 seconds do not keep the resolution down', () => {
  for (const pause of [30, 60, 100]) {
    for (const spell of [1, 2]) {
      const steps = qualities((quality, frame) => (Math.floor(frame / BATCH) % pause < spell ? 60 * quality ** 2 : 16.7), 2000);
      const rounds = Array.from({ length: Math.floor(steps.length / pause) }, (_, i) => steps.slice(i * pause, (i + 1) * pause));
      for (const [i, round] of rounds.entries()) {
        expect(round.at(-1), `${spell} slow batches, round ${i} of ${pause}`).toBe(1);
      }
    }
  }
});

test('a slow device settles, with ever fewer tries and each of them a single batch', () => {
  for (const [time, best] of [[60, 0.64], [40, 0.8]]) {
    const steps = qualities((quality) => time * quality ** 2, 2000, 0.3);
    const tries = steps.flatMap((quality, i) => (i > 1 && quality > best + 0.01 ? [i] : []));
    expect(tries.length, `${time} ms`).toBeLessThanOrEqual(8);
    expect(changes(steps), `${time} ms`).toBeLessThanOrEqual(2 * tries.length + 2);
    const waits = tries.slice(1).map((at, i) => at - tries[i]);
    for (let i = 1; i < waits.length; i++) expect(waits[i]).toBeGreaterThan(waits[i - 1] * 1.5);
    expect(steps.at(-1)).toBeCloseTo(best);
  }
});

test('a steady cap at 30 frames per second keeps the full resolution for good', () => {
  const steps = qualities(() => 33.3, 2000);
  expect(new Set(steps.slice(1))).toEqual(new Set([1]));
});

test('a device that only bears the full resolution for a while does not swing', () => {
  let warm = 0;
  const steps = qualities((quality) => {
    warm = Math.max(0, warm + (quality > 0.9 ? 1 : -1));
    return warm > 5 * BATCH ? 40 * quality ** 2 : 16.7;
  }, 2000);
  expect(changes(steps)).toBeLessThanOrEqual(20);
});

test('a new size takes back a step up that is still on trial', () => {
  const fill = (gap: number) => Array<number>(BATCH).fill(gap);
  let pace = nextPace(FULL_PACE, fill(40), LOWEST);
  while (!pace.climbed) pace = nextPace(pace, fill(16.7), LOWEST);
  expect(pace.quality).toBe(1);
  expect(withoutTrial(pace).quality).toBeCloseTo(0.8);
});

test('one long frame changes nothing', () => {
  expect(new Set(qualities((_, frame) => (frame === 60 ? 9000 : 16.7)))).toEqual(new Set([1]));
});
