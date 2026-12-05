import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { exercises } from '../config';
import Notice from '../components/Notice';

export default function SessionPage() {
  const { exerciseId } = useParams();
  const [message, setMessage] = useState('尚未开始。摄像头、视觉识别与计数尚未接入。');
  const exercise = exercises.find(item => item.id === exerciseId);
  if (!exercise) return <><h1>练习不存在</h1><Link to="/exercises">返回练习选择</Link></>;
  return <><h1>{exercise.name}</h1><Notice>未审核示例 · 请勿将本页作为练习指导。</Notice>
    <div className="camera" aria-label="摄像头占位区域">摄像头尚未接入 · 未采集图像</div>
    <dl className="metrics"><div><dt>有效次数</dt><dd>—</dd></div><div><dt>动作阶段</dt><dd>未知</dd></div><div><dt>可信状态</dt><dd>尚未接入</dd></div></dl>
    <Notice>{message}</Notice><div className="actions">
      <button onClick={() => setMessage('暂无法开始：真实识别与审核后的练习方案尚未接入。')}>开始练习</button>
      <button className="secondary" onClick={() => setMessage('没有进行中的会话，未生成或保存报告。')}>结束练习</button>
      <Link to="/exercises">返回选择</Link>
    </div>
  </>;
}
