import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { createReliabilityEvaluator } from '../reliability';
import { createMotionAnalyzer, type MotionSide } from '../motion';
import { createPoseDetector, type PoseModel } from '../pose';
import { openFrontCamera, stopCamera } from '../pose/camera';
import { observeArm } from '../pose/preview/observations';
import { exercises } from '../config';
import { createSessionRepository } from '../storage';
import type { MotionAnalyzer, MotionResult, PoseDetector, PoseFrame, ReliabilityEvaluator, ReliabilityResult, SessionSummary } from '../types';

interface LiveSession {
  detector: PoseDetector;
  evaluator: ReliabilityEvaluator;
  analyzer: MotionAnalyzer;
  side: MotionSide;
  model: PoseModel;
  stream?: MediaStream;
  video?: HTMLVideoElement;
  cancelFrame?: () => void;
  startedAt: string;
  startedMs: number;
  frames: number;
  reliableFrames: number;
  interruptedCycles: number;
  lastStage: MotionResult['stage'];
  hasInterruptedCycle: boolean;
  disposed: boolean;
  mirror: boolean;
}

const labels: Record<MotionResult['stage'], string> = {
  ready: '准备就绪', raising: '抬起中', holding: '已到目标区域', returning: '放下中', unknown: '等待起始姿势',
};
const qualityLabels: Record<ReliabilityResult['status'], string> = { reliable: '画面关键点可信', limited: '画面质量受限', invalid: '暂不可识别' };
const links: Array<[number, number]> = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24]];

function paint(canvas: HTMLCanvasElement, frame: PoseFrame | null, mirror: boolean) {
  const context = canvas.getContext('2d');
  if (!context) return;
  if (frame && (canvas.width !== frame.imageWidth || canvas.height !== frame.imageHeight)) {
    canvas.width = frame.imageWidth;
    canvas.height = frame.imageHeight;
  }
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!frame?.landmarks.length) return;
  context.save();
  if (mirror) { context.translate(canvas.width, 0); context.scale(-1, 1); }
  context.lineWidth = Math.max(3, canvas.width / 280);
  context.lineCap = 'round';
  context.strokeStyle = '#62e3c2';
  for (const [from, to] of links) {
    const a = frame.landmarks[from]; const b = frame.landmarks[to];
    if ((a?.visibility ?? 0) < .35 || (b?.visibility ?? 0) < .35) continue;
    context.beginPath(); context.moveTo(a.x * canvas.width, a.y * canvas.height); context.lineTo(b.x * canvas.width, b.y * canvas.height); context.stroke();
  }
  for (const index of [11, 12, 13, 14, 15, 16, 23, 24]) {
    const point = frame.landmarks[index];
    if ((point?.visibility ?? 0) < .35) continue;
    context.beginPath(); context.arc(point.x * canvas.width, point.y * canvas.height, Math.max(5, canvas.width / 180), 0, Math.PI * 2); context.fillStyle = index % 2 ? '#5be6c0' : '#ffb87d'; context.fill();
  }
  context.restore();
}

function failureMessage(error: unknown) {
  if (!(error instanceof Error)) return '启动失败，请检查摄像头和模型资源。';
  if (error.name === 'NotAllowedError') return '摄像头权限被拒绝。请在浏览器设置中允许本页面访问摄像头。';
  if (error.name === 'NotFoundError') return '没有检测到摄像头设备。';
  if (error.name === 'NotReadableError') return '摄像头正被其他应用占用，或设备暂时无法读取。';
  return error.message;
}

