import { summarize } from './statistics';
import { isAngleTarget } from './angleTarget';
import type { AngleSample, QualitySpan, Repetition, SessionAnalysis } from './types';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nullable = (value: unknown) => value === null || finite(value);
const pair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(nullable);
const qualities = ['reliable', 'limited', 'invalid'];
const stages = ['ready', 'raising', 'holding', 'returning', 'unknown'];

function sample(value: unknown): value is AngleSample {
  return record(value) && finite(value.timeMs) && value.timeMs >= 0 && pair(value.angles) && nullable(value.angleDifference) &&
    stages.includes(String(value.stage)) && nullable(value.repetition) &&
    qualities.includes(String(value.quality)) && finite(value.run);
}

function span(value: unknown): value is QualitySpan {
  return record(value) && finite(value.startMs) && finite(value.endMs) &&
    value.startMs >= 0 && value.endMs > value.startMs && [...qualities, 'gap'].includes(String(value.quality));
}

const nonNegativeOrNull = (value: unknown) => value === null || (finite(value) && value >= 0);
function repetition(value: unknown): value is Repetition {
  return record(value) &&
    (value.wristDrop === undefined || (Array.isArray(value.wristDrop) &&
      value.wristDrop.length === 2 && value.wristDrop.every(nonNegativeOrNull))) &&
    (value.targetLagMs === undefined || nonNegativeOrNull(value.targetLagMs)) &&
    finite(value.id) && finite(value.number) && finite(value.startMs) && finite(value.endMs) &&
    value.startMs >= 0 && value.endMs >= value.startMs && typeof value.completed === 'boolean' &&
    typeof value.evaluable === 'boolean' && typeof value.completePhases === 'boolean' &&
    typeof value.hasUnavailableIntervals === 'boolean' &&
    Array.isArray(value.reasons) && value.reasons.every(reason => typeof reason === 'string') &&
    ['startAngles', 'peaks', 'amplitudes', 'raisingSpeed', 'returningSpeed'].every(key => pair(value[key])) &&
    ['peakDifference', 'meanAngleDifference', 'raisingMs', 'topMs', 'returningMs', 'reliableRatio']
      .every(key => nullable(value[key])) && value.holdingMs === null && finite(value.angleCoverage);
}

export function restoreAnalysis(value: unknown): SessionAnalysis | undefined {
  if (!record(value) || value.version !== 1 || !record(value.frames) ||
    (value.metric !== undefined && value.metric !== 'shoulder-abduction' && value.metric !== 'elbow-flexion') ||
    !Array.isArray(value.samples) || !value.samples.every(sample) ||
    !Array.isArray(value.spans) || !value.spans.every(span) ||
    !Array.isArray(value.repetitions) || !value.repetitions.every(repetition)) return undefined;
  const { samples, spans, repetitions } = value;
  if (samples.some((item, i) => i > 0 && item.timeMs < samples[i - 1].timeMs)) return undefined;
  const { reliable, limited, invalid } = value.frames;
  if (!finite(reliable) || !finite(limited) || !finite(invalid) ||
    ![reliable, limited, invalid].every(count => Number.isSafeInteger(count) && count >= 0)) return undefined;
  const e = value.evidence;
  const total = reliable + limited + invalid;
  const count = (n: unknown) => finite(n) && Number.isSafeInteger(n) && n >= 0 && n <= total;
  const valid = record(e) && count(e.angleFrames) && count(e.interruptions) && count(e.recoveries) &&
    Number(e.recoveries) <= Number(e.interruptions) &&
    Array.isArray(e.issues) && e.issues.every(row => Array.isArray(row) && typeof row[0] === 'string' && row[0].length <= 128 && count(row[1]));
  return {
    ...(valid ? { evidence: e as SessionAnalysis['evidence'] } : {}),
    version: 1, samples, spans, repetitions,
    ...(value.metric === 'elbow-flexion' ? { metric: value.metric } : {}),
    frames: { reliable, limited, invalid }, statistics: summarize(repetitions),
    ...(isAngleTarget(value.angleTarget) ? { angleTarget: value.angleTarget } : {}),
  };
}
