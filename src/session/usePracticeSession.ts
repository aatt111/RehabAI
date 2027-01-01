import { startFrameLoop } from '../pose/frameLoop';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { PracticeSample } from './tracking';
import { profileFor } from '../config/profiles';
import { createDiagnostics } from './diagnostics';
import { framing } from '../pose/framing';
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
  hasSegments: boolean;
}

function newTotals(angleTarget: AngleTarget, exercise: ExerciseConfig) {
  return {
    angleTarget,
    startedAt: '',
    durationMs: 0,
    count: 0,
    frames: 0,
    reliable: 0,
    interrupted: 0,
    hasMotionData: false,
    recorder: createSessionRecorder(exercise.metric, exercise.metric === 'elbow-flexion' ? profileFor(exercise).zones.ready : undefined),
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
  const profile = profileFor(exercise);
  const pulling = exercise.metric === 'elbow-flexion';
  const makeDiagnostics = () => createDiagnostics(profile.labels, pulling ? '上方起点校准' : undefined);
  const [metrics, setMetrics] = useState(makeDiagnostics);
  const trialControl = useRef<(() => void) | undefined>(undefined);
  const [angleTarget] = useState(() => resolveAngleTarget(exercise.guidanceTargetDeg, profile.zones.target));
  const totals = useRef(newTotals(angleTarget, exercise));
  const release = useRef<(() => void) | null>(null);
  const saving = useRef(false);
  const [mode, setMode] = useState<Mode>('idle');
  const [notice, setNotice] = useState<CoachNotice>();
  const [liveCoach, setLiveCoach] = useState<CoachPrompt>();
  const [seconds, setSeconds] = useState(0);
  const [count, setCount] = useState(0);
  const [reading, setReading] = useState<Reading | null>(null);

  const resumeToken = useRef(0);
  const pause = useCallback((reason?: CoachNotice) => {
    resumeToken.current++;
    release.current?.();
    setSeconds(Math.floor(totals.current.durationMs / 1000));
    setMode(totals.current.startedAt ? 'paused' : 'idle');
    setReading(null);
    setLiveCoach(undefined);
    setNotice(reason);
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
      pause('background');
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
    setNotice(undefined);
    setLiveCoach(undefined);
    const stats = totals.current;
    let previousCount = stats.count;
    const coach = createLiveCoach(previousCount, targetCount, profile.coach);
    let averageCost = 0;
    let maskLimit = 384;
    const matte = silhouette();
    let overlay = createOverlay(canvas, matte, video, exercise.metric);
    const detector = createPoseDetector(model);
    detector.useSegmentation?.((t, mask) => {
      if (view.current.settings.muscles || view.current.settings.deep) matte.update(t, mask, maskLimit);
    });
    const listeners = new AbortController();

    let tracker = profile.tracker(exercise.requiredLandmarkIndices, trial && !stats.startedAt);
    let liveAngles = createLiveAngleFeedback(stats.angleTarget, !pulling);
    trialControl.current = tracker.skipTrial;
    let display = createDisplayFilter();
    const diagnostics = makeDiagnostics();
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
          if (!stopped) pause('disconnected');
        },
        { once: true, signal: listeners.signal },
      );
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      await detector.initialize();
      if (stopped) return;

      diagnostics.ready(performance.now());
      clock = window.setInterval(() => {
        if (segmentStart !== undefined)
          setSeconds(Math.floor((stats.durationMs + performance.now() - segmentStart) / 1000));
      }, 250);
      setMode('running');
      cancelFrame = startFrameLoop(video, detector, {
        interrupted(reason) {
          diagnostics.interrupted(reason);
          canvas.width = 0;
          setReading(null);
          setLiveCoach(coach.interrupt(performance.now()));
        },
        restored() {
          diagnostics.restored();
          // Never connect a partial repetition or a trail across detector lifetimes.
          endSegment();
          previousCount = stats.count;
          tracker = profile.tracker(exercise.requiredLandmarkIndices, trial && !stats.startedAt);
          trialControl.current = tracker.skipTrial;
          liveAngles = createLiveAngleFeedback(stats.angleTarget, !pulling);
          display = createDisplayFilter();
          overlay = createOverlay(canvas, matte, video, exercise.metric);
          lastRender = -Infinity;
        },
        failed(reason) {
          pause('interrupted');
          diagnostics.interrupted(reason);
        },
        frame(frame, latency, presented) {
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
            stats.recorder.push(frame.timestampMs, motion, reliability.status, stats.count, sample.cancelled,
              sample.cancelled || (!frame.landmarks.length ? '未检测到人体关键点' : sample.suppressWrist.some(Boolean)
                ? (sample.suppressWrist.every(Boolean) ? '双侧' : sample.suppressWrist[0] ? '左' : '右') + '手腕不清晰'
                : sample.angleQuality.reasons[0] || reliability.reasons[0]));
          } else if (sample.guide === 'steady' && !sample.trial) {
            stats.recorder.prime(frame.timestampMs, motion, reliability.status);
          }
          // Only the visual path accepts partial evidence. The tracker above sees the original frame.
          const hidden = [15, 16].filter((_, i) => sample.suppressWrist[i]);
          const { settings, mirror } = view.current;
          const side = motion.waitingFor === 'left' ? 0 : motion.waitingFor === 'right' ? 1 : undefined;
          const focus = sample.hint.match(/([左右])(手腕|肘)/);
          const highlight = !motion.valid ? undefined : focus
            ? (sample.hint.includes('手腕') ? 15 : 13) + Number(focus[1] === '右')
            : side === undefined ? undefined : 13 + side;
          const visual = overlay.draw(
            frame,
            display(frame, hidden),
            hidden,
            settings,
            mirror,
            motion.stage,
            motion.repCount,
            canvas.parentElement,
            motion.valid ? [motion.leftAngleDeg, motion.rightAngleDeg] : [null, null],
            highlight,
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
          const position = !pulling && sample.state === 'LOST' && !motion.outOfSync ? framing(frame) : undefined;
          const prompt = coach.update({
            now, state: sample.state, hint: sample.hint, guide: sample.guide, position, present: frame.landmarks.length > 0,
            motion, wrist: sample.suppressWrist, angleCue: angleFeedback?.instruction, count: stats.count,
            guidanceRemaining: stats.angleTarget.source === 'guidance' && angleFeedback?.remaining?.some(value => value > 0),
          });
          const key = [
            Boolean(angleFeedback),
            prompt.id,
            prompt.text,
            motion.stage,
            motion.repCount,
            motion.waitingFor,
            sample.guide,
            sample.state,
            hasSegments,
            hasMask,
          ].join('/');
          if (now - lastRender >= (averageCost > 42 ? 180 : 100) || key !== lastKey) {
            lastRender = now;
            lastKey = key;
            setCount(stats.count);
            setLiveCoach(prompt);
            const observations = pulling ? [] : (['left', 'right'] as const).flatMap((side, i) =>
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
              hasMask,
              hasSegments,
            });
          }
          return hasSegments;
        },
      });
    } catch (error) {
      if (!stopped) pause(failureNotice(error));
    }
  }

  async function finish() {
    if (saving.current) return;
    resumeToken.current++;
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
      totals.current = newTotals(angleTarget, exercise);
      setSeconds(0);
      setMode('idle');
      setNotice('noData');
      return;
    }

    saving.current = true;
    setMode('saving');
    try {
      const analysis = stats.recorder.report();
      const summary: SessionSummary = {
        id: crypto.randomUUID(),
        exerciseId: exercise.id,
        startedAt: stats.startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Math.round(stats.durationMs),
        validRepCount: stats.count,
        unevaluableRepCount: pulling ? analysis.statistics.incomplete : stats.interrupted,
        reliableFrameRatio: stats.reliable / stats.frames,
        source: 'live',
        analysis: { ...analysis, angleTarget: stats.angleTarget },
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
    pulling,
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
