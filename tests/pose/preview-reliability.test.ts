import { afterEach, expect, it, vi } from 'vitest';
import html from '../../src/pose/preview/index.html?raw';
import { standingFlyDemo } from '../../src/pose/standing-fly-demo';
import type { PoseFrame } from '../../src/types';

const mocks = vi.hoisted(() => ({
  detect: vi.fn<() => PoseFrame | null>(),
  initialize: vi.fn(async () => {}),
  dispose: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../src/pose', () => ({ createPoseDetector: () => mocks }));
vi.mock('../../src/pose/camera', () => ({
  openFrontCamera: async () => ({ getVideoTracks: () => [{ label: 'test camera', addEventListener() {} }] }),
  stopCamera: mocks.stop,
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('connects inferred frames to the real evaluator and clears results on stop/restart', async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const context = Object.fromEntries(['clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill']
    .map(name => [name, vi.fn()]));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  let nextFrame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { nextFrame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  await import('../../src/pose/preview/preview');
  const button = document.getElementById('start')!;
  const panel = document.getElementById('reliability')!;
  const reasons = document.getElementById('reliability-reasons')!;
  const push = (frame: PoseFrame | null) => {
    mocks.detect.mockReturnValue(frame);
    const callback = nextFrame;
    expect(callback).toBeTypeOf('function');
    callback!(performance.now());
  };
  expect(panel.dataset.state).toBe('waiting');
  button.click();
  await vi.waitFor(() => expect(nextFrame).toBeDefined());
  // This uses the real E module with all eight upper-body/hip indices.
  push(standingFlyDemo.frames[0]);
  expect(panel.dataset.state).toBe('reliable');
  push(null);
  expect(panel.dataset.state).toBe('reliable');
  push(standingFlyDemo.frames[7]);
  expect(panel.dataset.state).toBe('limited');
  expect(reasons.textContent).toContain('关键点 15 可见度不足');
  push(standingFlyDemo.frames[8]);
  expect(panel.dataset.state).toBe('invalid');
  push(standingFlyDemo.frames[9]);
  expect(panel.dataset.state).toBe('limited');
  expect(reasons.textContent).toContain('跟踪恢复');
  push({ ...standingFlyDemo.frames[9], timestampMs: 2300 });
  expect(panel.dataset.state).toBe('reliable');
  button.click();
  expect(panel.dataset.state).toBe('waiting');
  expect(mocks.dispose).toHaveBeenCalledOnce();
  nextFrame = undefined;
  button.click();
  await vi.waitFor(() => expect(nextFrame).toBeDefined());
  push(standingFlyDemo.frames[0]);
  expect(panel.dataset.state).toBe('reliable');
  button.click();
  expect(panel.textContent).toContain('未校准');
});
