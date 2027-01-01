import { describe, expect, it } from 'vitest';
import { createSessionRecorder } from '../../src/analysis/recorder';
import { pullSummary } from '../../src/analysis/pullFeedback';
import { restoreAnalysis } from '../../src/analysis/restore';
import { bilateralRaise, latPulldown } from '../../src/config';
import tracks from '../../src/pose/demo/tracks.json';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { createPulldownAnalyzer, measurePull, pullConfig } from '../../src/motion/pulldown';
import { pullDemoFrame } from '../../src/pose/demo/pullSequence';
import { createPullTracker } from '../../src/session/pullTracking';
import type { PracticeSample } from '../../src/session/tracking';
import type { PoseFrame } from '../../src/types';

const required = latPulldown.requiredLandmarkIndices;
const top = { flexion: 16, wristHeight: 1.37, elbowHeight: .64 };
const mid = { flexion: 60, wristHeight: .89, elbowHeight: .3 };
const bottom = { flexion: 105, wristHeight: .22, elbowHeight: -.36 };

function machine() {
  const analyzer = createPulldownAnalyzer();
  let t = 0;
  function step(left = top, right = left, dt = 100) {
    t += dt;
    return analyzer.update(t, [left, right], 'reliable');
  }
  function hold(left = top, right = left, n = 4) {
    for (let i = 1; i < n; i++) step(left, right);
    return step(left, right);
  }
  return { step, hold, missing: (dt = 100) => analyzer.update(t += dt, null, 'limited') };
}

function sequence(ms: number, step = 50, alter?: (f: PoseFrame) => void, trial = false) {
  const tracker = createPullTracker(required, trial);
  const recorder = createSessionRecorder(latPulldown.metric, pullConfig.ready);
  const results: PracticeSample[] = [];
  for (let t = 0; t <= ms; t += step) {
    const frame = pullDemoFrame(t);
    alter?.(frame);
    const sample = tracker.update(frame);
    const { motion, reliability, cancelled } = sample;
    if (sample.calibrated) recorder.push(t, motion, reliability.status, motion.repCount, cancelled);
    results.push(sample);
  }
  return { results, last: results.at(-1)!, report: recorder.report() };
}

describe('seated front pulldown measurements', () => {
  it('uses the elbow vertex, pixel aspect and shoulder-width distances without hips', () => {
    const f: PoseFrame = { imageWidth: 800, imageHeight: 400, timestampMs: 0, landmarks: [] };
    for (const i of [0, 1]) {
      const sign = i ? -1 : 1;
      const point = (x: number, y: number) => ({ x: .5 + sign * x / 800, y: y / 400, z: 0, visibility: 1 });
      f.landmarks[11 + i] = point(100, 240);
      f.landmarks[13 + i] = point(180, 160);
      f.landmarks[15 + i] = point(180, 60);
    }
    expect(measurePull(f)?.[0].flexion).toBeCloseTo(45);
    expect(measurePull(f)?.[1].wristHeight).toBeCloseTo(.9);
    f.landmarks[15] = { ...f.landmarks[13] };
    expect(measurePull(f)).toBeNull();
    expect(measurePull({ ...f, landmarks: [] })).toBeNull();
  });

  it('keeps the starting shoulder scale throughout a pull and rejects a large scale discontinuity', () => {
    const original = sequence(6000).report.repetitions[0].wristDrop!;
    const shifted = sequence(6000, 50, f => {
      // Reproject both arms horizontally with a changing shoulder span.
      const amount = Math.min(1, (f.timestampMs - 1100) / 650, (5550 - f.timestampMs) / 650);
      for (const i of required) f.landmarks[i].x += (i % 2 ? -1 : 1) * .02 * Math.max(0, amount);
    });
    expect(shifted.last.motion.repCount).toBe(1);
    expect(shifted.report.repetitions[0].wristDrop![0]).toBeCloseTo(original[0]!);
    const changed = sequence(6000, 50, f => {
      if (f.timestampMs > 1450 && f.timestampMs < 3850)
        for (const i of required) f.landmarks[i].x += (i % 2 ? -1 : 1) * .05;
    });
    expect(changed.last.motion.repCount).toBe(0);
  });

  it('accepts a bench obscuring the hips but requires both wrists', () => {
    const { last } = sequence(6000, 50, f => { f.landmarks.length = 17; });
    expect(last.motion.repCount).toBe(1);
    const blocked = sequence(6000, 50, f => { f.landmarks[16].visibility = .18; });
    expect(blocked.last.hint).toContain('右手腕');
    expect(blocked.last.calibrated).toBe(false);
    expect(blocked.last.motion.repCount).toBe(0);
  });

  it('drops a wrist swap even if MediaPipe assigns high visibility to both hands', () => {
    const { last, results } = sequence(6000, 50, f => {
      if (f.timestampMs < 2500 || f.timestampMs > 3000) return;
      const a = f.landmarks;
      [a[15], a[16]] = [a[16], a[15]];
    });
    expect(results.some(r => r.hint.includes('交叉'))).toBe(true);
    expect(last.motion.repCount).toBe(0);
  });

  it('does not confuse the two exercises in either direction', () => {
    const pullTracker = createPullTracker(required);
    const raiseTracker = createPracticeTracker(bilateralRaise.requiredLandmarkIndices);
    const ids = [11, 12, 13, 14, 15, 16, 23, 24];
    for (const [i, points] of tracks.front.entries()) {
      const t = i * 1000 / 30;
      const frame: PoseFrame = { timestampMs: t, imageWidth: 1080, imageHeight: 840, landmarks: [] };
      points.forEach(([x, y], j) => {
        frame.landmarks[ids[j]] = { x: x / 1080, y: (y - 32) / 840, z: 0, visibility: 1 };
      });
      expect(pullTracker.update(frame).motion.repCount).toBe(0);
      expect(raiseTracker.update(pullDemoFrame(t)).motion.repCount).toBe(0);
    }
  });

  it('rejects a cropped top, tiny shoulder span and sudden shoulder swap', () => {
    const tracker = createPullTracker(required);
    const edge = pullDemoFrame(0);
    edge.landmarks[15].y = .003;
    expect(tracker.update(edge).guide).toBe('up');
    const tiny = pullDemoFrame(50);
    tiny.landmarks[12].x = tiny.landmarks[11].x - .01;
    expect(measurePull(tiny)).toBeNull();
    const steady = createPullTracker(required);
    steady.update(pullDemoFrame(0));
    const swap = pullDemoFrame(300);
    for (const i of [11, 13, 15]) [swap.landmarks[i], swap.landmarks[i + 1]] = [swap.landmarks[i + 1], swap.landmarks[i]];
    expect(steady.update(swap).reliability.status).toBe('invalid');
  });
});

