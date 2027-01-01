import { useEffect, lazy, Suspense, type CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import CameraGuide from '../components/CameraGuide';
import { sessionExercise } from '../config';
import { profileFor } from '../config/profiles';
import { profiles } from '../pose/anatomy/muscleDynamics';
import { PullFigure } from '../pose/demo/PullFigure';
import { BackView } from '../pose/demo/BackView';
import { PullDemoButton } from '../pose/demo/PullDemo';
import PullPreview from '../pose/demo/PullPreview';
import RaiseDemoButton from '../pose/demo/RaiseDemoButton';
import { usePracticeSession } from '../session/usePracticeSession';
import { targetName } from '../analysis/angleTarget';
import { lifecyclePrompt } from '../coaching/live';
import type { ExerciseConfig } from '../types';
import { CaptureSettings, CaptureDiagnostics } from './CaptureTools';
import './session.css';
import { preset } from '../pose/anatomy/geometry';
import { Layers, Analysis } from '../pose/anatomy/Controls';
import type { DemoReading } from '../pose/anatomy/SampleView';

const SampleView = lazy(() => import('../pose/anatomy/SampleView'));

function degrees(value?: number | null) {
  return value == null ? '—' : Math.round(value) + '°';
}
const qualityLabels = { reliable: '画面清晰', limited: '画面部分不清', invalid: '未看清' };
function clock(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

function Practice({ exercise }: { exercise: ExerciseConfig }) {
  const navigate = useNavigate();
  const profile = profileFor(exercise);
  const pulling = profile.demo === 'pulldown';
  const phaseLabels = profile.labels;
  const Preview = pulling ? PullPreview : SampleView;
  const DemoButton = pulling ? PullDemoButton : RaiseDemoButton;
  const [plannedReps, setPlannedReps] = useState('');
  const parsedGoal = Number(plannedReps);
  const targetCount = Number.isInteger(parsedGoal) && parsedGoal >= 1 && parsedGoal <= 999 ? parsedGoal : undefined;
  const [simple, setSimple] = useState(() => window.matchMedia?.('(max-width: 899px), (pointer: coarse)')?.matches ?? false);
  const [voice, setVoice] = useState(false);
  const [mirror, setMirror] = useState(true);
  const details = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState(() => pulling
    ? { ...preset(4), style: { ...profiles.下拉重点, dynamic: true } }
    : preset(4));
  const [sample, setSample] = useState(false);
  const [demo, setDemo] = useState<DemoReading | null>(null);
  const view = useRef({ settings, mirror });

  const mounted = useRef(false);
  const session = usePracticeSession(exercise, 'full', view, targetCount);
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
  const compact = simple && active;
  useLayoutEffect(() => {
    view.current = { settings: compact ? preset(1) : settings, mirror };
  }, [compact, settings, mirror]);
  const focus = pulling ? '肌群示意 · 高位下拉' :
    settings.regions.cap && settings.style.shoulder > 0 ? '目标肌群示意 · 三角肌中束' : '上肢肌群示意';
  const clean = !compact && !settings.angles && !settings.trail && !settings.bones && !settings.muscles && !settings.deep;
  const visual = sample ? demo?.visual : reading?.visual;
  const elbowFlexion = sample ? visual?.elbow.map(v => v == null ? null : 180 - v)
    : [motion?.leftAngleDeg ?? null, motion?.rightAngleDeg ?? null];
  const levels = (elbowFlexion ?? [null, null]).map(a => a == null ? null : Math.min(1, Math.max(0, (a - 20) / 100)));
  const saving = mode === 'saving';
  const angleFeedback = running && !sample ? reading?.angleFeedback : undefined;
  const reference = targetName(session.angleTarget);
  const coach = (running && !sample ? session.liveCoach : undefined)
    ?? lifecyclePrompt(sample ? (demo ? 'sample' : 'sample-loading') : mode, sample ? undefined : session.notice, profile.coach.messages);

  useLayoutEffect(() => {
    mounted.current = true;
    if (window.scrollY) window.scrollTo(0, 0);
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!voice || !running || sample || !window.speechSynthesis) return;
    const speech = window.speechSynthesis;
    const timer = window.setTimeout(() => {
      const utterance = new SpeechSynthesisUtterance(coach.text);
      utterance.lang = 'zh-CN';
      speech.speak(utterance);
    }, coach.priority === 0 ? 0 : 250);
    return () => { clearTimeout(timer); speech.cancel(); };
  }, [voice, running, sample, coach.text, coach.priority]);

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
  const lost = reading?.state === 'LOST';
  const phase = sample
    ? phaseLabels[demo?.stage ?? 'unknown']
    : guide
      ? (pulling ? (reading?.trial ? '试拉中' : '取景检查') : '站位检查')
      : held
        ? '等待看清'
        : lost
          ? '计数暂停'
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
    <section className="practice studio" data-simple={compact} data-exercise={exercise.id} data-mode={sample ? 'sample' : mode}>
      <div className="practice-header">
        <button className="practice-back" aria-label="返回练习项目" disabled={saving} onClick={leave}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1>{pulling ? <><span className="pull-prefix">坐姿器械颈前</span>高位下拉</> : exercise.name}</h1>
        {idle && <CaptureSettings {...session} />}
        {!sample && <CaptureDiagnostics metrics={session.metrics} pulling={pulling} />}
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
          {sample && <Suspense fallback={<div className="practice-cover">载入示意图…</div>}><Preview report={setDemo} view={view} /></Suspense>}
          {!active && (
            <div className="practice-cover">
              {idle ? (
                pulling ? <PullFigure depth={0} joints /> : <CameraGuide />
              ) : (
                <strong>{paused ? '练习已暂停' : opening ? '正在开启摄像头…' : '正在保存…'}</strong>
              )}
            </div>
          )}
          {pulling && active && settings.muscles && settings.regions.girdle && levels.some(v => v !== null) &&
            <BackView levels={levels} />}
          {running && !pulling && guide && !reading.hasSegments && !clean && (
            <div
              className="framing-guide"
              style={{ '--ratio': reading.aspect } as CSSProperties}
              aria-hidden="true"
            />
          )}
          <div className="practice-overlay" data-clear={active && clean && !reading?.trial}>
            <span className="practice-quality" data-state={reliability?.status}>
              <i />
              {sample
                ? '教学素材'
                : lost
                  ? reading.hasSegments
                    ? '追踪中 · 暂停计数'
                    : '寻找人体'
                  : reading?.hasSegments && (held || reliability?.status === 'invalid')
                    ? '局部追踪'
                    : guide
                      ? (pulling ? (reading?.trial ? '试拉中' : '取景检查') : '站位检查')
                      : held
                        ? '调整识别'
                        : reading?.state === 'DEGRADED'
                          ? '肩角可用'
                          : status}
            </span>
            {guide && reading?.trial && (
              <button className="practice-mirror" onClick={session.skipTrial}>
                {pulling ? '跳过试拉' : '跳过试抬'}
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
            {!pulling && (idle || guide) ? <span className="turn-phone">建议横放手机 · </span> : null}
            {sample
              ? settings.muscles
                ? focus
                : '模拟演示 · 非摄像头'
              : active && settings.muscles
                ? reading && !reading.hasMask
                  ? '等待人体轮廓'
                  : focus
                : active
                  ? '上肢追踪'
                  : profile.start}
          </span>
        </div>
        {!compact && <Layers pulling={pulling} settings={settings} set={setSettings} />}
      </div>

      <div className="practice-panel">
        <section className="practice-feedback" data-priority={coach.priority} aria-label="数字教练">
          <div className="practice-coach-heading">
            <span>数字教练</span>
            {active && <button type="button" className="mode-switch" onClick={() => setSimple(!simple)}>
              {simple ? '专业分析' : '简洁练习'}
            </button>}
            {running && !sample && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined' &&
              <button type="button" aria-pressed={voice} onClick={() => setVoice(!voice)}>语音{voice ? '开' : '关'}</button>}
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
              {!compact && <>
              <div>
                <dt>左{profile.joint}</dt>
                <dd>{degrees(pulling && sample ? elbowFlexion?.[0] : sample ? visual?.shoulder[0] : angleFeedback?.angles[0])}</dd>
                <dd className="practice-angle-delta" aria-hidden={!angleFeedback?.remaining}>
                  {angleFeedback?.remaining && (angleFeedback.remaining[0] ? `还差 ${angleFeedback.remaining[0]}°` : pulling ? '角度已到' : '已达到')}
                </dd>
              </div>
              <div>
                <dt>右{profile.joint}</dt>
                <dd>{degrees(pulling && sample ? elbowFlexion?.[1] : sample ? visual?.shoulder[1] : angleFeedback?.angles[1])}</dd>
                <dd className="practice-angle-delta" aria-hidden={!angleFeedback?.remaining}>
                  {angleFeedback?.remaining && (angleFeedback.remaining[1] ? `还差 ${angleFeedback.remaining[1]}°` : pulling ? '角度已到' : '已达到')}
                </dd>
              </div>
              </>}
            </dl>
          )}
          {running && !compact && !sample && <p className="practice-angle-reference" aria-hidden={!angleFeedback?.remaining}>
            {angleFeedback?.remaining && `${reference}${session.angleTarget.source === 'counting' ? '下限' : ''} ${session.angleTarget.degrees}°`}
          </p>}

          {running && !compact && !sample && <small>计数角度 · {angleFeedback ? '可用' : '暂不可用'} · {reference} {session.angleTarget.degrees}°</small>}
          {active && !compact && <Analysis pulling={pulling} visual={visual} graph={settings.graph} mirror={mirror} countingZones={running && !sample ? {
            ...profile.zones, ready: reading?.readyMaxDeg ?? profile.zones.ready,
          } : undefined} />}
          {idle && (
            <div className="studio-tip">
              <strong>{profile.muscle}</strong>
              <p>{profile.tip}</p>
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
            {idle && <DemoButton onCapture={start} />}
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
        <p>{exercise.description}{pulling ? '无需特意停留，单侧或交替下拉不计次。' : '最高点无需保持。只抬一侧或左右轮流抬不计数。'}</p>
        <p>左右按你自己的身体区分，镜像只影响画面。{profile.framing}</p>
        <p>主角度数字和曲线使用计数判断值。角度到达后，还需要连续多帧确认{pulling ? '、手腕下移和双肘到位' : '及双臂同步'}。黄色圆环标出当前需关注的可见关节。</p>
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
          {profile.details}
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
  const exercise = sessionExercise(exerciseId);
  if (!exercise)
    return (
      <section className="panel">
        <h1>练习不存在</h1>
        <Link to="/exercises">返回练习项目</Link>
      </section>
    );
  return <Practice key={exercise.id} exercise={exercise} />;
}
