import { afterEach, expect, it, vi } from 'vitest';
import { bilateralRaise } from '../../src/config';
import { segments } from '../../src/pose/anatomy/segments';
import { muscleDriver } from '../../src/pose/anatomy/muscleDynamics';
import { project, preset } from '../../src/pose/anatomy/geometry';
import { createDisplayFilter } from '../../src/pose/display';
import { startFrameLoop } from '../../src/pose/frameLoop';
import { createPracticeTracker } from '../../src/session/raiseTracking';
import { createDiagnostics } from '../../src/session/diagnostics';
import { pose, sequence } from '../session/raises';

const tracker = () => createPracticeTracker(bilateralRaise.requiredLandmarkIndices);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows partial measurements before calibration without approving the sample for counting', () => {
  const raw = pose(1, 45);
  for (const i of [23, 24, 15]) raw.landmarks[i].y = 1.1;
  raw.landmarks[14].visibility = 0.42;
  const { edges } = segments(raw);
  expect(edges).toEqual([
    [11, 12],
    [11, 13],
    [12, 14],
    [14, 16],
  ]);
  expect(project(raw)[14]).toBeUndefined();
  expect(muscleDriver()(raw, project(raw), 0, 'unknown').confidence).toBeGreaterThan(0);
  expect(tracker().update(raw).calibrated).toBe(false);
  raw.landmarks[16].visibility = 0.41;
  expect(segments(raw).edges).not.toContainEqual([14, 16]);
  raw.landmarks[13].x = 0;
  expect(segments(raw).edges).not.toContainEqual([11, 13]);
});
it('does not smooth across an absence or write filtered positions back to the tracker', () => {
  const display = createDisplayFilter();
  const a = pose(10, 10),
    b = pose(43, 11),
    c = pose(76, 35);
  const copy = structuredClone(b);
  display(a);
  const eased = display(b);
  expect(eased.landmarks[13].x).toBeLessThan(b.landmarks[13].x);
  expect(b).toEqual(copy);
  expect(Math.abs(display(c).landmarks[13].x - c.landmarks[13].x)).toBeLessThan(0.01);
  expect(segments(display({ ...pose(103, 0), landmarks: [] })).points.size).toBe(0);
  expect(display(pose(136, 85))).toEqual(pose(136, 85));
});
it('counts ten complete synthetic raises once each on the same clock', () => {
  const session = tracker();
  for (let n = 0; n < 10; n++) {
    const samples = sequence('normal', 30).map((f) =>
      session.update({ ...f, timestampMs: f.timestampMs + n * 4400 }),
    );
    expect(samples.at(-1)?.motion.repCount).toBe(n + 1);
    expect(samples.some((s) => s.cancelled)).toBe(false);
  }
});
it('separates missing masks, available segments, counting and reacquisition diagnostics', () => {
  vi.useFakeTimers();
  const metric = createDiagnostics(),
    session = tracker();
  metric.ready(performance.now());
  function report(t: number, present: boolean) {
    const f = pose(t, 45);
    if (!present) f.landmarks = [];
    metric.record(f, session.update(f), 5, {
      layers: { skeleton: present, segments: present ? 8 : 0, muscles: false, anatomy: false },
      hasMask: false,
      settings: preset(4),
    });
  }
  vi.advanceTimersByTime(55);
  report(55, true);
  report(155, false);
  vi.advanceTimersByTime(300);
  report(455, true);
  expect(metric.snapshot()).toMatchObject({
    firstMs: 55,
    reacquireMs: 300,
    lastLoss: '未检测到人体',
    current: { skeleton: '8 段', muscles: '缺少分割轮廓', counting: '站位校准' },
  });
});
function fixture() {
  vi.useFakeTimers();
  let callback: VideoFrameRequestCallback | undefined;
  const video = document.createElement('video');
  video.requestVideoFrameCallback = (fn) => {
    callback = fn;
    return 10;
  };
  video.cancelVideoFrameCallback = () => {
    callback = undefined;
  };
  const f = pose(5, 0);
  const detector = { initialize: vi.fn(async () => {}), dispose: vi.fn(), detect: vi.fn(() => f) };
  const events = { frame: vi.fn(() => true), restored: vi.fn(), interrupted: vi.fn(), failed: vi.fn() };
  const stop = startFrameLoop(video, detector, events);
  return {
    events,
    detector,
    stop,
    tick: (mediaTime: number) => callback?.(performance.now(), { mediaTime } as VideoFrameCallbackMetadata),
  };
}
it('ignores duplicate video callbacks, recovers a thrown inference once and stops scheduling on disposal', async () => {
  const { events, detector, stop, tick } = fixture();
  tick(1);
  tick(1);
  expect(detector.detect).toHaveBeenCalledTimes(1);
  detector.detect.mockImplementationOnce(() => {
    throw Error('test');
  });
  tick(2);
  await vi.advanceTimersByTimeAsync(160);
  expect(detector.dispose).toHaveBeenCalledTimes(1);
  expect(events.restored).toHaveBeenCalledTimes(1);
  tick(3);
  stop();
  tick(4);
  expect(events.frame).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
it('falls back to one cancellable animation callback when video callbacks stall', () => {
  const { events, stop, tick } = fixture();
  const request = vi.fn(() => 11),
    cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  vi.advanceTimersByTime(600);
  tick(1);
  expect(request).toHaveBeenCalledTimes(1);
  expect(events.frame).not.toHaveBeenCalled();
  expect(events.interrupted).toHaveBeenCalledTimes(1);
  stop();
  expect(cancel).toHaveBeenCalledWith(11);
});
it('keeps scanning empty frames, bounds retries for persistently unusable landmarks', async () => {
  const { events, detector, stop, tick } = fixture();
  events.frame.mockReturnValue(false);
  detector.detect.mockReturnValue({ ...pose(0, 0), landmarks: [] });
  for (let i = 0; i < 50; i++) {
    vi.advanceTimersByTime(100);
    tick(i);
  }
  expect(detector.initialize).not.toHaveBeenCalled();
  detector.detect.mockReturnValue(pose(20, 0));
  for (let i = 50; i < 140; i++) {
    await vi.advanceTimersByTimeAsync(100);
    tick(i);
  }
  expect(detector.initialize).toHaveBeenCalledTimes(1);
  stop();
});
it('caps persistent inference failures without opening another camera', async () => {
  const { events, detector, stop, tick } = fixture();
  detector.detect.mockImplementation(() => {
    throw Error('test');
  });
  for (let n = 0; n < 4; n++) {
    tick(n);
    await vi.advanceTimersByTimeAsync([200, 850, 2100, 2200][n]);
  }
  expect(detector.initialize).toHaveBeenCalledTimes(3);
  expect(events.failed).toHaveBeenCalledOnce();
  stop();
});

it('resets both arms together on a shoulder label swap', () => {
  const display = createDisplayFilter();
  display(pose(0, 0));
  const turned = pose(33, 15);
  for (const p of turned.landmarks) p.x = 1 - p.x;
  expect(display(turned)).toEqual(turned);
});
