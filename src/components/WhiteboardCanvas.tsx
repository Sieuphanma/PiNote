import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Edit3,
  Move,
  Plus,
  RotateCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasObject, Page, Stroke, StrokePoint, ToolType } from '../types/note';
import { renderPaperTemplate } from '../utils/templates';
import {
  hitTestStroke,
  isDrawableBoardTool,
  isShapeToolType,
  renderLaserTrail,
  renderStroke,
  type LaserPoint,
} from '../utils/strokeRenderer';
import { extractPredictedPoints, InkStabilizer } from '../utils/inkEngine';
import { renderGeometry3D } from '../utils/geometry3d';
import { renderGraph } from '../utils/graphRenderer';
import { renderVariationTable } from '../utils/variationRenderer';
import { uid } from '../db/storage';
import { MathText } from './MathText';

export interface ClipboardData {
  strokes: Stroke[];
  objects: CanvasObject[];
}

export interface WhiteboardHandle {
  getCompositeCanvas: () => HTMLCanvasElement | null;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  fitWidth: () => void;
  pasteFromClipboard: () => void;
}

interface WhiteboardCanvasProps {
  notebookId: string;
  pages: Page[];
  page: Page;
  scrollRequest?: { pageId: string; seq: number };
  tool: ToolType;
  color: string;
  size: number;
  palmRejection: boolean;
  pressureSensitivity: boolean;
  showRuler: boolean;
  presentationMode: boolean;
  clipboard: ClipboardData | null;
  onSelectPage: (pageId: string) => void;
  onAutoAppendPage: () => void;
  onChangeStrokes: (strokes: Stroke[], commitHistory?: boolean, targetPageId?: string) => void;
  onChangeObjects: (objects: CanvasObject[], commitHistory?: boolean, targetPageId?: string) => void;
  onChangePageContent: (
    strokes: Stroke[],
    objects: CanvasObject[],
    commitHistory?: boolean,
    targetPageId?: string
  ) => void;
  onCopyToClipboard: (data: ClipboardData) => void;
  onNotify?: (msg: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onEditObject: (obj: CanvasObject) => void;
  onZoomChange?: (zoom: number) => void;
}

interface RectBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

const PAGE_GAP = 40;
const QUICK_RECOLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#7c3aed', '#f59e0b', '#ffffff'];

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
  const pad = Math.max(4, stroke.size * 0.6);
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function rectsOverlap(a: RectBox, b: RectBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

// Lightweight memoized preview renderer for non-active pages in the continuous vertical stack
const PagePreviewSheet: React.FC<{
  page: Page;
  pageNumber: number;
  top: number;
  isNearView: boolean;
}> = React.memo(({ page, pageNumber, top, isNearView }) => {
  const bgRef = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isNearView) return;
    const canvas = bgRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(page.width * dpr);
    canvas.height = Math.round(page.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPaperTemplate(ctx, page.template, page.width, page.height);

    if (page.backgroundImage) {
      let cancelled = false;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        const ratio = Math.min(page.width / img.width, page.height / img.height);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ctx.drawImage(img, (page.width - w) / 2, (page.height - h) / 2, w, h);
      };
      img.src = page.backgroundImage;
      return () => {
        cancelled = true;
      };
    }
  }, [isNearView, page.backgroundImage, page.height, page.template, page.width]);

  useEffect(() => {
    if (!isNearView) return;
    const canvas = inkRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(page.width * dpr);
    canvas.height = Math.round(page.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, page.width, page.height);
    for (const stroke of page.strokes) {
      renderStroke(ctx, stroke, false);
    }
  }, [isNearView, page.height, page.strokes, page.width]);

  return (
    <div
      className="page-sheet preview-sheet"
      data-board-page-id={page.id}
      style={{
        width: page.width,
        height: page.height,
        top,
        left: 0,
      }}
    >
      <div className="board-page-tag">Trang {pageNumber}</div>
      {isNearView && (
        <>
          <canvas
            ref={bgRef}
            className="sheet-canvas pointer-none"
            style={{ width: page.width, height: page.height }}
          />
          <div className="sheet-objects-layer">
            {page.objects.map((obj) => (
              <div
                key={obj.id}
                className="canvas-obj"
                style={{
                  left: obj.x,
                  top: obj.y,
                  width: obj.width,
                  height: obj.height,
                }}
              >
                {obj.type === 'text' ? (
                  <div
                    className="obj-text-display"
                    style={{
                      fontSize: obj.fontSize ?? 20,
                      color: obj.textColor ?? '#0f172a',
                      background: obj.bgColor ?? 'transparent',
                    }}
                  >
                    <MathText text={obj.text || ''} />
                  </div>
                ) : (
                  <img
                    src={obj.src}
                    alt={obj.caption || obj.type}
                    className="obj-img"
                    draggable={false}
                  />
                )}
              </div>
            ))}
          </div>
          <canvas
            ref={inkRef}
            className="sheet-canvas pointer-none"
            style={{ width: page.width, height: page.height }}
          />
        </>
      )}
    </div>
  );
});
PagePreviewSheet.displayName = 'PagePreviewSheet';

