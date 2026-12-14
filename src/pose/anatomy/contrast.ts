import { clamp, type Joints } from './geometry';

// Only the two averaged shoulder samples survive this call. Never read
// pixels from the display layer (it would feed its own colours back).
export function sampleContrast(video?: HTMLVideoElement) {
  const offsets = [0, 0];
  let last = -Infinity,
    unavailable = false;
  let ctx: CanvasRenderingContext2D | null | undefined;
  return (t: number, p: Joints, enabled: boolean) => {
    const dt = t - last;
    if (!enabled || !video || video.readyState < 2 || unavailable) {
      last = -Infinity;
      return offsets.fill(0);
    }
    if (dt >= 0 && dt < 250) return offsets;
    if (!ctx) {
      const probe = document.createElement('canvas');
      probe.width = 2;
      probe.height = 1;
      ctx = probe.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx) return offsets;
    try {
      const size = Math.max(2, Math.abs(p[11]!.x - p[12]!.x) * 0.14);
      for (let i = 0; i < 2; i++) {
        const s = p[11 + i]!;
        ctx.drawImage(video, s.x - size / 2, s.y - size / 2, size, size, i, 0, 1, 1);
      }
      const rgb = ctx.getImageData(0, 0, 2, 1).data;
      ctx.clearRect(0, 0, 2, 1);
      for (let i = 0; i < 2; i++) {
        const j = i * 4;
        const luma = 0.213 * rgb[j] + 0.715 * rgb[j + 1] + 0.072 * rgb[j + 2];
        const target = clamp((130 - luma) * 0.17, -16, 19);
        offsets[i] += (target - offsets[i]) * (dt > 600 || dt < 0 ? 1 : 1 - Math.exp(-dt / 475));
      }
      last = t;
    } catch {
      unavailable = true;
      offsets.fill(0);
    }
    return offsets;
  };
}
