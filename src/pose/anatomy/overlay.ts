import { segments } from './segments';
import { sampleContrast } from './contrast';
import { muscleDriver } from './muscleDynamics';
import { shoulderSurface } from './muscleMaterial';
import type { Matte } from './matte';
import { anatomy } from './tissue';
import type { AngleMetric, PoseFrame, MotionStage } from '../../types';
import {
  project,
  observe,
  unit,
  normal,
  add,
  mix,
  diff,
  mint,
  sides,
  rad,
  clamp,
  length,
  telemetry,
  type P,
  type Pen,
  type Settings,
} from './geometry';

function line(c: Pen, a: P, b: P) {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.stroke();
}
function sector(c: Pen, a: P, p: P, b: P, r: number, color: string) {
  const start = rad(diff(a, p)),
    delta = rad(diff(b, p)) - start;
  const end = start + Math.atan2(Math.sin(delta), Math.cos(delta));
  c.beginPath();
  c.moveTo(p.x, p.y);
  c.arc(p.x, p.y, r, start, end, end < start);
  c.closePath();
  c.fillStyle = color + '35';
  c.fill();
  c.beginPath();
  c.arc(p.x, p.y, r, start, end, end < start);
  c.strokeStyle = color;
  c.stroke();
}
function numbers(c: Pen, position: P, text: string, color: string, s: number, mirror: boolean) {
  const w = 3.6 * s,
    h = 1.75 * s;
  c.save();
  c.translate(
    clamp(position.x, w / 2 + 2, c.canvas.width - w / 2 - 2),
    clamp(position.y, h / 2 + 2, c.canvas.height - h / 2 - 2),
  );
  if (mirror) c.scale(-1, 1);
  c.fillStyle = 'rgba(7,26,30,.89)';
  c.strokeStyle = color + 'bc';
  c.lineWidth = 0.062 * s;
  c.beginPath();
  c.roundRect(-w / 2, -h / 2, w, h, 0.46 * s);
  c.fill();
  c.stroke();
  c.font = '600 ' + s + 'px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = 'white';
  c.fillText(text, 0, 0);
  c.restore();
}
function skeleton(c: Pen, bones: ReturnType<typeof segments>, u: number, f: PoseFrame, composite: boolean) {
  c.lineWidth = u * 0.19;
  c.strokeStyle = mint;
  c.shadowColor = '#072e29';
  c.shadowBlur = 0.25 * u;
  const { joints: p, edges, points } = bones;
  for (const [a, b] of edges) {
    if (p[a] && p[b]) {
      const weak = [a, b].some((i) => (f.landmarks[i]?.visibility ?? 0) < 0.68);
      c.setLineDash(weak ? [u * 0.31, u * 0.22] : []);
      c.globalAlpha = weak ? 0.48 : composite ? (a === 11 && b === 12 ? 0.46 : 0.75) : 1;
      line(c, p[a]!, p[b]!);
    }
  }
  c.setLineDash([]);
  c.globalAlpha = 1;
  for (const i of points) {
    const j = p[i];
    if (!j) continue;
    c.beginPath();
    c.globalAlpha = (f.landmarks[i].visibility ?? 0) < 0.5 ? 0.42 : 1;
    c.arc(j.x, j.y, 0.335 * u, 0, Math.PI * 2);
    c.fillStyle = sides[(i - 1) % 2];
    c.fill();
    c.strokeStyle = '#f5fffa';
    c.lineWidth = 0.095 * u;
    c.stroke();
  }
  c.globalAlpha = 1;
  c.shadowBlur = 0;
}
type Trail = Array<P & { t: number }>;
function trace(c: Pen, trail: Trail, p: P | undefined, t: number, u: number) {
  const previous = trail.at(-1);
  // A swap of left/right labels must not draw a line across the body.
  if (!p || !previous || t - previous.t > 140 || length(diff(p, previous)) > u * 6) trail.length = 0;
  if (!p) return;
  trail.push({ ...p, t });
  while (trail.length > 36 || t - trail[0].t > 410) trail.shift();
  for (let n = 1; n < trail.length; n++) {
    c.globalAlpha = (0.78 * n) / trail.length;
    c.lineWidth = (u * 0.16 * n) / trail.length;
    line(c, trail[n - 1], trail[n]);
  }
  c.globalAlpha = 1;
  if (trail.length > 2 && length(diff(p, trail[0])) > u * 1.9) {
    const dir = unit(diff(p, trail[Math.floor(trail.length * 0.45)]));
    const head = add(p, dir, u * 0.98);
    c.lineWidth = 0.145 * u;
    for (const sign of [-1, 1]) line(c, head, add(add(head, dir, -u * 0.56), normal(dir), sign * u * 0.33));
  }
}

