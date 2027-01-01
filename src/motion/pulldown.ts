import { createAngleCalculator, type BilateralResult, type MotionSide } from './index';
import type { MotionStage, PoseFrame, ReliabilityResult } from '../types';
import { distance } from '../pose/framing';

// Engineering defaults for a front camera, not prescribed joint ranges.
// Distances are in projected shoulder widths. Flexion = 180° - interior angle.
export const pullConfig = {
  ready: 36, depart: 45, target: 78, exit: 65,
  wristStart: 0.78, elbowStart: 0.16, wristReturnTolerance: 0.22,
  wristDeparture: 0.15, wristDrop: 0.50, wristBottom: 0.55, elbowBottom: 0.12,
  minElbowDrop: 0.18, minWristAboveElbow: 0.08,
  releaseRise: 0.16, releaseDeg: 8, rePullDrop: 0.17,
  settleMs: 280, confirmMs: 65, minFrames: 2, smoothMs: 55, gapMs: 500,
  limitedMs: 330, syncMs: 650, cueMs: 240, mismatchDeg: 24, heightDifference: 0.18,
  recoveryFlexion: 28, recoveryHeight: 0.35,
  returnHintMs: 2400, tempoChange: 0.35,
};

type Side = { flexion: number; wristHeight: number; elbowHeight: number };
type Arms = [Side, Side];
export type PullMetrics = {
  wristDrop: [number, number];
  targetLagMs: number | null;
};
export type PullResult = BilateralResult & {
  pull?: PullMetrics;
};
const calculator = createAngleCalculator();
export function measurePull(frame: PoseFrame, referenceWidth?: number): Arms | null {
  if (!frame.landmarks[11] || !frame.landmarks[12]) return null;
  const span = distance(frame, 11, 12);
  const width = referenceWidth ?? span;
  if (!Number.isFinite(span) || span < Math.max(12, frame.imageWidth * 0.055) ||
      !Number.isFinite(width) || width <= 0) return null;
  const arms: Side[] = [];
  for (const i of [0, 1]) {
    const angle = calculator.calculate(frame, [13 + i, 11 + i, 15 + i]);
    if (angle === null || !Number.isFinite(angle)) return null;
    const height = (index: number) =>
      (frame.landmarks[11 + i].y - frame.landmarks[index + i].y) * frame.imageHeight / width;
    arms.push({ flexion: 180 - angle, wristHeight: height(15), elbowHeight: height(13) });
  }
  return [arms[0], arms[1]];
}

function smooth(previous: Arms | undefined, current: Arms, weight: number): Arms {
  if (!previous) return current;
  function side(i: 0 | 1) {
    const mix = (key: keyof Side) => previous![i][key] * (1 - weight) + current[i][key] * weight;
    return { flexion: mix('flexion'), wristHeight: mix('wristHeight'), elbowHeight: mix('elbowHeight') };
  }
  return [side(0), side(1)];
}

