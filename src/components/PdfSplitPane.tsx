import React, { useEffect, useRef, useState } from 'react';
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

export const PdfSplitPane: React.FC<PdfSplitPaneProps> = ({
  pdfBuffer,
  pdfName,
  onUploadPdf,
  onCropToBoard,
  onUsePageAsBackground,
  onClose,
}) => {
  const isDocx = pdfName.toLowerCase().endsWith('.docx');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docxHostRef = useRef<HTMLDivElement>(null);
  const docxWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.0);
  const [cropMode, setCropMode] = useState(true);
  const [loading, setLoading] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docxStats, setDocxStats] = useState<DocxRenderStats | null>(null);

  // Crop rectangle in CSS coordinates relative to the active page wrapper
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  // 1A. Load PDF document when buffer changes and file is PDF
  useEffect(() => {
    let cancelled = false;
    if (!pdfBuffer || isDocx) {
      pdfDocRef.current?.destroy();
      pdfDocRef.current = null;
      if (!pdfBuffer) {
        setNumPages(0);
        setPageNum(1);
      }
      return;
    }

    setLoading(true);
    setError(null);
    const copy = pdfBuffer.slice(0);
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        pdfDocRef.current?.destroy();
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setPageNum(1);
        setScale(1.1);
        setLoading(false);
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
        setScale(0.75);
        setLoading(false);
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

  // 2A. Render active PDF page at crisp 2x DPI
  useEffect(() => {
    let cancelled = false;
    if (isDocx) return;
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0) return;

    const safePage = Math.max(1, Math.min(numPages, pageNum));
    let renderTask: pdfjsLib.RenderTask | null = null;

    doc.getPage(safePage).then((page) => {
      if (cancelled) return;
      const dpr = 2;
      const viewport = page.getViewport({ scale });
      const hiViewport = page.getViewport({ scale: scale * dpr });
      canvas.width = Math.round(hiViewport.width);
      canvas.height = Math.round(hiViewport.height);
      canvas.style.width = `${Math.round(viewport.width)}px`;
      canvas.style.height = `${Math.round(viewport.height)}px`;

      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      renderTask = page.render({ canvasContext: ctx, viewport: hiViewport });
      renderTask.promise.catch(() => {
        // Cancelled render is expected when changing page/zoom quickly
      });
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [isDocx, numPages, pageNum, scale]);

  // 2B. Scroll to selected Word page when pageNum changes
  const scrollToDocxPage = (targetPage: number) => {
    const safe = Math.max(1, Math.min(numPages || 1, targetPage));
    setPageNum(safe);
    if (!isDocx || !docxHostRef.current) return;
    const sections = docxHostRef.current.querySelectorAll('section.pinote-docx');
    const sec = sections[safe - 1];
    if (sec) {
      sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Crop interactions (works on BOTH PDF canvas AND Word .docx container!)
  const getCropTargetEl = () => (isDocx ? docxHostRef.current : canvasRef.current);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!cropMode || capturing) return;
    const targetEl = getCropTargetEl();
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    dragStartRef.current = { x, y };
    setCropRect({ x, y, w: 0, h: 0 });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    const targetEl = getCropTargetEl();
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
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

  const handlePointerUp = async () => {
    const rectSnapshot = cropRect;
    if (!dragStartRef.current || !rectSnapshot) {
      dragStartRef.current = null;
      return;
    }
    dragStartRef.current = null;
    setCropRect(null);

    if (rectSnapshot.w < 16 || rectSnapshot.h < 16) return;

    if (!isDocx) {
      // Fast pixel-exact crop from rendered 2x PDF canvas
      const canvas = canvasRef.current;
      if (!canvas) return;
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
      const targetH = Math.round((targetW * sh) / sw);
      onCropToBoard(dataUrl, targetW, targetH, `Đề PDF (Tr.${pageNum})`);
      return;
    }

    // Word (.docx) high-DPI crop via html2canvas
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

  const handleSendFullPage = async () => {
    if (!isDocx) {
      if (!canvasRef.current) return;
      onUsePageAsBackground(canvasRef.current.toDataURL('image/jpeg', 0.92));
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
              onClick={() => scrollToDocxPage(pageNum - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="number"
              className="pdf-page-input"
              min={1}
              max={numPages}
              value={pageNum}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (!Number.isNaN(v)) scrollToDocxPage(v);
              }}
            />
            <span className="pdf-total">/ {numPages}</span>
            <button
              type="button"
              className="icon-btn-sm"
              disabled={pageNum >= numPages}
              onClick={() => scrollToDocxPage(pageNum + 1)}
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
              title="Đặt trang này làm nền trang bảng viết để viết trực tiếp lên đề"
            >
              <Layers size={14} />
              <span>Làm nền</span>
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.12).toFixed(2))))}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.12).toFixed(2))))}
            >
              <ZoomIn size={15} />
            </button>
          </div>
        </div>
      )}

      <div className="pdf-body">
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

            {!isDocx ? (
              <div
                className={`pdf-page-wrap ${cropMode ? 'crop-active' : ''}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
              >
                <canvas ref={canvasRef} className="pdf-canvas" />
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
            ) : (
              <div
                ref={docxWrapRef}
                className={`docx-stage-wrap ${cropMode ? 'crop-active' : ''}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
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
            )}

            {cropMode && (
              <div className="pdf-hint-pill">
                Kéo chuột/bút khoanh vùng câu hỏi trên {isDocx ? 'Word' : 'PDF'} để cắt dán thẳng sang bảng viết
                {isDocx && docxStats && (docxStats.ommlCount > 0 || docxStats.metafileConvertedCount > 0 || docxStats.vmlRescuedCount > 0) && (
                  <> · Đã phục hồi {docxStats.ommlCount} công thức & {Math.max(docxStats.metafileConvertedCount, docxStats.vmlRescuedCount)} hình/MathType</>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
