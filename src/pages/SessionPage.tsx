import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CameraGuide from '../components/CameraGuide';
import { bilateralRaise, exercises, legacyArmId } from '../config';
import { raiseCountEntryDeg, raiseCountExitDeg, raiseReadyMaxDeg, type BilateralResult } from '../motion';
import type { PoseModel } from '../pose';
import RaiseDemoButton from '../pose/demo/RaiseDemoButton';
import { usePracticeSession } from '../session/usePracticeSession';
import { targetName } from '../analysis/angleTarget';
import type { ExerciseConfig, MotionStage } from '../types';
import { CaptureSettings, CaptureDiagnostics } from './CaptureTools';
import { instruction } from '../pose/framing';
import './session.css';
import { preset } from '../pose/anatomy/geometry';
import { Layers, Analysis } from '../pose/anatomy/Controls';
import SampleView, { type DemoReading } from '../pose/anatomy/SampleView';

const phaseLabels: Record<MotionStage, string> = {
  unknown: '等待起点',
  ready: '准备就绪',
  raising: '抬起中',
  holding: '到达目标',
  returning: '放下中',
};
const phaseHints: Record<MotionStage, string> = {
  unknown: '双臂放在身体两侧，等待确认起点',
  ready: '起点已确认，双臂一起向两侧抬起',
  raising: '双臂正在向两侧抬起',
  holding: '双臂已到目标区，可以一起放下',
  returning: '双臂都回到身体两侧后计一次',
};

function motionHint(motion: BilateralResult) {
  if (!motion.valid) return '双臂回到起点，等待重新识别';
  if (!motion.waitingFor) return phaseHints[motion.stage];
  const arm = motion.waitingFor === 'left' ? '左臂' : '右臂';
  if (motion.outOfSync) return arm + '未同步，本轮不计。请双臂回到起点';
  switch (motion.stage) {
    case 'ready':
      return arm + '还未抬起';
    case 'raising':
      return arm + '还未到达目标区';
    case 'holding':
      return arm + '还未放下';
    default:
      return arm + '还未回到起点';
  }
}

