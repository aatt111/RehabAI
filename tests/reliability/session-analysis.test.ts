import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSessionRecorder } from '../../src/analysis/recorder';
import { sessionFeedback } from '../../src/analysis/feedback';
import { createSessionRepository } from '../../src/storage';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import type { AnglePair, Quality } from '../../src/analysis/types';
import type { MotionStage, SessionSummary } from '../../src/types';
import { sequence } from '../session/raises';

const motion = (stage: MotionStage, angles: AnglePair) => ({
  stage, angleDeg: null, repCount: 0, valid: angles.every(angle => angle !== null),
  leftAngleDeg: angles[0], rightAngleDeg: angles[1],
});
const ready = motion('ready', [10, 20]);

function cycle(recorder: ReturnType<typeof createSessionRecorder>, offset = 0, repetitions = 0,
  speed = 1, step = 100, peaks: AnglePair = [90, 90], missing: number[] = []) {
  for (let t = 0; t <= 1100; t += step) {
    const stage = t <= 100 || t === 1100 ? 'ready' : t < 500 ? 'raising' : t < 700 ? 'holding' : 'returning';
    const fraction = Math.max(0, Math.min(1, (t - 100) / 400, (1100 - t) / 400));
    const angles: AnglePair = missing.includes(t) ? [null, null] : [
      10 + (peaks[0]! - 10) * fraction, 20 + (peaks[1]! - 20) * fraction,
    ];
    recorder.push(offset + t * speed, motion(stage, angles), missing.includes(t) ? 'invalid' : 'reliable',
      repetitions + (t === 1100 ? 1 : 0));
  }
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('V1.1 repetition and group analysis', () => {
  it.each([25, 50, 100])('uses actual timestamps at %i ms sample intervals', step => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, step);
    const report = recorder.report();
    expect(report.repetitions).toHaveLength(1);
    const rep = report.repetitions[0];
    expect(rep).toMatchObject({
      completed: true, evaluable: true, startMs: 100, endMs: 1100,
      startAngles: [10, 20], peaks: [90, 90], amplitudes: [80, 70], peakDifference: 0,
      raisingMs: 400, topMs: 200, holdingMs: null, returningMs: 400,
      raisingSpeed: [200, 175], returningSpeed: [200, 175], angleCoverage: 1, reliableRatio: 1,
    });
    expect(rep.meanAngleDifference).toBeCloseTo(4);
    expect(report.statistics).toMatchObject({
      averageAmplitude: [80, 70], meanAmplitudeDifference: 10,
      averageDurationMs: 1000, durationCv: null, amplitudeChange: null,
    });
    const feedback = sessionFeedback(report);
    expect(feedback.recap.join(' ')).toContain('右臂比另一侧少抬了 10°');
    expect(feedback.nextPractice).toContain('先看右臂的实时角度');
  });

  it('describes decreasing amplitudes and faster but variable repetitions', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1.4, 100, [100, 110]);
    cycle(recorder, 2000, 1, 1, 100, [90, 100]);
    cycle(recorder, 3600, 2, 0.6, 100, [80, 85]);
    const report = recorder.report();
    expect(report.statistics).toMatchObject({
      evaluable: 3, averageDurationMs: 1000, durationChangeMs: -800, amplitudeChange: -22.5,
    });
    expect(report.statistics.durationCv).toBeCloseTo(32.66, 1);
    expect(report.statistics.amplitudeStdDev).toBeCloseTo(9.2, 1);
    expect(sessionFeedback(report).recap.join(' ')).not.toContain('后半段');
    expect(sessionFeedback(report).recap.join(' ')).toContain('第 1 次抬得最高（约 105°），第 3 次抬得最低（约 82.5°）');
    cycle(recorder, 5100, 3, 0.6, 100, [75, 80]);
    const trend = sessionFeedback(recorder.report());
    expect(trend.recap.join(' ')).toMatch(/后半段，平均每次比前半段少抬了/);
    expect(trend.nextPractice).toContain('用前几次在练习计划内抬到的高度作参照');
  });

  it('does not rank an obscured peak and handles ties without inventing a higher attempt', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, 100, [80, 90]);
    cycle(recorder, 1600, 1, 1, 100, [90, 80]);
    cycle(recorder, 3200, 2, 1, 100, [100, 105], [400, 500, 600]);
    const { recap, nextPractice } = sessionFeedback(recorder.report());
    const text = recap.join(' ');
    expect(text).toContain('看得清的这 2 次，双臂抬到的高度差不多');
    expect(text).not.toContain('第 3 次抬得最高');
    expect(nextPractice).toContain('勾选「先试抬一次，不计次数」');
  });

  it('describes consistent amplitude and pace from comparable repetitions without inventing an angle target', () => {
    const recorder = createSessionRecorder();
    for (let i = 0; i < 4; i++) cycle(recorder, i * 1800, i, 1, 100, [90, 100]);
    const { recap, nextPractice } = sessionFeedback(recorder.report());
    const text = recap.join(' ');
    expect(text).toContain('每次抬到的高度和快慢都挺接近');
    expect(text).not.toMatch(/距.*还差|过快|标准/);
    expect(nextPractice).toContain('用这次的抬手高度和放下节奏作参照');
  });

  it('reports a faster second half as a comparison against the earlier reps, without judging the speed', () => {
    const recorder = createSessionRecorder();
    for (let i = 0; i < 4; i++) cycle(recorder, i * 2000, i, i < 2 ? 1.2 : .7, 100, [90, 100]);
    const { recap, nextPractice } = sessionFeedback(recorder.report());
    const text = recap.join(' ');
    expect(text).toContain('后半段，平均每次比前半段快了 0.5 秒');
    expect(text).not.toMatch(/过快|疲劳/);
    expect(nextPractice).toContain('做到后半段时，也照这个节奏');
  });

  it('identifies which arm actually moved farther when the difference has a consistent direction', () => {
    const recorder = createSessionRecorder();
    for (let i = 0; i < 3; i++) cycle(recorder, i * 1800, i, 1, 100, [85, 108]);
    const { recap, nextPractice } = sessionFeedback(recorder.report());
    expect(recap.join(' ')).toContain('左臂比另一侧平均少抬了 13°');
    expect(nextPractice).toContain('先看左臂的实时角度');
  });

  it('excludes departure angles that arrive before B confirms the raising stage', () => {
    const recorder = createSessionRecorder();
    recorder.prime(900, ready, 'reliable');
    recorder.push(1000, ready, 'reliable', 0);
    for (let t = 1100; t <= 1500; t += 100) recorder.push(t, motion('ready', [27, 29]), 'reliable', 0);
    recorder.push(1600, motion('raising', [43, 45]), 'reliable', 0);
    recorder.push(1700, motion('holding', [90, 90]), 'reliable', 0);
    recorder.push(1800, motion('returning', [50, 50]), 'reliable', 0);
    recorder.push(1900, ready, 'reliable', 1);
    expect(recorder.report().repetitions[0]).toMatchObject({ startAngles: [10, 20], amplitudes: [80, 70] });
  });

  it('keeps completed counts apart from missing coverage and separates an unfinished attempt', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, 100, [90, 90], [400, 500, 600]);
    recorder.push(1200, ready, 'reliable', 1);
    recorder.push(1300, motion('raising', [40, 50]), 'reliable', 1);
    recorder.endSegment(1400);
    const report = recorder.report();
    expect(report.statistics).toMatchObject({ evaluable: 0, unevaluable: 1, incomplete: 1 });
    expect(report.repetitions[0].reasons).toContain('可用角度覆盖不足');
    expect(report.repetitions[1].completed).toBe(false);
    expect(report.samples.filter(sample => sample.quality === 'invalid').every(sample => sample.angles[0] === null)).toBe(true);
    expect(new Set(report.repetitions.map(rep => rep.id)).size).toBe(2);
  });

  it('preserves missing intervals, extrema and boundaries when the chart is compressed', () => {
    const recorder = createSessionRecorder();
    for (let i = 0; i < 9000; i++) {
      const t = i * 33 + (i >= 4500 ? 2000 : 0);
      const a: AnglePair = i === 4400 ? [null, null] : [i === 4100 ? 175 : 25, i === 4101 ? 5 : 40];
      const quality: Quality = i === 4400 ? 'invalid' : 'reliable';
      recorder.push(t, motion('ready', a), quality, 0);
    }
    const report = recorder.report();
    expect(report.samples.length).toBeLessThan(3200);
    expect(report.samples.some(s => s.angles[0] === 175)).toBe(true);
    expect(report.samples.some(s => s.angles[1] === 5)).toBe(true);
    expect(report.samples.some(s => s.angles[0] === null)).toBe(true);
    expect(report.spans.some(s => s.quality === 'gap' && s.endMs - s.startMs > 500)).toBe(true);
    expect(report.frames.invalid).toBe(1);
  });

  it.each(['normal', 'wrist300', 'absent', 'single'])('observes %s tracker output without changing its count', kind => {
    const live = createPracticeTracker([11, 12, 13, 14, 15, 16, 23, 24]);
    const baseline = createPracticeTracker([11, 12, 13, 14, 15, 16, 23, 24]);
    const recorder = createSessionRecorder();
    let expected = 0;
    for (const frame of sequence(kind, 30)) {
      expected = baseline.update(frame).motion.repCount;
      const sample = live.update(frame);
      if (sample.calibrated) recorder.push(frame.timestampMs, sample.motion, sample.reliability.status, sample.motion.repCount, sample.cancelled);
      expect(sample.motion.repCount).toBe(expected);
    }
    const report = recorder.report();
    expect(report.repetitions.filter(rep => rep.completed)).toHaveLength(expected);
    if (kind === 'normal') expect(report.statistics.evaluable).toBe(1);
  });
});

