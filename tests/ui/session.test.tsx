import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { createSessionRepository } from '../../src/storage';
import type { PoseFrame } from '../../src/types';

const camera = vi.hoisted(() => ({
  detect: vi.fn<() => PoseFrame | null>().mockReturnValue(null),
  stop: vi.fn(),
}));
vi.mock('../../src/pose', () => ({
  createPoseDetector: () => ({ initialize: async () => {}, detect: camera.detect, dispose: vi.fn() }),
}));
vi.mock('../../src/pose/camera', () => ({
  openFrontCamera: async () => ({ getVideoTracks: () => [new EventTarget()] }),
  stopCamera: camera.stop,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  localStorage.removeItem('rehabai.sessions.v1');
});

async function click(name: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }));
}

async function startSession(path = '/session/bilateral-raise') {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  let nextFrame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => { nextFrame = undefined; });
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
  expect(screen.queryByRole('button', { name: /^(左臂|右臂)$/ })).toBeNull();
  await click(/开启摄像头/);
  await screen.findByRole('button', { name: /暂停/ });

  let timestampMs = 0;
  return (landmarks: PoseFrame['landmarks']) => {
    timestampMs += 150;
    camera.detect.mockReturnValueOnce({ timestampMs, imageWidth: 480, imageHeight: 480, landmarks });
    if (!nextFrame) throw new Error('Expected the session to request a video frame');
    const callback = nextFrame;
    nextFrame = undefined;
    act(() => callback(timestampMs));
  };
}

type PushFrame = (landmarks: PoseFrame['landmarks']) => void;

function pose(push: PushFrame, left: number, right = left, rightWristVisibility = .99) {
  const point = (x: number, y: number) => ({ x, y, z: 0, visibility: .99 });
  const joints = Array.from({ length: 33 }, () => point(.5, .5));
  for (const [offset, degrees] of [left, right].entries()) {
    const sign = offset === 0 ? 1 : -1;
    const x = .5 + sign * .1;
    const radians = degrees * Math.PI / 180;
    const dx = sign * .15 * Math.sin(radians);
    const dy = .15 * Math.cos(radians);
    joints[11 + offset] = point(x, .25);
    joints[13 + offset] = point(x + dx, .25 + dy);
    joints[15 + offset] = point(x + 2 * dx, .25 + 2 * dy);
    joints[23 + offset] = point(x, .6);
  }
  joints[16].visibility = rightWristVisibility;
  // Three samples allow the real smoothing and state confirmation to settle.
  for (let frame = 0; frame < 3; frame++) push(joints);
}

const cycle = [0, 45, 90, 45, 0];

function completeRaise(push: PushFrame) {
  for (const degrees of cycle) pose(push, degrees);
}

it('counts a bilateral raise once, only after both arms return', async () => {
  const push = await startSession();
  for (const degrees of [0, 45, 90]) pose(push, degrees);
  expect(screen.getAllByText('90°')).toHaveLength(2);
  pose(push, 45);
  pose(push, 0, 45);
  expect(screen.getByRole('status').textContent).toContain('右臂');
  expect(screen.getByText('00')).toBeDefined();
  pose(push, 0);
  pose(push, 0);
  expect(screen.getByText('01')).toBeDefined();
});

it('does not combine separate left and right raises into one repetition', async () => {
  const push = await startSession();
  for (const degrees of cycle) pose(push, degrees, 0);
  for (const degrees of cycle) pose(push, 0, degrees);
  expect(screen.getByText('00')).toBeDefined();
});

it('retains a cycle through isolated right wrist occlusion and counts the next independently', async () => {
  const push = await startSession();
  for (const degrees of [0, 45, 90]) pose(push, degrees);
  pose(push, 90, 90, .1);
  expect(screen.getByRole('status').textContent).toContain('右手腕');
  for (const degrees of [90, 45, 0]) pose(push, degrees);
  expect(screen.getByText('01')).toBeDefined();
  completeRaise(push);
  expect(screen.getByText('02')).toBeDefined();
});

it('keeps completed raises across pause and resume in one saved report', async () => {
  const push = await startSession('/session/sample-arm');
  completeRaise(push);
  pose(push, 45);
  pose(push, 90);
  await click(/暂停/);
  expect(camera.stop).toHaveBeenCalled();
  await click(/继续练习/);
  await screen.findByRole('button', { name: /暂停/ });
  for (const degrees of [90, 45, 0]) pose(push, degrees);
  expect(screen.getByText('01')).toBeDefined();
  completeRaise(push);
  await click(/结束练习/);
  await screen.findByRole('heading', { name: '本次练习' });
  expect(screen.getByText(/双臂侧平举/)).toBeDefined();
  expect(await createSessionRepository().list()).toEqual([
    expect.objectContaining({ validRepCount: 2, source: 'live', exerciseId: 'bilateral-raise' }),
  ]);
});

it('reports the same delayed arm when mirroring is off and requires both arms to restart', async () => {
  const push = await startSession();
  await click(/镜像开/);
  pose(push, 0);
  pose(push, 45);
  for (let i = 0; i < 3; i++) pose(push, 45, 90);
  expect(screen.getByRole('status').textContent).toContain('左臂未同步');
  for (const degrees of [90, 45, 0]) pose(push, degrees);
  expect(screen.getByText('00')).toBeDefined();
  completeRaise(push);
  expect(screen.getByText('01')).toBeDefined();
});

it('does not record a session when the detector never saw a person', async () => {
  const push = await startSession();
  push([]);
  push([]);
  await click(/结束练习/);
  expect(await createSessionRepository().list()).toEqual([]);
  expect(screen.queryByRole('heading', { name: '本次练习' })).toBeNull();
});

it('releases the camera in the background and waits for a manual restart', async () => {
  const push = await startSession();
  completeRaise(push);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  expect(camera.stop).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(false);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('button', { name: /继续练习/ })).toBeDefined();
  expect(screen.getByText('01')).toBeDefined();
  await click(/结束练习/);
  await screen.findByRole('heading', { name: '本次练习' });
  expect(await createSessionRepository().list()).toEqual([
    expect.objectContaining({ validRepCount: 1 }),
  ]);
});

it('stops and releases the active camera when leaving the practice page', async () => {
  const push = await startSession();
  pose(push, 0);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click(/返回练习项目/);
  expect(screen.queryByRole('button', {name:/暂停/})).toBeNull();
  expect(camera.stop).toHaveBeenCalledTimes(1);
  expect(await createSessionRepository().list()).toEqual([]);
});
