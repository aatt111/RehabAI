import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { exerciseName, exercises, legacyArmId } from '../config';
import type { SessionSummary } from '../types';
import { createSessionRepository } from '../storage';

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return seconds < 60 ? seconds + ' 秒' : Math.floor(seconds / 60) + ' 分 ' + seconds % 60 + ' 秒';
}

export default function HistoryPage() {
  const [all, setItems] = useState<SessionSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { void createSessionRepository().list().then(value => { setItems(value); setLoaded(true); }); }, []);
  const [search, setSearch] = useSearchParams();
  const choices = [...exercises.map(e => e.id), ...(all.some(r => r.exerciseId === legacyArmId) ? [legacyArmId] : [])];
  const requested = search.get('exercise') ?? '';
  const selected = choices.includes(requested) ? requested : '';
  const items = selected ? all.filter(item => item.exerciseId === selected) : all;
  const trendId = selected || items.find(item => item.source === 'live')?.exerciseId;
  const trend = items.filter(item => item.exerciseId === trendId && item.source === 'live').slice(0, 7).reverse();
  const comparable = trend.filter(r => r.analysis?.evidence && r.analysis.statistics.evaluable > 0).slice(-2);
  const max = Math.max(1, ...trend.map(item => item.validRepCount));
  return <div className="content-page"><p className="eyebrow">个人记录 · 保存在当前设备</p><h1>个人记录</h1><p className="lead">浏览此前练习并打开对应报告。</p>
    <label className="history-filter">筛选动作
      <select value={selected} onChange={e => setSearch(e.target.value ? { exercise: e.target.value } : {})}>
        <option value="">全部动作</option>
        {choices.map(id => <option key={id} value={id}>{id === legacyArmId ? '旧版单臂练习' : exerciseName(id)}</option>)}
      </select>
    </label>
    {trendId && trend.length > 0 && <section className="trend-card"><div className="section-heading"><div><h2>练习次数趋势</h2><p>{exerciseName(trendId)} · 最近 {trend.length} 次练习</p></div><span className="tag">{trend.length} 次练习</span></div><div className="bar-chart" role="img" aria-label="每次练习计数柱状图">{trend.map(item => <div className="bar-column" key={item.id}><strong>{item.validRepCount}</strong><i style={{ height: `${Math.max(8, item.validRepCount / max * 100)}%` }} /><small>{new Date(item.startedAt).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</small></div>)}</div><p className="muted">这是计数记录趋势，不代表动作质量或康复进展。</p></section>}
    {comparable.length === 2 && trendId && <section className="trend-card">
      <h2>{exerciseName(trendId)} · 最近两组可分析记录</h2>
      {comparable.map(item => {
        const s = item.analysis!.statistics;
        return <p key={item.id}><Link to={'/report/' + item.id}>{new Date(item.startedAt).toLocaleString()}</Link>
          {' · 可分析 '}{s.evaluable}/{item.validRepCount} 次 · 平均单次 {s.averageDurationMs === null ? '—' : (s.averageDurationMs / 1000).toFixed(2) + ' 秒'}
          {' · 中断 '}{item.analysis!.evidence!.interruptions} 次</p>;
      })}
      <small>仅比较最近七条同动作记录中有分层统计的两组。机位、遮挡和练习目标可能不同。</small>
    </section>}
    <section className="history-section"><div className="section-heading"><h2>历史记录</h2><Link to="/reports">全部报告 →</Link></div>
      {!loaded ? <p>正在读取本地记录…</p> : items.length ? <div className="record-list">{items.map(item => <Link className="record-row" to={`/report/${item.id}`} key={item.id}><span className="record-date">{new Date(item.startedAt).toLocaleString()}</span><strong>{exerciseName(item.exerciseId)}</strong><small>{item.validRepCount} 次 · {duration(item.durationMs)}</small><span className="chevron">›</span></Link>)}</div> : <div className="empty-state"><span className="feature-icon">◷</span><h2>{selected ? '这个动作还没有练习记录' : '还没有练习记录'}</h2><p>完成并结束一场练习后，记录会保存在本机浏览器。</p><Link className="button" to="/exercises">开始第一次练习</Link></div>}
    </section>
    <p className="privacy-note">清除浏览器网站数据、换用其他浏览器或设备后，本地记录不会自动同步。</p>
  </div>;
}
