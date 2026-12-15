import type { AnglePair, GroupStatistics, Repetition } from './types';

export function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function standardDeviation(values: readonly number[]) {
  const average = mean(values);
  return average === null || values.length < 2
    ? null
    : Math.sqrt(mean(values.map(value => (value - average) ** 2))!);
}

const numbers = (values: (number | null)[]) => values.filter((value): value is number => value !== null);
const pairMean = (pairs: AnglePair[]): AnglePair => [mean(numbers(pairs.map(pair => pair[0]))), mean(numbers(pairs.map(pair => pair[1])))];
const pairDifference = ([left, right]: AnglePair) => left === null || right === null ? null : Math.abs(left - right);
const bilateralMean = (pair: AnglePair) => pair[0] === null || pair[1] === null ? null : (pair[0] + pair[1]) / 2;

function change(values: (number | null)[]) {
  const half = Math.floor(values.length / 2);
  if (!half) return null;
  const early = mean(numbers(values.slice(0, half)));
  const late = mean(numbers(values.slice(-half)));
  return early === null || late === null ? null : late - early;
}

export function summarize(repetitions: readonly Repetition[]): GroupStatistics {
  const completed = repetitions.filter(rep => rep.completed);
  const usable = completed.filter(rep => rep.evaluable);
  const amplitudes = usable.map(rep => bilateralMean(rep.amplitudes));
  const differences = usable.map(rep => pairDifference(rep.amplitudes));
  const values = numbers(amplitudes);
  const durations = usable.map(rep => rep.endMs - rep.startMs);
  const averageDurationMs = mean(durations);
  const durationStdDev = standardDeviation(durations);
  return {
    evaluable: usable.length,
    unevaluable: completed.length - usable.length,
    incomplete: repetitions.length - completed.length,
    averagePeak: pairMean(usable.map(rep => rep.peaks)),
    averageAmplitude: pairMean(usable.map(rep => rep.amplitudes)),
    minAmplitude: values.length ? Math.min(...values) : null,
    maxAmplitude: values.length ? Math.max(...values) : null,
    amplitudeStdDev: standardDeviation(values),
    amplitudeChange: change(completed.map(rep => rep.evaluable ? bilateralMean(rep.amplitudes) : null)),
    averageDurationMs,
    averageRaisingMs: mean(numbers(usable.map(rep => rep.raisingMs))),
    averageTopMs: mean(numbers(usable.map(rep => rep.topMs))),
    averageReturningMs: mean(numbers(usable.map(rep => rep.returningMs))),
    durationCv: averageDurationMs && durationStdDev !== null ? (durationStdDev / averageDurationMs) * 100 : null,
    durationChangeMs: change(completed.map(rep => rep.evaluable ? rep.endMs - rep.startMs : null)),
    meanPeakDifference: mean(numbers(usable.map(rep => rep.peakDifference))),
    meanAmplitudeDifference: mean(numbers(differences)),
    meanAngleDifference: mean(numbers(usable.map(rep => rep.meanAngleDifference))),
    asymmetryChange: change(completed.map(rep => rep.evaluable ? pairDifference(rep.amplitudes) : null)),
  };
}
