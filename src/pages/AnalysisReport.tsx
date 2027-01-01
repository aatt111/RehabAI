import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { AngleSample, QualitySpan, SessionAnalysis } from '../analysis/types';
import { sessionFeedback } from '../analysis/feedback';
import { pullFeedback, pullSummary } from '../analysis/pullFeedback';
import './analysis-report.css';

const labels = { reliable: '可靠', limited: '有限可信', invalid: '无效', gap: '无采样' };
const number = (value: number | null, unit = '') => value === null ? '—' : value.toFixed(1) + unit;
const sec = (value: number | null) => value === null ? '—' : (value / 1000).toFixed(2) + ' 秒';

function valueAt(samples: AngleSample[], time: number) {
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (samples[mid].timeMs < time) low = mid + 1;
    else high = mid;
  }
  const before = samples[low - 1];
  const after = samples[low];
  return !before ? after : !after || time - before.timeMs < after.timeMs - time ? before : after;
}

function Timeline({ data, duration }: { data: SessionAnalysis; duration: number }) {
  const pulling = data.metric === 'elbow-flexion';
  const [selection, setSelection] = useState('all');
  const [cursor, setCursor] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const chart = useRef<SVGSVGElement>(null);
  const area = { x: 43, y: 12, w: width - 68, h: 216 };
  const selected = data.repetitions[Number(selection)];
  const start = selected ? selected.startMs : 0;
  const end = Math.max(start + 1, selected ? selected.endMs : duration, selected ? 0 : data.samples.at(-1)?.timeMs ?? 0);
  const range = end - start;
  const x = (ms: number) => area.x + (ms - start) / range * area.w;
  const y = (angle: number) => area.y + area.h * (1 - angle / 180);
  const visible = data.samples.filter(sample => sample.timeMs >= start && sample.timeMs <= end);
  const bounds = visible.reduce<{ min: number; max: number } | undefined>((limits, sample) => {
    for (const angle of sample.angles) {
      if (angle === null) continue;
      limits = limits ? { min: Math.min(limits.min, angle), max: Math.max(limits.max, angle) } : { min: angle, max: angle };
    }
    return limits;
  }, undefined);
  const hasChart = Boolean(bounds);
  useEffect(() => {
    const element = chart.current;
    if (!element || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 68) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasChart]);
  const spans = data.spans.filter(span => span.endMs > start && span.startMs < end);
  const time = cursor ?? visible.at(-1)?.timeMs ?? start;
  const quality = spans.find(span => span.startMs <= time && time < span.endMs);
  const sample = valueAt(visible, time);
  const selectedSample = sample && Math.abs(sample.timeMs - time) <= 500 && quality?.quality !== 'gap' ? sample : undefined;
  const ticks = [0, 45, 90, 135, 180];
  const timeTicks = Array.from({ length: 5 }, (_, i) => start + range * i / 4);
  const referenceLines = bounds ? (
    bounds.min === bounds.max
      ? [{ kind: 'upper', angle: bounds.max, label: '实测最高、最低' }]
      : [{ kind: 'upper', angle: bounds.max, label: '实测上限' }, { kind: 'lower', angle: bounds.min, label: '实测下限' }]
  ) : [];
  if (data.angleTarget) referenceLines.push({
    kind: 'target', angle: data.angleTarget.degrees,
    label: data.angleTarget.source === 'guidance' ? '指导目标' : '计次下限',
  });
  function paths(side: 0 | 1) {
    let previous: AngleSample | undefined;
    return visible.flatMap(sample => {
      const angle = sample.angles[side];
      const connect = previous?.run === sample.run;
      previous = angle === null ? undefined : sample;
      return angle === null ? [] : [`${connect ? 'L' : 'M'}${x(sample.timeMs).toFixed(2)},${y(angle).toFixed(2)}`];
    }).join(' ');
  }
  function pointer(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const pos = (event.clientX - box.left) / box.width * width;
    setCursor(start + range * Math.max(0, Math.min(1, (pos - area.x) / area.w)));
  }
  function band(span: QualitySpan, index: number) {
    return <rect key={index} className={`quality-${span.quality}`} x={x(Math.max(start, span.startMs))} y={area.y}
      width={x(Math.min(end, span.endMs)) - x(Math.max(start, span.startMs))} height={area.h} />;
  }
  return <section className="report-section analytics-section">
    <div className="analytics-heading"><div><h2>{pulling ? '双侧肘屈角时序' : '双臂角度时序'}</h2><p className="muted">按实际会话时间绘制。断线表示该处没有可用角度。</p></div>
      <label>时间范围 <select value={selection} onChange={event => { setSelection(event.target.value); setCursor(null); }}>
        <option value="all">整段练习</option>
        {data.repetitions.map((rep, index) => <option key={index} value={index}>{rep.completed ? `第 ${rep.number} 次` : `未完成 · ${sec(rep.startMs)}`}</option>)}
      </select></label>
    </div>
    {hasChart ? <>
      <div className="analytics-legend"><span className="left">左臂</span><span className="right">右臂</span><span className="limited">有限可信</span><span className="invalid">无效</span><span className="gap">无采样</span></div>
      <div className="analytics-reference-key" aria-label="角度参考线">
        {referenceLines.map(({ kind, angle, label }) => <span className={`reference-${kind}`} key={kind}>
          {label} <strong>{number(angle, '°')}</strong>
        </span>)}
      </div>
      <svg ref={chart} viewBox={`0 0 ${width} 265`} preserveAspectRatio="none" className="analytics-timeline" role="img" aria-label={pulling ? '左右肘屈角随时间变化' : '左右臂抬升角度随时间变化'}
        onPointerMove={pointer} onPointerDown={pointer}>
        {ticks.map(angle => <g key={angle}><line className="grid-line" x1={area.x} x2={area.x + area.w} y1={y(angle)} y2={y(angle)} />
          <text x={area.x - 8} y={y(angle) + 5} textAnchor="end">{angle}°</text></g>)}
        {spans.filter(span => span.quality !== 'reliable').map(band)}
        {data.repetitions.filter(rep => rep.completed && rep.endMs >= start && rep.endMs <= end).map((rep) =>
          <line key={rep.number} className="rep-marker" x1={x(rep.endMs)} x2={x(rep.endMs)} y1={area.y} y2={area.y + area.h} />)}
        <path className="left-line" d={paths(0)} />
        <path className="right-line" d={paths(1)} />
        {referenceLines.map(({ kind, angle, label }) => <line key={kind} className={`reference-line reference-${kind}`}
          x1={area.x} x2={area.x + area.w} y1={y(angle)} y2={y(angle)}><title>{label} {number(angle, '°')}</title></line>)}
        <line className="chart-cursor" x1={x(time)} x2={x(time)} y1={area.y} y2={area.y + area.h} />
        {timeTicks.map(tick => <text key={tick} x={x(tick)} y={255} textAnchor="middle">{(tick / 1000).toFixed(1)}s</text>)}
      </svg>
      <label className="analytics-scrubber">查看时刻
        <input type="range" min={start} max={end} step="any" value={time} onChange={event => setCursor(Number(event.target.value))} />
      </label>
      <output className="analytics-readout">{sec(time)} · 左臂 {number(selectedSample?.angles[0] ?? null, '°')} · 右臂 {number(selectedSample?.angles[1] ?? null, '°')}
        {' · '}差 {number(selectedSample?.angleDifference ?? null, '°')}{quality ? ` · ${labels[quality.quality]}` : ''}</output>
      <p className="muted">竖虚线为计次结束。{pulling ? '肘屈角从伸直的 0° 算起。计次还需结合腕部位移和肘部位置。' : '整体画面受限时，仍可能有通过肩、肘、髋检查的有效角度。'}</p>
    </> : <p className="muted">当前时间范围没有可绘制的有效角度。</p>}
  </section>;
}