export default function SessionPage() {
  const { exerciseId } = useParams();
  const navigate = useNavigate();
  const exercise = exercises.find(item => item.id === exerciseId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<LiveSession | null>(null);
  const processRef = useRef<(live: LiveSession, now: number) => void>(() => undefined);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [side, setSide] = useState<MotionSide>('left');
  const [model, setModel] = useState<PoseModel>('full');
  const [mirror, setMirror] = useState(true);
  const [status, setStatus] = useState('摄像头尚未开启');
  const [reliability, setReliability] = useState<ReliabilityResult | null>(null);
  const [motion, setMotion] = useState<MotionResult | null>(null);
  const [observation, setObservation] = useState<string[] | null>(null);

  const dispose = useCallback((message: string) => {
    const live = sessionRef.current;
    sessionRef.current = null;
    if (live) {
      live.disposed = true;
      live.cancelFrame?.();
      stopCamera(live.stream);
      live.video?.pause();
      if (live.video) live.video.srcObject = null;
      live.detector.dispose(); live.evaluator.reset(); live.analyzer.reset();
    }
    setRunning(false); setBusy(false); setStatus(message);
  }, []);

  useEffect(() => {
    processRef.current = (live, now) => {
    if (sessionRef.current !== live || live.disposed || !live.video) return;
    try {
      const frame = live.detector.detect(live.video, now);
      if (frame) {
        if (stageRef.current) stageRef.current.style.aspectRatio = `${frame.imageWidth} / ${frame.imageHeight}`;
        live.frames++;
        const quality = live.evaluator.evaluate(frame);
        if (quality.status === 'reliable') live.reliableFrames++;
        const priorStage = live.lastStage;
        const result = live.analyzer.update(frame, quality);
        if (quality.status !== 'reliable' && ['raising', 'holding', 'returning'].includes(priorStage) && !live.hasInterruptedCycle) {
          live.interruptedCycles++; live.hasInterruptedCycle = true;
        }
        if (result.valid && result.stage === 'ready') live.hasInterruptedCycle = false;
        live.lastStage = result.stage;
        setReliability(quality); setMotion(result);
        setObservation(observeArm(frame, quality, live.side));
        if (canvasRef.current) paint(canvasRef.current, frame, live.mirror);
        if (frame.landmarks.length !== 33) setStatus('没有检测到完整人体姿态，请调整距离和站位。');
        else if (quality.status === 'reliable') setStatus('正在识别 · 肩、肘、手腕和髋部已追踪');
      }
      const video = live.video;
      if ('requestVideoFrameCallback' in video) {
        const id = video.requestVideoFrameCallback((_time, metadata) => processRef.current(live, metadata?.mediaTime ? metadata.mediaTime * 1000 : performance.now()));
        live.cancelFrame = () => video.cancelVideoFrameCallback(id);
      } else {
        const id = requestAnimationFrame(time => processRef.current(live, time));
        live.cancelFrame = () => cancelAnimationFrame(id);
      }
    } catch (error) {
      console.error(error);
      dispose('识别中断。结束当前会话后可重新开始。');
    }
    };
  }, [dispose]);

  const start = async () => {
    if (!exercise || busy || running) return;
    setBusy(true); setStatus('等待摄像头权限…'); setReliability(null); setMotion(null); setObservation(null);
    const indices = side === 'left' ? [11, 13, 15, 23] : [12, 14, 16, 24];
    const live: LiveSession = {
      detector: createPoseDetector(model), evaluator: createReliabilityEvaluator({ requiredLandmarkIndices: indices }),
      analyzer: createMotionAnalyzer({ side }), side, model, startedAt: new Date().toISOString(), startedMs: performance.now(),
      frames: 0, reliableFrames: 0, interruptedCycles: 0, lastStage: 'unknown', hasInterruptedCycle: false, disposed: false, mirror,
    };
    sessionRef.current = live;
    try {
      const stream = await openFrontCamera();
      if (sessionRef.current !== live) { stopCamera(stream); return; }
      live.stream = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (sessionRef.current === live) dispose('摄像头连接已断开。请检查权限或设备状态。');
      }, { once: true });
      const video = videoRef.current;
      if (!video) throw new Error('视频预览尚未准备好，请刷新页面后重试。');
      live.video = video; video.srcObject = stream; await video.play();
      if (sessionRef.current !== live) return;
      setStatus('正在加载姿态识别模型…'); await live.detector.initialize();
      if (sessionRef.current !== live) return;
      setRunning(true); setBusy(false); setStatus('模型已就绪，等待识别第一帧。');
      processRef.current(live, performance.now());
    } catch (error) {
      console.error(error);
      if (sessionRef.current === live) dispose(failureMessage(error));
    }
  };

  const finish = async () => {
    const live = sessionRef.current;
    if (!live || busy || !exercise) return;
    setBusy(true);
    const finalCount = motion?.repCount ?? 0;
    const summary: SessionSummary = {
      id: crypto.randomUUID(), exerciseId: exercise.id, startedAt: live.startedAt, endedAt: new Date().toISOString(),
      durationMs: Math.max(0, Math.round(performance.now() - live.startedMs)), validRepCount: finalCount,
      unevaluableRepCount: live.interruptedCycles,
      reliableFrameRatio: live.frames ? live.reliableFrames / live.frames : null, source: 'live',
    };
    dispose('本次练习已结束，记录已保存在当前浏览器。');
    try {
      await createSessionRepository().save(summary);
      navigate(`/report/${summary.id}`);
    } catch (error) {
      console.error(error); setStatus('练习已结束，但浏览器拒绝了本地保存。请检查存储空间或隐私设置。'); setBusy(false);
    }
  };

  useEffect(() => () => {
    const live = sessionRef.current;
    sessionRef.current = null;
    if (live) { live.disposed = true; live.cancelFrame?.(); stopCamera(live.stream); live.video?.pause(); if (live.video) live.video.srcObject = null; live.detector.dispose(); live.evaluator.reset(); live.analyzer.reset(); }
  }, []);

  if (!exercise) return <section className="panel"><h1>练习不存在</h1><Link to="/exercises">返回练习项目</Link></section>;
  return <div className="content-page session-page">
    <div className="page-heading"><div><p className="eyebrow">实时练习 · 工程演示</p><h1>单侧手臂侧平举</h1><p className="lead">先确保身体上半身和所选手臂都在画面中。</p></div><Link className="text-link" to="/exercises">退出</Link></div>
    <div className="notice notice-warning"><strong>待验证演示</strong><span>次数与阶段来自当前工程阈值。下方“画面观察”只比较关键点的图像位置，不能判定肘部是否过高、手腕是否塌陷或动作是否标准。</span></div>
    <div className="session-layout">
      <section className="camera-card">
        <div ref={stageRef} className={`camera-stage ${mirror ? 'mirror' : ''}`}>
          <video ref={videoRef} playsInline muted aria-label="摄像头实时画面" />
          <canvas ref={canvasRef} aria-label="人体骨架叠加层" />
          {!running && <div className="camera-placeholder"><span className="large-icon">▣</span><strong>摄像头预览区域</strong><small>{busy ? '正在初始化…' : '点击下方按钮开启摄像头'}</small></div>}
          <span className={`live-pill ${running ? 'active' : ''}`}><i />{running ? '实时识别' : '未开启'}</span>
        </div>
        <div className="camera-controls">
          <label>练习侧 <select value={side} disabled={running || busy} onChange={event => setSide(event.target.value as MotionSide)}><option value="left">左侧手臂</option><option value="right">右侧手臂</option></select></label>
          <label>模型 <select value={model} disabled={running || busy} onChange={event => setModel(event.target.value as PoseModel)}><option value="full">Full · 较高精度</option><option value="lite">Lite · 较快速度</option></select></label>
          <label className="check-label"><input type="checkbox" checked={mirror} onChange={event => { const value = event.target.checked; setMirror(value); if (sessionRef.current) sessionRef.current.mirror = value; }} /> 镜像画面</label>
        </div>
        <div className="actions session-actions">
          {!running ? <button disabled={busy} onClick={() => void start()}>{busy ? '正在启动…' : '开启摄像头并开始'}</button> : <button className="button-danger" disabled={busy} onClick={() => void finish()}>{busy ? '正在保存…' : '结束练习并生成报告'}</button>}
          <span className="status-line" role="status">{status}</span>
        </div>
      </section>
      <aside className="live-panel">
        <div className="live-count"><span>有效计数</span><strong>{motion ? String(motion.repCount).padStart(2, '0') : '00'}</strong><small>完成起始 → 目标区域 → 起始</small></div>
        <div className="live-metrics"><div><span>当前阶段</span><strong>{motion?.valid ? labels[motion.stage] : '等待识别'}</strong></div><div><span>肩部角度</span><strong>{motion?.angleDeg == null ? '—' : `${motion.angleDeg.toFixed(0)}°`}</strong></div></div>
        <div className={`quality-card ${reliability?.status ?? 'waiting'}`}><span className="quality-dot" /><div><strong>{reliability ? qualityLabels[reliability.status] : '等待画面识别'}</strong><small>{reliability?.reasons.join('；') || (reliability?.status === 'reliable' ? '所需关键点暂时通过工程质量检查。' : '请允许摄像头，并让肩、肘、腕、髋入画。')}</small></div></div>
        <section className="observation-card"><h2>画面位置观察</h2>{observation ? observation.map(item => <p key={item}>{item}</p>) : <p>视觉数据不足，暂不能计算相对位置。</p>}<small>图像相对位置仅供调试，机位和身体转向会影响结果。</small></section>
        <div className="phase-hint"><strong>{motion?.stage === 'holding' ? '到达目标区域，可以放下手臂。' : motion?.stage === 'returning' ? '正在放下，回到起始位置完成本次。' : motion?.stage === 'raising' ? '检测到手臂正在抬起。' : '手臂自然放在身体旁，等待起始姿势识别。'}</strong><small>最高点无需保持；受限或无效时会暂停计数，恢复后请回到起始位置重新开始。</small></div>
      </aside>
    </div>
    <div className="session-footnote">本页面的数据仅在本机处理。关闭页面或浏览器不会自动保存未结束的会话；结束练习后才会生成记录。</div>
  </div>;
}
