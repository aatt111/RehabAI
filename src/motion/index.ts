import type { AngleCalculator, MotionAnalyzer } from '../types';

export const createAngleCalculator = (): AngleCalculator => ({ calculate: () => null });
export const createMotionAnalyzer = (): MotionAnalyzer => ({
  update: () => ({ stage: 'unknown', repCount: 0, angleDeg: null, valid: false }),
  reset() {},
});
