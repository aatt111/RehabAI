import { expect, it } from 'vitest';
import { createDisplayFilter } from '../../src/pose/display';
import { segments } from '../../src/pose/anatomy/segments';
import { project } from '../../src/pose/anatomy/geometry';
import { pose, sequence } from '../session/raises';

it.each([11, 13, 15, 23] as const)(
  'rejects a single displacement of joint %i and restores it on the next observation',
  (id) => {
    const filter = createDisplayFilter();
    filter(pose(0, 20));
    const spike = pose(33, 20);
    spike.landmarks[id].x -= 0.24;
    const copy = structuredClone(spike);
    const frame = filter(spike);
    expect(segments(frame).points.has(id)).toBe(false);
    expect(project(frame)[id]).toBeUndefined();
    expect(segments(frame).edges).toContainEqual([12, 14]);
    expect(spike).toEqual(copy);
    expect(segments(filter(pose(66, 20))).edges).toHaveLength(8);
  },
);

it('does not pull the shoulder toward a weak elbow or a wrist on the wrong side', () => {
  const filter = createDisplayFilter();
  filter(pose(1, 30));
  const bad = pose(34, 30);
  bad.landmarks[13].visibility = 0.45;
  bad.landmarks[13].x -= 0.16;
  const drawn = filter(bad);
  expect(segments(drawn).points.has(13)).toBe(false);
  const next = pose(67, 30);
  const p = next.landmarks;
  [p[15], p[16]] = [p[16], p[15]];
  const swapped = filter(next);
  expect(segments(swapped).points.has(15)).toBe(false);
  expect(segments(swapped).points.has(16)).toBe(false);
  expect(segments(swapped).edges).toContainEqual([11, 13]);
  expect(segments(filter(pose(100, 30))).edges).toHaveLength(8);
});

it('accepts a confirmed move and clears history on loss, resize, or a clock discontinuity', () => {
  const filter = createDisplayFilter();
  filter(pose(0, 0));
  const moved = (t: number) => {
    const f = pose(t, 0);
    for (const p of f.landmarks) p.x += 0.2;
    return f;
  };
  expect(project(filter(moved(34)))[11]).toBeUndefined();
  expect(filter(moved(67)).landmarks[11].x).toBeCloseTo(0.8);
  expect(filter({ ...pose(100, 0), landmarks: [] }).landmarks).toHaveLength(0);
  expect(filter(pose(133, 0))).toEqual(pose(133, 0));
  expect(filter(moved(500))).toEqual(moved(500));
  expect(filter(pose(400, 0))).toEqual(pose(400, 0));
  const resized = { ...moved(433), imageWidth: 480 };
  expect(filter(resized)).toEqual(resized);
});

it('dampens stationary noise but follows real bilateral movement at different frame rates', () => {
  const filter = createDisplayFilter();
  let worst = 0;
  for (let n = 0; n < 60; n++) {
    const f = pose(n * 33, 0);
    f.landmarks[15].x += (n % 2 ? 1 : -1) * 0.004;
    const x = filter(f).landmarks[15].x;
    if (n > 10) worst = Math.max(worst, Math.abs(x - 0.6));
  }
  expect(worst).toBeLessThan(0.0015);
  for (const fps of [10, 15, 30, 60]) {
    const smooth = createDisplayFilter();
    for (const f of sequence('fast', fps)) {
      const out = smooth(f);
      expect(segments(out).edges).toHaveLength(8);
      const a = out.landmarks[15],
        b = f.landmarks[15];
      expect(Math.hypot((a.x - b.x) * 640, (a.y - b.y) * 480)).toBeLessThan(10);
    }
  }
});

it('never learns a hidden wrist or uses a weak observation to confirm a relocation', () => {
  const display = createDisplayFilter();
  display(pose(0, 20));
  for (const t of [33, 66, 99]) {
    const bad = pose(t, 20);
    bad.landmarks[15].x -= 0.4;
    const hidden = t === 33 ? [15] : [];
    if (t === 99) bad.landmarks[15].visibility = 0.44;
    const shown = display(bad, hidden);
    expect(segments(shown, hidden).points.has(15)).toBe(false);
    expect(project(shown, hidden)[15]).toBeUndefined();
  }
  expect(segments(display(pose(132, 20))).edges).toHaveLength(8);
});

it('rejects a repeated left/right arm swap while the torso stays fixed', () => {
  const display = createDisplayFilter();
  display(pose(0, 45));
  for (const t of [33, 66, 99, 132]) {
    const swapped = pose(t, 45);
    const p = swapped.landmarks;
    for (const i of [13, 15]) [p[i], p[i + 1]] = [p[i + 1], p[i]];
    const result = display(swapped);
    expect(segments(result).edges).toHaveLength(4);
    expect(project(result)[13]).toBeUndefined();
  }
  expect(segments(display(pose(165, 45))).edges).toHaveLength(8);
});

it('tracks a slow raise through short wrist occlusion without drawing missing points', () => {
  const display = createDisplayFilter();
  for (const frame of sequence('wrist300', 30)) {
    const shown = display(frame);
    expect(segments(shown).points.has(15)).toBe(frame.landmarks[15].visibility === 0.99);
    expect(segments(shown).edges).toContainEqual([12, 14]);
  }
});

it('handles a coherent reversal of the upper body when both hips are out of view', () => {
  const display = createDisplayFilter();
  display(pose(0, 30));
  const frame = pose(33, 30);
  for (const p of frame.landmarks) p.x = 1 - p.x;
  frame.landmarks[23].visibility = frame.landmarks[24].visibility = 0.1;
  expect(display(frame)).toEqual(frame);
});
