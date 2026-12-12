import { Link } from 'react-router-dom';
import { exercises } from '../config';
import Notice from '../components/Notice';
import CameraGuide from '../components/CameraGuide';

export default function ExercisePage() {
  return <div className="content-page">
    <p className="eyebrow">练习项目 · 动作选择</p><h1>练习项目</h1>
    <p className="lead">选择演示项目，先了解流程和摄像头摆放要求。</p>
    <Notice>此动作尚未完成专业审核。以下内容仅用于检查页面、摄像头和算法是否连通，不构成训练建议。</Notice>
    {exercises.map(exercise => <section className="exercise-card" key={exercise.id}>
      <div className="exercise-art bilateral-art" aria-hidden="true"><CameraGuide /></div>
      <div className="exercise-details"><div className="tag-row"><span className="badge">工程演示</span><span className="muted">审核状态：{exercise.reviewStatus === 'pending' ? '待审核' : '已审核'}</span></div>
        <h2>{exercise.name}</h2><p>{exercise.description}</p>
        <div className="steps"><div><b>01</b><span><strong>正对摄像头</strong><small>双臂展开时，两侧手腕和髋部都要在画面内。</small></span></div><div><b>02</b><span><strong>双臂一起抬起和放下</strong><small>双臂都回到起点后才计数，左右交替抬起不计数。</small></span></div><div><b>03</b><span><strong>查看本次记录</strong><small>报告保存在当前浏览器，不会上传到服务器。</small></span></div></div>
        <div className="actions"><Link className="button" to={`/session/${exercise.id}`}>进入实时练习 <span aria-hidden="true">→</span></Link></div>
      </div>
    </section>)}
    <section className="safety-note"><h2>机位提示</h2><p>将设备放稳，正对镜头。双臂展开后如果手腕超出画面，可将设备移远或横放。镜像只影响屏幕显示。</p></section>
  </div>;
}
