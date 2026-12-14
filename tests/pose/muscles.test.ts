import { expect, it } from 'vitest';
import { pose } from '../session/raises';
import { project } from '../../src/pose/anatomy/geometry';
import { muscleDriver } from '../../src/pose/anatomy/muscleDynamics';
import { section } from '../../src/pose/anatomy/muscleMaterial';
it('keeps tension and visibility independent of the opposite side, wrists and counting stage', () => {
  const f = pose(0, 86, 10);
  const original = structuredClone(f);
  const p = project(f, [15, 16]);
  expect(muscleDriver()(f, p, 0, 'ready').tension).toBeGreaterThan(0.99);
  expect(muscleDriver()(f, p, 1, 'holding').tension).toBeLessThan(0.01);
  expect(f).toEqual(original);
});
it('holds a steady contour and resets after lost joints, gaps or timeline rewind', () => {
  const run = muscleDriver();
  for (let n = 0; n < 160; n++) {
    const f = pose(n * 33, 90);
    expect(run(f, project(f), 0, 'holding').tension).toBe(1);
  }
  const low = pose(5300, 0);
  expect(run(low, [], 0, 'holding').confidence).toBe(0);
  expect(run(low, project(low), 0, 'raising').tension).toBe(0);
  const top = pose(6000, 90);
  expect(run(top, project(top), 0, 'returning').tension).toBe(1);
  expect(run(low, project(low), 0, 'holding').tension).toBe(0);
});
it('loads continuously and releases without accumulated growth at different video rates', () => {
  const cycles = [15, 30, 60].map((fps) => {
    const run = muscleDriver();
    const out: number[] = [];
    for (let n = 0; n <= fps * 12; n++) {
      const time = (n / fps) % 4;
      const angle = Math.min(90, Math.max(0, Math.min(time, 3 - time) * 90));
      const f = pose((n * 1000) / fps, angle);
      const v = run(f, project(f), 0, time < 1 ? 'raising' : time < 2 ? 'holding' : 'returning');
      if ((n * 3) % fps === 0) out.push(v.tension);
    }
    expect(out[5]).toBeGreaterThan(0.99);
    expect(out[7]).toBeGreaterThan(out[2]);
    expect(out[36]).toBeLessThan(0.001);
    return out;
  });
  cycles[0].forEach((v, i) => expect(Math.abs(v - cycles[2][i])).toBeLessThan(0.05));
});
it('bulges locally with anchors fixed and no dependence on pigment', () => {
  for (const spread of [0, 0.5, 1]) {
    for (const t of [0, 1]) expect(section(t, spread, 1)).toEqual(section(t, spread, 0));
    expect(section(0.38, spread, 1).width).toBeGreaterThan(section(0.38, spread, 0).width * 1.05);
    for (let j = 0; j <= 100; j++) expect(section(j / 100, spread, 1).width).toBeGreaterThanOrEqual(0);
  }
});
