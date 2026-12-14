import { angleShortfall, targetName } from './angleTarget';
import type { AngleTarget, Repetition, SessionAnalysis } from './types';

// Provisional engineering thresholds for report wording.
const feedbackThresholds = { degrees: 3, timeMs: 200, reliableShare: 0.8, minComparablePerHalf: 2 };
const degrees = (value: number) => `${Math.abs(value).toFixed(1)}°`;
const seconds = (value: number) => `${(Math.abs(value) / 1000).toFixed(2)} 秒`;

function comparePeaks(repetitions: readonly Repetition[]) {
  const comparable = repetitions.flatMap(rep => {
    const [left, right] = rep.peaks;
    return rep.completed && rep.evaluable && !rep.hasUnavailableIntervals && left !== null && right !== null
      ? [{ number: rep.number, peak: Number(((left + right) / 2).toFixed(1)) }]
      : [];
  });
  if (comparable.length < 2) return '';
  const highest = comparable.reduce((best, rep) => rep.peak > best.peak ? rep : best);
  const lowest = comparable.reduce((best, rep) => rep.peak < best.peak ? rep : best);
  if (highest.peak === lowest.peak)
    return `看得清的这 ${comparable.length} 次抬得差不多，双臂最高点平均约为 ${degrees(highest.peak)}。`;
  function label(peak: number, kind: string) {
    const matches = comparable.filter(rep => rep.peak === peak);
    return matches.length === 1 ? `第 ${matches[0].number} 次抬得${kind}`
      : `第 ${matches.map(rep => rep.number).join('、')} 次并列${kind}`;
  }
  return `${label(highest.peak, '最高')}（${degrees(highest.peak)}），${label(lowest.peak, '最低')}（${degrees(lowest.peak)}）。这里比较的是左右臂最高点的平均角度。`;
}

function biggestShortfall(repetitions: readonly Repetition[], target: AngleTarget) {
  let result: { rep: Repetition; peak: number; side: 0 | 1; difference: number } | undefined;
  for (const rep of repetitions) {
    // A hidden peak could have met the target. Do not draw a missed-target conclusion in that case.
    if (rep.hasUnavailableIntervals || (!rep.evaluable && (rep.completed || rep.reasons[0] !== '动作未完成'))) continue;
    if (rep.peaks[0] === null || rep.peaks[1] === null) continue;
    for (const side of [0, 1] as const) {
      const peak = rep.peaks[side];
      if (peak === null) continue;
      const difference = angleShortfall(peak, target);
      if (difference > (result?.difference ?? 0)) result = { rep, peak, side, difference };
    }
  }
  return result;
}

export function sessionFeedback(analysis: SessionAnalysis, completedCount = analysis.repetitions.filter(rep => rep.completed).length) {
  const { statistics: s, frames, repetitions, angleTarget } = analysis;
  const sentences = [`你完成了 ${completedCount} 次，其中 ${s.evaluable} 次的数据足够做详细分析。`];
  const largest = angleTarget && biggestShortfall(repetitions, angleTarget);
  const affected = repetitions.filter(rep => rep.completed && !rep.evaluable);
  const hasMissingAngles = affected.some(rep => rep.hasUnavailableIntervals);
  const frameCount = frames.reliable + frames.limited + frames.invalid;
  const completed = repetitions.filter(rep => rep.completed);
  const half = Math.floor(completed.length / 2);
  const enoughForTrend = half > 0 && [completed.slice(0, half), completed.slice(-half)]
    .every(group => group.filter(rep => rep.evaluable).length >= feedbackThresholds.minComparablePerHalf);
  let advice = '';

  if (largest && angleTarget) {
    const { rep, side, peak, difference } = largest;
    const arm = side === 0 ? '左臂' : '右臂';
    const other = side === 0 ? '右臂' : '左臂';
    const name = targetName(angleTarget);
    const label = rep.completed ? `第 ${rep.number} 次` : `第 ${rep.id} 轮尝试没有计次，这一轮`;
    const missed = `${arm}最高到 ${degrees(peak)}，距${name}还差 ${degrees(Math.max(0.1, difference))}`;
    const otherPeak = rep.peaks[1 - side];
    sentences.push(otherPeak !== null && otherPeak >= angleTarget.degrees
      ? `${label}${other}${angleTarget.source === 'guidance' ? '达到了指导目标' : '进入了计次区'}，${missed}。`
      : `${label}${missed}。`);
    advice = `回看这一轮的双臂角度曲线，看看${arm}抬到最高点时另一侧的位置。`;
  } else if (enoughForTrend && s.amplitudeChange !== null && Math.abs(s.amplitudeChange) >= feedbackThresholds.degrees) {
    sentences.push(`后半段的平均抬起幅度比前半段${s.amplitudeChange < 0 ? '小' : '大'}了 ${degrees(s.amplitudeChange)}。`);
    advice = '可以在幅度图中对比前后两段动作。';
  } else if (enoughForTrend && s.durationChangeMs !== null && Math.abs(s.durationChangeMs) >= feedbackThresholds.timeMs) {
    sentences.push(`后半段平均每次比前半段${s.durationChangeMs < 0 ? '快' : '慢'}了 ${seconds(s.durationChangeMs)}。`);
    advice = '可以在节奏图中看看差异主要出现在抬起还是放下阶段。';
  } else if (s.meanAmplitudeDifference !== null && s.meanAmplitudeDifference >= feedbackThresholds.degrees) {
    sentences.push(`可评价的动作中，左右臂每次抬起的幅度平均相差 ${degrees(s.meanAmplitudeDifference)}。`);
    advice = '可以在逐次幅度图里回看差异最大的动作。';
  } else if (s.averageDurationMs !== null) {
    sentences.push(`数据完整的动作，平均每次耗时 ${seconds(s.averageDurationMs)}。`);
  } else if (!affected.length) {
    sentences.push('目前没有足够的动作数据来总结幅度或节奏。');
  }

  if (affected.length) {
    sentences.push(hasMissingAngles
      ? `有 ${affected.length} 次虽然计了数，但有些关键时段没看清实际抬到了多高，暂时无法完整复盘。`
      : `有 ${affected.length} 次虽然计了数，但缺少足够的起始角度或阶段数据，暂时无法完整复盘。`);
    if (hasMissingAngles) advice = '下次可先检查取景，让双肩、手肘和髋部都留在画面内。';
  } else if (frameCount && frames.reliable / frameCount < feedbackThresholds.reliableShare) {
    advice ||= '下次可先检查光线和取景，让上半身尽量留在画面内。';
  }
  const comparison = comparePeaks(completed);
  if (comparison) sentences.splice(1, 0, comparison);
  if (advice) sentences.push(advice);
  return sentences;
}
