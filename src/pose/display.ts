import type { PoseFrame } from '../types';
import { visible } from './framing';

// Display-only adaptive EMA. No extrapolation, no use by the counter.
export function createDisplayFilter() {
  let previous: PoseFrame | undefined;
  return (frame: PoseFrame) => {
    const prior = previous;
    const dt = frame.timestampMs - (prior?.timestampMs ?? 0);
    if (
      !prior ||
      dt <= 0 ||
      dt > 180 ||
      prior.imageWidth !== frame.imageWidth ||
      prior.imageHeight !== frame.imageHeight
    ) {
      previous = frame;
      return frame;
    }
    const landmarks = frame.landmarks.map((p, i) => {
      const q = prior.landmarks[i];
      if (!visible(p) || !visible(q)) return p;
      const speed = (Math.hypot(p.x - q.x, p.y - q.y) * 1000) / dt;
      const weight = 1 - Math.exp(-dt / (90 - 78 * Math.min(1, speed / 0.4)));
      return { ...p, x: q.x + weight * (p.x - q.x), y: q.y + weight * (p.y - q.y) };
    });
    previous = { ...frame, landmarks };
    return previous;
  };
}
