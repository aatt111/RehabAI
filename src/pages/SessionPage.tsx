import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CameraGuide from '../components/CameraGuide';
import { bilateralRaise, exercises, legacyArmId } from '../config';
import type { BilateralResult } from '../motion';
import type { PoseModel } from '../pose';
import RaiseDemoButton from '../pose/demo/RaiseDemoButton';
import { usePracticeSession } from '../session/usePracticeSession';
import type { ExerciseConfig, MotionStage, ReliabilityResult } from '../types';
import './session.css';

const phaseLabels: Record<MotionStage, string> = {
  unknown: '等待起点', ready: '准备就绪', raising: '抬起中', holding: '到达目标', returning: '放下中',
};
const phaseHints: Record<MotionStage, string> = {
  unknown: '双臂放在身体两侧，等待确认起点',
  ready: '起点已确认，双臂一起向两侧抬起',
  raising: '双臂正在抬起，保持两只手腕入画',
  holding: '双臂已到目标区，可以一起放下',
  returning: '双臂都回到身体两侧后计一次',
};

function motionHint(motion: BilateralResult) {
  if (!motion.valid) return '双臂回到起点，等待重新识别';
  if (!motion.waitingFor) return phaseHints[motion.stage];
  const arm = motion.waitingFor === 'left' ? '左臂' : '右臂';
  if (motion.outOfSync) return arm + '未同步，本轮不计。请双臂回到起点';
  switch (motion.stage) {
    case 'ready': return arm + '还未抬起';
    case 'raising': return arm + '还未到达目标区';
    case 'holding': return arm + '还未放下';
    default: return arm + '还未回到起点';
  }
}

function degrees(value?: number | null) {
  return value == null ? '—' : Math.round(value) + '°';
}
const qualityLabels = { reliable: '识别可信', limited: '识别受限', invalid: '未识别' };
const jointNames = new Map([
  [11, '左肩'], [12, '右肩'], [13, '左肘'], [14, '右肘'],
  [15, '左手腕'], [16, '右手腕'], [23, '左髋'], [24, '右髋'],
]);

function trackingHint(quality: ReliabilityResult) {
  const reason = quality.reasons[0] ?? '';
  if (/恢复|间隔|尺寸|跳变/.test(reason)) return '画面暂时不稳，请回到起点等待识别';
  const point = Number(reason.match(/关键点 (\d+)/)?.[1]);
  const joint = jointNames.get(point);
  return joint ? `请让${joint}清晰入画，再回到起点` : '请让双臂和髋部完整入画';
}

function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}

