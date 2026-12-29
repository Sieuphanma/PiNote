import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardPaste, Copy, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import type { Stroke, StrokePoint, ToolType } from '../types/note';
import { uid } from '../db/storage';
import {
  hitTestStroke,
  isShapeToolType,
  renderLaserTrail,
  renderStroke,
  type LaserPoint,
} from '../utils/strokeRenderer';
import { extractPredictedPoints, InkStabilizer } from '../utils/inkEngine';
import type { ClipboardData } from './WhiteboardCanvas';

interface DocPageInkCanvasProps {
  pageNumber: number;
  logicalWidth: number;
  logicalHeight: number;
  cssWidth: number;
  cssHeight: number;
  renderScale: number;
  inView: boolean;
  interactive: boolean;
  strokes: Stroke[];
  tool: ToolType;
  color: string;
  size: number;
  palmRejection: boolean;
  pressureSensitivity: boolean;
  clipboard?: ClipboardData | null;
  onCopyToClipboard?: (data: ClipboardData) => void;
  onNotify?: (msg: string) => void;
  onChangeStrokes: (pageNumber: number, strokes: Stroke[], commitHistory?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
}

interface RectBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

const QUICK_RECOLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#7c3aed', '#f59e0b'];

function getStrokeBounds(stroke: Stroke): RectBox | null {
  if (!stroke.points || stroke.points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(3, stroke.size * 0.6);
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function rectsOverlap(a: RectBox, b: RectBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export const DocPageInkCanvas: React.FC<DocPageInkCanvasProps> = ({
  pageNumber,
  logicalWidth,
  logicalHeight,
  cssWidth,
  cssHeight,
  renderScale,
  inView,
  interactive,
  strokes,
  tool,
  color,
  size,
  palmRejection,
  pressureSensitivity,
  clipboard,
  onCopyToClipboard,
  onNotify,
  onChangeStrokes,
  onUndo,
  onRedo,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);

  const strokesRef = useRef<Stroke[]>(strokes);
  strokesRef.current = strokes;

  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(new Set());
  const marqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const pasteCountRef = useRef(0);

  const activeStrokeRef = useRef<Stroke | null>(null);
  const stabilizerRef = useRef<InkStabilizer | null>(null);
  const predictedPtsRef = useRef<StrokePoint[]>([]);
  const liveRafRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const erasedAnyRef = useRef(false);

  const touchMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const multiTouchStartRef = useRef<{ count: number; time: number; moved: boolean } | null>(null);

  const laserPointsRef = useRef<LaserPoint[]>([]);
  const laserStrokeIdRef = useRef(0);
  const laserRafRef = useRef<number | null>(null);

  // Clear selection when leaving lasso tool or doc draw mode
  useEffect(() => {
    if (tool !== 'lasso' || !interactive) {
      setSelectedStrokeIds((prev) => (prev.size > 0 ? new Set() : prev));
    }
  }, [interactive, tool]);

  // Drop stale selected IDs if strokes were undone/cleared externally
  useEffect(() => {
    setSelectedStrokeIds((prev) => {
      if (prev.size === 0) return prev;
      const existing = new Set(strokes.map((s) => s.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (existing.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [strokes]);

  useEffect(() => {
    pasteCountRef.current = 0;
  }, [clipboard]);

  const getBackingSize = useCallback(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(logicalWidth * renderScale * dpr));
    const h = Math.max(1, Math.round(logicalHeight * renderScale * dpr));
    return { w, h };
  }, [logicalHeight, logicalWidth, renderScale]);

  // Render committed strokes whenever page is visible or strokes/selection/scale change
  useEffect(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    if (!inView || logicalWidth <= 0 || logicalHeight <= 0) {
      if (canvas.width !== 0) canvas.width = 0;
      if (canvas.height !== 0) canvas.height = 0;
      return;
    }

    const { w, h } = getBackingSize();
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(w / logicalWidth, 0, 0, h / logicalHeight, 0, 0);
    ctx.clearRect(0, 0, logicalWidth, logicalHeight);
    for (const s of strokes) {
      renderStroke(ctx, s, selectedStrokeIds.has(s.id));
    }
  }, [getBackingSize, inView, logicalHeight, logicalWidth, selectedStrokeIds, strokes]);

  const redrawLiveLayer = useCallback(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas) return;
    if (!inView || logicalWidth <= 0 || logicalHeight <= 0) {
      if (canvas.width !== 0) canvas.width = 0;
      if (canvas.height !== 0) canvas.height = 0;
      return;
    }

    const { w, h } = getBackingSize();
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(w / logicalWidth, 0, 0, h / logicalHeight, 0, 0);
    ctx.clearRect(0, 0, logicalWidth, logicalHeight);

    if (activeStrokeRef.current) {
      const pred = predictedPtsRef.current;
      const displayStroke =
        pred.length > 0
          ? { ...activeStrokeRef.current, points: [...activeStrokeRef.current.points, ...pred] }
          : activeStrokeRef.current;
      renderStroke(ctx, displayStroke, false);
    }

    // Draw Snipping-Tool dashed rectangular marquee selection
    if (marqueeRef.current) {
      const { x1, y1, x2, y2 } = marqueeRef.current;
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);

      ctx.save();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = Math.max(1.2, 1.8 / Math.max(0.4, renderScale));
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.setLineDash([]);
      ctx.fillStyle = '#2563eb';
      const dot = Math.max(2, 2.6 / Math.max(0.4, renderScale));
      for (const [cx, cy] of [
        [rx, ry],
        [rx + rw, ry],
        [rx, ry + rh],
        [rx + rw, ry + rh],
      ]) {
        ctx.fillRect(cx - dot, cy - dot, dot * 2, dot * 2);
      }
      ctx.restore();
    }

    if (laserPointsRef.current.length > 0) {
      laserPointsRef.current = renderLaserTrail(ctx, laserPointsRef.current, performance.now());
    }
  }, [getBackingSize, inView, logicalHeight, logicalWidth, renderScale]);

  const scheduleLiveRedraw = useCallback(() => {
    if (liveRafRef.current !== null) return;
    liveRafRef.current = requestAnimationFrame(() => {
      liveRafRef.current = null;
      redrawLiveLayer();
    });
  }, [redrawLiveLayer]);

  useEffect(() => {
    if (!inView) {
      const live = liveCanvasRef.current;
      if (live && live.width !== 0) {
        live.width = 0;
        live.height = 0;
      }
    }
  }, [inView]);

  const startLaserLoop = useCallback(() => {
    if (laserRafRef.current !== null) return;
    const tick = () => {
      redrawLiveLayer();
      if (laserPointsRef.current.length > 0) {
        laserRafRef.current = requestAnimationFrame(tick);
      } else {
        laserRafRef.current = null;
      }
    };
    laserRafRef.current = requestAnimationFrame(tick);
  }, [redrawLiveLayer]);

  useEffect(() => {
    return () => {
      if (laserRafRef.current !== null) cancelAnimationFrame(laserRafRef.current);
      if (liveRafRef.current !== null) cancelAnimationFrame(liveRafRef.current);
    };
  }, []);

  const clientToLogical = useCallback(
    (clientX: number, clientY: number) => {
      const el = hostRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width)) * logicalWidth,
        y: ((clientY - rect.top) / Math.max(1, rect.height)) * logicalHeight,
      };
    },
    [logicalHeight, logicalWidth]
  );

  // Bounding box of selected strokes in logical coordinates
  const selectedBounds = useMemo<RectBox | null>(() => {
    if (selectedStrokeIds.size === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of strokes) {
      if (!selectedStrokeIds.has(s.id)) continue;
      const b = getStrokeBounds(s);
      if (!b) continue;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (!Number.isFinite(minX)) return null;
    return { minX: minX - 5, minY: minY - 5, maxX: maxX + 5, maxY: maxY + 5 };
  }, [selectedStrokeIds, strokes]);

  const deleteSelected = useCallback(() => {
    if (selectedStrokeIds.size === 0) return;
    const next = strokesRef.current.filter((s) => !selectedStrokeIds.has(s.id));
    setSelectedStrokeIds(new Set());
    onChangeStrokes(pageNumber, next, true);
  }, [onChangeStrokes, pageNumber, selectedStrokeIds]);

  const copySelected = useCallback(() => {
    if (selectedStrokeIds.size === 0 || !onCopyToClipboard) return false;
    const copied = strokesRef.current
      .filter((s) => selectedStrokeIds.has(s.id))
      .map((s) => JSON.parse(JSON.stringify(s)) as Stroke);
    if (copied.length === 0) return false;
    onCopyToClipboard({ strokes: copied, objects: [] });
    return true;
  }, [onCopyToClipboard, selectedStrokeIds]);

  const pasteClipboardStrokes = useCallback(() => {
    if (!clipboard || clipboard.strokes.length === 0) return false;
    pasteCountRef.current += 1;
    const offset = 16 * (((pasteCountRef.current - 1) % 6) + 1);
    const newIds = new Set<string>();
    const pasted: Stroke[] = clipboard.strokes.map((s) => {
      const nid = uid('dst');
      newIds.add(nid);
      return {
        ...JSON.parse(JSON.stringify(s)),
        id: nid,
        points: s.points.map((p) => ({ ...p, x: p.x + offset, y: p.y + offset })),
      };
    });
    onChangeStrokes(pageNumber, [...strokesRef.current, ...pasted], true);
    setSelectedStrokeIds(newIds);
    onNotify?.('Đã dán nét viết lên trang tài liệu!');
    return true;
  }, [clipboard, onChangeStrokes, onNotify, pageNumber]);

  const scaleSelectionBy = useCallback(
    (factor: number) => {
      if (!selectedBounds) return;
      const cx = (selectedBounds.minX + selectedBounds.maxX) / 2;
      const cy = (selectedBounds.minY + selectedBounds.maxY) / 2;
      const next = strokesRef.current.map((s) => {
        if (!selectedStrokeIds.has(s.id)) return s;
        return {
          ...s,
          size: Math.max(0.8, Math.min(36, Number((s.size * factor).toFixed(2)))),
          points: s.points.map((p) => ({
            ...p,
            x: cx + (p.x - cx) * factor,
            y: cy + (p.y - cy) * factor,
          })),
        };
      });
      onChangeStrokes(pageNumber, next, true);
    },
    [onChangeStrokes, pageNumber, selectedBounds, selectedStrokeIds]
  );

  const recolorSelected = useCallback(
    (newColor: string) => {
      const next = strokesRef.current.map((s) =>
        selectedStrokeIds.has(s.id) ? { ...s, color: newColor } : s
      );
      onChangeStrokes(pageNumber, next, true);
    },
    [onChangeStrokes, pageNumber, selectedStrokeIds]
  );

  // Keyboard shortcuts when strokes on this PDF/Word page are selected (Delete, Backspace, Ctrl+C, Esc)
  useEffect(() => {
    if (selectedStrokeIds.size === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
        return;
      }

      if (e.key === 'Escape') {
        setSelectedStrokeIds(new Set());
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelected, deleteSelected, selectedStrokeIds.size]);

  // Drag to move selected strokes smoothly
  const startSelectionMove = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const el = hostRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const unitX = logicalWidth / Math.max(1, rect.width);
    const unitY = logicalHeight / Math.max(1, rect.height);
    const startX = e.clientX;
    const startY = e.clientY;
    const origStrokes = strokesRef.current;
    let latestStrokes = origStrokes;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * unitX;
      const dy = (ev.clientY - startY) * unitY;
      if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) return;
      moved = true;
      latestStrokes = origStrokes.map((s) =>
        selectedStrokeIds.has(s.id)
          ? { ...s, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
          : s
      );
      onChangeStrokes(pageNumber, latestStrokes, false);
    };

    const onUp = () => {
      if (moved) {
        onChangeStrokes(pageNumber, latestStrokes, true);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag 4 corners to resize selected strokes
  const startSelectionResize = (e: React.PointerEvent, corner: ResizeCorner) => {
    e.preventDefault();
    e.stopPropagation();
    const el = hostRef.current;
    if (!el || !selectedBounds) return;
    const rect = el.getBoundingClientRect();
    const unitX = logicalWidth / Math.max(1, rect.width);
    const unitY = logicalHeight / Math.max(1, rect.height);
    const startX = e.clientX;
    const startY = e.clientY;
    const origBox = { ...selectedBounds };
    const origW = Math.max(16, origBox.maxX - origBox.minX);
    const origH = Math.max(16, origBox.maxY - origBox.minY);
    const anchorX = corner === 'nw' || corner === 'sw' ? origBox.maxX : origBox.minX;
    const anchorY = corner === 'nw' || corner === 'ne' ? origBox.maxY : origBox.minY;

    const origStrokes = strokesRef.current;
    let latestStrokes = origStrokes;
    let changed = false;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) * unitX;
      const dy = (ev.clientY - startY) * unitY;
      const signX = corner === 'ne' || corner === 'se' ? 1 : -1;
      const signY = corner === 'sw' || corner === 'se' ? 1 : -1;
      let sx = Math.max(0.15, (origW + signX * dx) / origW);
      let sy = Math.max(0.15, (origH + signY * dy) / origH);
      if (ev.shiftKey) {
        const uniform = Math.max(0.15, (sx + sy) / 2);
        sx = uniform;
        sy = uniform;
      }
      const sizeScale = Math.sqrt(sx * sy);
      changed = true;

      latestStrokes = origStrokes.map((s) => {
        if (!selectedStrokeIds.has(s.id)) return s;
        return {
          ...s,
          size: Math.max(0.8, Math.min(36, Number((s.size * sizeScale).toFixed(2)))),
          points: s.points.map((p) => ({
            ...p,
            x: anchorX + (p.x - anchorX) * sx,
            y: anchorY + (p.y - anchorY) * sy,
          })),
        };
      });
      onChangeStrokes(pageNumber, latestStrokes, false);
    };

    const onUp = () => {
      if (changed) {
        onChangeStrokes(pageNumber, latestStrokes, true);
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    if ((e.target as HTMLElement).closest('[data-doc-sel-control="true"]')) return;

    // Palm rejection: allow finger touch to scroll natively while stylus draws
    if (palmRejection && e.pointerType === 'touch') {
      return;
    }

    if (e.pointerType === 'touch') {
      touchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchMapRef.current.size >= 2) {
        activeStrokeRef.current = null;
        stabilizerRef.current = null;
        predictedPtsRef.current = [];
        marqueeRef.current = null;
        activePointerIdRef.current = null;
        redrawLiveLayer();
        multiTouchStartRef.current = {
          count: Math.max(touchMapRef.current.size, multiTouchStartRef.current?.count ?? 2),
          time: performance.now(),
          moved: false,
        };
        return;
      }
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();
    const pt = clientToLogical(e.clientX, e.clientY);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;

    // Rectangular Marquee Selection (Snipping Tool style — same as Whiteboard!)
    if (tool === 'lasso') {
      setSelectedStrokeIds(new Set());
      marqueeRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      redrawLiveLayer();
      return;
    }

    if (tool === 'laser') {
      laserStrokeIdRef.current += 1;
      laserPointsRef.current.push({
        x: pt.x,
        y: pt.y,
        time: performance.now(),
        strokeId: laserStrokeIdRef.current,
      });
      startLaserLoop();
      return;
    }

    if (tool === 'eraser-stroke' || tool === 'eraser-area') {
      erasedAnyRef.current = false;
      const radius = tool === 'eraser-area' ? Math.max(16, size * 3.6) : Math.max(10, size * 2.2);
      const filtered = strokesRef.current.filter((s) => !hitTestStroke(s, pt.x, pt.y, radius));
      if (filtered.length !== strokesRef.current.length) {
        erasedAnyRef.current = true;
        strokesRef.current = filtered;
        onChangeStrokes(pageNumber, filtered, false);
      }
      return;
    }

    const strokeTool = tool as Stroke['tool'];
    const strokeSize =
      strokeTool === 'highlighter'
        ? Math.max(14, size * 3.5)
        : strokeTool === 'chalk'
        ? Math.max(5, size * 1.6)
        : Math.max(1.2, size * 0.85);
    const evtTime = e.nativeEvent.timeStamp || performance.now();

    if (!isShapeToolType(strokeTool)) {
      const stab = new InkStabilizer(
        pt.x,
        pt.y,
        e.pressure,
        evtTime,
        e.pointerType,
        pressureSensitivity,
        1400 / Math.max(300, logicalWidth)
      );
      stabilizerRef.current = stab;
      predictedPtsRef.current = [];
      activeStrokeRef.current = {
        id: uid('dst'),
        tool: strokeTool,
        color,
        size: strokeSize,
        opacity: strokeTool === 'highlighter' ? 0.36 : 1,
        points: [stab.getInitialPoint()],
      };
    } else {
      stabilizerRef.current = null;
      predictedPtsRef.current = [];
      activeStrokeRef.current = {
        id: uid('dst'),
        tool: strokeTool,
        color,
        size: strokeSize,
        opacity: 1,
        points: [{ x: pt.x, y: pt.y, p: 0.7, t: evtTime }],
      };
    }
    redrawLiveLayer();
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!interactive) return;

    if (e.pointerType === 'touch' && touchMapRef.current.has(e.pointerId)) {
      const prev = touchMapRef.current.get(e.pointerId)!;
      if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 10 && multiTouchStartRef.current) {
        multiTouchStartRef.current.moved = true;
      }
      touchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchMapRef.current.size >= 2) return;
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();

    const rawPt = clientToLogical(e.clientX, e.clientY);

    if (tool === 'lasso') {
      if (marqueeRef.current) {
        marqueeRef.current.x2 = rawPt.x;
        marqueeRef.current.y2 = rawPt.y;
        redrawLiveLayer();
      }
      return;
    }

    if (tool === 'laser') {
      laserPointsRef.current.push({
        x: rawPt.x,
        y: rawPt.y,
        time: performance.now(),
        strokeId: laserStrokeIdRef.current,
      });
      startLaserLoop();
      return;
    }

    if (tool === 'eraser-stroke' || tool === 'eraser-area') {
      const radius = tool === 'eraser-area' ? Math.max(16, size * 3.6) : Math.max(10, size * 2.2);
      const filtered = strokesRef.current.filter((s) => !hitTestStroke(s, rawPt.x, rawPt.y, radius));
      if (filtered.length !== strokesRef.current.length) {
        erasedAnyRef.current = true;
        strokesRef.current = filtered;
        onChangeStrokes(pageNumber, filtered, false);
      }
      return;
    }

    const stroke = activeStrokeRef.current;
    if (!stroke) return;

    if (isShapeToolType(stroke.tool)) {
      const start = stroke.points[0];
      let end = rawPt;
      if (e.shiftKey) {
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        if (stroke.tool === 'line' || stroke.tool === 'dashed-line' || stroke.tool === 'arrow') {
          const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          end = { x: start.x + len * Math.cos(ang), y: start.y + len * Math.sin(ang) };
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          end = { x: start.x + Math.sign(dx || 1) * side, y: start.y + Math.sign(dy || 1) * side };
        }
      }
      stroke.points = [start, { x: end.x, y: end.y, p: 0.7 }];
      redrawLiveLayer();
      return;
    }

    const nativeEvt = e.nativeEvent as PointerEvent & { getPredictedEvents?: () => PointerEvent[] };
    const coalesced = nativeEvt.getCoalescedEvents ? nativeEvt.getCoalescedEvents() : [nativeEvt];
    const minDist = 0.45;
    const stab = stabilizerRef.current;

    for (const ce of coalesced) {
      const pt = clientToLogical(ce.clientX, ce.clientY);
      if (stab) {
        const sample = stab.pushSample(
          pt.x,
          pt.y,
          ce.pressure,
          ce.timeStamp || performance.now(),
          ce.pointerType || e.pointerType,
          minDist
        );
        if (sample) stroke.points.push(sample);
      } else {
        const last = stroke.points[stroke.points.length - 1];
        const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
        if (dist >= minDist) {
          stroke.points.push({ x: pt.x, y: pt.y, p: 0.68, t: ce.timeStamp || performance.now() });
        }
      }
    }

    if (stroke.tool === 'pen' || stroke.tool === 'fineliner') {
      predictedPtsRef.current = extractPredictedPoints(
        nativeEvt,
        stroke.points[stroke.points.length - 1],
        clientToLogical,
        28
      );
    } else {
      predictedPtsRef.current = [];
    }

    scheduleLiveRedraw();
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touchMapRef.current.delete(e.pointerId);
      if (touchMapRef.current.size === 0 && multiTouchStartRef.current) {
        const st = multiTouchStartRef.current;
        multiTouchStartRef.current = null;
        if (!st.moved && performance.now() - st.time < 320) {
          if (st.count === 2) onUndo();
          else if (st.count >= 3) onRedo();
        }
      }
    }

    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;

    if (tool === 'lasso') {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      redrawLiveLayer();
      if (!m) return;

      const w = Math.abs(m.x2 - m.x1);
      const h = Math.abs(m.y2 - m.y1);
      const hitIds = new Set<string>();

      if (w < 5 && h < 5) {
        // Single click: select topmost stroke under pointer
        for (let i = strokesRef.current.length - 1; i >= 0; i--) {
          if (hitTestStroke(strokesRef.current[i], m.x1, m.y1, 10)) {
            hitIds.add(strokesRef.current[i].id);
            break;
          }
        }
      } else {
        const selRect: RectBox = {
          minX: Math.min(m.x1, m.x2),
          minY: Math.min(m.y1, m.y2),
          maxX: Math.max(m.x1, m.x2),
          maxY: Math.max(m.y1, m.y2),
        };
        for (const s of strokesRef.current) {
          const sb = getStrokeBounds(s);
          if (sb && rectsOverlap(selRect, sb)) {
            hitIds.add(s.id);
          }
        }
      }

      setSelectedStrokeIds(hitIds);
      return;
    }

    if (tool === 'eraser-stroke' || tool === 'eraser-area') {
      if (erasedAnyRef.current) {
        onChangeStrokes(pageNumber, strokesRef.current, true);
        erasedAnyRef.current = false;
      }
      return;
    }

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      if (stabilizerRef.current) {
        const endPt = clientToLogical(e.clientX, e.clientY);
        const finalPt = stabilizerRef.current.finishAt(
          endPt.x,
          endPt.y,
          e.nativeEvent.timeStamp || performance.now()
        );
        if (finalPt) finished.points.push(finalPt);
      }
      activeStrokeRef.current = null;
      stabilizerRef.current = null;
      predictedPtsRef.current = [];
      if (liveRafRef.current !== null) {
        cancelAnimationFrame(liveRafRef.current);
        liveRafRef.current = null;
      }
      redrawLiveLayer();
      onChangeStrokes(pageNumber, [...strokesRef.current, finished], true);
    }
  };

