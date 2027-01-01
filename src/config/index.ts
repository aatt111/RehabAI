import type { ExerciseConfig } from '../types';

export const bilateralRaise: ExerciseConfig = {
  metric: 'shoulder-abduction', id: 'bilateral-raise', name: '双臂侧平举',
  description: '双臂从身体两侧一起抬起，同时到达目标区，再一起放回起点，计为一次。',
  requiredLandmarkIndices: [11, 12, 13, 14, 15, 16, 23, 24], reviewStatus: 'pending',
};
export const latPulldown: ExerciseConfig = {
  id: 'lat-pulldown', name: '坐姿器械颈前高位下拉', metric: 'elbow-flexion',
  description: '从双手在头顶上方开始，双肘一起向下，双腕随横杆下降，再一起回到上方起点，计为一次。',
  requiredLandmarkIndices: [11, 12, 13, 14, 15, 16], reviewStatus: 'pending',
};
export const exercises: ExerciseConfig[] = [bilateralRaise, latPulldown];
export const sessionPath = (id: string) => '/session/' + id;
export const practicePath = `/session/${bilateralRaise.id}`;
export const legacyArmId = 'sample-arm';

export function sessionExercise(id?: string) {
  return id === legacyArmId ? bilateralRaise : exercises.find(exercise => exercise.id === id);
}

export function exerciseName(id: string) {
  if (id === legacyArmId) return '单侧手臂侧平举';
  return exercises.find(exercise => exercise.id === id)?.name ?? '练习记录';
}

export const technicalConfig = {
  countLimitedFrames: false,
  poseIntegration: 'connected',
} as const;
