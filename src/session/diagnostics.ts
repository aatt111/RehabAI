import type { MotionStage, PoseFrame } from '../types';
import type { PracticeSample } from './raiseTracking';

// In memory only. No pixels or joint coordinates are retained.
export function createDiagnostics() {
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
    record(f: PoseFrame, s: PracticeSample, ms: number) {
      if (!frames) first = f.timestampMs;
      last = f.timestampMs;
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
