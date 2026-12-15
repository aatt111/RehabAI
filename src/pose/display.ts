import type { Landmark, PoseFrame } from '../types';
import { visible } from './framing';
import { drawable } from './anatomy/segments';
import { indices } from './anatomy/geometry';

type Track = { raw: Landmark; shown: Landmark; time: number };
const memoryMs = 180;

// A distal joint travels farther during a raise. Limits are fractions of the
// torso scale, with extra travel allowed for the actual time between samples.
function travelLimit(i: number, ms: number) {
  if (i === 15 || i === 16) return Math.min(0.78, 0.18 + 0.0075 * ms);
  if (i === 13 || i === 14) return Math.min(0.5, 0.12 + 0.004 * ms);
  return Math.min(0.35, 0.085 + 0.0014 * ms);
}

// Display only. Missing joints never produce a predicted or held position.
export function createDisplayFilter() {
  const tracks = new Map<number, Track>();
  const pending = new Map<number, Landmark>();
  let last = -Infinity,
    width = 0,
    height = 0;

  return (frame: PoseFrame, hidden: readonly number[] = []): PoseFrame => {
    const { imageWidth: w, imageHeight: h, timestampMs: t, landmarks: raw } = frame;
    const dt = t - last;
    function reversed(i: number, j: number) {
      const a = tracks.get(i),
        b = tracks.get(j);
      return (
        a &&
        b &&
        !hidden.includes(i) &&
        !hidden.includes(j) &&
        visible(raw[i]) &&
        visible(raw[j]) &&
        (a.raw.x - b.raw.x) * (raw[i].x - raw[j].x) < 0
      );
    }
    for (const [i, track] of tracks) if (t - track.time > memoryMs) tracks.delete(i);
    // A single shoulder crossing the midline can itself be a tracking error.
    // At a side view the hips can overlap; require both arm pairs instead.
    const turned = reversed(11, 12) && (reversed(23, 24) || (reversed(13, 14) && reversed(15, 16)));
    if (dt <= 0 || dt > memoryMs || w !== width || h !== height || !raw.length || turned) {
      tracks.clear();
      pending.clear();
    }
    last = t;
    width = w;
    height = h;
    if (!raw.length) return frame;

    const distance = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
    function span(i: number, j: number) {
      const a = tracks.get(i),
        b = tracks.get(j);
      return a && b ? distance(a.raw, b.raw) : 0;
    }
    const diagonal = Math.hypot(w, h);
    const scale = Math.max(
      0.09 * diagonal,
      Math.max(span(11, 12), span(11, 23), span(12, 24)) || 0.2 * diagonal,
    );
    const landmarks = raw.slice();
    // A simultaneous swap of just the arms can last several frames. While
    // both shoulders stay put, do not confirm a jump onto the opposite arm.
    function swappedPair(i: number) {
      const a = tracks.get(i),
        b = tracks.get(i + 1);
      if (
        hidden.includes(i) ||
        hidden.includes(i + 1) ||
        !a ||
        !b ||
        !visible(raw[i]) ||
        !visible(raw[i + 1]) ||
        !visible(raw[11]) ||
        !visible(raw[12]) ||
        reversed(11, 12)
      )
        return false;
      const dx = raw[11].x - raw[12].x;
      return (
        Math.abs(dx) * w > scale * 0.3 &&
        (raw[i].x - raw[i + 1].x) * dx < 0 &&
        (a.raw.x - b.raw.x) * dx > 0 &&
        distance(raw[i], b.raw) + distance(raw[i + 1], a.raw) < 0.55 * scale
      );
    }
    const elbowsSwapped = swappedPair(13),
      wristsSwapped = swappedPair(15);
    const accepted = new Map<number, Track>();
    for (const i of indices) {
      const p = raw[i],
        prior = tracks.get(i),
        candidate = pending.get(i);
      pending.delete(i);
      if (hidden.includes(i) || !drawable(p)) continue;
      // Dashed segments also need outlier rejection. Never learn from a weak point.
      const strong = visible(p);
      if (!prior) {
        if (strong) accepted.set(i, { raw: p, shown: p, time: t });
        continue;
      }
      if (((i === 13 || i === 14) && elbowsSwapped) || ((i === 15 || i === 16) && wristsSwapped)) {
        landmarks[i] = { ...p, visibility: 0 };
        continue;
      }
      const elapsed = t - prior.time;
      const travel = distance(p, prior.raw) / scale;
      const limit = travelLimit(i, elapsed) * (strong ? 1 : 0.55);
      // Test bone stretch only when the parent is trustworthy. An isolated
      // elbow spike must not invalidate a stationary wrist or shoulder.
      const parent = i >= 13 && i <= 16 ? i - 2 : undefined;
      const before = parent === undefined ? undefined : tracks.get(parent);
      const after = parent === undefined ? undefined : accepted.get(parent);
      const stretched =
        before &&
        after &&
        before.time === prior.time &&
        travel > 0.13 &&
        Math.abs(distance(p, after.raw) - distance(prior.raw, before.raw)) > 0.18 * scale;
      if (travel > limit || stretched) {
        if (strong && candidate && distance(p, candidate) < scale * travelLimit(i, dt) * 0.65) {
          accepted.set(i, { raw: p, shown: p, time: t });
        } else {
          if (strong) pending.set(i, p);
          landmarks[i] = { ...p, visibility: 0 };
        }
        continue;
      }
      const q = prior.shown;
      const speed = (distance(p, q) * 1000) / (scale * elapsed);
      const fast = Math.min(1, Math.max(0, (speed - 0.47) / 0.58));
      const weight = 1 - Math.exp(-elapsed / (100 - 90 * fast));
      const shown = { ...p, x: q.x + weight * (p.x - q.x), y: q.y + weight * (p.y - q.y) };
      landmarks[i] = shown;
      if (strong) accepted.set(i, { raw: p, shown, time: t });
    }
    for (const [i, track] of accepted) tracks.set(i, track);
    return { ...frame, landmarks };
  };
}
