import type { Landmark, PoseFrame } from '../types';

export function visible(p?: Landmark): p is Landmark {
  return (
    !!p &&
    (p.visibility ?? 0) >= 0.5 &&
    p.visibility! <= 1 &&
    Number.isFinite(p.z) &&
    p.x >= 0 &&
    p.x <= 1 &&
    p.y >= 0 &&
    p.y <= 1
  );
}

export function distance(f: PoseFrame, i: number, j: number) {
  const a = f.landmarks[i],
    b = f.landmarks[j];
  return Math.hypot((a.x - b.x) * f.imageWidth, (a.y - b.y) * f.imageHeight);
}

export type Framing =
  | 'empty'
  | 'shoulders'
  | 'hips'
  | 'elbows'
  | 'up'
  | 'down'
  | 'back'
  | 'left'
  | 'right'
  | 'ready'
  | 'lower'
  | 'trial'
  | 'return'
  | 'steady';

export function instruction(key: Framing, mirror: boolean) {
  const hints = {
    empty: '请面向镜头，让上半身入画',
    shoulders: '请让双肩完整入画',
    hips: '请让双髋进入画面',
    elbows: '请让双肘完整入画',
    up: '肩部靠近上边缘，请将镜头稍向上移',
    down: '髋部靠近下边缘，请将镜头稍向下移',
    back: '两侧空间不足，请后退或横放手机',
    left: mirror ? '→ 请往画面右侧移一点' : '← 请往画面左侧移一点',
    right: mirror ? '← 请往画面左侧移一点' : '→ 请往画面右侧移一点',
    ready: '站位合适，可以开始',
    lower: '双臂自然放在身体两侧',
    steady: '站位合适，请保持片刻',
    trial: '试抬不计次 · 向两侧自然展开双臂',
    return: '试抬不计次 · 请放回身体两侧',
  };
  return hints[key];
}

// Projected reach only. Never infer a physical distance, or synthesize a joint.
export function framing(f: PoseFrame): Framing {
  const p = f.landmarks;
  if (!p.length) return 'empty';
  if (!visible(p[11]) || !visible(p[12])) return 'shoulders';
  if (!visible(p[23]) || !visible(p[24])) return 'hips';
  if (!visible(p[13]) || !visible(p[14])) return 'elbows';
  const top = Math.min(p[11].y, p[12].y),
    bottom = Math.max(p[23].y, p[24].y);
  const width = distance(f, 11, 12) / f.imageWidth;
  if (bottom - top > 0.82 || width > 0.38) return 'back';
  if (top < 0.095) return 'up';
  if (bottom > 0.965) return 'down';
  const center = (p[11].x + p[12].x + p[23].x + p[24].x) / 4;
  const reach = projectedReach(f);
  const margin = Math.min(0.49, width / 2 + reach + 0.025);
  if (center < Math.max(0.32, margin - 0.04)) return 'left';
  if (center > Math.min(0.68, 1 - margin + 0.04)) return 'right';
  // Only block if even the elbows are likely to be cut off. A wrist is optional.
  if (width / 2 + Math.max(distance(f, 11, 13), distance(f, 12, 14)) / f.imageWidth > 0.48) return 'back';
  return 'ready';
}

export function wristIssues(f: PoseFrame) {
  const p = f.landmarks;
  return [0, 1].map((i) => {
    const wrist = p[15 + i],
      side = i === 0 ? '左手腕' : '右手腕';
    const hand = [17 + i, 19 + i, 21 + i].filter((j) => visible(p[j]));
    if (!visible(wrist)) {
      return {
        hide: true,
        text: hand.length >= 2 ? side + '暂时遮挡，肩角仍可跟踪' : side + '不清晰，试着后退或横放手机',
      };
    }
    const ratio = distance(f, 13 + i, 15 + i) / Math.max(1, distance(f, 11 + i, 13 + i));
    if (ratio > 1.8 || ratio < 0.2) return { hide: true, text: side + '位置不稳，暂不显示手腕细节' };
    // Coincident auxiliary points provide no independent shape evidence.
    if (
      hand.length >= 2 &&
      distance(f, hand[0], hand[1]) > 1 &&
      hand.every((j) => distance(f, j, 15 + i) > distance(f, 11 + i, 13 + i) * 0.95)
    ) {
      return { hide: true, text: side + '跟踪不稳，暂不显示手腕细节' };
    }
    return { hide: false, text: wrist.x < 0.04 || wrist.x > 0.96 ? side + '接近画面边缘，请稍微后退' : '' };
  });
}

// Narrower hips than shoulders can make a relaxed arm appear abducted.
// Check the midline independently before allowing a bounded personal start.
export function armsDown(f: PoseFrame) {
  const p = f.landmarks;
  const axis = (i: number, j: number) =>
    Math.atan2((p[i].x - p[j].x) * f.imageWidth, (p[i].y - p[j].y) * f.imageHeight);
  const center = Math.atan2(
    (p[23].x + p[24].x - p[11].x - p[12].x) * f.imageWidth,
    (p[23].y + p[24].y - p[11].y - p[12].y) * f.imageHeight,
  );
  return Math.abs(center) < 0.32 && [0, 1].every((i) => Math.abs(axis(13 + i, 11 + i) - center) < 0.35);
}

export function projectedReach(f: PoseFrame) {
  const p = f.landmarks;
  return Math.max(
    ...[0, 1].map((i) => {
      const upper = distance(f, 11 + i, 13 + i);
      const fore = visible(p[15 + i]) ? distance(f, 13 + i, 15 + i) : upper * 0.88;
      return (upper + Math.min(fore, upper * 1.25)) / f.imageWidth;
    }),
  );
}

export function tightSpace(f: PoseFrame) {
  const { landmarks: p } = f;
  return Math.min(p[11].x, p[12].x, 1 - p[11].x, 1 - p[12].x) < projectedReach(f) + 0.025;
}
