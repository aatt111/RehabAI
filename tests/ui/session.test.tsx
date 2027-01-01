import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { bilateralRaise, latPulldown } from '../../src/config';
import { pullDemoFrame } from '../../src/pose/demo/pullSequence';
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

async function startSession(path = '/session/bilateral-raise', target?: number) {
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
  if (target !== undefined) {
    fireEvent.change(screen.getByRole('spinbutton', { name: '本次目标次数' }), { target: { value: target } });
  }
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

function pull(push: PushFrame, from = 0, until = 6000) {
  for (let t = from; t <= until; t += 150) push(pullDemoFrame(t).landmarks);
}

it('uses the pulldown coach, actual two-arm stages and a distinct persisted elbow report', async () => {
  const push = await startSession('/session/lat-pulldown');
  expect(screen.getByRole('img', { name: '左右肘屈角变化' })).toBeDefined();
  expect(screen.getByText('计次目标 ≥ 78°')).toBeDefined();
  expect(screen.queryByText('左肩角度')).toBeNull();
  pull(push, 0, 3000);
  expect(screen.getByText('到达下拉区')).toBeDefined();
  expect(screen.getByText('00')).toBeDefined();
  await click(/镜像开/);
  pull(push, 3150);
  expect(screen.getByText('01')).toBeDefined();
  await click(/结束练习/);
  await screen.findByRole('heading', { name: '双侧肘屈角时序' });
  expect(screen.getByRole('img', { name: '左右肘屈角随时间变化' })).toBeDefined();
  expect(screen.getByRole('link', { name: '再练一次' }).getAttribute('href')).toBe('/session/lat-pulldown');
  expect(screen.getByRole('link', { name: '实时练习' }).getAttribute('href')).toBe('/session/lat-pulldown');
  const [record] = await createSessionRepository().list();
  expect(record.exerciseId).toBe(latPulldown.id);
  expect(record.analysis?.metric).toBe('elbow-flexion');
  expect(record.analysis?.angleTarget).toEqual({ degrees: 78, source: 'counting' });
  expect(record.analysis?.statistics.evaluable).toBe(1);
  expect(record.analysis?.repetitions[0].targetLagMs).toBe(0);
  expect(record.analysis?.repetitions[0].wristDrop?.[0]).toBeGreaterThan(1);
  expect(record.validRepCount).toBe(1);
  cleanup();
  render(<MemoryRouter initialEntries={['/report/' + record.id]}><App /></MemoryRouter>);
  expect(await screen.findByText(/已完成 1 次高位下拉/)).toBeDefined();
  expect(screen.queryByText(/肩角/)).toBeNull();
});

it('asks for the lost wrist, hides unreliable angles and never counts the interrupted pulldown', async () => {
  const push = await startSession('/session/lat-pulldown');
  pull(push, 0, 2700);
  const obscured = pullDemoFrame(2850).landmarks;
  obscured[15].visibility = .1;
  for (let i = 0; i < 6; i++) push(obscured);
  expect(screen.getByRole('status').textContent).toContain('左手腕');
  expect(screen.getByText('左肘屈角').parentElement!.textContent).toContain('—');
  pull(push, 3750);
  expect(screen.getByText('00')).toBeDefined();
  pull(push);
  expect(screen.getByText('01')).toBeDefined();
  await click(/结束练习/);
  expect(await screen.findByText(/另有 1 轮未计数/)).toBeDefined();
  const [record] = await createSessionRepository().list();
  expect(record.unevaluableRepCount).toBe(1);
  expect(record.analysis?.statistics.incomplete).toBe(1);
});

it('retains completed pulldowns on pause and cannot splice two halves across a restart', async () => {
  const push = await startSession('/session/lat-pulldown');
  pull(push);
  pull(push, 0, 3000);
  await click(/暂停/);
  await click(/继续练习/);
  await screen.findByRole('button', { name: /暂停/ });
  pull(push, 3150);
  expect(screen.getByText('01')).toBeDefined();
  pull(push);
  expect(screen.getByText('02')).toBeDefined();
  await click(/结束练习/);
  await screen.findByText(/已完成 2 次高位下拉/);
  const [record] = await createSessionRepository().list();
  expect(record.unevaluableRepCount).toBe(1);
  expect(record.analysis?.repetitions.map(r => r.completed)).toEqual([true, false, true]);
});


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

it('shows anatomical angles and stable shortfalls, then clears them when lowering or losing the pose', async () => {
  const push = await startSession();
  const plot = screen.getByRole('img', { name: '左右肩投影角度变化' });
  expect(plot.querySelectorAll('.motion-zone-line')).toHaveLength(3);
  expect(plot.querySelector('.motion-count-zone')).not.toBeNull();
  expect(screen.getByText('计次目标 ≥ 70°')).toBeDefined();
  expect(screen.getByText('进入放下 ≤ 60°')).toBeDefined();
  expect(screen.getByText('回到起点 ≤ 25°')).toBeDefined();
  pose(push, 0);
  pose(push, 63, 58);
  const left = screen.getByText('左肩角度').parentElement!;
  const right = screen.getByText('右肩角度').parentElement!;
  expect(left.textContent).toContain('63°还差 7°');
  expect(right.textContent).toContain('58°还差 12°');
  expect(screen.getByText('计次区下限 70°')).toBeDefined();
  expect(screen.getByRole('status').textContent).toBe('慢慢向两侧抬起双臂。');
  pose(push, 63, 58);
  expect(screen.getByRole('status').textContent).toContain('右臂可以再抬一点');
  await click(/镜像开/);
  expect(right.textContent).toContain('58°');

  push([]);
  expect(screen.queryByText('计次区下限 70°')).toBeNull();
  expect(right.textContent).toContain('—');
  expect(screen.getByRole('status').textContent).not.toContain('还差');
  for (let i = 0; i < 2; i++) pose(push, 63, 58);
  expect(right.textContent).toContain('58°还差 12°');

  pose(push, 82, 80);
  for (let i = 0; i < 2; i++) pose(push, 82, 80);
  expect(screen.getByRole('status').textContent).toContain('双臂已进入计次区');
  pose(push, 52, 50);
  expect(screen.queryByText('计次区下限 70°')).toBeNull();
  expect(screen.getByRole('status').textContent).not.toContain('还差');
  pose(push, 0);
  expect(screen.getByText('01')).toBeDefined();
});

it('saves unequal left and right angles through a mirror change and reloads the analytical report', async () => {
  const push = await startSession();
  pose(push, 0);
  pose(push, 45);
  await click(/镜像开/);
  pose(push, 80, 90);
  pose(push, 80, 90);
  pose(push, 45, 50);
  pose(push, 0);
  await click(/结束练习/);
  await screen.findByRole('heading', { name: '双臂角度时序' });
  expect(screen.getByRole('img', { name: '左右臂抬升角度随时间变化' })).toBeDefined();
  const [record] = await createSessionRepository().list();
  expect(record.validRepCount).toBe(1);
  expect(record.analysis?.angleTarget).toEqual({ degrees: 70, source: 'counting' });
  const repetition = record.analysis?.repetitions[0];
  expect(repetition?.peaks[0]).toBeCloseTo(80);
  expect(repetition?.peaks[1]).toBeCloseTo(90);
  expect(record.analysis?.statistics.evaluable).toBe(1);

  cleanup();
  render(<MemoryRouter initialEntries={[`/report/${record.id}`]}><App /></MemoryRouter>);
  await screen.findByRole('heading', { name: '双臂角度时序' });
  expect(screen.getByText('你完成了 1 次。')).toBeDefined();
  expect(screen.getByText('实测上限').textContent).toContain('90.0°');
  expect(screen.getByText('实测下限').textContent).toContain('0.0°');
  expect(screen.getByText('计次下限').textContent).toContain('70.0°');
  fireEvent.change(screen.getByRole('combobox', { name: '时间范围' }), { target: { value: '0' } });
  const slider = screen.getByRole('slider', { name: '查看时刻' });
  fireEvent.change(slider, { target: { value: '900' } });
  expect(screen.getByText(/左臂 .*右臂 .*差 /)).toBeDefined();
});

it('retains a configured round target and counts using the existing rule', async () => {
  const previousTarget = bilateralRaise.guidanceTargetDeg;
  bilateralRaise.guidanceTargetDeg = 80;
  try {
    const push = await startSession();
    pose(push, 0);
    pose(push, 45);
    pose(push, 85, 73);
    pose(push, 85, 73);
    expect(screen.getByRole('status').textContent).toContain('左臂已达到指导目标，右臂再抬一点');
    expect(screen.getByText('右肩角度').parentElement!.textContent).toContain('73°还差 7°');
    for (const angle of [45, 0]) pose(push, angle);
    expect(screen.getByText('01')).toBeDefined();
    await click(/结束练习/);
    expect(await screen.findByText(/第 1 次，左臂到目标了，右臂抬到 73°，离指导目标还差 7°/)).toBeDefined();
    expect(screen.getByRole('heading', { name: '下次练习建议' })).toBeDefined();
    expect(screen.getByText(/下次先留意右臂.*向 80° 靠近/)).toBeDefined();
    const [summary] = await createSessionRepository().list();
    expect(summary.validRepCount).toBe(1);
    expect(summary.analysis?.angleTarget).toEqual({ degrees: 80, source: 'guidance' });
    bilateralRaise.guidanceTargetDeg = 90;
    cleanup();
    render(<MemoryRouter initialEntries={[`/report/${summary.id}`]}><App /></MemoryRouter>);
    expect(await screen.findByText(/离指导目标还差 7°/)).toBeDefined();
    expect(screen.getByText(/向 80° 靠近/)).toBeDefined();
  } finally {
    if (previousTarget === undefined) delete bilateralRaise.guidanceTargetDeg;
    else bilateralRaise.guidanceTargetDeg = previousTarget;
  }
});

it('shows older reports without inventing a time series', async () => {
  await createSessionRepository().save({
    id: 'legacy', exerciseId: 'sample-arm', startedAt: '2026-01-01T00:00:00Z',
    endedAt: '2026-01-01T00:00:04Z', durationMs: 4000, validRepCount: 1,
    unevaluableRepCount: 0, reliableFrameRatio: null, source: 'live',
  });
  render(<MemoryRouter initialEntries={['/report/legacy']}><App /></MemoryRouter>);
  expect(await screen.findByText(/这条旧记录看不到每次手臂抬了多高/)).toBeDefined();
  expect(screen.queryByRole('heading', { name: '双臂角度时序' })).toBeNull();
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
  expect(screen.getByRole('status').textContent).toContain('左臂没跟上，这次未计数');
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
  expect(screen.getByRole('status').textContent).toContain('这次没能记录到练习');
});

it('shows the reached goal only at the explicitly selected count', async () => {
  const push = await startSession('/session/bilateral-raise', 2);
  completeRaise(push);
  expect(screen.getByText('目标 2')).toBeDefined();
  expect(screen.getByRole('status').textContent).not.toContain('达到本次目标');
  completeRaise(push);
  expect(screen.getByRole('status').textContent).toBe('完成了 2 次，达到本次目标。');
});

it('saves the actual count when ending early and starts the next visit without a previous goal', async () => {
  const push = await startSession('/session/bilateral-raise', 3);
  completeRaise(push);
  expect(screen.getByRole('status').textContent).not.toContain('达到本次目标');
  await click(/结束练习/);
  expect(await screen.findByText(/你完成了 1 次/)).toBeDefined();
  await screen.findByRole('heading', { name: '本次练习' });
  fireEvent.click(screen.getByRole('link', { name: '再练一次' }));
  expect((screen.getByRole('spinbutton', { name: '本次目标次数' }) as HTMLInputElement).value).toBe('');
  expect(screen.getByRole('status').textContent).toContain('面对镜头站好');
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

it('lets the frame-loop watchdog interrupt coaching and resumes after stable fresh frames', async () => {
  const timers = vi.spyOn(window, 'setInterval');
  const push = await startSession();
  completeRaise(push);
  expect(screen.getByText('01')).toBeDefined();
  const watchdog = timers.mock.calls.find(([, delay]) => delay === 150)?.[0];
  if (typeof watchdog !== 'function') throw new Error('Expected the pose frame-loop watchdog');

  const now = performance.now();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 500);
  act(() => watchdog());
  clock.mockRestore();
  expect(screen.getByRole('status').textContent).toContain('暂时没看清你的动作');
  expect(screen.getByText('01')).toBeDefined();
  expect(screen.getByText('左肩角度').parentElement?.textContent).toContain('—');

  pose(push, 0);
  expect(screen.getByRole('status').textContent).not.toContain('可以继续');
  pose(push, 0);
  expect(screen.getByRole('status').textContent).toContain('好了，可以继续练习');
  expect(screen.getByText('01')).toBeDefined();
});

it('stops and releases the active camera when leaving the practice page', async () => {
  const timers = vi.spyOn(window, 'setInterval');
  const clear = vi.spyOn(window, 'clearInterval');
  const push = await startSession();
  pose(push, 0);
  const sessionIds = timers.mock.calls.flatMap(([, delay], i) =>
    delay === 150 || delay === 250 ? [timers.mock.results[i].value] : []);
  expect(sessionIds).toHaveLength(2);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await click(/返回练习项目/);
  expect(screen.queryByRole('button', {name:/暂停/})).toBeNull();
  expect(camera.stop).toHaveBeenCalledTimes(1);
  for (const id of sessionIds) expect(clear).toHaveBeenCalledWith(id);
  expect(await createSessionRepository().list()).toEqual([]);
});

it('defaults to compact on mobile and switches views without restarting the camera', async () => {
  vi.stubGlobal('matchMedia', () => ({matches:true}));
  const push = await startSession();
  pose(push, 10);
  expect(screen.queryByText('左肩角度')).toBeNull();
  expect(screen.getByRole('button', {name: /结束练习/})).toBeDefined();
  await click(/专业分析/);
  expect(screen.getByText('左肩角度')).toBeDefined();
  await click(/简洁练习/);
  expect(screen.queryByText('左肩角度')).toBeNull();
  expect(screen.getByRole('button', {name: /暂停/})).toBeDefined();
});
