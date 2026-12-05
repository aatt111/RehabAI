import type { PoseDetector } from '../types';

export const createPoseDetector = (): PoseDetector => ({
  async initialize() { throw new Error('视觉识别尚未接入'); },
  detect: () => null,
  dispose() {},
});
