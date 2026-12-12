import { useCallback, useEffect, useRef, useState } from 'react';
import { createBilateralAnalyzer, type BilateralResult } from '../motion';
import { createPoseDetector, type PoseModel } from '../pose';
import { openFrontCamera, stopCamera } from '../pose/camera';
import { observeArm } from '../pose/preview/observations';
import { createReliabilityEvaluator } from '../reliability';
import { createSessionRepository } from '../storage';
import type { ExerciseConfig, MotionStage, PoseFrame, ReliabilityResult, SessionSummary } from '../types';
import { evaluateFrame } from './index';

type Mode = 'idle' | 'opening' | 'running' | 'paused' | 'saving';

interface Reading {
  motion: BilateralResult;
  reliability: ReliabilityResult;
  observations: string[];
}

function newTotals() {
  return {
    startedAt: '', durationMs: 0, count: 0, frames: 0, reliable: 0,
    interrupted: 0, hasMotionData: false,
  };
}

const links: Array<[number, number]> = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24]];

function paint(canvas: HTMLCanvasElement, frame: PoseFrame | null) {
  const context = canvas.getContext('2d');
  if (!context) return;
  if (frame && (canvas.width !== frame.imageWidth || canvas.height !== frame.imageHeight)) {
    canvas.width = frame.imageWidth;
    canvas.height = frame.imageHeight;
  }
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (!frame?.landmarks.length) return;
  context.save();
  // CSS mirrors the video and overlay together.
  context.lineWidth = Math.max(3, canvas.width / 280);
  context.lineCap = 'round';
  context.strokeStyle = '#62e3c2';
  for (const [from, to] of links) {
    const a = frame.landmarks[from];
    const b = frame.landmarks[to];
    if ((a?.visibility ?? 0) < .35 || (b?.visibility ?? 0) < .35) continue;
    context.beginPath();
    context.moveTo(a.x * canvas.width, a.y * canvas.height);
    context.lineTo(b.x * canvas.width, b.y * canvas.height);
    context.stroke();
  }
  for (const index of [11, 12, 13, 14, 15, 16, 23, 24]) {
    const point = frame.landmarks[index];
    if ((point?.visibility ?? 0) < .35) continue;
    context.beginPath();
    context.arc(point.x * canvas.width, point.y * canvas.height, Math.max(5, canvas.width / 180), 0, Math.PI * 2);
    context.fillStyle = index % 2 ? '#5be6c0' : '#ffb87d';
    context.fill();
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

export function usePracticeSession(exercise: ExerciseConfig, model: PoseModel) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const totals = useRef(newTotals());
  const release = useRef<(() => void) | null>(null);
  const saving = useRef(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [message, setMessage] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [count, setCount] = useState(0);
  const [reading, setReading] = useState<Reading | null>(null);

  const pause = useCallback((reason = '') => {
    release.current?.();
    setSeconds(Math.floor(totals.current.durationMs / 1000));
    setMode(totals.current.startedAt ? 'paused' : 'idle');
    setReading(null);
    setMessage(reason);
  }, []);

  useEffect(() => {
    function hide() {
      if (release.current) pause('页面已切到后台，摄像头已关闭。');
    }
    function visibilityChanged() {
      if (document.hidden) hide();
    }
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', visibilityChanged);
      release.current?.();
    };
  }, [pause]);

  async function start() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || release.current || saving.current) return;

    setMode('opening');
    setMessage('请允许浏览器使用摄像头');
    const stats = totals.current;
    const previousCount = stats.count;
    const detector = createPoseDetector(model);
    const evaluator = createReliabilityEvaluator(exercise.requiredLandmarkIndices);
    // A new segment must confirm the starting pose again, even after a short pause.
    const analyzer = createBilateralAnalyzer();
    let lastStage: MotionStage = 'unknown';
    let stream: MediaStream | undefined;
    let cancelFrame: (() => void) | undefined;
    let clock: number | undefined;
    let segmentStart: number | undefined;
    let stopped = false;

    release.current = () => {
      stopped = true;
      release.current = null;
      cancelFrame?.();
      window.clearInterval(clock);
      if (segmentStart !== undefined) stats.durationMs += performance.now() - segmentStart;
      stopCamera(stream);
      video.pause();
      video.srcObject = null;
      canvas.width = 0;
      detector.dispose();
    };

    function onFrame(now: number) {
      if (stopped || !video || !canvas) return;
      try {
        const frame = detector.detect(video, now);
        if (frame) {
          const { reliability, motion } = evaluateFrame(frame, evaluator, analyzer);
          stats.frames++;
          if (reliability.status === 'reliable') stats.reliable++;
          if (motion.valid) stats.hasMotionData = true;
          if (!motion.valid && ['raising', 'holding', 'returning'].includes(lastStage)) {
            stats.interrupted++;
          }
          lastStage = motion.stage;
          stats.count = previousCount + motion.repCount;
          setCount(stats.count);
          const observations = (['left', 'right'] as const).flatMap(side =>
            (observeArm(frame, reliability, side) ?? []).map(text => (side === 'left' ? '左臂 · ' : '右臂 · ') + text));
          setReading({ motion, reliability, observations });
          paint(canvas, frame);
        }
        if (typeof video.requestVideoFrameCallback === 'function') {
          const id = video.requestVideoFrameCallback(onFrame);
          cancelFrame = () => video.cancelVideoFrameCallback(id);
        } else {
          const id = requestAnimationFrame(onFrame);
          cancelFrame = () => cancelAnimationFrame(id);
        }
      } catch {
        pause('姿态识别中断，请重新连接摄像头。');
      }
    }

    try {
      const acquired = await openFrontCamera();
      if (stopped) {
        stopCamera(acquired);
        return;
      }
      stream = acquired;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (!stopped) pause('摄像头已断开，请检查设备后继续。');
      }, { once: true });
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      setMessage('正在加载姿态模型…');
      await detector.initialize();
      if (stopped) return;

      stats.startedAt ||= new Date().toISOString();
      const startTime = performance.now();
      segmentStart = startTime;
      clock = window.setInterval(() => {
        setSeconds(Math.floor((stats.durationMs + performance.now() - startTime) / 1000));
      }, 250);
      setMessage('');
      setMode('running');
      onFrame(startTime);
    } catch (error) {
      if (!stopped) pause(failureMessage(error));
    }
  }

  async function finish() {
    if (saving.current || !totals.current.startedAt) return;
    release.current?.();
    setReading(null);
    const stats = totals.current;
    if (!stats.hasMotionData) {
      totals.current = newTotals();
      setSeconds(0);
      setMode('idle');
      setMessage('未识别到可分析的姿态，本次未保存。请调整站位后重试。');
      return;
    }

    saving.current = true;
    setMode('saving');
    try {
      const summary: SessionSummary = {
        id: crypto.randomUUID(), exerciseId: exercise.id, startedAt: stats.startedAt,
        endedAt: new Date().toISOString(), durationMs: Math.round(stats.durationMs),
        validRepCount: stats.count, unevaluableRepCount: stats.interrupted,
        reliableFrameRatio: stats.reliable / stats.frames, source: 'live',
      };
      await createSessionRepository().save(summary);
      return summary.id;
    } catch {
      setMode('paused');
      setMessage('本地保存失败，请检查存储空间，再点结束练习重试。');
    } finally {
      saving.current = false;
    }
  }

  return { videoRef, canvasRef, mode, seconds, count, reading, message, start, pause, finish };
}
