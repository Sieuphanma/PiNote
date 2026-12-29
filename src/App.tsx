import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Flame,
  LogOut,
  PenTool,
  Plus,
} from 'lucide-react';
import type {
  AppSettings,
  CanvasObject,
  Geometry3DData,
  GraphData,
  Notebook,
  Page,
  PaperTemplateId,
  Stroke,
  ToolType,
  VariationTableData,
} from './types/note';
import {
  clearAllSessionData,
  createBlankPage,
  createNewNotebook,
  deleteNotebookById,
  loadPdfFile,
  loadSettings,
  parsePinoteBackup,
  saveActiveNotebookId,
  saveNotebook,
  savePdfFile,
  saveSettings,
  uid,
} from './db/storage';
import { getTemplateMeta } from './utils/templates';
import { exportNotebookAsPdf, exportPageAsPng } from './utils/exportPdf';
import { TopToolbar } from './components/TopToolbar';
import { Sidebar } from './components/Sidebar';
import { WhiteboardCanvas, type WhiteboardHandle } from './components/WhiteboardCanvas';
import { PdfSplitPane } from './components/PdfSplitPane';
import { Geometry3DModal } from './components/Geometry3DModal';
import { GraphModal } from './components/GraphModal';
import { VariationTableModal } from './components/VariationTableModal';
import { ScientificCalc } from './components/ScientificCalc';
import { TemplatePicker } from './components/TemplatePicker';
import { LectureRecorder } from './components/LectureRecorder';
import { CountdownTimer } from './components/CountdownTimer';

interface PageSnapshot {
  strokes: Stroke[];
  objects: CanvasObject[];
}

type NotebookHistoryEntry =
  | { kind: 'board'; pageId: string; prev: PageSnapshot; next: PageSnapshot }
  | { kind: 'doc'; pageNum: number; prev: Stroke[]; next: Stroke[] };

interface NotebookHistoryState {
  past: NotebookHistoryEntry[];
  future: NotebookHistoryEntry[];
  boardBaselines: Map<string, PageSnapshot>;
  docBaselines: Map<number, Stroke[]>;
}

interface TauriOpenedFile {
  name: string;
  ext: string;
  base64: string;
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [activeNbId, setActiveNbId] = useState<string>('');
  const [settings, setSettings] = useState<AppSettings>({
    theme: 'light',
    palmRejection: false,
    pressureSensitivity: true,
    showRuler: false,
  });

  // Tool state
  const [tool, setTool] = useState<ToolType>('pen');
  const [color, setColor] = useState<string>('#1e293b');
  const [size, setSize] = useState<number>(2.5);
  const [zoom, setZoom] = useState<number>(0.72);

  // Panels & Modals
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(window.innerWidth > 1180);
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean>(window.innerWidth <= 767);
  const [isOverlaySidebar, setIsOverlaySidebar] = useState<boolean>(window.innerWidth <= 1080);
  const [pdfOpen, setPdfOpen] = useState<boolean>(false);
  const [pdfSplitPct, setPdfSplitPct] = useState<number>(44);

