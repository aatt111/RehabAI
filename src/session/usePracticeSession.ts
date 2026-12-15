import { useCallback, useEffect, useRef, useState } from 'react';
import { createPracticeTracker, type PracticeSample } from './raiseTracking';
import { createDiagnostics } from './diagnostics';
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
import { createLiveCoach, type CoachNotice, type CoachPrompt } from '../coaching/live';
import { createSessionRepository } from '../storage';
import type { ExerciseConfig, SessionSummary } from '../types';

type Mode = 'idle' | 'opening' | 'running' | 'paused' | 'saving';

interface Reading extends PracticeSample {
  angleFeedback?: LiveAngleFeedback;
  observations: string[];
  visual: LiveMetrics;
  hasMask: boolean;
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

function failureNotice(error: unknown): CoachNotice {
  if (error instanceof Error) {
    if (error.name === 'NotAllowedError') return 'cameraPermission';
    if (error.name === 'NotFoundError') return 'cameraMissing';
    if (error.name === 'NotReadableError') return 'cameraBusy';
  }
  return 'startupFailed';
}

export function usePracticeSession(
  exercise: ExerciseConfig,
  model: PoseModel,
  view: { current: { settings: Settings; mirror: boolean } },
  targetCount?: number,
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
  const [notice, setNotice] = useState<CoachNotice>();
  const [liveCoach, setLiveCoach] = useState<CoachPrompt>();
  const [seconds, setSeconds] = useState(0);
  const [count, setCount] = useState(0);
  const [reading, setReading] = useState<Reading | null>(null);

  const pause = useCallback((reason?: CoachNotice) => {
    release.current?.();
    setSeconds(Math.floor(totals.current.durationMs / 1000));
    setMode(totals.current.startedAt ? 'paused' : 'idle');
    setReading(null);
    setLiveCoach(undefined);
    setNotice(reason);
  }, []);

  useEffect(() => {
    function hide() {
      if (release.current) pause('background');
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
    setNotice(undefined);
    setLiveCoach(undefined);
    const stats = totals.current;
    const previousCount = stats.count;
    const coach = createLiveCoach(previousCount, targetCount);
    let averageCost = 0;
    let maskLimit = 384;
    const matte = silhouette();
    const overlay = createOverlay(canvas, matte, video);
    const detector = createPoseDetector(model);
    detector.useSegmentation?.((t, mask) => {
      if (view.current.settings.muscles || view.current.settings.deep) matte.update(t, mask, maskLimit);
    });
    let watchdog: number | undefined;
    let previousFrame = performance.now();

    const tracker = createPracticeTracker(exercise.requiredLandmarkIndices, trial && !stats.startedAt);
    const liveAngles = createLiveAngleFeedback(stats.angleTarget);
    trialControl.current = tracker.skipTrial;
    const display = createDisplayFilter();
    const diagnostics = createDiagnostics();
    setMetrics(diagnostics);
    let lastRender = -Infinity;
    let lastKey = '';
    let lastMediaTime: number | undefined;
    let stream: MediaStream | undefined;
    let cancelFrame: (() => void) | undefined;
    let clock: number | undefined;
    let segmentStart: number | undefined;
    let stopped = false;

    release.current = () => {
      trialControl.current = undefined;
      stopped = true;
      release.current = null;
      cancelFrame?.();
      window.clearInterval(clock);
      if (segmentStart !== undefined) {
        stats.durationMs += performance.now() - segmentStart;
        stats.recorder.endSegment(stats.durationMs);
      }
      stopCamera(stream);
      video.pause();
      video.srcObject = null;
      canvas.width = 0;
      window.clearInterval(watchdog);
      matte.dispose();
      detector.dispose();
    };

    function onFrame(now: number, metadata?: VideoFrameCallbackMetadata) {
      if (stopped || !video || !canvas) return;
      try {
        // Register the next callback only when the current inference has completed.
        const time = metadata?.mediaTime;
        const begin = performance.now();
        const frame = time !== undefined && time === lastMediaTime ? null : detector.detect(video, now);
        if (frame) {
          lastMediaTime = time;
          const latency = performance.now() - begin;
          const sample = tracker.update(frame);
          const { reliability, motion, calibrated } = sample;
          diagnostics.record(frame, sample, latency);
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
          previousFrame = performance.now();
          const hidden = [15, 16].filter(
            (_, i) => sample.armQuality[i].status !== 'reliable' || sample.suppressWrist[i],
          );
          const { settings, mirror } = view.current;
          const skip =
            sample.angleQuality.status !== 'reliable' ||
            sample.state === 'TEMPORARILY_LOST' ||
            sample.state === 'RECOVERING' ||
            (sample.state === 'LOST' && !motion.valid);
          const raw = skip ? { ...frame, landmarks: [] } : frame;
          const visual = overlay.draw(
            raw,
            display(raw),
            hidden,
            settings,
            mirror,
            motion.stage,
            motion.repCount,
          );
          averageCost = 0.94 * averageCost + 0.06 * (performance.now() - begin);
          if (averageCost > 42) maskLimit = 240;
          else if (averageCost < 32) maskLimit = 384;
          const canShowAngles = calibrated && !sample.guide && !sample.trial && !motion.outOfSync &&
            motion.valid && sample.angleQuality.status === 'reliable' &&
            (sample.state === 'TRACKING' || sample.state === 'DEGRADED');
          const angleFeedback = liveAngles(canShowAngles ? {
            stage: motion.stage, timeMs: frame.timestampMs,
            left: motion.leftAngleDeg, right: motion.rightAngleDeg,
          } : undefined);
          const prompt = coach.update({
            now, state: sample.state, guide: sample.guide, present: frame.landmarks.length > 0,
            motion, wrist: sample.suppressWrist, angleCue: angleFeedback?.instruction, count: stats.count,
            guidanceRemaining: stats.angleTarget.source === 'guidance' && angleFeedback?.remaining?.some(value => value > 0),
          });
          const key = [motion.stage, motion.repCount, motion.waitingFor, sample.guide, sample.state,
            Boolean(angleFeedback), prompt.id, prompt.text].join('/');
          if (now - lastRender >= (averageCost > 42 ? 180 : 100) || key !== lastKey) {
            lastRender = now;
            lastKey = key;
            setCount(stats.count);
            setLiveCoach(prompt);
            const observations = (['left', 'right'] as const).flatMap((side, i) =>
              sample.suppressWrist[i] || !motion.valid
                ? []
                : (observeArm(frame, sample.armQuality[i], side) ?? []).map(
                    (text) => (side === 'left' ? '左臂 · ' : '右臂 · ') + text,
                  ),
            );
            setReading({
              ...sample,
              angleFeedback,
              observations,
              visual: { ...visual, series: visual.series.slice() },
              hasMask: matte.current(frame.timestampMs),
            });
          }
        }
        if (typeof video.requestVideoFrameCallback === 'function') {
          const id = video.requestVideoFrameCallback(onFrame);
          cancelFrame = () => video.cancelVideoFrameCallback(id);
        } else {
          const id = requestAnimationFrame(onFrame);
          cancelFrame = () => cancelAnimationFrame(id);
        }
      } catch {
        pause('interrupted');
      }
    }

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
          if (!stopped) pause('disconnected');
        },
        { once: true },
      );
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      await detector.initialize();
      if (stopped) return;

      const startTime = performance.now();
      clock = window.setInterval(() => {
        if (segmentStart !== undefined)
          setSeconds(Math.floor((stats.durationMs + performance.now() - segmentStart) / 1000));
      }, 250);
      setMode('running');
      watchdog = window.setInterval(() => {
        if (performance.now() - previousFrame > 450) {
          if (canvas.width) canvas.width = 0;
          setReading(null);
          setLiveCoach(coach.interrupt(performance.now()));
        }
      }, 200);
      onFrame(startTime);
    } catch (error) {
      if (!stopped) pause(failureNotice(error));
    }
  }

  async function finish() {
    if (saving.current) return;
    if (!totals.current.startedAt) {
      pause('noData');
      return;
    }
    release.current?.();
    setReading(null);
    setLiveCoach(undefined);
    setNotice(undefined);
    const stats = totals.current;
    if (!stats.hasMotionData) {
      totals.current = newTotals(angleTarget);
      setSeconds(0);
      setMode('idle');
      setNotice('noData');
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
      setNotice('saveFailed');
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
    notice,
    liveCoach,
    start,
    pause,
    finish,
  };
}
