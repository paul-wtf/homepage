import { test, expect } from '@playwright/test';
import { lightAt, sunTimes, type Light } from '../../src/scripts/scene/daylight';
import type { Weather } from '../../src/scripts/live/status';

const at = (h: number, m = 0) => h * 60 + m;
// The sunrise and sunset the light keyframes are drawn for.
const KEY = { rise: at(7, 24), set: at(16, 42) };
const SHORTEST = { rise: at(8, 20), set: at(15, 50) };
const JUNE = { rise: at(5, 15), set: at(21, 15) };
const DECEMBER = { rise: at(7, 55), set: at(16, 20) };

const weather = (sunrise: string | null, sunset: string | null): Weather => ({
  temp_c: 5, code: 0, is_day: true, wind_kmh: 3, sunrise, sunset, snow_cm: null,
});

const NIGHT = { top: '#11111b', low: '#2b3654', key: '#a9dfe6', keyPower: 2.5, hemi: '#6f80b8', hemiPower: 1.5, stars: 1 };
const DAY = { top: '#33588c', low: '#9fbfd4', key: '#fff0d2', keyPower: 5, hemi: '#a8c0dc', hemiPower: 2.2, stars: 0 };

const channels = (l: Light) =>
  [l.top, l.low, l.key, l.hemi].flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

test.describe('sunTimes', () => {
  const now = new Date('2026-06-21T12:00:00Z');

  test('takes the time of day of sunrise and sunset from the API, also from old data', () => {
    expect(sunTimes(weather('2026-06-21T05:12', '2026-06-21T21:18'), now)).toEqual({ rise: at(5, 12), set: at(21, 18) });
    expect(sunTimes(weather('2026-01-03T07:57', '2026-01-03T16:31'), now)).toEqual({ rise: at(7, 57), set: at(16, 31) });
  });

  test('without usable API values a table per month applies', () => {
    expect(sunTimes(null, now)).toEqual(JUNE);
    expect(sunTimes(weather(null, '2026-06-21T21:18'), now)).toEqual(JUNE);
    expect(sunTimes(weather('soon', 'later'), now)).toEqual(JUNE);
    expect(sunTimes(weather('2026-06-21T00:00', '2026-06-21T00:00'), now)).toEqual(JUNE);
    expect(sunTimes(null, new Date('2026-12-15T12:00:00Z'))).toEqual(DECEMBER);
  });

  test('the months in between get longer and then shorter days', () => {
    const lengths = Array.from({ length: 12 }, (_, month) => {
      const { rise, set } = sunTimes(null, new Date(Date.UTC(2026, month, 15, 12)));
      return set - rise;
    });
    for (let month = 1; month <= 5; month++) expect(lengths[month], `month ${month + 1}`).toBeGreaterThan(lengths[month - 1]);
    for (let month = 6; month <= 11; month++) expect(lengths[month], `month ${month + 1}`).toBeLessThan(lengths[month - 1]);
  });

  test('the month is the one in Berlin, wherever the visitor is', () => {
    const zone = process.env.TZ;
    try {
      for (const tz of ['Pacific/Auckland', 'America/Los_Angeles']) {
        process.env.TZ = tz;
        // 00:30 on 1 December in Berlin
        expect(sunTimes(null, new Date('2026-11-30T23:30:00Z')), tz).toEqual(DECEMBER);
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });
});

test.describe('lightAt', () => {
  test('gives the keyframes and mixes between them in linear light', () => {
    expect(lightAt(0, KEY)).toEqual({ ...NIGHT, sun: null });
    expect(lightAt(at(12), KEY)).toMatchObject(DAY);
    // halfway between the last night keyframe at 6:36 and dawn at 8:00
    const half = lightAt(at(7, 18), KEY);
    expect(half).toMatchObject({ top: '#292647', low: '#b27e75', key: '#dad3c6', hemi: '#8784b8' });
    expect(half.keyPower).toBeCloseTo(2.95);
    expect(half.hemiPower).toBeCloseTo(1.55);
    expect(half.stars).toBeCloseTo(0.575);
  });

  test('dawn and dusk last as long as in the keyframes, however long the day is', () => {
    const colours = (minutes: number, sun: typeof KEY) => ({ ...lightAt(minutes, sun), sun: null });
    for (const sun of [JUNE, DECEMBER, SHORTEST]) {
      for (let m = -120; m <= 180; m += 6) {
        expect(colours(sun.rise + m, sun), `sunrise ${m}`).toEqual(colours(KEY.rise + m, KEY));
        expect(colours(sun.set - m, sun), `sunset ${-m}`).toEqual(colours(KEY.set - m, KEY));
      }
    }
  });

  test('noon is full day in June and in December, and a June sky stays blue until the evening', () => {
    for (const sun of [JUNE, DECEMBER, SHORTEST]) expect(lightAt(at(12), sun)).toMatchObject(DAY);
    for (const hour of [8, 10, 14, 16, 18]) expect(lightAt(at(hour), JUNE), `${hour}:00`).toMatchObject(DAY);
  });

  test('21:00 in June is not night', () => {
    const light = lightAt(at(21), JUNE);
    expect(light.stars).toBeLessThan(0.5);
    expect(light.low).not.toBe(NIGHT.low);
    expect(light.sun).not.toBeNull();
  });

  test('midnight is night with all stars', () => {
    for (const sun of [JUNE, DECEMBER]) expect(lightAt(0, sun)).toEqual({ ...NIGHT, sun: null });
  });

  test('changes without a jump through the whole day and over midnight', () => {
    for (const sun of [JUNE, DECEMBER, SHORTEST]) {
      for (let m = 0; m < 1440; m++) {
        const a = lightAt(m, sun);
        const b = lightAt((m + 1) % 1440, sun);
        const after = channels(b);
        const step = Math.max(...channels(a).map((c, i) => Math.abs(c - after[i])));
        // A mix in linear light climbs fastest out of the dark; a jump between keyframes would be far larger.
        expect(step, `minute ${m}`).toBeLessThanOrEqual(16);
        expect(Math.abs(a.keyPower - b.keyPower), `minute ${m}`).toBeLessThan(0.1);
        expect(Math.abs(a.stars - b.stars), `minute ${m}`).toBeLessThan(0.05);
      }
    }
  });

  test('sun runs from 0 at sunrise to 1 at sunset and is null at night', () => {
    expect(lightAt(JUNE.rise, JUNE).sun).toBe(0);
    expect(lightAt((JUNE.rise + JUNE.set) / 2, JUNE).sun).toBe(0.5);
    expect(lightAt(JUNE.set, JUNE).sun).toBe(1);
    expect(lightAt(JUNE.rise - 1, JUNE).sun).toBeNull();
    expect(lightAt(JUNE.set + 1, JUNE).sun).toBeNull();
  });
});
