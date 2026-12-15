import { shoulderGirdle, humeralHead } from './girdle';
import type { Regions } from './geometry';
import type { MuscleState, Style } from './muscleDynamics';
import type { ShoulderPainter } from './muscleMaterial';
import type { Matte } from './matte';
import type { PoseFrame } from '../../types';
import {
  jointAngle,
  add,
  clamp,
  diff,
  length,
  mix,
  normal,
  unit,
  type P,
  type Pen,
  type Joints,
} from './geometry';

// Each boundary is an independent cubic. The connected fibres sample the
// transverse sections of the resulting deformable strip in local coordinates.
type Edge = [P, P, P, P];
const pt = (x: number, y: number) => ({ x, y });
function cubic(e: Edge, t: number) {
  const q = 1 - t;
  return {
    x: q * q * q * e[0].x + 3 * q * q * t * e[1].x + 3 * q * t * t * e[2].x + t * t * t * e[3].x,
    y: q * q * q * e[0].y + 3 * q * q * t * e[1].y + 3 * q * t * t * e[2].y + t * t * t * e[3].y,
  };
}
function curve(c: Pen, e: Edge) {
  c.bezierCurveTo(e[1].x, e[1].y, e[2].x, e[2].y, e[3].x, e[3].y);
}
function tissue(c: Pen, l: Edge, r: Edge, alpha: number, fibres = 10) {
  c.save();
  const a = cubic(l, 0.43),
    b = cubic(r, 0.43);
  const paint = c.createLinearGradient(a.x, a.y, b.x, b.y);
  const colors = ['#79443500', '#8e493db0', '#f6b193de', '#d27b61dd', '#8e4537aa', '#63271800'];
  const stops = [0, 0.21, 0.39, 0.59, 0.79, 1];
  stops.forEach((t, i) => paint.addColorStop(t, colors[i]));
  c.globalAlpha *= alpha;
  c.beginPath();
  c.moveTo(l[0].x, l[0].y);
  curve(c, l);
  c.lineTo(r[3].x, r[3].y);
  curve(c, [r[3], r[2], r[1], r[0]]);
  c.closePath();
  c.fillStyle = paint;
  c.fill();
  c.clip();
  const start = mix(l[0], r[0]),
    end = mix(l[3], r[3]);
  const shade = c.createLinearGradient(start.x, start.y, end.x, end.y);
  shade.addColorStop(0, '#fff4ce00');
  shade.addColorStop(0.3, '#fdf7cf00');
  shade.addColorStop(0.73, '#94372919');
  shade.addColorStop(1, '#fff1cf00');
  c.globalAlpha *= 0.72;
  c.fillStyle = shade;
  c.fill();
  c.lineWidth = 0.014;
  for (let i = 1; i <= fibres; i++) {
    const s = (i + Math.sin(i * 21) * 0.23) / (fibres + 1);
    const f = l.map((v, k) => mix(v, r[k], s + 0.013 * Math.sin(7 * i + 3 * k))) as Edge;
    c.beginPath();
    c.moveTo(f[0].x, f[0].y);
    curve(c, f);
    c.strokeStyle = i % 3 ? '#fff3d435' : '#6c312837';
    c.stroke();
  }
  c.restore();
}
export function armBasis(p: Joints, i: number) {
  const s = p[11 + i],
    other = p[12 - i],
    e = p[13 + i],
    h = p[23 + i];
  if (!s || !e || !other) return;
  const width = length(diff(s, other)),
    arm = diff(e, s),
    span = length(arm);
  // Without a visible hip use shoulder width only for the brush size.
  const torso = h ? length(diff(h, s)) : width * 1.2;
  if (width < 18 || span < width * 0.24 || span > width * 1.7 || torso < width * 0.6) return;
  const cross = diff(s, other),
    side = Math.sign(cross.x),
    axis = unit(arm);
  const n = normal(axis);
  n.x *= side;
  n.y *= side;
  const radius = clamp(width * 0.105 + torso * 0.048 + span * 0.034, span * 0.18, span * 0.34);
  return { s, e, width, side, axis, n, radius, span };
}
type Basis = NonNullable<ReturnType<typeof armBasis>>;
function local(c: Pen, o: P, n: P, d: P, r: number) {
  c.transform(n.x * r, n.y * r, d.x * r, d.y * r, o.x, o.y);
}
type Shoulders = {
  regions: Regions;
  muscles: boolean;
  light: number[];
  states: MuscleState[];
  style: Style;
  paint: ShoulderPainter;
};
function cap(c: Pen, b: Basis, shoulders: Shoulders, i: number, yaw: number) {
  const { span, radius, axis, side, n } = b;
  const spread = clamp(axis.x * side);
  const tip = Math.min(1.75, (span / radius) * 0.52);
  shoulders.paint(
    c,
    spread,
    tip,
    shoulders.states[i],
    shoulders.style,
    -0.26 * n.x - 0.53 * n.y,
    yaw,
    shoulders.light[i],
  );
}
export function anatomy(
  c: Pen,
  p: Joints,
  deep: boolean,
  opacity: number,
  shoulders: Shoulders,
  f: PoseFrame,
  matte?: Matte,
) {
  const a = p[11],
    b = p[12],
    h = p[23],
    k = p[24];
  if (!a || !b || opacity <= 0) return;
  const width = length(diff(a, b));
  const axis = h && k ? diff(mix(h, k), mix(a, b)) : null;
  const z = (i: number) => f.landmarks[i]?.z ?? 0;
  // Only the front view is supported. Reject back-facing or collapsed shoulder axes.
  const yaw = (Math.abs(z(11) - z(12)) * f.imageWidth) / Math.max(1, width);
  if (a.x <= b.x || width < 18 || yaw >= 1.28) return;
  const trunk = !!axis && axis.y >= 0.55 * width && width >= 0.36 * length(axis);
  const drawn = { muscles: false, anatomy: false };
  opacity *= clamp((1.28 - yaw) / 0.71);
  const { regions, style, muscles } = shoulders;
  const crossed = p[15] && p[16] && p[15].x < p[16].x;
  const order = z(15) > z(16) ? [0, 1] : [1, 0];
  const drawArm = (i: number, fore: boolean) => {
    const basis = armBasis(p, i);
    if (!basis) return;
    const w = p[15 + i];
    const { s, e, n } = basis;
    if (matte) basis.radius = matte.radius(mix(s, e, 0.56), n, basis.radius, f.imageWidth, f.imageHeight);
    const reach = length(diff(s, e)) / width;
    const fade = clamp((reach - 0.24) / 0.21);
    c.save();
    c.globalAlpha *= opacity * fade;
    if (fore) {
      if (w && (deep || (muscles && regions.lower))) {
        if (crossed && Math.abs(z(15) - z(16)) < 0.06) c.globalAlpha *= 0.32;
        if (muscles && regions.lower && style.arm > 0) drawn.muscles = true;
        forearm(c, basis, w, deep, muscles && regions.lower ? style.arm : 0);
      }
    } else {
      local(c, s, n, basis.axis, basis.radius);
      if (deep) drawn.anatomy = true;
      if (muscles && regions.upper && style.arm > 0) drawn.muscles = true;
      upper(c, basis, w, deep, muscles && regions.upper ? style.arm : 0);
      if (muscles && regions.cap) {
        c.globalAlpha *= style.shoulder;
        if (style.shoulder > 0 && shoulders.states[i].confidence > 0) drawn.muscles = true;
        cap(c, basis, shoulders, i, clamp(((z(12 - i) - z(11 + i)) * f.imageWidth) / width, -0.6, 0.6));
      }
    }
    c.restore();
  };
  // A person mask cannot resolve occlusions between segments. Use depth only
  // for ordering and fade ambiguous overlaps, never as a distance measurement.
  const behind = (i: number, index: number) => z(index + i) > z(11 + i) + 0.055;
  for (const i of order) {
    if (behind(i, 15)) drawArm(i, true);
    if (behind(i, 13)) drawArm(i, false);
  }
  if (trunk && (deep || (muscles && (regions.chest || regions.girdle)))) {
    if (deep) drawn.anatomy = true;
    if (
      muscles &&
      ((regions.chest && style.torso > 0) || (regions.girdle && (style.shoulder > 0 || style.torso > 0)))
    )
      drawn.muscles = true;
    c.save();
    c.globalAlpha *= opacity * (crossed ? 0.45 : 1);
    chest(c, p, deep, shoulders);
    c.restore();
  }
  for (const i of order) {
    if (!behind(i, 13)) drawArm(i, false);
    if (!behind(i, 15)) drawArm(i, true);
  }
  return drawn;
}

