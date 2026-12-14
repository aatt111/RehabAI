import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Layers } from '../../src/pose/anatomy/Controls';
import { sampleContrast } from '../../src/pose/anatomy/contrast';
import { preset, project } from '../../src/pose/anatomy/geometry';
import { profiles } from '../../src/pose/anatomy/muscleDynamics';
import { pose } from '../session/raises';

it('keeps the movement skeleton, anatomy and arm regions independent across modes', () => {
  let settings = preset(4);
  expect(settings.style).toEqual({ ...profiles.侧平举重点, dynamic: true });
  expect(settings.style.shoulder).toBeGreaterThan(settings.style.torso);
  const view = () =>
    createElement(Layers, {
      settings,
      set: (next) => {
        settings = next;
      },
    });
  const screen = render(view());
  function toggle(name: string) {
    fireEvent.click(screen.getByLabelText(name));
    screen.rerender(view());
  }
  toggle('运动关键点骨架');
  expect(settings.deep && !settings.bones).toBe(true);
  toggle('肌肉组织');
  expect(settings.deep && !settings.muscles).toBe(true);
  toggle('肌肉组织');
  toggle('前臂肌群');
  toggle('解剖骨骼');
  expect(settings.muscles && !settings.deep).toBe(true);
  fireEvent.click(screen.getByText('透视'));
  screen.rerender(view());
  expect(settings.regions.lower).toBe(false);
  expect(settings.regions.cap && settings.deep && settings.muscles).toBe(true);
  expect(preset(3).regions.lower).toBe(true);
  fireEvent.click(screen.getByText('恢复默认设置'));
  expect(settings).toEqual(preset(3));
});

it('limits shoulder exposure sampling, smooths reversals and clears when disabled', () => {
  const sample = sampleContrast({ readyState: 4 } as HTMLVideoElement);
  const p = project(pose(1, 32));
  const data = [255, 255, 255, 255, 0, 0, 0, 255];
  const getImageData = vi.fn(() => ({ data }));
  const ctx = { getImageData, drawImage: vi.fn(), clearRect: vi.fn() };
  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  try {
    expect(sample(0, p, true)).toEqual([-16, 19]);
    data.splice(0, 8, 0, 0, 0, 255, 255, 255, 255, 255);
    expect(sample(200, p, true)).toEqual([-16, 19]);
    expect(getImageData).toHaveBeenCalledTimes(1);
    const [a, b] = sample(250, p, true);
    expect(a).toBeGreaterThan(-16);
    expect(a).toBeLessThan(0);
    expect(b).toBeLessThan(19);
    expect(b).toBeGreaterThan(0);
    expect(sample(280, p, false)).toEqual([0, 0]);
    expect(sample(290, p, true)).toEqual([19, -16]);
    getImageData.mockImplementation(() => {
      throw new Error('unavailable');
    });
    expect(sample(700, p, true)).toEqual([0, 0]);
    expect(sample(1000, p, true)).toEqual([0, 0]);
    expect(getImageData).toHaveBeenCalledTimes(4);
  } finally {
    spy.mockRestore();
  }
});