export const WhiteboardCanvas = React.forwardRef<WhiteboardHandle, WhiteboardCanvasProps>(
  (
    {
      notebookId,
      pages,
      page,
      scrollRequest,
      tool,
      color,
      size,
      palmRejection,
      pressureSensitivity,
      showRuler,
      presentationMode,
      clipboard,
      onSelectPage,
      onAutoAppendPage,
      onChangeStrokes,
      onChangeObjects,
      onChangePageContent,
      onCopyToClipboard,
      onNotify,
      onUndo,
      onRedo,
      onEditObject,
      onZoomChange,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const bgCanvasRef = useRef<HTMLCanvasElement>(null);
    const inkCanvasRef = useRef<HTMLCanvasElement>(null);
    const liveCanvasRef = useRef<HTMLCanvasElement>(null);

    const [zoom, setZoom] = useState(0.72);
    const [settledZoom, setSettledZoom] = useState(0.72);
    const [pan, setPan] = useState({ x: 32, y: 24 });

    useEffect(() => {
      const t = window.setTimeout(() => setSettledZoom(zoom), 120);
      return () => clearTimeout(t);
    }, [zoom]);

    const inkDpr = useMemo(() => {
      const base = Math.max(1.5, (window.devicePixelRatio || 1) * Math.max(1, settledZoom));
      const safeMaxBySize = Math.min(2.5, 4080 / Math.max(page.width, page.height));
      return Math.min(safeMaxBySize, base);
    }, [page.height, page.width, settledZoom]);
    const [spaceDown, setSpaceDown] = useState(false);
    const [containerHeight, setContainerHeight] = useState(800);
    const [overscrollHint, setOverscrollHint] = useState(false);

    // Unified selection states (supports both strokes AND embedded objects together!)
    const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(new Set());
    const [selectedObjectIds, setSelectedObjectIds] = useState<Set<string>>(new Set());
    const [editingTextId, setEditingTextId] = useState<string | null>(null);

    // Virtual ruler state (active page coordinates)
    const [ruler, setRuler] = useState({ x: 320, y: 420, angle: 0, length: 520 });
    const rulerDragRef = useRef<{
      mode: 'move' | 'rotate';
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origAngle: number;
    } | null>(null);

    // Continuous vertical stack geometry
    const pageLayouts = useMemo(() => {
      const list: { page: Page; index: number; top: number; bottom: number }[] = [];
      let y = 0;
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        list.push({ page: p, index: i, top: y, bottom: y + p.height });
        y += p.height + PAGE_GAP;
      }
      return list;
    }, [pages]);

    const totalWorldHeight =
      pageLayouts.length > 0 ? pageLayouts[pageLayouts.length - 1].bottom : page.height;
    const activeLayout = pageLayouts.find((l) => l.page.id === page.id) ?? pageLayouts[0];
    const activeTop = activeLayout?.top ?? 0;
    const activePageIndex = activeLayout?.index ?? 0;

    // Keep latest layout & pan refs for smooth wheel/pointer handling
    const pageLayoutsRef = useRef(pageLayouts);
    pageLayoutsRef.current = pageLayouts;
    const panRef = useRef(pan);
    panRef.current = pan;
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;
    const activePageIdRef = useRef(page.id);
    activePageIdRef.current = page.id;

    // Auto-append overscroll tracking
    const overscrollDownRef = useRef(0);
    const overscrollResetTimerRef = useRef<number | null>(null);
    const lastAutoAppendRef = useRef(0);
    const suppressScrollSpyUntilRef = useRef(0);

    // Track which page a live stroke/marquee/eraser/laser belongs to (supports direct pen-down on any visible page!)
    const drawingTargetRef = useRef<{ pageId: string; top: number; strokes: Stroke[]; objects: CanvasObject[] }>({
      pageId: page.id,
      top: activeTop,
      strokes: page.strokes,
      objects: page.objects,
    });

    // Drawing & selection refs (kept in refs for 60–120Hz zero-re-render smoothness)
    const activeStrokeRef = useRef<Stroke | null>(null);
    const stabilizerRef = useRef<InkStabilizer | null>(null);
    const predictedPtsRef = useRef<StrokePoint[]>([]);
    const liveRafRef = useRef<number | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const marqueeRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
    const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
    const erasedAnyRef = useRef(false);
    const pasteCountRef = useRef(0);

    const currentStrokesRef = useRef<Stroke[]>(page.strokes);
    currentStrokesRef.current = page.strokes;
    const currentObjectsRef = useRef<CanvasObject[]>(page.objects);
    currentObjectsRef.current = page.objects;
    const clipboardRef = useRef<ClipboardData | null>(clipboard);
    clipboardRef.current = clipboard;

    useEffect(() => {
      pasteCountRef.current = 0;
    }, [clipboard]);

    const userManualZoomRef = useRef(false);
    const lastContainerWRef = useRef(0);
    const pageWidthRef = useRef(page.width);
    pageWidthRef.current = page.width;

    // Track container size for virtualization, scroll bounds & responsive auto-fit on resize
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const updateSize = () => {
        const w = el.clientWidth;
        const h = el.clientHeight || 800;
        setContainerHeight(h);
        if (w > 60 && lastContainerWRef.current > 0 && Math.abs(w - lastContainerWRef.current) > 16) {
          const pw = pageWidthRef.current;
          const pad = w < 640 ? 20 : 48;
          const availW = Math.max(200, w - pad);
          const oldZ = zoomRef.current;
          const anchorWorldY = -panRef.current.y / Math.max(0.1, oldZ);
          if (!userManualZoomRef.current) {
            const nextZ = Math.max(0.25, Math.min(1.4, Number((availW / pw).toFixed(3))));
            setZoom(nextZ);
            onZoomChange?.(nextZ);
            const nextX = Math.max(10, (w - pw * nextZ) / 2);
            const nextY = Math.min(28, -anchorWorldY * nextZ);
            setPan({ x: nextX, y: nextY });
          } else if (pw * oldZ < w) {
            setPan((prev) => ({ x: Math.max(10, (w - pw * oldZ) / 2), y: prev.y }));
          }
        }
        if (w > 60) lastContainerWRef.current = w;
      };
      updateSize();
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }, [onZoomChange]);

    // Multi-touch gesture tracking (2-finger Undo, 3-finger Redo, Pinch Zoom)
    const touchMapRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const multiTouchStartRef = useRef<{
      count: number;
      time: number;
      moved: boolean;
      initDist: number;
      initZoom: number;
      initMidX: number;
      initMidY: number;
      initPanX: number;
      initPanY: number;
    } | null>(null);

    // Laser trail animation
    const laserPointsRef = useRef<LaserPoint[]>([]);
    const laserStrokeIdRef = useRef(0);
    const laserRafRef = useRef<number | null>(null);

    // Single-object drag/resize (used in Hand / Text mode or via individual object header)
    const objDragRef = useRef<{
      id: string;
      mode: 'move' | 'resize';
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      latestObjects: CanvasObject[];
    } | null>(null);

    const updateZoom = useCallback(
      (next: number) => {
        const clamped = Math.max(0.25, Math.min(3.5, Number(next.toFixed(3))));
        setZoom(clamped);
        onZoomChange?.(clamped);
      },
      [onZoomChange]
    );

    const clampPanY = useCallback(
      (rawY: number, currentZoom: number) => {
        const vh = containerRef.current?.clientHeight || containerHeight;
        const maxPanY = 28;
        const minPanY = Math.min(24, vh - totalWorldHeight * currentZoom - 110);
        return {
          y: Math.max(minPanY, Math.min(maxPanY, rawY)),
          minPanY,
          maxPanY,
        };
      },
      [containerHeight, totalWorldHeight]
    );

    const syncActivePageFromPan = useCallback(
      (nextPanY: number, currentZoom: number) => {
        if (performance.now() < suppressScrollSpyUntilRef.current) return;
        const layouts = pageLayoutsRef.current;
        if (layouts.length <= 1) return;
        const vh = containerRef.current?.clientHeight || containerHeight;
        const probeWorldY = (vh * 0.42 - nextPanY) / currentZoom;

        let best = layouts[0];
        let bestDist = Infinity;
        for (const l of layouts) {
          if (probeWorldY >= l.top - PAGE_GAP / 2 && probeWorldY <= l.bottom + PAGE_GAP / 2) {
            best = l;
            break;
          }
          const center = (l.top + l.bottom) / 2;
          const dist = Math.abs(center - probeWorldY);
          if (dist < bestDist) {
            bestDist = dist;
            best = l;
          }
        }
        if (best && best.page.id !== activePageIdRef.current) {
          onSelectPage(best.page.id);
        }
      },
      [containerHeight, onSelectPage]
    );

    const triggerAutoAppendIfOverscrolled = useCallback(
      (deltaDown: number) => {
        if (deltaDown <= 0) {
          overscrollDownRef.current = 0;
          setOverscrollHint(false);
          return;
        }
        overscrollDownRef.current += deltaDown;
        setOverscrollHint(true);
        if (overscrollResetTimerRef.current) clearTimeout(overscrollResetTimerRef.current);
        overscrollResetTimerRef.current = window.setTimeout(() => {
          overscrollDownRef.current = 0;
          setOverscrollHint(false);
        }, 900);

        const now = performance.now();
        if (overscrollDownRef.current >= 140 && now - lastAutoAppendRef.current > 750) {
          overscrollDownRef.current = 0;
          setOverscrollHint(false);
          lastAutoAppendRef.current = now;
          suppressScrollSpyUntilRef.current = now + 400;
          onAutoAppendPage();
        }
      },
      [onAutoAppendPage]
    );

    const fitWidth = useCallback(() => {
      const el = containerRef.current;
      if (!el) return;
      userManualZoomRef.current = false;
      const pad = el.clientWidth < 640 ? 20 : 48;
      const availW = Math.max(200, el.clientWidth - pad);
      const nextZ = Math.max(0.25, Math.min(1.4, availW / page.width));
      updateZoom(nextZ);
      const offsetX = Math.max(10, (el.clientWidth - page.width * nextZ) / 2);
      const targetY = 24 - activeTop * nextZ;
      setPan({ x: offsetX, y: targetY });
      lastContainerWRef.current = el.clientWidth;
    }, [activeTop, page.width, updateZoom]);

    // Scroll cleanly to a specific page ONLY on explicit navigation (<, >, typed page + Enter, sidebar click, + Trang mới)
    const lastHandledScrollSeqRef = useRef<number>(0);
    useEffect(() => {
      if (!scrollRequest || scrollRequest.seq === 0) return;
      if (scrollRequest.seq === lastHandledScrollSeqRef.current) return;
      const target = pageLayouts.find((l) => l.page.id === scrollRequest.pageId);
      if (!target) return;
      lastHandledScrollSeqRef.current = scrollRequest.seq;
      suppressScrollSpyUntilRef.current = performance.now() + 350;
      const z = zoomRef.current;
      const targetPanY = 24 - target.top * z;
      setPan((prev) => ({ x: prev.x, y: targetPanY }));
    }, [scrollRequest, pageLayouts]);

    // Copy selected strokes + objects to App clipboard
    const copySelected = useCallback(() => {
      const copiedStrokes = currentStrokesRef.current
        .filter((s) => selectedStrokeIds.has(s.id))
        .map((s) => JSON.parse(JSON.stringify(s)) as Stroke);
      const copiedObjects = currentObjectsRef.current
        .filter((o) => selectedObjectIds.has(o.id))
        .map((o) => JSON.parse(JSON.stringify(o)) as CanvasObject);

      if (copiedStrokes.length === 0 && copiedObjects.length === 0) return false;
      onCopyToClipboard({ strokes: copiedStrokes, objects: copiedObjects });
      return true;
    }, [onCopyToClipboard, selectedObjectIds, selectedStrokeIds]);

    // Paste from App clipboard onto current page and select pasted items
    const pasteFromClipboard = useCallback(() => {
      const clip = clipboardRef.current;
      if (!clip || (clip.strokes.length === 0 && clip.objects.length === 0)) return false;

      pasteCountRef.current += 1;
      const offset = 28 * ((pasteCountRef.current - 1) % 8 + 1);

      const newStrokeIds = new Set<string>();
      const pastedStrokes: Stroke[] = clip.strokes.map((s) => {
        const nid = uid('st');
        newStrokeIds.add(nid);
        return {
          ...JSON.parse(JSON.stringify(s)),
          id: nid,
          points: s.points.map((p) => ({ ...p, x: p.x + offset, y: p.y + offset })),
        };
      });

      const newObjectIds = new Set<string>();
      const pastedObjects: CanvasObject[] = clip.objects.map((o) => {
        const nid = uid('obj');
        newObjectIds.add(nid);
        return {
          ...JSON.parse(JSON.stringify(o)),
          id: nid,
          x: Math.round(o.x + offset),
          y: Math.round(o.y + offset),
        };
      });

      onChangePageContent(
        [...currentStrokesRef.current, ...pastedStrokes],
        [...currentObjectsRef.current, ...pastedObjects],
        true
      );
      setSelectedStrokeIds(newStrokeIds);
      setSelectedObjectIds(newObjectIds);
      onNotify?.('Đã dán đối tượng! Bạn có thể kéo để di chuyển hoặc kéo góc để phóng to.');
      return true;
    }, [onChangePageContent, onNotify]);

    // Delete all selected strokes & objects atomically
    const deleteSelected = useCallback(() => {
      if (selectedStrokeIds.size === 0 && selectedObjectIds.size === 0) return;
      const nextStrokes = currentStrokesRef.current.filter((s) => !selectedStrokeIds.has(s.id));
      const nextObjects = currentObjectsRef.current.filter((o) => !selectedObjectIds.has(o.id));
      setSelectedStrokeIds(new Set());
      setSelectedObjectIds(new Set());
      onChangePageContent(nextStrokes, nextObjects, true);
    }, [onChangePageContent, selectedObjectIds, selectedStrokeIds]);

    useImperativeHandle(
      ref,
      () => ({
        getCompositeCanvas: () => {
          const out = document.createElement('canvas');
          out.width = page.width;
          out.height = page.height;
          const ctx = out.getContext('2d');
          if (!ctx) return null;
          if (bgCanvasRef.current) ctx.drawImage(bgCanvasRef.current, 0, 0, page.width, page.height);
          for (const obj of page.objects) {
            ctx.save();
            if (obj.type === 'geometry3d' && obj.geometry3d) {
              ctx.translate(obj.x, obj.y);
              renderGeometry3D(ctx, obj.geometry3d, obj.width, obj.height);
            } else if (obj.type === 'graph' && obj.graph) {
              ctx.translate(obj.x, obj.y);
              renderGraph(ctx, obj.graph, obj.width, obj.height);
            } else if (obj.type === 'variation' && obj.variation) {
              ctx.translate(obj.x, obj.y);
              renderVariationTable(ctx, obj.variation, obj.width, obj.height);
            }
            ctx.restore();
          }
          if (inkCanvasRef.current) ctx.drawImage(inkCanvasRef.current, 0, 0, page.width, page.height);
          if (liveCanvasRef.current) ctx.drawImage(liveCanvasRef.current, 0, 0, page.width, page.height);
          return out;
        },
        zoomIn: () => {
          userManualZoomRef.current = true;
          updateZoom(zoom * 1.18);
        },
        zoomOut: () => {
          userManualZoomRef.current = true;
          updateZoom(zoom / 1.18);
        },
        resetView: () => fitWidth(),
        fitWidth,
        pasteFromClipboard: () => {
          pasteFromClipboard();
        },
      }),
      [fitWidth, page, pasteFromClipboard, updateZoom, zoom]
    );

    // Fit width ONLY on notebook switch / initial mount (NOT when scrolling between pages!)
    useEffect(() => {
      fitWidth();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [notebookId]);

    // Clear selection when switching active page (without jumping scroll!)
    const prevPageIdRef = useRef(page.id);
    const prevObjectIdsRef = useRef<Set<string>>(new Set(page.objects.map((o) => o.id)));

    useEffect(() => {
      if (prevPageIdRef.current !== page.id) {
        setSelectedStrokeIds(new Set());
        setSelectedObjectIds(new Set());
        prevPageIdRef.current = page.id;
        prevObjectIdsRef.current = new Set(page.objects.map((o) => o.id));
      }
    }, [page.id, page.objects]);

    // Auto-select any newly added object (Ctrl+V, Drag&Drop, Chèn ảnh, PDF/Word Crop, 3D, Graph, BBT)
    useEffect(() => {
      if (prevPageIdRef.current !== page.id) return;
      const prevIds = prevObjectIdsRef.current;
      const added = page.objects.filter((o) => !prevIds.has(o.id));
      prevObjectIdsRef.current = new Set(page.objects.map((o) => o.id));
      if (added.length === 1) {
        const newest = added[0];
        if (newest.type !== 'text') {
          setSelectedStrokeIds(new Set());
          setSelectedObjectIds(new Set([newest.id]));
        }
      }
    }, [page.id, page.objects]);

    // Clear selection when switching away from selection-capable tools
    useEffect(() => {
      if (tool !== 'lasso') {
        setSelectedStrokeIds(new Set());
        if (tool !== 'hand' && tool !== 'text') {
          setSelectedObjectIds(new Set());
        }
      }
    }, [tool]);

    // Keyboard shortcuts: Space to pan, Ctrl+C copy, Delete/Backspace delete, Esc clear selection
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (editingTextId) return;
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if (e.code === 'Space') {
          setSpaceDown(true);
        }

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
          if (selectedStrokeIds.size > 0 || selectedObjectIds.size > 0) {
            e.preventDefault();
            copySelected();
          }
          return;
        }

        if (e.key === 'Escape') {
          if (selectedStrokeIds.size > 0 || selectedObjectIds.size > 0) {
            setSelectedStrokeIds(new Set());
            setSelectedObjectIds(new Set());
          }
          return;
        }

        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selectedStrokeIds.size > 0 || selectedObjectIds.size > 0) {
            e.preventDefault();
            deleteSelected();
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') setSpaceDown(false);
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, [copySelected, deleteSelected, editingTextId, selectedObjectIds.size, selectedStrokeIds.size]);

    // Ctrl+V: Paste OS image screenshot OR internal copied selection right into visible part of active page
    useEffect(() => {
      const onPaste = (e: ClipboardEvent) => {
        if (editingTextId) return;
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;

        const items = e.clipboardData?.items;
        if (items) {
          for (const item of items) {
            if (item.type.startsWith('image/')) {
              const blob = item.getAsFile();
              if (!blob) continue;
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = reader.result as string;
                const img = new Image();
                img.onload = () => {
                  const maxW = 620;
                  const ratio = Math.min(1, maxW / img.width);
                  const w = Math.round(img.width * ratio);
                  const h = Math.round(img.height * ratio);
                  const visibleLocalY = Math.max(
                    60,
                    Math.min(page.height - h - 40, Math.round(-panRef.current.y / zoomRef.current - activeTop + 90))
                  );
                  const newObj: CanvasObject = {
                    id: uid('obj'),
                    type: 'image',
                    x: 160,
                    y: visibleLocalY,
                    width: w,
                    height: h,
                    src: dataUrl,
                    caption: 'Ảnh dán (Ctrl+V)',
                  };
                  onChangeObjects([...currentObjectsRef.current, newObj], true);
                  setSelectedStrokeIds(new Set());
                  setSelectedObjectIds(new Set([newObj.id]));
                };
                img.src = dataUrl;
              };
              reader.readAsDataURL(blob);
              e.preventDefault();
              return;
            }
          }
        }

        // Fallback to internal PiNote copied strokes/objects clipboard
        if (pasteFromClipboard()) {
          e.preventDefault();
        }
      };
      window.addEventListener('paste', onPaste);
      return () => window.removeEventListener('paste', onPaste);
    }, [activeTop, editingTextId, onChangeObjects, page.height, pasteFromClipboard]);

    // Render Active Background Canvas (Paper template + optional PDF background image)
    useEffect(() => {
      const canvas = bgCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(page.width * dpr);
      canvas.height = Math.round(page.height * dpr);
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderPaperTemplate(ctx, page.template, page.width, page.height);

      if (page.backgroundImage) {
        let cancelled = false;
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          const ratio = Math.min(page.width / img.width, page.height / img.height);
          const w = img.width * ratio;
          const h = img.height * ratio;
          ctx.drawImage(img, (page.width - w) / 2, (page.height - h) / 2, w, h);
        };
        img.src = page.backgroundImage;
        return () => {
          cancelled = true;
        };
      }
    }, [page.id, page.template, page.width, page.height, page.backgroundImage]);

    // Render Active Committed Ink Canvas (scales cleanly up to 3x when zoomed in)
    useEffect(() => {
      const canvas = inkCanvasRef.current;
      if (!canvas) return;
      canvas.width = Math.round(page.width * inkDpr);
      canvas.height = Math.round(page.height * inkDpr);
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(inkDpr, 0, 0, inkDpr, 0, 0);
      ctx.clearRect(0, 0, page.width, page.height);

      for (const stroke of page.strokes) {
        renderStroke(ctx, stroke, selectedStrokeIds.has(stroke.id));
      }
    }, [inkDpr, page.id, page.strokes, page.width, page.height, selectedStrokeIds]);

    // Helper: draw active live layer (active stroke + predicted tip, marquee rectangle, laser trail)
    const redrawLiveLayer = useCallback(() => {
      const canvas = liveCanvasRef.current;
      if (!canvas) return;
      const targetW = Math.round(page.width * inkDpr);
      const targetH = Math.round(page.height * inkDpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(inkDpr, 0, 0, inkDpr, 0, 0);
      ctx.clearRect(0, 0, page.width, page.height);

      if (activeStrokeRef.current) {
        const pred = predictedPtsRef.current;
        const displayStroke =
          pred.length > 0
            ? { ...activeStrokeRef.current, points: [...activeStrokeRef.current.points, ...pred] }
            : activeStrokeRef.current;
        renderStroke(ctx, displayStroke, false);
      }

      // Draw crisp Snipping-Tool dashed rectangular marquee
      if (marqueeRef.current) {
        const { x1, y1, x2, y2 } = marqueeRef.current;
        const rx = Math.min(x1, x2);
        const ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1);
        const rh = Math.abs(y2 - y1);

        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.strokeRect(rx, ry, rw, rh);

        ctx.setLineDash([]);
        ctx.fillStyle = '#2563eb';
        for (const [cx, cy] of [
          [rx, ry],
          [rx + rw, ry],
          [rx, ry + rh],
          [rx + rw, ry + rh],
        ]) {
          ctx.fillRect(cx - 3, cy - 3, 6, 6);
        }
        ctx.restore();
      }

      // Draw glowing laser pointer trail
      if (laserPointsRef.current.length > 0) {
        laserPointsRef.current = renderLaserTrail(ctx, laserPointsRef.current, performance.now());
      }
    }, [inkDpr, page.height, page.width]);

    const scheduleLiveRedraw = useCallback(() => {
      if (liveRafRef.current !== null) return;
      liveRafRef.current = requestAnimationFrame(() => {
        liveRafRef.current = null;
        redrawLiveLayer();
      });
    }, [redrawLiveLayer]);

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
        if (overscrollResetTimerRef.current) clearTimeout(overscrollResetTimerRef.current);
      };
    }, []);

    const clientToWorld = useCallback(
      (clientX: number, clientY: number) => {
        const el = containerRef.current;
        if (!el) return { x: 0, y: 0 };
        const rect = el.getBoundingClientRect();
        return {
          x: (clientX - rect.left - pan.x) / zoom,
          y: (clientY - rect.top - pan.y) / zoom,
        };
      },
      [pan.x, pan.y, zoom]
    );

    const clientToPage = useCallback(
      (clientX: number, clientY: number, pageTopOverride?: number) => {
        const world = clientToWorld(clientX, clientY);
        return {
          x: world.x,
          y: world.y - (pageTopOverride ?? activeTop),
        };
      },
      [activeTop, clientToWorld]
    );

    const snapToRuler = useCallback(
      (pt: { x: number; y: number }): { x: number; y: number } => {
        if (!showRuler) return pt;
        const rad = (ruler.angle * Math.PI) / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);
        const vx = pt.x - ruler.x;
        const vy = pt.y - ruler.y;
        const proj = vx * dx + vy * dy;
        const perp = -vx * dy + vy * dx;
        if (proj >= -10 && proj <= ruler.length + 10 && Math.abs(perp) < 16) {
          return {
            x: ruler.x + proj * dx,
            y: ruler.y + proj * dy,
          };
        }
        return pt;
      },
      [ruler, showRuler]
    );

    const handleWheel = useCallback(
      (e: React.WheelEvent) => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          const factor = e.deltaY < 0 ? 1.1 : 0.91;
          const el = containerRef.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const nextZoom = Math.max(0.25, Math.min(3.5, zoom * factor));
          const ratio = nextZoom / zoom;
          const nextPanY = my - (my - pan.y) * ratio;
          setPan({
            x: mx - (mx - pan.x) * ratio,
            y: nextPanY,
          });
          updateZoom(nextZoom);
          syncActivePageFromPan(nextPanY, nextZoom);
        } else {
          const rawNextY = pan.y - e.deltaY;
          const { y: clampedY, minPanY } = clampPanY(rawNextY, zoom);
          setPan((prev) => ({
            x: prev.x - e.deltaX,
            y: clampedY,
          }));
          syncActivePageFromPan(clampedY, zoom);

          // At bottom of last page: keep scrolling down -> auto-create a fresh blank page!
          if (e.deltaY > 0 && pan.y <= minPanY + 14) {
            triggerAutoAppendIfOverscrolled(e.deltaY);
          } else if (e.deltaY < 0) {
            triggerAutoAppendIfOverscrolled(-1);
          }
        }
      },
      [clampPanY, pan.x, pan.y, syncActivePageFromPan, triggerAutoAppendIfOverscrolled, updateZoom, zoom]
    );

    // Unified bounding box across ALL selected strokes AND ALL selected objects
    const selectedBounds = useMemo<RectBox | null>(() => {
      if (selectedStrokeIds.size === 0 && selectedObjectIds.size === 0) return null;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const s of page.strokes) {
        if (!selectedStrokeIds.has(s.id)) continue;
        const b = getStrokeBounds(s);
        if (!b) continue;
        if (b.minX < minX) minX = b.minX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.maxY > maxY) maxY = b.maxY;
      }

      for (const o of page.objects) {
        if (!selectedObjectIds.has(o.id)) continue;
        if (o.x < minX) minX = o.x;
        if (o.y < minY) minY = o.y;
        if (o.x + o.width > maxX) maxX = o.x + o.width;
        if (o.y + o.height > maxY) maxY = o.y + o.height;
      }

      if (!Number.isFinite(minX)) return null;
      return { minX: minX - 8, minY: minY - 8, maxX: maxX + 8, maxY: maxY + 8 };
    }, [page.objects, page.strokes, selectedObjectIds, selectedStrokeIds]);

    // Scale entire selection (strokes + objects) around its center by factor (for +/- buttons)
    const scaleSelectionBy = (factor: number) => {
      if (!selectedBounds) return;
      const cx = (selectedBounds.minX + selectedBounds.maxX) / 2;
      const cy = (selectedBounds.minY + selectedBounds.maxY) / 2;

      const nextStrokes = currentStrokesRef.current.map((s) => {
        if (!selectedStrokeIds.has(s.id)) return s;
        return {
          ...s,
          size: Math.max(1, Math.min(48, Number((s.size * factor).toFixed(2)))),
          points: s.points.map((p) => ({
            ...p,
            x: cx + (p.x - cx) * factor,
            y: cy + (p.y - cy) * factor,
          })),
        };
      });

      const nextObjects = currentObjectsRef.current.map((o) => {
        if (!selectedObjectIds.has(o.id)) return o;
        const nx = cx + (o.x - cx) * factor;
        const ny = cy + (o.y - cy) * factor;
        return {
          ...o,
          x: Math.round(nx),
          y: Math.round(ny),
          width: Math.max(36, Math.round(o.width * factor)),
          height: Math.max(24, Math.round(o.height * factor)),
          fontSize: o.fontSize ? Math.max(10, Math.min(96, Math.round(o.fontSize * factor))) : undefined,
        };
      });

      onChangePageContent(nextStrokes, nextObjects, true);
    };

    // Drag to move unified selection box (strokes + objects)
    const startSelectionMove = (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origStrokes = currentStrokesRef.current;
      const origObjects = currentObjectsRef.current;
      let latestStrokes = origStrokes;
      let latestObjects = origObjects;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / zoom;
        const dy = (ev.clientY - startY) / zoom;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        moved = true;

        latestStrokes = origStrokes.map((s) =>
          selectedStrokeIds.has(s.id)
            ? { ...s, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
            : s
        );
        latestObjects = origObjects.map((o) =>
          selectedObjectIds.has(o.id)
            ? { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) }
            : o
        );
        onChangePageContent(latestStrokes, latestObjects, false);
      };

      const onUp = () => {
        if (moved) {
          onChangePageContent(latestStrokes, latestObjects, true);
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    // Drag 4 corner handles to resize/scale unified selection box smoothly
    const startSelectionResize = (e: React.PointerEvent, corner: ResizeCorner) => {
      e.preventDefault();
      e.stopPropagation();
      if (!selectedBounds) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const origBox = { ...selectedBounds };
      const origW = Math.max(24, origBox.maxX - origBox.minX);
      const origH = Math.max(24, origBox.maxY - origBox.minY);
      const anchorX = corner === 'nw' || corner === 'sw' ? origBox.maxX : origBox.minX;
      const anchorY = corner === 'nw' || corner === 'ne' ? origBox.maxY : origBox.minY;

      const origStrokes = currentStrokesRef.current;
      const origObjects = currentObjectsRef.current;
      let latestStrokes = origStrokes;
      let latestObjects = origObjects;
      let changed = false;

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / zoom;
        const dy = (ev.clientY - startY) / zoom;

        const signX = corner === 'ne' || corner === 'se' ? 1 : -1;
        const signY = corner === 'sw' || corner === 'se' ? 1 : -1;
        let sx = Math.max(0.15, (origW + signX * dx) / origW);
        let sy = Math.max(0.15, (origH + signY * dy) / origH);

        if (ev.shiftKey || (selectedObjectIds.size === 1 && selectedStrokeIds.size === 0)) {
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
            size: Math.max(1, Math.min(48, Number((s.size * sizeScale).toFixed(2)))),
            points: s.points.map((p) => ({
              ...p,
              x: anchorX + (p.x - anchorX) * sx,
              y: anchorY + (p.y - anchorY) * sy,
            })),
          };
        });

        latestObjects = origObjects.map((o) => {
          if (!selectedObjectIds.has(o.id)) return o;
          return {
            ...o,
            x: Math.round(anchorX + (o.x - anchorX) * sx),
            y: Math.round(anchorY + (o.y - anchorY) * sy),
            width: Math.max(36, Math.round(o.width * sx)),
            height: Math.max(24, Math.round(o.height * sy)),
            fontSize: o.fontSize ? Math.max(10, Math.min(96, Math.round(o.fontSize * sizeScale))) : undefined,
          };
        });

        onChangePageContent(latestStrokes, latestObjects, false);
      };

      const onUp = () => {
        if (changed) {
          onChangePageContent(latestStrokes, latestObjects, true);
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    // Find which stacked page a world Y coordinate falls inside
    const findLayoutAtWorldY = useCallback(
      (worldY: number) => {
        for (const l of pageLayouts) {
          if (worldY >= l.top - 24 && worldY <= l.bottom + 24) {
            return l;
          }
        }
        return activeLayout;
      },
      [activeLayout, pageLayouts]
    );

    // Pointer handlers on the drawing stage
    const handlePointerDown = (e: React.PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-obj-control="true"]') || target.closest('[data-ruler="true"]')) {
        return;
      }

      // Track touches for multi-finger gestures (pinch zoom, 2-finger Undo, 3-finger Redo)
      if (e.pointerType === 'touch') {
        touchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touchMapRef.current.size >= 2) {
          activeStrokeRef.current = null;
          stabilizerRef.current = null;
          predictedPtsRef.current = [];
          activePointerIdRef.current = null;
          marqueeRef.current = null;
          redrawLiveLayer();

          const pts = Array.from(touchMapRef.current.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          multiTouchStartRef.current = {
            count: Math.max(touchMapRef.current.size, multiTouchStartRef.current?.count ?? 2),
            time: performance.now(),
            moved: false,
            initDist: Math.max(10, dist),
            initZoom: zoom,
            initMidX: midX,
            initMidY: midY,
            initPanX: pan.x,
            initPanY: pan.y,
          };
          return;
        }
      }

      // Palm Rejection: if enabled, single-finger touch pans instead of drawing
      const isPalmPan = palmRejection && e.pointerType === 'touch';
      if (tool === 'hand' || spaceDown || e.button === 1 || isPalmPan) {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        panDragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          origX: pan.x,
          origY: pan.y,
        };
        return;
      }

      if (e.button !== 0 && e.pointerType === 'mouse') return;

      const worldPt = clientToWorld(e.clientX, e.clientY);
      const hitLayout = findLayoutAtWorldY(worldPt.y);
      if (!hitLayout) return;

      const targetPage = hitLayout.page;
      const rawPt = {
        x: worldPt.x,
        y: worldPt.y - hitLayout.top,
      };
      if (rawPt.x < -60 || rawPt.y < -60 || rawPt.x > targetPage.width + 60 || rawPt.y > targetPage.height + 60) {
        return;
      }

      // If user touches/clicks directly on another visible page, switch active page seamlessly!
      if (targetPage.id !== page.id) {
        suppressScrollSpyUntilRef.current = performance.now() + 250;
        onSelectPage(targetPage.id);
      }
      drawingTargetRef.current = {
        pageId: targetPage.id,
        top: hitLayout.top,
        strokes: targetPage.strokes,
        objects: targetPage.objects,
      };

      // Text tool: click anywhere to spawn a LaTeX-capable text box
      if (tool === 'text') {
        const newObj: CanvasObject = {
          id: uid('obj'),
          type: 'text',
          x: Math.max(20, Math.min(targetPage.width - 340, rawPt.x)),
          y: Math.max(20, Math.min(targetPage.height - 120, rawPt.y)),
          width: 340,
          height: 96,
          text: 'Công thức: $x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a}$',
          fontSize: 20,
          textColor: color,
          bgColor: 'transparent',
        };
        onChangeObjects([...targetPage.objects, newObj], true, targetPage.id);
        setSelectedStrokeIds(new Set());
        setSelectedObjectIds(new Set([newObj.id]));
        setEditingTextId(newObj.id);
        return;
      }

      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      activePointerIdRef.current = e.pointerId;

      // Laser Pointer
      if (tool === 'laser') {
        laserStrokeIdRef.current += 1;
        laserPointsRef.current.push({
          x: rawPt.x,
          y: rawPt.y,
          time: performance.now(),
          strokeId: laserStrokeIdRef.current,
        });
        startLaserLoop();
        return;
      }

      // Eraser (Stroke or Area)
      if (tool === 'eraser-stroke' || tool === 'eraser-area') {
        erasedAnyRef.current = false;
        const radius = tool === 'eraser-area' ? Math.max(18, size * 4) : Math.max(12, size * 2.5);
        const filtered = drawingTargetRef.current.strokes.filter(
          (s) => !hitTestStroke(s, rawPt.x, rawPt.y, radius)
        );
        if (filtered.length !== drawingTargetRef.current.strokes.length) {
          erasedAnyRef.current = true;
          drawingTargetRef.current.strokes = filtered;
          onChangeStrokes(filtered, false, targetPage.id);
        }
        return;
      }

      // Rectangular Marquee Selection (Snipping Tool style)
      if (tool === 'lasso') {
        setSelectedStrokeIds(new Set());
        setSelectedObjectIds(new Set());
        marqueeRef.current = { x1: rawPt.x, y1: rawPt.y, x2: rawPt.x, y2: rawPt.y };
        redrawLiveLayer();
        return;
      }

      // Pen / Fineliner / Chalk / Highlighter / 2D Shapes
      if (selectedStrokeIds.size > 0 || selectedObjectIds.size > 0) {
        setSelectedStrokeIds(new Set());
        setSelectedObjectIds(new Set());
      }
      const pt = snapToRuler(rawPt);
      const strokeTool = tool as Stroke['tool'];
      const strokeSize =
        strokeTool === 'highlighter'
          ? Math.max(18, size * 4.2)
          : strokeTool === 'chalk'
          ? Math.max(6, size * 1.9)
          : size;
      const evtTime = e.nativeEvent.timeStamp || performance.now();

      if (!isShapeToolType(strokeTool)) {
        const stab = new InkStabilizer(
          pt.x,
          pt.y,
          e.pressure,
          evtTime,
          e.pointerType,
          pressureSensitivity
        );
        stabilizerRef.current = stab;
        predictedPtsRef.current = [];
        activeStrokeRef.current = {
          id: uid('st'),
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
          id: uid('st'),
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
      if (e.pointerType === 'touch' && touchMapRef.current.has(e.pointerId)) {
        touchMapRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touchMapRef.current.size >= 2 && multiTouchStartRef.current) {
          const pts = Array.from(touchMapRef.current.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const midX = (pts[0].x + pts[1].x) / 2;
          const midY = (pts[0].y + pts[1].y) / 2;
          const st = multiTouchStartRef.current;
          if (Math.abs(dist - st.initDist) > 12 || Math.hypot(midX - st.initMidX, midY - st.initMidY) > 12) {
            st.moved = true;
            const nextZ = Math.max(0.25, Math.min(3.5, st.initZoom * (dist / st.initDist)));
            const ratio = nextZ / st.initZoom;
            const el = containerRef.current;
            if (el) {
              const rect = el.getBoundingClientRect();
              const rx = st.initMidX - rect.left;
              const ry = st.initMidY - rect.top;
              const nextPanY = midY - rect.top - (ry - st.initPanY) * ratio;
              const { y: clampedY } = clampPanY(nextPanY, nextZ);
              setPan({
                x: midX - rect.left - (rx - st.initPanX) * ratio,
                y: clampedY,
              });
              syncActivePageFromPan(clampedY, nextZ);
            }
            updateZoom(nextZ);
          }
          return;
        }
      }

      if (panDragRef.current) {
        const dx = e.clientX - panDragRef.current.startX;
        const dy = e.clientY - panDragRef.current.startY;
        const rawNextY = panDragRef.current.origY + dy;
        const { y: clampedY, minPanY } = clampPanY(rawNextY, zoom);
        setPan({ x: panDragRef.current.origX + dx, y: clampedY });
        syncActivePageFromPan(clampedY, zoom);
        if (rawNextY < minPanY - 110) {
          triggerAutoAppendIfOverscrolled(160);
        }
        return;
      }

      if (activePointerIdRef.current !== e.pointerId) return;

      const dtTarget = drawingTargetRef.current;
      const rawPt = clientToPage(e.clientX, e.clientY, dtTarget.top);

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
        const radius = tool === 'eraser-area' ? Math.max(18, size * 4) : Math.max(12, size * 2.5);
        const filtered = dtTarget.strokes.filter((s) => !hitTestStroke(s, rawPt.x, rawPt.y, radius));
        if (filtered.length !== dtTarget.strokes.length) {
          erasedAnyRef.current = true;
          dtTarget.strokes = filtered;
          onChangeStrokes(filtered, false, dtTarget.pageId);
        }
        return;
      }

      if (tool === 'lasso') {
        if (marqueeRef.current) {
          marqueeRef.current.x2 = rawPt.x;
          marqueeRef.current.y2 = rawPt.y;
          redrawLiveLayer();
        }
        return;
      }

      const stroke = activeStrokeRef.current;
      if (!stroke) return;

      const isShape =
        stroke.tool === 'line' ||
        stroke.tool === 'dashed-line' ||
        stroke.tool === 'arrow' ||
        stroke.tool === 'rect' ||
        stroke.tool === 'ellipse' ||
        stroke.tool === 'triangle' ||
        stroke.tool === 'axes2d';

      if (isShape) {
        const start = stroke.points[0];
        let end = snapToRuler(rawPt);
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
      const minDist = Math.max(0.35, 0.7 / Math.max(0.5, zoom));
      const stab = stabilizerRef.current;

      for (const ce of coalesced) {
        const pt = snapToRuler(clientToPage(ce.clientX, ce.clientY, dtTarget.top));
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

      // Temporary predictive lookahead to eliminate pen-tip lag during live drawing
      if (!showRuler && (stroke.tool === 'pen' || stroke.tool === 'fineliner')) {
        predictedPtsRef.current = extractPredictedPoints(
          nativeEvt,
          stroke.points[stroke.points.length - 1],
          (cx, cy) => clientToPage(cx, cy, dtTarget.top),
          32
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

      if (panDragRef.current) {
        panDragRef.current = null;
        return;
      }

      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;

      const dtTarget = drawingTargetRef.current;

      if (tool === 'eraser-stroke' || tool === 'eraser-area') {
        if (erasedAnyRef.current) {
          onChangeStrokes(dtTarget.strokes, true, dtTarget.pageId);
          erasedAnyRef.current = false;
        }
        return;
      }

      // Finish Rectangular Marquee Selection
      if (tool === 'lasso') {
        const m = marqueeRef.current;
        marqueeRef.current = null;
        redrawLiveLayer();
        if (!m) return;

        const w = Math.abs(m.x2 - m.x1);
        const h = Math.abs(m.y2 - m.y1);
        const hitStrokes = new Set<string>();
        const hitObjects = new Set<string>();

        if (w < 6 && h < 6) {
          const cx = m.x1;
          const cy = m.y1;
          for (let i = dtTarget.strokes.length - 1; i >= 0; i--) {
            if (hitTestStroke(dtTarget.strokes[i], cx, cy, 12)) {
              hitStrokes.add(dtTarget.strokes[i].id);
              break;
            }
          }
          if (hitStrokes.size === 0) {
            for (let i = dtTarget.objects.length - 1; i >= 0; i--) {
              const o = dtTarget.objects[i];
              if (cx >= o.x && cx <= o.x + o.width && cy >= o.y && cy <= o.y + o.height) {
                hitObjects.add(o.id);
                break;
              }
            }
          }
        } else {
          const selRect: RectBox = {
            minX: Math.min(m.x1, m.x2),
            minY: Math.min(m.y1, m.y2),
            maxX: Math.max(m.x1, m.x2),
            maxY: Math.max(m.y1, m.y2),
          };
          for (const s of dtTarget.strokes) {
            const sb = getStrokeBounds(s);
            if (sb && rectsOverlap(selRect, sb)) {
              hitStrokes.add(s.id);
            }
          }
          for (const o of dtTarget.objects) {
            const ob: RectBox = { minX: o.x, minY: o.y, maxX: o.x + o.width, maxY: o.y + o.height };
            if (rectsOverlap(selRect, ob)) {
              hitObjects.add(o.id);
            }
          }
        }

        setSelectedStrokeIds(hitStrokes);
        setSelectedObjectIds(hitObjects);
        return;
      }

      if (activeStrokeRef.current) {
        const finished = activeStrokeRef.current;
        if (stabilizerRef.current) {
          const endPt = snapToRuler(clientToPage(e.clientX, e.clientY, dtTarget.top));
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
        onChangeStrokes([...dtTarget.strokes, finished], true, dtTarget.pageId);
      }
    };

    // Single-Object Drag & Resize (used via object header bar, corner handle, or Hand/Text tool)
    const startObjectDrag = (e: React.PointerEvent, obj: CanvasObject, mode: 'move' | 'resize') => {
      e.preventDefault();
      e.stopPropagation();
      setSelectedStrokeIds(new Set());
      setSelectedObjectIds(new Set([obj.id]));
      objDragRef.current = {
        id: obj.id,
        mode,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: obj.x,
        origY: obj.y,
        origW: obj.width,
        origH: obj.height,
        latestObjects: currentObjectsRef.current,
      };
      const onMove = (ev: PointerEvent) => {
        const d = objDragRef.current;
        if (!d) return;
        const dx = (ev.clientX - d.startClientX) / zoom;
        const dy = (ev.clientY - d.startClientY) / zoom;
        const nextObjs = currentObjectsRef.current.map((o) => {
          if (o.id !== d.id) return o;
          if (d.mode === 'move') {
            return { ...o, x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) };
          }
          const nextW = Math.max(80, Math.round(d.origW + dx));
          const nextH = Math.max(48, Math.round(d.origH + dy));
          return { ...o, width: nextW, height: nextH };
        });
        d.latestObjects = nextObjs;
        onChangeObjects(nextObjs, false);
      };
      const onUp = () => {
        if (objDragRef.current) {
          const finalObjs = objDragRef.current.latestObjects;
          objDragRef.current = null;
          onChangeObjects(finalObjs, true);
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    // Virtual Ruler Drag / Rotate
    const startRulerInteract = (e: React.PointerEvent, mode: 'move' | 'rotate') => {
      e.stopPropagation();
      rulerDragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        origX: ruler.x,
        origY: ruler.y,
        origAngle: ruler.angle,
      };
      const onMove = (ev: PointerEvent) => {
        const d = rulerDragRef.current;
        if (!d) return;
        if (d.mode === 'move') {
          setRuler((prev) => ({
            ...prev,
            x: d.origX + (ev.clientX - d.startX) / zoom,
            y: d.origY + (ev.clientY - d.startY) / zoom,
          }));
        } else {
          const p = clientToPage(ev.clientX, ev.clientY);
          const ang = (Math.atan2(p.y - d.origY, p.x - d.origX) * 180) / Math.PI;
          const snapped = Math.abs(ang % 15) < 2.5 ? Math.round(ang / 15) * 15 : Math.round(ang);
          setRuler((prev) => ({ ...prev, angle: snapped }));
        }
      };
      const onUp = () => {
        rulerDragRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    const recolorSelected = (newColor: string) => {
      const next = currentStrokesRef.current.map((s) =>
        selectedStrokeIds.has(s.id) ? { ...s, color: newColor } : s
      );
      onChangeStrokes(next, true);
    };

    // Drag & Drop external image files directly onto any visible whiteboard page
    const handleDragOver = (e: React.DragEvent) => {
      if (Array.from(e.dataTransfer.types).includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleDrop = (e: React.DragEvent) => {
      const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) return;
      e.preventDefault();
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const hitLayout = findLayoutAtWorldY(worldPt.y);
      const targetPage = hitLayout?.page ?? page;
      const dropPt = { x: worldPt.x, y: worldPt.y - (hitLayout?.top ?? activeTop) };
      if (targetPage.id !== page.id) {
        onSelectPage(targetPage.id);
      }

      const file = files[0];
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const img = new Image();
        img.onload = () => {
          const maxW = 620;
          const ratio = Math.min(1, maxW / img.width);
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          const newObj: CanvasObject = {
            id: uid('obj'),
            type: 'image',
            x: Math.max(20, Math.min(targetPage.width - w - 20, Math.round(dropPt.x - w / 2))),
            y: Math.max(20, Math.min(targetPage.height - h - 20, Math.round(dropPt.y - h / 2))),
            width: w,
            height: h,
            src: dataUrl,
            caption: file.name || 'Ảnh kéo thả',
          };
          onChangeObjects([...targetPage.objects, newObj], true, targetPage.id);
          setSelectedStrokeIds(new Set());
          setSelectedObjectIds(new Set([newObj.id]));
          onNotify?.('Đã chèn ảnh! Kéo khung để di chuyển hoặc kéo 4 góc để phóng to/thu nhỏ.');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    };

    const cursorClass =
      tool === 'hand' || spaceDown
        ? 'cursor-grab'
        : tool === 'highlighter'
        ? 'cursor-highlighter'
        : tool === 'laser'
        ? 'cursor-laser'
        : tool === 'eraser-stroke' || tool === 'eraser-area'
        ? 'cursor-eraser'
        : tool === 'text'
        ? 'cursor-text'
        : 'cursor-pen';

    const allowDirectObjectDrag = tool === 'hand' || tool === 'text';
    const selectionPassThrough = isDrawableBoardTool(tool) && selectedStrokeIds.size === 0 && !spaceDown;
    const hasClipboard = Boolean(clipboard && (clipboard.strokes.length > 0 || clipboard.objects.length > 0));

    return (
      <div
        ref={containerRef}
        className={`whiteboard-stage ${cursorClass} ${presentationMode ? 'presentation' : ''}`}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Continuous multi-page vertical world */}
        <div
          className="pages-stack-world"
          style={{
            width: page.width,
            height: totalWorldHeight + 120,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          {/* Non-active pages rendered seamlessly above and below */}
          {pageLayouts.map((layout) => {
            if (layout.page.id === page.id) return null;
            const screenTop = pan.y + layout.top * zoom;
            const screenBottom = pan.y + layout.bottom * zoom;
            const isNearView = screenBottom >= -650 && screenTop <= containerHeight + 650;
            return (
              <PagePreviewSheet
                key={layout.page.id}
                page={layout.page}
                pageNumber={layout.index + 1}
                top={layout.top}
                isNearView={isNearView}
              />
            );
          })}

          {/* Active Interactive Page Sheet */}
          <div
            className="page-sheet active-sheet"
            data-board-page-id={page.id}
            style={{
              width: page.width,
              height: page.height,
              top: activeTop,
              left: 0,
            }}
          >
            <div className="board-page-tag active">Trang {activePageIndex + 1}</div>

            {/* Layer 1: Paper Template & PDF Background */}
            <canvas
              ref={bgCanvasRef}
              className="sheet-canvas"
              style={{ width: page.width, height: page.height }}
            />

            {/* Layer 2: Embedded Objects (PDF Crops, Images, 3D, Graphs, Variation Tables, Text/LaTeX) */}
            <div className="sheet-objects-layer">
              {page.objects.map((obj) => {
                const isSelected = selectedObjectIds.has(obj.id);
                return (
                  <div
                    key={obj.id}
                    className={`canvas-obj ${isSelected ? 'selected' : ''} ${
                      allowDirectObjectDrag ? 'interactive' : ''
                    }`}
                    style={{
                      left: obj.x,
                      top: obj.y,
                      width: obj.width,
                      height: obj.height,
                    }}
                    onPointerDown={(e) => {
                      if (allowDirectObjectDrag) {
                        startObjectDrag(e, obj, 'move');
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (obj.type === 'text') {
                        setEditingTextId(obj.id);
                      } else if (obj.type === 'geometry3d' || obj.type === 'graph' || obj.type === 'variation') {
                        onEditObject(obj);
                      }
                    }}
                  >
                    {obj.type === 'text' ? (
                      editingTextId === obj.id ? (
                        <textarea
                          data-obj-control="true"
                          autoFocus
                          className="obj-text-editor"
                          style={{ fontSize: obj.fontSize ?? 20, color: obj.textColor ?? '#0f172a' }}
                          value={obj.text ?? ''}
                          placeholder="Nhập văn bản hoặc công thức LaTeX trong $...$"
                          onChange={(e) => {
                            onChangeObjects(
                              currentObjectsRef.current.map((o) =>
                                o.id === obj.id ? { ...o, text: e.target.value } : o
                              ),
                              false
                            );
                          }}
                          onBlur={() => {
                            setEditingTextId(null);
                            onChangeObjects(currentObjectsRef.current, true);
                          }}
                        />
                      ) : (
                        <div
                          className="obj-text-display"
                          style={{
                            fontSize: obj.fontSize ?? 20,
                            color: obj.textColor ?? '#0f172a',
                            background: obj.bgColor ?? 'transparent',
                          }}
                        >
                          <MathText text={obj.text || ''} />
                        </div>
                      )
                    ) : (
                      <img
                        src={obj.src}
                        alt={obj.caption || obj.type}
                        className="obj-img"
                        draggable={false}
                      />
                    )}

                    {/* Always-accessible subtle top move bar & bottom-right resize dot */}
                    {!selectedBounds && (
                      <>
                        <div
                          data-obj-control="true"
                          className="obj-controls always-chip"
                          onPointerDown={(e) => startObjectDrag(e, obj, 'move')}
                        >
                          <span className="obj-drag-chip" title="Kéo để di chuyển hoặc bấm để chọn khung phóng to/xóa">
                            <Move size={13} />
                            <span>
                              {obj.type === 'geometry3d'
                                ? '3D'
                                : obj.type === 'graph'
                                ? 'Đồ thị'
                                : obj.type === 'variation'
                                ? 'BBT'
                                : obj.type === 'text'
                                ? 'LaTeX'
                                : obj.caption || 'Ảnh'}
                            </span>
                          </span>
                          <div className="obj-control-btns">
                            {(obj.type === 'geometry3d' ||
                              obj.type === 'graph' ||
                              obj.type === 'variation' ||
                              obj.type === 'text') && (
                              <button
                                type="button"
                                title="Chỉnh sửa"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (obj.type === 'text') setEditingTextId(obj.id);
                                  else onEditObject(obj);
                                }}
                              >
                                <Edit3 size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Sao chép"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onCopyToClipboard({
                                  strokes: [],
                                  objects: [JSON.parse(JSON.stringify(obj))],
                                });
                              }}
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              className="danger"
                              title="Xóa"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeObjects(
                                  currentObjectsRef.current.filter((o) => o.id !== obj.id),
                                  true
                                );
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <div
                          data-obj-control="true"
                          className="obj-resize-handle always-visible"
                          title="Kéo góc để phóng to / thu nhỏ ảnh"
                          onPointerDown={(e) => startObjectDrag(e, obj, 'resize')}
                        />
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Layer 3: Committed Ink Strokes */}
            <canvas
              ref={inkCanvasRef}
              className="sheet-canvas pointer-none"
              style={{ width: page.width, height: page.height }}
            />

            {/* Layer 4: Live Drawing / Laser / Rectangular Marquee */}
            <canvas
              ref={liveCanvasRef}
              className="sheet-canvas pointer-none"
              style={{ width: page.width, height: page.height }}
            />

            {/* Unified Dashed Selection Box */}
            {selectedBounds && (
              <div
                data-obj-control="true"
                className={`lasso-selection-box ${selectionPassThrough ? 'pass-through' : ''}`}
                style={{
                  left: selectedBounds.minX,
                  top: selectedBounds.minY,
                  width: Math.max(24, selectedBounds.maxX - selectedBounds.minX),
                  height: Math.max(24, selectedBounds.maxY - selectedBounds.minY),
                }}
                onPointerDown={selectionPassThrough ? undefined : startSelectionMove}
                onDoubleClick={
                  selectionPassThrough
                    ? undefined
                    : (e) => {
                        e.stopPropagation();
                        if (selectedObjectIds.size === 1 && selectedStrokeIds.size === 0) {
                          const id = Array.from(selectedObjectIds)[0];
                          const obj = currentObjectsRef.current.find((o) => o.id === id);
                          if (obj) {
                            if (obj.type === 'text') setEditingTextId(obj.id);
                            else if (obj.type === 'geometry3d' || obj.type === 'graph' || obj.type === 'variation') {
                              onEditObject(obj);
                            }
                          }
                        }
                      }
                }
              >
                {(['nw', 'ne', 'sw', 'se'] as ResizeCorner[]).map((corner) => (
                  <div
                    key={corner}
                    data-obj-control="true"
                    className={`selection-handle ${corner}`}
                    title="Kéo góc để phóng to / thu nhỏ (giữ Shift để giữ tỉ lệ)"
                    onPointerDown={(e) => startSelectionResize(e, corner)}
                  />
                ))}

                <div className="lasso-toolbar" onPointerDown={(e) => e.stopPropagation()}>
                  {selectionPassThrough && (
                    <button
                      type="button"
                      className="lasso-move-grip"
                      title="Nhấn giữ để kéo di chuyển đối tượng"
                      onPointerDown={startSelectionMove}
                    >
                      <Move size={13} />
                      <span>Kéo</span>
                    </button>
                  )}
                  <button type="button" onClick={() => copySelected()} title="Sao chép (Ctrl+C)">
                    <Copy size={13} />
                    <span>Copy</span>
                  </button>
                  {hasClipboard && (
                    <button type="button" onClick={() => pasteFromClipboard()} title="Dán (Ctrl+V)">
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

                  {selectedObjectIds.size === 1 && selectedStrokeIds.size === 0 && (
                    (() => {
                      const onlyId = Array.from(selectedObjectIds)[0];
                      const onlyObj = currentObjectsRef.current.find((o) => o.id === onlyId);
                      if (
                        onlyObj &&
                        (onlyObj.type === 'geometry3d' ||
                          onlyObj.type === 'graph' ||
                          onlyObj.type === 'variation' ||
                          onlyObj.type === 'text')
                      ) {
                        return (
                          <button
                            type="button"
                            title="Chỉnh sửa đối tượng"
                            onClick={() => {
                              if (onlyObj.type === 'text') setEditingTextId(onlyObj.id);
                              else onEditObject(onlyObj);
                            }}
                          >
                            <Edit3 size={13} />
                            <span>Sửa</span>
                          </button>
                        );
                      }
                      return null;
                    })()
                  )}

                  {selectedStrokeIds.size > 0 && (
                    <>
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
                    </>
                  )}

                  <div className="lasso-toolbar-divider" />
                  <button type="button" className="danger" onClick={deleteSelected} title="Xóa đối tượng đã chọn (Delete)">
                    <Trash2 size={13} />
                    <span>Xóa</span>
                  </button>
                  <button
                    type="button"
                    className="done-btn"
                    onClick={() => {
                      setSelectedStrokeIds(new Set());
                      setSelectedObjectIds(new Set());
                    }}
                    title="Hoàn tất định vị để viết lên trên (Esc)"
                  >
                    <Check size={13} />
                    <span>Xong</span>
                  </button>
                </div>
              </div>
            )}

            {/* Virtual Ruler */}
            {showRuler && (
              <div
                data-ruler="true"
                className="virtual-ruler"
                style={{
                  left: ruler.x,
                  top: ruler.y,
                  width: ruler.length,
                  transform: `rotate(${ruler.angle}deg)`,
                  transformOrigin: '0 0',
                }}
                onPointerDown={(e) => startRulerInteract(e, 'move')}
              >
                <div className="ruler-ticks">
                  {Array.from({ length: 26 }).map((_, idx) => (
                    <div key={idx} className={`ruler-tick ${idx % 5 === 0 ? 'major' : ''}`}>
                      {idx % 5 === 0 && <span>{idx / 5}</span>}
                    </div>
                  ))}
                </div>
                <span className="ruler-angle-badge">{ruler.angle}°</span>
                <button
                  type="button"
                  className="ruler-rotate-btn"
                  title="Kéo để xoay thước"
                  onPointerDown={(e) => startRulerInteract(e, 'rotate')}
                >
                  <RotateCw size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Overscroll Cue: Scroll further or click to add a new blank page */}
          <div
            data-obj-control="true"
            className={`board-append-cue ${overscrollHint ? 'active' : ''}`}
            style={{ top: totalWorldHeight + 22, width: page.width }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onAutoAppendPage()}
          >
            <Plus size={18} />
            <span>
              {overscrollHint
                ? 'Đang kéo tiếp — thả nhẹ hoặc cuộn thêm 1 nhịp để tạo trang trắng mới...'
                : 'Cuộn chuột tiếp xuống dưới (hoặc bấm vào đây) để tự động thêm trang trắng mới'}
            </span>
          </div>
        </div>
      </div>
    );
  }
);
WhiteboardCanvas.displayName = 'WhiteboardCanvas';
