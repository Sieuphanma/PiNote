import type { StrokePoint } from '../types/note';

/**
 * Speed-adaptive Input Stabilizer & Velocity Pressure Estimator.
 * Eliminates hand/mouse micro-jitter at low speeds while preserving sharp corners
 * and tracking fast strokes with near-zero lag.
 */
export class InkStabilizer {
  private lastX: number;
  private lastY: number;
  private lastT: number;
  private lastP: number;
  private smoothSpeed = 0;
  private hasHardwarePressure = false;
  private dirX = 0;
  private dirY = 0;
  private hasDir = false;
  private readonly pressureSensitivity: boolean;
  private readonly coordScale: number;

  constructor(
    startX: number,
    startY: number,
    startPressure: number,
    startTime: number,
    pointerType: string,
    pressureSensitivity: boolean,
    coordScale = 1
  ) {
    this.lastX = startX;
    this.lastY = startY;
    this.lastT = startTime;
    this.pressureSensitivity = pressureSensitivity;
    this.coordScale = coordScale;
    this.hasHardwarePressure =
      pressureSensitivity && pointerType === 'pen' && startPressure > 0 && Math.abs(startPressure - 0.5) > 0.015;
    this.lastP = this.hasHardwarePressure ? clamp(startPressure, 0.2, 1.0) : 0.72;
  }

  getInitialPoint(): StrokePoint {
    return { x: this.lastX, y: this.lastY, p: this.lastP, t: this.lastT };
  }

  pushSample(
    rawX: number,
    rawY: number,
    rawPressure: number,
    rawTime: number,
    pointerType: string,
    minDist = 0.55
  ): StrokePoint | null {
    const dx = rawX - this.lastX;
    const dy = rawY - this.lastY;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist) return null;

    const dt = Math.max(2, rawTime - this.lastT);
    const instSpeed = (dist * this.coordScale) / dt;
    // Exponential velocity smoothing (avoids sudden pinch spikes from coalesced bursts)
    this.smoothSpeed = this.smoothSpeed * 0.72 + instSpeed * 0.28;

    // Detect direction change to preserve crisp corners (v, k, x, 2, 7, √)
    const ux = dx / dist;
    const uy = dy / dist;
    let cornerBoost = 0;
    if (this.hasDir) {
      const dot = ux * this.dirX + uy * this.dirY;
      // If turn is sharp (> ~50 deg), increase responsiveness so corner is not rounded off
      if (dot < 0.64) {
        cornerBoost = (0.64 - dot) * 0.45;
      }
    }
    this.dirX = ux;
    this.dirY = uy;
    this.hasDir = true;

    // Adaptive smoothing factor: slow -> stronger stabilization (~0.42), fast/corner -> nimble (~0.88)
    const speedAlpha = clamp(0.42 + this.smoothSpeed * 0.24 + cornerBoost, 0.42, 0.9);
    const sx = this.lastX + (rawX - this.lastX) * speedAlpha;
    const sy = this.lastY + (rawY - this.lastY) * speedAlpha;

    if (
      this.pressureSensitivity &&
      pointerType === 'pen' &&
      rawPressure > 0 &&
      Math.abs(rawPressure - 0.5) > 0.015
    ) {
      this.hasHardwarePressure = true;
    }

    let p = 0.68;
    if (this.pressureSensitivity) {
      if (this.hasHardwarePressure && rawPressure > 0) {
        p = this.lastP * 0.42 + clamp(rawPressure, 0.18, 1.0) * 0.58;
      } else {
        // Consistent velocity-based fountain ink dynamics (bounded safely so upstrokes stay crisp)
        const targetP = clamp(0.84 - this.smoothSpeed * 0.22, 0.46, 0.9);
        p = this.lastP * 0.68 + targetP * 0.32;
      }
    }

    this.lastX = sx;
    this.lastY = sy;
    this.lastT = rawTime;
    this.lastP = p;
    return { x: sx, y: sy, p, t: rawTime };
  }

  /** Flush exact final pointer position at pointerup so stroke ends right on the cursor */
  finishAt(rawX: number, rawY: number, rawTime: number): StrokePoint | null {
    const dist = Math.hypot(rawX - this.lastX, rawY - this.lastY);
    if (dist < 0.4) return null;
    const endX = this.lastX + (rawX - this.lastX) * 0.85;
    const endY = this.lastY + (rawY - this.lastY) * 0.85;
    const endP = clamp(this.lastP * 0.92, 0.42, 0.95);
    return { x: endX, y: endY, p: endP, t: rawTime };
  }
}