// Highlight and shadow follow the shaft. Epiphyses are wider than the shaft.
function bone(c: Pen, a: P, b: P, r: number) {
  const v = diff(b, a),
    size = length(v),
    axis = unit(v);
  c.save();
  local(c, a, normal(axis), axis, r);
  const h = size / r;
  const g = c.createLinearGradient(-1.6, 0, 1.6, 0);
  for (const [i, col] of ['#766050', '#e1c5a7', '#fff7da', '#e7d7bb', '#715e4e'].entries())
    g.addColorStop(i / 4, col);
  c.fillStyle = g;
  c.strokeStyle = '#45352e';
  c.lineWidth = 0.09;
  c.beginPath();
  c.moveTo(-1.35, 1);
  c.bezierCurveTo(-2, -0.55, -0.05, -2, 1.2, -0.2);
  c.bezierCurveTo(2, 1, 0.38, 1.9, 0.58, h * 0.4);
  c.quadraticCurveTo(0.46, h * 0.78, 1.35, h - 1);
  c.bezierCurveTo(2, h + 0.7, 0.64, h + 0.26, 0, h);
  c.bezierCurveTo(-1.78, h + 0.85, -2, h - 0.37, -1.25, h - 1);
  c.bezierCurveTo(-0.38, h * 0.7, -0.68, 2.1, -1.35, 1);
  c.stroke();
  c.fill();
  c.restore();
}
function chest(c: Pen, p: Joints, deep: boolean, shoulders: Shoulders) {
  const { style, regions, muscles } = shoulders;
  const a = p[11]!,
    b = p[12]!,
    h = p[23]!,
    k = p[24]!;
  const mid = mix(a, b),
    waist = mix(h, k);
  const width = length(diff(a, b)),
    height = length(diff(mid, waist));
  const across = unit(diff(a, b)),
    down = unit(diff(waist, mid));
  const scale = clamp(height / width, 0.88, 1.62);
  c.save();
  local(c, mid, across, down, width / 2);
  c.scale(1, scale / 1.21);
  if (deep) {
    c.save();
    c.globalAlpha *= 0.285 * style.torso;
    bone(c, pt(0, -0.02), pt(0, 0.89), 0.082);
    for (const sign of [1, -1]) {
      c.save();
      c.scale(sign, 1);
      // Rib arcs narrow toward the costal margin and open at the bottom.
      for (let j = 0; j < 9; j++) {
        const y = 0.16 + j * 0.118;
        const x = 0.48 + 0.3 * Math.sin(0.4 + j * 0.305);
        c.beginPath();
        c.moveTo(j < 6 ? 0.025 : 0.055 + (j - 6) * 0.105, y + (j < 6 ? 0 : 0.14));
        c.bezierCurveTo(x * (j < 6 ? 0.42 : 0.65), y - 0.1, x * 0.97, y - 0.18, x, y + 0.09);
        c.bezierCurveTo(x * 1.04, y + 0.23, x * 0.87, y + 0.34, x * 0.72, y + 0.38);
        c.lineWidth = 0.075;
        c.strokeStyle = '#473021a1';
        c.stroke();
        c.lineWidth = 0.055;
        c.strokeStyle = '#ead5b8';
        c.stroke();
        c.lineWidth = 0.022;
        c.strokeStyle = '#fffce7';
        c.stroke();
      }
      c.restore();
    }
    c.restore();
  }
  for (const sign of [1, -1]) {
    c.save();
    c.scale(sign, 1);
    const e = p[sign > 0 ? 13 : 14];
    const anchor = sign > 0 ? a : b;
    const lift = e ? clamp(1 - (e.y - anchor.y) / (width * 0.61)) : 0;
    if (deep) shoulderGirdle(c, lift);
    if (muscles && regions.girdle) {
      // Supraspinatus remains deep. The superior trapezius bridges the neck.
      if (deep)
        tissue(
          c,
          [pt(0.42, -0.125), pt(0.63, -0.19), pt(0.78, -0.15), pt(1.05, -0.08)],
          [pt(0.46, -0.01), pt(0.68, -0.035), pt(0.84, -0.07), pt(1.05, -0.05)],
          0.28 * style.shoulder,
          7,
        );
      tissue(
        c,
        [pt(0.22, -0.38), pt(0.36, -0.245), pt(0.65, -0.18 - 0.03 * lift), pt(0.9, -0.11 - 0.035 * lift)],
        [pt(0.2, -0.31), pt(0.27, -0.01), pt(0.61, 0.047), pt(0.88, -0.075 - 0.035 * lift)],
        0.39 * style.shoulder,
        9,
      );
      for (let j = 0; j < 4; j++) {
        const y = 0.7 + j * 0.164;
        const x = 0.827 - 0.041 * j;
        tissue(
          c,
          [pt(x, y - 0.19 - 0.045 * lift), pt(x - 0.072, y - 0.11), pt(0.678, y - 0.042), pt(0.54, y + 0.11)],
          [pt(x + 0.024, y - 0.105), pt(x + 0.01, y + 0.01), pt(0.688, y + 0.104), pt(0.54, y + 0.11)],
          0.35 * style.torso,
          5,
        );
      }
    }
    if (muscles && regions.chest) {
      const target = pt(0.81 + 0.21 * lift, 0.35 - 0.31 * lift);
      const high: Edge = [pt(0.033, 0.04), pt(0.33, -0.015), pt(0.64, -0.1), target];
      const centre: Edge = [pt(0.038, 0.31), pt(0.3, 0.25), pt(0.58, 0.24), add(target, pt(0.04, 0.05))];
      const low: Edge = [
        pt(0.04, 0.61),
        pt(0.27, 0.86),
        pt(0.74, 0.76 - lift * 0.2),
        add(target, pt(0.06, 0.095)),
      ];
      tissue(c, high, centre, 0.32 * style.torso, 9);
      tissue(c, centre, low, 0.385 * style.torso, 17);
    }
    c.restore();
  }
  c.restore();
}
function upper(c: Pen, b: Basis, w: P | undefined, deep: boolean, gain: number) {
  const y = b.span / b.radius;
  const bend = w ? clamp((175 - (jointAngle(b.s, b.e, w) ?? 175)) / 90) : 0;
  if (deep) {
    c.save();
    c.globalAlpha *= 0.64;
    bone(c, pt(0, 0.14), pt(0, y), 0.236);
    humeralHead(c);
    c.restore();
  }
  if (!gain) return;
  c.save();
  c.globalAlpha *= gain;
  // Distal brachialis flanks the biceps. The outer head of the triceps
  // narrows towards the elbow, with only the visible portion in projection.
  tissue(
    c,
    [pt(0.17, 0.42 * y), pt(0.23, 0.63 * y), pt(0.13, 0.85 * y), pt(0.085, 0.97 * y)],
    [pt(0.39, 0.42 * y), pt(0.64, 0.51 * y), pt(0.71, 0.82 * y), pt(0.11, y)],
    0.5,
    8,
  );
  tissue(
    c,
    [pt(0.25, 0.19 * y), pt(0.28, 0.37 * y), pt(0.65, 0.64 * y), pt(0.15, y)],
    [pt(0.55, 0.23 * y), pt(1.06, 0.39 * y), pt(0.92, 0.73 * y), pt(0.18, y)],
    0.52,
    10,
  );
  const inner: Edge = [
    pt(-0.34, 0.155 * y),
    pt(-0.91 - 0.08 * bend, 0.31 * y),
    pt(-0.95 - 0.08 * bend, (0.76 - 0.07 * bend) * y),
    pt(-0.12, 1.025 * y),
  ];
  const seam: Edge = [pt(-0.13, 0.13 * y), pt(-0.22, 0.41 * y), pt(-0.19, 0.78 * y), pt(-0.09, 1.02 * y)];
  const outer: Edge = [
    pt(0.03, 0.11 * y),
    pt(0.49, 0.37 * y),
    pt(0.56, (0.72 - 0.05 * bend) * y),
    pt(-0.05, 1.02 * y),
  ];
  tissue(c, inner, seam, 0.51, 9);
  tissue(c, seam, outer, 0.565, 10);
  c.restore();
}
function forearm(c: Pen, b: Basis, w: P, deep: boolean, gain: number) {
  const v = diff(w, b.e),
    d = unit(v),
    n = normal(d);
  const r = b.radius * 0.78,
    y = length(v) / r;
  if (y < 1.5 || y > 9) return;
  c.save();
  local(c, b.e, pt(n.x * b.side, n.y * b.side), d, r);
  if (deep) {
    c.save();
    c.globalAlpha *= 0.45;
    bone(c, pt(-0.11, 0), pt(-0.15, y - 0.14), 0.14);
    bone(c, pt(0.18, 0.24), pt(0.15, y - 0.14), 0.14);
    c.restore();
  }
  if (!gain) {
    c.restore();
    return;
  }
  c.globalAlpha *= gain;
  tissue(
    c,
    [pt(-0.16, -0.19), pt(-1.03, 0.88), pt(-0.76, 0.34 * y), pt(-0.29, y)],
    [pt(-0.05, -0.06), pt(0.46, 0.83), pt(0.32, 0.48 * y), pt(-0.16, y)],
    0.44,
  );
  tissue(
    c,
    [pt(0.22, -0.44), pt(0.31, 0.81), pt(-0.2, y * 0.5), pt(0.17, y)],
    [pt(0.39, -0.45), pt(1.33, 0.62), pt(0.63, y * 0.48), pt(0.26, y)],
    0.515,
    11,
  );
  tissue(
    c,
    [pt(0.45, 0.31), pt(0.7, 1.15), pt(0.5, y * 0.47), pt(0.29, y * 0.88)],
    [pt(0.45, 0.31), pt(0.96, 0.88), pt(0.94, y * 0.45), pt(0.38, y * 0.94)],
    0.38,
    6,
  );
  c.globalAlpha *= 0.42;
  c.lineWidth = 0.031;
  c.strokeStyle = '#e3c7a3';
  for (const x of [-0.2, 0.07, 0.27]) {
    c.beginPath();
    c.moveTo(x * 1.3, 0.64 * y);
    c.quadraticCurveTo(x * 1.17, 0.83 * y, x * 0.76, 0.98 * y);
    c.stroke();
  }
  c.restore();
}
