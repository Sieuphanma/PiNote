import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import html2canvas from 'html2canvas';
import { renderEnhancedDocx, type DocxRenderStats } from '../utils/docxEngine';
import {
  ChevronLeft,
  ChevronRight,
  Crop,
  FileText,
  FileUp,
  Layers,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfSplitPaneProps {
  pdfBuffer: ArrayBuffer | null;
  pdfName: string;
  onUploadPdf: (file: File) => void;
  onCropToBoard: (dataUrl: string, width: number, height: number, caption: string) => void;
  onUsePageAsBackground: (dataUrl: string) => void;
  onClose: () => void;
}

interface PdfPageItemProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultSize: { width: number; height: number };
  cropMode: boolean;
  capturing: boolean;
  scrollRoot: HTMLDivElement | null;
  onCropComplete: (dataUrl: string, width: number, height: number, pageNumber: number) => void;
  registerPageEl: (pageNumber: number, el: HTMLDivElement | null) => void;
  registerCanvasEl: (pageNumber: number, el: HTMLCanvasElement | null) => void;
}

const PdfPageItem: React.FC<PdfPageItemProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    scale,
    defaultSize,
    cropMode,
    capturing,
    scrollRoot,
    onCropComplete,
    registerPageEl,
    registerCanvasEl,
  }) => {
    const wrapRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [inView, setInView] = useState(pageNumber <= 3);
    const [pageSize, setPageSize] = useState(defaultSize);
    const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    const dragStartRef = useRef<{ x: number; y: number } | null>(null);

    // Sync default size when scale changes before this page has rendered
    useEffect(() => {
      setPageSize(defaultSize);
    }, [defaultSize.width, defaultSize.height]);

    // Register DOM refs for scroll-spy, jump-to-page, and "Làm nền"
    useEffect(() => {
      registerPageEl(pageNumber, wrapRef.current);
      registerCanvasEl(pageNumber, canvasRef.current);
      return () => {
        registerPageEl(pageNumber, null);
        registerCanvasEl(pageNumber, null);
      };
    }, [pageNumber, registerPageEl, registerCanvasEl]);

    // Lazy-render pages near the visible scroll viewport (keeps 200+ page PDFs fast & light)
    useEffect(() => {
      const el = wrapRef.current;
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setInView(entry.isIntersecting);
        },
        {
          root: scrollRoot,
          rootMargin: '750px 0px',
        }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, [scrollRoot]);

    // Render crisp 2x DPI page when near viewport; release backing buffer when far offscreen
    useEffect(() => {
      let cancelled = false;
      const canvas = canvasRef.current;
      if (!canvas) return;

      if (!inView) {
        if (canvas.width !== 0) canvas.width = 0;
        if (canvas.height !== 0) canvas.height = 0;
        return;
      }

      let renderTask: pdfjsLib.RenderTask | null = null;
      pdfDoc.getPage(pageNumber).then((page) => {
        if (cancelled) return;
        const dpr = 2;
        const viewport = page.getViewport({ scale });
        const hiViewport = page.getViewport({ scale: scale * dpr });
        const cssW = Math.round(viewport.width);
        const cssH = Math.round(viewport.height);
        setPageSize((prev) => (prev.width === cssW && prev.height === cssH ? prev : { width: cssW, height: cssH }));

        canvas.width = Math.round(hiViewport.width);
        canvas.height = Math.round(hiViewport.height);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport: hiViewport });
        renderTask.promise.catch(() => {
          // Cancelled render when rapidly scrolling/zooming is expected
        });
      });

      return () => {
        cancelled = true;
        renderTask?.cancel();
      };
    }, [inView, pdfDoc, pageNumber, scale]);

    const handlePointerDown = (e: React.PointerEvent) => {
      if (!cropMode || capturing) return;
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      dragStartRef.current = { x, y };
      setCropRect({ x, y, w: 0, h: 0 });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (!dragStartRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const sx = dragStartRef.current.x;
      const sy = dragStartRef.current.y;
      setCropRect({
        x: Math.min(sx, x),
        y: Math.min(sy, y),
        w: Math.abs(x - sx),
        h: Math.abs(y - sy),
      });
    };

    const handlePointerUp = () => {
      const rectSnapshot = cropRect;
      if (!dragStartRef.current || !rectSnapshot) {
        dragStartRef.current = null;
        return;
      }
      dragStartRef.current = null;
      setCropRect(null);

      if (rectSnapshot.w < 16 || rectSnapshot.h < 16) return;
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0) return;

      const cssRect = canvas.getBoundingClientRect();
      const ratioX = canvas.width / cssRect.width;
      const ratioY = canvas.height / cssRect.height;

      const sx = Math.round(rectSnapshot.x * ratioX);
      const sy = Math.round(rectSnapshot.y * ratioY);
      const sw = Math.round(rectSnapshot.w * ratioX);
      const sh = Math.round(rectSnapshot.h * ratioY);

      const out = document.createElement('canvas');
      out.width = sw;
      out.height = sh;
      const ctx = out.getContext('2d')!;
      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

      const dataUrl = out.toDataURL('image/png');
      const targetW = Math.min(720, Math.max(240, Math.round(rectSnapshot.w * 1.35)));
      const targetH = Math.round((targetW * sh) / Math.max(1, sw));
      onCropComplete(dataUrl, targetW, targetH, pageNumber);
    };

    return (
      <div
        ref={wrapRef}
        data-pdf-page={pageNumber}
        className={`pdf-page-wrap ${cropMode ? 'crop-active' : ''}`}
        style={{ width: pageSize.width, height: pageSize.height }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <canvas
          ref={canvasRef}
          className="pdf-canvas"
          style={{ width: pageSize.width, height: pageSize.height }}
        />
        <span className="pdf-page-badge">Trang {pageNumber}</span>
        {cropRect && (
          <div
            className="pdf-crop-rect"
            style={{
              left: cropRect.x,
              top: cropRect.y,
              width: cropRect.w,
              height: cropRect.h,
            }}
          />
        )}
      </div>
    );
  }
);
PdfPageItem.displayName = 'PdfPageItem';

