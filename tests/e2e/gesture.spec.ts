import { test, expect } from '@playwright/test';
import { parseHash } from '../../src/scripts/site/anchors';
import { createGesture, type WheelSample } from '../../src/scripts/site/gesture';
import { positionAt } from '../../src/scripts/site/navigator';

type Answer = ReturnType<ReturnType<typeof createGesture>['feed']>;

const FRAME = 16;
const RISE = [4, 11, 24, 40, 53, 60];

/** Deltas as a touchpad sends them: a push up to `peak`, then a rest that fades over `fade` ms. */
function swipe(start: number, { peak = 60, fade = 900 } = {}): WheelSample[] {
  const rise = RISE.map((v) => (v / 60) * peak);
  const steps = Math.round(fade / FRAME);
  const rest = Array.from({ length: steps }, (_, i) => peak * (1 - (i + 1) / (steps + 1)) ** 2);
  return [...rise, ...rest].map((delta, i) => ({ delta, time: start + i * FRAME, canScroll: false }));
}

/** What arrives after the page was busy: `count` events as one, with the sum of their deltas and the last time. */
function merged(samples: WheelSample[], at: number, count: number): WheelSample[] {
  const late = samples.slice(at, at + count);
  const delta = late.reduce((sum, s) => sum + s.delta, 0);
  return [...samples.slice(0, at), { ...late.at(-1)!, delta }, ...samples.slice(at + count)];
}

function answers(samples: WheelSample[]): Answer[] {
  const gesture = createGesture();
  return samples.map((s) => gesture.feed(s));
}

const steps = (samples: WheelSample[]) => answers(samples).filter((a) => a === 1 || a === -1);
const notches = (count: number, gap: number, delta = 100): WheelSample[] =>
  Array.from({ length: count }, (_, i) => ({ delta, time: 5000 + i * gap, canScroll: false }));

