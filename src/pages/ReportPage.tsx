import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { bilateralRaise, exerciseName, exercises, latPulldown, practicePath, sessionPath } from '../config';
import type { SessionSummary } from '../types';
import { createSessionRepository } from '../storage';
import { AnalysisReport } from './AnalysisReport';
import { practiceSetupTip } from '../analysis/feedback';

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}分 ${seconds % 60}秒`;
}

export function ReportsPage() {
  const [items, setItems] = useState<SessionSummary[]>([]);
  useEffect(() => { void createSessionRepository().list().then(setItems); }, []);
  return <div className="content-page"><p className="eyebrow">本地记录</p><h1>练习报告</h1><p className="lead">回顾每次练习的次数、动作幅度和节奏。</p>
    {items.length ? <div className="record-list">{items.map(item => <Link className="record-row" to={`/report/${item.id}`} key={item.id}><span className="record-date">{new Date(item.startedAt).toLocaleString()}</span><strong>{exerciseName(item.exerciseId)} · {item.validRepCount} 次</strong><small>{duration(item.durationMs)} · {item.source === 'live' ? '摄像头实时会话' : '演示数据'}</small><span className="chevron">›</span></Link>)}</div> : <section className="empty-state"><span className="feature-icon">▥</span><h2>还没有练习报告</h2><p>结束一次摄像头练习后，报告会保存在这台设备的浏览器中。</p><Link className="button" to="/exercises">前往练习项目</Link></section>}
  </div>;
}

export default function ReportPage() {
  const { sessionId } = useParams();
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    if (sessionId) void createSessionRepository().get(sessionId).then(item => { if (active) { setSummary(item); setLoaded(true); } });
    return () => { active = false; };
  }, [sessionId]);
  if (!loaded) return <section className="panel"><p>正在读取本地练习记录…</p></section>;
  if (!summary) return <section className="panel"><p className="eyebrow">练习报告</p><h1>没有找到这条记录</h1><p>记录可能已在浏览器中清除，或来自另一台设备。</p><Link className="button" to="/history">返回个人记录</Link></section>;
  const sameExercise = exercises.find(item => item.id === summary.exerciseId);
  const pulling = sameExercise?.id === latPulldown.id;
  return <div className="content-page report-page"><p className="eyebrow">练习报告 · {summary.source === 'live' ? '真实摄像头会话' : '演示数据'}</p><h1>本次练习</h1><p className="lead">{exerciseName(summary.exerciseId)} · {new Date(summary.startedAt).toLocaleString()}</p>
    {summary.analysis && (summary.analysis.metric === 'elbow-flexion') === pulling ? <AnalysisReport key={summary.id} data={summary.analysis} count={summary.validRepCount} duration={summary.durationMs} /> : <>
    <div className="report-highlight"><div><span>有效计数</span><strong>{summary.validRepCount}</strong><small>次</small></div><div><span>练习时长</span><strong>{duration(summary.durationMs)}</strong></div></div>
    <section className="report-section analytics-recap">
      <h2>本次练习总结</h2>
      <p>你完成了 {summary.validRepCount} 次。{pulling ? '这条记录没有可用的下拉曲线。' : '这条旧记录看不到每次手臂抬了多高、用了多久。'}</p>
      {summary.exerciseId === bilateralRaise.id && <div className="analytics-next-practice">
        <h3>下次练习建议</h3>
        <p>{practiceSetupTip}</p>
      </div>}
    </section>
    <section className="report-section"><h2>识别数据</h2><div className="report-stats"><div><span>可信帧占比</span><strong>{summary.reliableFrameRatio === null ? '—' : `${Math.round(summary.reliableFrameRatio * 100)}%`}</strong></div><div><span>中断周期估算</span><strong>{summary.unevaluableRepCount}</strong></div><div><span>数据来源</span><strong>{summary.source === 'live' ? '摄像头实时识别' : '演示数据'}</strong></div></div>
    </section></>}
    <div className="actions"><Link className="button" to={sameExercise ? sessionPath(sameExercise.id) : practicePath}>{sameExercise ? '再练一次' : '开始双臂练习'}</Link><Link className="button secondary" to="/history">查看个人记录</Link></div>
  </div>;
}
