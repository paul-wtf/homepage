/** Frames slower than this, in milliseconds, are worth a lower resolution. */
const SLOW = 26;
const STEP = 0.8;

export interface Pace {
  /** Factor for the resolution. */
  quality: number;
  /** Median frame time from which on the next step down is tried. */
  limit: number;
  /** The last step down, until its effect is known. */
  tried: { quality: number; median: number } | null;
}

export const FULL_PACE: Pace = { quality: 1, limit: SLOW, tried: null };

/** For a new size: the frames so far cannot tell anymore whether the last step helped. */
export function withoutTrial(pace: Pace): Pace {
  return { ...pace, quality: pace.tried?.quality ?? pace.quality, tried: null };
}

/**
 * One step down for a batch of slow frames, and back again if that did not make them shorter: a phone that saves
 * power draws 30 frames per second in any resolution.
 */
export function nextPace(pace: Pace, gaps: readonly number[], lowest: number): Pace {
  const median = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  const { quality, tried } = pace;
  if (tried && median > tried.median * 0.9) return { quality: tried.quality, limit: median * 1.25, tried: null };
  if (median <= SLOW) return { ...pace, limit: SLOW, tried: null };
  if (median <= pace.limit || quality <= lowest) return { ...pace, tried: null };
  return { ...pace, quality: Math.max(lowest, quality * STEP), tried: { quality, median } };
}
