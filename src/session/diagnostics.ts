import { indices, type Settings } from '../pose/anatomy/geometry';
import { visible } from '../pose/framing';
import type { createOverlay } from '../pose/anatomy/overlay';
import type { MotionStage, PoseFrame } from '../types';
import type { PracticeSample } from './tracking';

interface Drawing {
  layers: ReturnType<ReturnType<typeof createOverlay>['draw']>['layers'];
  settings: Settings;
  hasMask: boolean;
  presented?: number;
}

function empty(reason: string) {
  return {
    person: reason,
    valid: 0,
    joints: indices.map(() => undefined as number | undefined),
    skeleton: '未显示',
    muscles: '未显示',
    counting: '暂停',
  };
}

// In memory only. No pixels or joint coordinates are retained.
export function createDiagnostics(labels?: Record<MotionStage, string>, calibrationLabel = '站位校准') {
  const points = Array.from({ length: 33 }, () => ({ missing: 0, out: 0, invalid: 0 }));
  const latencies: number[] = [];
  const reasons = new Map<string, number>();
  const quality = new Map<string, number>();
  const phases: { rep: number; stage: MotionStage; start: number; ms: number }[] = [];
  let frames = 0,
    first = 0,
    last = 0,
    width = 0,
    height = 0,
    breaks = 0,
    resumes = 0,
    prompts = 0;
  let previousHint = '',
    previousStage: MotionStage | undefined;
  let current = empty('等待视频输入');
  let readyAt = 0,
    firstMs: number | undefined,
    lostAt: number | undefined,
    reacquireMs: number | undefined;
  let lastLoss = '—',
    restarts = 0,
    inputFps: number | undefined,
    prevInput: { t: number; n: number } | undefined;
  function missing(reason: string, t: number) {
    if (lostAt === undefined) lastLoss = reason;
    if (firstMs !== undefined) lostAt ??= t;
  }
  function updateDrawing(f: PoseFrame, s: PracticeSample, d: Drawing) {
    const { layers, settings, hasMask, presented } = d;
    const now = performance.now();
    if (presented !== undefined) {
      if (!prevInput || presented < prevInput.n) prevInput = { t: last, n: presented };
      if (last - prevInput.t >= 750) {
        inputFps = ((presented - prevInput.n) * 1000) / (last - prevInput.t);
        prevInput = { t: last, n: presented };
      }
    } else inputFps = undefined;
    const valid = f.landmarks.filter(visible).length;
    const person = !f.landmarks.length
      ? '未检测到人体'
      : !layers.segments
        ? '已检出，肢段不可用'
        : layers.segments < 8
          ? '局部追踪'
          : '已检出';
    const skeleton = !settings.bones ? '已关闭' : layers.skeleton ? layers.segments + ' 段' : '未绘制';
    const muscles = !settings.muscles
      ? '已关闭'
      : !hasMask
        ? '缺少分割轮廓'
        : layers.muscles
          ? '已绘制'
          : '区域不可用';
    const counting = !s.calibrated
      ? calibrationLabel
      : s.state === 'LOST' || !s.motion.valid
        ? '暂停 · ' + s.state
        : '可用 · ' + (labels?.[s.motion.stage] ?? s.motion.stage);
    current = {
      valid,
      person,
      skeleton,
      muscles,
      counting,
      joints: indices.map((i) => f.landmarks[i]?.visibility),
    };
    if (!layers.segments) {
      const anyVisible = indices.some((i) => visible(f.landmarks[i]));
      missing(
        !f.landmarks.length
          ? person
          : !anyVisible
            ? '上肢与髋部出画或可见度低'
            : '肢段端点不足或空间关系异常',
        now,
      );
    } else {
      firstMs ??= now - readyAt;
      if (lostAt !== undefined) reacquireMs = now - lostAt;
      lostAt = undefined;
      if (!layers.skeleton) lastLoss = settings.bones ? '画布不可用' : '运动骨架开关已关闭';
    }
  }
  let camera = '等待视频输入';
  function increment(map: Map<string, number>, key: string) {
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return {
    connect(track?: MediaStreamTrack) {
      const s = track?.getSettings?.(),
        c = track?.getCapabilities?.();
      const range = (r?: ULongRange) => (r?.max ? r.min + '–' + r.max : '—');
      camera =
        (s?.facingMode ?? '默认镜头') +
        ' · ' +
        (s?.width ?? '—') +
        ' × ' +
        (s?.height ?? '—') +
        ' · ' +
        (s?.frameRate?.toFixed(1) ?? '—') +
        ' FPS · 支持宽 ' +
        range(c?.width) +
        ' / 高 ' +
        range(c?.height);
    },
    ready(t: number) {
      readyAt = t;
    },
    interrupted(reason: string) {
      current = empty(reason);
      inputFps = prevInput = undefined;
      missing(reason, performance.now());
    },
    restored() {
      restarts++;
    },
    record(f: PoseFrame, s: PracticeSample, ms: number, drawing?: Drawing) {
      if (!frames) first = f.timestampMs;
      last = f.timestampMs;
      if (drawing) updateDrawing(f, s, drawing);
      width = f.imageWidth;
      height = f.imageHeight;
      latencies[frames % 240] = ms;
      frames++;
      points.forEach((p, i) => {
        const l = f.landmarks[i];
        if (!l || (l.visibility ?? 0) < 0.5) p.missing++;
        if (l && (l.x < 0 || l.y < 0 || l.x > 1 || l.y > 1)) p.out++;
        if (l && ![l.x, l.y, l.z, l.visibility].every(Number.isFinite)) p.invalid++;
      });
      if (s.interrupted) breaks++;
      if (s.recovered) resumes++;
      if (s.cancelled) increment(reasons, s.cancelled);
      for (const cause of s.reliability.reasons) increment(quality, cause);
      if (s.hint && s.hint !== previousHint) prompts++;
      previousHint = s.hint;
      const stage = s.motion.stage;
      if (!s.calibrated) return;
      if (stage !== previousStage) {
        if (stage !== 'unknown') phases.push({ rep: s.motion.repCount + 1, stage, start: last, ms: 0 });
        if (phases.length > 48) phases.shift();
        previousStage = stage;
      }
      const cur = phases.at(-1);
      if (cur && cur.stage === stage) cur.ms = Math.max(0, last - cur.start);
    },
    snapshot() {
      const sorted = [...latencies].sort((a, b) => a - b);
      return {
        current,
        firstMs,
        reacquireMs,
        lastLoss,
        restarts,
        inputFps,
        frames,
        width,
        height,
        camera,
        breaks,
        resumes,
        prompts,
        fps: last > first ? ((frames - 1) * 1000) / (last - first) : 0,
        mean: sorted.reduce((a, b) => a + b, 0) / Math.max(sorted.length, 1),
        p95: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0,
        points: points.map((p) => ({ ...p })),
        phases: phases.map((p) => ({ ...p })),
        reasons: [...reasons],
        quality: [...quality],
      };
    },
  };
}
