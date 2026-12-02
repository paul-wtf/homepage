import { test, expect } from '@playwright/test';
import { parseMoonPhase, sceneFor } from '../../src/scripts/wallpaper/scene';

const at = (code: number, is_day = true) => sceneFor({ code, is_day });

test.describe('sceneFor', () => {
  test('no weather, no scene', () => {
    expect(sceneFor(null)).toBeNull();
  });

  test('sky follows is_day and clear night shows stars', () => {
    expect(at(0, true)).toEqual({
      sky: 'day', weather: 'clear', intensity: 0, dim: false, light: null, storm: false, stars: false,
    });
    expect(at(0, false)).toEqual({
      sky: 'night', weather: 'clear', intensity: 0, dim: false, light: null, storm: false, stars: true,
    });
  });

  test('clouds dim the sun or moon from overcast on and hide stars', () => {
    expect(at(1)?.dim).toBe(false);
    expect(at(2)?.dim).toBe(false);
    expect(at(3)).toEqual({
      sky: 'day', weather: 'clear', intensity: 0, dim: true, light: null, storm: false, stars: false,
    });
    expect(at(3, false)?.stars).toBe(false);
  });

  test('fog', () => {
    for (const code of [45, 48]) {
      expect(at(code)).toEqual({
        sky: 'day', weather: 'fog', intensity: 0, dim: true, light: null, storm: false, stars: false,
      });
    }
  });

  test('rain in three strengths and thunderstorms set storm', () => {
    for (const code of [51, 53, 56]) {
      expect(at(code), String(code)).toMatchObject({ weather: 'rain', intensity: 1, storm: false });
    }
    for (const code of [55, 57, 61, 63, 66, 80, 81]) {
      expect(at(code), String(code)).toMatchObject({ weather: 'rain', intensity: 2, storm: false });
    }
    expect(at(95)).toMatchObject({ weather: 'rain', intensity: 2, storm: true });
    for (const code of [65, 67, 82]) {
      expect(at(code), String(code)).toMatchObject({ weather: 'rain', intensity: 3, storm: false });
    }
    for (const code of [96, 99]) {
      expect(at(code), String(code)).toMatchObject({ weather: 'rain', intensity: 3, storm: true });
    }
  });

  test('snow in three strengths', () => {
    for (const code of [71, 77]) expect(at(code), String(code)).toMatchObject({ weather: 'snow', intensity: 1 });
    for (const code of [73, 85]) expect(at(code), String(code)).toMatchObject({ weather: 'snow', intensity: 2 });
    for (const code of [75, 86]) expect(at(code), String(code)).toMatchObject({ weather: 'snow', intensity: 3 });
  });

  test('golden hour and twilight follow sunrise and sunset windows', () => {
    const sun = { sunrise: '2026-10-27T06:51', sunset: '2026-10-27T16:59' };
    // 2026-10-27 is CET (UTC+1): 16:30 CET = 15:30 UTC (within 45m before sunset)
    expect(sceneFor({ code: 0, is_day: true, ...sun }, new Date('2026-10-27T15:30:00Z'))?.light).toBe('golden');
    // 12:00 CET = 11:00 UTC (midday)
    expect(sceneFor({ code: 0, is_day: true, ...sun }, new Date('2026-10-27T11:00:00Z'))?.light).toBeNull();
    // 17:20 CET = 16:20 UTC (within 45m after sunset)
    expect(sceneFor({ code: 0, is_day: false, ...sun }, new Date('2026-10-27T16:20:00Z'))?.light).toBe('twilight');
    // 22:00 CET = 21:00 UTC (deep night)
    expect(sceneFor({ code: 0, is_day: false, ...sun }, new Date('2026-10-27T21:00:00Z'))?.light).toBeNull();
  });

  test('an unknown code is clear weather', () => {
    expect(at(42, false)).toEqual({
      sky: 'night', weather: 'clear', intensity: 0, dim: true, light: null, storm: false, stars: false,
    });
  });

  test('parseMoonPhase parses named phases and numbers', () => {
    expect(parseMoonPhase('new')).toBe(0);
    expect(parseMoonPhase('full')).toBe(0.5);
    expect(parseMoonPhase('0.25')).toBe(0.25);
    expect(parseMoonPhase('1.5')).toBeNull();
    expect(parseMoonPhase('nope')).toBeNull();
  });
});
