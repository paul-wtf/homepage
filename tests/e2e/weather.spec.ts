import { test, expect } from '@playwright/test';
import { createAir } from '../../src/scripts/scene/air';
import { height } from '../../src/scripts/scene/kit';
import { sceneValues, type SceneValues } from '../../src/scripts/scene/mapping';
import { createLightning, landing } from '../../src/scripts/scene/weather';
import { PREVIEW_PRESETS } from '../../src/scripts/wallpaper/scene';

const FRAME = 1 / 60;

test.describe('lightning', () => {
  /** The light of every frame of so many seconds of storm. */
  function watch(random: () => number, seconds: number): number[] {
    const lightning = createLightning(random);
    return Array.from({ length: Math.round(seconds / FRAME) }, () => lightning.next(FRAME, true));
  }
  /** When the light starts to rise, in seconds. */
  const flashes = (light: number[]) =>
    light.flatMap((v, i) => (v > (light[i - 1] ?? 0) && (light[i - 1] ?? 0) <= (light[i - 2] ?? 0) ? [i * FRAME] : []));

  for (const [name, random] of [
    ['the shortest pauses', () => 0],
    ['the longest pauses', () => 0.999],
    ['pauses by chance', Math.random],
  ] as const) {
    test(`flashes at most once in four seconds, with ${name}`, () => {
      const light = watch(random, 600);
      const starts = flashes(light);
      expect(starts.length).toBeGreaterThan(20);
      expect(starts[0]).toBeGreaterThan(1);
      starts.slice(1).forEach((at, i) => expect(at - starts[i]).toBeGreaterThan(4));
      expect(Math.max(...light)).toBeLessThanOrEqual(1);
      expect(Math.min(...light)).toBe(0);
    });
  }

  test('comes and goes softly', () => {
    const light = watch(() => 0.5, 60);
    const steps = light.slice(1).map((v, i) => Math.abs(v - light[i]));
    expect(Math.max(...steps)).toBeLessThan(0.25);
  });

  test('stays away without a storm, and does not come at once with one', () => {
    const lightning = createLightning(() => 0);
    for (let i = 0; i < 6000; i++) expect(lightning.next(FRAME, false)).toBe(0);
    for (let i = 0; i < 60; i++) expect(lightning.next(FRAME, true)).toBe(0);
  });
});

test.describe('the air', () => {
  const of = (name: string): SceneValues => sceneValues(null, [], new Date(), { scene: PREVIEW_PRESETS[name] });

  test('starts with the first weather it gets', () => {
    const air = createAir();
    air.aim(of('heavy-snow'));
    expect(air.step(0)).toBe(true);
    expect(air.now).toMatchObject({ clouds: 1, snow: 1, rain: 0, fog: 0, ground: 1, day: 0 });
  });

  test('blends from one weather to the next and then rests', () => {
    const air = createAir();
    air.aim(of('day'));
    air.step(1);
    expect(air.step(1)).toBe(false);
    air.aim(of('storm'));
    let before = { ...air.now };
    let steps = 0;
    while (air.step(0.05)) {
      const { rain, clouds, day, hemiPower } = air.now;
      expect(rain).toBeGreaterThanOrEqual(before.rain);
      expect(clouds).toBeGreaterThanOrEqual(before.clouds);
      expect(day).toBeLessThanOrEqual(before.day);
      expect(hemiPower).toBeLessThanOrEqual(before.hemiPower);
      expect(rain - before.rain).toBeLessThan(0.06);
      before = { ...air.now };
      steps++;
    }
    expect(steps).toBeGreaterThan(50);
    expect(steps).toBeLessThan(200);
    expect(air.now).toMatchObject({ rain: 1, clouds: 1, storm: 1, day: 0 });
  });

  test('changes at once with a full step', () => {
    const air = createAir();
    air.aim(of('day'));
    air.step(1);
    air.aim(of('fog'));
    air.step(1);
    expect(air.now).toMatchObject({ fog: 1, clouds: 1, day: 1 });
    expect(air.step(1)).toBe(false);
  });

  test('keeps the sun where it was when the night comes', () => {
    const air = createAir();
    air.aim(of('golden'));
    air.step(1);
    const { sun } = air.now;
    expect(sun).toBeGreaterThan(0.8);
    air.aim(of('night'));
    air.step(0.5);
    expect(air.now.sun).toBe(sun);
    air.aim(of('day'));
    air.step(1);
    expect(air.now.sun).toBeCloseTo(0.5, 1);
  });
});

test.describe('what falls', () => {
  test('ends on the ground', () => {
    for (const [x, z] of [[0, -20], [-60, -40], [100, -5]]) expect(landing(x, z)).toBeCloseTo(height(x, z));
  });

  test('ends on the roofs of the open buildings', () => {
    for (const x of [33, 40, 47]) for (const z of [-9, -5, -1.5]) expect(landing(x, z), `workshop ${x} ${z}`).toBeGreaterThan(7);
    for (const x of [62, 68, 74]) expect(landing(x, -11), `barn ${x}`).toBeGreaterThan(5);
  });

  test('ends in front of the cut before it would cover the earth', () => {
    // Height and distance of the camera at the places above the ground.
    for (const [y, z] of [[25, 98], [9, 33], [14, 51], [8, 26], [5.5, 25]]) {
      for (const front of [1, 5, 10, 14]) {
        const seen = y + ((landing(0, front) - y) * z) / (z - front);
        expect(seen, `${front} in front, from ${z}`).toBeGreaterThan(0);
      }
    }
  });
});
