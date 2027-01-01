import { test, expect } from '@playwright/test';
import { sceneValues } from '../../src/scripts/scene/mapping';
import { moonPhase } from '../../src/scripts/wallpaper/moon';
import { PREVIEW_PRESETS } from '../../src/scripts/wallpaper/scene';
import type { Cluster, ClusterNode, Status, Weather } from '../../src/scripts/live/status';

const NOON = new Date('2026-06-21T10:00:00Z');
const MIDNIGHT = new Date('2026-12-21T23:00:00Z');

const status = (part: Partial<Status>): Status => ({
  music: null, server: null, weather: null, projects: null, week: null, cluster: null, generated_at: '', ...part,
});

const weather = (part: Partial<Weather>): Status =>
  status({
    weather: { temp_c: 5, code: 0, is_day: true, wind_kmh: 3, sunrise: null, sunset: null, snow_cm: null, ...part },
  });

const server = (cpu_pct: number): Status =>
  status({ server: { load1: 0, cpu_pct, mem_pct: 0, uptime_s: 0, cpu_history: [] } });

const node = (part: Partial<ClusterNode>): ClusterNode => ({
  name: 'node-1', ready: true, uptime_s: null, storage_used: null, storage_total: null, ...part,
});

const cluster = (nodes: ClusterNode[]): Status =>
  status({ cluster: { nodes } as Cluster });

const values = (s: Status | null, now = NOON) => sceneValues(s, [], now, null);

const CLEAR = { clouds: 0, fog: false, rain: 0, snow: 0, storm: false };

