import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from '../src/App';

describe('page navigation', () => {
  it('navigates home → exercises → session without fabricating a session', () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(screen.getByRole('link', { name: '开始练习' }));
    fireEvent.click(screen.getByRole('link', { name: '查看练习框架' }));
    expect(screen.getByLabelText('摄像头占位区域')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '开始练习' }));
    expect(screen.getByText(/暂无法开始/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '结束练习' }));
    expect(screen.getByText(/未生成或保存报告/)).toBeTruthy();
  });
  it.each([
    ['/history', '历史记录'], ['/report/demo-session', '练习报告 · 模拟演示'],
    ['/report/missing', '练习报告'], ['/session/missing', '练习不存在'], ['/missing', '页面不存在'],
  ])('renders %s', (path, heading) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: heading, level: 1 })).toBeTruthy();
  });
});
