import { useState } from 'react';
import { Link, NavLink, Route, Routes, useMatch } from 'react-router-dom';
import { practicePath, sessionExercise, sessionPath } from './config';
import HomePage from './pages/HomePage';
import ExercisePage from './pages/ExercisePage';
import SessionPage from './pages/SessionPage';
import ReportPage, { ReportsPage } from './pages/ReportPage';
import HistoryPage from './pages/HistoryPage';

const navigation = [
  { to: '/', label: '首页', icon: '⌂', end: true },
  { to: '/exercises', label: '练习项目', icon: '☷' },
  { to: practicePath, label: '实时练习', icon: '▣' },
  { to: '/reports', label: '练习报告', icon: '▥' },
  { to: '/history', label: '个人记录', icon: '◷' },
];

export default function App() {
  // Keep the last selected exercise in this app instance only.
  const session = useMatch('/session/:exerciseId');
  const active = sessionExercise(session?.params.exerciseId);
  const [lastPractice, setLastPractice] = useState(practicePath);
  if (active && sessionPath(active.id) !== lastPractice) setLastPractice(sessionPath(active.id));
  return <div className="app-shell">
    <header className="site-header">
      <Link className="brand" to="/">RehabAI <small>居家练习</small></Link>
      <span className="header-note">视觉动作辅助 · 工程演示版</span>
    </header>
    <nav className="main-nav" aria-label="主导航">
      {navigation.map(item => <NavLink key={item.to} to={item.to === practicePath ? lastPractice : item.to} end={item.end}>
        <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
      </NavLink>)}
    </nav>
    <main className="page-content"><Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/exercises" element={<ExercisePage />} />
      <Route path="/session/:exerciseId" element={<SessionPage />} />
      <Route path="/reports" element={<ReportsPage />} />
      <Route path="/report/:sessionId" element={<ReportPage />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="*" element={<section className="panel"><h1>页面不存在</h1><Link to="/">返回首页</Link></section>} />
    </Routes></main>
    <footer className="site-footer">视觉可信状态只描述关键点数据质量，不代表动作规范或医学安全。练习参数尚待验证。</footer>
  </div>;
}
