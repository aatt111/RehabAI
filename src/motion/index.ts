import type { AngleCalculator, MotionAnalyzer, MotionResult, MotionStage, PoseFrame, ReliabilityResult } from '../types';

export type MotionSide = 'left' | 'right';

/** Engineering demo parameters; these are not clinical exercise limits. */
export interface SideRaiseOptions {
  side: MotionSide;
  readyMaxDeg: number;
  departMinDeg: number;
  targetEnterDeg: number;
  targetExitDeg: number;
  confirmationFrames: number;
  smoothingWindow: number;
  maxGapMs: number;
  minVectorPx: number;
}

const defaults: SideRaiseOptions = {
  side: 'left', readyMaxDeg: 25, departMinDeg: 35,
  targetEnterDeg: 70, targetExitDeg: 60,
  confirmationFrames: 2, smoothingWindow: 3, maxGapMs: 500, minVectorPx: 5,
};

function validOptions(value: SideRaiseOptions): boolean {
  return (value.side === 'left' || value.side === 'right') &&
    [value.readyMaxDeg, value.departMinDeg, value.targetEnterDeg, value.targetExitDeg,
      value.maxGapMs, value.minVectorPx].every(Number.isFinite) &&
    0 <= value.readyMaxDeg && value.readyMaxDeg < value.departMinDeg &&
    value.departMinDeg < value.targetExitDeg && value.targetExitDeg < value.targetEnterDeg &&
    value.targetEnterDeg <= 180 && value.maxGapMs > 0 && value.minVectorPx > 0 &&
    Number.isInteger(value.confirmationFrames) && value.confirmationFrames > 0 &&
    Number.isInteger(value.smoothingWindow) && value.smoothingWindow > 0;
}

/** Indices are [shoulder, elbow, hip]; the angle is at the shoulder. */
export function createAngleCalculator(minVectorPx = defaults.minVectorPx): AngleCalculator {
  if (!Number.isFinite(minVectorPx) || minVectorPx <= 0) throw new Error('minVectorPx must be positive');
  return {
    calculate(frame: PoseFrame, [shoulderIndex, elbowIndex, hipIndex]) {
      const { landmarks, imageWidth: width, imageHeight: height } = frame;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
      const shoulder = landmarks[shoulderIndex];
      const elbow = landmarks[elbowIndex];
      const hip = landmarks[hipIndex];
      if (!shoulder || !elbow || !hip ||
          [shoulder, elbow, hip].some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
      const armX = (elbow.x - shoulder.x) * width;
      const armY = (elbow.y - shoulder.y) * height;
      const torsoX = (hip.x - shoulder.x) * width;
      const torsoY = (hip.y - shoulder.y) * height;
      const armLength = Math.hypot(armX, armY);
      const torsoLength = Math.hypot(torsoX, torsoY);
      if (armLength < minVectorPx || torsoLength < minVectorPx) return null;
      const cosine = (armX * torsoX + armY * torsoY) / (armLength * torsoLength);
      return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
    },
  };
}

export function createMotionAnalyzer(overrides: Partial<SideRaiseOptions> = {}): MotionAnalyzer {
  const options = { ...defaults, ...overrides };
  if (!validOptions(options)) throw new Error('Invalid side raise engineering parameters');
  const indices: [number, number, number] = options.side === 'left' ? [11, 13, 23] : [12, 14, 24];
  const calculator = createAngleCalculator(options.minVectorPx);
  let stage: MotionStage = 'unknown';
  let repCount = 0;
  let lastTimestamp: number | undefined;
  let samples: number[] = [];
  let candidate: MotionStage | undefined;
  let candidateFrames = 0;

  const clearCycle = () => {
    stage = 'unknown';
    samples = [];
    candidate = undefined;
    candidateFrames = 0;
  };
  const output = (angleDeg: number | null, valid: boolean): MotionResult =>
    ({ stage, repCount, angleDeg, valid });
  const confirm = (next: MotionStage | undefined) => {
    if (!next) { candidate = undefined; candidateFrames = 0; return; }
    candidateFrames = candidate === next ? candidateFrames + 1 : 1;
    candidate = next;
    if (candidateFrames < options.confirmationFrames) return;
    if (stage === 'returning' && next === 'ready') repCount++;
    stage = next;
    candidate = undefined;
    candidateFrames = 0;
  };

  return {
    update(frame: PoseFrame | null, reliability: ReliabilityResult) {
      if (!frame || reliability.status !== 'reliable') {
        clearCycle();
        return output(null, false);
      }
      const time = frame.timestampMs;
      if (!Number.isFinite(time) || time < 0 ||
          (lastTimestamp !== undefined && (time <= lastTimestamp || time - lastTimestamp > options.maxGapMs))) {
        clearCycle();
        lastTimestamp = Number.isFinite(time) && time >= 0 ? time : undefined;
        return output(null, false);
      }
      lastTimestamp = time;
      const angle = calculator.calculate(frame, indices);
      if (angle === null) {
        clearCycle();
        return output(null, false);
      }
      samples.push(angle);
      if (samples.length > options.smoothingWindow) samples.shift();
      const ordered = [...samples].sort((a, b) => a - b);
      const middle = Math.floor(ordered.length / 2);
      const smoothed = ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;

      let next: MotionStage | undefined;
      switch (stage) {
        case 'unknown': if (smoothed <= options.readyMaxDeg) next = 'ready'; break;
        case 'ready': if (smoothed >= options.departMinDeg) next = 'raising'; break;
        case 'raising':
          if (smoothed >= options.targetEnterDeg) next = 'holding';
          else if (smoothed <= options.readyMaxDeg) next = 'ready';
          break;
        case 'holding': if (smoothed <= options.targetExitDeg) next = 'returning'; break;
        case 'returning':
          if (smoothed <= options.readyMaxDeg) next = 'ready';
          else if (smoothed >= options.targetEnterDeg) next = 'holding';
          break;
      }
      confirm(next);
      return output(smoothed, true);
    },
    reset() {
      clearCycle();
      repCount = 0;
      lastTimestamp = undefined;
    },
  };
}