describe('two-arm pulldown cycle', () => {
  it('guards configuration and report units against malformed values', () => {
    expect(() => createPulldownAnalyzer({ exit: 80 })).toThrow(RangeError);
    expect(() => createPulldownAnalyzer({ smoothMs: NaN })).toThrow(RangeError);
    const { report } = sequence(6000);
    const rep = report.repetitions[0];
    expect(restoreAnalysis({ ...report, metric: 'unknown' })).toBeUndefined();
    expect(restoreAnalysis({ ...report, repetitions: [{ ...rep, targetLagMs: -5 }] })).toBeUndefined();
    expect(restoreAnalysis({ ...report, repetitions: [{ ...rep, wristDrop: [1, -1] }] })).toBeUndefined();
  });

  it.each([33, 50, 100, 150, 200])('counts exactly twice at %i ms per sample, including the animated preview', dt => {
    const { results, last, report } = sequence(12000, dt);
    const unique = [...new Set(results.map(r => r.motion.stage))];
    expect(unique).toEqual(['unknown', 'ready', 'raising', 'holding', 'returning']);
    expect(results.find(s => s.motion.stage === 'holding')?.motion.repCount).toBe(0);
    expect(last.motion.repCount).toBe(2);
    expect(report.repetitions).toHaveLength(2);
    expect(report.statistics.evaluable).toBe(2);
    expect(report.metric).toBe('elbow-flexion');
    expect(pullSummary(report).travel[0]).toBeGreaterThan(1);
    expect(pullSummary(report).lag).toBe(0);
    expect(restoreAnalysis(JSON.parse(JSON.stringify(report)))?.repetitions).toEqual(report.repetitions);
  });

  it('requires a stable overhead start, both wrists descending and both elbows down', () => {
    const { hold } = machine();
    expect(hold(bottom).motion.stage).toBe('unknown');
    hold();
    expect(hold({ ...bottom, wristHeight: top.wristHeight }).motion.stage).toBe('ready');
    hold(mid);
    expect(hold({ ...bottom, elbowHeight: .27 }).motion.stage).toBe('raising');
    expect(hold({ ...bottom, wristHeight: .69 }).motion.stage).toBe('raising');
    expect(hold().motion.repCount).toBe(0);
  });

  it('rejects folding the forearms down or bending the elbows without upper-arm travel', () => {
    const { hold } = machine();
    hold({ ...top, elbowHeight: .23 });
    hold({ ...mid, elbowHeight: .2 });
    expect(hold({ ...bottom, elbowHeight: .1 }).motion.stage).toBe('raising');
    expect(hold({ ...bottom, wristHeight: -.6 }).motion.stage).toBe('raising');
    expect(hold().motion.repCount).toBe(0);
  });

  it('ignores a single-frame peak and incomplete pulls', () => {
    const { step, hold } = machine();
    hold();
    hold(mid);
    step(bottom);
    hold(mid);
    expect(hold().motion.repCount).toBe(0);
    hold(mid);
    hold(bottom);
    expect(hold(mid).motion.repCount).toBe(0);
    expect(hold({ ...top, wristHeight: .94 }).motion.repCount).toBe(0);
    expect(hold().motion.repCount).toBe(1);
    expect(hold().motion.repCount).toBe(1);
  });

  it('measures asynchronous target entry without mixing alternating arms', () => {
    const { hold } = machine();
    hold();
    hold(mid);
    expect(hold(bottom, mid, 3).motion.waitingFor).toBe('right');
    expect(hold(bottom).motion.pull?.targetLagMs).toBe(300);
    hold(mid);
    expect(hold().motion.repCount).toBe(1);
    hold(bottom, top, 10);
    hold(top, bottom, 10);
    expect(hold().motion.repCount).toBe(1);
  });

  it('rejects the late arm even when the first sample past the deadline has both arms in range', () => {
    const { hold, step } = machine();
    hold();
    hold(mid);
    hold(bottom, mid, 7);
    expect(step(bottom).motion.outOfSync).toBe(true);
    hold(bottom);
    hold(mid);
    expect(hold().motion.repCount).toBe(0);
  });

  it('recognizes a sustained upward reversal while the elbow is still flexed, with no early count', () => {
    const { hold } = machine();
    hold();
    hold(mid);
    hold(bottom);
    const returning = { ...bottom, flexion: 91, wristHeight: .45 };
    const result = hold(returning);
    expect(result.motion.stage).toBe('returning');
    expect(result.motion.repCount).toBe(0);
    expect(hold(returning).motion.stage).toBe('returning');
    expect(hold().motion.repCount).toBe(1);
  });

  it('blocks a new downstroke after an incomplete return', () => {
    const { hold } = machine();
    hold();
    hold(mid);
    hold(bottom);
    hold(mid);
    hold(bottom);
    hold(mid);
    expect(hold().motion.repCount).toBe(0);
  });

  it('freezes for short limited input, aborts discontinuities and preserves prior repetitions', () => {
    const { hold, missing, step } = machine();
    hold();
    hold(mid);
    expect(missing().motion.valid).toBe(false);
    hold(mid);
    hold(bottom);
    hold(mid);
    expect(hold().motion.repCount).toBe(1);
    hold(mid);
    missing();
    expect(step(bottom).cancelled).toContain('不连续');
    hold(mid);
    expect(hold().motion.repCount).toBe(1);
    hold(mid);
    expect(step(bottom, bottom, 501).cancelled).toContain('时间不连续');
    expect(hold().motion.repCount).toBe(1);
  });

  it.each(['limited', 'invalid'])('does not join phases across %s frames and re-arms from overhead', kind => {
    const { report, last } = sequence(12000, 50, frame => {
      if (frame.timestampMs < 2700 || frame.timestampMs > 3300) return;
      if (kind === 'invalid') frame.landmarks = [];
      else frame.landmarks[15].visibility = .1;
    });
    expect(last.motion.repCount).toBe(1);
    expect(report.repetitions.map(r => r.completed)).toEqual([false, true]);
    expect(report.samples.find(s => s.quality === kind)?.angles).toEqual([null, null]);
    expect(report.statistics.evaluable).toBe(1);
  });

  it('explains the wrist and elbow gates at adequate flexion', () => {
    const { hold } = machine();
    hold();
    hold(mid);
    expect(hold({ ...bottom, wristHeight: .95 }).hint).toContain('手腕下移');
    expect(hold({ ...bottom, wristHeight: .5, elbowHeight: .2 }).hint).toContain('肘部位置');
    expect(hold().motion.repCount).toBe(0);
  });

  it('keeps angle coverage and interruption counts after storage', () => {
    const { report } = sequence(6000, 50, f => {
      if (f.timestampMs === 2800) f.landmarks = [];
    });
    expect(report.evidence).toMatchObject({ interruptions: 1, recoveries: 1 });
    expect(report.evidence!.angleFrames).toBeLessThan(report.samples.length);
    expect(restoreAnalysis(JSON.parse(JSON.stringify(report)))?.evidence).toEqual(report.evidence);
    expect(restoreAnalysis({ ...report, evidence: {angleFrames: -1} })?.evidence).toBeUndefined();
  });

  it('gives visual cues for sustained asymmetry and a long return without instructing a raise', () => {
    const { hold } = machine();
    hold();
    hold(mid);
    expect(hold(bottom, mid).hint).toContain('右肘');
    hold(bottom);
    hold(mid);
    expect(hold(mid, mid, 30).hint).toContain('上方起点');
    expect(hold().motion.repCount).toBe(1);
  });

  it('cannot count from a repeated camera timestamp after reaching the target', () => {
    const { step, hold } = machine();
    hold();
    hold(mid);
    hold(bottom);
    expect(step(mid, mid, 0).cancelled).toContain('时间');
    hold(mid);
    expect(hold().motion.repCount).toBe(0);
  });

  it('does not count trial calibration or send trial frames to the report', () => {
    const { results, last, report } = sequence(12000, 50, undefined, true);
    expect(results.slice(0, 90).every(s => s.trial && !s.calibrated)).toBe(true);
    expect(last.trial).toBe(false);
    expect(last.motion.repCount).toBe(1);
    expect(report.repetitions).toHaveLength(1);
    expect(report.samples.length).toBeLessThan(150);
  });
});