describe('V1.1 report persistence', () => {
  const legacy: SessionSummary = {
    id: 'legacy', exerciseId: 'bilateral-raise', startedAt: '2026-01-01T00:00:00Z',
    endedAt: '2026-01-01T00:00:02Z', durationMs: 2000, validRepCount: 1,
    unevaluableRepCount: 0, reliableFrameRatio: 1, source: 'live',
  };

  it('reads legacy and current records, isolates a corrupt analysis, and preserves saved statistics', async () => {
    const repository = createSessionRepository();
    const recorder = createSessionRecorder();
    cycle(recorder);
    const analysis = { ...recorder.report(), angleTarget: { degrees: 95, source: 'guidance' as const } };
    await repository.save(legacy);
    await repository.save({ ...legacy, id: 'current', analysis });
    expect(await repository.get('legacy')).toEqual(legacy);
    expect(await repository.get('current')).toEqual({ ...legacy, id: 'current', analysis });
    expect(sessionFeedback((await repository.get('current'))!.analysis!).recap.join(' ')).toContain('离指导目标还差 5°');
    localStorage.setItem('rehabai.sessions.v1', JSON.stringify([
      legacy, { ...legacy, id: 'bad', analysis: { version: 1, samples: 'bad' } },
    ]));
    expect(await repository.get('bad')).toEqual({ ...legacy, id: 'bad' });
    expect(await repository.get('legacy')).toEqual(legacy);
  });

  it('explains an observed per-arm deficit without inferring a hidden peak', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, 100, [85, 73]);
    cycle(recorder, 1700, 1, 1, 100, [84, 60], [400, 500, 600]);
    const report = { ...recorder.report(), angleTarget: { degrees: 80, source: 'guidance' as const } };
    const { recap, nextPractice } = sessionFeedback(report);
    const text = recap.join(' ');
    expect(text).toContain('你完成了 2 次。其中 1 次拍得够完整，可以细看');
    expect(text).toContain('第 1 次，左臂到目标了，右臂抬到 73°，离指导目标还差 7°');
    expect(text).toContain('第 2 次有一段没拍清');
    expect(text).not.toContain('还差 20°');
    expect(nextPractice).toContain('如果出了画，再往后站一点');
    expect(sessionFeedback(createSessionRecorder().report()).recap.join(' ')).toContain('没有拍到足够完整的动作');
  });

  it('explains a completed set with no usable repetitions without offering a correction', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, 100, [85, 55], [400, 500, 600]);
    const report = { ...recorder.report(), angleTarget: { degrees: 80, source: 'guidance' as const } };
    const { recap, nextPractice } = sessionFeedback(report);
    expect(recap).toEqual(['你完成了 1 次。', '第 1 次有一段没拍清，最高抬到哪儿还没法确认。']);
    expect(nextPractice).toContain('先试抬一次，不计次数');
  });

  it('suggests checking the saved angle only when the practice has a guidance target', () => {
    const recorder = createSessionRecorder();
    cycle(recorder, 0, 0, 1, 100, [85, 73]);
    const report = recorder.report();
    const guided = sessionFeedback({ ...report, angleTarget: { degrees: 80, source: 'guidance' } });
    expect(guided.nextPractice).toContain('先留意右臂');
    expect(guided.nextPractice).toContain('向 80° 靠近');
    const counting = sessionFeedback({ ...report, angleTarget: { degrees: 80, source: 'counting' } });
    expect(counting.recap.join(' ')).toContain('离计次区还差 7°');
    expect(counting.nextPractice).toContain('对照屏幕上的左右角度');
    expect(counting.nextPractice).not.toContain('80°');
  });

  it('retains old records if the browser rejects a larger write and rejects demo saves', async () => {
    const repository = createSessionRepository();
    await repository.save(legacy);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    await expect(repository.save({ ...legacy, id: 'current', analysis: createSessionRecorder().report() })).rejects.toThrow('quota');
    expect(await repository.list()).toEqual([legacy]);
    expect(write).toHaveBeenCalledTimes(1);
    await expect(repository.save({ ...legacy, id: 'demo', source: 'demo' })).rejects.toThrow();
  });
});
