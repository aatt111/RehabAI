import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { demoSummary } from '../src/mocks';

describe('five page navigation', () => {
  beforeEach(() => localStorage.removeItem('rehabai.sessions.v1'));

  it('shows the clickable path from home to a real camera session', async () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(screen.getByRole('link', { name: /开始练习/ }).getAttribute('href')).toBe('/exercises');
    expect(screen.getByRole('link', { name: '实时练习' }).getAttribute('href')).toBe('/session/bilateral-raise');
  });

  it.each([
    ['/', '让每一次练习都有清晰的记录。'],
    ['/exercises', '练习项目'],
    ['/session/bilateral-raise', '双臂侧平举'],
    ['/session/sample-arm', '双臂侧平举'],
    ['/reports', '练习报告'],
    ['/history', '个人记录'],
  ])('renders %s', async (path, heading) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: heading, level: 1 })).toBeTruthy());
  });

  it.each(['/history', '/reports', '/report/archive'])('preserves legacy single-arm labels on %s', async path => {
    localStorage.setItem('rehabai.sessions.v1', JSON.stringify([{ ...demoSummary, id: 'archive' }]));
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(await screen.findByText(/单侧手臂侧平举/)).toBeDefined();
  });

  it('shows a useful empty state for a report that is not stored', async () => {
    render(<MemoryRouter initialEntries={['/report/missing']}><App /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: '没有找到这条记录' })).toBeTruthy());
  });

  it('never presents the fixed demo report as a real saved session', async () => {
    render(<MemoryRouter initialEntries={['/report/demo-session']}><App /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('heading', { name: '没有找到这条记录' })).toBeTruthy());
  });

  it('keeps unknown routes and exercise IDs recoverable', () => {
    const { unmount } = render(<MemoryRouter initialEntries={['/session/missing']}><App /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: '练习不存在' })).toBeTruthy();
    unmount();
    render(<MemoryRouter initialEntries={['/missing']}><App /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: '页面不存在' })).toBeTruthy();
  });
});
