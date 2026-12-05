import { Link, NavLink, Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import ExercisePage from './pages/ExercisePage';
import SessionPage from './pages/SessionPage';
import ReportPage from './pages/ReportPage';
import HistoryPage from './pages/HistoryPage';

export default function App() {
  return <>
    <header><Link className="brand" to="/">RehabAI <small>V0.1</small></Link>
      <nav aria-label="主导航"><NavLink to="/" end>首页</NavLink><NavLink to="/exercises">练习选择</NavLink><NavLink to="/history">历史记录</NavLink></nav>
    </header>
    <main><Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/exercises" element={<ExercisePage />} />
      <Route path="/session/:exerciseId" element={<SessionPage />} />
      <Route path="/report/:sessionId" element={<ReportPage />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="*" element={<><h1>页面不存在</h1><Link to="/">返回首页</Link></>} />
    </Routes></main>
    <footer>工程初始化版本 · 仅辅助已获得专业方案的练习，不提供诊断或康复处方。</footer>
  </>;
}
