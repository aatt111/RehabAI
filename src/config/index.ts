import type { ExerciseConfig } from '../types';

export const exercises: ExerciseConfig[] = [{
  id: 'sample-arm', name: '上肢动作 · 工程示例',
  description: '仅用于导航与接口联调，尚未审核，不提供正式练习指导。',
  requiredLandmarkIndices: [11, 13, 15], reviewStatus: 'pending',
}];

export const technicalConfig = {
  countLimitedFrames: false,
  poseIntegration: 'not-connected',
} as const;
