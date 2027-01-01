import type { SessionAnalysis } from '../analysis/types';

export interface Landmark { x: number; y: number; z: number; visibility?: number }
export interface PoseFrame {
  timestampMs: number;
  landmarks: Landmark[];
  imageWidth: number;
  imageHeight: number;
}
export type MotionStage = 'ready' | 'raising' | 'holding' | 'returning' | 'unknown';
export interface ReliabilityResult {
  status: 'reliable' | 'limited' | 'invalid';
  score: number | null;
  reasons: string[];
}
export interface MotionResult {
  stage: MotionStage; repCount: number; angleDeg: number | null; valid: boolean;
}
export interface SessionSummary {
  id: string; exerciseId: string; startedAt: string; endedAt: string;
  durationMs: number; validRepCount: number; unevaluableRepCount: number;
  reliableFrameRatio: number | null; source: 'live' | 'demo';
  analysis?: SessionAnalysis;
}
export type AngleMetric = 'shoulder-abduction' | 'elbow-flexion';
export interface ExerciseConfig {
  metric?: AngleMetric;
  id: string; name: string; description: string;
  requiredLandmarkIndices: number[]; reviewStatus: 'pending' | 'reviewed';
  guidanceTargetDeg?: number;
}
export interface PoseDetector {
  initialize(): Promise<void>;
  detect(video: HTMLVideoElement, timestampMs: number): PoseFrame | null;
  dispose(): void;
}
export interface ReliabilityEvaluator {
  evaluate(frame: PoseFrame | null): ReliabilityResult;
  reset(): void;
}
export interface AngleCalculator {
  calculate(frame: PoseFrame, indices: [number, number, number]): number | null;
}
export interface MotionAnalyzer {
  update(frame: PoseFrame | null, reliability: ReliabilityResult): MotionResult;
  reset(): void;
}
export interface SessionRepository {
  save(summary: SessionSummary): Promise<void>;
  list(): Promise<SessionSummary[]>;
  get(id: string): Promise<SessionSummary | null>;
}
