import type { Pen } from './geometry';

// Coordinates are in half-shoulder widths. The clavicle bridges the sternum
// and the acromion, not the rotating upper-arm coordinate system.
export function shoulderGirdle(c: Pen, lift: number) {
  c.save();
  c.globalAlpha *= 0.84;
  const top = -0.157 - 0.09 * lift;
  // Scapula behind the rib cage. Keep it faint in an anterior view.
  c.save();
  c.globalAlpha *= 0.23;
  c.translate(0.86, -0.025);
  c.rotate(-0.33 * lift);
  c.beginPath();
  c.moveTo(0.01, 0);
  c.bezierCurveTo(-0.17, -0.18, -0.36, -0.12, -0.51, -0.04);
  c.quadraticCurveTo(-0.55, 0.34, -0.29, 0.83);
  c.quadraticCurveTo(-0.24, 0.9, -0.2, 0.74);
  c.bezierCurveTo(-0.17, 0.48, -0.16, 0.23, 0.01, 0.14);
  c.closePath();
  const blade = c.createLinearGradient(-0.45, 0, 0, 0.22);
  blade.addColorStop(0, '#e5d6bd');
  blade.addColorStop(0.6, '#a9957b');
  blade.addColorStop(1, '#fff3cf');
  c.fillStyle = blade;
  c.fill();
  c.strokeStyle = '#f8e5ca';
  c.lineWidth = 0.017;
  c.stroke();
  c.restore();
  // S-curve built as a tapered ribbon and a small roof, with a shared ridge.
  const ivory = c.createLinearGradient(0, top, 0, 0.12);
  ivory.addColorStop(0, '#fff3d7');
  ivory.addColorStop(0.36, '#c4ab8d');
  ivory.addColorStop(0.76, '#f6ebd6');
  ivory.addColorStop(1, '#a9957b');
  c.fillStyle = ivory;
  c.strokeStyle = '#765231b0';
  c.lineWidth = 0.014;
  c.beginPath();
  c.moveTo(0.043, 0.026);
  c.bezierCurveTo(0.18, -0.027, 0.26, 0.087, 0.52, -0.06 - 0.042 * lift);
  c.bezierCurveTo(0.7, top - 0.025, 0.74, top + 0.007, 0.848, top + 0.015);
  c.lineTo(0.852, top + 0.088);
  c.bezierCurveTo(0.65, top + 0.045, 0.59, -0.01, 0.4, 0.065);
  c.bezierCurveTo(0.215, 0.13, 0.15, 0.062, 0.052, 0.116);
  c.quadraticCurveTo(0.005, 0.095, 0.043, 0.026);
  c.closePath();
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(0.06, 0.046);
  c.bezierCurveTo(0.39, 0.097, 0.61, top - 0.014, 0.824, top + 0.04);
  c.strokeStyle = '#fff8e2';
  c.lineWidth = 0.013;
  c.stroke();
  c.beginPath();
  c.moveTo(0.86, top + 0.013);
  c.bezierCurveTo(0.95, top - 0.024, 1.028, top + 0.003, 1.09, top + 0.065);
  c.quadraticCurveTo(1.11, top + 0.132, 1.04, top + 0.109);
  c.quadraticCurveTo(0.923, top + 0.049, 0.88, top + 0.129);
  c.closePath();
  c.fill();
  c.strokeStyle = '#907457';
  c.stroke();
  c.restore();
}

export function humeralHead(c: Pen) {
  c.save();
  const gradient = c.createRadialGradient(-0.18, -0.13, 0.06, -0.06, 0.03, 0.51);
  gradient.addColorStop(0, '#fff9ea');
  gradient.addColorStop(0.64, '#e5d6bd');
  gradient.addColorStop(1, '#a9957b');
  c.fillStyle = gradient;
  c.lineWidth = 0.038;
  c.strokeStyle = '#765939';
  c.beginPath();
  c.ellipse(-0.05, 0.035, 0.45, 0.43, 0, 0, 2 * Math.PI);
  c.fill();
  c.stroke();
  c.beginPath();
  c.ellipse(-0.05, 0.035, 0.38, 0.36, 0, 2.85, 4.5);
  c.strokeStyle = '#fffceb';
  c.stroke();
  c.restore();
}
