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

const PAUSE_MS = 160;
const STEP_MS = 700;
const AFTER_WINDOW_MS = 250;
const NOTCH_PX = 90;
const PUSH_RATIO = 1.4;
const MIN_PX = 20;

/**
 * One wheel gesture is one step. Touchpads keep sending fading deltas after
 * the fingers left, so within a gesture only a new push counts again.
 */
export function createGesture(): Gesture {
  let last = { delta: 0, time: -Infinity };
  let sum = 0;
  let pushed = false;
  let stepped = -Infinity;
  let inside = -Infinity;

  return {
    feed({ delta, time, canScroll }) {
      const size = Math.abs(delta);
      const before = Math.abs(last.delta);
      const fresh = time - last.time > PAUSE_MS || delta * last.delta < 0;
      last = { delta, time };
      if (canScroll) {
        inside = time;
        pushed = false;
        return 'inside';
      }
      if (time - stepped < STEP_MS || time - inside < AFTER_WINDOW_MS) {
        pushed = false;
        return 'ignore';
      }
      const push = size > before * PUSH_RATIO || (size >= NOTCH_PX && size >= before);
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