function Practice({ exercise }: { exercise: ExerciseConfig }) {
  const navigate = useNavigate();
  const [model, setModel] = useState<PoseModel>('full');
  const [mirror, setMirror] = useState(true);
  const details = useRef<HTMLDialogElement>(null);
  const {
    videoRef, canvasRef, mode, reading, message, seconds, count, start, pause, finish: saveSession,
  } = usePracticeSession(exercise, model);
  const { reliability, motion, observations } = reading ?? {};
  const paused = mode === 'paused';
  const opening = mode === 'opening';
  const running = mode === 'running';
  const idle = mode === 'idle';
  const saving = mode === 'saving';

  useLayoutEffect(() => {
    if (window.scrollY) window.scrollTo(0, 0);
  }, []);

  const status = paused ? '已暂停' : opening ? '连接中' : saving ? '保存中' : idle ? '待开启'
    : reliability ? qualityLabels[reliability.status] : '识别中';
  const phase = motion?.valid
    ? motion.waitingFor && !motion.outOfSync ? '等待同步' : phaseLabels[motion.stage]
    : motion ? '计数暂停' : status;
  function feedback() {
    if (saving) return '正在保存练习记录…';
    if (message) return message;
    if (paused) return '已保留次数，继续时请先回到起点';
    if (idle) return '正对镜头，双臂展开时手腕要入画';
    if (!reading) return '等待识别，请保持上半身入画';
    if (reading.reliability.status !== 'reliable') return trackingHint(reading.reliability);
    return motionHint(reading.motion);
  }

  function leave() {
    if (saving) return;
    if (idle || window.confirm('离开将丢弃本次练习。要保存记录，请取消并点击“结束练习”。')) {
      navigate('/exercises');
    }
  }

  async function finish() {
    const id = await saveSession();
    if (id) navigate(`/report/${id}`);
  }

  return <section className="practice" data-mode={mode}>
    <div className="practice-header">
      <button className="practice-back" aria-label="返回练习项目" disabled={saving} onClick={leave}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <h1>{exercise.name}</h1>
      <span className="practice-clock" role="timer" aria-label="练习时长">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13.5" r="8"/><path d="M10 2h4m-2 0v3m6 2 2-2m-8 5v4l3 1"/></svg>
        {clock(seconds)}
      </span>
    </div>

    <div className={`practice-view${mirror ? ' mirrored' : ''}`}>
      <video ref={videoRef} playsInline muted aria-label="摄像头实时画面" />
      <canvas ref={canvasRef} aria-label="人体骨架叠加层" />
      {!running && <div className="practice-cover">
        {idle ? <CameraGuide />
          : <strong>{paused ? '练习已暂停' : opening ? '正在开启摄像头…' : '正在保存…'}</strong>}
      </div>}
      <div className="practice-overlay">
        <span className="practice-quality" data-state={reliability?.status}><i />{status}</span>
        <button className="practice-mirror" aria-pressed={mirror} onClick={() => setMirror(!mirror)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M8 6v12H2L8 6Zm8 0v12h6L16 6Z"/></svg>
          镜像{mirror ? '开' : '关'}
        </button>
      </div>
      <span className="practice-arm">双臂 · {model === 'lite' ? '轻量' : '完整'}模型</span>
    </div>

    <div className="practice-panel">
      {idle ? <fieldset className="practice-options">
        <legend>识别模型</legend>
        <div>{(['full', 'lite'] as const).map(value =>
          <button key={value} aria-pressed={model === value} onClick={() => setModel(value)}>
            {value === 'full' ? '完整 · Full' : '轻量 · Lite'}
          </button>)}</div>
      </fieldset> : <dl className="practice-values">
        <div><dt>有效次数</dt><dd>{String(count).padStart(2, '0')}</dd></div>
        <div><dt>当前阶段</dt><dd>{phase}</dd></div>
        <div><dt>左肩角度</dt><dd>{degrees(motion?.leftAngleDeg)}</dd></div>
        <div><dt>右肩角度</dt><dd>{degrees(motion?.rightAngleDeg)}</dd></div>
      </dl>}

      <button className="practice-feedback" data-alert={Boolean((message && !opening) || (motion && (!motion.valid || motion.outOfSync)))}
        aria-haspopup="dialog" onClick={() => details.current?.showModal()}>
        <span role="status">{feedback()}</span>
        <svg viewBox="0 0 24 24" aria-label="识别说明"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></svg>
      </button>
      <div className="practice-actions">
        {idle && <button onClick={start}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/></svg>
          开启摄像头并开始
        </button>}
        {idle && exercise.id === bilateralRaise.id && <RaiseDemoButton onCapture={start} />}
        {opening && <button onClick={() => pause()}>取消连接</button>}
        {(running || paused) && <>
          <button onClick={paused ? start : () => pause()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? 'M7 4v16l13-8Z' : 'M8 5v14M16 5v14'}/></svg>
            {paused ? '继续练习' : '暂停'}
          </button>
          <button className="practice-end" onClick={finish}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
            结束练习
          </button>
        </>}
        {saving && <button disabled>正在保存…</button>}
      </div>
      <small className="practice-note">{idle ? '演示练习 · 画面在本机处理，动作参数待验证' : '结束后生成本地报告 · 可信状态仅表示画面质量'}</small>
    </div>

    <dialog ref={details} className="practice-details" aria-labelledby="practice-title">
      <h2 id="practice-title">识别与计数</h2>
      <p>{exercise.description}最高点无需保持。只抬一侧或左右轮流抬不计数。</p>
      <p>左右按你自己的身体区分，镜像只影响画面。两边的肩、肘、腕和髋都需要入画。</p>
      <p>两侧不同步或画面受限时，本轮中断。已完成次数保留，双臂回到起点后再开始。</p>
      {observations && observations.length > 0 && <section>
        <h3>画面位置观察</h3>
        {observations.map(text => <p key={text}>{text}</p>)}
        <p>正值表示画面中较高，负值表示较低。</p>
      </section>}
      <p>识别参数待验证，计数和画面位置仅供参考，无法判断动作是否标准。</p>
      <form method="dialog"><button>知道了</button></form>
    </dialog>
  </section>;
}

export default function SessionPage() {
  const { exerciseId } = useParams();
  const exercise = exerciseId === legacyArmId ? bilateralRaise : exercises.find(item => item.id === exerciseId);
  if (!exercise) return <section className="panel"><h1>练习不存在</h1><Link to="/exercises">返回练习项目</Link></section>;
  return <Practice key={exercise.id} exercise={exercise} />;
}
