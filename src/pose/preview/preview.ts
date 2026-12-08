import { createPoseDetector, type PoseModel } from '..';
import { openFrontCamera, stopCamera } from '../camera';
import assets from '../asset-config.json';
import { createReliabilityEvaluator } from '../../reliability';
import { createMotionAnalyzer, type MotionSide } from '../../motion';
import type { MotionAnalyzer, MotionResult, PoseDetector, PoseFrame, ReliabilityEvaluator, ReliabilityResult } from '../../types';
import './preview.css';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = element<HTMLVideoElement>('video');
const canvas = element<HTMLCanvasElement>('skeleton');
const stage = element('stage');
const status = element('status');
const metrics = element('metrics');
const checks = element('checks');
const reliabilityPanel = element('reliability');
const reliabilityStatus = element('reliability-status');
const reliabilityReasons = element('reliability-reasons');
const start = element<HTMLButtonElement>('start');
const mirror = element<HTMLInputElement>('mirror');
const select = element<HTMLSelectElement>('model');
const motionSide = element<HTMLSelectElement>('motion-side');
const motionStage = element('motion-stage');
const motionAngle = element('motion-angle');
const motionCount = element('motion-count');
const motionNote = element('motion-note');
const context = canvas.getContext('2d')!;

const joints = [[11, '左肩'], [12, '右肩'], [13, '左肘'], [14, '右肘'],
  [15, '左腕'], [16, '右腕'], [23, '左髋'], [24, '右髋']] as const;
const connections = [[11, 13], [13, 15], [12, 14], [14, 16],
  [11, 12], [11, 23], [12, 24], [23, 24]];
const rows = joints.map(([id, name]) => {
  const row = element<HTMLTableSectionElement>('points').insertRow();
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = name;
  row.append(heading);
  return { id, columns: Array.from({ length: 4 }, () => row.insertCell()) };
});

interface Session {
  detector: PoseDetector;
  evaluator: ReliabilityEvaluator;
  analyzer: MotionAnalyzer;
  model: PoseModel;
  stream?: MediaStream;
  cancelFrame?: () => void;
  refreshAt: number;
  frames: number;
  total: number;
  withPose: number;
  withoutPose: number;
  wristLow: number;
  recovered: number;
  tracking: boolean;
  minWristDistance: number;
  maxWristDistance: number;
}

let session: Session | undefined;

const motionLabels = {
  unknown: '等待起始姿势', ready: '准备', raising: '抬起中',
  holding: '已到达目标区域', returning: '放下中',
} as const;
let lastMotionNote = '';
function showMotion(result?: MotionResult, reliability?: ReliabilityResult) {
  motionStage.textContent = result ? (result.valid ? motionLabels[result.stage] : '暂停分析') : '等待摄像头';
  motionAngle.textContent = result?.angleDeg === null || result === undefined ? '—' : `${result.angleDeg.toFixed(0)}°`;
  motionCount.textContent = result ? String(result.repCount) : '—';
  const note = !result ? '开启摄像头后，将手臂放在身体旁，从起点侧抬至目标区域，再放回起点。'
    : !result.valid ? `当前数据不可用于计数：${reliability?.reasons.join('；') || '关键点或时间数据不可用'}。回到起点后重新开始。`
      : result.stage === 'unknown' ? '先将所选手臂放在身体旁，等待起始姿势确认。'
        : result.stage === 'holding' ? '已到达目标区域，现在可以放回起点；无需保持。'
          : '完成“起点 → 目标区域 → 起点”后计为一次。';
  if (note !== lastMotionNote) {
    lastMotionNote = note;
    motionNote.textContent = note;
  }
}