export function createPulldownAnalyzer(options: Partial<typeof pullConfig> = {}) {
  const c = { ...pullConfig, ...options };
  if (Object.values(c).some(value => !Number.isFinite(value) || value < 0) ||
      !(c.ready < c.depart && c.depart < c.exit && c.exit < c.target && c.target <= 180) ||
      c.wristBottom >= c.wristStart || c.elbowBottom >= c.elbowStart || c.wristDeparture >= c.wristDrop ||
      !Number.isInteger(c.minFrames) || c.minFrames < 2 || !c.smoothMs || !c.gapMs || !c.syncMs) {
    throw new RangeError('高位下拉的阶段阈值或计时配置无效');
  }
  let stage: MotionStage = 'unknown';
  let count = 0;
  let previousTime: number | undefined;
  let lastGood: number | undefined;
  let recovering = false;
  let filtered: Arms | undefined;
  let anchor: Arms | undefined;
  let candidate: { next: MotionStage; since: number; frames: number } | undefined;
  let waiting: { side: MotionSide; since: number } | undefined;
  let targetAt: [number | null, number | null] = [null, null];
  let targetLagMs: number | null = null;
  let maxDrop = [0, 0], peakFlexion = [0, 0], returningDrop = [Infinity, Infinity];
  let cycleStart = 0, returnStart = 0;
  let priorDuration: number | undefined;
  let mismatchSince: number | undefined;
  let lastMessage = '', messageUntil = 0;

  function resetCycle() {
    candidate = waiting = undefined;
    targetAt = [null, null];
    targetLagMs = null;
    maxDrop = [0, 0];
    peakFlexion = [0, 0];
    returningDrop = [Infinity, Infinity];
    mismatchSince = undefined;
  }

  function update(t: number, raw: Arms | null, quality: ReliabilityResult['status'], severe = false) {
    let cancelled = '', hint = '', outOfSync = false;
    const dt = previousTime === undefined ? 0 : t - previousTime;
    const badClock = !Number.isFinite(t) || t < 0 || (previousTime !== undefined && dt <= 0);
    if (!badClock) previousTime = t;
    const active = stage !== 'unknown' && stage !== 'ready';
    function result(angles?: Arms, metrics?: PullMetrics) {
      const motion: PullResult = {
        stage, repCount: count, valid: !!angles, angleDeg: null,
        leftAngleDeg: angles?.[0].flexion ?? null, rightAngleDeg: angles?.[1].flexion ?? null,
        waitingFor: waiting?.side ?? null, outOfSync, pull: metrics,
      };
      return { motion, cancelled, hint, settling: candidate?.next === 'ready' && stage === 'unknown' };
    }
    function lose(reason: string) {
      if (active) cancelled = reason;
      stage = 'unknown';
      filtered = anchor = undefined;
      lastGood = undefined;
      recovering = false;
      resetCycle();
      lastMessage = '';
    }
    if (badClock || dt > c.gapMs || severe) {
      lose(badClock || dt > c.gapMs ? '视频时间不连续' : '关键点位置或画面异常');
      return result();
    }
    if (!raw || quality !== 'reliable') {
      candidate = undefined;
      recovering = true;
      mismatchSince = undefined;
      if (stage === 'raising') targetAt = [null, null];
      if (lastGood === undefined || t - lastGood > c.limitedMs) lose('连续画面受限');
      return result();
    }
    if (lastGood !== undefined && recovering && (t - lastGood > c.limitedMs || filtered?.some((a, i) =>
      Math.abs(raw[i].flexion - a.flexion) > c.recoveryFlexion ||
      Math.abs(raw[i].wristHeight - a.wristHeight) > c.recoveryHeight ||
      Math.abs(raw[i].elbowHeight - a.elbowHeight) > c.recoveryHeight ||
      (stage === 'holding' && raw[i].flexion <= c.ready) ||
      (stage === 'raising' && raw[i].flexion < a.flexion - c.releaseDeg) ||
      (stage === 'returning' && raw[i].flexion > a.flexion + c.releaseDeg)))) {
      lose('遮挡前后姿态不连续');
      return result();
    }
    if (recovering && waiting && lastGood !== undefined) waiting.since += t - lastGood;
    recovering = false;
    lastGood = t;
    const arms = smooth(filtered, raw, 1 - Math.exp(-dt / c.smoothMs));
    filtered = arms;
    const start = arms.map(a => a.flexion <= c.ready && a.wristHeight >= c.wristStart && a.elbowHeight >= c.elbowStart);
    const drop = (i: number) => (anchor?.[i].wristHeight ?? arms[i].wristHeight) - arms[i].wristHeight;
    const home = start.map((ok, i) => ok && drop(i) <= c.wristReturnTolerance);
    const departing = arms.map((a, i) => a.flexion >= c.depart && drop(i) >= c.wristDeparture);
    const bottom = arms.map((a, i) => a.flexion >= c.target && drop(i) >= c.wristDrop &&
      a.wristHeight <= c.wristBottom && a.elbowHeight <= c.elbowBottom &&
      (anchor?.[i].elbowHeight ?? a.elbowHeight) - a.elbowHeight >= c.minElbowDrop &&
      a.wristHeight - a.elbowHeight >= c.minWristAboveElbow);
    if (stage === 'raising' || stage === 'holding') {
      for (const i of [0, 1]) {
        maxDrop[i] = Math.max(maxDrop[i], drop(i));
        peakFlexion[i] = Math.max(peakFlexion[i], arms[i].flexion);
      }
    }
    // Wrists can already be on their way up while both elbows are still
    // deeply bent. Use both signals to label the return without waiting for 65°.
    const returning = arms.map((a, i) => a.flexion <= c.exit ||
      (maxDrop[i] - drop(i) >= c.releaseRise && peakFlexion[i] - a.flexion >= c.releaseDeg));
    let next: MotionStage | undefined;
    let sides: boolean[] = [];
    switch (stage) {
      case 'unknown':
        if (start.every(Boolean)) next = 'ready';
        break;
      case 'ready':
        if (start.every(Boolean)) anchor = arms;
        sides = departing;
        if (departing.every(Boolean)) next = 'raising';
        break;
      case 'raising':
        sides = bottom;
        for (const i of [0, 1]) {
          if (bottom[i]) targetAt[i] ??= t;
          else targetAt[i] = null;
        }
        if (bottom.every(Boolean)) next = 'holding';
        else if (home.every(Boolean)) next = 'ready';
        break;
      case 'holding':
        sides = returning;
        if (returning.every(Boolean)) next = 'returning';
        break;
      case 'returning':
        sides = home;
        for (const i of [0, 1]) returningDrop[i] = Math.min(returningDrop[i], drop(i));
        if (home.every(Boolean)) next = 'ready';
        else if (bottom.every((ok, i) => ok && drop(i) - returningDrop[i] >= c.rePullDrop)) next = 'holding';
        else if (t - returnStart > c.returnHintMs) hint = '还没看到双手回到上方起点，本次暂未计数。';
        break;
    }

    // Check the deadline before clearing a pending side. A slow frame may
    // be the first observation of both arms crossing a gate after timeout.
    if (waiting && t - waiting.since >= c.syncMs) {
      outOfSync = true;
      lose('双臂未同步');
      lastMessage = '双臂未同步，本轮不计。请回到上方起点。';
      messageUntil = t + 1400;
      hint = lastMessage;
      return result();
    }
    if (sides.length && sides[0] !== sides[1]) {
      waiting = { side: sides[0] ? 'right' : 'left', since: waiting?.since ?? t };
    } else waiting = undefined;

    const angleDiff = Math.abs(arms[0].flexion - arms[1].flexion);
    const heightDiff = arms[0].elbowHeight - arms[1].elbowHeight;
    if (active && (angleDiff > c.mismatchDeg || Math.abs(heightDiff) > c.heightDifference)) {
      mismatchSince ??= t;
      if (t - mismatchSince >= c.cueMs) hint = Math.abs(heightDiff) > c.heightDifference
        ? (heightDiff > 0 ? '左' : '右') + '肘在画面里偏高，请留意两侧节奏。' : '左右屈肘幅度有差异，请留意两侧节奏。';
    } else mismatchSince = undefined;

    if (stage === 'raising' && !next) {
      const i = bottom[0] || (!bottom[1] && arms[0].flexion < c.target && arms[1].flexion >= c.target) ? 1 : 0;
      const side = i ? '右' : '左';
      const a = arms[i];
      if (a.flexion >= c.target) {
        hint = drop(i) < c.wristDrop || a.wristHeight > c.wristBottom
          ? side + '肘角已到，尚未检测到足够的' + side + '手腕下移。'
          : a.wristHeight - a.elbowHeight < c.minWristAboveElbow
            ? side + '手腕与肘部的相对位置尚未满足计数条件。'
            : side + '肘角已到，肘部位置尚未进入识别区。';
      } else if (waiting) hint = (i ? '左' : '右') + '臂先到，' + side + '肘还未进入下拉区。';
    }
    if (next && stage === 'raising' && next === 'holding') hint = '双侧已到，正在确认下拉区。';
    if (!next) candidate = undefined;
    else {
      if (candidate?.next !== next) candidate = { next, since: t, frames: 1 };
      else candidate.frames++;
      const required = stage === 'unknown' ? c.settleMs : c.confirmMs;
      if (candidate.frames >= c.minFrames && t - candidate.since >= required) {
        if (stage === 'returning' && next === 'holding') {
          lose('未还原就再次下拉');
          lastMessage = '双手没有回到上方起点，本轮不计。';
          messageUntil = t + 1400;
          hint = lastMessage;
          return result();
        }
        if (next === 'raising') {
          cycleStart = t;
          lastMessage = '';
        }
        if (next === 'holding' && targetAt[0] !== null && targetAt[1] !== null)
          targetLagMs = Math.abs(targetAt[0] - targetAt[1]);
        if (next === 'returning') {
          returnStart = t;
          returningDrop = [drop(0), drop(1)];
        }
        if (next === 'ready') {
          if (stage === 'returning') {
            count++;
            const duration = t - cycleStart;
            if (priorDuration && Math.abs(duration / priorDuration - 1) > c.tempoChange) {
              lastMessage = '这次比上次' + (duration > priorDuration ? '慢' : '快') + '，请留意练习节奏。';
              messageUntil = t + 1500;
            }
            priorDuration = duration;
          } else if (stage === 'raising') {
            cancelled = '未进入下拉目标区';
            lastMessage = '双臂还未进入下拉区就返回，本轮不计。';
            messageUntil = t + 1400;
          }
          resetCycle();
          anchor = arms;
        }
        stage = next;
        hint = '';
        candidate = undefined;
      }
    }
    if (t < messageUntil && !hint) hint = lastMessage;
    return result(arms, { wristDrop: [drop(0), drop(1)], targetLagMs });
  }
  return { update };
}
