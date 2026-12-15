import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CameraGuide from '../components/CameraGuide';
import { bilateralRaise, exercises, legacyArmId } from '../config';
import { raiseCountEntryDeg, raiseCountExitDeg, raiseReadyMaxDeg } from '../motion';
import type { PoseModel } from '../pose';
import RaiseDemoButton from '../pose/demo/RaiseDemoButton';
import { usePracticeSession } from '../session/usePracticeSession';
import { targetName } from '../analysis/angleTarget';
import { lifecyclePrompt, phaseLabels } from '../coaching/live';
import type { ExerciseConfig } from '../types';
import { CaptureSettings, CaptureDiagnostics } from './CaptureTools';
import './session.css';
import { preset } from '../pose/anatomy/geometry';
import { Layers, Analysis } from '../pose/anatomy/Controls';
import SampleView, { type DemoReading } from '../pose/anatomy/SampleView';

function degrees(value?: number | null) {
  return value == null ? '—' : Math.round(value) + '°';
}
const qualityLabels = { reliable: '画面清晰', limited: '画面部分不清', invalid: '未看清' };
function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function Practice({ exercise }: { exercise: ExerciseConfig }) {
  const navigate = useNavigate();
  const [model, setModel] = useState<PoseModel>('full');
  const [plannedReps, setPlannedReps] = useState('');
  const parsedGoal = Number(plannedReps);
  const targetCount = Number.isInteger(parsedGoal) && parsedGoal >= 1 && parsedGoal <= 999 ? parsedGoal : undefined;
  const [mirror, setMirror] = useState(true);
  const details = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState(() => preset(4));
  const [sample, setSample] = useState(false);
  const [demo, setDemo] = useState<DemoReading | null>(null);
  const view = useRef({ settings, mirror });
  useLayoutEffect(() => {
    view.current = { settings, mirror };
  }, [settings, mirror]);
  const mounted = useRef(false);
  const session = usePracticeSession(exercise, model, view, targetCount);
  const {
    videoRef,
    canvasRef,
    mode,
    reading,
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
  const coach = (running && !sample ? session.liveCoach : undefined)
    ?? lifecyclePrompt(sample ? (demo ? 'sample' : 'sample-loading') : mode, sample ? undefined : session.notice);

  useLayoutEffect(() => {
    mounted.current = true;
    if (window.scrollY) window.scrollTo(0, 0);
    return () => { mounted.current = false; };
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
        ? '等待看清'
        : motion?.valid
          ? motion.waitingFor && !motion.outOfSync
            ? '双臂对齐'
            : phaseLabels[motion.stage]
          : motion
            ? '计数暂停'
            : status;

  function leave() {
    if (saving) return;
    if (sample || idle || window.confirm('离开将丢弃本次练习。要保存记录，请取消并点击“结束练习”。')) {
      navigate('/exercises');
    }
  }

  async function finish() {
    const id = await saveSession();
    if (id && mounted.current) navigate(`/report/${id}`);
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
        <section className="practice-feedback" data-priority={coach.priority} aria-label="数字教练">
          <div className="practice-coach-heading">
            <span>数字教练</span>
            <button type="button" aria-label="画面与计数说明" aria-haspopup="dialog"
              onClick={() => details.current?.showModal()}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5m0-9v.5" />
              </svg>
            </button>
          </div>
          <p role="status" aria-atomic="true">{coach.text}</p>
        </section>
        <div className="practice-panel-content" role="region" aria-label="练习数据" tabIndex={0}>
          <div className="motion-title">
            <span>{active ? '练习进度' : '练习准备'}</span>
          </div>
          {idle ? (
            <>
              <label className="practice-goal">
                <span>本次目标次数</span>
                <input type="number" min="1" max="999" step="1" inputMode="numeric" placeholder="选填"
                  value={plannedReps} aria-invalid={plannedReps !== '' && !targetCount}
                  onChange={event => setPlannedReps(event.currentTarget.value)} />
              </label>
              {plannedReps !== '' && !targetCount && <small>请输入 1 到 999 之间的整数，或留空。</small>}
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
            </>
          ) : (
            <dl className="practice-values">
              <div>
                <dt>完成次数</dt>
                <dd>
                  {String(sample ? (demo?.count ?? 0) : count).padStart(2, '0')}
                  {!sample && targetCount && <small className="practice-count-goal">目标 {targetCount}</small>}
                </dd>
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
          <div className="practice-actions">
            {idle && (
              <button onClick={start} disabled={plannedReps !== '' && !targetCount}>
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
