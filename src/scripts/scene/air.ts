import { Color } from 'three';
import type { SceneValues } from './mapping';

const COLORS = ['top', 'low', 'key', 'hemi'] as const;
const NUMBERS = [
  'keyPower', 'hemiPower', 'stars', 'day', 'sun', 'clouds', 'fog', 'rain', 'snow', 'storm', 'ground', 'grade',
] as const;

/**
 * Light and weather as they are drawn, between two states while they change. Weather goes from 0 to 1, `day` from 0 at
 * night to 1, and `sun` from sunrise to sunset. At night it stays where it was.
 */
export type Air = Record<(typeof COLORS)[number], Color> & Record<(typeof NUMBERS)[number], number>;

const empty = () =>
  Object.fromEntries([...COLORS.map((name) => [name, new Color()]), ...NUMBERS.map((name) => [name, 0])]) as Air;

/** Blends from one light and weather to the next. */
export function createAir() {
  const now = empty();
  const goal = empty();
  let state: 'empty' | 'new' | 'changing' | 'still' = 'empty';

  return {
    now: now as Readonly<Air>,
    aim({ light, sky, ground, grade }: SceneValues): void {
      for (const name of COLORS) goal[name].set(light[name]);
      goal.keyPower = light.keyPower;
      goal.hemiPower = light.hemiPower;
      goal.stars = light.stars;
      goal.day = light.sun === null ? 0 : 1;
      goal.sun = light.sun ?? goal.sun;
      goal.clouds = sky.clouds;
      goal.fog = Number(sky.fog);
      goal.rain = sky.rain / 3;
      goal.snow = sky.snow / 3;
      goal.storm = Number(sky.storm);
      goal.ground = Number(ground);
      goal.grade = grade;
      if (!now.day) now.sun = goal.sun;
      state = state === 'empty' || state === 'new' ? 'new' : 'changing';
    },
    /** Goes this share of the rest of the way, the first time all of it. False when there is nothing left to do. */
    step(share: number): boolean {
      if (state === 'empty' || state === 'still') return false;
      let rest = 0;
      for (const name of NUMBERS) rest = Math.max(rest, Math.abs(goal[name] - now[name]));
      for (const name of COLORS) {
        const to = goal[name];
        const from = now[name];
        rest = Math.max(rest, Math.abs(to.r - from.r), Math.abs(to.g - from.g), Math.abs(to.b - from.b));
      }
      const all = share === 1 || state === 'new' || rest < 0.002;
      for (const name of NUMBERS) now[name] = all ? goal[name] : now[name] + (goal[name] - now[name]) * share;
      for (const name of COLORS) now[name].lerp(goal[name], all ? 1 : share);
      state = all ? 'still' : 'changing';
      return true;
    },
  };
}