export function createOverlay(canvas: HTMLCanvasElement, matte?: Matte, source?: HTMLVideoElement, metric?: AngleMetric) {
  const pulling = metric === 'elbow-flexion';
  const history = telemetry();
  const contrast = sampleContrast(source);
  const trails: Trail[] = [[], []];
  let last = 0, facing = 0;
  const drivers = [muscleDriver(), muscleDriver()];
  let paint: ReturnType<typeof shoulderSurface> | undefined;
  function draw(
    raw: PoseFrame,
    display: PoseFrame,
    hidden: number[],
    settings: Settings,
    mirror: boolean,
    stage: MotionStage,
    reps: number,
    box = canvas.parentElement,
    measured?: (number | null)[],
    highlight?: number,
  ) {
    const t = raw.timestampMs;
    const p = project(display, hidden);
    const reading = observe(p);
    if (!pulling && measured) {
      reading.shoulder = measured;
      reading.difference = measured[0] == null || measured[1] == null ? null : Math.abs(measured[0]-measured[1]);
    }
    const plot = pulling ? measured ?? reading.elbow.map(angle => angle === null ? null : 180 - angle) : reading.shoulder;
    if (pulling) {
      reading.difference = plot[0] == null || plot[1] == null ? null : Math.abs(plot[0] - plot[1]);
      // Never present a display-filter prediction as a measured elbow angle.
      reading.elbow = plot.map(angle => angle == null ? null : 180 - angle);
    }
    const data = history(t, reading, stage, reps, plot);
    const bones = segments(display, hidden);
    const layers = { segments: bones.edges.length, skeleton: false, muscles: false, anatomy: false };
    const c = canvas.getContext('2d');
    if (!c) return { ...data, layers };
    const w = raw.imageWidth,
      h = raw.imageHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      last = 0;
    }
    c.clearRect(0, 0, w, h);
    const u = clamp(w / 54, h / 57, h / 28);
    const fit = box ? Math.min(box.clientWidth / w, box.clientHeight / h) : 1;
    const font = clamp(11 / (fit || 1), u, u * 1.54);
    const direction = p[11] && p[12] ? Math.sign(p[11].x - p[12].x) : 0;
    if (!last || t - last > 180 || t <= last || !settings.trail || direction * facing < 0)
      trails.forEach((a) => (a.length = 0));
    if (direction) facing = direction;
    const states = drivers.map((driver, i) => driver(display, p, i, stage, pulling));
    last = t;
    c.save();
    c.lineJoin = c.lineCap = 'round';
    if ((settings.muscles || settings.deep) && (!matte || matte.current(t)) && p[11] && p[12]) {
      paint ??= shoulderSurface();
      const drawn = anatomy(
        c,
        p,
        settings.deep,
        settings.opacity,
        {
          states,
          style: settings.style,
          paint,
          regions: settings.regions,
          muscles: settings.muscles,
          light: contrast(t, p, settings.adapt && settings.muscles),
        },
        display,
        matte,
      );
      matte?.clip(c);
      layers.muscles = !!drawn?.muscles;
      layers.anatomy = !!drawn?.anatomy;
    }
    if (settings.angles && p[11] && p[12]) {
      const a = p[11],
        b = p[12],
        mid = mix(a, b),
        half = length(diff(a, b)) * 0.78;
      c.lineWidth = u * 0.07;
      c.strokeStyle = '#ffffffaa';
      c.setLineDash([u * 0.32, u * 0.32]);
      line(c, { x: mid.x - half, y: mid.y }, { x: mid.x + half, y: mid.y });
      if (p[23] && p[24]) line(c, mid, mix(p[23], p[24]));
      c.setLineDash([]);
    }
    for (const i of [0, 1]) {
      const s = p[11 + i],
        e = p[13 + i],
        r = p[15 + i],
        hip = p[23 + i],
        color = sides[i];
      c.strokeStyle = color;
      if (settings.trail) trace(c, trails[i], e && bones.points.has(i === 0 ? 15 : 16) ? r : undefined, t, u);
      if (settings.angles && s && e) {
        const radius = Math.min(u * 1.75, length(diff(s, e)) * 0.31);
        c.lineWidth = 0.1 * u;
        if (!pulling && hip && data.shoulder[i] != null) sector(c, hip, s, e, radius, color);
        if (r && data.elbow[i] != null && (!pulling || plot[i] != null))
          sector(c, pulling ? add(e, diff(e, s)) : s, e, r, radius * 0.81, color);
      }
    }
    if (settings.bones && layers.segments) {
      skeleton(c, bones, u, display, settings.deep || settings.muscles);
      layers.skeleton = true;
    }
    if (settings.angles)
      for (const i of [0, 1]) {
        const s = p[11 + i],
          e = p[13 + i],
          other = p[12 - i],
          sign = s && other ? Math.sign(s.x - other.x) : 1 - 2 * i;
        if (!pulling && s && data.shoulder[i] != null)
          numbers(
            c,
            { x: s.x, y: s.y - Math.max(font * 2.82, (other ? length(diff(s, other)) : 0) * 0.31 + font) },
            Math.round(data.shoulder[i]!) + '°',
            sides[i],
            font,
            mirror,
          );
        const elbowLabel = pulling ? plot[i] : data.elbow[i];
        if (s && e && p[15 + i] && elbowLabel != null) {
          const dir = unit(diff(e, s)),
            n = normal(dir);
          const where = add(e, n, sign * font * 2.72);
          numbers(c, where, Math.round(elbowLabel) + '°', sides[i], font, mirror);
        }
      }
    const joint = highlight === undefined ? undefined : p[highlight];
    if (joint && settings.bones) {
      c.beginPath();
      c.arc(joint.x, joint.y, u * 1.1, 0, 2 * Math.PI);
      c.strokeStyle = '#ffcf56';
      c.lineWidth = u * .23;
      c.stroke();
    }
    c.restore();
    return { ...data, layers };
  }
  return { draw };
}
