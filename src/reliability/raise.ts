import { createReliabilityEvaluator } from './index';
import { distance, visible } from '../pose/framing';
import type { PoseFrame } from '../types';

const core = [11, 12, 13, 14, 23, 24];

// The full eight-point rating still drives diagnostics and the session report.
// An independent six-point assessment is valid ONLY for bilateral shoulder angles.
export function createRaiseQuality(required: readonly number[]) {
  const full = createReliabilityEvaluator(required);
  const shoulders = createReliabilityEvaluator(core);
  const arms = [0, 1].map((i) => createReliabilityEvaluator([11 + i, 13 + i, 15 + i, 23 + i]));
  return (frame: PoseFrame) => {
    const reliability = full.evaluate(frame);
    const angleQuality = shoulders.evaluate(frame);
    const armQuality = arms.map((check) => check.evaluate(frame));
    return { reliability, angleQuality, armQuality };
  };
}

// Relative projected anatomy, not identity recognition. Auxiliary landmarks may
// corroborate a discontinuity, never replace the actual shoulders, elbows or hips.
export function discontinuity(a: PoseFrame, b: PoseFrame) {
  const width = distance(a, 11, 12);
  const torso = (distance(a, 11, 23) + distance(a, 12, 24)) / 2;
  const scale = Math.max(width, torso, 5);
  const displacement = (i: number) =>
    Math.hypot(
      (b.landmarks[i].x - a.landmarks[i].x) * a.imageWidth,
      (b.landmarks[i].y - a.landmarks[i].y) * a.imageHeight,
    ) / scale;
  const facing = (f: PoseFrame) => f.landmarks[11].x - f.landmarks[12].x;
  if (facing(a) * facing(b) <= 0) return '左右关系变化';
  if ([11, 12, 23, 24].some((i) => displacement(i) > 0.36)) return '躯干位置跳变';
  for (const [i, j] of [
    [11, 12],
    [11, 23],
    [12, 24],
    [11, 13],
    [12, 14],
  ]) {
    const ratio = distance(b, i, j) / Math.max(1, distance(a, i, j));
    if (ratio < 0.56 || ratio > 1.65) return '肢段比例跳变';
  }
  const extras = [0, 7, 8, 25, 26].filter((i) => visible(a.landmarks[i]) && visible(b.landmarks[i]));
  if (extras.filter((i) => displacement(i) > 0.5).length >= 3) return '辅助点位置变化';
  return '';
}