test.describe('wheel gesture', () => {
  test('one notch is one step, in its direction', () => {
    expect(answers(notches(1, 0))).toEqual([1]);
    expect(answers(notches(1, 0, -100))).toEqual([-1]);
    expect(answers([{ delta: 100, time: 0, canScroll: false }])).toEqual([1]);
  });

  test('notches with a pause between them are a step each', () => {
    expect(answers(notches(7, 800))).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  test('a quick turn of the wheel is one step', () => {
    expect(steps(notches(5, 60))).toEqual([1]);
  });

  test('a wheel that keeps turning goes on place by place', () => {
    expect(steps(notches(22, 100))).toEqual([1, 1, 1, 1]);
  });

  for (const peak of [30, 60, 300]) {
    test(`a touchpad swipe up to ${peak}px is one step however long it fades`, () => {
      expect(steps(swipe(0, { peak }))).toEqual([1]);
      expect(steps(swipe(0, { peak, fade: 1600 }))).toEqual([1]);
      expect(steps(swipe(0, { peak: -peak }))).toEqual([-1]);
    });
  }

  for (const peak of [30, 60, 150, 300]) {
    test(`a swipe up to ${peak}px stays one step when the page drops frames`, () => {
      for (const fade of [900, 1200, 1600]) {
        const whole = swipe(0, { peak, fade });
        for (const count of [2, 3, 6]) {
          for (const at of whole.keys()) {
            expect(steps(merged(whole, at, count)), `${fade} ms, ${count} merged at ${at}`).toEqual([1]);
          }
          for (let gap = 1; gap <= 12; gap++) {
            let often = whole;
            for (let at = 0; at < often.length; at += gap) often = merged(often, at, count);
            expect(steps(often), `${fade} ms, ${count} merged after every ${gap - 1}`).toEqual([1]);
          }
        }
      }
    });
  }

  test('a swipe whose events come unevenly is one step', () => {
    for (const peak of [60, 150, 300]) {
      const uneven = (ms: number) =>
        swipe(0, { peak, fade: 1600 }).map((s, i) => ({ ...s, time: s.time + ms * [0, 1, -0.7, 0.7, -1][i % 5] }));
      expect(steps(uneven(5))).toEqual([1]);
      const slightly = uneven(2);
      for (const at of slightly.keys()) expect(steps(merged(slightly, at, 2)), `${peak}px, merged at ${at}`).toEqual([1]);
    }
  });

  test('a second push is a second step when the page drops a frame', () => {
    const both = [...swipe(0).filter((s) => s.time < 750), ...swipe(750)];
    for (const at of both.keys()) expect(steps(merged(both, at, 2)), `merged at ${at}`).toEqual([1, 1]);
  });

  test('a slow swipe without any jump in it is one step', () => {
    const slow = Array.from({ length: 60 }, (_, i) => ({
      delta: 2 + Math.min(i, 59 - i) * 0.4,
      time: i * FRAME,
      canScroll: false,
    }));
    expect(steps(slow)).toEqual([1]);
  });

  test('a touch of the pad that hardly moves is no step', () => {
    expect(steps([1, 3, 4, 3, 2].map((delta, i) => ({ delta, time: i * FRAME, canScroll: false })))).toEqual([]);
  });

  test('a second push while the first one fades is a second step', () => {
    const first = swipe(0).filter((s) => s.time < 750);
    expect(steps([...first, ...swipe(750)])).toEqual([1, 1]);
    expect(steps([...first, ...swipe(750, { peak: -60 })])).toEqual([1, -1]);
  });

  test('a window with more to show scrolls first', () => {
    const inside = notches(4, 200).map((s) => ({ ...s, canScroll: true }));
    expect(answers(inside)).toEqual(['inside', 'inside', 'inside', 'inside']);
  });

  test('the rest of the push that ended the window is ignored, a new notch goes on', () => {
    const push = swipe(0).map((s) => ({ ...s, canScroll: s.time < 200 }));
    const gesture = createGesture();
    const got = push.map((s) => gesture.feed(s));
    expect(new Set(got.filter((_, i) => push[i].canScroll))).toEqual(new Set(['inside']));
    expect(new Set(got.filter((_, i) => !push[i].canScroll))).toEqual(new Set(['ignore']));
    expect(gesture.feed({ delta: 100, time: push.at(-1)!.time + 300, canScroll: false })).toBe(1);
  });

  test('a notch right after the window reached its end is ignored, one 300 ms later is not', () => {
    const at = (time: number, canScroll = false) => ({ delta: 100, time, canScroll });
    expect(answers([at(0, true), at(200)])).toEqual(['inside', 'ignore']);
    expect(answers([at(0, true), at(300)])).toEqual(['inside', 1]);
  });
});

test.describe('parseHash', () => {
  for (const [hash, target] of [
    ['#top', { place: 0 }],
    ['#start', { place: 0 }],
    ['#about', { place: 1 }],
    ['#projects', { place: 2 }],
    ['#projects/tidalwave', { place: 2, project: 'tidalwave' }],
    ['#projects/Luna-Plugins', { place: 2, project: 'luna-plugins' }],
    ['#projects/nope', { place: 2 }],
    ['#setup', { place: 3 }],
    ['#tools', { place: 3, pane: 'tools' }],
    ['#hardware', { place: 3, pane: 'hardware' }],
    ['#sidefacts', { place: 4 }],
    ['#car', { place: 4, pane: 'car' }],
    ['#pax', { place: 4, pane: 'pax' }],
    ['#cats', { place: 4, pane: 'cats' }],
    ['#music', { place: 4, pane: 'music' }],
    ['#homelab', { place: 5 }],
    ['#contact', { place: 6 }],
    ['#til', { place: 1, text: 'til' }],
    ['#changelog', { place: 3, pane: 'tools', text: 'changelog' }],
    ['#%63ontact', { place: 6 }],
  ] as const) {
    test(`${hash} is known`, () => expect(parseHash(hash)).toEqual(target));
  }

  for (const hash of ['', '#', '#nope', '#keys', '#about/tidalwave', '#constructor', '#%', '#%E0%A4%A', '#/about']) {
    test(`"${hash}" leads nowhere`, () => expect(parseHash(hash)).toBeNull());
  }
});

test.describe('positionAt', () => {
  const tops = [0, 400, 1000, 1200];

  test('is the number of the place at its top', () => {
    expect(tops.map((top) => positionAt(top, tops))).toEqual([0, 1, 2, 3]);
  });

  test('runs evenly between two places, whatever their height', () => {
    expect(positionAt(200, tops)).toBe(0.5);
    expect(positionAt(550, tops)).toBe(1.25);
    expect(positionAt(1150, tops)).toBe(2.75);
  });

  test('stays at the ends before the first and after the last place', () => {
    expect(positionAt(-80, tops)).toBe(0);
    expect(positionAt(2000, tops)).toBe(3);
    expect(positionAt(10, [30, 400])).toBe(0);
  });
});
