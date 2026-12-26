import type { SessionAnalysis } from './types';
import { mean } from './statistics';

export const pullSetupTip = '在取景设置中先试拉一次。确认从头顶到胸前，两只手腕和双肘都在画面内。';

export function pullSummary(data: SessionAnalysis) {
  const complete = data.repetitions.filter(r => r.evaluable && r.completed);
  const lags = complete.flatMap(r => r.targetLagMs == null ? [] : [r.targetLagMs]);
  const travel = [0, 1].map(i => mean(complete.flatMap(r => {
    const drop = r.wristDrop?.[i];
    return drop == null ? [] : [drop];
  })));
  return { travel, lag: mean(lags) };
}

export function pullFeedback(data: SessionAnalysis, count: number) {
  const s = data.statistics;
  const recap = [`已完成 ${count} 次高位下拉，其中 ${s.evaluable} 次有足够的角度和阶段数据用于复盘。`];
  const incomplete = data.repetitions.filter(r => !r.completed);
  if (incomplete.length) {
    const reasons = [...new Set(incomplete.map(r => r.reasons[0] || '动作未完成'))];
    recap.push(`另有 ${incomplete.length} 轮未计数，记录到${reasons.join('、')}。`);
  }
  let nextPractice = pullSetupTip;
  if (s.evaluable) {
    const { lag } = pullSummary(data);
    if (lag !== null) recap.push(`两侧进入下拉区的平均时间差为 ${Math.round(lag)} 毫秒，受摄像头帧率影响。`);
    if (s.meanAngleDifference !== null) recap.push(`同一时刻的左右肘屈角平均相差 ${s.meanAngleDifference.toFixed(1)}°。`);
    if (s.evaluable >= 2 && s.durationCv !== null)
      recap.push(`每次动作时长的变异系数为 ${s.durationCv.toFixed(1)}%，数值越小，节奏越接近。`);
    if (data.frames.reliable >= 4 * (data.frames.invalid + data.frames.limited))
      nextPractice = incomplete.length ? '可以在曲线中选择未完成的一轮，核对双手是否回到上方起点。'
        : '在角度时序中选择单次下拉，对照两条曲线的变化，观察左右节奏。';
  } else recap.push('本次没有足够的完整片段，暂不比较动作幅度或节奏。');
  return { recap, nextPractice };
}
