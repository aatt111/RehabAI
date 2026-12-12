import { describe, expect, it } from 'vitest';
import { createBilateralAnalyzer } from '../../src/motion';
import type { PoseFrame, ReliabilityResult } from '../../src/types';

function frame(left: number, right: number, timestampMs: number): PoseFrame {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .99 }));
  for (const [i, degrees] of [left, right].entries()) {
    const sign = i === 0 ? 1 : -1;
    const theta = degrees * Math.PI / 180;
    const x = .5 + sign * .1;
    landmarks[11 + i].x = landmarks[23 + i].x = x;
    landmarks[23 + i].y = .8;
    landmarks[13 + i].x = x + sign * .15 * Math.sin(theta);
    landmarks[13 + i].y = .5 + .2 * Math.cos(theta);
  }
  return { timestampMs, imageWidth: 640, imageHeight: 480, landmarks };
}

const reliable: ReliabilityResult = { status: 'reliable', score: null, reasons: [] };

function setup(maxLagMs = 600) {
  const analyzer = createBilateralAnalyzer({ smoothingWindow: 1, confirmationFrames: 1, maxLagMs });
  let time = 0;
  const step = (left: number, right = left, delta = 100, quality = reliable) =>
    analyzer.update(frame(left, right, time += delta), quality);
  const cycle = () => [0, 45, 80, 50, 0].map(deg => step(deg)).at(-1)!;
  return { analyzer, step, cycle };
}

describe('bilateral shoulder raises', () => {
  it('tracks both image-corrected angles, and counts just once on shared return', () => {
    const { step, cycle, analyzer } = setup();
    expect(step(0).stage).toBe('ready');
    const up = step(45, 55);
    expect(up.leftAngleDeg).toBeCloseTo(45);
    expect(up.rightAngleDeg).toBeCloseTo(55);
    expect(up.angleDeg).toBeNull();
    expect(step(80, 50)).toMatchObject({ stage: 'raising', waitingFor: 'right' });
    expect(step(80, 75)).toMatchObject({ stage: 'holding', repCount: 0 });
    expect(step(80).repCount).toBe(0);
    expect(step(50).stage).toBe('returning');
    expect(step(55, 5)).toMatchObject({ waitingFor: 'left', repCount: 0 });
    expect(step(5)).toMatchObject({ stage: 'ready', repCount: 1 });
    expect(step(5).repCount).toBe(1);
    expect(cycle().repCount).toBe(2);
    analyzer.reset();
    expect(step(0).repCount).toBe(0);
  });

  it('rejects alternating peaks even when the first arm remains above the target exit angle', () => {
    const { step } = setup();
    step(0);
    step(45);
    step(80, 55);
    expect(step(65, 80).stage).toBe('raising');
    step(50);
    expect(step(0).repCount).toBe(0);
  });

  it('requires a shared start and a new cycle after a partial raise', () => {
    const { step, cycle } = setup();
    step(0, 85);
    step(80);
    step(45);
    expect(step(0).repCount).toBe(0);
    step(45);
    step(85, 55);
    expect(step(5).repCount).toBe(0);
    expect(cycle().repCount).toBe(1);
  });

  it('rejects delayed movement even if the arms eventually meet at the top', () => {
    const { step, cycle } = setup(300);
    step(0);
    step(45, 0);
    expect(step(45, 45, 301)).toMatchObject({ outOfSync: true, stage: 'unknown', waitingFor: 'right' });
    expect(step(80).waitingFor).toBe('right');
    step(45);
    expect(step(0)).toMatchObject({ repCount: 0, waitingFor: null, outOfSync: false });
    expect(cycle().repCount).toBe(1);
  });

  it('allows a small delay but rejects a long delay on return', () => {
    const { step } = setup(300);
    step(0);
    step(0, 45);
    expect(step(45, 45, 300).stage).toBe('raising');
    step(80);
    step(50);
    step(0, 45);
    expect(step(0, 0, 301)).toMatchObject({ repCount: 0, outOfSync: true });
    expect(step(0).repCount).toBe(0);
  });

  it.each(['invalid', 'limited'] as const)('discards only the unfinished cycle on %s data', status => {
    const { step, cycle } = setup();
    cycle();
    step(45);
    step(80);
    expect(step(80, 80, 100, { ...reliable, status })).toMatchObject({
      stage: 'unknown', valid: false, leftAngleDeg: null, rightAngleDeg: null, repCount: 1,
    });
    step(80);
    step(45);
    expect(step(0).repCount).toBe(1);
    expect(cycle().repCount).toBe(2);
  });

  it('drops both angles for unusable right-arm geometry or a frame gap', () => {
    const { analyzer, step } = setup();
    step(0);
    step(45);
    const broken = frame(80, 80, 250);
    broken.landmarks[14] = broken.landmarks[12];
    expect(analyzer.update(broken, reliable)).toMatchObject({
      valid: false, leftAngleDeg: null, rightAngleDeg: null, stage: 'unknown',
    });
    step(0);
    step(45);
    step(80);
    expect(step(45, 45, 501).valid).toBe(false);
    expect(step(0).repCount).toBe(0);
  });

  it('filters a single-frame spike on one arm and confirms joint transitions', () => {
    const analyzer = createBilateralAnalyzer();
    let time = 0;
    const step = (left: number, right = left) => analyzer.update(frame(left, right, time += 60), reliable);
    expect(step(0).stage).toBe('unknown');
    expect(step(0).stage).toBe('ready');
    for (const angle of [45, 45, 45]) step(angle);
    for (const right of [45, 80, 45, 45]) expect(step(80, right).stage).toBe('raising');
    for (const angle of [45, 45, 45, 0, 0, 0]) expect(step(angle).repCount).toBe(0);
  });

  it('validates the timing tolerance', () => {
    expect(() => createBilateralAnalyzer({ maxLagMs: -1 })).toThrow();
    expect(() => createBilateralAnalyzer({ maxLagMs: Infinity })).toThrow();
  });
});