  useEffect(() => {
    const onResize = () => {
      setIsNarrowViewport(window.innerWidth <= 767);
      setIsOverlaySidebar(window.innerWidth <= 1080);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);

  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [geoModal, setGeoModal] = useState<{ open: boolean; tab: 'studio' | 'prompt'; editingObj?: CanvasObject }>({
    open: false,
    tab: 'studio',
  });
  const [graphModal, setGraphModal] = useState<{ open: boolean; editingObj?: CanvasObject }>({ open: false });
  const [variationModal, setVariationModal] = useState<{ open: boolean; editingObj?: CanvasObject }>({ open: false });
  const [calcOpen, setCalcOpen] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ strokes: Stroke[]; objects: CanvasObject[] } | null>(null);
  const [boardScrollReq, setBoardScrollReq] = useState<{ pageId: string; seq: number }>({ pageId: '', seq: 0 });
  const [boardPageInput, setBoardPageInput] = useState('1');
  const [boardInputFocused, setBoardInputFocused] = useState(false);

  // Undo / Redo stacks keyed by notebookId (supports both whiteboard pages & PDF/Word pages!)
  const historyRef = useRef<Map<string, NotebookHistoryState>>(new Map());
  const [, setHistoryTick] = useState(0);

  const whiteboardRef = useRef<WhiteboardHandle>(null);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Boot: always start fresh & clean (wipe previous session's notebooks/PDFs)
  // Also auto-open any .pdf / .docx / .pinote file passed via OS "Open with -> PiNote"!
  useEffect(() => {
    let unlistenOpen: (() => void) | null = null;

    const handleIncomingDesktopFile = async (payload: TauriOpenedFile, targetNb?: Notebook) => {
      const buffer = base64ToArrayBuffer(payload.base64);
      if (payload.ext === 'pinote') {
        try {
          const text = new TextDecoder().decode(new Uint8Array(buffer));
          const file = new File([text], payload.name, { type: 'application/json' });
          const imported = await parsePinoteBackup(file);
          if (imported.length > 0) {
            for (const nb of imported) await saveNotebook(nb);
            setNotebooks(imported);
            setActiveNbId(imported[0].id);
            showToast(`Đã mở vở: ${payload.name}`);
          }
        } catch (err) {
          showToast((err as Error).message || 'Không thể mở file .pinote');
        }
        return;
      }

      if (payload.ext === 'pdf' || payload.ext === 'docx') {
        const pdfId = uid('pdf');
        await savePdfFile({ id: pdfId, name: payload.name, data: buffer, updatedAt: Date.now() });
        setPdfBuffer(buffer);
        setPdfOpen(true);
        setSidebarOpen(false);
        if (targetNb) {
          const updated: Notebook = {
            ...targetNb,
            title: payload.name.replace(/\.(pdf|docx)$/i, '') || targetNb.title,
            pdfFileId: pdfId,
            pdfFileName: payload.name,
            docStrokes: {},
            updatedAt: Date.now(),
          };
          setNotebooks([updated]);
          setActiveNbId(updated.id);
        } else {
          setNotebooks((prev) =>
            prev.map((nb, idx) =>
              idx === 0
                ? { ...nb, pdfFileId: pdfId, pdfFileName: payload.name, docStrokes: {}, updatedAt: Date.now() }
                : nb
            )
          );
        }
        showToast(`Đã mở trực tiếp: ${payload.name}`);
      }
    };

    (async () => {
      const [loadedSettings] = await Promise.all([
        loadSettings(),
        clearAllSessionData(),
      ]);
      setSettings(loadedSettings);
      document.documentElement.dataset.theme = loadedSettings.theme;

      const starter = createNewNotebook('Vở Toán học — PiNote', 'ruled-vn');
      setNotebooks([starter]);
      setActiveNbId(starter.id);
      setPdfBuffer(null);
      setReady(true);

      if (isTauriDesktop()) {
        try {
          const pending = await invoke<TauriOpenedFile | null>('take_pending_open_file');
          if (pending) {
            await handleIncomingDesktopFile(pending, starter);
          }
          unlistenOpen = await listen<TauriOpenedFile>('pinote-open-file', (ev) => {
            if (ev.payload) {
              handleIncomingDesktopFile(ev.payload).catch(console.error);
            }
          });
        } catch (err) {
          console.warn('[PiNote Tauri] Open-with hook skipped:', err);
        }
      }
    })();

    return () => {
      unlistenOpen?.();
    };
  }, [showToast]);

  const activeNotebook = notebooks.find((n) => n.id === activeNbId) ?? notebooks[0];
  const activePage: Page | undefined =
    activeNotebook?.pages.find((p) => p.id === activeNotebook.activePageId) ?? activeNotebook?.pages[0];

  // Sync window title (Windows taskbar / Alt+Tab / macOS / browser tab) with current file or notebook
  useEffect(() => {
    const docName = activeNotebook?.pdfFileName?.trim();
    const nbTitle = activeNotebook?.title?.trim();
    let windowTitle = 'PiNote';
    if (docName) {
      windowTitle = `${docName} — PiNote`;
    } else if (nbTitle && nbTitle !== 'Vở Toán học — PiNote') {
      windowTitle = `${nbTitle} — PiNote`;
    }
    document.title = windowTitle;
    if (isTauriDesktop()) {
      getCurrentWindow()
        .setTitle(windowTitle)
        .catch((err) => console.warn('[PiNote Tauri] setTitle failed:', err));
    }
  }, [activeNotebook?.pdfFileName, activeNotebook?.title]);

  // Load linked PDF buffer from IndexedDB when switching notebooks
  useEffect(() => {
    let cancelled = false;
    if (!activeNotebook?.pdfFileId) {
      setPdfBuffer(null);
      return;
    }
    loadPdfFile(activeNotebook.pdfFileId).then((stored) => {
      if (!cancelled) {
        setPdfBuffer(stored?.data ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeNotebook?.id, activeNotebook?.pdfFileId]);

  // Persist active notebook (debounced)
  const persistNotebook = useCallback((nb: Notebook) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveNotebook(nb).catch(console.error);
    }, 260);
  }, []);

  const updateActiveNotebook = useCallback(
    (updater: (nb: Notebook) => Notebook) => {
      setNotebooks((prev) =>
        prev.map((nb) => {
          if (nb.id !== activeNbId) return nb;
          const updated = { ...updater(nb), updatedAt: Date.now() };
          persistNotebook(updated);
          return updated;
        })
      );
    },
    [activeNbId, persistNotebook]
  );

  // History helpers
  const ensureNotebookHistory = useCallback((notebookId: string): NotebookHistoryState => {
    let h = historyRef.current.get(notebookId);
    if (!h) {
      h = {
        past: [],
        future: [],
        boardBaselines: new Map(),
        docBaselines: new Map(),
      };
      historyRef.current.set(notebookId, h);
    }
    return h;
  }, []);

  const commitPageChange = useCallback(
    (patch: Partial<Page>, pushHistory = false, targetPageId?: string) => {
      if (!activeNotebook) return;
      const target =
        (targetPageId ? activeNotebook.pages.find((p) => p.id === targetPageId) : activePage) ?? activePage;
      if (!target) return;

      if (patch.strokes !== undefined || patch.objects !== undefined) {
        const nh = ensureNotebookHistory(activeNotebook.id);
        if (!nh.boardBaselines.has(target.id)) {
          nh.boardBaselines.set(target.id, { strokes: target.strokes, objects: target.objects });
        }
        if (pushHistory) {
          const prev = nh.boardBaselines.get(target.id)!;
          const next: PageSnapshot = {
            strokes: patch.strokes ?? target.strokes,
            objects: patch.objects ?? target.objects,
          };
          nh.past = [...nh.past.slice(-60), { kind: 'board', pageId: target.id, prev, next }];
          nh.future = [];
          nh.boardBaselines.set(target.id, next);
          setHistoryTick((t) => t + 1);
        }
      }

      updateActiveNotebook((nb) => ({
        ...nb,
        pages: nb.pages.map((p) =>
          p.id === target.id ? { ...p, ...patch, updatedAt: Date.now() } : p
        ),
      }));
    },
    [activeNotebook, activePage, ensureNotebookHistory, updateActiveNotebook]
  );

  const handleDocStrokesChange = useCallback(
    (docPageNum: number, strokes: Stroke[], pushHistory = false) => {
      if (!activeNotebook) return;
      const nh = ensureNotebookHistory(activeNotebook.id);
      if (!nh.docBaselines.has(docPageNum)) {
        nh.docBaselines.set(docPageNum, activeNotebook.docStrokes?.[docPageNum] ?? []);
      }
      if (pushHistory) {
        const prev = nh.docBaselines.get(docPageNum)!;
        nh.past = [...nh.past.slice(-60), { kind: 'doc', pageNum: docPageNum, prev, next: strokes }];
        nh.future = [];
        nh.docBaselines.set(docPageNum, strokes);
        setHistoryTick((t) => t + 1);
      }
      updateActiveNotebook((nb) => ({
        ...nb,
        docStrokes: { ...(nb.docStrokes ?? {}), [docPageNum]: strokes },
      }));
    },
    [activeNotebook, ensureNotebookHistory, updateActiveNotebook]
  );

  const handleUndo = useCallback(() => {
    if (!activeNotebook) return;
    const nh = ensureNotebookHistory(activeNotebook.id);
    const entry = nh.past.pop();
    if (!entry) return;
    nh.future.push(entry);
    setHistoryTick((t) => t + 1);
    if (entry.kind === 'board') {
      nh.boardBaselines.set(entry.pageId, entry.prev);
      updateActiveNotebook((nb) => ({
        ...nb,
        pages: nb.pages.map((p) =>
          p.id === entry.pageId ? { ...p, strokes: entry.prev.strokes, objects: entry.prev.objects } : p
        ),
      }));
    } else {
      nh.docBaselines.set(entry.pageNum, entry.prev);
      updateActiveNotebook((nb) => ({
        ...nb,
        docStrokes: { ...(nb.docStrokes ?? {}), [entry.pageNum]: entry.prev },
      }));
    }
  }, [activeNotebook, ensureNotebookHistory, updateActiveNotebook]);

  const handleRedo = useCallback(() => {
    if (!activeNotebook) return;
    const nh = ensureNotebookHistory(activeNotebook.id);
    const entry = nh.future.pop();
    if (!entry) return;
    nh.past.push(entry);
    setHistoryTick((t) => t + 1);
    if (entry.kind === 'board') {
      nh.boardBaselines.set(entry.pageId, entry.next);
      updateActiveNotebook((nb) => ({
        ...nb,
        pages: nb.pages.map((p) =>
          p.id === entry.pageId ? { ...p, strokes: entry.next.strokes, objects: entry.next.objects } : p
        ),
      }));
    } else {
      nh.docBaselines.set(entry.pageNum, entry.next);
      updateActiveNotebook((nb) => ({
        ...nb,
        docStrokes: { ...(nb.docStrokes ?? {}), [entry.pageNum]: entry.next },
      }));
    }
  }, [activeNotebook, ensureNotebookHistory, updateActiveNotebook]);

  const activeHistory = activeNotebook ? historyRef.current.get(activeNotebook.id) : undefined;
  const canUndo = (activeHistory?.past.length ?? 0) > 0;
  const canRedo = (activeHistory?.future.length ?? 0) > 0;

  // Settings updater
  const patchSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      document.documentElement.dataset.theme = next.theme;
      saveSettings(next).catch(console.error);
      return next;
    });
  }, []);

  // Global keyboard shortcuts (Ctrl+Z, Ctrl+Y, F5 Presentation, Tool hotkeys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'F5') {
        e.preventDefault();
        setPresentationMode((v) => {
          const next = !v;
          if (next) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          } else if (document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
          }
          return next;
        });
        return;
      }

      if (e.key === 'Escape') {
        if (presentationMode) {
          setPresentationMode(false);
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        }
        return;
      }

      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'p') setTool('pen');
        else if (k === 'h') setTool('highlighter');
        else if (k === 'l') setTool('laser');
        else if (k === 'e') setTool('eraser-stroke');
        else if (k === 's') setTool('lasso');
      }
    };

    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setPresentationMode(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [handleRedo, handleUndo, presentationMode]);

  // Notebook & Page Operations
  const handleSelectNotebook = (id: string) => {
    setActiveNbId(id);
    saveActiveNotebookId(id).catch(console.error);
  };

  const handleCreateNotebook = async (title: string, nbColor: string) => {
    const nb = createNewNotebook(title, activePage?.template ?? 'ruled-vn', nbColor);
    await saveNotebook(nb);
    setNotebooks((prev) => [nb, ...prev]);
    handleSelectNotebook(nb.id);
    showToast(`Đã tạo vở "${title}"`);
  };

  const handleRenameNotebook = (id: string, title: string) => {
    setNotebooks((prev) =>
      prev.map((nb) => {
        if (nb.id !== id) return nb;
        const next = { ...nb, title, updatedAt: Date.now() };
        saveNotebook(next).catch(console.error);
        return next;
      })
    );
  };

  const handleDeleteNotebook = async (id: string) => {
    if (notebooks.length <= 1) return;
    await deleteNotebookById(id);
    const remaining = notebooks.filter((n) => n.id !== id);
    setNotebooks(remaining);
    if (activeNbId === id && remaining[0]) {
      handleSelectNotebook(remaining[0].id);
    }
    showToast('Đã xóa vở');
  };

  const handleScrollSelectPage = useCallback(
    (pageId: string) => {
      updateActiveNotebook((nb) => (nb.activePageId === pageId ? nb : { ...nb, activePageId: pageId }));
    },
    [updateActiveNotebook]
  );

  const handleSelectPage = useCallback(
    (pageId: string) => {
      updateActiveNotebook((nb) => ({ ...nb, activePageId: pageId }));
      setBoardScrollReq((prev) => ({ pageId, seq: prev.seq + 1 }));
    },
    [updateActiveNotebook]
  );

  const handleAddPage = useCallback(() => {
    if (!activeNotebook || !activePage) return;
    const newPage = createBlankPage(activeNotebook.pages.length + 1, activePage.template);
    updateActiveNotebook((nb) => ({
      ...nb,
      pages: [...nb.pages, newPage],
      activePageId: newPage.id,
    }));
    setBoardScrollReq((prev) => ({ pageId: newPage.id, seq: prev.seq + 1 }));
  }, [activeNotebook, activePage, updateActiveNotebook]);

  const handleAutoAppendPage = useCallback(() => {
    if (!activeNotebook) return;
    const lastPage = activeNotebook.pages[activeNotebook.pages.length - 1] ?? activePage;
    const nextNum = activeNotebook.pages.length + 1;
    const newPage = createBlankPage(nextNum, lastPage?.template ?? 'ruled-vn');
    updateActiveNotebook((nb) => ({
      ...nb,
      pages: [...nb.pages, newPage],
      activePageId: newPage.id,
    }));
    setBoardScrollReq((prev) => ({ pageId: newPage.id, seq: prev.seq + 1 }));
    showToast(`Đã tự động thêm Trang ${nextNum}`);
  }, [activeNotebook, activePage, showToast, updateActiveNotebook]);

  const handleDuplicatePage = (pageId: string) => {
    if (!activeNotebook) return;
    const src = activeNotebook.pages.find((p) => p.id === pageId);
    if (!src) return;
    const copy: Page = {
      ...JSON.parse(JSON.stringify(src)),
      id: uid('pg'),
      title: `${src.title} (bản sao)`,
      updatedAt: Date.now(),
    };
    const idx = activeNotebook.pages.findIndex((p) => p.id === pageId);
    const pages = [...activeNotebook.pages];
    pages.splice(idx + 1, 0, copy);
    updateActiveNotebook((nb) => ({ ...nb, pages, activePageId: copy.id }));
    showToast('Đã nhân bản trang');
  };

  const handleDeletePage = (pageId: string) => {
    if (!activeNotebook || activeNotebook.pages.length <= 1) return;
    const idx = activeNotebook.pages.findIndex((p) => p.id === pageId);
    const pages = activeNotebook.pages.filter((p) => p.id !== pageId);
    const nextActive = pages[Math.max(0, idx - 1)]?.id ?? pages[0].id;
    updateActiveNotebook((nb) => ({ ...nb, pages, activePageId: nextActive }));
  };

  // Switch template & auto-adjust ink contrast when switching to dark chalkboard!
  const handleSelectTemplate = (tplId: PaperTemplateId) => {
    const meta = getTemplateMeta(tplId);
    commitPageChange({ template: tplId }, false);
    if (meta.isDark && (color === '#0f172a' || color === '#1e293b')) {
      setColor('#ffffff');
    } else if (!meta.isDark && color === '#ffffff') {
      setColor('#1e293b');
    }
    showToast(`Mẫu giấy: ${meta.name}`);
  };

  // Insert / Update Canvas Objects
  const upsertObject = (obj: CanvasObject, isEdit: boolean) => {
    if (!activePage) return;
    const next = isEdit
      ? activePage.objects.map((o) => (o.id === obj.id ? obj : o))
      : [...activePage.objects, obj];
    commitPageChange({ objects: next }, true);
  };

  const handleInsertImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = 620;
        const ratio = Math.min(1, maxW / img.width);
        upsertObject(
          {
            id: uid('obj'),
            type: 'image',
            x: 160,
            y: 160,
            width: Math.round(img.width * ratio),
            height: Math.round(img.height * ratio),
            src: dataUrl,
            caption: file.name,
          },
          false
        );
        showToast('Đã chèn ảnh lên bảng viết');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  // PDF / Word (DOCX) Split Pane handlers
  const handleUploadPdf = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const pdfId = activeNotebook.pdfFileId ?? uid('pdf');
    await savePdfFile({ id: pdfId, name: file.name, data: buffer, updatedAt: Date.now() });
    setPdfBuffer(buffer);
    const nh = historyRef.current.get(activeNotebook.id);
    if (nh) {
      nh.docBaselines.clear();
      nh.past = nh.past.filter((e) => e.kind !== 'doc');
      nh.future = nh.future.filter((e) => e.kind !== 'doc');
      setHistoryTick((t) => t + 1);
    }
    updateActiveNotebook((nb) => ({ ...nb, pdfFileId: pdfId, pdfFileName: file.name, docStrokes: {} }));
    showToast(`Đã mở tài liệu: ${file.name}`);
  };

  const handleCropPdfToBoard = (dataUrl: string, width: number, height: number, caption: string) => {
    if (!activePage) return;
    // Stack newly cropped questions neatly vertically
    const existingCount = activePage.objects.length;
    const yOffset = Math.min(activePage.height - height - 40, 110 + (existingCount % 4) * 180);
    upsertObject(
      {
        id: uid('obj'),
        type: 'image',
        x: 170,
        y: Math.max(60, yOffset),
        width,
        height,
        src: dataUrl,
        caption,
      },
      false
    );
    showToast('Đã cắt câu hỏi & dán sang bảng viết!');
  };

  // Insert 3D / Graph / Variation objects
  const handleInsert3D = (geoData: Geometry3DData, dataUrl: string) => {
    const editing = geoModal.editingObj;
    upsertObject(
      {
        id: editing?.id ?? uid('obj'),
        type: 'geometry3d',
        x: editing?.x ?? 220,
        y: editing?.y ?? 200,
        width: editing?.width ?? 500,
        height: editing?.height ?? 375,
        src: dataUrl,
        geometry3d: geoData,
        caption: geoData.title,
      },
      Boolean(editing)
    );
    setGeoModal({ open: false, tab: 'studio' });
    showToast(editing ? 'Đã cập nhật hình 3D' : 'Đã chèn hình 3D/Oxyz (nhấp đúp để xoay lại)');
  };

  const handleInsertGraph = (graphData: GraphData, dataUrl: string) => {
    const editing = graphModal.editingObj;
    upsertObject(
      {
        id: editing?.id ?? uid('obj'),
        type: 'graph',
        x: editing?.x ?? 200,
        y: editing?.y ?? 200,
        width: editing?.width ?? 520,
        height: editing?.height ?? 385,
        src: dataUrl,
        graph: graphData,
        caption: 'Đồ thị hàm số',
      },
      Boolean(editing)
    );
    setGraphModal({ open: false });
    showToast(editing ? 'Đã cập nhật đồ thị' : 'Đã chèn đồ thị hàm số');
  };

  const handleInsertVariation = (varData: VariationTableData, dataUrl: string) => {
    const editing = variationModal.editingObj;
    const h = varData.showYRow ? 220 : 120;
    upsertObject(
      {
        id: editing?.id ?? uid('obj'),
        type: 'variation',
        x: editing?.x ?? 180,
        y: editing?.y ?? 220,
        width: editing?.width ?? 600,
        height: editing?.height ?? h,
        src: dataUrl,
        variation: varData,
        caption: varData.title,
      },
      Boolean(editing)
    );
    setVariationModal({ open: false });
    showToast(editing ? 'Đã cập nhật bảng biến thiên' : 'Đã chèn bảng biến thiên');
  };

  const handleEditObject = (obj: CanvasObject) => {
    if (obj.type === 'geometry3d' && obj.geometry3d) {
      setGeoModal({ open: true, tab: 'studio', editingObj: obj });
    } else if (obj.type === 'graph' && obj.graph) {
      setGraphModal({ open: true, editingObj: obj });
    } else if (obj.type === 'variation' && obj.variation) {
      setVariationModal({ open: true, editingObj: obj });
    }
  };

  // Split divider drag (supports horizontal on desktop & vertical on narrow stacked screens)
  const startSplitResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const stacked = window.innerWidth <= 767;
    const startCoord = stacked ? e.clientY : e.clientX;
    const startPct = pdfSplitPct;
    const totalSpan = stacked
      ? Math.max(320, window.innerHeight - 90)
      : Math.max(400, window.innerWidth - (sidebarOpen && !isOverlaySidebar ? 268 : 0));
    const onMove = (ev: PointerEvent) => {
      const currentCoord = stacked ? ev.clientY : ev.clientX;
      const deltaPct = ((currentCoord - startCoord) / totalSpan) * 100;
      setPdfSplitPct(Math.max(22, Math.min(76, startPct + deltaPct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activePageIdx = activeNotebook?.pages.findIndex((p) => p.id === activePage?.id) ?? 0;

  useEffect(() => {
    if (!boardInputFocused) {
      setBoardPageInput(String(activePageIdx + 1));
    }
  }, [activePageIdx, boardInputFocused]);

  const commitBoardPageInput = useCallback(() => {
    if (!activeNotebook) return;
    const total = activeNotebook.pages.length;
    const parsed = parseInt(boardPageInput.trim(), 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const clamped = Math.max(1, Math.min(total, parsed));
      const targetPage = activeNotebook.pages[clamped - 1];
      if (targetPage) {
        handleSelectPage(targetPage.id);
      }
      setBoardPageInput(String(clamped));
    } else {
      setBoardPageInput(String(activePageIdx + 1));
    }
  }, [activeNotebook, activePageIdx, boardPageInput, handleSelectPage]);

  if (!ready || !activeNotebook || !activePage) {
    return (
      <div className="boot-screen">
        <div className="boot-pi">π</div>
        <p>Đang tải không gian viết ngoại tuyến PiNote...</p>
      </div>
    );
  }

  const templateMeta = getTemplateMeta(activePage.template);

  return (
    <div className={`app-shell ${presentationMode ? 'is-presentation' : ''}`}>
      {/* Top Toolbar (hidden cleanly in F5 Presentation mode) */}
      {!presentationMode && (
        <TopToolbar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          tool={tool}
          onSelectTool={setTool}
          color={color}
          onChangeColor={setColor}
          size={size}
          onChangeSize={setSize}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          palmRejection={settings.palmRejection}
          onTogglePalmRejection={() => {
            patchSettings({ palmRejection: !settings.palmRejection });
            showToast(!settings.palmRejection ? 'Đã BẬT chống tì tay (Chỉ nhận bút Stylus)' : 'Đã TẮT chống tì tay');
          }}
          showRuler={settings.showRuler}
          onToggleRuler={() => patchSettings({ showRuler: !settings.showRuler })}
          timerOpen={timerOpen}
          onToggleTimer={() => setTimerOpen((v) => !v)}
          pdfOpen={pdfOpen}
          onTogglePdf={() => setPdfOpen((v) => !v)}
          onOpenTemplates={() => setTemplatePickerOpen(true)}
          onOpen3D={(tab = 'studio') => setGeoModal({ open: true, tab })}
          onOpenGraph={() => setGraphModal({ open: true })}
          onOpenVariation={() => setVariationModal({ open: true })}
          onToggleCalc={() => setCalcOpen((v) => !v)}
          onInsertImage={handleInsertImageFile}
          onClearPage={() => {
            if (confirm('Xóa toàn bộ nét vẽ và đối tượng trên trang hiện tại?')) {
              commitPageChange({ strokes: [], objects: [], backgroundImage: undefined }, true);
            }
          }}
          onEnterPresentation={() => {
            setPresentationMode(true);
            document.documentElement.requestFullscreen?.().catch(() => {});
          }}
          recorderOpen={recorderOpen}
          onToggleRecorder={() => setRecorderOpen((v) => !v)}
          theme={settings.theme}
          onToggleTheme={() => patchSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })}
          zoom={zoom}
          onZoomIn={() => whiteboardRef.current?.zoomIn()}
          onZoomOut={() => whiteboardRef.current?.zoomOut()}
          onResetZoom={() => whiteboardRef.current?.resetView()}
          hasClipboard={Boolean(clipboard && (clipboard.strokes.length > 0 || clipboard.objects.length > 0))}
          onPasteClipboard={() => whiteboardRef.current?.pasteFromClipboard()}
        />
      )}

      {/* Main Workspace Area */}
      <div className="workspace-main">
        {!presentationMode && sidebarOpen && isOverlaySidebar && (
          <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
        )}
        {!presentationMode && (
          <Sidebar
            open={sidebarOpen}
            notebooks={notebooks}
            activeNotebook={activeNotebook}
            activePage={activePage}
            onClose={() => setSidebarOpen(false)}
            onSelectNotebook={handleSelectNotebook}
            onCreateNotebook={handleCreateNotebook}
            onRenameNotebook={handleRenameNotebook}
            onDeleteNotebook={handleDeleteNotebook}
            onSelectPage={handleSelectPage}
            onAddPage={handleAddPage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onExportPng={async () => {
              await exportPageAsPng(activePage, `${activeNotebook.title}-${activePage.title}`);
              showToast('Đã xuất ảnh PNG độ nét cao!');
            }}
            onExportPdf={async () => {
              showToast('Đang xuất vở ra file PDF...');
              await exportNotebookAsPdf(activeNotebook);
              showToast('Đã xuất file PDF thành công!');
            }}
          />
        )}

        {/* Split-Screen PDF Pane */}
        {pdfOpen && !presentationMode && (
          <>
            <div
              className="pdf-pane-wrapper"
              style={isNarrowViewport ? { height: `${pdfSplitPct}%`, width: '100%' } : { width: `${pdfSplitPct}%` }}
            >
              <PdfSplitPane
                pdfBuffer={pdfBuffer}
                pdfName={activeNotebook.pdfFileName ?? ''}
                tool={tool}
                color={color}
                size={size}
                palmRejection={settings.palmRejection}
                pressureSensitivity={settings.pressureSensitivity}
                docStrokes={activeNotebook.docStrokes ?? {}}
                clipboard={clipboard}
                onCopyToClipboard={(data) => {
                  setClipboard(data);
                  const total = data.strokes.length + data.objects.length;
                  showToast(`Đã sao chép ${total} thành phần`);
                }}
                onNotify={showToast}
                onChangeDocStrokes={handleDocStrokesChange}
                onSelectTool={setTool}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onUploadPdf={handleUploadPdf}
                onCropToBoard={handleCropPdfToBoard}
                onClose={() => setPdfOpen(false)}
              />
            </div>
            <div className="split-divider" onPointerDown={startSplitResize} title="Kéo để chỉnh tỉ lệ chia đôi màn hình" />
          </>
        )}

        {/* Primary Whiteboard Stage */}
        <main className="board-column">
          <WhiteboardCanvas
            ref={whiteboardRef}
            notebookId={activeNotebook.id}
            pages={activeNotebook.pages}
            page={activePage}
            scrollRequest={boardScrollReq}
            tool={tool}
            color={color}
            size={size}
            palmRejection={settings.palmRejection}
            pressureSensitivity={settings.pressureSensitivity}
            showRuler={settings.showRuler}
            presentationMode={presentationMode}
            onSelectPage={handleScrollSelectPage}
            onAutoAppendPage={handleAutoAppendPage}
            onChangeStrokes={(strokes, commit, pageId) => commitPageChange({ strokes }, commit, pageId)}
            onChangeObjects={(objects, commit, pageId) => commitPageChange({ objects }, commit, pageId)}
            onChangePageContent={(strokes, objects, commit, pageId) =>
              commitPageChange({ strokes, objects }, commit, pageId)
            }
            clipboard={clipboard}
            onCopyToClipboard={(data) => {
              setClipboard(data);
              const total = data.strokes.length + data.objects.length;
              showToast(`Đã sao chép ${total} thành phần (Ctrl+V hoặc nút Dán để dán)`);
            }}
            onNotify={showToast}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onEditObject={handleEditObject}
            onZoomChange={setZoom}
          />

          {/* Bottom Page Status Bar */}
          {!presentationMode && (
            <footer className="bottom-bar">
              <div className="bottom-left">
                <span className="nb-badge" style={{ borderColor: activeNotebook.color }}>
                  {activeNotebook.title}
                </span>
                <button
                  type="button"
                  className="tpl-badge"
                  onClick={() => setTemplatePickerOpen(true)}
                  title="Nhấn để đổi mẫu giấy"
                >
                  {templateMeta.name}
                </button>
              </div>

              <div className="page-pager">
                <button
                  type="button"
                  className="icon-btn-sm"
                  disabled={activePageIdx <= 0}
                  onClick={() => handleSelectPage(activeNotebook.pages[activePageIdx - 1].id)}
                  title="Trang trước"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="board-page-jump">
                  <span>Trang</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="board-page-input"
                    aria-label="Số trang bảng viết"
                    title="Xóa, nhập số trang rồi nhấn Enter để nhảy thẳng tới trang đó"
                    value={boardPageInput}
                    onFocus={(e) => {
                      setBoardInputFocused(true);
                      e.currentTarget.select();
                    }}
                    onChange={(e) => setBoardPageInput(e.target.value.replace(/[^\d]/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitBoardPageInput();
                        e.currentTarget.blur();
                      } else if (e.key === 'Escape') {
                        setBoardPageInput(String(activePageIdx + 1));
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={() => {
                      setBoardInputFocused(false);
                      commitBoardPageInput();
                    }}
                  />
                  <span>/ {activeNotebook.pages.length}</span>
                </span>
                <button
                  type="button"
                  className="icon-btn-sm"
                  disabled={activePageIdx >= activeNotebook.pages.length - 1}
                  onClick={() => handleSelectPage(activeNotebook.pages[activePageIdx + 1].id)}
                  title="Trang sau"
                >
                  <ChevronRight size={16} />
                </button>
                <button type="button" className="btn-xs active" onClick={handleAddPage}>
                  <Plus size={13} /> Trang mới
                </button>
              </div>

              <div className="bottom-right" />
            </footer>
          )}
        </main>
      </div>

      {/* Presentation Mode Floating Mini Dock (F5) */}
      {presentationMode && (
        <div className="presentation-dock">
          <button
            type="button"
            className={`tb-btn ${tool === 'pen' ? 'active' : ''}`}
            onClick={() => setTool('pen')}
            title="Bút viết"
          >
            <PenTool size={17} />
          </button>
          <button
            type="button"
            className={`tb-btn laser-btn ${tool === 'laser' ? 'active' : ''}`}
            onClick={() => setTool('laser')}
            title="Bút Laser"
          >
            <Flame size={17} />
          </button>
          <button
            type="button"
            className={`tb-btn ${tool === 'eraser-stroke' ? 'active' : ''}`}
            onClick={() => setTool('eraser-stroke')}
            title="Tẩy"
          >
            <Eraser size={17} />
          </button>
          <div className="tb-divider" />
          <button
            type="button"
            className="tb-btn"
            disabled={activePageIdx <= 0}
            onClick={() => handleSelectPage(activeNotebook.pages[activePageIdx - 1].id)}
          >
            <ChevronLeft size={17} />
          </button>
          <span className="pres-page-num">
            {activePageIdx + 1}/{activeNotebook.pages.length}
          </span>
          <button
            type="button"
            className="tb-btn"
            disabled={activePageIdx >= activeNotebook.pages.length - 1}
            onClick={() => handleSelectPage(activeNotebook.pages[activePageIdx + 1].id)}
          >
            <ChevronRight size={17} />
          </button>
          <button type="button" className="tb-btn" onClick={handleAddPage} title="Thêm trang mới">
            <Plus size={17} />
          </button>
          <div className="tb-divider" />
          <button
            type="button"
            className="tb-btn danger"
            onClick={() => {
              setPresentationMode(false);
              if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
            }}
            title="Thoát trình chiếu (Esc / F5)"
          >
            <LogOut size={17} />
          </button>
        </div>
      )}

      {/* Modals & Floating Utilities */}
      {templatePickerOpen && (
        <TemplatePicker
          activeTemplate={activePage.template}
          onSelect={handleSelectTemplate}
          onClose={() => setTemplatePickerOpen(false)}
        />
      )}

      {geoModal.open && (
        <Geometry3DModal
          initialData={geoModal.editingObj?.geometry3d}
          initialTab={geoModal.tab}
          darkMode={templateMeta.isDark}
          onInsert={handleInsert3D}
          onClose={() => setGeoModal({ open: false, tab: 'studio' })}
        />
      )}

      {graphModal.open && (
        <GraphModal
          initialData={graphModal.editingObj?.graph}
          darkMode={templateMeta.isDark}
          onInsert={handleInsertGraph}
          onClose={() => setGraphModal({ open: false })}
        />
      )}

      {variationModal.open && (
        <VariationTableModal
          initialData={variationModal.editingObj?.variation}
          darkMode={templateMeta.isDark}
          onInsert={handleInsertVariation}
          onClose={() => setVariationModal({ open: false })}
        />
      )}

      {calcOpen && <ScientificCalc onClose={() => setCalcOpen(false)} />}

      {timerOpen && <CountdownTimer onClose={() => setTimerOpen(false)} />}

      {recorderOpen && (
        <LectureRecorder
          onRequestCompositeCanvas={() => whiteboardRef.current?.getCompositeCanvas() ?? null}
          onClose={() => setRecorderOpen(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}
