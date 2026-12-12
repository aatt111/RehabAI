import { Link } from 'react-router-dom';
import { exercises } from '../config';
import Notice from '../components/Notice';

export default function ExercisePage() {
  return <div className="content-page">
    <p className="eyebrow">练习项目 · 动作选择</p><h1>练习项目</h1>
    <p className="lead">选择演示项目，先了解流程和摄像头摆放要求。</p>
    <Notice>此动作尚未完成专业审核。以下内容仅用于检查页面、摄像头和算法是否连通，不构成训练建议。</Notice>
    {exercises.map(exercise => <section className="exercise-card" key={exercise.id}>
      <div className="exercise-art" aria-hidden="true"><span>↗</span><i>RehabAI · DEMO</i></div>
      <div className="exercise-details"><div className="tag-row"><span className="badge">工程演示</span><span className="muted">审核状态：{exercise.reviewStatus === 'pending' ? '待审核' : '已审核'}</span></div>
        <h2>单侧手臂侧平举</h2><p>{exercise.description}</p>
        <div className="steps"><div><b>01</b><span><strong>正对摄像头</strong><small>肩、肘、手腕及髋部尽量保持在画面内。</small></span></div><div><b>02</b><span><strong>按页面提示活动手臂</strong><small>程序识别“起始 → 抬起 → 目标区域 → 放下”的过程。</small></span></div><div><b>03</b><span><strong>查看本次记录</strong><small>报告保存在当前浏览器，不会上传到服务器。</small></span></div></div>
        <div className="actions"><Link className="button" to={`/session/${exercise.id}`}>进入实时练习 <span aria-hidden="true">→</span></Link></div>
      </div>
    </section>)}
    <section className="safety-note"><h2>机位提示</h2><p>将设备放稳并确保上半身和所选手臂处于画面中。镜像只影响屏幕显示；左右侧选择依据身体侧别。实际检测表现受光线、距离、遮挡和设备影响。</p></section>
  </div>;
}
