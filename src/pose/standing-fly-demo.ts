import type { Landmark, PoseFrame } from '../types';

const body: Array<[number, number]> = [
  [.50, .18], [.51, .16], [.52, .16], [.53, .16], [.49, .16], [.48, .16], [.47, .16],
  [.55, .19], [.45, .19], [.52, .21], [.48, .21], [.60, .31], [.40, .31],
  [.74, .34], [.26, .34], [.90, .31], [.10, .31], [.92, .32], [.08, .32],
  [.92, .31], [.08, .31], [.91, .30], [.09, .30], [.56, .57], [.44, .57],
  [.57, .74], [.43, .74], [.58, .91], [.42, .91], [.58, .92], [.42, .92],
  [.60, .94], [.40, .94],
];

function sample(timestampMs: number, close: number, leftWristVisibility = .97): PoseFrame {
  const landmarks: Landmark[] = body.map(([x, y]) => ({ x, y, z: 0, visibility: .97 }));
  for (const id of [13, 14, 15, 16, 17, 18, 19, 20, 21, 22]) {
    const point = landmarks[id];
    point.x += (.5 - point.x) * close * .94;
    point.z = -close * (id < 15 ? .15 : .29);
  }
  landmarks[15].visibility = leftWristVisibility;
  return { timestampMs, imageWidth: 1280, imageHeight: 720, landmarks };
}

export const standingFlyDemo: { source: 'demo'; frames: PoseFrame[] } = {
  source: 'demo',
  frames: [
    sample(0, 0), sample(250, .35), sample(500, .75), sample(750, 1),
    sample(1000, .75), sample(1250, .35), sample(1500, 0),
    sample(1750, .35, .12),
    { timestampMs: 2000, imageWidth: 1280, imageHeight: 720, landmarks: [] },
    sample(2250, 0),
  ],
};