export const PdfSplitPane: React.FC<PdfSplitPaneProps> = ({
  pdfBuffer,
  pdfName,
  onUploadPdf,
  onCropToBoard,
  onUsePageAsBackground,
  onClose,
}) => {
  const isDocx = pdfName.toLowerCase().endsWith('.docx');

  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const docxHostRef = useRef<HTMLDivElement>(null);
  const docxWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [basePdfPageSize, setBasePdfPageSize] = useState<{ width: number; height: number }>({
    width: 595,
    height: 842,
  });

  const pdfPageElsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const pdfCanvasElsRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const suppressScrollSpyUntilRef = useRef<number>(0);

  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [inputFocused, setInputFocused] = useState(false);
  const [scale, setScale] = useState(1.0);
  const [cropMode, setCropMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docxStats, setDocxStats] = useState<DocxRenderStats | null>(null);

  // Word crop rectangle in CSS coordinates relative to docxHostRef
  const [docxCropRect, setDocxCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const docxDragStartRef = useRef<{ x: number; y: number } | null>(null);

  // Keep pageInput synced when pageNum changes from scrolling or < / > buttons (unless user is typing!)
  useEffect(() => {
    if (!inputFocused) {
      setPageInput(String(pageNum));
    }
  }, [pageNum, inputFocused]);

  const registerPageEl = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) pdfPageElsRef.current.set(pageNumber, el);
    else pdfPageElsRef.current.delete(pageNumber);
  }, []);

  const registerCanvasEl = useCallback((pageNumber: number, el: HTMLCanvasElement | null) => {
    if (el) pdfCanvasElsRef.current.set(pageNumber, el);
    else pdfCanvasElsRef.current.delete(pageNumber);
  }, []);

  // 1A. Load PDF document when buffer changes and file is PDF
  useEffect(() => {
    let cancelled = false;
    if (!pdfBuffer || isDocx) {
      setPdfDoc((prev) => {
        prev?.destroy();
        return null;
      });
      pdfPageElsRef.current.clear();
      pdfCanvasElsRef.current.clear();
      if (!pdfBuffer) {
        setNumPages(0);
        setPageNum(1);
        setPageInput('1');
      }
      return;
    }

    setLoading(true);
    setError(null);
    const copy = pdfBuffer.slice(0);
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    loadingTask.promise
      .then(async (doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        // Probe page 1 dimensions for accurate continuous scroll placeholders
        try {
          const firstPage = await doc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (!cancelled) {
            setBasePdfPageSize({ width: vp.width, height: vp.height });
          }
        } catch {
          // fallback A4
        }
        if (cancelled) {
          doc.destroy();
          return;
        }
        setPdfDoc((prev) => {
          prev?.destroy();
          return doc;
        });
        setNumPages(doc.numPages);
        setPageNum(1);
        setPageInput('1');
        setScale(1.05);
        setLoading(false);
        if (bodyScrollRef.current) {
          bodyScrollRef.current.scrollTop = 0;
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(`Không thể đọc file PDF: ${err?.message || 'Lỗi định dạng'}`);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfBuffer, isDocx]);

  // Destroy pdfDoc on unmount
  useEffect(() => {
    return () => {
      setPdfDoc((prev) => {
        prev?.destroy();
        return null;
      });
    };
  }, []);

  // 1B. Render Word (.docx) document offline with OMML->KaTeX + WMF/EMF/MathType->PNG engine
  useEffect(() => {
    let cancelled = false;
    if (!pdfBuffer || !isDocx) {
      setDocxStats(null);
      return;
    }

    const host = docxHostRef.current;
    if (!host) return;

    setLoading(true);
    setError(null);
    setDocxStats(null);
    host.innerHTML = '';

    renderEnhancedDocx(pdfBuffer, host)
      .then((stats) => {
        if (cancelled) return;
        setDocxStats(stats);
        setNumPages(stats.pageCount);
        setPageNum(1);
        setPageInput('1');
        setScale(0.75);
        setLoading(false);
        if (bodyScrollRef.current) {
          bodyScrollRef.current.scrollTop = 0;
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(`Không thể đọc file Word (.docx): ${err?.message || 'File không hợp lệ hoặc bị mã hóa'}`);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfBuffer, isDocx]);

  // 2. Scroll-spy: auto-update current page indicator while scrolling smoothly through PDF or Word!
  const handleBodyScroll = useCallback(() => {
    if (performance.now() < suppressScrollSpyUntilRef.current) return;
    const scroller = bodyScrollRef.current;
    if (!scroller || numPages <= 1) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const probeY = scrollerRect.top + scrollerRect.height * 0.35;

    if (!isDocx) {
      let bestPage = pageNum;
      let bestDist = Infinity;
      for (let p = 1; p <= numPages; p++) {
        const el = pdfPageElsRef.current.get(p);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top <= probeY && r.bottom >= probeY) {
          bestPage = p;
          break;
        }
        const center = (r.top + r.bottom) / 2;
        const dist = Math.abs(center - probeY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = p;
        }
      }
      if (bestPage !== pageNum) {
        setPageNum(bestPage);
      }
    } else if (docxHostRef.current) {
      const sections = docxHostRef.current.querySelectorAll('section.pinote-docx');
      if (sections.length === 0) return;
      let bestPage = pageNum;
      let bestDist = Infinity;
      sections.forEach((sec, idx) => {
        const r = sec.getBoundingClientRect();
        const center = (r.top + r.bottom) / 2;
        const dist = r.top <= probeY && r.bottom >= probeY ? 0 : Math.abs(center - probeY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPage = idx + 1;
        }
      });
      if (bestPage !== pageNum) {
        setPageNum(bestPage);
      }
    }
  }, [isDocx, numPages, pageNum]);

  // 3. Jump smoothly to any page (for <, >, or typed number + Enter)
  const jumpToPage = useCallback(
    (targetPage: number) => {
      const total = Math.max(1, numPages);
      const safe = Math.max(1, Math.min(total, targetPage));
      setPageNum(safe);
      setPageInput(String(safe));

      const scroller = bodyScrollRef.current;
      if (!scroller) return;

      let targetEl: HTMLElement | null = null;
      if (!isDocx) {
        targetEl = pdfPageElsRef.current.get(safe) ?? null;
      } else if (docxHostRef.current) {
        const sections = docxHostRef.current.querySelectorAll('section.pinote-docx');
        targetEl = (sections[safe - 1] as HTMLElement | undefined) ?? null;
      }

      if (targetEl) {
        suppressScrollSpyUntilRef.current = performance.now() + 450;
        const scrollerRect = scroller.getBoundingClientRect();
        const elRect = targetEl.getBoundingClientRect();
        const nextTop = Math.max(0, scroller.scrollTop + (elRect.top - scrollerRect.top) - 12);
        scroller.scrollTo({ top: nextTop, behavior: 'smooth' });
      }
    },
    [isDocx, numPages]
  );

  const commitPageInput = useCallback(() => {
    const parsed = parseInt(pageInput.trim(), 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      jumpToPage(parsed);
    } else {
      setPageInput(String(pageNum));
    }
  }, [jumpToPage, pageInput, pageNum]);

  // Callback for PDF page crop
  const handlePdfCropComplete = useCallback(
    (dataUrl: string, width: number, height: number, croppedPageNum: number) => {
      onCropToBoard(dataUrl, width, height, `Đề PDF (Tr.${croppedPageNum})`);
    },
    [onCropToBoard]
  );

  // Word (.docx) crop handlers
  const handleDocxPointerDown = (e: React.PointerEvent) => {
    if (!cropMode || capturing) return;
    const host = docxHostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    docxDragStartRef.current = { x, y };
    setDocxCropRect({ x, y, w: 0, h: 0 });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDocxPointerMove = (e: React.PointerEvent) => {
    if (!docxDragStartRef.current) return;
    const host = docxHostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const sx = docxDragStartRef.current.x;
    const sy = docxDragStartRef.current.y;
    setDocxCropRect({
      x: Math.min(sx, x),
      y: Math.min(sy, y),
      w: Math.abs(x - sx),
      h: Math.abs(y - sy),
    });
  };

  const handleDocxPointerUp = async () => {
    const rectSnapshot = docxCropRect;
    if (!docxDragStartRef.current || !rectSnapshot) {
      docxDragStartRef.current = null;
      return;
    }
    docxDragStartRef.current = null;
    setDocxCropRect(null);

    if (rectSnapshot.w < 16 || rectSnapshot.h < 16) return;
    const host = docxHostRef.current;
    if (!host) return;

    setCapturing(true);
    try {
      await document.fonts?.ready;
      const unscaledX = Math.round(rectSnapshot.x / scale);
      const unscaledY = Math.round(rectSnapshot.y / scale);
      const unscaledW = Math.round(rectSnapshot.w / scale);
      const unscaledH = Math.round(rectSnapshot.h / scale);

      const captured = await html2canvas(host, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        scrollX: 0,
        scrollY: 0,
        x: unscaledX,
        y: unscaledY,
        width: unscaledW,
        height: unscaledH,
        onclone: (clonedDoc) => {
          const clonedWrap = clonedDoc.querySelector('[data-docx-scale-wrap="true"]') as HTMLElement | null;
          if (clonedWrap) {
            clonedWrap.style.transform = 'none';
          }
        },
      });
      const dataUrl = captured.toDataURL('image/png');
      const targetW = Math.min(740, Math.max(240, Math.round(unscaledW * 1.05)));
      const targetH = Math.round((targetW * captured.height) / Math.max(1, captured.width));
      onCropToBoard(dataUrl, targetW, targetH, `Đề Word (Tr.${pageNum})`);
    } catch (err) {
      setError(`Không thể cắt vùng Word: ${(err as Error)?.message || ''}`);
    } finally {
      setCapturing(false);
    }
  };

  // Send currently visible page as whiteboard background
  const handleSendFullPage = async () => {
    if (!isDocx) {
      const existingCanvas = pdfCanvasElsRef.current.get(pageNum);
      if (existingCanvas && existingCanvas.width > 0) {
        onUsePageAsBackground(existingCanvas.toDataURL('image/jpeg', 0.92));
        return;
      }
      if (!pdfDoc) return;
      setCapturing(true);
      try {
        const page = await pdfDoc.getPage(pageNum);
        const vp = page.getViewport({ scale: 2 });
        const tmp = document.createElement('canvas');
        tmp.width = Math.round(vp.width);
        tmp.height = Math.round(vp.height);
        await page.render({ canvasContext: tmp.getContext('2d')!, viewport: vp }).promise;
        onUsePageAsBackground(tmp.toDataURL('image/jpeg', 0.92));
      } finally {
        setCapturing(false);
      }
      return;
    }

    const host = docxHostRef.current;
    if (!host) return;
    const sections = host.querySelectorAll('section.pinote-docx');
    const targetSec = (sections[pageNum - 1] as HTMLElement | undefined) ?? host;
    setCapturing(true);
    try {
      await document.fonts?.ready;
      const captured = await html2canvas(targetSec, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
          const clonedWrap = clonedDoc.querySelector('[data-docx-scale-wrap="true"]') as HTMLElement | null;
          if (clonedWrap) {
            clonedWrap.style.transform = 'none';
          }
        },
      });
      onUsePageAsBackground(captured.toDataURL('image/jpeg', 0.92));
    } catch (err) {
      setError(`Không thể chuyển trang Word làm nền: ${(err as Error)?.message || ''}`);
    } finally {
      setCapturing(false);
    }
  };

  const scaledDefaultPdfSize = React.useMemo(
    () => ({
      width: Math.round(basePdfPageSize.width * scale),
      height: Math.round(basePdfPageSize.height * scale),
    }),
    [basePdfPageSize.height, basePdfPageSize.width, scale]
  );

  return (
    <div className="pdf-split-pane">
      <div className="pdf-header">
        <div className="pdf-title-wrap">
          <FileText size={16} />
          <span className="pdf-filename" title={pdfName || 'Chưa mở file PDF hoặc Word'}>
            {pdfName || 'Chữa đề PDF / Word (.docx)'}
          </span>
        </div>
        <div className="pdf-actions">
          <button
            type="button"
            className="btn-xs"
            onClick={() => fileInputRef.current?.click()}
            title="Mở file PDF hoặc Word (.docx) từ máy hoàn toàn ngoại tuyến"
          >
            <FileUp size={14} />
            <span>Mở PDF / Word</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadPdf(file);
              e.target.value = '';
            }}
          />
          <button type="button" className="icon-btn-sm" onClick={onClose} title="Đóng khung tài liệu">
            <X size={16} />
          </button>
        </div>
      </div>

      {pdfBuffer && numPages > 0 && (
        <div className="pdf-subbar">
          <div className="pdf-nav">
            <button
              type="button"
              className="icon-btn-sm"
              disabled={pageNum <= 1}
              onClick={() => jumpToPage(pageNum - 1)}
              title="Trang trước"
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="text"
              inputMode="numeric"
              className="pdf-page-input"
              aria-label="Số trang tài liệu"
              title="Xóa, nhập số trang rồi nhấn Enter để nhảy thẳng tới trang đó"
              value={pageInput}
              onFocus={(e) => {
                setInputFocused(true);
                e.currentTarget.select();
              }}
              onChange={(e) => {
                setPageInput(e.target.value.replace(/[^\d]/g, ''));
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitPageInput();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setPageInput(String(pageNum));
                  e.currentTarget.blur();
                }
              }}
              onBlur={() => {
                setInputFocused(false);
                commitPageInput();
              }}
            />
            <span className="pdf-total">/ {numPages}</span>
            <button
              type="button"
              className="icon-btn-sm"
              disabled={pageNum >= numPages}
              onClick={() => jumpToPage(pageNum + 1)}
              title="Trang sau"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="pdf-tools">
            <button
              type="button"
              className={`btn-xs ${cropMode ? 'active' : ''}`}
              onClick={() => setCropMode((v) => !v)}
              title="Khoanh vùng cắt câu hỏi dán thẳng sang bảng viết"
            >
              <Crop size={14} />
              <span>Cắt đề</span>
            </button>
            <button
              type="button"
              className="btn-xs"
              disabled={capturing}
              onClick={handleSendFullPage}
              title="Đặt trang đang xem làm nền trang bảng viết để viết trực tiếp lên đề"
            >
              <Layers size={14} />
              <span>Làm nền</span>
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.12).toFixed(2))))}
              title="Thu nhỏ tài liệu"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.12).toFixed(2))))}
              title="Phóng to tài liệu"
            >
              <ZoomIn size={15} />
            </button>
          </div>
        </div>
      )}

      <div ref={bodyScrollRef} className="pdf-body" onScroll={handleBodyScroll}>
        {!pdfBuffer ? (
          <div className="pdf-empty">
            <FileText size={42} strokeWidth={1.5} />
            <h4>Chữa đề PDF & Word (.docx) song song</h4>
            <p>
              Mở trực tiếp file <strong>.pdf</strong> hoặc <strong>.docx</strong> hoàn toàn ngoại tuyến. Kéo khoanh vùng
              từng câu hỏi để cắt dán thẳng sang bảng viết bên cạnh!
            </p>
            <button type="button" className="btn-primary" onClick={() => fileInputRef.current?.click()}>
              <FileUp size={16} />
              <span>Chọn file PDF hoặc Word (.docx)</span>
            </button>
          </div>
        ) : error ? (
          <div className="pdf-empty error">{error}</div>
        ) : (
          <div className="pdf-canvas-scroll">
            {(loading || capturing) && (
              <div className="pdf-loading">{capturing ? 'Đang cắt ảnh đề bài...' : 'Đang tải tài liệu...'}</div>
            )}

            {!isDocx && pdfDoc ? (
              Array.from({ length: numPages }, (_, idx) => idx + 1).map((pNum) => (
                <PdfPageItem
                  key={pNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pNum}
                  scale={scale}
                  defaultSize={scaledDefaultPdfSize}
                  cropMode={cropMode}
                  capturing={capturing}
                  scrollRoot={bodyScrollRef.current}
                  onCropComplete={handlePdfCropComplete}
                  registerPageEl={registerPageEl}
                  registerCanvasEl={registerCanvasEl}
                />
              ))
            ) : isDocx ? (
              <div
                ref={docxWrapRef}
                className={`docx-stage-wrap ${cropMode ? 'crop-active' : ''}`}
                onPointerDown={handleDocxPointerDown}
                onPointerMove={handleDocxPointerMove}
                onPointerUp={handleDocxPointerUp}
              >
                <div
                  data-docx-scale-wrap="true"
                  className="docx-scale-inner"
                  style={{
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <div ref={docxHostRef} className="docx-host" />
                </div>
                {docxCropRect && (
                  <div
                    className="pdf-crop-rect"
                    style={{
                      left: docxCropRect.x,
                      top: docxCropRect.y,
                      width: docxCropRect.w,
                      height: docxCropRect.h,
                    }}
                  />
                )}
              </div>
            ) : null}

            {!loading && (
              <div className="pdf-hint-pill">
                {cropMode
                  ? isDocx && docxStats
                    ? `Word: ${docxStats.ommlCount} công thức OMML · ${docxStats.metafileConvertedCount} ảnh WMF/MathType · Cuộn liền mạch & kéo khoanh cắt đề`
                    : 'Cuộn chuột sang trang tự động · Kéo khoanh bất kỳ vùng nào để cắt đề sang bảng viết'
                  : 'Đang tắt chế độ Cắt đề — bật lại nút "Cắt đề" khi muốn trích câu hỏi'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
