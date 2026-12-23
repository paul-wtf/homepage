export interface WheelSample {
  /** In pixels. */
  delta: number;
  time: number;
  /** The window under the pointer has more to show that way. */
  canScroll: boolean;
}

export interface Gesture {
  feed(sample: WheelSample): 'inside' | 'ignore' | 1 | -1;
}

/** A longer pause ends a gesture. */
export const PAUSE_MS = 160;
const STEP_MS = 700;
const AFTER_WINDOW_MS = 250;
const NOTCH_PX = 90;
const NOTCH_RATIO = 1.1;
const PUSH_RATIO = 1.4;
const MIN_PX = 20;

/**
 * One wheel gesture is one step. Touchpads keep sending fading deltas after
 * the fingers left, so within a gesture only a new push counts again. Browsers
 * merge the events of a dropped frame: the delta grows, the speed does not.
 */
export function createGesture(): Gesture {
  // The faster of the last two events, because the times of events are not exact.
  let last = { delta: 0, time: -Infinity, speed: 0, fastest: 0 };
  let sum = 0;
  let pushed = false;
  let stepped = -Infinity;
  let inside = -Infinity;

  return {
    feed({ delta, time, canScroll }) {
      const size = Math.abs(delta);
      const before = Math.abs(last.delta);
      const speed = size / (time - last.time);
      const grew = (ratio: number) => size > before * ratio && speed > last.fastest * ratio;
      const push = grew(PUSH_RATIO) || (size >= NOTCH_PX && (size === before || grew(NOTCH_RATIO)));
      const fresh = time - last.time > PAUSE_MS || delta * last.delta < 0;
      last = { delta, time, speed, fastest: Math.max(speed, last.speed) };
      if (canScroll) {
        inside = time;
        pushed = false;
        return 'inside';
      }
      if (time - stepped < STEP_MS || time - inside < AFTER_WINDOW_MS) {
        pushed = false;
        return 'ignore';
      }
      if (fresh || (push && !pushed)) {
        pushed = true;
        sum = 0;
      }
      sum += delta;
      if (!pushed || Math.abs(sum) < MIN_PX) return 'ignore';
      pushed = false;
      stepped = time;
      return delta > 0 ? 1 : -1;
    },
  };
}
