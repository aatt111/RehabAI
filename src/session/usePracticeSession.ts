import { startFrameLoop } from '../pose/frameLoop';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPracticeTracker, type PracticeSample } from './raiseTracking';
import { createDiagnostics } from './diagnostics';
import { framing, instruction } from '../pose/framing';
import { createDisplayFilter } from '../pose/display';
import { createOverlay } from '../pose/anatomy/overlay';
import { silhouette } from '../pose/anatomy/matte';
import type { Settings, LiveMetrics } from '../pose/anatomy/geometry';
import { createPoseDetector, type PoseModel } from '../pose';
import { openFrontCamera, stopCamera } from '../pose/camera';
import type { CameraOptions } from '../pose/captureOptions';
import { observeArm } from '../pose/preview/observations';
import { createSessionRecorder } from '../analysis/recorder';
import { resolveAngleTarget } from '../analysis/angleTarget';
import type { AngleTarget } from '../analysis/types';
import { createLiveAngleFeedback, type LiveAngleFeedback } from '../analysis/liveAngleFeedback';
import { createSessionRepository } from '../storage';
import type { ExerciseConfig, SessionSummary } from '../types';

type Mode = 'idle' | 'opening' | 'running' | 'paused' | 'saving';

interface Reading extends PracticeSample {
  angleFeedback?: LiveAngleFeedback;
  observations: string[];
  visual: LiveMetrics;
  hasMask: boolean;
  hasSegments: boolean;
  positionHint?: string;
}

function newTotals(angleTarget: AngleTarget) {
  return {
    angleTarget,
    startedAt: '',
    durationMs: 0,
    count: 0,
    frames: 0,
    reliable: 0,
    interrupted: 0,
    hasMotionData: false,
    recorder: createSessionRecorder(),
  };
}

function failureMessage(error: unknown) {
  if (!(error instanceof Error)) return '启动失败，请检查摄像头和模型资源。';
  if (error.name === 'NotAllowedError') return '摄像头权限被拒绝。请在浏览器设置中允许本页面访问摄像头。';
  if (error.name === 'NotFoundError') return '没有检测到摄像头设备。';
  if (error.name === 'NotReadableError') return '摄像头正被其他应用占用，或设备暂时无法读取。';
  return error.message;
}

