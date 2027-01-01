import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { exercises, bilateralRaise, latPulldown, sessionPath } from '../../src/config';
import { exerciseMedia } from '../../src/config/media';
import { profileFor } from '../../src/config/profiles';
import { demoSummary } from '../../src/mocks';
import { createSessionRepository } from '../../src/storage';
import { createSessionRecorder } from '../../src/analysis/recorder';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.removeItem('rehabai.sessions.v1');
});

function visit(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

it('registers each exercise with a distinct workflow and Pages media', () => {
  expect(exercises.map(e => e.id).sort()).toEqual(Object.keys(exerciseMedia).sort());
  expect(profileFor(latPulldown).tracker).not.toBe(profileFor(bilateralRaise).tracker);
  expect(() => profileFor({ ...bilateralRaise, id: 'not-registered' })).toThrow();
  visit('/exercises');
  for (const exercise of exercises) {
    const article = screen.getByRole('heading', { name: exercise.name }).closest('article')!;
    expect(within(article).getByRole('button', { name: '查看动作示范' })).toBeDefined();
    const link = within(article).getByRole('link', { name: '进入实时练习' });
    expect(link.getAttribute('href')).toBe(sessionPath(exercise.id));
  }
});

it('can preview a pulldown without starting a camera or creating a report', async () => {
  const open = vi.fn();
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: open } });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  visit('/');
  fireEvent.click(screen.getByRole('link', { name: /坐姿器械颈前高位下拉/ }));
  fireEvent.click(screen.getByRole('button', { name: '免摄像头预览' }));
  expect(screen.getByLabelText('高位下拉模拟预览')).toBeDefined();
  expect(screen.getByText('教学素材')).toBeDefined();
  expect(screen.queryByRole('button', { name: '结束练习' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '退出预览' }));
  expect(open).not.toHaveBeenCalled();
  expect(await createSessionRepository().list()).toEqual([]);
});

it('separates trends and list filters for mixed local records', async () => {
  const repo = createSessionRepository();
  for (const [i, exercise] of [latPulldown, bilateralRaise, latPulldown].entries()) {
    await repo.save({
      ...demoSummary, id: 's' + i, exerciseId: exercise.id, source: 'live',
      validRepCount: i + 1, startedAt: new Date(1000 * (i + 1)).toISOString(),
    });
  }
  visit('/history');
  const graph = await screen.findByRole('img', { name: '每次练习计数柱状图' });
  const counts = () => [...graph.querySelectorAll('strong')].map(e => e.textContent);
  expect(counts()).toEqual(['1', '3']);
  const filter = screen.getByRole('combobox', { name: '筛选动作' });
  fireEvent.change(filter, { target: { value: bilateralRaise.id } });
  expect(counts()).toEqual(['2']);
  expect(screen.getAllByRole('link', { name: /次 ·/ })).toHaveLength(1);
  fireEvent.change(filter, { target: { value: latPulldown.id } });
  expect(counts()).toEqual(['1', '3']);
  expect(screen.getAllByRole('link', { name: /次 ·/ })).toHaveLength(2);
});

it('does not label an old shoulder report as elbow flexion', async () => {
  await createSessionRepository().save({
    ...demoSummary, source: 'live', id: 'mixed', exerciseId: latPulldown.id,
    analysis: createSessionRecorder().report(),
  });
  visit('/report/mixed');
  expect(await screen.findByText(/这条记录没有可用的下拉曲线/)).toBeDefined();
  expect(screen.queryByText('双侧肘屈角时序')).toBeNull();
  expect(screen.queryByText('双臂角度时序')).toBeNull();
});
