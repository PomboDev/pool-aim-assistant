export type LatencyMode = 'stable' | 'responsive' | 'instan';

/** Less averaging and a shorter stale-reading hold, for players who feel the line lag the cue. */
export const RESPONSIVE_SMOOTHING = {
  aimAlpha: 0.85,
  ballAlpha: 0.8,
  playfieldAlpha: 0.4,
  stillRadii: 0.15,
  aimSnapRadians: (3 * Math.PI) / 180,
};

export const RESPONSIVE_LATCH = {
  holdFrames: 45,
  fadeAfterFrames: 1,
  minFade: 0.5,
};

/** Adopt every fresh aim reading immediately. No waiting for the line to settle. */
export const INSTAN_SMOOTHING = {
  aimAlpha: 1,
  ballAlpha: 0.9,
  playfieldAlpha: 0.8,
  stillRadii: 0.1,
  aimSnapRadians: Math.PI,
};

export const INSTAN_LATCH = {
  holdFrames: 30,
  fadeAfterFrames: 0,
  minFade: 1,
};