export function usePracticeSession(
  exercise: ExerciseConfig,
  model: PoseModel,
  view: { current: { settings: Settings; mirror: boolean } },
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [camera, setCamera] = useState<CameraOptions>({ lens: 'user', preset: 'hd' });
  const [trial, setTrial] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [metrics, setMetrics] = useState(createDiagnostics);
  const trialControl = useRef<(() => void) | undefined>(undefined);
  const [angleTarget] = useState(() => resolveAngleTarget(exercise.guidanceTargetDeg));
  const totals = useRef(newTotals(angleTarget));
  const release = useRef<(() => void) | null>(null);
  const saving = useRef(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [message, setMessage] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [count, setCount] = useState(0);
  const [reading, setReading] = useState<Reading | null>(null);

  const resumeToken = useRef(0);
  const pause = useCallback((reason = '') => {
    resumeToken.current++;
    release.current?.();
    setSeconds(Math.floor(totals.current.durationMs / 1000));
    setMode(totals.current.startedAt ? 'paused' : 'idle');
    setReading(null);
    setMessage(reason);
  }, []);

  const canResume = useEffectEvent(() => mode === 'running');
  const resume = useEffectEvent(() => {
    if (mode === 'paused' || mode === 'idle') void start();
  });
  useEffect(() => {
    let pending = false,
      mounted = true;
    function hide() {
      if (!release.current) return;
      pending = canResume();
      pause('页面已切到后台，摄像头已关闭。');
    }
    async function visibilityChanged() {
      if (document.hidden) return hide();
      if (!pending) return;
      pending = false;
      // Never prompt for camera access or undo a manual pause on return.
      const token = resumeToken.current;
      try {
        const permission = await navigator.permissions?.query({ name: 'camera' as PermissionName });
        if (mounted && permission?.state === 'granted' && !document.hidden && token === resumeToken.current)
          resume();
      } catch {
        // Browsers without camera permission queries keep the manual resume button.
      }
    }
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', visibilityChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      mounted = false;
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', visibilityChanged);
      document.removeEventListener('visibilitychange', visibilityChanged);
      release.current?.();
    };
  }, [pause]);

  async function start() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || release.current || saving.current) return;

    resumeToken.current++;
    setMode('opening');
    setMessage('请允许浏览器使用摄像头');
    const stats = totals.current;
    let previousCount = stats.count;
    let averageCost = 0;
    let maskLimit = 384;
    const matte = silhouette();
    let overlay = createOverlay(canvas, matte, video);
    const detector = createPoseDetector(model);
    detector.useSegmentation?.((t, mask) => {
      if (view.current.settings.muscles || view.current.settings.deep) matte.update(t, mask, maskLimit);
    });
    let interrupted = false;
    const listeners = new AbortController();

    let tracker = createPracticeTracker(exercise.requiredLandmarkIndices, trial && !stats.startedAt);
    let liveAngles = createLiveAngleFeedback(stats.angleTarget);
    trialControl.current = tracker.skipTrial;
    let display = createDisplayFilter();
    const diagnostics = createDiagnostics();
    setMetrics(diagnostics);
    let lastRender = -Infinity;
    let lastKey = '';
    let stream: MediaStream | undefined;
    let cancelFrame: (() => void) | undefined;
    let clock: number | undefined;
    let segmentStart: number | undefined;
    let stopped = false;

    function endSegment() {
      if (segmentStart !== undefined) {
        stats.durationMs += performance.now() - segmentStart;
        stats.recorder.endSegment(stats.durationMs);
        segmentStart = undefined;
      }
    }

    release.current = () => {
      trialControl.current = undefined;
      stopped = true;
      release.current = null;
      cancelFrame?.();
      window.clearInterval(clock);
      endSegment();
      stopCamera(stream);
      video.pause();
      video.srcObject = null;
      canvas.width = 0;
      listeners.abort();
      diagnostics.interrupted('摄像头已关闭');
      matte.dispose();
      detector.dispose();
    };

    try {
      const acquired = await openFrontCamera(camera);
      if (stopped) {
        stopCamera(acquired);
        return;
      }
      stream = acquired;
      diagnostics.connect(stream.getVideoTracks()[0]);
      void navigator.mediaDevices
        ?.enumerateDevices?.()
        .then((list) => {
          if (!stopped) setDevices(list.filter((device) => device.kind === 'videoinput' && device.deviceId));
        })
        .catch(() => {
          /* Device labels are optional. */
        });
      stream.getVideoTracks()[0]?.addEventListener(
        'ended',
        () => {
          if (!stopped) pause('摄像头已断开，请检查设备后继续。');
        },
        { once: true, signal: listeners.signal },
      );
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      setMessage('正在加载姿态模型…');
      await detector.initialize();
      if (stopped) return;

      diagnostics.ready(performance.now());
      clock = window.setInterval(() => {
        if (segmentStart !== undefined)
          setSeconds(Math.floor((stats.durationMs + performance.now() - segmentStart) / 1000));
      }, 250);
      setMessage('');
      setMode('running');
      cancelFrame = startFrameLoop(video, detector, {
        interrupted(reason) {
          interrupted = true;
          diagnostics.interrupted(reason);
          canvas.width = 0;
          setReading(null);
          setMessage('正在恢复识别，请保持上半身入画');
        },
        restored() {
          diagnostics.restored();
          // Never connect a partial repetition or a trail across detector lifetimes.
          endSegment();
          previousCount = stats.count;
          tracker = createPracticeTracker(exercise.requiredLandmarkIndices, trial && !stats.startedAt);
          trialControl.current = tracker.skipTrial;
          liveAngles = createLiveAngleFeedback(stats.angleTarget);
          display = createDisplayFilter();
          overlay = createOverlay(canvas, matte, video);
          lastRender = -Infinity;
        },
        failed: pause,
        frame(frame, latency, presented) {
          if (interrupted) {
            interrupted = false;
            setMessage('');
          }
          const now = frame.timestampMs;
          const begin = performance.now() - latency;
          const sample = tracker.update(frame);
          const { reliability, motion, calibrated } = sample;

          if (calibrated) {
            if (segmentStart === undefined) {
              stats.startedAt ||= new Date().toISOString();
              segmentStart = performance.now();
            }
            stats.frames++;
            if (reliability.status === 'reliable') stats.reliable++;
            if (motion.valid && sample.state !== 'LOST') stats.hasMotionData = true;
            if (sample.cancelled) stats.interrupted++;
            stats.count = previousCount + motion.repCount;
            stats.recorder.push(frame.timestampMs, motion, reliability.status, stats.count, sample.cancelled);
          } else if (sample.guide === 'steady' && !sample.trial) {
            stats.recorder.prime(frame.timestampMs, motion, reliability.status);
          }
          // Only the visual path accepts partial evidence. The tracker above sees the original frame.
          const hidden = [15, 16].filter((_, i) => sample.suppressWrist[i]);
          const { settings, mirror } = view.current;
          const visual = overlay.draw(
            frame,
            display(frame, hidden),
            hidden,
            settings,
            mirror,
            motion.stage,
            motion.repCount,
          );
          const hasMask = matte.current(now);
          const hasSegments = visual.layers.segments > 0;
          diagnostics.record(frame, sample, latency, { layers: visual.layers, settings, hasMask, presented });
          averageCost = 0.94 * averageCost + 0.06 * (performance.now() - begin);
          if (averageCost > 42) maskLimit = 240;
          else if (averageCost < 32) maskLimit = 384;
          const canShowAngles =
            calibrated &&
            !sample.guide &&
            !sample.trial &&
            !motion.outOfSync &&
            motion.valid &&
            sample.angleQuality.status === 'reliable' &&
            (sample.state === 'TRACKING' || sample.state === 'DEGRADED');
          const angleFeedback = liveAngles(
            canShowAngles
              ? {
                  stage: motion.stage,
                  timeMs: frame.timestampMs,
                  left: motion.leftAngleDeg,
                  right: motion.rightAngleDeg,
                }
              : undefined,
          );
          const key = [
            Boolean(angleFeedback),
            angleFeedback?.instruction,
            motion.stage,
            motion.repCount,
            motion.waitingFor,
            sample.guide,
            sample.hint,
            hasSegments,
            hasMask,
          ].join('/');
          if (now - lastRender >= (averageCost > 42 ? 180 : 100) || key !== lastKey) {
            lastRender = now;
            lastKey = key;
            setCount(stats.count);
            const observations = (['left', 'right'] as const).flatMap((side, i) =>
              sample.suppressWrist[i] || !motion.valid
                ? []
                : (observeArm(frame, sample.armQuality[i], side) ?? []).map(
                    (text) => (side === 'left' ? '左臂 · ' : '右臂 · ') + text,
                  ),
            );
            const position = sample.state === 'LOST' ? framing(frame) : 'ready';
            setReading({
              positionHint: position === 'ready' ? undefined : instruction(position, mirror),
              ...sample,
              angleFeedback,
              observations,
              visual: { ...visual, series: visual.series.slice() },
              hasMask,
              hasSegments,
            });
          }
          return hasSegments;
        },
      });
    } catch (error) {
      if (!stopped) pause(failureMessage(error));
    }
  }

  async function finish() {
    if (saving.current) return;
    resumeToken.current++;
    if (!totals.current.startedAt) {
      pause();
      return;
    }
    release.current?.();
    setReading(null);
    const stats = totals.current;
    if (!stats.hasMotionData) {
      totals.current = newTotals(angleTarget);
      setSeconds(0);
      setMode('idle');
      setMessage('未识别到可分析的姿态，本次未保存。请调整站位后重试。');
      return;
    }

    saving.current = true;
    setMode('saving');
    try {
      const summary: SessionSummary = {
        id: crypto.randomUUID(),
        exerciseId: exercise.id,
        startedAt: stats.startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Math.round(stats.durationMs),
        validRepCount: stats.count,
        unevaluableRepCount: stats.interrupted,
        reliableFrameRatio: stats.reliable / stats.frames,
        source: 'live',
        analysis: { ...stats.recorder.report(), angleTarget: stats.angleTarget },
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

  return {
    angleTarget,
    skipTrial: () => trialControl.current?.(),
    camera,
    setCamera,
    devices,
    trial,
    setTrial,
    metrics,
    videoRef,
    canvasRef,
    mode,
    seconds,
    count,
    reading,
    message,
    start,
    pause,
    finish,
  };
}
