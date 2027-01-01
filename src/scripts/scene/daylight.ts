import type { Weather } from '../live/status';
import { minutesOfDay } from '../wallpaper/scene';

export interface Light {
  top: string;
  low: string;
  key: string;
  keyPower: number;
  hemi: string;
  hemiPower: number;
  stars: number;
  /** 0 at sunrise to 1 at sunset, null at night. */
  sun: number | null;
}

export interface SunTimes {
  rise: number;
  set: number;
}

type Rgb = [number, number, number];

const at = (hours: number, minutes = 0) => hours * 60 + minutes;

// Mid-month clock times in Europe/Berlin, January first.
const BY_MONTH: SunTimes[] = [
  { rise: at(7, 55), set: at(16, 40) },
  { rise: at(7, 15), set: at(17, 30) },
  { rise: at(6, 20), set: at(18, 15) },
  { rise: at(6, 15), set: at(20, 0) },
  { rise: at(5, 30), set: at(20, 45) },
  { rise: at(5, 15), set: at(21, 15) },
  { rise: at(5, 30), set: at(21, 5) },
  { rise: at(6, 10), set: at(20, 20) },
  { rise: at(6, 55), set: at(19, 15) },
  { rise: at(7, 35), set: at(18, 15) },
  { rise: at(7, 10), set: at(16, 35) },
  { rise: at(7, 55), set: at(16, 20) },
];

const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', month: 'numeric' });

export function sunTimes(weather: Weather | null, now: Date): SunTimes {
  const rise = minutesOfDay(weather?.sunrise);
  const set = minutesOfDay(weather?.sunset);
  if (rise !== null && set !== null && rise < set) return { rise, set };
  return BY_MONTH[Number(month.format(now)) - 1];
}

// Three.js mixes colours in linear light, and the keyframes were tuned that way.
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

const rgb = (hex: string) => [1, 3, 5].map((i) => decode(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const mixHex = (a: Rgb, b: Rgb, t: number) =>
  '#' +
  a
    .map((c, i) => Math.round(encode(mix(c, b[i], t)) * 255).toString(16).padStart(2, '0'))
    .join('');

interface Lamps {
  top: Rgb;
  low: Rgb;
  key: Rgb;
  keyPower: number;
  hemi: Rgb;
  hemiPower: number;
  stars: number;
}

/** Catppuccin at grade 0, and at grade 1 the same light in the Black Metal colors: top, low, key, hemi. */
const graded = (light: Lamps, [top, low, key, hemi]: [string, string, string, string]) =>
  [light, { ...light, top: rgb(top), low: rgb(low), key: rgb(key), hemi: rgb(hemi) }] as const;

const NIGHT = graded(
  { top: rgb('#11111b'), low: rgb('#2b3654'), key: rgb('#a9dfe6'), keyPower: 2.5, hemi: rgb('#6f80b8'), hemiPower: 1.5, stars: 1 },
  ['#050505', '#1c1c1c', '#d0d0d0', '#6a6a6a']
);
const DAWN = graded(
  { top: rgb('#37335f'), low: rgb('#f0a68d'), key: rgb('#ffc79c'), keyPower: 3.4, hemi: rgb('#9a88b8'), hemiPower: 1.6, stars: 0.15 },
  ['#0c0c0c', '#6a5a50', '#d8c4b4', '#7c7c7c']
);
const DAY = graded(
  { top: rgb('#33588c'), low: rgb('#9fbfd4'), key: rgb('#fff0d2'), keyPower: 5, hemi: rgb('#a8c0dc'), hemiPower: 2.2, stars: 0 },
  ['#3c3c3c', '#9a9a9a', '#e6e6e6', '#a4a4a4']
);
const DUSK = graded(
  { top: rgb('#312a58'), low: rgb('#ee9474'), key: rgb('#ffb184'), keyPower: 3.6, hemi: rgb('#8f7cab'), hemiPower: 1.5, stars: 0.1 },
  ['#0a0a0a', '#6e4a36', '#e0b090', '#747474']
);
const LATE_DUSK = graded(
  { top: rgb('#15152a'), low: rgb('#46395c'), key: rgb('#b3cfe8'), keyPower: 2.4, hemi: rgb('#6f74a8'), hemiPower: 1.4, stars: 0.8 },
  ['#040404', '#2e2826', '#c8c8c8', '#6c6c6c']
);

/** The sunrise and sunset the keyframes are drawn for. */
export const KEYFRAME_SUN: SunTimes = { rise: at(7, 24), set: at(16, 42) };

type Keyframe = [minutes: number, lights: typeof NIGHT];

const MORNING: Keyframe[] = [
  [at(6, 36), NIGHT],
  [at(8), DAWN],
  [at(10), DAY],
];
const EVENING: Keyframe[] = [
  [at(14), DAY],
  [at(16), DUSK],
  [at(17, 36), LATE_DUSK],
  [at(18, 36), NIGHT],
];

export function lightAt(minutes: number, sun: SunTimes, grade: 0 | 1 = 0): Light {
  const morning = minutes < (sun.rise + sun.set) / 2;
  const frames = morning ? MORNING : EVENING;
  const shifted = minutes + (morning ? KEYFRAME_SUN.rise - sun.rise : KEYFRAME_SUN.set - sun.set);
  const m = Math.min(frames[frames.length - 1][0], Math.max(frames[0][0], shifted));
  const next = frames.findIndex(([time], i) => i > 0 && m <= time);
  const [from, before] = frames[next - 1];
  const [to, after] = frames[next];
  const a = before[grade];
  const b = after[grade];
  const t = (m - from) / (to - from);
  return {
    top: mixHex(a.top, b.top, t),
    low: mixHex(a.low, b.low, t),
    key: mixHex(a.key, b.key, t),
    keyPower: mix(a.keyPower, b.keyPower, t),
    hemi: mixHex(a.hemi, b.hemi, t),
    hemiPower: mix(a.hemiPower, b.hemiPower, t),
    stars: mix(a.stars, b.stars, t),
    sun: minutes >= sun.rise && minutes <= sun.set ? (minutes - sun.rise) / (sun.set - sun.rise) : null,
  };
}
