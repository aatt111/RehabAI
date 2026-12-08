import { describe, expect, it } from 'vitest';
import { createAngleCalculator, createMotionAnalyzer } from '../../src/motion';
import type { PoseFrame, ReliabilityResult } from '../../src/types';

const reliable: ReliabilityResult = { status: 'reliable', score: null, reasons: [] };
const limited: ReliabilityResult = { status: 'limited', score: null, reasons: ['occluded'] };
const invalid: ReliabilityResult = { status: 'invalid', score: null, reasons: ['missing'] };

function frame(angleDeg: number, time: number, side: 'left' | 'right' = 'left'): PoseFrame {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .99 }));
  const [shoulder, elbow, hip] = side === 'left' ? [11, 13, 23] : [12, 14, 24];
  const radians = angleDeg * Math.PI / 180;
  landmarks[shoulder] = { x: .5, y: .3, z: 0, visibility: .99 };
  landmarks[hip] = { x: .5, y: .6, z: 0, visibility: .99 };
  landmarks[elbow] = { x: .5 + Math.sin(radians) * .15, y: .3 + Math.cos(radians) * .2, z: 0, visibility: .99 };
  return { timestampMs: time, imageWidth: 640, imageHeight: 480, landmarks };
}

function feed(angles: number[], side: 'left' | 'right' = 'left') {
  const analyzer = createMotionAnalyzer({ side, smoothingWindow: 1, confirmationFrames: 2 });
  const results = angles.map((angle, index) => analyzer.update(frame(angle, index * 40, side), reliable));
  return { analyzer, results };
}

describe('shoulder angle', () => {
  it('computes shoulder–elbow–hip geometry for both sides', () => {
    const calculator = createAngleCalculator();
    expect(calculator.calculate(frame(0, 0), [11, 13, 23])).toBeCloseTo(0);
    expect(calculator.calculate(frame(90, 0), [11, 13, 23])).toBeCloseTo(90);
    expect(calculator.calculate(frame(90, 0, 'right'), [12, 14, 24])).toBeCloseTo(90);
  });
  it('uses image dimensions, and rejects missing or degenerate geometry', () => {
    const calculator = createAngleCalculator();
    const input = frame(45, 0);
    expect(calculator.calculate(input, [11, 13, 23])).toBeCloseTo(45);
    expect(calculator.calculate({ ...input, imageWidth: 1280 }, [11, 13, 23])).toBeGreaterThan(55);
    expect(calculator.calculate({ ...input, landmarks: [] }, [11, 13, 23])).toBeNull();
    expect(calculator.calculate({ ...input, imageWidth: 0 }, [11, 13, 23])).toBeNull();
    input.landmarks[13] = input.landmarks[11];
    expect(calculator.calculate(input, [11, 13, 23])).toBeNull();
  });
});

describe('single-side raise cycle', () => {
  it.each(['left', 'right'] as const)('counts a complete %s cycle without a timed top hold', side => {
    const { results } = feed([5, 5, 40, 40, 80, 80, 55, 55, 15, 15], side);
    expect(results.map(item => item.stage)).toEqual([
      'unknown', 'ready', 'ready', 'raising', 'raising', 'holding',
      'holding', 'returning', 'returning', 'ready',
    ]);
    expect(results.at(-1)?.repCount).toBe(1);
  });
  it('does not count a partial raise, startup at the top, or threshold chatter', () => {
    expect(feed([80, 80, 55, 55, 10, 10]).results.at(-1)?.repCount).toBe(0);
    expect(feed([5, 5, 40, 40, 20, 20]).results.at(-1)?.repCount).toBe(0);
    const { results } = feed([5, 5, 34, 35, 34, 35, 40, 40, 69, 70, 69, 70]);
    expect(results.at(-1)?.stage).toBe('raising');
    expect(results.at(-1)?.repCount).toBe(0);
  });
  it('pauses and requires a new start after limited or invalid frames', () => {
    for (const quality of [limited, invalid]) {
      const analyzer = createMotionAnalyzer({ smoothingWindow: 1 });
      let time = 0;
      const step = (angle: number, status = reliable) => analyzer.update(frame(angle, time += 40), status);
      [5, 5, 40, 40, 80, 80].forEach(angle => step(angle));
      expect(step(80, quality)).toMatchObject({ stage: 'unknown', valid: false, angleDeg: null, repCount: 0 });
      [55, 55, 5, 5].forEach(angle => step(angle));
      expect(step(5).repCount).toBe(0);
      [40, 40, 80, 80, 55, 55, 5, 5].forEach(angle => step(angle));
      expect(step(5).repCount).toBe(1);
    }
  });
  it('rejects missing geometry, duplicate timestamps and long gaps without gaining a count', () => {
    const analyzer = createMotionAnalyzer({ smoothingWindow: 1 });
    expect(analyzer.update(null, invalid).valid).toBe(false);
    analyzer.update(frame(5, 0), reliable);
    expect(analyzer.update(frame(5, 40), reliable).stage).toBe('ready');
    expect(analyzer.update(frame(40, 40), reliable).valid).toBe(false);
    expect(analyzer.update(frame(80, 600), reliable).valid).toBe(false);
    expect(analyzer.update({ ...frame(5, 640), landmarks: [] }, reliable).angleDeg).toBeNull();
    expect(analyzer.update(frame(5, 680), reliable).repCount).toBe(0);
  });
  it('smooths a one-frame angle spike and resets its count for a new session', () => {
    const analyzer = createMotionAnalyzer({ confirmationFrames: 1, smoothingWindow: 3 });
    [5, 5, 80, 5, 5].forEach((angle, index) => analyzer.update(frame(angle, index * 40), reliable));
    expect(analyzer.update(frame(5, 200), reliable).stage).toBe('ready');
    analyzer.reset();
    expect(analyzer.update(frame(5, 0), reliable).repCount).toBe(0);
  });
  it('counts one cycle with default smoothing and confirmations', () => {
    const analyzer = createMotionAnalyzer();
    const angles = [5, 5, 40, 40, 40, 80, 80, 80, 55, 55, 55, 5, 5, 5];
    const results = angles.map((angle, index) => analyzer.update(frame(angle, index * 40), reliable));
    expect(results.at(-1)).toMatchObject({ stage: 'ready', repCount: 1, valid: true });
  });
  it('validates engineering parameters', () => {
    expect(() => createMotionAnalyzer({ targetExitDeg: 80 })).toThrow();
    expect(() => createMotionAnalyzer({ confirmationFrames: 0 })).toThrow();
  });
});
