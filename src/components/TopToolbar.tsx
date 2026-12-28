import React, { useRef, useState } from 'react';
import {
  ArrowUpRight,
  Axis3D,
  BookOpen,
  Box,
  Calculator,
  Circle,
  Eraser,
  FileText,
  Flame,
  Grid,
  Hand,
  Highlighter,
  Image as ImageIcon,
  ClipboardPaste,
  LineChart,
  Minus,
  Moon,
  Pen,
  PenTool,
  Presentation,
  Redo2,
  Ruler,
  Shapes,
  Sparkles,
  Square,
  Sun,
  Table2,
  Timer,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ToolType } from '../types/note';

interface TopToolbarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  tool: ToolType;
  onSelectTool: (t: ToolType) => void;
  color: string;
  onChangeColor: (c: string) => void;
  size: number;
  onChangeSize: (s: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  palmRejection: boolean;
  onTogglePalmRejection: () => void;
  showRuler: boolean;
  onToggleRuler: () => void;
  timerOpen: boolean;
  onToggleTimer: () => void;
  pdfOpen: boolean;
  onTogglePdf: () => void;
  onOpenTemplates: () => void;
  onOpen3D: (tab?: 'studio' | 'prompt') => void;
  onOpenGraph: () => void;
  onOpenVariation: () => void;
  onToggleCalc: () => void;
  onInsertImage: (file: File) => void;
  onClearPage: () => void;
  onEnterPresentation: () => void;
  recorderOpen: boolean;
  onToggleRecorder: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  hasClipboard: boolean;
  onPasteClipboard: () => void;
}

const INK_PALETTE = [
  '#0f172a',
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#7c3aed',
  '#ea580c',
  '#eab308',
  '#ffffff',
];

