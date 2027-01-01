import type { PullMetrics } from '../motion/pulldown';
import type { AngleMetric, MotionResult } from '../types';
import { mean, summarize } from './statistics';
import type { AnglePair, AngleSample, Quality, QualitySpan, Repetition, SessionAnalysis } from './types';

// Engineering defaults pending validation against real camera sessions.
const recording = {
  maxGapMs: 500, restWindowMs: 250, minRestMs: 60, maxRestAngle: 32, maxRestDrift: 5,
  minimumCoverage: 0.8, plotBudget: 1600,
};
const phases = ['raising', 'holding', 'returning'] as const;
type Phase = typeof phases[number];
type Observation = MotionResult & { pull?: PullMetrics; leftAngleDeg: number | null; rightAngleDeg: number | null };
type Values = [number, number];
type PhaseData = { total: number; observed: number; travel: Values };
const phaseData = (): PhaseData => ({ total: 0, observed: 0, travel: [0, 0] });
const isPhase = (stage: AngleSample['stage']): stage is Phase => stage === 'raising' || stage === 'holding' || stage === 'returning';
const sides = [0, 1] as const;
const validPair = (angles: AnglePair): angles is Values => angles.every(value => value !== null && Number.isFinite(value));

function newRepetition(id: number, number: number, startMs: number, startAngles: AnglePair) {
  return {
    id, number, startMs, startAngles, peaks: [null, null] as AnglePair,
    phases: { raising: phaseData(), holding: phaseData(), returning: phaseData() },
    observed: 0, reliable: 0, difference: 0,
    wristDrop: [null, null] as AnglePair, targetLagMs: null as number | null,
  };
}

function compact(samples: AngleSample[], width: number) {
  const retained: AngleSample[] = [];
  let group: AngleSample[] = [];
  const key = (s: AngleSample) => [Math.floor(s.timeMs / width), s.run, s.stage, s.repetition, s.quality].join('/');
  function flush() {
    if (!group.length) return;
    const keep = new Set([group[0], group[group.length - 1]]);
    for (const side of sides) {
      let low: AngleSample | undefined;
      let high: AngleSample | undefined;
      for (const sample of group) {
        const angle = sample.angles[side];
        if (angle === null) continue;
        if (!low || angle < low.angles[side]!) low = sample;
        if (!high || angle > high.angles[side]!) high = sample;
      }
      if (low) keep.add(low);
      if (high) keep.add(high);
    }
    retained.push(...group.filter(sample => keep.has(sample)));
    group = [];
  }
  for (const sample of samples) {
    if (group.length && key(sample) !== key(group[0])) flush();
    group.push(sample);
  }
  flush();
  return retained;
}