const reliabilityLabels = { reliable: '可信', limited: '受限', invalid: '无效' } as const;
let lastReliabilityText = '';
function showReliability(result?: ReliabilityResult) {
  const label = result ? `${reliabilityLabels[result.status]}（${result.status}）` : '等待有效推理帧';
  const reasons = result ? result.reasons.join('；') || '必需关键点通过当前工程规则检查。' : '摄像头未运行或尚未输出新帧。';
  // Evaluate every processed frame, but avoid repeating identical live-region announcements.
  const text = `${label}|${reasons}`;
  if (text === lastReliabilityText) return;
  lastReliabilityText = text;
  reliabilityPanel.dataset.state = result?.status ?? 'waiting';
  reliabilityStatus.textContent = label;
  reliabilityReasons.textContent = reasons;
}

function showPoints(frame?: PoseFrame) {
  for (const { id, columns } of rows) {
    const point = frame?.landmarks[id];
    const values = [point?.x, point?.y, point?.z, point?.visibility];
    columns.forEach((column, index) => { column.textContent = values[index]?.toFixed(3) ?? '—'; });
  }
}

function draw(frame?: PoseFrame) {
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  if (!frame?.landmarks.length) return;
  // This cutoff affects only the overlay. Downstream receives the original 33-point frame.
  const points = frame.landmarks.map((point) => (point.visibility ?? 0) >= .5 ? point : undefined);
  const unit = Math.min(width, height) / 480;
  context.lineWidth = 4 * unit;
  context.lineCap = 'round';
  context.strokeStyle = '#85f6da';
  for (const [from, to] of connections) {
    const a = points[from];
    const b = points[to];
    if (!a || !b) continue;
    context.beginPath();
    context.moveTo(a.x * width, a.y * height);
    context.lineTo(b.x * width, b.y * height);
    context.stroke();
  }
  for (const [id] of joints) {
    const point = points[id];
    if (!point) continue;
    context.beginPath();
    context.arc(point.x * width, point.y * height, 6 * unit, 0, Math.PI * 2);
    context.fillStyle = id % 2 ? '#65efc7' : '#ffba80';
    context.fill();
  }
}

function stop(message = '摄像头已关闭') {
  const current = session;
  session = undefined;
  current?.cancelFrame?.();
  stopCamera(current?.stream);
  video.pause();
  video.srcObject = null;
  current?.detector.dispose();
  current?.evaluator.reset();
  current?.analyzer.reset();
  showReliability();
  showMotion();
  draw();
  showPoints();
  start.textContent = '开启摄像头';
  select.disabled = false;
  motionSide.disabled = false;
  status.textContent = message;
}

function scheduleFrame(current: Session) {
  const onFrame = (now: number) => processFrame(current, now);
  if (typeof video.requestVideoFrameCallback === 'function') {
    const id = video.requestVideoFrameCallback(onFrame);
    current.cancelFrame = () => video.cancelVideoFrameCallback(id);
  } else {
    const id = requestAnimationFrame(onFrame);
    current.cancelFrame = () => cancelAnimationFrame(id);
  }
}

