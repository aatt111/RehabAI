import { add, clamp, type P, type Pen } from './geometry';
export interface Mask {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
  close(): void;
}
export type MaskReceiver = (t: number, mask?: Mask) => void;

// The detector owns the mask. Keep only a reduced alpha plane for this frame.
export function silhouette() {
  const buffer = document.createElement('canvas');

  let stamp = -1,
    plane: ImageData | undefined;
  function update(t: number, mask?: Mask, limit = 384) {
    stamp = -1;
    if (!mask) return;
    const ctx = buffer.getContext('2d');
    if (!ctx) return;
    const { width, height } = mask,
      scale = Math.min(1, limit / Math.max(width, height));
    const w = Math.round(width * scale),
      h = Math.round(height * scale);
    if (!w || !h) return;
    if (!plane || w !== buffer.width || h !== buffer.height) {
      buffer.width = w;
      buffer.height = h;
      plane = ctx.createImageData(w, h);
    }
    const pixels = mask.getAsFloat32Array();
    if (pixels.length < width * height) return;
    for (let y = 0; y < h; y++) {
      const offset = Math.floor(((y + 0.5) * height) / h) * width;
      for (let x = 0; x < w; x++) {
        const q = pixels[offset + Math.floor(((x + 0.5) * width) / w)];
        const a = clamp((q - 0.48) * 3.2);
        plane.data[(y * w + x) * 4 + 3] = 255 * a * a * (3 - 2 * a);
      }
    }
    ctx.putImageData(plane, 0, 0);
    stamp = t;
  }
  function clip(c: Pen) {
    c.save();
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(buffer, 0, 0, c.canvas.width, c.canvas.height);
    c.restore();
  }
  function radius(point: P, n: P, base: number, w: number, h: number) {
    if (!plane) return base;
    const sample = plane;
    function edge(sign: number) {
      for (let a = 0.25; a < 1.55; a += 0.085) {
        const p = add(point, n, a * base * sign);
        const x = Math.floor((p.x * sample.width) / w),
          y = Math.floor((p.y * sample.height) / h);
        if (x < 0 || x >= sample.width || y < 0 || y >= sample.height) return 1;
        if (sample.data[(y * sample.width + x) * 4 + 3] < 130) return a;
      }
      return 1;
    }
    return base * clamp(0.55 + 0.32 * (edge(1) + edge(-1)), 0.78, 1.18);
  }
  return {
    update,
    clip,
    radius,
    current: (t: number) => stamp === t,
    dispose() {
      plane = undefined;
      buffer.width = 0;
      stamp = -1;
    },
  };
}
export type Matte = ReturnType<typeof silhouette>;

// The bundled neutral clip has a dark studio backdrop and no detector mask.
// This luminance key only applies to the packaged sample, never to camera input.
export function neutralMatte() {
  const matte = silhouette();
  const probe = document.createElement('canvas');
  const width = (probe.width = 360),
    height = (probe.height = 280);
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  const values = new Float32Array(width * height);
  const mask = { width, height, getAsFloat32Array: () => values, close() {} };
  function update(t: number, source: CanvasImageSource) {
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    for (let i = 0; i < values.length; i++) values[i] = clamp((pixels[i * 4] - 12) / 60);
    matte.update(t, mask);
  }
  return {
    matte: ctx ? matte : undefined,
    update,
    dispose() {
      matte.dispose();
      probe.width = 0;
    },
  };
}
