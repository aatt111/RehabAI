import { expect, it } from 'vitest';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { createDiagnostics } from '../../src/session/diagnostics';
import { cameraConstraints } from '../../src/pose/camera';
import { createDisplayFilter } from '../../src/pose/display';
import { framing, instruction, tightSpace } from '../../src/pose/framing';
import { bilateralRaise } from '../../src/config';
import { pose, sequence } from './raises';

it('keeps ideal dimensions optional and honors a manually selected lens', () => {
  expect(cameraConstraints({ lens: 'user', preset: 'native' })).not.toHaveProperty('width');
  expect(cameraConstraints({ lens: 'environment', preset: 'fullHD' })).toMatchObject({
    width: { ideal: 1920 },
    facingMode: { ideal: 'environment' },
  });
  expect(cameraConstraints({ lens: 'id', preset: 'standard' })).toMatchObject({
    height: { ideal: 960 },
    deviceId: { exact: 'id' },
  });
});

it('guides to center in displayed coordinates and warns on a tight reach without blocking for wrists', () => {
  const f = pose(0, 0);
  expect(framing(f)).toBe('ready');
  f.imageWidth = 390;
  expect(tightSpace(f)).toBe(true);
  expect(framing(f)).toBe('ready');
  for (const p of f.landmarks) p.x -= 0.2;
  expect(framing(f)).toBe('left');
  expect(instruction('left', true)).toContain('右');
  expect(instruction('left', false)).toContain('左');
  f.landmarks[24].visibility = 0.1;
  expect(framing(f)).toBe('hips');
});

it('keeps the raw 33 points intact and never draws through absence or invents a wrist', () => {
  const run = createPracticeTracker(bilateralRaise.requiredLandmarkIndices);
  const display = createDisplayFilter();
  const frames = sequence('wrist500', 30);
  const copy = structuredClone(frames);
  for (const frame of frames) {
    const s = run.update(frame);
    const drawn = display(frame);
    if (frame.landmarks[15].visibility! < 0.5) {
      expect(s.reliability.status).toBe('limited');
      expect(s.angleQuality.status).toBe('reliable');
      expect(s.suppressWrist).toEqual([true, false]);
      expect(drawn.landmarks[15]).toEqual(frame.landmarks[15]);
    }
  }
  expect(frames).toEqual(copy);
  expect(display({ ...pose(4400, 0), landmarks: [] }).landmarks).toEqual([]);
});

it('measures actual input, bounded latency percentiles and interruption episodes separately', () => {
  const run = createPracticeTracker(bilateralRaise.requiredLandmarkIndices);
  const m = createDiagnostics();
  m.connect({
    getSettings: () => ({ width: 1280, height: 720 }),
    getCapabilities: () => ({}),
  } as MediaStreamTrack);
  sequence('hip', 30).forEach((f, i) => {
    f.landmarks[28].x = 1.1;
    m.record(f, run.update(f), i + 1);
  });
  const s = m.snapshot();
  expect(s).toMatchObject({
    width: 640,
    height: 480,
    frames: 132,
    mean: 66.5,
    p95: 126,
    breaks: 1,
    resumes: 1,
  });
  expect(s.fps).toBeCloseTo(30);
  expect(s.camera).toContain('1280 × 720');
  expect(s.points[28].out).toBe(132);
  expect(s.points[24].missing).toBe(6);
  expect(s.phases.map((p) => p.stage)).toEqual(['ready', 'raising', 'holding', 'returning', 'ready']);
});

it('limits the cost of continuous measurement over 10,000 frames', () => {
  const m = createDiagnostics();
  const run = createPracticeTracker(bilateralRaise.requiredLandmarkIndices);
  const frames = sequence('normal', 20);
  for (let i = 0; i < 10000; i++) {
    const f = { ...frames[i % frames.length], timestampMs: i * 50 };
    m.record(f, run.update(f), i < 9760 ? 100 : 8);
  }
  const result = m.snapshot();
  expect(result.phases).toHaveLength(48);
  expect(result.p95).toBe(8);
  expect(result.mean).toBe(8);
  expect(result.frames).toBe(10000);
});
