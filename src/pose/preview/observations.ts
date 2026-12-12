import type { PoseFrame, ReliabilityResult } from '../../types';
import type { MotionSide } from '../../motion';

/** Image-space observations for a developer preview; these are not form assessments. */
export function observeArm(frame: PoseFrame, quality: ReliabilityResult, side: MotionSide): string[] | null {
  if (quality.status !== 'reliable' || !Number.isFinite(frame.imageHeight) || frame.imageHeight <= 0) return null;
  const [shoulderIndex, elbowIndex, wristIndex, hipIndex] = side === 'left' ? [11, 13, 15, 23] : [12, 14, 16, 24];
  const [shoulder, elbow, wrist, hip] = [shoulderIndex, elbowIndex, wristIndex, hipIndex].map(index => frame.landmarks[index]);
  if ([shoulder, elbow, wrist, hip].some(point => !point || !Number.isFinite(point.y) || point.visibility === undefined || point.visibility < .5)) return null;
  const torsoHeight = Math.abs(hip.y - shoulder.y);
  if (torsoHeight * frame.imageHeight < 5) return null;
  const relative = (pointY: number, referenceY: number) => Math.round((referenceY - pointY) / torsoHeight * 100);
  return [
    `肘相对肩的画面高度：${relative(elbow.y, shoulder.y)}% 躯干高度`,
    `腕相对肘的画面高度：${relative(wrist.y, elbow.y)}% 躯干高度`,
  ];
}