function processFrame(current: Session, now: number) {
  if (session !== current) return;
  try {
    const frame = current.detector.detect(video, now);
    if (frame) {
      // null means no new inference: skip it. Empty landmarks are a processed, invalid frame.
      const reliability = current.evaluator.evaluate(frame);
      showReliability(reliability);
      showMotion(current.analyzer.update(frame, reliability), reliability);
      if (canvas.width !== frame.imageWidth || canvas.height !== frame.imageHeight) {
        canvas.width = frame.imageWidth;
        canvas.height = frame.imageHeight;
        stage.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
      }
      const tracked = frame.landmarks.length === 33;
      if (tracked) {
        if (!current.tracking && current.withPose > 0) current.recovered++;
        current.withPose++;
        const left = frame.landmarks[15];
        const right = frame.landmarks[16];
        if ((left.visibility ?? 0) < .5 || (right.visibility ?? 0) < .5) current.wristLow++;
        else {
          const distance = Math.hypot(left.x - right.x, (left.y - right.y) * frame.imageHeight / frame.imageWidth);
          current.minWristDistance = Math.min(current.minWristDistance, distance);
          current.maxWristDistance = Math.max(current.maxWristDistance, distance);
        }
      } else {
        current.withoutPose++;
      }
      if (tracked !== current.tracking || current.total === 0) {
        status.textContent = tracked ? '正在追踪 33 点' : '未检测到姿态';
        if (!tracked) showPoints();
      }
      current.tracking = tracked;
      current.total++;
      current.frames++;
      draw(frame);
      const elapsed = now - current.refreshAt;
      if (elapsed >= 500) {
        const fps = (current.frames * 1000 / elapsed).toFixed(1);
        const camera = current.stream?.getVideoTracks()[0].label ?? '摄像头';
        metrics.textContent = `${current.model.toUpperCase()} · ${assets.modelVersion} · ${fps} 推理 FPS · ${frame.imageWidth} × ${frame.imageHeight} · ${camera} · 第 ${current.total} 帧 / ${Math.round(frame.timestampMs)} ms`;
        const wristRange = Number.isFinite(current.minWristDistance)
          ? `${current.minWristDistance.toFixed(2)}–${current.maxWristDistance.toFixed(2)}` : '—';
        checks.textContent = `有姿态 ${current.withPose} 帧 · 无姿态 ${current.withoutPose} 帧 · 恢复 ${current.recovered} 次 · 腕部低可见度 ${current.wristLow} 帧 · 双腕图像距离 ${wristRange}`;
        showPoints(frame);
        current.refreshAt = now;
        current.frames = 0;
      }
    }
    scheduleFrame(current);
  } catch (error) {
    console.error(error);
    stop('姿态识别中断，请重新开启。');
  }
}

function cameraMessage(error: unknown) {
  if (!(error instanceof Error)) return '摄像头启动失败。';
  switch (error.name) {
    case 'NotAllowedError': return '摄像头授权被拒绝，请允许浏览器和本页面使用摄像头。';
    case 'NotFoundError': return '找不到摄像头。';
    case 'NotReadableError': return '摄像头无法读取，请检查设备是否正在被其他应用使用。';
    default: return error.message;
  }
}

async function open() {
  const model = select.value === 'lite' ? 'lite' : 'full';
  const side: MotionSide = motionSide.value === 'right' ? 'right' : 'left';
  const indices = side === 'left' ? [11, 13, 15, 23] : [12, 14, 16, 24];
  const current: Session = {
    evaluator: createReliabilityEvaluator({ requiredLandmarkIndices: indices }),
    analyzer: createMotionAnalyzer({ side }),
    detector: createPoseDetector(model), model, refreshAt: 0, frames: 0, total: 0,
    withPose: 0, withoutPose: 0, wristLow: 0, recovered: 0, tracking: false,
    minWristDistance: Infinity, maxWristDistance: 0,
  };
  session = current;
  showReliability();
  showMotion();
  start.textContent = '关闭摄像头';
  select.disabled = true;
  motionSide.disabled = true;
  metrics.textContent = `MediaPipe Tasks Vision ${assets.visionVersion} · ${model.toUpperCase()}`;
  checks.textContent = '—';
  try {
    status.textContent = '等待摄像头授权…';
    const stream = await openFrontCamera();
    if (session !== current) {
      stopCamera(stream);
      return;
    }
    current.stream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (session === current) stop('摄像头已断开。');
    }, { once: true });
    video.srcObject = stream;
    await video.play();
    if (session !== current) return;
    status.textContent = '正在加载姿态模型…';
    await current.detector.initialize();
    if (session !== current) return;
    current.refreshAt = performance.now();
    status.textContent = '等待第一帧…';
    scheduleFrame(current);
  } catch (error) {
    if (session === current) {
      console.error(error);
      stop(cameraMessage(error));
    }
  }
}

function applyMirror() {
  stage.classList.toggle('mirror', mirror.checked);
}

showPoints();
showReliability();
showMotion();
applyMirror();
mirror.addEventListener('change', applyMirror);
start.addEventListener('click', () => { if (session) stop(); else void open(); });
window.addEventListener('pagehide', () => { if (session) stop(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && session) stop('预览已暂停，返回后可重新开启摄像头。');
});
