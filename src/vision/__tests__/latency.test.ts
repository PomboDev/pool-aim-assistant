import { describe, expect, it } from 'vitest';

import {
  INSTAN_LATCH,
  INSTAN_SMOOTHING,
  RESPONSIVE_LATCH,
  RESPONSIVE_SMOOTHING,
} from '../latency';
import { DEFAULT_SMOOTHING } from '../smoothing';
import { VisionLatch } from '../latch';

describe('responsive latency preset', () => {
  it('weights the aim and balls much more heavily than stable mode', () => {
    expect(RESPONSIVE_SMOOTHING.aimAlpha).toBeGreaterThan(DEFAULT_SMOOTHING.aimAlpha * 2);
    expect(RESPONSIVE_SMOOTHING.ballAlpha).toBeGreaterThan(DEFAULT_SMOOTHING.ballAlpha);
  });

  it('holds a stale reading through an emoji or chat-bubble occlusion', () => {
    // The hold is now measured against an occlusion (several seconds), not
    // against the old "flicker" tolerance. Fresh readings are still adopted on
    // the first frame; only a rejected frame falls back to the held one.
    expect(RESPONSIVE_LATCH.holdFrames).toBeGreaterThanOrEqual(30);
    expect(INSTAN_LATCH.holdFrames).toBeGreaterThanOrEqual(20);
    const latch = new VisionLatch(RESPONSIVE_LATCH);
    expect(latch).toBeInstanceOf(VisionLatch);
  });

  it('instan adopts the aim without any averaging', () => {
    expect(INSTAN_SMOOTHING.aimAlpha).toBe(1);
    expect(INSTAN_SMOOTHING.aimSnapRadians).toBe(Math.PI);
    expect(INSTAN_LATCH.minFade).toBe(1);
  });
});