function Comparisons({ data }: { data: SessionAnalysis }) {
  const pulling = data.metric === 'elbow-flexion';
  const completed = data.repetitions.filter(rep => rep.completed);
  if (!completed.length) return <section className="report-section"><h2>单次动作分析</h2><p className="muted">没有完成动作，暂无法对比幅度和节奏。</p></section>;
  const amplitudeMax = Math.max(1, ...completed.flatMap(rep => rep.evaluable ? rep.amplitudes.map(value => value ?? 0) : []));
  const durationMax = Math.max(1, ...completed.map(rep => rep.endMs - rep.startMs));
  return <section className="report-section analytics-comparison">
    <div><h2>逐次运动幅度</h2><div className="analytics-legend"><span className="left">左臂</span><span className="right">右臂</span></div>
      <ol className="analytics-bars">{completed.map(rep => <li key={rep.number}><span>第 {rep.number} 次</span>
        {rep.evaluable ? <div>{rep.amplitudes.map((value, side) => <div key={side} className="analytics-bar-row">
          <div className="analytics-bar-track"><span className={side ? 'right' : 'left'} style={{ width: `${(value ?? 0) / amplitudeMax * 100}%` }} /></div>
          <span>{number(value, '°')}</span></div>)}</div> : <small>不可评价 · {rep.reasons.join('、')}</small>}</li>)}</ol>
    </div>
    <div><h2>逐次动作节奏</h2><div className="analytics-legend"><span className="left">{pulling ? '下拉' : '抬起'}</span><span className="top">目标角度区</span><span className="right">{pulling ? '还原' : '放下'}</span></div>
      <ol className="analytics-bars">{completed.map(rep => {
        const values = [rep.raisingMs, rep.topMs, rep.returningMs];
        const parts = ['left', 'top', 'right'];
        return <li key={rep.number}><span>第 {rep.number} 次</span>{rep.evaluable ? <div>
          <div className="analytics-bar-track stacked">{values.map((value, i) => value === null ? null :
            <span key={i} className={parts[i]} style={{ width: `${value / durationMax * 100}%` }} />)}</div>
          <small>{values.map(sec).join(' / ')}</small></div> : <small>不可评价</small>}</li>;
      })}</ol>
      <p className="muted">目标角度区时间含进入和退出阈值之间的运动。静止保持时长暂不可评价。</p>
    </div>
  </section>;
}

