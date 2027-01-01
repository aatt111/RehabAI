import type { BilateralResult } from '../motion';
import type { PullMetrics } from '../motion/pulldown';
import type { Framing } from '../pose/framing';
import type { PoseFrame, ReliabilityResult } from '../types';

export type Tracking = 'TRACKING' | 'DEGRADED' | 'TEMPORARILY_LOST' | 'RECOVERING' | 'LOST';
export interface PracticeSample {
  motion: BilateralResult & { pull?: PullMetrics };
  reliability: ReliabilityResult;
  angleQuality: ReliabilityResult;
  armQuality: ReliabilityResult[];
  state: Tracking;
  guide?: Framing;
  trial: boolean;
  aspect: number;
  hint: string;
  cancelled: string;
  recovered: boolean;
  interrupted: boolean;
  calibrated: boolean;
  readyMaxDeg: number;
  suppressWrist: boolean[];
}
export interface PracticeTracker {
  update(frame: PoseFrame): PracticeSample;
  skipTrial(): void;
}
