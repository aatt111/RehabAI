import { afterEach, expect, it, vi } from 'vitest';
import html from '../../src/pose/preview/index.html?raw';
import type { PoseFrame } from '../../src/types';

const camera = vi.hoisted(() => ({
  detect: vi.fn<() => PoseFrame | null>(),
  initialize: vi.fn(async () => {}), dispose: vi.fn(), stop: vi.fn(),
}));
vi.mock('../../src/pose', () => ({ createPoseDetector: () => camera }));
vi.mock('../../src/pose/camera', () => ({
  openFrontCamera: async () => ({ getVideoTracks: () => [{ label: 'test camera', addEventListener() {} }] }),
  stopCamera: camera.stop,
}));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function armFrame(angle: number, timestampMs: number, side: 'left' | 'right'): PoseFrame {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .99 }));
  const [shoulder, elbow, wrist, hip] = side === 'left' ? [11, 13, 15, 23] : [12, 14, 16, 24];
  const radians = angle * Math.PI / 180;
  landmarks[shoulder] = { x: .5, y: .3, z: 0, visibility: .99 };
  landmarks[hip] = { x: .5, y: .6, z: 0, visibility: .99 };
  landmarks[elbow] = { x: .5 + Math.sin(radians) * .15, y: .3 + Math.cos(radians) * .2, z: 0, visibility: .99 };
  landmarks[wrist] = { x: .5 + Math.sin(radians) * .3, y: .3 + Math.cos(radians) * .4, z: 0, visibility: .99 };
  return { timestampMs, imageWidth: 640, imageHeight: 480, landmarks };
}

it('shows live stage, angle and count; stops on poor quality; restarts with selected side', async () => {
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
  const side = document.getElementById('motion-side') as HTMLSelectElement;
  const stage = document.getElementById('motion-stage')!;
  const count = document.getElementById('motion-count')!;
  const angle = document.getElementById('motion-angle')!;
  const push = (frame: PoseFrame | null) => {
    camera.detect.mockReturnValue(frame);
    expect(nextFrame).toBeTypeOf('function');
    nextFrame!(performance.now());
  };
  button.click();
  await vi.waitFor(() => expect(nextFrame).toBeDefined());
  expect(side.disabled).toBe(true);
  const cycle = [5, 5, 40, 40, 40, 80, 80, 80, 55, 55, 55, 5, 5, 5];
  cycle.forEach((value, index) => push(armFrame(value, index * 250, 'left')));
  expect(stage.textContent).toBe('准备');
  expect(count.textContent).toBe('1');
  expect(angle.textContent).toMatch(/°$/);
  push(null);
  expect(count.textContent).toBe('1');
  const occluded = armFrame(5, cycle.length * 250, 'left');
  occluded.landmarks[15].visibility = .1;
  push(occluded);
  expect(stage.textContent).toBe('暂停分析');
  expect(count.textContent).toBe('1');
  expect(angle.textContent).toBe('—');
  button.click();
  expect(count.textContent).toBe('—');
  expect(side.disabled).toBe(false);
  side.value = 'right';
  nextFrame = undefined;
  button.click();
  await vi.waitFor(() => expect(nextFrame).toBeDefined());
  cycle.forEach((value, index) => push(armFrame(value, index * 250, 'right')));
  expect(count.textContent).toBe('1');
  button.click();
});