export function AnalysisReport({ data, duration, count }: { data: SessionAnalysis; duration: number; count: number }) {
  const s = data.statistics;
  const pulling = data.metric === 'elbow-flexion';
  const pull = pulling ? pullSummary(data) : undefined;
  const { recap, nextPractice } = pulling ? pullFeedback(data, count) : sessionFeedback(data, count);
  const total = data.frames.reliable + data.frames.limited + data.frames.invalid;
  const percent = (value: number) => total ? number(value / total * 100, '%') : '—';
  const amplitude = s.averageAmplitude[0] === null || s.averageAmplitude[1] === null ? null : (s.averageAmplitude[0] + s.averageAmplitude[1]) / 2;
  const overview = [
    ['完成次数', `${count} 次`], ['可评价次数', `${s.evaluable} 次`], ['平均运动幅度', number(amplitude, '°')],
    ['平均单次时长', sec(s.averageDurationMs)], ['练习总时长', sec(duration)], ['整体可靠帧', percent(data.frames.reliable)],
  ];
  const pairs = (values: (number | null)[]) => values.map(value => number(value, '°')).join(' / ');
  return <div className="analytics-report">
    <dl className="analytics-overview">{overview.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    <section className="report-section analytics-section analytics-recap"><h2>本次练习总结</h2>
      {recap.map((sentence, index) => <p key={index}>{sentence}</p>)}
      <div className="analytics-next-practice">
        <h3>下次练习建议</h3>
        <p>{nextPractice}</p>
      </div>
    </section>
    <section className="report-section analytics-section">
      <h2>这组数据能分析到什么程度？</h2>
      <p>完成 {count} 次，可分析 {s.evaluable} 次，完成但数据不足 {s.unevaluable} 次。另有 {s.incomplete} 段未完成。</p>
      {data.evidence ? <>
        <dl className="analytics-detail">
          <div><dt>可靠画面</dt><dd>{percent(data.frames.reliable)}</dd></div>
          <div><dt>双侧角度可用帧</dt><dd>{percent(data.evidence.angleFrames)}</dd></div>
          <div><dt>动作中断</dt><dd>{data.evidence.interruptions} 次</dd></div>
          <div><dt>原周期恢复</dt><dd>{data.evidence.recoveries} 次</dd></div>
        </dl>
        {data.evidence.issues.length > 0 && <p>最常记录的问题为{data.evidence.issues[0][0]}（{data.evidence.issues[0][1]} 帧）。</p>}
        <p className="muted">两项比例按采样帧计算，均不表示准确率。{pulling ? '下拉需要双腕可见。' : '侧平举时手腕不清晰，肩角仍可能可用。'}单次分析还需起点可靠、阶段齐全，整次及各阶段的角度时间覆盖均至少 80%。</p>
      </> : <p>旧记录未保存分层统计。</p>}
      {s.incomplete > 0 && <details><summary>查看未计数原因</summary>
        {data.repetitions.filter(r => !r.completed).map(r => <p key={r.id}>{sec(r.startMs)} · {r.reasons.join('、')}</p>)}
      </details>}
    </section>
    {pull && <section className="report-section analytics-section"><h2>高位下拉 · 双侧同步</h2>
      <dl className="analytics-detail">
        <div><dt>平均到达时间差</dt><dd>{number(pull.lag, ' ms')}</dd></div>
        <div><dt>双腕平均下移 · 左 / 右</dt><dd>{pull.travel.map(v => number(v, ' 倍')).join(' / ')}</dd></div>
        <div><dt>未完成周期</dt><dd>{s.incomplete} 次</dd></div>
      </dl>
      <p className="muted">下移量按画面中的肩宽折算。到达时间差取双臂分别进入下拉区的时刻差，仅统计可评价的完整周期。</p>
    </section>}
    <Timeline data={data} duration={duration} />
    <Comparisons data={data} />
    <section className="report-section analytics-section"><h2>幅度、节奏与左右差异</h2>
      <dl className="analytics-detail">
        <div><dt>平均峰值 · 左 / 右</dt><dd>{pairs(s.averagePeak)}</dd></div>
        <div><dt>平均幅度 · 左 / 右</dt><dd>{pairs(s.averageAmplitude)}</dd></div>
        <div><dt>双臂平均幅度最小 / 最大</dt><dd>{pairs([s.minAmplitude, s.maxAmplitude])}</dd></div>
        <div><dt>幅度标准差</dt><dd>{number(s.amplitudeStdDev, '°')}</dd></div>
        <div><dt>后半段幅度变化</dt><dd>{number(s.amplitudeChange, '°')}</dd></div>
        <div><dt>{pulling ? '平均下拉 / 目标区 / 还原' : '平均抬起 / 目标角度区 / 放下'}</dt><dd>{[s.averageRaisingMs, s.averageTopMs, s.averageReturningMs].map(sec).join(' / ')}</dd></div>
        <div><dt>后半段单次时长变化</dt><dd>{sec(s.durationChangeMs)}</dd></div>
        <div><dt>单次时长变异系数</dt><dd>{number(s.durationCv, '%')}</dd></div>
        <div><dt>平均峰值差 / 幅度差</dt><dd>{pairs([s.meanPeakDifference, s.meanAmplitudeDifference])}</dd></div>
        <div><dt>同时刻左右角度平均绝对差</dt><dd>{number(s.meanAngleDifference, '°')}</dd></div>
        <div><dt>后半段左右幅度差变化</dt><dd>{number(s.asymmetryChange, '°')}</dd></div>
      </dl>
      {data.repetitions.length > 0 && <details><summary>查看每次动作的详细数据</summary><div className="analytics-table-scroll">
        <table><thead><tr>{['动作', '起止', '起始 左 / 右', '峰值 左 / 右', '幅度 左 / 右', '峰值差 / 同时刻平均差', pulling ? '下拉 / 还原 °/s（左 / 右）' : '抬起 / 放下 °/s（左 / 右）', ...(pulling ? ['腕部下移（肩宽倍数）', '到达时间差'] : []), '可靠时段 / 角度覆盖', '评价'].map(label => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{data.repetitions.map((rep, index) => <tr key={index}><th>{rep.completed ? rep.number : '未完成'}</th>
            <td>{sec(rep.startMs)} – {sec(rep.endMs)}</td><td>{pairs(rep.startAngles)}</td><td>{pairs(rep.peaks)}</td><td>{rep.evaluable ? pairs(rep.amplitudes) : '—'}</td>
            <td>{rep.evaluable ? pairs([rep.peakDifference, rep.meanAngleDifference]) : '—'}</td>
            <td>{rep.evaluable ? [...rep.raisingSpeed, ...rep.returningSpeed].map(v => number(v)).join(' / ') : '—'}</td>
            {pulling && <><td>{rep.evaluable && rep.wristDrop ? rep.wristDrop.map(v => number(v)).join(' / ') : '—'}</td>
              <td>{rep.evaluable ? number(rep.targetLagMs ?? null, ' ms') : '—'}</td></>}
            <td>{number(rep.reliableRatio === null ? null : rep.reliableRatio * 100, '%')} / {number(rep.angleCoverage * 100, '%')}</td>
            <td>{rep.evaluable ? (rep.hasUnavailableIntervals ? '可评价 · 存在缺口' : '可评价') : rep.reasons.join('、')}</td></tr>)}</tbody>
        </table></div></details>}
    </section>
    <section className="report-section analytics-section"><h2>数据可靠性</h2>
      <dl className="analytics-detail"><div><dt>可靠</dt><dd>{percent(data.frames.reliable)}</dd></div><div><dt>有限可信</dt><dd>{percent(data.frames.limited)}</dd></div>
        <div><dt>无效</dt><dd>{percent(data.frames.invalid)}</dd></div><div><dt>已完成但不可评价</dt><dd>{s.unevaluable} 次</dd></div></dl>
      <p className="muted">比例按已采样帧统计。识别可靠性衡量关键点数据质量。无采样区间在时序图中单独显示。</p>
    </section>
  </div>;
}