const SHAPE_TOOLS: { id: ToolType; label: string; icon: React.ReactNode }[] = [
  { id: 'line', label: 'Đoạn thẳng', icon: <Minus size={16} /> },
  { id: 'dashed-line', label: 'Nét đứt (nét khuất)', icon: <Minus size={16} style={{ opacity: 0.6 }} /> },
  { id: 'arrow', label: 'Mũi tên / Vectơ', icon: <ArrowUpRight size={16} /> },
  { id: 'rect', label: 'Hình chữ nhật', icon: <Square size={16} /> },
  { id: 'ellipse', label: 'Hình tròn / Elip', icon: <Circle size={16} /> },
  { id: 'triangle', label: 'Tam giác', icon: <Triangle size={16} /> },
  { id: 'axes2d', label: 'Hệ trục Oxy nhanh', icon: <Axis3D size={16} /> },
];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  sidebarOpen,
  onToggleSidebar,
  tool,
  onSelectTool,
  color,
  onChangeColor,
  size,
  onChangeSize,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  palmRejection,
  onTogglePalmRejection,
  showRuler,
  onToggleRuler,
  timerOpen,
  onToggleTimer,
  pdfOpen,
  onTogglePdf,
  onOpenTemplates,
  onOpen3D,
  onOpenGraph,
  onOpenVariation,
  onToggleCalc,
  onInsertImage,
  onClearPage,
  onEnterPresentation,
  recorderOpen,
  onToggleRecorder,
  theme,
  onToggleTheme,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  hasClipboard,
  onPasteClipboard,
}) => {
  const [shapesMenu, setShapesMenu] = useState(false);
  const [mathMenu, setMathMenu] = useState(false);
  const imgInputRef = useRef<HTMLInputElement>(null);

  const isShapeTool = SHAPE_TOOLS.some((s) => s.id === tool);

  return (
    <header className="top-toolbar">
      {/* Group 1: Sidebar + Undo/Redo */}
      <div className="tb-group">
        <button
          type="button"
          className={`tb-btn ${sidebarOpen ? 'active' : ''}`}
          onClick={onToggleSidebar}
          title="Quản lý Vở & Trang"
        >
          <BookOpen size={17} />
        </button>
        <div className="tb-divider" />
        <button type="button" className="tb-btn" disabled={!canUndo} onClick={onUndo} title="Hoàn tác (Ctrl+Z / Chạm 2 ngón)">
          <Undo2 size={17} />
        </button>
        <button type="button" className="tb-btn" disabled={!canRedo} onClick={onRedo} title="Làm lại (Ctrl+Y / Chạm 3 ngón)">
          <Redo2 size={17} />
        </button>
      </div>

      {/* Group 2: Core Ink, Eraser, Lasso, Shapes, Text */}
      <div className="tb-group tb-tools-scroll">
        <button
          type="button"
          className={`tb-btn ${tool === 'pen' ? 'active' : ''}`}
          onClick={() => onSelectTool('pen')}
          title="Bút mực lực nhấn (P)"
        >
          <PenTool size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn ${tool === 'fineliner' ? 'active' : ''}`}
          onClick={() => onSelectTool('fineliner')}
          title="Bút bi nét đều"
        >
          <Pen size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn ${tool === 'chalk' ? 'active' : ''}`}
          onClick={() => onSelectTool('chalk')}
          title="Phấn viết bảng"
        >
          <span className="chalk-icon">C</span>
        </button>
        <button
          type="button"
          className={`tb-btn ${tool === 'highlighter' ? 'active' : ''}`}
          onClick={() => onSelectTool('highlighter')}
          title="Bút dạ quang (H)"
        >
          <Highlighter size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn laser-btn ${tool === 'laser' ? 'active' : ''}`}
          onClick={() => onSelectTool('laser')}
          title="Bút Laser trình chiếu (L)"
        >
          <Flame size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn ${tool === 'eraser-stroke' ? 'active' : ''}`}
          onClick={() => onSelectTool('eraser-stroke')}
          title="Tẩy theo nét (E)"
        >
          <Eraser size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn ${tool === 'lasso' ? 'active' : ''}`}
          onClick={() => onSelectTool('lasso')}
          title="Chọn vùng ô vuông nét đứt (S) — Di chuyển, phóng to, Copy/Paste, xóa"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 3a2 2 0 0 0-2 2" />
            <path d="M19 3a2 2 0 0 1 2 2" />
            <path d="M21 19a2 2 0 0 1-2 2" />
            <path d="M5 21a2 2 0 0 1-2-2" />
            <path d="M9 3h1" />
            <path d="M9 21h1" />
            <path d="M14 3h1" />
            <path d="M14 21h1" />
            <path d="M3 9v1" />
            <path d="M21 9v1" />
            <path d="M3 14v1" />
            <path d="M21 14v1" />
          </svg>
        </button>
        {hasClipboard && (
          <button
            type="button"
            className="tb-btn active"
            onClick={onPasteClipboard}
            title="Dán đối tượng đã sao chép (Ctrl+V)"
          >
            <ClipboardPaste size={17} />
          </button>
        )}
        <button
          type="button"
          className={`tb-btn ${tool === 'hand' ? 'active' : ''}`}
          onClick={() => onSelectTool('hand')}
          title="Bàn tay kéo bảng / di chuyển hình (Space)"
        >
          <Hand size={17} />
        </button>

        {/* 2D Shapes Dropdown */}
        <div className="tb-popover-wrap">
          <button
            type="button"
            className={`tb-btn ${isShapeTool ? 'active' : ''}`}
            onClick={() => {
              setShapesMenu((v) => !v);
              setMathMenu(false);
            }}
            title="Hình học 2D (Giữ Shift để khóa góc/tỉ lệ)"
          >
            <Shapes size={17} />
          </button>
          {shapesMenu && (
            <div className="tb-dropdown" onClick={() => setShapesMenu(false)}>
              {SHAPE_TOOLS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`dropdown-item ${tool === s.id ? 'active' : ''}`}
                  onClick={() => onSelectTool(s.id)}
                >
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`tb-btn ${tool === 'text' ? 'active' : ''}`}
          onClick={() => onSelectTool('text')}
          title="Chèn chữ & công thức Toán LaTeX ($...$)"
        >
          <Type size={17} />
        </button>

        <button
          type="button"
          className="tb-btn"
          onClick={() => imgInputRef.current?.click()}
          title="Chèn ảnh từ máy (hoặc Ctrl+V để dán trực tiếp)"
        >
          <ImageIcon size={17} />
        </button>
        <input
          ref={imgInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onInsertImage(f);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          className={`tb-btn ${showRuler ? 'active' : ''}`}
          onClick={onToggleRuler}
          title="Thước kẻ ảo (hút nét thẳng)"
        >
          <Ruler size={17} />
        </button>

        <button
          type="button"
          className={`tb-btn ${timerOpen ? 'active' : ''}`}
          onClick={onToggleTimer}
          title="Đồng hồ bấm giờ ngược"
        >
          <Timer size={17} />
        </button>
      </div>

      {/* Group 3: Colors & Size */}
      <div className="tb-group tb-ink-props">
        <div className="ink-swatches">
          {INK_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              className={`ink-dot ${color.toLowerCase() === c.toLowerCase() ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => onChangeColor(c)}
              title={`Màu ${c}`}
            />
          ))}
          <label className="ink-custom" title="Chọn màu tùy ý">
            <input type="color" value={color} onChange={(e) => onChangeColor(e.target.value)} />
          </label>
        </div>

        <div className="size-control" title={`Cỡ nét: ${size}px`}>
          <input
            type="range"
            min={1.5}
            max={14}
            step={0.5}
            value={size}
            onChange={(e) => onChangeSize(parseFloat(e.target.value))}
          />
          <span>{size}</span>
        </div>
      </div>

      {/* Group 4: Math & STEM Studio + PDF + Templates */}
      <div className="tb-group">
        <div className="tb-popover-wrap">
          <button
            type="button"
            className={`tb-btn-labeled primary ${mathMenu ? 'active' : ''}`}
            onClick={() => {
              setMathMenu((v) => !v);
              setShapesMenu(false);
            }}
            title="Công cụ Toán & STEM (3D, Oxyz, Đồ thị, Bảng biến thiên, Casio)"
          >
            <Box size={16} />
            <span>Toán & 3D</span>
          </button>
          {mathMenu && (
            <div className="tb-dropdown right" onClick={() => setMathMenu(false)}>
              <button type="button" className="dropdown-item" onClick={() => onOpen3D('studio')}>
                <Box size={16} />
                <span>Hình học không gian 3D & Oxyz</span>
              </button>
              <button type="button" className="dropdown-item" onClick={() => onOpen3D('prompt')}>
                <Sparkles size={16} />
                <span>Đọc đề bài → Tự dựng hình (Offline)</span>
              </button>
              <button type="button" className="dropdown-item" onClick={onOpenGraph}>
                <LineChart size={16} />
                <span>Đồ thị hàm số y = f(x) & Tích phân</span>
              </button>
              <button type="button" className="dropdown-item" onClick={onOpenVariation}>
                <Table2 size={16} />
                <span>Bảng biến thiên & Bảng xét dấu</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="tb-btn-labeled"
          onClick={onToggleCalc}
          title="Mở máy tính Casio fx-580VN X (ClassWiz)"
        >
          <Calculator size={15} />
          <span>fx-580</span>
        </button>

        <button
          type="button"
          className={`tb-btn-labeled ${pdfOpen ? 'active' : ''}`}
          onClick={onTogglePdf}
          title="Mở & Chữa đề PDF / Word (.docx) chia đôi màn hình"
        >
          <FileText size={16} />
          <span>PDF / Word</span>
        </button>

        <button type="button" className="tb-btn" onClick={onOpenTemplates} title="Đổi mẫu giấy học đường (17 mẫu)">
          <Grid size={17} />
        </button>

        <button
          type="button"
          className={`tb-btn ${palmRejection ? 'active' : ''}`}
          onClick={onTogglePalmRejection}
          title={
            palmRejection
              ? 'Đang BẬT chống tì tay (Chỉ nhận bút Stylus; chạm tay để cuộn)'
              : 'Đang TẮT chống tì tay (Vẽ được bằng cả ngón tay & chuột)'
          }
        >
          <span className="palm-badge">{palmRejection ? 'PEN' : 'ALL'}</span>
        </button>
      </div>

      {/* Group 5: Teaching (F5, Record, Zoom, Theme, Clear) */}
      <div className="tb-group">
        <button
          type="button"
          className="tb-btn"
          onClick={onEnterPresentation}
          title="Chế độ Trình chiếu toàn màn hình (F5)"
        >
          <Presentation size={17} />
        </button>
        <button
          type="button"
          className={`tb-btn ${recorderOpen ? 'active danger-active' : ''}`}
          onClick={onToggleRecorder}
          title="Quay video bài giảng kèm micro (Offline)"
        >
          <Video size={17} />
        </button>

        <div className="tb-zoom-pill">
          <button type="button" onClick={onZoomOut} title="Thu nhỏ">
            <ZoomOut size={14} />
          </button>
          <button type="button" className="zoom-val" onClick={onResetZoom} title="Vừa chiều rộng">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={onZoomIn} title="Phóng to">
            <ZoomIn size={14} />
          </button>
        </div>

        <button type="button" className="tb-btn" onClick={onToggleTheme} title="Đổi giao diện Sáng / Tối">
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button type="button" className="tb-btn danger" onClick={onClearPage} title="Xóa sạch nét trên trang này">
          <Trash2 size={16} />
        </button>
      </div>
    </header>
  );
};