  const cursorClass = !interactive
    ? ''
    : tool === 'highlighter'
    ? 'cursor-highlighter'
    : tool === 'laser'
    ? 'cursor-laser'
    : tool === 'eraser-stroke' || tool === 'eraser-area'
    ? 'cursor-eraser'
    : 'cursor-pen';

  const scaleX = cssWidth / Math.max(1, logicalWidth);
  const scaleY = cssHeight / Math.max(1, logicalHeight);
  const cssBox = selectedBounds
    ? {
        left: selectedBounds.minX * scaleX,
        top: selectedBounds.minY * scaleY,
        width: Math.max(20, (selectedBounds.maxX - selectedBounds.minX) * scaleX),
        height: Math.max(20, (selectedBounds.maxY - selectedBounds.minY) * scaleY),
      }
    : null;
  const toolbarBelow = cssBox ? cssBox.top < 46 : false;
  const hasStrokeClipboard = Boolean(clipboard && clipboard.strokes.length > 0);

  return (
    <div
      ref={hostRef}
      className={`doc-ink-overlay ${interactive ? 'interactive' : ''} ${
        palmRejection ? 'palm-reject' : ''
      } ${cursorClass}`}
      style={{ width: cssWidth, height: cssHeight }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <canvas
        ref={inkCanvasRef}
        className="doc-ink-canvas"
        style={{ width: cssWidth, height: cssHeight }}
      />
      <canvas
        ref={liveCanvasRef}
        className="doc-ink-canvas"
        style={{ width: cssWidth, height: cssHeight }}
      />

      {/* Dashed Rectangular Selection Box + Action Toolbar (same UX as Whiteboard!) */}
      {cssBox && (
        <div
          data-doc-sel-control="true"
          className="lasso-selection-box doc-selection-box"
          style={{
            left: cssBox.left,
            top: cssBox.top,
            width: cssBox.width,
            height: cssBox.height,
          }}
          onPointerDown={startSelectionMove}
        >
          {(['nw', 'ne', 'sw', 'se'] as ResizeCorner[]).map((corner) => (
            <div
              key={corner}
              data-doc-sel-control="true"
              className={`selection-handle ${corner}`}
              title="Kéo góc để phóng to / thu nhỏ (giữ Shift để giữ tỉ lệ)"
              onPointerDown={(e) => startSelectionResize(e, corner)}
            />
          ))}

          <div
            data-doc-sel-control="true"
            className={`lasso-toolbar doc-lasso-toolbar ${toolbarBelow ? 'below' : ''}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {onCopyToClipboard && (
              <button type="button" onClick={() => copySelected()} title="Sao chép (Ctrl+C)">
                <Copy size={13} />
                <span>Copy</span>
              </button>
            )}
            {hasStrokeClipboard && (
              <button type="button" onClick={() => pasteClipboardStrokes()} title="Dán">
                <ClipboardPaste size={13} />
                <span>Paste</span>
              </button>
            )}
            <div className="lasso-toolbar-divider" />
            <button type="button" onClick={() => scaleSelectionBy(1.15)} title="Phóng to (+15%)">
              <ZoomIn size={13} />
            </button>
            <button type="button" onClick={() => scaleSelectionBy(0.87)} title="Thu nhỏ (-15%)">
              <ZoomOut size={13} />
            </button>
            <div className="lasso-toolbar-divider" />
            {QUICK_RECOLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="lasso-color-dot"
                style={{ background: c }}
                title="Đổi màu nét chọn"
                onClick={() => recolorSelected(c)}
              />
            ))}
            <div className="lasso-toolbar-divider" />
            <button type="button" className="danger" onClick={deleteSelected} title="Xóa nhanh (Delete)">
              <Trash2 size={13} />
              <span>Xóa</span>
            </button>
            <button
              type="button"
              className="done-btn"
              onClick={() => setSelectedStrokeIds(new Set())}
              title="Bỏ chọn (Esc)"
            >
              <Check size={13} />
              <span>Xong</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
