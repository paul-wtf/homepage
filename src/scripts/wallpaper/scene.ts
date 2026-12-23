export type Light = 'golden' | 'twilight';

export interface Scene {
  sky: 'day' | 'night';
  weather: 'clear' | 'fog' | 'rain' | 'snow';
  intensity: 0 | 1 | 2 | 3;
  dim: boolean;
  light: Light | null;
  storm: boolean;
  stars: boolean;
}

export interface WallpaperPreview {
  scene: Scene;
  moon?: number;
}

export const WALLPAPER_PREVIEW_EVENT = 'paulwtf:wallpaper-preview';

const FOG = [45, 48];
const RAIN: number[][] = [[51, 53, 56], [55, 57, 61, 63, 66, 80, 81, 95], [65, 67, 82, 96, 99]];
const SNOW: number[][] = [[71, 77], [73, 85], [75, 86]];
const STORM = [95, 96, 99];
const OVERCAST = 3;
const TWILIGHT_WINDOW_MIN = 45;

const level = (groups: number[][], code: number) =>
  (groups.findIndex((codes) => codes.includes(code)) + 1) as Scene['intensity'];

export function minutesOfDay(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function berlinMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const min = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h * 60 + min;
}

function lightFor(
  isDay: boolean,
  sunrise: string | null | undefined,
  sunset: string | null | undefined,
  now?: Date
): Light | null {
  if (!now) return null;
  const rise = minutesOfDay(sunrise);
  const set = minutesOfDay(sunset);
  if (rise === null || set === null) return null;
  const cur = berlinMinutes(now);
  if (isDay) {
    if ((cur >= rise && cur - rise <= TWILIGHT_WINDOW_MIN) || (cur <= set && set - cur <= TWILIGHT_WINDOW_MIN)) {
      return 'golden';
    }
    return null;
  }
  if ((cur < rise && rise - cur <= TWILIGHT_WINDOW_MIN) || (cur > set && cur - set <= TWILIGHT_WINDOW_MIN)) {
    return 'twilight';
  }
  return null;
}

export function sceneFor(
  weather: { code: number; is_day: boolean; sunrise?: string | null; sunset?: string | null } | null,
  now?: Date
): Scene | null {
  if (!weather) return null;
  const { code } = weather;
  const rain = level(RAIN, code);
  const snow = level(SNOW, code);
  const kind: Scene['weather'] = FOG.includes(code) ? 'fog' : rain ? 'rain' : snow ? 'snow' : 'clear';
  const dim = code >= OVERCAST;
  const sky: Scene['sky'] = weather.is_day ? 'day' : 'night';
  const light = lightFor(weather.is_day, weather.sunrise, weather.sunset, now);
  return {
    sky,
    weather: kind,
    intensity: rain || snow,
    dim,
    light,
    storm: STORM.includes(code),
    stars: sky === 'night' && kind === 'clear' && !dim,
  };
}

export const PREVIEW_PRESETS: Record<string, Scene> = {
  day: { sky: 'day', weather: 'clear', intensity: 0, dim: false, light: null, storm: false, stars: false },
  golden: { sky: 'day', weather: 'clear', intensity: 0, dim: false, light: 'golden', storm: false, stars: false },
  twilight: { sky: 'night', weather: 'clear', intensity: 0, dim: false, light: 'twilight', storm: false, stars: true },
  night: { sky: 'night', weather: 'clear', intensity: 0, dim: false, light: null, storm: false, stars: true },
  overcast: { sky: 'day', weather: 'clear', intensity: 0, dim: true, light: null, storm: false, stars: false },
  fog: { sky: 'day', weather: 'fog', intensity: 0, dim: true, light: null, storm: false, stars: false },
  rain: { sky: 'day', weather: 'rain', intensity: 2, dim: true, light: null, storm: false, stars: false },
  'heavy-rain': { sky: 'night', weather: 'rain', intensity: 3, dim: true, light: null, storm: false, stars: false },
  snow: { sky: 'night', weather: 'snow', intensity: 2, dim: true, light: null, storm: false, stars: false },
  'heavy-snow': { sky: 'night', weather: 'snow', intensity: 3, dim: true, light: null, storm: false, stars: false },
  storm: { sky: 'night', weather: 'rain', intensity: 3, dim: true, light: null, storm: true, stars: false },
};

export const PREVIEW_SCENES = [...Object.keys(PREVIEW_PRESETS), 'off'] as const;

const NAMED_MOONS: Record<string, number> = {
  new: 0,
  crescent: 0.125,
  first: 0.25,
  quarter: 0.25,
  gibbous: 0.375,
  full: 0.5,
  last: 0.75,
};

export function parseMoonPhase(raw: string): number | null {
  const key = raw.toLowerCase();
  if (key in NAMED_MOONS) return NAMED_MOONS[key];
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1) return null;
  return n;
}

export function setWallpaperPreview(preview: WallpaperPreview | null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<WallpaperPreview | null>(WALLPAPER_PREVIEW_EVENT, { detail: preview }));
}
