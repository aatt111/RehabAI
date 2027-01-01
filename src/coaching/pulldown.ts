import type { CoachFrame, CoachPrompt } from './live';
import type { Framing } from '../pose/framing';
import type { MotionStage } from '../types';

export const pullLabels: Record<MotionStage, string> = {
  ready: '准备就绪', raising: '下拉中', holding: '到达下拉区', returning: '还原中', unknown: '等待起点',
};

export const pullLifecycle = {
  idle: '坐姿正对镜头，让头顶上方的双手和两侧肘部都入画。',
  running: '请让双肩、双肘和手腕完整入画。',
  paused: '次数已保留，继续后将重新确认上方起点。',
  sample: '模拟演示中。观察双肘下移和双手还原的过程。',
  noData: '还没有记录到下拉动作，请检查上方取景范围。',
};

const placement: Partial<Record<Framing, string>> = {
  empty: '请坐在镜头前，让上半身进入画面。',
  shoulders: '正对镜头，确认双肩清晰可见。',
  elbows: '请让两侧肘部都入画，避开器械遮挡。',
  up: '给头顶留出空间，让双手完整入画。',
  back: '两侧空间不足，请将镜头移远一些。',
  lower: '请回到双手在头顶上方的起点。',
  steady: '正在确认上方起点，请保持片刻。',
  trial: '试拉不计次，观察双肘和手腕是否都在画面内。',
  return: '试拉不计次，双手回到上方后开始正式记录。',
};

const instructions: Record<MotionStage, string> = {
  ready: '起点已确认，等待双肘一起下移。',
  raising: '正在下拉，留意两侧手腕是否同步下降。',
  holding: '已进入下拉区，接下来观察双手还原。',
  returning: '正在还原，双手回到上方起点后计次。',
  unknown: '请回到上方起点，重新确认后再计数。',
};

export function pullTrackingPrompt(frame: CoachFrame): CoachPrompt | undefined {
  const { guide, hint, state } = frame;
  if (frame.motion.outOfSync) return undefined;
  if (guide && ['empty', 'up', 'back', 'elbows', 'shoulders'].includes(guide)) {
    return { id: 'position-' + guide, text: hint || placement[guide]!, priority: 0, urgent: state === 'LOST' };
  }
  if (state === 'LOST' || state === 'TEMPORARILY_LOST')
    return { id: 'lost', text: hint || (state === 'LOST' ? '识别中断，请回到上方起点。' : '暂时看不清，计数暂停。'), priority: 0, urgent: true };
}

export function pullExercisePrompt({ motion, guide, hint }: CoachFrame): CoachPrompt {
  const scope = motion.stage;
  if (hint) return { id: 'pull-' + hint, text: hint, priority: 2, urgent: motion.outOfSync, scope };
  if (guide) return { id: guide, text: placement[guide] ?? pullLifecycle.running, priority: 2 };
  if (motion.waitingFor) {
    const side = motion.waitingFor === 'left' ? '左' : '右';
    return { id: 'sync-' + side, text: '等待' + side + '臂同步，双侧都完成后才计次。', priority: 2, scope };
  }
  return { id: scope, text: instructions[scope], priority: scope === 'ready' ? 5 : 2, scope };
}
