import type { PoseFrame } from '../../types';

// Front-view vector illustration. The bar has a fixed grip and the two arm
// segments retain their lengths throughout the cable travel.
export const pullDuration = 6000;
export const pullSteps = [
  { at: 0, title: '上方起点', text: '正面坐姿，横杆在头顶上方。确认画面能完整容纳双手。' },
  { at: 1750, title: '同步下拉', text: '观察双肘向下移动，横杆从面前经过，左右手腕一起下降。' },
  { at: 3000, title: '下拉区域', text: '横杆来到胸前，双肘在肩部下方。画面只追踪人体关键点。' },
  { at: 4320, title: '平稳还原', text: '双手随横杆回到上方，双侧重新进入起点区域后记录一次。' },
];

export function pullSequence(ms: number) {
  const progress = Math.max(0, Math.min(1, (ms - 650) / 2050, (5550 - ms) / 2250));
  const depth = (1 - Math.cos(Math.PI * progress)) / 2;
  return { depth, step: ms < 650 || ms >= 5550 ? 0 : ms < 2700 ? 1 : ms < 3300 ? 2 : 3 };
}

export function pullPose(depth: number) {
  const wrist = { x: 344, y: 68 + 145 * depth };
  const shoulder = { x: 287, y: 202 };
  const dx = wrist.x - shoulder.x, dy = wrist.y - shoulder.y;
  const span = Math.hypot(dx, dy);
  const along = (78 ** 2 - 72 ** 2 + span ** 2) / (2 * span);
  const across = Math.sqrt(Math.max(0, 78 ** 2 - along ** 2));
  const elbow = {
    x: shoulder.x + (dx * along - dy * across) / span,
    y: shoulder.y + (dy * along + dx * across) / span,
  };
  return { shoulder, elbow, wrist, hip: { x: 275, y: 333 } };
}

// Only used by the opt-in illustration, never delivered to a live session.
export function pullDemoFrame(ms: number): PoseFrame {
  const { shoulder, elbow, wrist, hip } = pullPose(pullSequence(ms % pullDuration).depth);
  const landmarks: PoseFrame['landmarks'] = [];
  [shoulder, elbow, wrist, hip].forEach((p, j) => {
    for (const side of [0, 1]) landmarks[[11, 13, 15, 23][j] + side] = {
      x: (side ? 480 - p.x : p.x) / 480, y: p.y / 420, z: 0, visibility: 1,
    };
  });
  return { timestampMs: ms, imageWidth: 480, imageHeight: 420, landmarks };
}
