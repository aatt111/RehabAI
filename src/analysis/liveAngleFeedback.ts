import { angleShortfall, displayShortfall, targetName } from './angleTarget';
import type { AngleTarget } from './types';
import type { MotionStage } from '../types';

// Provisional engineering defaults for speech and live feedback stability.
const stability = { confirmMs: 180, minFrames: 2, maxGapMs: 450, sideTieDeg: 2 };
type Pair = [left: number, right: number];
type Focus = 'left' | 'right' | 'even' | 'left-reached' | 'right-reached' | 'reached';
type Sample = { timeMs: number; stage: MotionStage; left: number | null; right: number | null };
type Candidate = { focus: Focus; since: number; frames: number };

function focusFor([left, right]: Pair): Focus {
  if (!left && !right) return 'reached';
  if (!left) return 'left-reached';
  if (!right) return 'right-reached';
  if (Math.abs(left - right) < stability.sideTieDeg) return 'even';
  return left > right ? 'left' : 'right';
}

function messageFor(focus: Focus, target: AngleTarget) {
  const name = targetName(target);
  const reached = target.source === 'guidance' ? '已达到指导目标' : '已进入计次区';
  switch (focus) {
    case 'reached': return `双臂${reached}`;
    case 'left-reached': return `左臂${reached}，右臂再抬一点`;
    case 'right-reached': return `右臂${reached}，左臂再抬一点`;
    case 'right': return `右臂距${name}更远，双臂继续抬起`;
    case 'left': return `左臂距${name}更远，双臂继续抬起`;
    case 'even': return `双臂都还差一点，继续抬向${name}`;
  }
}

export function createLiveAngleFeedback(target: AngleTarget) {
  let candidate: Candidate | undefined;
  let confirmed: Focus | undefined;
  let previousTime: number | undefined;

  function reset() {
    candidate = undefined;
    confirmed = undefined;
    previousTime = undefined;
  }

  return (sample?: Sample) => {
    if (!sample || sample.left === null || sample.right === null ||
      ![sample.timeMs, sample.left, sample.right].every(Number.isFinite)) {
      reset();
      return undefined;
    }
    const { timeMs, stage, left, right } = sample;
    if (previousTime !== undefined && (timeMs <= previousTime || timeMs - previousTime > stability.maxGapMs)) reset();
    previousTime = timeMs;
    const angles: Pair = [left, right];
    if (stage !== 'raising' && stage !== 'holding') {
      reset();
      return { angles, remaining: null, instruction: '' };
    }
    const remaining: Pair = [displayShortfall(angleShortfall(left, target)), displayShortfall(angleShortfall(right, target))];
    const focus = focusFor(remaining);
    if (candidate?.focus !== focus) candidate = { focus, since: timeMs, frames: 1 };
    else candidate.frames++;
    const stable = timeMs - candidate.since >= stability.confirmMs && candidate.frames >= stability.minFrames;
    if (stable) confirmed = focus;
    return { angles, remaining, instruction: confirmed ? messageFor(confirmed, target) : '' };
  };
}

export type LiveAngleFeedback = NonNullable<ReturnType<ReturnType<typeof createLiveAngleFeedback>>>;
