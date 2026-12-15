import { diff, indices, length, type Joints } from './geometry';
import type { Landmark, PoseFrame } from '../../types';

const links = [
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
] as const;

export function drawable(p?: Landmark): p is Landmark {
  return (
    !!p &&
    (p.visibility ?? 0) >= 0.4 &&
    (p.visibility ?? 0) <= 1 &&
    p.x >= 0 &&
    p.x <= 1 &&
    p.y >= 0 &&
    p.y <= 1 &&
    Number.isFinite(p.z)
  );
}

// Current measurements only. Weak endpoints may complete a dashed segment,
// but they cannot anchor the anatomy atlas, produce angles or advance a rep.
export function segments(frame: PoseFrame, hidden: readonly number[] = []) {
  const { imageWidth: w, imageHeight: h, landmarks } = frame;
  const joints: Joints = [];
  const quality = (i: number) => landmarks[i]?.visibility ?? 0;
  for (const i of indices) {
    const p = landmarks[i];
    if (hidden.includes(i) || !drawable(p)) continue;
    joints[i] = { x: p.x * w, y: p.y * h };
  }
  const min = Math.max(5, Math.min(w, h) * 0.014);
  const span = (i: number, j: number) => length(diff(joints[i]!, joints[j]!));
  const width = joints[11] && joints[12] ? span(11, 12) : 0;
  const edges = links.filter(([i, j]) => {
    if (!joints[i] || !joints[j] || Math.max(quality(i), quality(j)) < 0.5) return false;
    const d = span(i, j);
    if (d < min || d > Math.hypot(w, h) * 0.72) return false;
    if (width > min * 3 && d > width * (j >= 23 ? 3 : 2.1)) return false;
    return true;
  });
  const points = new Set(edges.flat());
  return { joints, edges, points };
}
