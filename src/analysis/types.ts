import type { AngleMetric, MotionStage, ReliabilityResult } from '../types';

export type Quality = ReliabilityResult['status'];
export type AnglePair = [left: number | null, right: number | null];
export interface AngleTarget {
  degrees: number;
  source: 'guidance' | 'counting';
}

export interface AngleSample {
  timeMs: number;
  angles: AnglePair;
  angleDifference: number | null;
  stage: MotionStage;
  repetition: number | null;
  quality: Quality;
  run: number;
}

export interface QualitySpan {
  startMs: number;
  endMs: number;
  quality: Quality | 'gap';
}

export interface Repetition {
  /** Pulldown only. Projected wrist travel uses the shoulder span as unit. */
  wristDrop?: AnglePair;
  targetLagMs?: number | null;
  id: number;
  number: number;
  startMs: number;
  endMs: number;
  completed: boolean;
  evaluable: boolean;
  reasons: string[];
  startAngles: AnglePair;
  peaks: AnglePair;
  amplitudes: AnglePair;
  peakDifference: number | null;
  meanAngleDifference: number | null;
  raisingMs: number | null;
  topMs: number | null;
  holdingMs: null;
  returningMs: number | null;
  raisingSpeed: AnglePair;
  returningSpeed: AnglePair;
  reliableRatio: number | null;
  angleCoverage: number;
  completePhases: boolean;
  hasUnavailableIntervals: boolean;
}

export interface GroupStatistics {
  evaluable: number;
  unevaluable: number;
  incomplete: number;
  averagePeak: AnglePair;
  averageAmplitude: AnglePair;
  minAmplitude: number | null;
  maxAmplitude: number | null;
  amplitudeStdDev: number | null;
  amplitudeChange: number | null;
  averageDurationMs: number | null;
  averageRaisingMs: number | null;
  averageTopMs: number | null;
  averageReturningMs: number | null;
  durationCv: number | null;
  durationChangeMs: number | null;
  meanPeakDifference: number | null;
  meanAmplitudeDifference: number | null;
  meanAngleDifference: number | null;
  asymmetryChange: number | null;
}

export interface SessionAnalysis {
  version: 1;
  evidence?: { angleFrames: number; interruptions: number; recoveries: number; issues: [string, number][] };
  metric?: AngleMetric;
  angleTarget?: AngleTarget;
  samples: AngleSample[];
  spans: QualitySpan[];
  repetitions: Repetition[];
  frames: Record<Quality, number>;
  statistics: GroupStatistics;
}
