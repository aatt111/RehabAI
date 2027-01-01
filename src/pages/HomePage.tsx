import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import type { SessionSummary } from '../types';
import { createSessionRepository } from '../storage';
import { exerciseName, exercises, sessionPath } from '../config';
import { profileFor } from '../config/profiles';

export default function HomePage() {
  const [recent, setRecent] = useState<SessionSummary | null>(null);
  useEffect(() => { void createSessionRepository().list().then(items => setRecent(items[0] ?? null)); }, []);
  return <div className="home-page">
    <p className="eyebrow">居家康复运动辅助系统</p>
    <h1>让每一次练习<br className="desktop-break" />都有清晰的记录。</h1>
    <p className="lead">从练习说明到实时动作观察，逐步连接练习、反馈与历史记录。</p>
    <div className="notice"><strong>当前版本说明</strong><span>双臂侧平举和坐姿高位下拉已支持摄像头计数。姿态提示只描述画面中的位置，不能判断动作是否标准。</span></div>
    <div className="actions"><Link className="button" to="/exercises">开始练习 <span aria-hidden="true">→</span></Link><Link className="button secondary" to="/history">查看历史记录</Link></div>
    <section className="feature-grid">
      {exercises.map(exercise => {
        const profile = profileFor(exercise);
        return <Link key={exercise.id} className="feature-card" to={sessionPath(exercise.id)}>
          <span className="feature-icon" aria-hidden="true">{profile.demo === 'pulldown' ? '▣' : '☷'}</span>
          <span><strong>{exercise.name}</strong><small>正面{profile.position} · {profile.cycle}</small></span>
          <span className="chevron" aria-hidden="true">›</span>
        </Link>;
      })}
      <Link className="feature-card" to={recent ? `/report/${recent.id}` : '/reports'}><span className="feature-icon">▥</span><span><strong>最近一次练习</strong><small>{recent ? `${exerciseName(recent.exerciseId)} · ${new Date(recent.startedAt).toLocaleString()} · ${recent.validRepCount} 次` : '完成练习后可查看本地记录'}</small></span><span className="chevron">›</span></Link>
    </section>
    <section className="safety-note"><h2>使用前请了解</h2><p>本项目提供视觉数据与动作阶段的工程演示，不诊断健康状况，也不代替专业人员制定的练习方案。若识别或摄像头异常，请停止并重新开始。</p></section>
  </div>;
}
