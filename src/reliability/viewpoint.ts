import type { PoseFrame } from '../types';

// Relative to the person's starting view. This cannot identify camera pitch or true torso rotation.
export function createViewpointCheck() {
  let start: { width: number; slope: number } | undefined;
  return (frame: PoseFrame, atStart: boolean) => {
    const l = frame.landmarks[11], r = frame.landmarks[12];
    if (!l || !r) return false;
    const width = (l.x - r.x) * frame.imageWidth;
    if (Math.abs(width) < 5) return true;
    const slope = (l.y - r.y) * frame.imageHeight / Math.abs(width);
    if (atStart) start = { width, slope };
    if (!start) return false;
    const ratio = width / start.width;
    return ratio < .70 || ratio > 1.4 || Math.abs(slope - start.slope) > .36;
  };
}
