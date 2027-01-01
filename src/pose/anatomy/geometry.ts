import { defaultStyle, type Style } from './muscleDynamics';
import { visible } from '../framing';
import type { MotionStage, PoseFrame } from '../../types';

export type P = { x: number; y: number };
export type Joints = Array<P | undefined>;
export type Pen = CanvasRenderingContext2D;
export const mint = '#62e3c2',
  sides = ['#5be6c0', '#ffb87d'];
export const add = (a: P, b: P, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
export const diff = (a: P, b: P) => add(a, b, -1);
export const mix = (a: P, b: P, k = 0.5) => add(a, diff(b, a), k);
export const length = (v: P) => Math.hypot(v.x, v.y);
export const unit = (v: P) => ({ x: v.x / (length(v) || 1), y: v.y / (length(v) || 1) });
export const normal = (v: P) => ({ x: v.y, y: -v.x });
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const rad = (v: P) => Math.atan2(v.y, v.x);
export const deg = 180 / Math.PI;
export const indices = [11, 12, 13, 14, 15, 16, 23, 24];

export function project(f: PoseFrame, hidden: readonly number[] = []): Joints {
  return f.landmarks.map((p, i) =>
    visible(p) && !hidden.includes(i) ? { x: p.x * f.imageWidth, y: p.y * f.imageHeight } : undefined,
  );
}

export function jointAngle(a?: P, c?: P, b?: P) {
  if (!a || !b || !c) return null;
  const u = diff(a, c),
    v = diff(b, c);
  if (Math.min(length(u), length(v)) < 5) return null;
  return Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)) * deg;
}

export function observe(p: Joints) {
  const shoulder = [0, 1].map((i) => jointAngle(p[13 + i], p[11 + i], p[23 + i]));
  const elbow = [0, 1].map((i) => jointAngle(p[11 + i], p[13 + i], p[15 + i]));
  const [l, r, h, k] = [p[11], p[12], p[23], p[24]];
  const spine = l && r && h && k ? diff(mix(h, k), mix(l, r)) : null;
  const tilt = l && r && Math.abs(l.x - r.x) > 5 ? Math.atan((l.y - r.y) / (l.x - r.x)) * deg : null;
  return {
    shoulder,
    elbow,
    tilt,
    lean: spine && spine.y > 5 ? Math.atan2(spine.x, spine.y) * deg : null,
    difference: shoulder[0] != null && shoulder[1] != null ? Math.abs(shoulder[0] - shoulder[1]) : null,
  };
}

export const defaultRegions = { cap: true, upper: true, lower: true, chest: true, girdle: true };
export type Regions = typeof defaultRegions;
export type Settings = {
  regions: Regions;
  adapt: boolean;
  bones: boolean;
  muscles: boolean;
  deep: boolean;
  angles: boolean;
  trail: boolean;
  graph: boolean;
  opacity: number;
  style: Style;
};
export const modes = ['原始', '骨架', '肌群', '透视', '综合'] as const;
export function preset(i: number, opacity = 0.88): Settings {
  return {
    regions: defaultRegions,
    adapt: true,
    bones: i === 1 || i === 4,
    muscles: i >= 2,
    deep: i >= 3,
    angles: i === 4,
    trail: i === 4,
    graph: i === 4,
    opacity,
    style: defaultStyle,
  };
}

export type Reading = ReturnType<typeof observe>;
export type Sample = { t: number; v: Reading['shoulder'] };
export function telemetry() {
  const series: Sample[] = [];
  let began: number | undefined, atTop: number | undefined, down: number | undefined;
  let rise: number | null = null,
    lower: number | null = null,
    cycle: number | null = null,
    prev: MotionStage = 'unknown',
    reps = 0;
  return (t: number, angles: Reading, stage: MotionStage, repCount: number, plot = angles.shoulder) => {
    if (series.length && (t <= series.at(-1)!.t || t - series.at(-1)!.t > 500)) series.length = 0;
    if (!series.length || t - series.at(-1)!.t >= 49 || plot.some((a) => a === null)) {
      series.push({ t, v: plot });
      while (series.length > 240 || t - series[0].t > 8000) series.shift();
    }
    if (stage !== prev) {
      if (stage === 'raising') {
        began = t;
        rise = lower = null;
        down = atTop = undefined;
      }
      if (stage === 'holding' && began !== undefined) {
        atTop = t;
        rise = t - began;
        down = undefined;
      }
      if (stage === 'returning' && atTop !== undefined) down = t;
      if (stage === 'unknown' || stage === 'ready') {
        if (repCount > reps && began !== undefined && down !== undefined) {
          lower = t - down;
          cycle = t - began;
        } else if (began !== undefined) {
          rise = lower = null;
        }
        began = atTop = down = undefined;
      }
    }
    reps = repCount;
    prev = stage;
    return {
      ...angles,
      series,
      rise: stage === 'raising' && began !== undefined ? t - began : rise,
      lower: stage === 'returning' && down !== undefined ? t - down : lower,
      cycle,
    };
  };
}
export type LiveMetrics = ReturnType<ReturnType<typeof telemetry>>;
