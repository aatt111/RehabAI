import { expect, it } from 'vitest';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { bilateralRaise } from '../../src/config';
import { negative, positive, rates, sequence } from './raises';

const tracker = (trial = false) => createPracticeTracker(bilateralRaise.requiredLandmarkIndices, trial);
for (const name of [...positive, ...negative]) {
  it(name + ' at 10/15/20/30 fps', () => {
    for (const fps of rates) {
      const run = tracker();
      const samples = sequence(name, fps).map(run.update);
      const count = samples.at(-1)!.motion.repCount;
      expect(count, name + ' at ' + fps).toBe(positive.includes(name) ? 1 : 0);
      expect(samples.filter((row) => row.cancelled).length).toBeLessThanOrEqual(1);
    }
  });
}

it.each(rates)('counts ten cycles at %i fps, excluding the initial trial', (fps) => {
  const run = tracker(true);
  for (let n = 0; n <= 10; n++) {
    const series = sequence(n % 2 ? 'elbow' : 'normal', fps).map((f) =>
      run.update({ ...f, timestampMs: f.timestampMs + 4400 * n }),
    );
    if (n === 0) expect(series.some((s) => s.guide === 'return')).toBe(true);
    expect(series.at(-1)?.motion.repCount).toBe(n);
    expect(series.filter((s) => s.recovered)).toHaveLength(n % 2);
  }
});

it('does not manufacture a peak in a short gap or count it on re-entry', () => {
  const run = tracker();
  const rows = sequence('normal', 30).flatMap((f) => {
    const t = f.timestampMs;
    if (t > 1800 && t < 2200) return [];
    if (t >= 1550 && t <= 2500) f.landmarks[13].visibility = 0;
    return [run.update({ ...f, timestampMs: t >= 2200 ? t - 370 : t })];
  });
  expect(rows.at(-1)?.motion.repCount).toBe(0);
  expect(rows.filter((s) => s.cancelled).length).toBeLessThanOrEqual(1);
  const next = sequence('normal', 30).map((f) => run.update({ ...f, timestampMs: f.timestampMs + 4100 }));
  expect(next.at(-1)?.motion.repCount).toBe(1);
});

it('cancels a single prolonged absence once and retains the preceding complete repetition', () => {
  const run = tracker();
  sequence('normal', 20).forEach(run.update);
  const samples = sequence('absent', 20).map((f) => run.update({ ...f, timestampMs: f.timestampMs + 4400 }));
  expect(samples.filter((s) => s.cancelled)).toHaveLength(1);
  expect(samples.at(-1)?.motion.repCount).toBe(1);
});

it.each(rates)('recovers from a single empty frame at %i fps with real peak evidence', (fps) => {
  const run = tracker();
  const frames = sequence('normal', fps);
  frames[Math.round(fps * 1.25)].landmarks = [];
  const samples = frames.map(run.update);
  expect(samples.filter((r) => r.recovered)).toHaveLength(1);
  expect(samples.at(-1)?.motion.repCount).toBe(1);
});
it('requires outward motion, even if both unsigned shoulder angles reach the target', () => {
  const run = tracker();
  const frames = sequence('normal', 20);
  for (const frame of frames)
    for (const i of [0, 1]) {
      for (const j of [13, 15, 17, 19, 21])
        frame.landmarks[j + i].x = 2 * frame.landmarks[11 + i].x - frame.landmarks[j + i].x;
    }
  expect(frames.map(run.update).at(-1)?.motion.repCount).toBe(0);
});

it('does not count trial samples after a skip until a fresh start is seen', () => {
  const run = tracker(true);
  const frames = sequence('normal', 20);
  frames.slice(0, 34).forEach(run.update);
  run.skipTrial();
  expect(frames.slice(34).map(run.update).at(-1)?.motion.repCount).toBe(0);
});
