import { describe, expect, it, vi } from 'vitest';
import type { PoseFrame, ReliabilityEvaluator, MotionAnalyzer } from '../src/types';
import { createPoseDetector } from '../src/pose';
import { createMotionAnalyzer, createAngleCalculator } from '../src/motion';
import { createReliabilityEvaluator } from '../src/reliability';
import { createSessionRepository } from '../src/storage';
import { evaluateFrame } from '../src/session';
import { demoSummary } from '../src/mocks';

describe('public contracts and unavailable modules', () => {
  const frame: PoseFrame = { timestampMs: 0, landmarks: [], imageWidth: 640, imageHeight: 480 };
  it('never fabricates a valid result with absent or empty pose data', () => {
    for (const input of [null, frame]) {
      const result = evaluateFrame(input, createReliabilityEvaluator(), createMotionAnalyzer());
      expect(result.reliability.status).toBe('invalid');
      expect(result.reliability.score).toBeNull();
      expect(result.motion).toEqual({ stage: 'unknown', repCount: 0, angleDeg: null, valid: false });
    }
    expect(createAngleCalculator().calculate(frame, [11, 13, 15])).toBeNull();
  });
  it('reports unavailable vision and storage explicitly', async () => {
    const detector = createPoseDetector();
    await expect(detector.initialize()).rejects.toThrow('尚未接入');
    expect(detector.detect(document.createElement('video'), 0)).toBeNull();
    detector.dispose();
    const repository = createSessionRepository();
    await expect(repository.list()).resolves.toEqual([]);
    await expect(repository.get('missing')).resolves.toBeNull();
    await expect(repository.save(demoSummary)).rejects.toThrow('尚未接入');
  });
  it('evaluates reliability before sending its result to motion', () => {
    const order: string[] = [];
    const reliability = { status: 'invalid', score: null, reasons: ['missing'] } as const;
    const evaluator: ReliabilityEvaluator = {
      evaluate: () => { order.push('reliability'); return { ...reliability, reasons: [...reliability.reasons] }; }, reset: vi.fn(),
    };
    const analyzer: MotionAnalyzer = {
      update: (input, result) => { order.push('motion'); expect(input).toBeNull(); expect(result.status).toBe('invalid'); return createMotionAnalyzer().update(input, result); }, reset: vi.fn(),
    };
    evaluateFrame(null, evaluator, analyzer);
    expect(order).toEqual(['reliability', 'motion']);
  });
  it('keeps synthetic data labeled and out of real history', async () => {
    expect(demoSummary.source).toBe('demo');
    expect(demoSummary.reliableFrameRatio).toBeNull();
    expect(Date.parse(demoSummary.endedAt) - Date.parse(demoSummary.startedAt)).toBe(demoSummary.durationMs);
    await expect(createSessionRepository().list()).resolves.toEqual([]);
  });
});
