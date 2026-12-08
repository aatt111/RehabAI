import { describe, expect, it } from 'vitest';
import type { PoseFrame } from '../../src/types';
import { createReliabilityEvaluator } from '../../src/reliability';
import { standingFlyDemo } from '../../src/pose/standing-fly-demo';

const frame = (timestampMs = 0, x = 0.4, y = 0.4): PoseFrame => ({
  timestampMs, imageWidth: 640, imageHeight: 480,
  landmarks: Array.from({ length: 33 }, () => ({ x, y, z: 0, visibility: 0.9 })),
});
const make = () => createReliabilityEvaluator({ requiredLandmarkIndices: [11, 13, 15] });

describe('E: reliability evaluator', () => {
  it('requires explicit exercise indices and keeps the uncalibrated score', () => {
    const evaluators = [
      createReliabilityEvaluator(),
      createReliabilityEvaluator({}),
      createReliabilityEvaluator({ minVisibility: 0.6 }),
    ];
    for (const evaluator of evaluators) {
      expect(evaluator.evaluate(frame())).toEqual({
        status: 'invalid', score: null, reasons: ['未提供当前练习的必需关键点配置'],
      });
    }
    expect(make().evaluate(frame())).toEqual({ status: 'reliable', score: null, reasons: [] });
  });
  it('uses the same explicit indices for array and options calls', () => {
    const input = frame();
    input.landmarks[16].visibility = 0.1;
    const indices = [16] as const;
    const fromArray = createReliabilityEvaluator(indices).evaluate(input);
    const fromOptions = createReliabilityEvaluator({ requiredLandmarkIndices: indices }).evaluate(input);
    expect(fromArray).toEqual({ status: 'limited', score: null, reasons: ['关键点 16 可见度不足'] });
    expect(fromOptions).toEqual(fromArray);
  });
  it('reports null and empty frames separately with or without exercise indices', () => {
    for (const evaluator of [createReliabilityEvaluator(), make()]) {
      expect(evaluator.evaluate(null)).toEqual({
        status: 'invalid', score: null, reasons: ['未取得新推理帧'],
      });
      expect(evaluator.evaluate({ ...frame(), landmarks: [] })).toEqual({
        status: 'invalid', score: null, reasons: ['已处理帧无有效人体关键点'],
      });
    }
  });
  it('distinguishes null from empty landmarks without interrupting on null', () => {
    const e = make();
    expect(e.evaluate(frame()).status).toBe('reliable');
    expect(e.evaluate(null)).toMatchObject({ status: 'invalid', reasons: ['未取得新推理帧'] });
    expect(e.evaluate(frame(33, 0.41)).status).toBe('reliable');
    expect(e.evaluate({ ...frame(66), landmarks: [] }).reasons).toEqual(['已处理帧无有效人体关键点']);
    expect(e.evaluate(frame(99)).status).toBe('limited');
    expect(e.evaluate(frame(132)).status).toBe('reliable');
  });
  it('rejects missing required points and invalid configured indices', () => {
    expect(make().evaluate({ ...frame(), landmarks: frame().landmarks.slice(0, 15) }).reasons).toContain('必需关键点 15 缺失');
    const invalidOptions = [
      { requiredLandmarkIndices: [] },
      { requiredLandmarkIndices: [-1] },
      { requiredLandmarkIndices: [33] },
      { requiredLandmarkIndices: [1.5] },
      { requiredLandmarkIndices: [16], minVisibility: 1.1 },
      { maxGapMs: 0 },
    ];
    for (const evaluator of [
      createReliabilityEvaluator([]),
      ...invalidOptions.map(options => createReliabilityEvaluator(options)),
    ]) {
      expect(evaluator.evaluate(frame())).toEqual({
        status: 'invalid', score: null, reasons: ['可信评价配置非法：请检查必需点索引和阈值'],
      });
    }
  });
  it('distinguishes missing and low visibility, including zero', () => {
    const input = frame();
    delete input.landmarks[11].visibility;
    input.landmarks[13].visibility = 0;
    expect(make().evaluate(input)).toEqual({ status: 'limited', score: null,
      reasons: ['关键点 11 可见度缺省', '关键点 13 可见度不足'] });
  });
  it('rejects illegal coordinates and visibility', () => {
    for (const value of [NaN, Infinity]) {
      const input = frame(); input.landmarks[11].x = value;
      expect(make().evaluate(input).status).toBe('invalid');
    }
    for (const value of [NaN, Infinity, -0.01, 1.01]) {
      const input = frame(); input.landmarks[11].visibility = value;
      expect(make().evaluate(input).status).toBe('invalid');
    }
    const input = frame(); input.landmarks[11].x = -0.1;
    expect(make().evaluate(input).status).toBe('limited');
  });
  it('allows normal movement, rejects a jump, and rebuilds the baseline', () => {
    const e = make(); e.evaluate(frame());
    expect(e.evaluate(frame(40, 0.43)).status).toBe('reliable');
    expect(e.evaluate(frame(80, 0.85)).reasons).toContain('关键点 11 帧间坐标明显跳变');
    expect(e.evaluate(frame(120, 0.44)).status).toBe('limited');
    expect(e.evaluate(frame(160, 0.45)).status).toBe('reliable');
  });
  it('uses elapsed time, not a fixed per-frame displacement', () => {
    const fast = make(); const slow = make();
    fast.evaluate(frame()); slow.evaluate(frame());
    expect(fast.evaluate(frame(20, 0.6)).status).toBe('limited');
    expect(slow.evaluate(frame(200, 0.6)).status).toBe('reliable');
  });
  it('corrects for aspect ratio', () => {
    const wide = make(); const tall = make();
    const dimensions = (f: PoseFrame, width: number, height: number) => ({ ...f, imageWidth: width, imageHeight: height });
    wide.evaluate(dimensions(frame(), 1600, 400)); tall.evaluate(dimensions(frame(), 400, 1600));
    expect(wide.evaluate(dimensions(frame(40, 0.6), 1600, 400)).status).toBe('limited');
    expect(tall.evaluate(dimensions(frame(40, 0.6), 400, 1600)).status).toBe('reliable');
  });
  it('rebuilds after a long gap or dimension change', () => {
    const e = make(); e.evaluate(frame());
    expect(e.evaluate(frame(501, 0.85)).reasons[0]).toContain('帧间隔过长');
    expect(e.evaluate(frame(540, 0.85)).status).toBe('reliable');
    expect(e.evaluate({ ...frame(580), imageWidth: 1280 }).reasons[0]).toContain('图像尺寸变化');
  });
  it('rejects repeat or reversed timestamps and resets all history', () => {
    const e = make(); e.evaluate(frame(100));
    expect(e.evaluate(frame(100)).status).toBe('invalid');
    expect(e.evaluate(frame(99)).status).toBe('invalid');
    expect(e.evaluate(frame(150)).status).toBe('limited');
    e.reset(); expect(e.evaluate(frame(0, 0.9)).status).toBe('reliable');
  });
  it('isolates instances and copies frame coordinates', () => {
    const e = make(); const input = frame(); e.evaluate(input);
    input.landmarks[11].x = 0.9;
    expect(e.evaluate(frame(40)).status).toBe('reliable');
    expect(make().evaluate(frame(0, 0.9)).status).toBe('reliable');
  });
  it('recovers after low visibility and rejects illegal dimensions', () => {
    const e = make(); e.evaluate(frame());
    const low = frame(40); low.landmarks[11].visibility = 0.1;
    expect(e.evaluate(low).status).toBe('limited');
    expect(e.evaluate(frame(80)).status).toBe('limited');
    expect(e.evaluate(frame(120)).status).toBe('reliable');
    expect(e.evaluate({ ...frame(160), imageWidth: 0 }).status).toBe('invalid');
  });
});

describe('E: standing fly pose integration', () => {
  it('evaluates the released pose demo through motion, occlusion, loss, and recovery', () => {
    const evaluator = createReliabilityEvaluator({
      requiredLandmarkIndices: [11, 12, 13, 14, 15, 16, 23, 24],
    });
    const results = standingFlyDemo.frames.map(frame => evaluator.evaluate(frame));

    expect(results.map(({ status }) => status)).toEqual([
      'reliable', 'reliable', 'reliable', 'reliable', 'reliable', 'reliable', 'reliable',
      'limited', 'invalid', 'limited',
    ]);
    expect(results[7].reasons).toContain('关键点 15 可见度不足');
    expect(results[8].reasons).toContain('已处理帧无有效人体关键点');
    expect(results[9].reasons).toContain('跟踪恢复：已重建连续性基准，等待下一帧');
  });
});
