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

export const raiseCountEntryDeg = 70;
export const raiseCountExitDeg = 60;
export const raiseReadyMaxDeg = 25;

const defaults: SideRaiseOptions = {
  side: 'left', readyMaxDeg: raiseReadyMaxDeg, departMinDeg: 35,
  targetEnterDeg: raiseCountEntryDeg, targetExitDeg: raiseCountExitDeg,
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

type JointIndices = [number, number, number];
const shoulders: Record<MotionSide, JointIndices> = { left: [11, 13, 23], right: [12, 14, 24] };

export interface BilateralResult extends MotionResult {
  leftAngleDeg: number | null;
  rightAngleDeg: number | null;
  waitingFor: MotionSide | null;
  outOfSync: boolean;
}

function smooth(samples: number[], angle: number, size: number) {
  samples.push(angle);
  if (samples.length > size) samples.shift();
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function nextStage(stage: MotionStage, angle: number, options: SideRaiseOptions): MotionStage | undefined {
  switch (stage) {
    case 'unknown': return angle <= options.readyMaxDeg ? 'ready' : undefined;
    case 'ready': return angle >= options.departMinDeg ? 'raising' : undefined;
    case 'raising':
      if (angle >= options.targetEnterDeg) return 'holding';
      if (angle <= options.readyMaxDeg) return 'ready';
      break;
    case 'holding': return angle <= options.targetExitDeg ? 'returning' : undefined;
    case 'returning':
      if (angle <= options.readyMaxDeg) return 'ready';
      if (angle >= options.targetEnterDeg) return 'holding';
      break;
  }
}

// Both shoulders share one cycle. Never combine two independent rep counts.
function createRaiseTracker(options: SideRaiseOptions, maxLagMs?: number, timed = false) {
  if (!validOptions(options)) throw new Error('Invalid side raise engineering parameters');
  const sides: MotionSide[] = maxLagMs === undefined ? [options.side] : ['left', 'right'];
  const calculator = createAngleCalculator(options.minVectorPx);
  const samples = sides.map((): number[] => []);
  let stage: MotionStage = 'unknown';
  let repCount = 0;
  let lastTimestamp: number | undefined;
  let candidate: MotionStage | undefined;
  let candidateFrames = 0;
  let candidateSince = 0;
  let sampleTime = 0;
  let previousAngles: number[] | undefined;
  let previousTime = 0;
  let suspendedAt: number | undefined;
  let mismatchSince: number | undefined;
  let waitingFor: MotionSide | null = null;
  let outOfSync = false;

  function clearCycle(laggingSide: MotionSide | null = null) {
    stage = 'unknown';
    previousAngles = undefined;
    suspendedAt = undefined;
    samples.forEach(history => { history.length = 0; });
    candidate = undefined;
    candidateFrames = 0;
    mismatchSince = undefined;
    waitingFor = laggingSide;
    outOfSync = laggingSide !== null;
  }

  function confirm(next: MotionStage | undefined) {
    if (!next) { candidate = undefined; candidateFrames = 0; return; }
    if (candidate !== next) candidateSince = sampleTime;
    candidateFrames = candidate === next ? candidateFrames + 1 : 1;
    candidate = next;
    if (candidateFrames < options.confirmationFrames || (timed && sampleTime - candidateSince < 32)) return;
    if (stage === 'returning' && next === 'ready') repCount++;
    stage = next;
    waitingFor = null;
    outOfSync = false;
    candidate = undefined;
    candidateFrames = 0;
  }

  function advance(angles: number[], time: number) {
    sampleTime = time;
    const prior = previousAngles;
    const dt = time - previousTime;
    previousAngles = angles;
    previousTime = time;
    const first = nextStage(stage, angles[0], options);
    const second = sides.length === 2 ? nextStage(stage, angles[1], options) : first;
    // The first matching frame must arrive within the tolerance, even at low frame rates.
    if (maxLagMs !== undefined && mismatchSince !== undefined && time - mismatchSince > maxLagMs) {
      clearCycle(waitingFor);
      return;
    }
    if (outOfSync) {
      // Retain the delayed side in the feedback until both arms settle at the start.
      confirm(first === 'ready' && second === 'ready' ? 'ready' : undefined);
      return;
    }
    if (first !== second) {
      if (stage !== 'unknown') mismatchSince ??= time;
      const lifting = stage === 'ready' || stage === 'raising';
      const leftBehind = lifting ? angles[0] < angles[1] : angles[0] > angles[1];
      waitingFor = leftBehind ? 'left' : 'right';
      confirm(undefined);
      return;
    }
    mismatchSince = undefined;
    waitingFor = null;
    if (timed && first && prior && dt>0) {
      // A noisy threshold reversal must not confirm a transition in the wrong direction.
      const sign = first === 'raising' || first === 'holding' ? 1 : -1;
      if (angles.some((v,i)=> sign*(v-prior[i])*1000/dt < -95)) {
        confirm(undefined);
        return;
      }
    }
    confirm(first);
  }

  function result(angles: number[] | null) {
    return { stage, repCount, valid: angles !== null, angles, waitingFor, outOfSync };
  }

  return {
    update(frame: PoseFrame | null, reliability: ReliabilityResult) {
      if (!frame || reliability.status !== 'reliable') {
        clearCycle();
        return result(null);
      }
      const time = frame.timestampMs;
      if (!Number.isFinite(time) || time < 0 ||
          (lastTimestamp !== undefined && (time <= lastTimestamp || time - lastTimestamp > options.maxGapMs))) {
        clearCycle();
        lastTimestamp = Number.isFinite(time) && time >= 0 ? time : undefined;
        return result(null);
      }
      if (suspendedAt !== undefined) {
        if (mismatchSince !== undefined) mismatchSince += time-suspendedAt;
        suspendedAt = undefined;
      }
      lastTimestamp = time;
      const angles: number[] = [];
      for (const [i, side] of sides.entries()) {
        const angle = calculator.calculate(frame, shoulders[side]);
        if (angle === null) {
          clearCycle();
          return result(null);
        }
        angles.push(smooth(samples[i], angle, options.smoothingWindow));
      }
      advance(angles, time);
      return result(angles);
    },
    suspend(time: number) {
      // Freeze the last confirmed stage only. Do not span gaps with evidence.
      suspendedAt ??= time;
      previousAngles = undefined;
      samples.forEach(history => { history.length = 0; });
      confirm(undefined);
    },
    reset() {
      clearCycle();
      repCount = 0;
      lastTimestamp = undefined;
    },
  };
}

export function createMotionAnalyzer(overrides: Partial<SideRaiseOptions> = {}): MotionAnalyzer {
  const tracker = createRaiseTracker({ ...defaults, ...overrides });
  return {
    update(frame, reliability) {
      const { stage, repCount, valid, angles } = tracker.update(frame, reliability);
      return { stage, repCount, valid, angleDeg: angles?.[0] ?? null };
    },
    reset: tracker.reset,
  };
}

type BilateralOptions = Omit<SideRaiseOptions, 'side'> & { maxLagMs: number; timed: boolean };

export function createBilateralAnalyzer(overrides: Partial<BilateralOptions> = {}) {
  // Provisional timing tolerance for ordinary left/right camera and movement differences.
  const { maxLagMs = 600, timed = false, ...options } = overrides;
  if (!Number.isFinite(maxLagMs) || maxLagMs < 0) throw new Error('Invalid bilateral timing tolerance');
  const tracker = createRaiseTracker({ ...defaults, ...options }, maxLagMs, timed);
  return {
    suspend: tracker.suspend,
    update(frame: PoseFrame | null, reliability: ReliabilityResult): BilateralResult {
      const { angles, ...result } = tracker.update(frame, reliability);
      return {
        ...result, angleDeg: null,
        leftAngleDeg: angles?.[0] ?? null, rightAngleDeg: angles?.[1] ?? null,
      };
    },
    reset: tracker.reset,
  };
}
