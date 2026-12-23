/** Frames slower than this, in milliseconds, are worth a lower resolution. */
const SLOW = 26;
const STEP = 0.8;
/** Batches of fast frames before the first step back up. Each step up doubles it. */
const FIRST_WAIT = 8;
/** So many fast batches in full resolution, and the doubling starts anew. */
const RECOVERED = 240;

export interface Pace {
  /** Factor for the resolution. */
  quality: number;
  /** Median frame time from which on the next step down is tried. */
  limit: number;
  /** The last step down, until its effect is known. */
  tried: { quality: number; median: number } | null;
  /** The quality before the last step up, until its effect is known. */
  climbed: number | null;
  /** Fast batches in a row, and how many of them it takes for a step up. */
  calm: number;
  wait: number;
}

export const FULL_PACE: Pace = { quality: 1, limit: SLOW, tried: null, climbed: null, calm: 0, wait: FIRST_WAIT };

/** For a new size: the frames so far cannot tell anymore whether the last step was right. */
export function withoutTrial(pace: Pace): Pace {
  return { ...pace, quality: pace.tried?.quality ?? pace.climbed ?? pace.quality, tried: null, climbed: null, calm: 0 };
}

/**
 * One step down for a batch of slow frames, and back again if that did not make them shorter: a phone that saves
 * power draws 30 frames per second in any resolution. One step up after a long run of fast ones, and back if it was
 * too much.
 */
export function nextPace(pace: Pace, gaps: readonly number[], lowest: number): Pace {
  const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  const { quality, limit, tried, climbed, wait } = pace;
  const settled = { ...pace, tried: null, climbed: null, calm: 0 };

  if (tried && median > tried.median * 0.9) return { ...settled, quality: tried.quality, limit: median * 1.25 };
  if (median > limit) {
    if (climbed) return { ...settled, quality: climbed };
    if (quality <= lowest) return settled;
    return { ...settled, quality: Math.max(lowest, quality * STEP), tried: { quality, median } };
  }

  const fast = { ...settled, limit: median <= SLOW ? SLOW : limit, calm: pace.calm + 1 };
  if (quality === 1) return fast.calm < RECOVERED ? fast : { ...fast, calm: 0, wait: FIRST_WAIT };
  if (fast.calm < wait) return fast;
  return { ...fast, quality: Math.min(1, quality / STEP), climbed: quality, calm: 0, wait: wait * 2 };
}
