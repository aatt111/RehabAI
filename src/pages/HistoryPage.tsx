import { Link } from 'react-router-dom';
import Notice from '../components/Notice';

export default function HistoryPage() {
  return <><h1>历史记录</h1><section className="card"><h2>暂无练习记录</h2><Notice>正式存储尚未接入，模拟报告不会保存为真实记录。</Notice><Link to="/exercises">前往练习选择</Link></section></>;
}
