import type { SessionSummary } from '../types';

/** Fixed synthetic fixture. Never use as the output of a live session. */
export const demoSummary: Readonly<SessionSummary> = {
  id: 'demo-session', exerciseId: 'sample-arm',
  startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-01-01T00:01:00.000Z',
  durationMs: 60000, validRepCount: 3, unevaluableRepCount: 1,
  reliableFrameRatio: null, source: 'demo',
};
