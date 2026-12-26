import { Link, useNavigate } from 'react-router-dom';
import { exercises, sessionPath } from '../config';
import { profileFor } from '../config/profiles';
import CameraGuide from '../components/CameraGuide';
import { PullFigure } from '../pose/demo/PullFigure';
import { PullDemoButton } from '../pose/demo/PullDemo';
import RaiseDemoButton from '../pose/demo/RaiseDemoButton';
import './library.css';

export default function ExercisePage() {
  const navigate = useNavigate();
  return <div className="content-page library">
    <p className="eyebrow">动作库 · 上肢练习</p>
    <h1>练习项目</h1>
    <p className="lead">选择动作，先看分步示范，再按机位提示开启摄像头。</p>
    <div className="library-grid">
      {exercises.map(exercise => {
        const profile = profileFor(exercise);
        const pulling = profile.demo === 'pulldown';
        const Demo = pulling ? PullDemoButton : RaiseDemoButton;
        const path = sessionPath(exercise.id);
        return <article key={exercise.id}>
          <div className="pull-card-art">
            {pulling ? <PullFigure depth={.74} joints /> : <CameraGuide />}
            <span>{profile.region} · {profile.position}</span>
          </div>
          <div className="library-info">
            <div className="tag-row"><span className="badge">正面取景</span>
              <small>{exercise.reviewStatus === 'pending' ? '工程演示 · 待审核' : '已审核'}</small></div>
            <h2>{exercise.name}</h2>
            <p>{exercise.description}</p>
            <dl>
              <div><dt>肌群示意</dt><dd>{profile.muscle}</dd></div>
              <div><dt>起始位置</dt><dd>{profile.start}</dd></div>
              <div><dt>机位提示</dt><dd>{profile.framing}</dd></div>
            </dl>
            <div className="actions">
              <Demo captureLabel="进入实时练习" onCapture={() => navigate(path)} />
              <Link className="button" to={path}>进入实时练习 <span aria-hidden="true">→</span></Link>
            </div>
          </div>
        </article>;
      })}
    </div>
    <section className="safety-note"><h2>练习前请了解</h2>
      <p>请根据已有的专业方案选择练习。肌肉颜色只表示动作示意，计次区域是待验证的识别参数。结束后，记录仅保存在当前浏览器。</p>
    </section>
  </div>;
}