test.describe('sceneValues light', () => {
  test('follows the clock in Berlin, wherever the visitor is', () => {
    const zone = process.env.TZ;
    try {
      process.env.TZ = 'America/Los_Angeles';
      // 12:00 and 21:00 in Berlin
      expect(values(null, NOON).light).toMatchObject({ top: '#33588c', stars: 0 });
      expect(values(null, new Date('2026-06-21T19:00:00Z')).light.stars).toBeLessThan(0.5);
      expect(values(null, MIDNIGHT).light).toMatchObject({ top: '#11111b', stars: 1, sun: null });
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  test('takes sunrise and sunset from the weather', () => {
    const early = weather({ sunrise: '2026-06-21T06:00', sunset: '2026-06-21T12:00' });
    expect(values(early, NOON).light.sun).toBe(1);
  });

  test('holds on the days the clocks change', () => {
    // 02:30 summer time and, an hour later, 02:30 winter time
    expect(values(null, new Date('2026-10-25T00:30:00Z')).light).toEqual(values(null, new Date('2026-10-25T01:30:00Z')).light);
    expect(values(null, new Date('2026-10-25T11:00:00Z')).light).toMatchObject({ top: '#33588c', stars: 0 });
    // 01:59 jumps to 03:00
    for (const time of ['2026-03-29T00:59:00Z', '2026-03-29T01:00:00Z']) {
      expect(values(null, new Date(time)).light, time).toMatchObject({ stars: 1, sun: null });
    }
  });
});

test.describe('sceneValues sky', () => {
  test('is clear without weather', () => {
    expect(values(null).sky).toEqual(CLEAR);
  });

  test('follows the weather code', () => {
    const cases: [number, Partial<typeof CLEAR>][] = [
      [0, {}],
      [3, { clouds: 1 }],
      [45, { clouds: 1, fog: true }],
      [63, { clouds: 1, rain: 2 }],
      [75, { clouds: 1, snow: 3 }],
      [96, { clouds: 1, rain: 3, storm: true }],
    ];
    for (const [code, sky] of cases) expect(values(weather({ code })).sky, String(code)).toEqual({ ...CLEAR, ...sky });
  });

  test('clouds hide the stars', () => {
    expect(values(weather({ code: 0 }), MIDNIGHT).light.stars).toBe(1);
    expect(values(weather({ code: 3 }), MIDNIGHT).light.stars).toBe(0);
  });
});

test.describe('sceneValues ground', () => {
  test('has snow from one centimetre of depth on', () => {
    expect(values(weather({ snow_cm: 1 })).ground).toBe(true);
    expect(values(weather({ snow_cm: 12, code: 0 })).ground).toBe(true);
    expect(values(weather({ snow_cm: 0.9 })).ground).toBe(false);
    expect(values(weather({ snow_cm: 0, code: 75 })).ground).toBe(false);
  });

  test('without a depth has snow only while it is snowing', () => {
    expect(values(weather({ snow_cm: null, code: 71 })).ground).toBe(true);
    expect(values(weather({ snow_cm: null, code: 63 })).ground).toBe(false);
    expect(values(null).ground).toBe(false);
  });
});

test.describe('sceneValues server and cluster', () => {
  test('load is the CPU share, with a slow pulse without data', () => {
    expect(values(server(40)).load).toBe(0.4);
    expect(values(server(250)).load).toBe(1);
    expect(values(server(-5)).load).toBe(0);
    expect(values(status({})).load).toBe(0.15);
    expect(values(null).load).toBe(0.15);
  });

  test('without nodes there are three racks without labels', () => {
    const blank = { name: null, share: null, ready: true };
    for (const s of [null, status({}), cluster([])]) expect(values(s).racks).toEqual([blank, blank, blank]);
  });

  test('has one rack per node with its share of used storage', () => {
    const racks = values(
      cluster([
        node({ name: 'node-1', storage_used: 25, storage_total: 100 }),
        node({ name: 'node-2', ready: false }),
        node({ name: 'node-3', ready: null, storage_used: 5, storage_total: 0 }),
        node({ name: 'node-4', storage_used: 120, storage_total: 100 }),
      ]),
    ).racks;
    expect(racks).toEqual([
      { name: 'node-1', share: 0.25, ready: true },
      { name: 'node-2', share: null, ready: false },
      { name: 'node-3', share: null, ready: true },
      { name: 'node-4', share: 1, ready: true },
    ]);
  });
});

test.describe('sceneValues houses', () => {
  const projects = [
    { name: 'alpha', live: true },
    { name: 'beta', live: true },
    { name: 'gamma', live: false },
  ];
  const houses = (s: Status | null) => sceneValues(s, projects, NOON, null).houses;

  test('a house with a site is dark only when the site is down', () => {
    expect(houses(null)).toEqual({ alpha: 'lit', beta: 'lit', gamma: 'faint' });
    expect(houses(status({ projects: { alpha: 'up' } }))).toEqual({ alpha: 'lit', beta: 'lit', gamma: 'faint' });
    expect(houses(status({ projects: { beta: 'down', gamma: 'down' } }))).toEqual({
      alpha: 'lit', beta: 'dark', gamma: 'faint',
    });
  });
});

test.describe('sceneValues preview', () => {
  const real = weather({ code: 96, snow_cm: 12 });

  const expected: Record<string, { sky: Partial<typeof CLEAR>; top: string; low: string; stars: number; ground?: true }> = {
    day: { sky: {}, top: '#33588c', low: '#9fbfd4', stars: 0 },
    golden: { sky: {}, top: '#312a58', low: '#ee9474', stars: 0.1 },
    twilight: { sky: {}, top: '#15152a', low: '#46395c', stars: 0.8 },
    night: { sky: {}, top: '#11111b', low: '#2b3654', stars: 1 },
    overcast: { sky: { clouds: 1 }, top: '#33588c', low: '#9fbfd4', stars: 0 },
    fog: { sky: { clouds: 1, fog: true }, top: '#33588c', low: '#9fbfd4', stars: 0 },
    rain: { sky: { clouds: 1, rain: 2 }, top: '#33588c', low: '#9fbfd4', stars: 0 },
    'heavy-rain': { sky: { clouds: 1, rain: 3 }, top: '#11111b', low: '#2b3654', stars: 0 },
    snow: { sky: { clouds: 1, snow: 2 }, top: '#11111b', low: '#2b3654', stars: 0, ground: true },
    'heavy-snow': { sky: { clouds: 1, snow: 3 }, top: '#11111b', low: '#2b3654', stars: 0, ground: true },
    storm: { sky: { clouds: 1, rain: 3, storm: true }, top: '#11111b', low: '#2b3654', stars: 0 },
  };

  test('covers every preset', () => {
    expect(Object.keys(expected).sort()).toEqual(Object.keys(PREVIEW_PRESETS).sort());
  });

  for (const [name, scene] of Object.entries(PREVIEW_PRESETS)) {
    test(`${name} looks the same at any time and in any weather`, () => {
      const { sky, top, low, stars, ground = false } = expected[name];
      for (const now of [NOON, MIDNIGHT]) {
        const v = sceneValues(real, [], now, { scene });
        expect(v.sky).toEqual({ ...CLEAR, ...sky });
        expect(v.light).toMatchObject({ top, low });
        expect(v.light.stars).toBeCloseTo(stars);
        expect(v.ground).toBe(ground);
      }
    });
  }

  test('the preview moon wins over the date', () => {
    const scene = PREVIEW_PRESETS.night;
    expect(sceneValues(null, [], NOON, null).moon).toBe(moonPhase(NOON));
    expect(sceneValues(null, [], NOON, { scene }).moon).toBe(moonPhase(NOON));
    expect(sceneValues(null, [], NOON, { scene, moon: 0 }).moon).toBe(0);
  });
});

test.describe('sceneValues grade', () => {
  const projects = [{ name: 'alpha', live: true }];
  const preset = (name: keyof typeof PREVIEW_PRESETS, grade: 0 | 1) =>
    sceneValues(null, [], NOON, { scene: PREVIEW_PRESETS[name] }, grade);

  test('is 0 unless asked for', () => {
    const v = values(null);
    expect(v.grade).toBe(0);
    expect(v).toEqual(sceneValues(null, [], NOON, null, 0));
  });

  test('1 changes the light and leaves sky, racks and houses alone', () => {
    const s = weather({ code: 63 });
    const color = sceneValues(s, projects, NOON, null, 0);
    const grey = sceneValues(s, projects, NOON, null, 1);
    expect(grey.grade).toBe(1);
    expect(grey.light).toMatchObject({ top: '#3c3c3c' });
    for (const part of ['sky', 'racks', 'houses'] as const) expect(grey[part], part).toEqual(color[part]);
  });

  test('also holds for the presets', () => {
    expect(preset('night', 1).light).toMatchObject({ top: '#050505' });
    expect(preset('golden', 1).light).toMatchObject({ low: '#6e4a36' });
    expect(preset('golden', 0).light).toMatchObject({ low: '#ee9474' });
  });
});
