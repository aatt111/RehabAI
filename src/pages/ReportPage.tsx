import { Link, useParams } from 'react-router-dom';
import Notice from '../components/Notice';
import { demoSummary } from '../mocks';

export default function ReportPage() {
  const { sessionId } = useParams();
  if (sessionId !== demoSummary.id) return <><h1>练习报告</h1><Notice>暂无此会话记录，正式存储尚未接入。</Notice><Link to="/history">返回历史记录</Link></>;
  return <><h1>练习报告 · 模拟演示</h1><Notice>来源：demo · 固定模拟数据，非真实视觉识别结果，未写入历史记录。</Notice>
    <dl className="metrics"><div><dt>模拟时长</dt><dd>{demoSummary.durationMs / 1000} 秒</dd></div><div><dt>模拟有效次数</dt><dd>{demoSummary.validRepCount}</dd></div><div><dt>模拟不可评价次数</dt><dd>{demoSummary.unevaluableRepCount}</dd></div><div><dt>可信帧占比</dt><dd>未校准</dd></div></dl>
    <p>可信度描述视觉结果的可信程度，不代表动作正确或医学安全。</p><Link to="/history">返回历史记录</Link>
  </>;
}
