/** Frames slower than this, in milliseconds, are worth a lower resolution. */
const SLOW = 26;
const STEP = 0.8;
/** Batches of fast frames before the first step back up. Each step up doubles it. */
const FIRST_WAIT = 8;
/** A step up has held after so many fast batches, about ten seconds, and the doubling starts anew. */
const HELD = 12;

/** 60 frames per second, in milliseconds. */
const FRAME = 1000 / 60;
/** How much earlier the next frame of a screen with 60 Hz can come. */
const EARLY = 2;

/**
 * Tells for each frame of the screen whether to draw it: every one while something is `moving` and on a screen of up to
 * 60 Hz, otherwise those nearest to 60 per second.
 */
export function createCap(): (now: number, moving: boolean) => boolean {
  let seen = -Infinity;
  let due = 0;
  return (now, moving) => {
    const step = now - seen;
    seen = now;
    if (moving || step > FRAME - EARLY) {
      due = now + FRAME;
      return true;
    }
    if (now < due - step / 2) return false;
    due += FRAME;
    return true;
  };
}

export interface Pace {
  /** Factor for the resolution. */
  quality: number;
  /** Median frame time from which on the next step down is tried. */
  limit: number;
  /** The last step down, until its effect is known. */
  tried: { quality: number; median: number } | null;
  /** The quality before the last step up, until its effect is known. */
  climbed: number | null;
  /** Only fast batches since the last step up. */
  holding: boolean;
  /** Fast batches in a row, and how many of them it takes for a step up. */
  calm: number;
  wait: number;
}

export const FULL_PACE: Pace = {
  quality: 1,
  limit: SLOW,
  tried: null,
  climbed: null,
  holding: false,
  calm: 0,
  wait: FIRST_WAIT,
};

/** For a new size: the frames so far cannot tell anymore whether the last step was right. */
export function withoutTrial(pace: Pace): Pace {
  const { quality, tried, climbed, holding } = pace;
  return {
    ...pace,
    quality: tried?.quality ?? climbed ?? quality,
    tried: null,
    climbed: null,
    holding: holding && !climbed,
    calm: 0,
  };
}

/**
 * One step down for a batch of slow frames, and back again if that did not make them shorter: a phone that saves
 * power draws 30 frames per second in any resolution. One step up after a long run of fast ones, and back if it was
 * too much.
 */
export function nextPace(pace: Pace, gaps: readonly number[], lowest: number): Pace {
  const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  const { quality, limit, tried, climbed } = pace;
  const settled = { ...pace, tried: null, climbed: null, holding: false, calm: 0 };

  if (tried && median > tried.median * 0.9) return { ...settled, quality: tried.quality, limit: median * 1.25 };
  if (median > limit) {
    if (climbed) return { ...settled, quality: climbed };
    if (quality <= lowest) return settled;
    return { ...settled, quality: Math.max(lowest, quality * STEP), tried: { quality, median } };
  }

  const holding = pace.holding || quality === 1;
  const calm = pace.calm + 1;
  const wait = holding && calm >= HELD ? FIRST_WAIT : pace.wait;
  const fast = { ...settled, limit: median <= SLOW ? SLOW : limit, holding, calm, wait };
  if (quality === 1 || calm < wait) return fast;
  return { ...fast, quality: Math.min(1, quality / STEP), climbed: quality, holding: true, calm: 0, wait: wait * 2 };
}