export function extractPredictedPoints(
  nativeEvt: PointerEvent,
  lastPoint: StrokePoint,
  toLocal: (clientX: number, clientY: number) => { x: number; y: number },
  maxStepDist = 32
): StrokePoint[] {
  const getPred = (nativeEvt as PointerEvent & { getPredictedEvents?: () => PointerEvent[] }).getPredictedEvents;
  if (!getPred) return [];
  const preds = getPred.call(nativeEvt);
  if (!preds || preds.length === 0) return [];
  const out: StrokePoint[] = [];
  let prevX = lastPoint.x;
  let prevY = lastPoint.y;
  for (let i = 0; i < Math.min(2, preds.length); i++) {
    const pt = toLocal(preds[i].clientX, preds[i].clientY);
    const d = Math.hypot(pt.x - prevX, pt.y - prevY);
    if (d > 0.5 && d < maxStepDist) {
      out.push({ x: pt.x, y: pt.y, p: lastPoint.p });
      prevX = pt.x;
      prevY = pt.y;
    }
  }
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

interface SampledPoint {
  x: number;
  y: number;
  p: number;
}

/**
 * Centripetal Catmull-Rom spline subdivision (alpha = 0.5).
 * Passes directly through captured points without loop/cusp overshoot on sharp bends.
 */
function sampleCentripetalCatmullRom(pts: StrokePoint[], stepPx: number): SampledPoint[] {
  // Deduplicate near-identical consecutive points
  const clean: StrokePoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 0.08) {
      clean.push(pts[i]);
    }
  }

  if (clean.length === 1) {
    return [{ x: clean[0].x, y: clean[0].y, p: clean[0].p }];
  }

  if (clean.length === 2) {
    const a = clean[0];
    const b = clean[1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const segs = Math.max(4, Math.min(24, Math.ceil(d / stepPx)));
    const out: SampledPoint[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        p: a.p + (b.p - a.p) * t,
      });
    }
    return out;
  }

  const out: SampledPoint[] = [];
  const n = clean.length;

  const getPt = (idx: number): StrokePoint => {
    if (idx < 0) {
      return {
        x: clean[0].x * 2 - clean[1].x,
        y: clean[0].y * 2 - clean[1].y,
        p: clean[0].p,
      };
    }
    if (idx >= n) {
      return {
        x: clean[n - 1].x * 2 - clean[n - 2].x,
        y: clean[n - 1].y * 2 - clean[n - 2].y,
        p: clean[n - 1].p,
      };
    }
    return clean[idx];
  };

  for (let i = 0; i < n - 1; i++) {
    const p0 = getPt(i - 1);
    const p1 = getPt(i);
    const p2 = getPt(i + 1);
    const p3 = getPt(i + 2);

    const d01 = Math.max(0.05, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const d12 = Math.max(0.05, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const d23 = Math.max(0.05, Math.hypot(p3.x - p2.x, p3.y - p2.y));

    const t0 = 0;
    const t1 = t0 + Math.sqrt(d01);
    const t2 = t1 + Math.sqrt(d12);
    const t3 = t2 + Math.sqrt(d23);

    const segs = Math.max(2, Math.min(28, Math.ceil(d12 / stepPx)));
    const startJ = i === 0 ? 0 : 1;

    for (let j = startJ; j <= segs; j++) {
      const u = j / segs;
      const t = t1 + (t2 - t1) * u;

      const w01a = (t1 - t) / (t1 - t0);
      const w01b = (t - t0) / (t1 - t0);
      const a1x = w01a * p0.x + w01b * p1.x;
      const a1y = w01a * p0.y + w01b * p1.y;

      const w12a = (t2 - t) / (t2 - t1);
      const w12b = (t - t1) / (t2 - t1);
      const a2x = w12a * p1.x + w12b * p2.x;
      const a2y = w12a * p1.y + w12b * p2.y;

      const w23a = (t3 - t) / (t3 - t2);
      const w23b = (t - t2) / (t3 - t2);
      const a3x = w23a * p2.x + w23b * p3.x;
      const a3y = w23a * p2.y + w23b * p3.y;

      const w02a = (t2 - t) / (t2 - t0);
      const w02b = (t - t0) / (t2 - t0);
      const b1x = w02a * a1x + w02b * a2x;
      const b1y = w02a * a1y + w02b * a2y;

      const w13a = (t3 - t) / (t3 - t1);
      const w13b = (t - t1) / (t3 - t1);
      const b2x = w13a * a2x + w13b * a3x;
      const b2y = w13a * a2y + w13b * a3y;

      const cx = w12a * b1x + w12b * b2x;
      const cy = w12a * b1y + w12b * b2y;
      const cp = p1.p + (p2.p - p1.p) * u;

      out.push({ x: cx, y: cy, p: cp });
    }
  }

  return out;
}

export interface InkRenderOptions {
  variableWidth: boolean;
  startTaper: boolean;
  endTaper: boolean;
}

/**
 * Render a smooth, tapered, gap-free calligraphic or ballpoint stroke
 * as a single closed vector polygon filled with the 'nonzero' winding rule.
 */
export function renderSmoothInkFill(
  ctx: CanvasRenderingContext2D,
  pts: StrokePoint[],
  color: string,
  baseSize: number,
  opts: InkRenderOptions
): void {
  if (pts.length === 0) return;

  ctx.fillStyle = color;

  const stepPx = clamp(baseSize * 0.45, 1.1, 3.2);
  const samples = sampleCentripetalCatmullRom(pts, stepPx);
  const m = samples.length;

  if (m === 1) {
    const r = Math.max(0.65, baseSize * (opts.variableWidth ? 0.34 + samples[0].p * 0.3 : 0.48));
    ctx.beginPath();
    ctx.arc(samples[0].x, samples[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Cumulative arc length along spline
  const cumLen = new Float64Array(m);
  for (let i = 1; i < m; i++) {
    cumLen[i] = cumLen[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
  }
  const totalLen = cumLen[m - 1];

  if (totalLen < 0.7) {
    const r = Math.max(0.65, baseSize * 0.5);
    ctx.beginPath();
    ctx.arc(samples[0].x, samples[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Compute smoothly varying radius at every sample point
  const rawRadii = new Float64Array(m);
  const isShortAccent = totalLen < baseSize * 3.4;
  const startTaperDist = isShortAccent ? Math.min(totalLen * 0.16, baseSize * 0.9) : Math.min(totalLen * 0.22, baseSize * 2.1);
  const endTaperDist = isShortAccent ? Math.min(totalLen * 0.22, baseSize * 1.3) : Math.min(totalLen * 0.3, baseSize * 3.4);

  for (let i = 0; i < m; i++) {
    const p = clamp(samples[i].p, 0.2, 1.15);
    let r = opts.variableWidth
      ? Math.max(0.55, baseSize * (0.31 + p * 0.29))
      : Math.max(0.55, baseSize * 0.47);

    if (opts.startTaper && startTaperDist > 0.2 && cumLen[i] < startTaperDist) {
      const minScale = isShortAccent ? 0.78 : 0.56;
      r *= minScale + (1 - minScale) * smoothstep(cumLen[i] / startTaperDist);
    }
    const distFromEnd = totalLen - cumLen[i];
    if (opts.endTaper && endTaperDist > 0.2 && distFromEnd < endTaperDist) {
      const minScale = isShortAccent ? 0.58 : 0.28;
      r *= minScale + (1 - minScale) * smoothstep(distFromEnd / endTaperDist);
    }
    rawRadii[i] = r;
  }

  // 1-pass radius smoothing to guarantee zero beading / width steps
  const radii = new Float64Array(m);
  radii[0] = rawRadii[0];
  radii[m - 1] = rawRadii[m - 1];
  for (let i = 1; i < m - 1; i++) {
    radii[i] = rawRadii[i - 1] * 0.25 + rawRadii[i] * 0.5 + rawRadii[i + 1] * 0.25;
  }

  // Compute left & right offset contour points
  const leftX = new Float64Array(m);
  const leftY = new Float64Array(m);
  const rightX = new Float64Array(m);
  const rightY = new Float64Array(m);

  let lastNx = 0;
  let lastNy = 1;

  for (let i = 0; i < m; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(m - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.hypot(tx, ty);
    let nx = lastNx;
    let ny = lastNy;
    if (tLen > 1e-5) {
      nx = -ty / tLen;
      ny = tx / tLen;
      lastNx = nx;
      lastNy = ny;
    }
    const r = radii[i];
    leftX[i] = samples[i].x + nx * r;
    leftY[i] = samples[i].y + ny * r;
    rightX[i] = samples[i].x - nx * r;
    rightY[i] = samples[i].y - ny * r;
  }

  // Build single closed outline path with smooth quadratic midpoints + rounded tip caps
  ctx.beginPath();
  ctx.moveTo(leftX[0], leftY[0]);

  for (let i = 1; i < m - 1; i++) {
    const mx = (leftX[i] + leftX[i + 1]) * 0.5;
    const my = (leftY[i] + leftY[i + 1]) * 0.5;
    ctx.quadraticCurveTo(leftX[i], leftY[i], mx, my);
  }
  ctx.lineTo(leftX[m - 1], leftY[m - 1]);

  // Smooth rounded end cap
  const endR = radii[m - 1];
  const endAng = Math.atan2(leftY[m - 1] - samples[m - 1].y, leftX[m - 1] - samples[m - 1].x);
  ctx.arc(samples[m - 1].x, samples[m - 1].y, endR, endAng, endAng + Math.PI, true);

  for (let i = m - 2; i > 0; i--) {
    const mx = (rightX[i] + rightX[i - 1]) * 0.5;
    const my = (rightY[i] + rightY[i - 1]) * 0.5;
    ctx.quadraticCurveTo(rightX[i], rightY[i], mx, my);
  }
  ctx.lineTo(rightX[0], rightY[0]);

  // Smooth rounded start cap
  const startR = radii[0];
  const startAng = Math.atan2(rightY[0] - samples[0].y, rightX[0] - samples[0].x);
  ctx.arc(samples[0].x, samples[0].y, startR, startAng, startAng + Math.PI, true);

  ctx.closePath();
  // 'nonzero' fill rule prevents pinhole artifacts at tight loops or sharp folds
  ctx.fill('nonzero');
}
