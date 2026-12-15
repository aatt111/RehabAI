import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { practicePath } from '../../src/config';
import { frameAt, shotAt, shotFrames } from '../../src/pose/demo/timeline';
import tracks from '../../src/pose/demo/tracks.json';
import { openFrontCamera } from '../../src/pose/camera';
import { createPoseDetector } from '../../src/pose';
import { createBilateralAnalyzer } from '../../src/motion';
import { createReliabilityEvaluator } from '../../src/reliability';

vi.mock('../../src/pose/camera', () => ({
  openFrontCamera: vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })),
  stopCamera: vi.fn(),
}));
vi.mock('../../src/pose', { spy: true });
vi.mock('../../src/motion', { spy: true });
vi.mock('../../src/reliability', { spy: true });

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('maps one 480-frame stream to two synchronized 240-frame shots', () => {
  expect(frameAt(-1)).toBe(0);
  expect(frameAt(7.999)).toBe(239);
  expect(frameAt(8)).toBe(240);
  expect(frameAt(16)).toBe(479);
  for (const frames of Object.values(tracks)) {
    expect(frames).toHaveLength(shotFrames);
    expect(frames.every(points => points.length === 8 && points.every(([x, y]) =>
      x > 0 && x < 1080 && y > 0 && y < 1350))).toBe(true);
  }
  for (let i = 0; i < shotFrames; i++) {
    const front = shotAt(frameAt(i / 30));
    const split = shotAt(frameAt((i + shotFrames) / 30));
    expect(front.dual).toBe(false);
    expect(split).toEqual({ dual: true, index: i, cue: front.cue });
    expect(split.cue.oblique).not.toBe(split.cue.side);
  }
  expect([0, 51, 97, 158, 239].map(i => shotAt(i).cue.phase)).toEqual(['准备', '抬起', '换向', '下放', '回位']);
});

async function showDemo() {
  // jsdom doesn't implement native modal methods. Exercise the page and
  // the actual trigger, and restore the prototype after each test.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  render(<MemoryRouter initialEntries={[practicePath]}><App /></MemoryRouter>);
  const entry = screen.getByRole('button', { name: '查看动作示范' });
  fireEvent.click(screen.getByText(/Lite/));
  fireEvent.click(screen.getByText('镜像开'));
  fireEvent.click(entry);
  const dialog = await screen.findByRole('dialog', { name: '站姿双哑铃侧平举' });
  const video = dialog.querySelector('video')!;
  return { entry, dialog, video };
}

it('keeps the demo out of the live pipeline and resets focus without losing preferences', async () => {
  const writes = vi.spyOn(Storage.prototype, 'setItem');
  const { entry, dialog, video } = await showDemo();
  expect(dialog.querySelector('svg[role=img]')).toBeNull();
  fireEvent.click(screen.getByText('显示上肢骨架'));
  const expectPoints = (points: number[][]) => {
    const circles = dialog.querySelectorAll('svg[role=img] circle');
    expect(Array.from(circles, c => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))])).toEqual(points);
  };
  expectPoints(tracks.front[0]);
  fireEvent.change(screen.getByRole('slider'), { target: { value: '9.7' } });
  expectPoints([...tracks.oblique[51], ...tracks.side[51]]);
  expect(dialog.querySelectorAll('svg[role=img] line')).toHaveLength(16);
  fireEvent.click(screen.getByText('半速'));
  expect(video.playbackRate).toBe(.5);
  fireEvent.click(screen.getByText('隐藏上肢骨架'));
  expect(video.currentTime).toBe(9.7);
  expect(dialog.querySelector('svg[role=img]')).toBeNull();
  fireEvent.click(screen.getByText('显示上肢骨架'));
  fireEvent.ended(video);
  fireEvent.click(screen.getByText('重播'));
  expect(video.currentTime).toBe(0);
  expectPoints(tracks.front[0]);
  fireEvent.ended(video);
  fireEvent.click(screen.getByText('退出'));
  expect(document.activeElement).toBe(entry);
  expect(screen.getByText(/Lite/).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('镜像关')).toBeDefined();
  expect(openFrontCamera).not.toHaveBeenCalled();
  expect(createPoseDetector).not.toHaveBeenCalled();
  expect(createBilateralAnalyzer).not.toHaveBeenCalled();
  expect(createReliabilityEvaluator).not.toHaveBeenCalled();
  expect(writes).not.toHaveBeenCalled();
});

it('starts capture in the click handler and preserves the original denial and retry flow', async () => {
  const { video, dialog } = await showDemo();
  fireEvent.ended(video);
  fireEvent.click(within(dialog).getByText('开始动作捕捉'));
  expect(openFrontCamera).toHaveBeenCalledTimes(1);
  expect(createPoseDetector).toHaveBeenCalledWith('lite');
  expect(screen.queryByRole('dialog')).toBeNull();
  await screen.findByText(/请在浏览器里允许使用摄像头，再试一次/);
  await act(async () => fireEvent.click(screen.getByText('开启摄像头并开始')));
  expect(openFrontCamera).toHaveBeenCalledTimes(2);
});
