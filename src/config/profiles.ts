import { phaseLabels, raiseCoach, type CoachStrategy } from '../coaching/live';
import { pullExercisePrompt, pullLabels, pullLifecycle, pullTrackingPrompt } from '../coaching/pulldown';
import { raiseCountEntryDeg, raiseCountExitDeg, raiseReadyMaxDeg } from '../motion';
import { pullConfig } from '../motion/pulldown';
import { createPullTracker } from '../session/pullTracking';
import { createPracticeTracker } from '../session/raiseTracking';
import type { PracticeTracker } from '../session/tracking';
import type { ExerciseConfig, MotionStage } from '../types';
import { bilateralRaise, latPulldown } from './index';
import { exerciseMedia } from './media';

interface ExerciseProfile {
  tracker: (required: readonly number[], trial: boolean) => PracticeTracker;
  zones: { ready: number; target: number; descent: number };
  labels: Record<MotionStage, string>;
  coach: CoachStrategy;
  joint: string;
  region: string;
  position: string;
  muscle: string;
  start: string;
  framing: string;
  cycle: string;
  tip: string;
  details: string;
  demo: (typeof exerciseMedia)[keyof typeof exerciseMedia]['demo'];
}

const profiles: Record<string, ExerciseProfile> = {
  [bilateralRaise.id]: {
    tracker: createPracticeTracker,
    zones: { ready: raiseReadyMaxDeg, target: raiseCountEntryDeg, descent: raiseCountExitDeg },
    labels: phaseLabels, coach: raiseCoach, joint: '肩角度', region: '肩部', position: '站姿',
    muscle: '三角肌中束', start: '双臂自然下垂',
    framing: '双臂展开时，两侧手腕和髋部都要在画面内。空间不足时可横放手机。',
    cycle: '双臂一起抬起和放下',
    tip: '肩、肘和髋入画后可开始计数。角度来自二维投影，肌群颜色仅供示意。',
    details: '肩角计数依据双肩、肘、髋。手腕不清晰时仍可记录完整抬放，手腕细节暂不可用。短时丢点会先暂存进度。',
    demo: exerciseMedia['bilateral-raise'].demo,
  },
  [latPulldown.id]: {
    tracker: createPullTracker,
    zones: { ready: pullConfig.ready, target: pullConfig.target, descent: pullConfig.exit },
    labels: pullLabels,
    coach: { tracking: pullTrackingPrompt, exercise: pullExercisePrompt, messages: pullLifecycle },
    joint: '肘屈角', region: '背部', position: '坐姿', muscle: '背阔肌 · 肱二头肌',
    start: '双手在头顶上方',
    framing: '镜头正对上半身，给头顶留出空间。避开器械立柱，确认肩、肘和手腕全程入画。',
    cycle: '双肘下移，双手回到上方',
    tip: '肘屈角从伸直的 0° 算起。计数还需双腕下移和双肘到位。背部颜色仅为示意。',
    details: '肘屈角为 180° 减去肩、肘、腕组成的二维夹角。计次还会核对双腕相对起点的下移量和肘部位置。髋部不参与计数。画面中断后，请回到上方起点。系统无法判断是否坐稳、横杆在颈前或颈后、器械重量或肌肉实际发力。',
    demo: exerciseMedia['lat-pulldown'].demo,
  },
};

export function profileFor(exercise: ExerciseConfig) {
  const profile = profiles[exercise.id];
  if (!profile) throw new Error('未配置动作分析策略 ' + exercise.id);
  return profile;
}
