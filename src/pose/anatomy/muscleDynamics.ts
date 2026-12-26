import { clamp, jointAngle, mix, type Joints } from './geometry';
import type { MotionStage, PoseFrame } from '../../types';

export const profiles = {
  侧平举重点: {
    softness: 0.67,
    bulge: 0.9,
    fibers: 0.78,
    color: 0.84,
    relief: 0.86,
    shoulder: 1,
    arm: 0.9,
    torso: 0.52,
  },
  下拉重点: {
    softness: 0.70, bulge: 0.88, fibers: 0.75, color: 0.86,
    relief: 0.84, shoulder: 0.48, arm: 1, torso: 0.38,
  },
  自然融合: {
    softness: 0.79,
    bulge: 0.58,
    fibers: 0.48,
    color: 0.45,
    relief: 0.6,
    shoulder: 0.91,
    arm: 0.74,
    torso: 0.6,
  },
  专业解剖: {
    softness: 0.56,
    bulge: 0.68,
    fibers: 0.91,
    color: 0.64,
    relief: 0.81,
    shoulder: 0.97,
    arm: 0.94,
    torso: 0.91,
  },
  动态发力: {
    softness: 0.67,
    bulge: 1,
    fibers: 0.65,
    color: 0.87,
    relief: 0.96,
    shoulder: 1,
    arm: 0.8,
    torso: 0.48,
  },
};
export type Style = typeof profiles.自然融合 & { dynamic: boolean };
export const defaultStyle: Style = { ...profiles.侧平举重点, dynamic: true };
export function smooth(v: number) {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
}
const approach = (a: number, b: number, dt: number, tau: number) => a + (b - a) * -Math.expm1(-dt / tau);

// Illustrative deformation only. Each arm owns its clock, derivative and release.
export function muscleDriver() {
  let last = -Infinity,
    angle = 0,
    velocity = 0,
    tension = 0,
    confidence = 0;
  return (frame: PoseFrame, p: Joints, i: number, stage: MotionStage, pulling = false) => {
    const t = frame.timestampMs,
      dt = t - last;
    const [l, r, h, k] = [p[11], p[12], p[23], p[24]];
    const shoulder = p[11 + i];
    // Use a parallel to the trunk centreline to avoid adding the shoulder/hip
    // width difference to the visual excursion. Do not alter reported angles.
    // A shoulder-line perpendicular provides a visual axis if the waist
    // leaves the frame. It never supplies a missing pose landmark.
    const trunk =
      l && r
        ? h && k
          ? mix(h, k)
          : {
              x: (l.x + r.x) / 2 - (l.y - r.y),
              y: (l.y + r.y) / 2 + (l.x - r.x),
            }
        : null;
    const elbow = pulling ? jointAngle(shoulder, p[13 + i], p[15 + i]) : null;
    const a = pulling ? (elbow === null ? null : 180 - elbow) :
      trunk && l && r && shoulder
        ? jointAngle(p[13 + i], shoulder, {
            x: shoulder.x + trunk.x - (l.x + r.x) / 2,
            y: shoulder.y + trunk.y - (l.y + r.y) / 2,
          })
        : null;
    if (a === null) {
      last = -Infinity;
      return { tension: 0, confidence: 0 };
    }
    const quality = Math.min(...(pulling ? [11, 12, 13 + i, 15 + i] : [11, 12, 13 + i]).map((id) => frame.landmarks[id]?.visibility ?? 0));
    const reliable = smooth((quality - 0.46) / 0.38) * (h && k ? 1 : 0.79);
    const reset = dt > 210 || dt <= 0;
    velocity = reset ? 0 : approach(velocity, clamp(((a - angle) * 1000) / dt, -150, 150), dt, 85);
    const height = smooth((a - 10) / 77);
    // Keep the top expanded even when stopped. Direction biases only the
    // middle of the path, so the global stage cannot raise the resting arm.
    const direction = clamp(velocity / 50, -1, 1);
    const eccentric = stage === 'returning' && direction < 0;
    const target = height + height * (1 - height) * (eccentric ? 0.26 : 0.13) * Math.abs(direction);
    tension = reset ? height : approach(tension, target, dt, velocity < 0 ? 95 : 58);
    confidence = reset ? reliable : approach(confidence, reliable, dt, 75);
    last = t;
    angle = a;
    return { tension, confidence };
  };
}
export type MuscleState = ReturnType<ReturnType<typeof muscleDriver>>;
