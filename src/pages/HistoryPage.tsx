import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { exerciseName } from '../config';
import type { SessionSummary } from '../types';
import { createSessionRepository } from '../storage';

export default function HistoryPage() {
  const [items, setItems] = useState<SessionSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { void createSessionRepository().list().then(value => { setItems(value); setLoaded(true); }); }, []);
  const max = Math.max(1, ...items.map(item => item.validRepCount));
  return <div className="content-page"><p className="eyebrow">个人记录 · 保存在当前设备</p><h1>个人记录</h1><p className="lead">浏览此前练习并打开对应报告。</p>
    {items.length > 0 && <section className="trend-card"><div className="section-heading"><div><h2>练习次数趋势</h2><p>最近的有效计数，含不同练习项目</p></div><span className="tag">{items.length} 次练习</span></div><div className="bar-chart" role="img" aria-label="每次练习计数柱状图">{[...items].reverse().slice(-7).map(item => <div className="bar-column" key={item.id}><strong>{item.validRepCount}</strong><i style={{ height: `${Math.max(8, item.validRepCount / max * 100)}%` }} /><small>{new Date(item.startedAt).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</small></div>)}</div><p className="muted">这是计数记录趋势，不代表动作质量或康复进展。</p></section>}
    <section className="history-section"><div className="section-heading"><h2>历史记录</h2><Link to="/reports">全部报告 →</Link></div>
      {!loaded ? <p>正在读取本地记录…</p> : items.length ? <div className="record-list">{items.map(item => <Link className="record-row" to={`/report/${item.id}`} key={item.id}><span className="record-date">{new Date(item.startedAt).toLocaleString()}</span><strong>{exerciseName(item.exerciseId)}</strong><small>{item.validRepCount} 次 · {Math.floor(item.durationMs / 60000)} 分钟</small><span className="chevron">›</span></Link>)}</div> : <div className="empty-state"><span className="feature-icon">◷</span><h2>还没有练习记录</h2><p>完成并结束一场练习后，记录会保存在本机浏览器。</p><Link className="button" to="/exercises">开始第一次练习</Link></div>}
    </section>
    <p className="privacy-note">清除浏览器网站数据、换用其他浏览器或设备后，本地记录不会自动同步。</p>
  </div>;
}
