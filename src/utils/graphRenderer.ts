import type { GraphData } from '../types/note';
import { compileMathExpr, numericalDerivative, numericalIntegral } from './mathParser';

export function createDefaultGraphData(): GraphData {
  return {
    functions: [
      { id: 'f1', expr: 'x^3 - 3x + 1', color: '#2563eb', visible: true },
      { id: 'f2', expr: 'x - 1', color: '#dc2626', visible: false },
    ],
    xMin: -5,
    xMax: 5,
    yMin: -4,
    yMax: 5,
    showGrid: true,
    showExtrema: true,
    showAsymptotes: true,
    integral: {
      enabled: false,
      fnIndex: 0,
      a: -1,
      b: 1,
    },
    darkBg: false,
  };
}

export function renderGraph(
  ctx: CanvasRenderingContext2D,
  data: GraphData,
  width: number,
  height: number
): { integralValue?: number } {
  const isDark = Boolean(data.darkBg);
  const bg = isDark ? '#0f172a' : '#ffffff';
  const gridCol = isDark ? 'rgba(148,163,184,0.16)' : '#e2e8f0';
  const axisCol = isDark ? '#e2e8f0' : '#1e293b';
  const textCol = isDark ? '#cbd5e1' : '#475569';

  const pad = { left: 38, right: 24, top: 24, bottom: 32 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { xMin, xMax, yMin, yMax } = data;
  const toX = (x: number) => pad.left + ((x - xMin) / (xMax - xMin)) * plotW;
  const toY = (y: number) => pad.top + ((yMax - y) / (yMax - yMin)) * plotH;

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Clip plot region
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.left, pad.top, plotW, plotH);
  ctx.clip();

  // Grid
  const xRange = xMax - xMin;
  const yRange = yMax - yMin;
  const niceStep = (range: number) => {
    const raw = range / 10;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    if (norm < 1.5) return mag;
    if (norm < 3.5) return 2 * mag;
    if (norm < 7.5) return 5 * mag;
    return 10 * mag;
  };
  const stepX = niceStep(xRange);
  const stepY = niceStep(yRange);

  if (data.showGrid) {
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    for (let x = Math.ceil(xMin / stepX) * stepX; x <= xMax; x += stepX) {
      const px = toX(x);
      ctx.beginPath();
      ctx.moveTo(px, pad.top);
      ctx.lineTo(px, pad.top + plotH);
      ctx.stroke();
    }
    for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax; y += stepY) {
      const py = toY(y);
      ctx.beginPath();
      ctx.moveTo(pad.left, py);
      ctx.lineTo(pad.left + plotW, py);
      ctx.stroke();
    }
  }

  // Axes
  const zeroX = toX(0);
  const zeroY = toY(0);
  ctx.strokeStyle = axisCol;
  ctx.fillStyle = axisCol;
  ctx.lineWidth = 1.8;

  if (yMin <= 0 && yMax >= 0) {
    ctx.beginPath();
    ctx.moveTo(pad.left, zeroY);
    ctx.lineTo(pad.left + plotW - 4, zeroY);
    ctx.stroke();
    // Arrow X
    ctx.beginPath();
    ctx.moveTo(pad.left + plotW, zeroY);
    ctx.lineTo(pad.left + plotW - 10, zeroY - 4.5);
    ctx.lineTo(pad.left + plotW - 10, zeroY + 4.5);
    ctx.closePath();
    ctx.fill();
  }
  if (xMin <= 0 && xMax >= 0) {
    ctx.beginPath();
    ctx.moveTo(zeroX, pad.top + plotH);
    ctx.lineTo(zeroX, pad.top + 4);
    ctx.stroke();
    // Arrow Y
    ctx.beginPath();
    ctx.moveTo(zeroX, pad.top);
    ctx.lineTo(zeroX - 4.5, pad.top + 10);
    ctx.lineTo(zeroX + 4.5, pad.top + 10);
    ctx.closePath();
    ctx.fill();
  }

  // Integral shaded area
  let integralValue: number | undefined;
  if (data.integral?.enabled) {
    const fnItem = data.functions[data.integral.fnIndex] ?? data.functions[0];
    if (fnItem && fnItem.expr.trim()) {
      const fn = compileMathExpr(fnItem.expr);
      const a = Math.min(data.integral.a, data.integral.b);
      const b = Math.max(data.integral.a, data.integral.b);
      integralValue = numericalIntegral(fn, data.integral.a, data.integral.b);

      const samples = 180;
      ctx.beginPath();
      ctx.moveTo(toX(a), toY(0));
      for (let i = 0; i <= samples; i++) {
        const x = a + ((b - a) * i) / samples;
        const y = fn(x);
        if (Number.isFinite(y)) {
          ctx.lineTo(toX(x), toY(Math.max(yMin - 5, Math.min(yMax + 5, y))));
        }
      }
      ctx.lineTo(toX(b), toY(0));
      ctx.closePath();
      ctx.fillStyle = `${fnItem.color}38`;
      ctx.fill();

      // Boundary dashed lines
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = fnItem.color;
      ctx.lineWidth = 1.4;
      for (const bound of [a, b]) {
        const yb = fn(bound);
        if (Number.isFinite(yb)) {
          ctx.beginPath();
          ctx.moveTo(toX(bound), toY(0));
          ctx.lineTo(toX(bound), toY(yb));
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // Plot each visible function
  const samples = Math.max(480, Math.round(plotW * 1.4));
  const dx = (xMax - xMin) / samples;

  for (const item of data.functions) {
    if (!item.visible || !item.expr.trim()) continue;
    const fn = compileMathExpr(item.expr);

    // Optional horizontal asymptote check (at large |x|)
    if (data.showAsymptotes) {
      const yPosInf = fn(1e5);
      const yPosInf2 = fn(2e5);
      if (
        Number.isFinite(yPosInf) &&
        Number.isFinite(yPosInf2) &&
        Math.abs(yPosInf - yPosInf2) < 1e-3 &&
        yPosInf > yMin &&
        yPosInf < yMax
      ) {
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        const py = toY(yPosInf);
        ctx.beginPath();
        ctx.moveTo(pad.left, py);
        ctx.lineTo(pad.left + plotW, py);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.strokeStyle = item.color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();

    let drawing = false;
    let prevY = NaN;
    let prevDeriv = NaN;
    const extremaPoints: { x: number; y: number }[] = [];
    const vertAsymptotes: number[] = [];

    for (let i = 0; i <= samples; i++) {
      const x = xMin + i * dx;
      const y = fn(x);
      const valid = Number.isFinite(y) && Math.abs(y) < 1e6;

      if (!valid) {
        drawing = false;
        prevY = NaN;
        continue;
      }

      // Detect vertical jump / asymptote
      if (drawing && Number.isFinite(prevY) && Math.abs(y - prevY) > yRange * 0.85 && Math.sign(y) !== Math.sign(prevY)) {
        if (data.showAsymptotes) {
          vertAsymptotes.push(x - dx * 0.5);
        }
        drawing = false;
      }

      const px = toX(x);
      const py = toY(y);

      if (!drawing) {
        ctx.moveTo(px, py);
        drawing = true;
      } else {
        ctx.lineTo(px, py);
      }

      // Detect local extrema via derivative sign change
      if (data.showExtrema && i > 2 && i < samples - 2 && y > yMin && y < yMax) {
        const d = numericalDerivative(fn, x);
        if (Number.isFinite(d) && Number.isFinite(prevDeriv) && prevDeriv * d < 0 && Math.abs(d) < 20) {
          // Refine slightly
          const ex = x - dx * 0.5;
          const ey = fn(ex);
          if (Number.isFinite(ey) && ey >= yMin && ey <= yMax) {
            if (!extremaPoints.some((p) => Math.abs(p.x - ex) < dx * 8)) {
              extremaPoints.push({ x: ex, y: ey });
            }
          }
        }
        prevDeriv = d;
      }

      prevY = y;
    }
    ctx.stroke();

    // Draw detected vertical asymptotes
    if (data.showAsymptotes && vertAsymptotes.length > 0) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      for (const vx of vertAsymptotes.slice(0, 4)) {
        const px = toX(vx);
        ctx.beginPath();
        ctx.moveTo(px, pad.top);
        ctx.lineTo(px, pad.top + plotH);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw extrema dots & coordinate labels
    if (data.showExtrema) {
      for (const ep of extremaPoints.slice(0, 6)) {
        const px = toX(ep.x);
        const py = toY(ep.y);
        // Dashed drop lines to axes
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = `${item.color}88`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, toY(0));
        ctx.moveTo(px, py);
        ctx.lineTo(toX(0), py);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = bg;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const fmt = (n: number) => (Math.abs(n) < 0.02 ? '0' : Number(n.toFixed(1)).toString());
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.fillStyle = item.color;
        ctx.fillText(`(${fmt(ep.x)}; ${fmt(ep.y)})`, px + 7, py - 7);
      }
    }
  }

  ctx.restore(); // end plot clip

  // Axis tick labels
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = textCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelYPos = yMin <= 0 && yMax >= 0 ? Math.min(pad.top + plotH - 14, Math.max(pad.top + 4, zeroY + 6)) : pad.top + plotH + 6;
  for (let x = Math.ceil(xMin / stepX) * stepX; x <= xMax; x += stepX) {
    if (Math.abs(x) < 1e-6) continue;
    const px = toX(x);
    if (px < pad.left + 12 || px > pad.left + plotW - 14) continue;
    ctx.fillText(Number(x.toFixed(2)).toString(), px, labelYPos);
  }

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const labelXPos = xMin <= 0 && xMax >= 0 ? Math.max(pad.left + 26, Math.min(pad.left + plotW - 8, zeroX - 6)) : pad.left - 6;
  for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax; y += stepY) {
    if (Math.abs(y) < 1e-6) continue;
    const py = toY(y);
    if (py < pad.top + 12 || py > pad.top + plotH - 12) continue;
    ctx.fillText(Number(y.toFixed(2)).toString(), labelXPos, py);
  }

  // O, x, y labels
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = axisCol;
  if (yMin <= 0 && yMax >= 0) {
    ctx.textAlign = 'right';
    ctx.fillText('x', pad.left + plotW - 4, zeroY - 12);
  }
  if (xMin <= 0 && xMax >= 0) {
    ctx.textAlign = 'left';
    ctx.fillText('y', zeroX + 9, pad.top + 8);
  }
  if (xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0) {
    ctx.textAlign = 'right';
    ctx.fillText('O', zeroX - 6, zeroY + 13);
  }

  // Legend box in top-left
  const visibleFns = data.functions.filter((f) => f.visible && f.expr.trim());
  if (visibleFns.length > 0) {
    let ly = pad.top + 8;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const f of visibleFns) {
      ctx.fillStyle = f.color;
      ctx.fillText(`y = ${f.expr}`, pad.left + 10, ly);
      ly += 17;
    }
    if (data.integral?.enabled && integralValue !== undefined && Number.isFinite(integralValue)) {
      ctx.fillStyle = isDark ? '#38bdf8' : '#0369a1';
      ctx.fillText(
        `∫[${data.integral.a}→${data.integral.b}] ≈ ${integralValue.toFixed(4)}`,
        pad.left + 10,
        ly + 2
      );
    }
  }

  // Border
  ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  ctx.restore();
  return { integralValue };
}

export function graphToDataURL(data: GraphData, width = 560, height = 420): string {
  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  renderGraph(ctx, data, width, height);
  return canvas.toDataURL('image/png');
}
