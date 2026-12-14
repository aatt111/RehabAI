import { expect, it, vi } from 'vitest';
import { pose } from '../session/raises';
import { createPoseDetector } from '../../src/pose';
import { observe, project, telemetry, preset } from '../../src/pose/anatomy/geometry';
import { anatomy, armBasis } from '../../src/pose/anatomy/tissue';
import { silhouette } from '../../src/pose/anatomy/matte';

it('computes actual shoulder and elbow angles in image pixels and preserves left/right', () => {
  const frame = pose(0, 45, 80);
  const copy = structuredClone(frame);
  const a = observe(project(frame));
  expect(a.shoulder[0]).toBeCloseTo(45);
  expect(a.shoulder[1]).toBeCloseTo(80);
  expect(a.elbow[1]).toBeCloseTo(180);
  expect(a.difference).toBeCloseTo(35);
  expect(a.lean).toBeCloseTo(0);
  expect(a.tilt).toBeCloseTo(0);
  const hidden = observe(project(frame, [15]));
  expect(hidden.elbow[0]).toBeNull();
  expect(hidden.shoulder).toEqual(a.shoulder);
  expect(frame).toEqual(copy);
});

it('breaks the trace on missing observations and times only completed cycles', () => {
  const run = telemetry();
  const good = observe(project(pose(0, 30)));
  run(0, good, 'raising', 0);
  run(100, observe([]), 'raising', 0);
  const top = run(312, good, 'holding', 0);
  expect(top.series[1].v).toEqual([null, null]);
  expect(top.rise).toBe(312);
  run(590, good, 'returning', 0);
  const back = run(951, good, 'ready', 1);
  expect(back.cycle).toBe(951);
  expect(back.lower).toBe(361);
  run(970, good, 'raising', 1);
  expect(run(1030, good, 'unknown', 1).cycle).toBe(951);
  expect(run(1060, good, 'ready', 1).rise).toBeNull();
  for (let n = 0; n < 960; n++) run(1400 + 33 * n, good, 'ready', 1);
  const tail = run(33100, good, 'ready', 1);
  expect(tail.series.length).toBeLessThan(165);
  expect(tail.series[0].t).toBeGreaterThanOrEqual(25050);
});

it('projects local arm axes continuously through asymmetry, scale changes and lost wrists', () => {
  for (let angle = 0; angle <= 95; angle += 5) {
    const f = pose(0, angle, Math.max(0, angle - 10));
    f.landmarks[16].x = -0.1;
    const p = project(f);
    const a = armBasis(p, 0)!;
    expect(a.axis.x).toBeCloseTo(Math.sin((angle * Math.PI) / 180));
    expect(a.axis.y).toBeCloseTo(Math.cos((angle * Math.PI) / 180));
    expect(a.axis.x * a.n.x + a.axis.y * a.n.y).toBeCloseTo(0);
    expect(observe(p).elbow[1]).toBeNull();
    expect(armBasis(project({ ...f, imageWidth: 1280, imageHeight: 960 }), 0)!.radius).toBeCloseTo(
      2 * a.radius,
    );
  }
});
it('suppresses the front atlas when the subject turns away or disappears', () => {
  const f = pose(0, 30);
  const shoulders = {
    states: [],
    regions: preset(2).regions,
    light: [0, 0],
    muscles: true,
    style: preset(2).style,
    paint: vi.fn(),
  };
  const c = { save: vi.fn() } as unknown as CanvasRenderingContext2D;
  anatomy(c, [], true, 1, shoulders, f);
  f.landmarks[11].z = 1;
  anatomy(c, project(f), true, 1, shoulders, f);
  f.landmarks[11].z = 0;
  f.landmarks.reverse();
  anatomy(c, project(f), true, 1, shoulders, f);
  expect(c.save).not.toHaveBeenCalled();
});
it('does one inference, synchronously consumes and frees masks even on conversion failure', async () => {
  const f = pose(0, 20);
  const mask = { width: 1, height: 1, getAsFloat32Array: vi.fn(), close: vi.fn() };
  const detectForVideo = vi.fn(() => ({ landmarks: [f.landmarks], segmentationMasks: [mask] }));
  const detector = createPoseDetector('lite', async () => ({ detectForVideo, close() {} }));
  const receive = vi.fn(() => {
    throw Error('unavailable');
  });
  detector.useSegmentation(receive);
  await detector.initialize();
  const v = Object.defineProperties(document.createElement('video'), {
    readyState: { value: 2 },
    videoWidth: { value: 640 },
    videoHeight: { value: 480 },
  });
  expect(detector.detect(v, 0)).toEqual(f);
  expect(detector.detect(v, 1)).toBeNull();
  expect(detectForVideo).toHaveBeenCalledTimes(1);
  expect(receive).toHaveBeenCalledWith(0, mask);
  expect(mask.close).toHaveBeenCalledTimes(1);
  detector.dispose();
});
it('never reuses a stale matte or permits background pixels', () => {
  const putImageData = vi.fn();
  const ctx = { putImageData, createImageData: () => ({ data: new Uint8ClampedArray(12) }) };
  const mock = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  try {
    const m = silhouette();
    m.update(5, { width: 3, height: 1, getAsFloat32Array: () => new Float32Array([0, 0.62, 1]), close() {} });
    const alpha = putImageData.mock.calls[0][0].data;
    expect(alpha[3]).toBe(0);
    expect(alpha[7]).toBeGreaterThan(0);
    expect(alpha[11]).toBe(255);
    expect(m.current(5)).toBe(true);
    expect(m.current(6)).toBe(false);
    m.update(6);
    expect(m.current(5)).toBe(false);
    m.dispose();
  } finally {
    mock.mockRestore();
  }
});
it('lets the user turn off all visual layers', () => {
  expect(preset(0)).toMatchObject({
    bones: false,
    muscles: false,
    angles: false,
    trail: false,
    graph: false,
    deep: false,
  });
});
