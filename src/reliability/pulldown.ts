import { createReliabilityEvaluator } from './index';
import { distance, visible, type Framing } from '../pose/framing';
import { measurePull } from '../motion/pulldown';
import type { PoseFrame } from '../types';

export function createPullQuality(required: readonly number[]) {
  const both = createReliabilityEvaluator(required);
  const arms = [0, 1].map(i => createReliabilityEvaluator([11 + i, 13 + i, 15 + i]));
  let previous: PoseFrame | undefined;
  return (frame: PoseFrame, referenceWidth?: number) => {
    const p = frame.landmarks;
    const reliability = both.evaluate(frame);
    // Distinguish missing evidence from contradictions. Never infer a joint through an occlusion.
    let severe = !Number.isFinite(frame.imageWidth) || !Number.isFinite(frame.imageHeight) ||
      frame.imageWidth <= 0 || frame.imageHeight <= 0 ||
      required.some(i => p[i] && (![p[i].x, p[i].y, p[i].z].every(Number.isFinite) ||
        (p[i].visibility !== undefined && !(p[i].visibility! >= 0 && p[i].visibility! <= 1))));
    const armQuality = arms.map(check => check.evaluate(frame));
    const suppressWrist = [15, 16].map(i => !visible(p[i]));
    let guide: Framing | undefined;
    let hint = '';
    if (!p.length) guide = 'empty';
    else if (![11, 12].every(i => visible(p[i]))) guide = 'shoulders';
    else if (![13, 14].every(i => visible(p[i]))) guide = 'elbows';
    else if (suppressWrist.some(Boolean)) {
      const side = suppressWrist.every(Boolean) ? '双手' : suppressWrist[0] ? '左手' : '右手';
      hint = side + '腕不清晰，计数暂停。请检查遮挡和取景。';
      guide = 'up';
    } else if (Math.min(p[15].y, p[16].y) < 0.012) guide = 'up';
    else if ([13, 14, 15, 16].some(i => p[i].x < 0.012 || p[i].x > 0.988)) guide = 'back';

    if (reliability.status === 'reliable' &&
        (p[11].x - p[12].x) * (p[15].x - p[16].x) <= 0) {
      severe = true;
      reliability.status = 'invalid';
      reliability.reasons.push('双腕左右位置无法确认');
      guide = 'back';
      hint = '双腕交叉或识别错位，请让两侧手腕清晰分开。';
    }
    const measured = reliability.status === 'reliable' ? measurePull(frame, referenceWidth) : null;
    if (measured && referenceWidth) {
      const ratio = distance(frame, 11, 12) / referenceWidth;
      if (ratio < .64 || ratio > 1.55) {
        reliability.status = 'invalid';
        severe = true;
        reliability.reasons.push('与起点的肩距变化过大');
      }
    }
    if (measured && previous) {
      const before = previous.landmarks;
      const span = distance(previous, 11, 12);
      const ratio = distance(frame, 11, 12) / span;
      const flipped = (p[11].x - p[12].x) * (before[11].x - before[12].x) <= 0;
      if (flipped || ratio < 0.64 || ratio > 1.55 || [11, 12].some(i =>
        Math.hypot((p[i].x - before[i].x) * frame.imageWidth,
          (p[i].y - before[i].y) * frame.imageHeight) > span * 0.42)) {
        reliability.status = 'invalid';
        severe = true;
        reliability.reasons.push('肩部位置不连续');
      }
    }
    if (reliability.status === 'reliable' && (!measured || guide)) {
      reliability.status = 'limited';
      reliability.reasons.push(guide ? '关键点接近画面边缘' : '肩距过小或肘角不可用');
      if (!guide) guide = 'shoulders';
    }
    previous = reliability.status === 'reliable' ? frame : undefined;
    return { severe, reliability, armQuality, suppressWrist, measured, guide, hint };
  };
}
