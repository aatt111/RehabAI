export const fps = 30;
export const shotFrames = 240;
export const duration = 2 * shotFrames / fps;

// Decoder timestamps are in seconds and can fall a fraction of a microsecond
// below a frame boundary. Seeking to EOF still displays the last video frame.
export function frameAt(seconds: number) {
  return Math.max(0, Math.min(2 * shotFrames - 1, Math.floor(seconds * fps + 0.0001)));
}

const cues = [
  {
    until: 24, phase: '准备', front: '双脚站稳，双手持铃放在大腿两侧。',
    oblique: '双肘微弯，手腕与前臂对齐。', side: '头、胸廓和骨盆保持稳定。',
  },
  {
    until: 80, phase: '抬起', front: '两侧上臂一起向外展开，手肘保持微弯。',
    oblique: '上臂带动前臂向外抬，避免弯举。', side: '躯干保持直立，不向后仰借力。',
  },
  {
    until: 115, phase: '换向', front: '上臂接近肩高时减速，平稳换向。',
    oblique: '手腕略低于手肘，肘部仍有弯曲。', side: '头部保持稳定，避免耸肩。',
  },
  {
    until: 202, phase: '下放', front: '稳住躯干，双臂沿原路缓慢放下。',
    oblique: '前臂随上臂回落，保持肘部微弯。', side: '哑铃沿弧线回落，身体不前后摆动。',
  },
  {
    until: shotFrames, phase: '回位', front: '双手回到大腿两侧，稳住哑铃。',
    oblique: '双臂自然垂下，肘部不锁死。', side: '哑铃在体侧减速停稳，躯干保持直立。',
  },
];

export function shotAt(frame: number) {
  const index = frame % shotFrames;
  return { dual: frame >= shotFrames, index, cue: cues.find(cue => index < cue.until)! };
}
