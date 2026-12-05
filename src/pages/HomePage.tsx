import { Link } from 'react-router-dom';
import Notice from '../components/Notice';

export default function HomePage() {
  return <><p className="eyebrow">居家康复运动辅助系统</p><h1>让每一次练习<br />都有清晰的记录。</h1>
    <p>以视觉时序分析和可信评价，连接练习、反馈与历史记录。</p>
    <Notice>V0.1 公共框架：真实视觉识别、动作计数与正式存储尚未接入。</Notice>
    <div className="actions"><Link className="button" to="/exercises">开始练习</Link><Link className="button secondary" to="/history">查看历史记录</Link></div>
    <section className="card"><h2>团队联调入口</h2><p>以下报告使用固定模拟数据，供验证页面与接口。</p><Link to="/report/demo-session">查看模拟报告（非真实识别）</Link></section>
  </>;
}
