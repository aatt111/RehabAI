import { createViewpointCheck } from '../reliability/viewpoint';
import { createAngleCalculator, createBilateralAnalyzer, raiseCountEntryDeg, raiseReadyMaxDeg, type BilateralResult } from '../motion';
import { armsDown, framing, tightSpace, wristIssues, type Framing } from '../pose/framing';
import { createRaiseQuality, discontinuity } from '../reliability/raise';
import type { PoseFrame } from '../types';

import type { Tracking } from './tracking';
export type { Tracking } from './tracking';
const timeouts = { gap: 500, core: 800, absent: 300, prompt: 180, stance: 280 };
const empty: BilateralResult = {
  stage: 'unknown',
  valid: false,
  angleDeg: null,
  leftAngleDeg: null,
  rightAngleDeg: null,
  repCount: 0,
  waitingFor: null,
  outOfSync: false,
};

export function createPracticeTracker(required: readonly number[], trial = false) {
  const viewpoint = createViewpointCheck();
  const evaluate = createRaiseQuality(required);
  const options = { maxGapMs: timeouts.core, timed: true, smoothingWindow: 1 };
  let analyzer = createBilateralAnalyzer(options);
  let readyMaxDeg = raiseReadyMaxDeg;
  let startAngles: number[] = [];
  const calculator = createAngleCalculator();
  let motion = empty;
  let previous: PoseFrame | undefined;
  let previousTime: number | undefined;
  let missingSince: number | undefined;
  let absentSince: number | undefined;
  let recoverySamples = 0;
  let lost = '';
  let calibrated = false;
  let stableSince: number | undefined;
  let trialStarted = false;
  let trialRaised = false;
  let warning = '',
    pending = '',
    pendingSince = 0,
    recoveredUntil = 0;
  let edgeDuringTrial = false;
  let readyUntil = 0,
    readyHint = '';
  let shownGuide: Framing | undefined,
    nextGuide: Framing | undefined,
    guideSince = 0;
  let holdAnnounced = false;

  function update(frame: PoseFrame) {
    const { reliability, angleQuality, armQuality } = evaluate(frame);
    const t = frame.timestampMs;
    const gap = previousTime === undefined ? 0 : t - previousTime;
    const invalidClock = !Number.isFinite(t) || t < 0 || (previousTime !== undefined && gap <= 0);
    if (!invalidClock) previousTime = t;
    const inCycle = motion.stage === 'raising' || motion.stage === 'holding' || motion.stage === 'returning';
    let cancelled = '',
      recovered = false,
      interrupted = false;
    let guide: Framing | undefined;
    let state = 'TRACKING' as Tracking;
    let hint = '';

    function cancel(reason: string) {
      if (inCycle) cancelled = reason;
      motion = analyzer.update(null, angleQuality);
      previous = undefined;
      missingSince = undefined;
      recoverySamples = 0;
      absentSince = undefined;
      lost = reason;
      stableSince = undefined;
      trialStarted = trialRaised = false;
      recoveredUntil = readyUntil = 0;
      warning = pending = '';
      state = 'LOST';
    }
    function hold(reason: string) {
      if (!previous || lost) {
        cancel(lost || reason);
        return;
      }
      if (missingSince === undefined) {
        interrupted = true;
        holdAnnounced = false;
        recoveredUntil = 0;
        missingSince = t;
        analyzer.suspend(t);
      }
      if (!frame.landmarks.length) absentSince ??= t;
      recoverySamples = 0;
      if (t - previous.timestampMs >= timeouts.core) cancel(reason);
      else state = 'TEMPORARILY_LOST';
    }

    const angles = [0, 1].map((i) => calculator.calculate(frame, [11 + i, 13 + i, 23 + i]));
    const validCore = angleQuality.status === 'reliable' && angles.every((a) => a !== null);
    const widest = Math.max(angles[0] ?? 180, angles[1] ?? 180);
    const rest = validCore && (widest <= raiseReadyMaxDeg || (widest <= 32 && armsDown(frame)));
    const wrists = validCore ? wristIssues(frame) : [];
    const wrist = wrists.find((w) => w.hide)?.text || wrists.find((w) => w.text)?.text || '';
    const resized =
      previous && (previous.imageWidth !== frame.imageWidth || previous.imageHeight !== frame.imageHeight);
    if (absentSince !== undefined && t - absentSince >= timeouts.absent) cancel('持续无人');
    if (frame.landmarks.length) absentSince = undefined;
    if (invalidClock || gap > timeouts.gap || resized) {
      cancel(invalidClock ? '时间戳异常' : resized ? '画面尺寸变化' : '视频断流');
      if (resized) {
        calibrated = false;
        startAngles = [];
      }
    }
    if (!calibrated) {
      guide = framing(frame);
      if (guide === 'ready' && !validCore) guide = 'lower';
      if (trial && trialStarted && validCore) {
        if (wrist) edgeDuringTrial = true;
        if (angles.every((a) => a! >= 45)) trialRaised = true;
        guide = trialRaised ? 'return' : 'trial';
        if (trialRaised && rest) {
          trial = false;
          guide = 'steady';
          stableSince = t;
          startAngles = [];
        }
      } else if (!rest || guide !== 'ready') {
        stableSince = undefined;
        startAngles = [];
        if (guide === 'ready') guide = 'lower';
      } else {
        if (startAngles.length && Math.abs(startAngles[0] - widest) > 6) {
          stableSince = undefined;
          startAngles = [];
        }
        stableSince ??= t;
        startAngles.push(widest);
        guide = 'steady';
        if (t - stableSince >= timeouts.stance) {
          if (trial) {
            trialStarted = true;
            guide = 'trial';
          } else {
            calibrated = true;
            guide = undefined;
            lost = '';
            if (motion.repCount === 0 && startAngles.length >= 3 && startAngles.every((a) => a > raiseReadyMaxDeg)) {
              readyMaxDeg = Math.min(32, Math.max(...startAngles) + 1);
              analyzer = createBilateralAnalyzer({ ...options, readyMaxDeg, departMinDeg: readyMaxDeg + 10 });
            }
          }
        }
      }
      // Real resting observations may confirm ready during calibration, never a raise.
      if (rest && (guide === 'steady' || calibrated) && !trial) {
        motion = analyzer.update(frame, angleQuality);
        previous = frame;
        viewpoint(frame, true);
      } else {
        motion = analyzer.update(null, angleQuality);
        previous = undefined;
      }
      if (calibrated) {
        readyUntil = t + 1000;
        readyHint = edgeDuringTrial
          ? '试抬时手腕接近边缘，可后退或横放手机'
          : tightSpace(frame)
            ? '手腕可能出画，可后退或横放手机'
            : '站位合适，可以开始';
      }
    } else if (state !== 'LOST') {
      const p = frame.landmarks;
      // Reject a cross-body sweep. An unsigned shoulder angle alone cannot distinguish it.
      const inward =
        validCore &&
        angles.some((a, i) => a! >= 35 && (p[11 + i].x - p[12 - i].x) * (p[13 + i].x - p[11 + i].x) < 0);
      const shifted = validCore && viewpoint(frame, rest && !inCycle);
      if (shifted) {
        angleQuality.status = 'limited';
        angleQuality.reasons.push('肩线与起点差异过大');
        hold('肩线与起点差异过大');
      } else if (inward) hold('上臂方向与侧平举不符');
      else if (!validCore) {
        hold(angleQuality.reasons[0] ?? '肩角无法计算');
      } else {
        const mismatch = previous && discontinuity(previous, frame);
        const age = previous ? t - previous.timestampMs : 0;
        if (mismatch && missingSince === undefined) hold(mismatch);
        else if (mismatch) cancel(mismatch);
        else if (missingSince !== undefined && previous) {
          const before = [motion.leftAngleDeg, motion.rightAngleDeg];
          const incompatible = angles.some((a, i) => {
            const delta = a! - (before[i] ?? a!);
            return (
              Math.abs(delta) > Math.min(65, 12 + age * 0.25) ||
              (motion.stage === 'raising' && delta < -14) ||
              (motion.stage === 'returning' && delta > 14) ||
              (motion.stage === 'holding' && a! <= readyMaxDeg) ||
              (motion.stage === 'ready' && (before[i] ?? 0) < readyMaxDeg + 10 && a! >= raiseCountEntryDeg)
            );
          });
          if (age > timeouts.core || incompatible) cancel('丢失前后动作不连续');
          else if (++recoverySamples < 2) state = 'RECOVERING';
          else {
            recovered = true;
            if (holdAnnounced) recoveredUntil = t + 650;
            warning = pending = '';
            missingSince = undefined;
            absentSince = undefined;
            recoverySamples = 0;
          }
        }
        if (state === 'TRACKING') {
          motion = analyzer.update(frame, angleQuality);
          previous = frame;
          if (motion.outOfSync) {
            if (!lost) cancelled = '双臂不同步';
            lost = '双臂不同步';
          }
          if (motion.stage === 'ready') lost = '';
          if (lost) state = 'LOST';
          else if (reliability.status !== 'reliable' || wrist) state = 'DEGRADED';
        }
      }
    }

    const held = state === 'TEMPORARILY_LOST' || state === 'RECOVERING';
    const issue = held
      ? '正在恢复识别，已保留进度'
      : state === 'DEGRADED'
        ? wrist || '手腕跟踪调整中，肩角仍可用'
        : '';
    if (issue !== pending) {
      pending = issue;
      pendingSince = t;
    }
    if (t - pendingSince >= timeouts.prompt) warning = issue;
    if (held && warning === issue) holdAnnounced = true;
    // Debounce only the instruction, never the underlying evidence.
    if (guide !== nextGuide) {
      nextGuide = guide;
      guideSince = t;
    }
    if (!shownGuide || !guide || guide === 'trial' || guide === 'return' || t - guideSince >= timeouts.prompt)
      shownGuide = guide;
    if (!guide) {
      if (lost && !motion.outOfSync) hint = '动作证据不足，请让肩、肘、髋入画并回到起点';
      else if (warning && !lost) hint = warning;
      else if (t < recoveredUntil) hint = '识别已恢复，请继续';
      else if (t < readyUntil && motion.stage === 'ready' && !held) hint = readyHint;
    }
    if (held && angleQuality.reasons.includes('肩线与起点差异过大')) hint = '肩线变化较大，计数暂停，请检查正面机位。';
    const hidden = held || !validCore;
    return {
      reliability,
      angleQuality,
      armQuality,
      state,
      guide: shownGuide,
      trial,
      aspect: frame.imageWidth / frame.imageHeight,
      hint,
      cancelled,
      recovered,
      interrupted,
      motion: hidden ? { ...motion, valid: false, leftAngleDeg: null, rightAngleDeg: null } : motion,
      calibrated,
      readyMaxDeg,
      suppressWrist: wrists.map((w) => w.hide),
    };
  }
  return {
    update,
    skipTrial() {
      trial = false;
      trialStarted = trialRaised = false;
      stableSince = undefined;
      startAngles = [];
      shownGuide = undefined;
    },
  };
}
export type PracticeSample = ReturnType<ReturnType<typeof createPracticeTracker>['update']>;
