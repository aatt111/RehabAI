import { clamp, type Pen } from './geometry';
import { smooth, type MuscleState, type Style } from './muscleDynamics';

// Tangent space in upper-arm radii. v spans shoulder girdle to insertion.
// The contractile part shifts towards the shoulder, leaving both ends fixed.
export function section(v: number, spread: number, drive: number) {
  const envelope = 4 * v * (1 - v);
  const q = v + 0.092 * drive * envelope;
  const crown = Math.sqrt(Math.max(0, 4 * q * (1 - q)));
  const belly = crown * (1.29 - 0.85 * q);
  const centre = (0.09 + 0.135 * spread) * (1 - v) + 0.3 * v + (0.29 - 0.02 * spread) * envelope;
  const width = (0.94 - 0.14 * spread) * belly * (1 + 0.148 * drive * envelope);
  return { centre, width, q };
}

// Three interleaved pennate fans. Phase is material-local, never time-based.
function grain(u: number, q: number, d: number) {
  const s = u * 1.64 + 0.12 * Math.sin(5 * q + u * 2) + 0.16 * q * (1 - d);
  const tendon = Math.abs(s - Math.floor(s) - 0.5);
  const phase =
    52 * u + 13 * Math.sin(4.3 * s) * q * (1 - 0.32 * d) + 1.9 * Math.sin(5 * q + u * 9) + 3 * tendon;
  return (
    0.54 * Math.sin(phase) +
    0.21 * Math.sin(phase * 1.83 + 0.8) +
    0.25 * Math.cos(phase * 0.43 + 3 * u) -
    0.44 * smooth((tendon - 0.39) / 0.11)
  );
}

export function shoulderSurface() {
  const buffer = document.createElement('canvas');
  buffer.width = 112;
  buffer.height = 112;
  const ctx = buffer.getContext('2d');
  const image = ctx?.createImageData(buffer.width, buffer.height);
  return (
    c: Pen,
    spread: number,
    tip: number,
    state: MuscleState,
    style: Style,
    light: number,
    yaw: number,
    exposure: number,
  ) => {
    if (!ctx || !image || state.confidence <= 0) return;
    const { width: w, height: h, data } = image;
    const active = style.dynamic ? state.tension : 0;
    const drive = style.bulge * active;
    const warmth = style.color * (0.42 + 0.58 * active);
    const softness = 0.23 + 0.43 * style.softness;
    const top = -0.97 + 0.49 * spread;
    const base = tip + 0.04;
    data.fill(0);
    for (let row = 0; row < h; row++) {
      const v = (row + 0.5) / h;
      const { centre, width, q } = section(v, spread, drive);
      const ends =
        smooth(v / (0.16 + 0.13 * style.softness)) * smooth((1 - v) / (0.29 + 0.16 * style.softness));
      const volume = 4 * q * (1 - q);
      const lo = Math.max(0, Math.floor(((centre - width + 1) * w) / 2.65));
      const hi = Math.min(w, Math.ceil(((centre + width + 1) * w) / 2.65));
      for (let col = lo; col < hi; col++) {
        const u = (((col + 0.5) * 2.65) / w - 1 - centre) / width;
        const edge = smooth((1 - Math.abs(u)) / softness);
        if (!edge) continue;
        // Blend adjacent heads in one pixel pass. Alpha applies equally to
        // the contour, lighting and fibres; no build-up along shared seams.
        // Three lobes meet towards the distal tendon. A turn reveals only
        // a narrow posterior margin on the nearer side.
        const anterior = -0.37 + 0.29 * q - 0.08 * volume;
        const posterior = 0.72 - 0.18 * volume - 0.16 * yaw;
        const front = 1 - smooth((u - anterior + 0.14) / 0.28);
        const back = smooth((u - posterior + 0.14) / 0.28);
        const mid = 1 - front - back;
        const dome = (1 - u * u) * volume;
        const nx = u * (1 + 0.95 * drive) * volume;
        const ny = (q - 0.37) * 2.6 * (1 - u * u) * (1 + 0.83 * drive);
        const diffuse = (1 - 0.59 * ny + light * nx) / Math.sqrt(1 + nx * nx + ny * ny);
        const relief = style.relief * (104 * (diffuse - 0.79) + drive * 40 * (dome - 0.56));
        const fibers =
          style.fibers *
          (22 + 7 * drive) *
          (mid * grain(u, q, drive) + (front + back) * Math.sin(42 * u + (back - front) * 10 * q) * 0.74);
        const seam = 1 - Math.abs(mid * 2 - 1);
        const shade =
          relief +
          fibers -
          (16 + 10 * style.relief) * seam +
          exposure +
          style.relief * (front * 13 - back * 15) * volume;
        const j = (row * w + col) * 4;
        data[j] = 175 + mid * (36 + 32 * warmth) + shade;
        data[j + 1] = 98 + mid * (11 - 19 * warmth) + shade * 0.86;
        data[j + 2] = 76 + mid * (6 - 28 * warmth) + shade * 0.72;
        data[j + 3] =
          255 *
          edge *
          ends *
          (0.61 * front + 0.47 * back + mid) *
          (0.831 + 0.07 * warmth) *
          (0.78 + 0.22 * (1 - u * u) * 4 * v * (1 - v));
      }
    }
    ctx.putImageData(image, 0, 0);
    c.save();
    c.globalAlpha *= clamp(state.confidence);
    c.drawImage(buffer, -1, top, 2.65, base - top);
    c.restore();
  };
}
export type ShoulderPainter = ReturnType<typeof shoulderSurface>;
