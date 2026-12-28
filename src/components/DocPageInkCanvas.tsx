import React, { useCallback, useEffect, useRef } from 'react';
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
  onChangeStrokes: (pageNumber: number, strokes: Stroke[], commitHistory?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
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
  onChangeStrokes,
  onUndo,
  onRedo,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);

  const strokesRef = useRef<Stroke[]>(strokes);
  strokesRef.current = strokes;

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

  const getBackingSize = useCallback(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(logicalWidth * renderScale * dpr));
    const h = Math.max(1, Math.round(logicalHeight * renderScale * dpr));
    return { w, h };
  }, [logicalHeight, logicalWidth, renderScale]);

  // Render committed strokes whenever page is visible or strokes/scale change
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
      renderStroke(ctx, s, false);
    }
  }, [getBackingSize, inView, logicalHeight, logicalWidth, strokes]);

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

    if (laserPointsRef.current.length > 0) {
      laserPointsRef.current = renderLaserTrail(ctx, laserPointsRef.current, performance.now());
    }
  }, [getBackingSize, inView, logicalHeight, logicalWidth]);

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

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;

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
    </div>
  );
};
