import type { Stroke, StrokePoint, ToolType } from '../types/note';
import { renderSmoothInkFill } from './inkEngine';

export interface LaserPoint {
  x: number;
  y: number;
  time: number;
  strokeId: number;
}

export function isShapeToolType(tool: ToolType | Stroke['tool']): boolean {
  return (
    tool === 'line' ||
    tool === 'dashed-line' ||
    tool === 'arrow' ||
    tool === 'rect' ||
    tool === 'ellipse' ||
    tool === 'triangle' ||
    tool === 'axes2d'
  );
}

export function isDrawableBoardTool(tool: ToolType): boolean {
  return tool !== 'hand' && tool !== 'lasso' && tool !== 'text';
}

export function renderLaserTrail(
  ctx: CanvasRenderingContext2D,
  points: LaserPoint[],
  now = performance.now(),
  lifetime = 1500
): LaserPoint[] {
  const alive = points.filter((p) => now - p.time < lifetime);
  if (alive.length <= 1) return alive;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < alive.length; i++) {
    const prev = alive[i - 1];
    const curr = alive[i];
    if (prev.strokeId !== curr.strokeId) continue;
    const alpha = Math.max(0, 1 - (now - curr.time) / lifetime);
    ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.45})`;
    ctx.lineWidth = 14 * alpha + 3;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.95})`;
    ctx.lineWidth = 4 * alpha + 1;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  }
  const head = alive[alive.length - 1];
  const headAlpha = Math.max(0, 1 - (now - head.time) / lifetime);
  ctx.fillStyle = `rgba(239, 68, 68, ${headAlpha})`;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 255, 255, ${headAlpha})`;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return alive;
}

/**
 * High-performance smooth stroke & 2D geometry renderer.
 * Supports pressure-sensitive tapered pen ink, fineliner, textured chalk,
 * translucent highlighter, and clean 2D geometric shapes.
 */
export function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  isSelected = false
): void {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = stroke.opacity;

  if (stroke.tool === 'highlighter') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = Math.min(stroke.opacity, 0.36);
  }

  // Highlight selection glow if selected by lasso
  if (isSelected) {
    ctx.shadowColor = '#3b82f6';
    ctx.shadowBlur = 8;
  }

  switch (stroke.tool) {
    case 'pen': {
      renderSmoothInkFill(ctx, pts, stroke.color, stroke.size, {
        variableWidth: true,
        startTaper: true,
        endTaper: true,
      });
      break;
    }

    case 'fineliner': {
      renderSmoothInkFill(ctx, pts, stroke.color, stroke.size, {
        variableWidth: false,
        startTaper: true,
        endTaper: true,
      });
      break;
    }

    case 'highlighter': {
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      if (pts.length === 1) {
        ctx.fillStyle = stroke.color;
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, stroke.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i].x + pts[i + 1].x) / 2;
          const midY = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      break;
    }

    case 'chalk': {
      renderChalkStroke(ctx, pts, stroke.color, stroke.size);
      break;
    }

    case 'line':
    case 'dashed-line':
    case 'arrow': {
      const a = pts[0];
      const b = pts[pts.length - 1];
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      if (stroke.tool === 'dashed-line') {
        ctx.setLineDash([stroke.size * 3.2, stroke.size * 2.2]);
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (stroke.tool === 'arrow') {
        ctx.setLineDash([]);
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const headLen = Math.max(12, stroke.size * 4.2);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - headLen * Math.cos(ang - 0.38), b.y - headLen * Math.sin(ang - 0.38));
        ctx.lineTo(b.x - headLen * Math.cos(ang + 0.38), b.y - headLen * Math.sin(ang + 0.38));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'rect': {
      const a = pts[0];
      const b = pts[pts.length - 1];
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.strokeRect(
        Math.min(a.x, b.x),
        Math.min(a.y, b.y),
        Math.abs(b.x - a.x),
        Math.abs(b.y - a.y)
      );
      break;
    }

    case 'ellipse': {
      const a = pts[0];
      const b = pts[pts.length - 1];
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const rx = Math.max(1, Math.abs(b.x - a.x) / 2);
      const ry = Math.max(1, Math.abs(b.y - a.y) / 2);
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'triangle': {
      const a = pts[0];
      const b = pts[pts.length - 1];
      const topX = (a.x + b.x) / 2;
      const topY = Math.min(a.y, b.y);
      const botY = Math.max(a.y, b.y);
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(Math.max(a.x, b.x), botY);
      ctx.lineTo(Math.min(a.x, b.x), botY);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'axes2d': {
      const a = pts[0];
      const b = pts[pts.length - 1];
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      // X-axis
      ctx.beginPath();
      ctx.moveTo(minX, cy);
      ctx.lineTo(maxX, cy);
      // Y-axis
      ctx.moveTo(cx, maxY);
      ctx.lineTo(cx, minY);
      ctx.stroke();
      // Arrowheads
      const arr = Math.max(9, stroke.size * 3.4);
      ctx.beginPath();
      ctx.moveTo(maxX, cy);
      ctx.lineTo(maxX - arr, cy - arr * 0.45);
      ctx.lineTo(maxX - arr, cy + arr * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx, minY);
      ctx.lineTo(cx - arr * 0.45, minY + arr);
      ctx.lineTo(cx + arr * 0.45, minY + arr);
      ctx.closePath();
      ctx.fill();
      // O, x, y labels
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('x', maxX - 10, cy + 18);
      ctx.fillText('y', cx + 10, minY + 14);
      ctx.fillText('O', cx - 18, cy + 18);
      break;
    }
  }

  ctx.restore();
}

function renderChalkStroke(
  ctx: CanvasRenderingContext2D,
  pts: StrokePoint[],
  color: string,
  baseSize: number
): void {
  // Multi-pass soft grainy chalk effect (deterministic pseudo-random by index so no jitter!)
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = baseSize * 1.15;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2;
    const my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  ctx.stroke();

  // Subtle chalk dust speckles
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.32;
  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i];
    const seed = Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453;
    const r1 = (seed - Math.floor(seed)) - 0.5;
    const r2 = (Math.sin(seed) * 0.5);
    ctx.fillRect(p.x + r1 * baseSize * 1.2, p.y + r2 * baseSize * 1.2, 1.8, 1.8);
  }
}

export function hitTestStroke(stroke: Stroke, x: number, y: number, radius: number): boolean {
  const pts = stroke.points;
  if (pts.length === 0) return false;
  const hitR = Math.max(radius, stroke.size * 0.7 + 6);
  const hitR2 = hitR * hitR;

  if (
    stroke.tool === 'line' ||
    stroke.tool === 'dashed-line' ||
    stroke.tool === 'arrow'
  ) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    return distToSegmentSq(x, y, a.x, a.y, b.x, b.y) <= hitR2;
  }

  if (stroke.tool === 'rect' || stroke.tool === 'ellipse' || stroke.tool === 'triangle' || stroke.tool === 'axes2d') {
    const a = pts[0];
    const b = pts[pts.length - 1];
    const minX = Math.min(a.x, b.x) - hitR;
    const maxX = Math.max(a.x, b.x) + hitR;
    const minY = Math.min(a.y, b.y) - hitR;
    const maxY = Math.max(a.y, b.y) + hitR;
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  }

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy <= hitR2) return true;
    if (i > 0) {
      const prev = pts[i - 1];
      if (distToSegmentSq(x, y, prev.x, prev.y, p.x, p.y) <= hitR2) return true;
    }
  }
  return false;
}

function distToSegmentSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * (x2 - x1);
  const projY = y1 + t * (y2 - y1);
  return (px - projX) ** 2 + (py - projY) ** 2;
}

export function pointInPolygon(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