export function createSessionRecorder(metric: AngleMetric = 'shoulder-abduction', maxRestAngle = recording.maxRestAngle) {
  const pulling = metric === 'elbow-flexion';
  let samples: AngleSample[] = [];
  const spans: QualitySpan[] = [];
  const repetitions: Repetition[] = [];
  const frames = { reliable: 0, limited: 0, invalid: 0 };
  const issues = new Map<string, number>();
  let angleFrames = 0, interruptions = 0, recoveries = 0;
  let interrupted = false;
  let run = 0;
  let timeOrigin: number | undefined;
  let offset = 0;
  let previous: AngleSample | undefined;
  let latestPlotAt = 0;
  let rest: { timeMs: number; angles: Values }[] = [];
  let restAnchor: Values | undefined;
  let active: ReturnType<typeof newRepetition> | undefined;
  let lastCount = 0;
  let plotWidth = 80;
  let nextCompact = recording.plotBudget * 2;

  function span(startMs: number, endMs: number, quality: QualitySpan['quality']) {
    if (endMs <= startMs) return;
    const last = spans.at(-1);
    if (last && last.quality === quality && last.endMs === startMs) last.endMs = endMs;
    else spans.push({ startMs, endMs, quality });
  }

  function close(endMs: number, completed: boolean, reason?: string) {
    if (!active) return;
    const { phases: timing, startAngles, peaks, startMs, number, id } = active;
    const total = endMs - startMs;
    const angleCoverage = total > 0 ? active.observed / total : 0;
    const completePhases = phases.every(phase => timing[phase].total > 0);
    const reasons = new Set<string>();
    if (!completed) reasons.add(reason || '动作未完成');
    if (!validPair(startAngles)) reasons.add('缺少可靠的起始角度');
    if (!completePhases) reasons.add('动作阶段不完整');
    if (angleCoverage < recording.minimumCoverage) reasons.add('可用角度覆盖不足');
    const durations = phases.map(phase => {
      const data = timing[phase];
      return data.total > 0 && data.observed / data.total >= recording.minimumCoverage ? data.total : null;
    });
    if (completePhases && durations.some(value => value === null)) reasons.add('部分阶段角度覆盖不足');
    const labels = pulling ? ['下拉', '下拉区', '还原'] : ['抬起', '到顶', '放下'];
    durations.forEach((duration, i) => {
      if (duration === null) reasons.add(labels[i] + (timing[phases[i]].total ? '阶段覆盖不足' : '阶段缺失'));
    });
    function velocity(phase: Phase): AnglePair {
      const data = timing[phase];
      return data.observed && data.observed / data.total >= recording.minimumCoverage
        ? [data.travel[0] * 1000 / data.observed, data.travel[1] * 1000 / data.observed]
        : [null, null];
    }
    repetitions.push({
      id, number, startMs, endMs, completed, evaluable: completed && reasons.size === 0,
      reasons: [...reasons], startAngles, peaks,
      ...(pulling ? { wristDrop: active.wristDrop, targetLagMs: active.targetLagMs } : {}),
      amplitudes: sides.map(side => peaks[side] === null || startAngles[side] === null
        ? null : Math.max(0, peaks[side]! - startAngles[side]!)) as AnglePair,
      peakDifference: validPair(peaks) ? Math.abs(peaks[0] - peaks[1]) : null,
      meanAngleDifference: active.observed > 0 ? active.difference / active.observed : null,
      raisingMs: durations[0], topMs: durations[1], holdingMs: null, returningMs: durations[2],
      raisingSpeed: velocity('raising'), returningSpeed: velocity('returning'),
      reliableRatio: total > 0 ? active.reliable / total : null, angleCoverage, completePhases,
      hasUnavailableIntervals: active.observed < total,
    });
    interrupted = false;
    active = undefined;
  }

  function measure(phase: Phase, before: AngleSample, sample: AngleSample) {
    if (!active) return;
    const dt = sample.timeMs - before.timeMs;
    const data = active.phases[phase];
    data.total += dt;
    if (dt > recording.maxGapMs) return;
    if (before.quality === 'reliable') active.reliable += dt;
    if (!validPair(before.angles) || !validPair(sample.angles)) return;
    data.observed += dt;
    active.observed += dt;
    active.difference += (Math.abs(before.angles[0] - before.angles[1]) + Math.abs(sample.angles[0] - sample.angles[1])) * dt / 2;
    for (const side of sides) data.travel[side] += Math.abs(sample.angles[side] - before.angles[side]);
  }

  function clearRest() {
    rest = [];
    restAnchor = undefined;
  }

  function prime(timestampMs: number, motion: Observation, quality: Quality) {
    const angles: AnglePair = [motion.leftAngleDeg, motion.rightAngleDeg];
    if (!Number.isFinite(timestampMs) || !motion.valid || motion.stage !== 'ready' || quality !== 'reliable' ||
      !validPair(angles) || Math.max(...angles) > maxRestAngle) return;
    const last = rest.at(-1);
    if (last && timestampMs <= last.timeMs) return;
    const anchor = restAnchor;
    if (anchor && sides.some(side => angles[side] > anchor[side] + recording.maxRestDrift)) return;
    if (!anchor || sides.some(side => angles[side] < anchor[side] - recording.maxRestDrift)) {
      clearRest();
      restAnchor = angles;
    }
    rest = rest.filter(point => timestampMs - point.timeMs <= recording.restWindowMs);
    rest.push({ timeMs: timestampMs, angles });
  }

  function push(timestampMs: number, motion: Observation, quality: Quality, count: number, cancelled = '', issue = '') {
    if (!Number.isFinite(timestampMs) || timestampMs < 0) return;
    timeOrigin ??= timestampMs;
    const timeMs = offset + timestampMs - timeOrigin;
    const before = previous;
    if (before && timeMs <= before.timeMs) return;
    const dt = before ? timeMs - before.timeMs : 0;
    const gap = dt > recording.maxGapMs;
    const angles: AnglePair = motion.valid && validPair([motion.leftAngleDeg, motion.rightAngleDeg])
      ? [motion.leftAngleDeg, motion.rightAngleDeg] : [null, null];
    frames[quality]++;
    if (validPair(angles)) angleFrames++;
    if (issue) issues.set(issue, (issues.get(issue) ?? 0) + 1);
    if (active && (gap || !validPair(angles)) && !interrupted) {
      interruptions++;
      interrupted = true;
    }
    if (interrupted && (cancelled || gap || !isPhase(motion.stage))) interrupted = false;
    if (interrupted && validPair(angles)) {
      recoveries++;
      interrupted = false;
    }
    if (gap || (before && validPair(before.angles) !== validPair(angles))) run++;
    if (gap || cancelled || (motion.stage === 'ready' && !validPair(angles))) clearRest();
    const sample: AngleSample = {
      timeMs, angles, stage: motion.stage, quality, run, repetition: null,
      angleDifference: validPair(angles) ? Math.abs(angles[0] - angles[1]) : null,
    };
    if (before) span(before.timeMs, timeMs, gap ? 'gap' : before.quality);
    if (before && isPhase(before.stage)) measure(before.stage, before, sample);
    if (!active && isPhase(motion.stage) && !cancelled) {
      const lastRest = rest.at(-1);
      // Continuous slow departures can leave the rest zone long before the stage is confirmed.
      const hasBaseline = lastRest && lastRest.timeMs - rest[0].timeMs >= recording.minRestMs;
      const startAngles: AnglePair = hasBaseline
        ? [mean(rest.map(s => s.angles[0])), mean(rest.map(s => s.angles[1]))] : [null, null];
      active = newRepetition(repetitions.length + 1, lastCount + 1, before?.stage === 'ready' && !gap ? before.timeMs : timeMs, startAngles);
      // Include the measured departure interval in the raising phase.
      if (before?.stage === 'ready' && !gap) measure('raising', before, sample);
      clearRest();
    }
    if (active) {
      sample.repetition = active.id;
      if (isPhase(motion.stage) && validPair(angles)) {
        if (pulling && motion.pull) {
          for (const side of sides) active.wristDrop[side] = Math.max(active.wristDrop[side] ?? 0, motion.pull.wristDrop[side]);
          active.targetLagMs ??= motion.pull.targetLagMs;
        }
        for (const side of sides) active.peaks[side] = Math.max(active.peaks[side] ?? -Infinity, angles[side]);
      }
    }
    if (count > lastCount) {
      if (!active) active = newRepetition(repetitions.length + 1, count, timeMs, [null, null]);
      close(timeMs, true);
    } else if (active && (cancelled || !isPhase(motion.stage))) close(timeMs, false, cancelled);
    lastCount = count;
    if (motion.stage === 'ready') prime(timestampMs, motion, quality);
    else if (!active) clearRest();
    samples.push(sample);
    if (samples.length >= nextCompact) {
      plotWidth *= 2;
      samples = compact(samples, plotWidth);
      nextCompact = Math.max(recording.plotBudget * 2, samples.length + recording.plotBudget);
    }
    latestPlotAt = timeMs;
    previous = sample;
  }

  function endSegment(durationMs: number) {
    const end = Math.max(latestPlotAt, durationMs);
    if (previous) {
      span(previous.timeMs, end, end - previous.timeMs > recording.maxGapMs ? 'gap' : previous.quality);
      close(previous.timeMs, false);
    }
    offset = end;
    previous = undefined;
    timeOrigin = undefined;
    clearRest();
    run++;
  }

  function report(): SessionAnalysis {
    return {
      version: 1, ...(pulling ? { metric } : {}), samples: samples.length > recording.plotBudget ? compact(samples, plotWidth) : samples.slice(),
      spans: spans.map(item => ({ ...item })), repetitions: repetitions.slice(), frames: { ...frames },
      evidence: { angleFrames, interruptions, recoveries, issues: [...issues].sort((a,b) => b[1]-a[1]) },
      statistics: summarize(repetitions),
    };
  }
  return { prime, push, endSegment, report };
}