function degrees(value?: number | null) {
  return value == null ? '—' : Math.round(value) + '°';
}
const qualityLabels = { reliable: '识别可信', limited: '识别受限', invalid: '未识别' };
function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function Practice({ exercise }: { exercise: ExerciseConfig }) {
  const navigate = useNavigate();
  const [model, setModel] = useState<PoseModel>('full');
  const [mirror, setMirror] = useState(true);
  const details = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState(() => preset(4));
  const [sample, setSample] = useState(false);
  const [demo, setDemo] = useState<DemoReading | null>(null);
  const view = useRef({ settings, mirror });
  useLayoutEffect(() => {
    view.current = { settings, mirror };
  }, [settings, mirror]);
  const session = usePracticeSession(exercise, model, view);
  const {
    videoRef,
    canvasRef,
    mode,
    reading,
    message,
    seconds,
    count,
    start,
    pause,
    finish: saveSession,
  } = session;
  const { reliability, motion, observations } = reading ?? {};
  const paused = mode === 'paused';
  const opening = mode === 'opening';
  const running = mode === 'running';
  const idle = mode === 'idle' && !sample;
  const active = running || sample;
  const focus =
    settings.regions.cap && settings.style.shoulder > 0 ? '目标肌群示意 · 三角肌中束' : '上肢肌群示意';
  const clean = !settings.angles && !settings.trail && !settings.bones && !settings.muscles && !settings.deep;
  const visual = sample ? demo?.visual : reading?.visual;
  const saving = mode === 'saving';
  const angleFeedback = running && !sample ? reading?.angleFeedback : undefined;
  const reference = targetName(session.angleTarget);

  useLayoutEffect(() => {
    if (window.scrollY) window.scrollTo(0, 0);
  }, []);

  const status = paused
    ? '已暂停'
    : opening
      ? '连接中'
      : saving
        ? '保存中'
        : idle
          ? '待开启'
          : reliability
            ? qualityLabels[reliability.status]
            : '识别中';
  const guide = reading?.guide;
  const held = reading?.state === 'TEMPORARILY_LOST' || reading?.state === 'RECOVERING';
  const phase = sample
    ? phaseLabels[demo?.stage ?? 'unknown']
    : guide
      ? '站位检查'
      : held
        ? '暂存中'
        : motion?.valid
          ? motion.waitingFor && !motion.outOfSync
            ? '等待同步'
            : phaseLabels[motion.stage]
          : motion
            ? '计数暂停'
            : status;
  function feedback() {
    if (sample) return demo ? 'V6.1 模型投影 · 不记录练习' : '正在载入示范片…';
    if (saving) return '正在保存练习记录…';
    if (message) return message;
    if (paused) return '已保留次数，继续时请先回到起点';
    if (idle) return '正对镜头，给双臂留出展开空间';
    if (!reading) return '等待识别，请保持上半身入画';
    if (guide) return instruction(guide, mirror);
    if (reading.hint) return reading.hint;
    if (held) return '正在恢复识别，请保持肩、肘和髋入画';
    if (angleFeedback?.remaining) return angleFeedback.instruction || '双臂继续向两侧抬起';
    if (!reading.motion.valid && reading.angleQuality.status !== 'reliable')
      return '请让肩、肘和髋入画，等待识别';
    return motionHint(reading.motion);
  }

  function leave() {
    if (saving) return;
    if (sample || idle || window.confirm('离开将丢弃本次练习。要保存记录，请取消并点击“结束练习”。')) {
      navigate('/exercises');
    }
  }

  async function finish() {
    const id = await saveSession();
    if (id) navigate(`/report/${id}`);
  }

  return (
    <section className="practice studio" data-mode={sample ? 'sample' : mode}>
      <div className="practice-header">
        <button className="practice-back" aria-label="返回练习项目" disabled={saving} onClick={leave}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>{exercise.name}</h1>
        {idle && <CaptureSettings {...session} />}
        {!sample && <CaptureDiagnostics metrics={session.metrics} />}
        {active && clean && !reading?.trial && (
          <button className="practice-mirror" aria-pressed={mirror} onClick={() => setMirror(!mirror)}>
            镜像{mirror ? '开' : '关'}
          </button>
        )}
        <span className="practice-clock" role="timer" aria-label="练习时长">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="13.5" r="8" />
            <path d="M10 2h4m-2 0v3m6 2 2-2m-8 5v4l3 1" />
          </svg>
          {sample ? '模拟预览' : clock(seconds)}
        </span>
      </div>

      <div className="studio-stage">
        <div className={`practice-view${mirror ? ' mirrored' : ''}`}>
          <video ref={videoRef} playsInline muted aria-label="摄像头实时画面" />
          <canvas ref={canvasRef} aria-label="人体骨架叠加层" />
          {sample && <SampleView report={setDemo} view={view} />}
          {!active && (
            <div className="practice-cover">
              {idle ? (
                <CameraGuide />
              ) : (
                <strong>{paused ? '练习已暂停' : opening ? '正在开启摄像头…' : '正在保存…'}</strong>
              )}
            </div>
          )}
          {running && guide && !clean && (
            <div
              className="framing-guide"
              style={{ '--ratio': reading.aspect } as CSSProperties}
              data-ready={guide === 'steady'}
              aria-hidden="true"
            >
              <CameraGuide />
            </div>
          )}
          <div className="practice-overlay" data-clear={active && clean && !reading?.trial}>
            <span className="practice-quality" data-state={reliability?.status}>
              <i />
              {sample
                ? '教学素材'
                : guide
                  ? '站位检查'
                  : held
                    ? '调整识别'
                    : reading?.state === 'DEGRADED'
                      ? '肩角可用'
                      : status}
            </span>
            {guide && reading?.trial && (
              <button className="practice-mirror" onClick={session.skipTrial}>
                跳过试抬
              </button>
            )}
            <button className="practice-mirror" aria-pressed={mirror} onClick={() => setMirror(!mirror)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3v18M8 6v12H2L8 6Zm8 0v12h6L16 6Z" />
              </svg>
              镜像{mirror ? '开' : '关'}
            </button>
          </div>
          <span className="practice-arm" hidden={active && clean}>
            {idle || guide ? <span className="turn-phone">建议横放手机 · </span> : null}
            {sample
              ? settings.muscles
                ? focus
                : 'V6.1 · 非摄像头'
              : active && settings.muscles
                ? reading && !reading.hasMask
                  ? '等待人体轮廓'
                  : focus
                : model === 'lite'
                  ? '轻量模型'
                  : '完整模型'}
          </span>
        </div>
        <Layers settings={settings} set={setSettings} />
      </div>

      <div className="practice-panel">
        <div className="practice-panel-content" role="region" aria-label="练习数据" tabIndex={0}>
          <div className="motion-title">
            <span>{active ? '运动分析' : '练习准备'}</span>
            <small>{sample ? '模型投影' : active ? '摄像头投影' : '正面机位'}</small>
          </div>
          {idle ? (
            <fieldset className="practice-options">
              <legend>识别模型</legend>
              <div>
                {(['full', 'lite'] as const).map((value) => (
                  <button key={value} aria-pressed={model === value} onClick={() => setModel(value)}>
                    {value === 'full' ? '完整 · Full' : '轻量 · Lite'}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : (
            <dl className="practice-values">
              <div>
                <dt>有效次数</dt>
                <dd>{String(sample ? (demo?.count ?? 0) : count).padStart(2, '0')}</dd>
              </div>
              <div>
                <dt>当前阶段</dt>
                <dd>{phase}</dd>
              </div>
              <div>
                <dt>左肩角度</dt>
                <dd>{degrees(sample ? visual?.shoulder[0] : angleFeedback?.angles[0])}</dd>
                <dd className="practice-angle-delta" aria-hidden={!angleFeedback?.remaining}>
                  {angleFeedback?.remaining && (angleFeedback.remaining[0] ? `还差 ${angleFeedback.remaining[0]}°` : '已达到')}
                </dd>
              </div>
              <div>
                <dt>右肩角度</dt>
                <dd>{degrees(sample ? visual?.shoulder[1] : angleFeedback?.angles[1])}</dd>
                <dd className="practice-angle-delta" aria-hidden={!angleFeedback?.remaining}>
                  {angleFeedback?.remaining && (angleFeedback.remaining[1] ? `还差 ${angleFeedback.remaining[1]}°` : '已达到')}
                </dd>
              </div>
            </dl>
          )}
          {running && !sample && <p className="practice-angle-reference" aria-hidden={!angleFeedback?.remaining}>
            {angleFeedback?.remaining && `${reference}${session.angleTarget.source === 'counting' ? '下限' : ''} ${session.angleTarget.degrees}°`}
          </p>}

          {active && <Analysis visual={visual} graph={settings.graph} mirror={mirror} countingZones={running && !sample ? {
            target: raiseCountEntryDeg, descent: raiseCountExitDeg, ready: reading?.readyMaxDeg ?? raiseReadyMaxDeg,
          } : undefined} />}
          {idle && (
            <div className="studio-tip">
              <strong>三角肌中束</strong>
              <p>选择下方视图，观察肩部、胸廓与双臂的运动。角度来自二维投影，肌群颜色仅供示意。</p>
              <button
                className="try-visual"
                onClick={() => {
                  setDemo(null);
                  setSample(true);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 5l11 7-11 7Z" />
                </svg>
                免摄像头预览
              </button>
            </div>
          )}
        </div>
        <div className="practice-panel-controls">
          <button
            className="practice-feedback"
            data-alert={Boolean((message && !opening) || (reading?.state === 'LOST' && !guide))}
            aria-haspopup="dialog"
            onClick={() => details.current?.showModal()}
          >
            <span role="status">{feedback()}</span>
            <svg viewBox="0 0 24 24" aria-label="识别说明">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5m0-9v.5" />
            </svg>
          </button>
          <div className="practice-actions">
            {idle && (
              <button onClick={start}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="2" y="5" width="14" height="14" rx="3" />
                  <path d="m16 10 6-4v12l-6-4" />
                </svg>
                开启摄像头并开始
              </button>
            )}
            {idle && exercise.id === bilateralRaise.id && <RaiseDemoButton onCapture={start} />}
            {sample && (
              <>
                <button
                  onClick={() => {
                    setSample(false);
                    setDemo(null);
                  }}
                >
                  退出预览
                </button>
                <button
                  onClick={() => {
                    setSample(false);
                    setDemo(null);
                    void start();
                  }}
                >
                  开启摄像头
                </button>
              </>
            )}
            {opening && <button onClick={() => pause()}>取消连接</button>}
            {(running || paused) && (
              <>
                <button onClick={paused ? start : () => pause()}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={paused ? 'M7 4v16l13-8Z' : 'M8 5v14M16 5v14'} />
                  </svg>
                  {paused ? '继续练习' : '暂停'}
                </button>
                <button className="practice-end" onClick={finish}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="5" y="5" width="14" height="14" rx="2" />
                  </svg>
                  结束练习
                </button>
              </>
            )}
            {saving && <button disabled>正在保存…</button>}
          </div>
          <small className="practice-note">
            {sample
              ? '肌肉形态与颜色根据动作姿态模拟，仅供运动教学参考。'
              : idle
                ? '演示练习 · 画面在本机处理，动作参数待验证'
                : '结束后生成本地报告 · 可信状态仅表示画面质量'}
          </small>
        </div>
      </div>

      <dialog ref={details} className="practice-details" aria-labelledby="practice-title">
        <h2 id="practice-title">识别与计数</h2>
        <p>{exercise.description}最高点无需保持。只抬一侧或左右轮流抬不计数。</p>
        <p>左右按你自己的身体区分，镜像只影响画面。尽量让肩、肘、腕和髋都入画。</p>
        <p>短暂不同步时请继续。若长时间不同步或缺少关键阶段，本轮不计，已完成次数保留。</p>
        {observations && observations.length > 0 && (
          <section>
            <h3>画面位置观察</h3>
            {observations.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p>正值表示画面中较高，负值表示较低。</p>
          </section>
        )}
        <p>
          肩角计数依据双肩、肘、髋。手腕不清晰时仍可记录完整抬放，手腕细节暂不可用。短时丢点会先暂存进度。
        </p>
        <p>识别参数待验证，计数和画面位置仅供参考，无法判断动作是否标准。</p>
        <form method="dialog">
          <button>知道了</button>
        </form>
      </dialog>
    </section>
  );
}

export default function SessionPage() {
  const { exerciseId } = useParams();
  const exercise =
    exerciseId === legacyArmId ? bilateralRaise : exercises.find((item) => item.id === exerciseId);
  if (!exercise)
    return (
      <section className="panel">
        <h1>练习不存在</h1>
        <Link to="/exercises">返回练习项目</Link>
      </section>
    );
  return <Practice key={exercise.id} exercise={exercise} />;
}
