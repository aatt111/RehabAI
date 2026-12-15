import { angleShortfall, targetName } from './angleTarget';
import type { AngleTarget, Repetition, SessionAnalysis } from './types';

// Provisional engineering thresholds for report wording.
const feedbackThresholds = {
  degrees: 3, timeMs: 200, reliableShare: 0.8, minComparablePerHalf: 2,
  stableAmplitudeDeg: 4, stableDurationCv: 12,
};
const degrees = (value: number) => `${Number(Math.abs(value).toFixed(1))}°`;
const seconds = (value: number) => `${Number((Math.abs(value) / 1000).toFixed(2))} 秒`;
const armName = (side: 0 | 1) => side === 0 ? '左臂' : '右臂';
export const practiceSetupTip = '打开「取景设置」，勾选「先试抬一次，不计次数」。试抬时看看两只手从抬起到放下是否都在画面里。如果出了画，再往后站一点。';

function comparePeaks(repetitions: readonly Repetition[]) {
  const comparable = repetitions.flatMap(rep => {
    const [left, right] = rep.peaks;
    return rep.completed && rep.evaluable && !rep.hasUnavailableIntervals && left !== null && right !== null
      ? [{ number: rep.number, peak: Number(((left + right) / 2).toFixed(1)) }]
      : [];
  });
  if (comparable.length < 2) return;
  const highest = comparable.reduce((best, rep) => rep.peak > best.peak ? rep : best);
  const lowest = comparable.reduce((best, rep) => rep.peak < best.peak ? rep : best);
  if (highest.peak === lowest.peak)
    return { text: `看得清的这 ${comparable.length} 次，双臂抬到的高度差不多。` };
  function label(peak: number, kind: string) {
    const matches = comparable.filter(rep => rep.peak === peak);
    return matches.length === 1 ? `第 ${matches[0].number} 次抬得${kind}`
      : `第 ${matches.slice(0, 3).map(rep => rep.number).join('、')} 次${matches.length > 3 ? '等' : ''}并列${kind}`;
  }
  return {
    text: `把左右臂合在一起看，${label(highest.peak, '最高')}（约 ${degrees(highest.peak)}），${label(lowest.peak, '最低')}（约 ${degrees(lowest.peak)}）。`,
    lowerRep: highest.peak - lowest.peak >= feedbackThresholds.degrees ? lowest.number : undefined,
  };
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
  const countSummary = completedCount ? `你完成了 ${completedCount} 次。` : '这次没有计入完整动作。';
  const recap = [s.evaluable > 0 && s.evaluable < completedCount
    ? `${countSummary}其中 ${s.evaluable} 次拍得够完整，可以细看。`
    : countSummary];
  const largest = angleTarget && biggestShortfall(repetitions, angleTarget);
  const affected = repetitions.filter(rep => rep.completed && !rep.evaluable);
  const missing = affected.filter(rep => rep.hasUnavailableIntervals);
  const partial = affected.filter(rep => !rep.hasUnavailableIntervals);
  const frameCount = frames.reliable + frames.limited + frames.invalid;
  const completed = repetitions.filter(rep => rep.completed);
  const half = Math.floor(completed.length / 2);
  const enoughForTrend = half > 0 && [completed.slice(0, half), completed.slice(-half)]
    .every(group => group.filter(rep => rep.evaluable).length >= feedbackThresholds.minComparablePerHalf);
  const amplitudeChanged = enoughForTrend && s.amplitudeChange !== null &&
    Math.abs(s.amplitudeChange) >= feedbackThresholds.degrees;
  const paceChanged = enoughForTrend && s.durationChangeMs !== null &&
    Math.abs(s.durationChangeMs) >= feedbackThresholds.timeMs;
  const amplitudeSteady = enoughForTrend && !amplitudeChanged && s.amplitudeStdDev !== null &&
    s.amplitudeStdDev <= feedbackThresholds.stableAmplitudeDeg;
  const paceSteady = enoughForTrend && !paceChanged && s.durationCv !== null &&
    s.durationCv <= feedbackThresholds.stableDurationCv;
  const [left, right] = s.averageAmplitude;
  const sideDifference = left !== null && right !== null ? left - right : 0;
  let nextPractice = '';
  const comparison = comparePeaks(completed);
  if (comparison && (!amplitudeSteady || !paceSteady || largest)) recap.push(comparison.text);

  if (largest && angleTarget) {
    const { rep, side, peak, difference } = largest;
    const arm = armName(side);
    const other = armName(side === 0 ? 1 : 0);
    const guided = angleTarget.source === 'guidance';
    const label = rep.completed ? `第 ${rep.number} 次，` : `第 ${rep.id} 轮没计上，画面里`;
    const gap = difference < 1 ? '不到 1°' : degrees(difference);
    const missed = `${arm}抬到 ${degrees(peak)}，离${targetName(angleTarget)}还差 ${gap}`;
    const otherPeak = rep.peaks[1 - side];
    recap.push(otherPeak !== null && otherPeak >= angleTarget.degrees
      ? `${label}${other}${guided ? '到目标了' : '进了计次区'}，${missed}。`
      : `${label}${missed}。`);
    nextPractice = guided
      ? `下次先留意${arm}。双臂一起抬起时，看看屏幕上${arm}还差几度。按你的练习计划向 ${degrees(angleTarget.degrees)} 靠近，再平稳放回。`
      : `下次先留意${arm}。让两臂一起离开身体两侧，抬起时对照屏幕上的左右角度，再一起放回起点。`;
  } else if (amplitudeChanged && s.amplitudeChange !== null) {
    recap.push(`做到后半段，平均每次比前半段${s.amplitudeChange < 0 ? '少抬了' : '多抬了'} ${degrees(s.amplitudeChange)}。`);
    nextPractice = '下次用前几次在练习计划内抬到的高度作参照。练到后半段时，看一眼左右肩角，尽量抬到和前面相近的位置。';
  } else if (paceChanged && s.durationChangeMs !== null) {
    recap.push(`做到后半段，平均每次比前半段${s.durationChangeMs < 0 ? '快了' : '慢了'} ${seconds(s.durationChangeMs)}。`);
    nextPractice = '下次记住前几次抬起、放下各用了多长时间。做到后半段时，也照这个节奏，双臂放回身体两侧再开始下一次。';
  } else if (s.meanAmplitudeDifference !== null && s.meanAmplitudeDifference >= feedbackThresholds.degrees) {
    const lower = Math.abs(sideDifference) >= feedbackThresholds.degrees ? armName(sideDifference > 0 ? 1 : 0) : null;
    recap.push(lower
      ? `看得清的动作里，${lower}比另一侧${s.evaluable > 1 ? '平均' : ''}少抬了 ${degrees(sideDifference)}。`
      : `看得清的动作里，两臂抬起的幅度平均差了 ${degrees(s.meanAmplitudeDifference)}。`);
    nextPractice = lower
      ? `如果练习计划要求两侧抬得差不多，下次先看${lower}的实时角度，再对照另一侧。以你的练习计划允许的幅度为准。`
      : '如果练习计划要求两侧抬得差不多，下次抬起来时对照一下屏幕上的左右角度，看看两边是否接近。';
  } else if (amplitudeSteady && paceSteady) {
    recap.push('看得清的动作里，每次抬到的高度和快慢都挺接近。');
    nextPractice = '下次用这次的抬手高度和放下节奏作参照。开头先找回这个节奏，后面的动作也照这样做。';
  } else if (!s.evaluable && !affected.length) {
    recap.push('这次没有拍到足够完整的动作，暂时看不出抬手高度和快慢。');
  } else if (comparison?.lowerRep !== undefined) {
    nextPractice = `可以先回看第 ${comparison.lowerRep} 次的肩角曲线。下次从同一个起点抬起，用前几次在练习计划内抬到的高度作参照。`;
  }

  if (missing.length) {
    const attempts = missing.slice(0, 3).map(rep => rep.number).join('、');
    recap.push(`第 ${attempts} 次${missing.length > 3 ? `等 ${missing.length} 次` : ''}有一段没拍清，最高抬到哪儿还没法确认。`);
    nextPractice = practiceSetupTip;
  }
  if (partial.length) {
    recap.push(`还有 ${partial.length} 次只记录了部分过程，回看不了完整的一轮。`);
    nextPractice ||= '下一次抬手前，先让双臂自然垂在身体两侧。每次放回起点以后，再接着做下一次。';
  }
  if (!s.evaluable || (frameCount && frames.reliable / frameCount < feedbackThresholds.reliableShare)) {
    nextPractice ||= practiceSetupTip;
  }
  nextPractice ||= '下次从双臂自然垂下开始，按你的练习计划抬起，再平稳放回。同一组里可以用前几次的高度和节奏作参照。';
  return { recap, nextPractice };
}
