import type { PoseFrame } from '../../src/types';

// Synthetic, front-facing camera coordinates, 1 s rise and 1.4 s descent.
export const rates = [10, 15, 20, 30];
export const positive = [
  'normal',
  'wrist100',
  'wrist300',
  'wrist500',
  'both wrists',
  'elbow',
  'hip',
  'fast',
  'lag',
  'spike',
  'dropped',
];
export const negative = [
  'single',
  'alternating',
  'partial',
  'missing peak',
  'absent',
  'gap',
  'reverse time',
  'duplicate',
  'different person',
  'shake',
];

export function pose(t: number, left: number, right = left): PoseFrame {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
  for (const [s, angle] of [left, right].entries()) {
    const sign = s ? -1 : 1;
    const x = 0.5 + sign * 0.1;
    const a = (angle * Math.PI) / 180;
    const dx = sign * 0.12 * Math.sin(a);
    const dy = 0.16 * Math.cos(a);
    function put(i: number, x: number, y: number) {
      Object.assign(landmarks[i + s], { x, y });
    }
    put(11, x, 0.28);
    put(23, x, 0.65);
    put(25, x, 0.92);
    put(13, x + dx, 0.28 + dy);
    put(15, x + 2 * dx, 0.28 + 2 * dy);
    for (const i of [17, 19, 21]) put(i, x + 2.2 * dx, 0.28 + 2.2 * dy);
    put(7, 0.5 + sign * 0.04, 0.16);
  }
  landmarks[0].y = 0.17;
  return { timestampMs: t, imageWidth: 640, imageHeight: 480, landmarks };
}

export function sequence(name: string, fps: number) {
  const frames: PoseFrame[] = [];
  const rise = name === 'fast' ? 500 : 1000;
  const angle = (t: number) => 85 * Math.max(0, Math.min(1, (t - 800) / rise, (3600 - t) / 1400));
  for (let n = 0; n < fps * 4.4; n++) {
    const t = (n * 1000) / fps;
    const point = (ms: number) => n === Math.round((ms * fps) / 1000);
    let a = angle(t),
      b = a;
    if (name === 'single') b = 0;
    if (name === 'lag') b = angle(t - 170);
    if (name === 'alternating') b = angle(t - 1200);
    if (name === 'partial') a = b = a * 0.67;
    if (name === 'shake') a = b = 15 + 14 * Math.sin(t / 45);
    const f = pose(t, a, b);
    if (name.startsWith('wrist') && t >= 1700 && t < 1700 + Number(name.slice(5)))
      f.landmarks[15].visibility = 0.15;
    if (name === 'both wrists' && t >= 1450 && t < 2500) {
      f.landmarks[15].x = 1.01;
      f.landmarks[16].x = -0.01;
    }
    if (t >= 1400 && t < 1600 && (name === 'elbow' || name === 'hip'))
      f.landmarks[name === 'hip' ? 24 : 13].visibility = 0.1;
    if (name === 'spike' && point(1400)) f.landmarks[13].x = 0.05;
    if (name === 'dropped' && t >= 1400 && t < 1600) continue;
    if (name === 'missing peak' && t >= 1500 && t < 2700) f.landmarks[14].visibility = 0.05;
    if (name === 'absent' && t >= 1500 && t < 2700) f.landmarks = [];
    if (name === 'gap' && t >= 1400 && t < 2050) continue;
    if (name === 'different person') {
      if (t >= 1400 && t < 1550) f.landmarks = [];
      if (t >= 1550) for (const p of f.landmarks) p.x += 0.15;
    }
    if (point(1400) && ['reverse time', 'duplicate'].includes(name))
      f.timestampMs = frames.at(-1)!.timestampMs - (name === 'duplicate' ? 0 : 20);
    frames.push(f);
  }
  return frames;
}
