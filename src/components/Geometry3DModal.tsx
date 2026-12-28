import React, { useEffect, useRef, useState } from 'react';
import { Box, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import type { Geometry3DData, Geometry3DPreset } from '../types/note';
import {
  createPreset3D,
  GEOMETRY_3D_PRESETS,
  geometry3DToDataURL,
  renderGeometry3D,
} from '../utils/geometry3d';
import { parseVietnameseGeometryProblem } from '../utils/mathParser';

interface Geometry3DModalProps {
  initialData?: Geometry3DData;
  initialTab?: 'studio' | 'prompt';
  darkMode: boolean;
  onInsert: (data: Geometry3DData, dataUrl: string) => void;
  onClose: () => void;
}

const SAMPLE_PROMPTS = [
  'Cho hình chóp S.ABCD có SA vuông góc với đáy, ABCD là hình bình hành.',
  'Cho hình chóp S.ABCD có đáy là hình thang vuông tại A và B, SA vuông đáy, M, N lần lượt là trung điểm của SC và SD.',
  'Cho hình chóp S.ABC có đáy tam giác vuông tại B, SA vuông góc đáy, H là hình chiếu của A lên SB.',
  'Cho hình chóp S.ABCD có đáy là hình thoi, mặt bên (SAB) vuông góc với đáy.',
  'Trong không gian Oxyz, cho tam giác ABC với A(2; 0; 1), B(0; 2; 2), C(-1; 1; 0) và mặt cầu (x-1)^2 + (y-1)^2 + (z-1)^2 = 4.',
  "Cho hình lăng trụ xiên ABC.A'B'C', hình chiếu của A' lên (ABC) là trọng tâm G, M là trung điểm BC.",
];

export const Geometry3DModal: React.FC<Geometry3DModalProps> = ({
  initialData,
  initialTab = 'studio',
  darkMode,
  onInsert,
  onClose,
}) => {
  const [tab, setTab] = useState<'studio' | 'prompt'>(initialTab);
  const [data, setData] = useState<Geometry3DData>(() => {
    if (initialData) return initialData;
    if (initialTab === 'prompt') {
      const { data: parsed } = parseVietnameseGeometryProblem(SAMPLE_PROMPTS[0]);
      return { ...parsed, darkBg: darkMode };
    }
    return {
      ...createPreset3D('pyramid-quad-perp'),
      darkBg: darkMode,
    };
  });
  const [promptText, setPromptText] = useState(initialData?.sourcePrompt ?? SAMPLE_PROMPTS[0]);
  const [detectedNotes, setDetectedNotes] = useState<string[]>(() => {
    if (!initialData && initialTab === 'prompt') {
      return parseVietnameseGeometryProblem(SAMPLE_PROMPTS[0]).detectedSummary;
    }
    return [];
  });

  // Extra edge / Oxyz point builder state
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeStyle, setEdgeStyle] = useState<'auto' | 'solid' | 'dashed'>('auto');
  const [newPtLabel, setNewPtLabel] = useState('M');
  const [newPtX, setNewPtX] = useState('1');
  const [newPtY, setNewPtY] = useState('2');
  const [newPtZ, setNewPtZ] = useState('1.5');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    const w = 540;
    const h = 400;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderGeometry3D(ctx, data, w, h);
  }, [data]);

  const handlePreset = (preset: Geometry3DPreset) => {
    setData({ ...createPreset3D(preset), darkBg: data.darkBg });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = { x: e.clientX, y: e.clientY, yaw: data.yaw, pitch: data.pitch };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setData((prev) => ({
      ...prev,
      yaw: dragRef.current!.yaw + dx * 0.011,
      pitch: Math.max(-1.45, Math.min(1.45, dragRef.current!.pitch + dy * 0.01)),
    }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleAddEdge = () => {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    setData((prev) => ({
      ...prev,
      edges: [
        ...prev.edges,
        { from: edgeFrom, to: edgeTo, style: edgeStyle, color: '#059669', width: 1.9 },
      ],
    }));
  };

  const handleAddMidpoint = () => {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    const p1 = data.points.find((p) => p.id === edgeFrom);
    const p2 = data.points.find((p) => p.id === edgeTo);
    if (!p1 || !p2) return;
    const candidateLabels = ['M', 'N', 'P', 'Q', 'H', 'K', 'E', 'F', 'I'];
    const label = candidateLabels.find((l) => !data.points.some((p) => p.id === l)) ?? `P${data.points.length}`;
    setData((prev) => ({
      ...prev,
      points: [
        ...prev.points,
        {
          id: label,
          label,
          x: (p1.x + p2.x) / 2,
          y: (p1.y + p2.y) / 2,
          z: (p1.z + p2.z) / 2,
          color: '#059669',
        },
      ],
    }));
  };

  const handleAddOxyzPoint = () => {
    const x = parseFloat(newPtX) || 0;
    const y = parseFloat(newPtY) || 0;
    const z = parseFloat(newPtZ) || 0;
    const id = newPtLabel.trim() || `P${data.points.length + 1}`;
    setData((prev) => ({
      ...prev,
      showAxes: true,
      points: [
        ...prev.points.filter((p) => p.id !== id),
        {
          id,
          label: `${id}(${x};${y};${z})`,
          x,
          y,
          z,
          color: '#dc2626',
          showProjections: true,
        },
      ],
    }));
  };

  // Auto-parse live as the user types in the "Nhập chữ tự vẽ 3D" tab (debounced 240ms)
  useEffect(() => {
    if (tab !== 'prompt' || !promptText.trim()) return;
    const timer = window.setTimeout(() => {
      const { data: parsed, detectedSummary } = parseVietnameseGeometryProblem(promptText);
      setData((prev) => ({
        ...parsed,
        yaw: prev.yaw,
        pitch: prev.pitch,
        darkBg: prev.darkBg,
      }));
      setDetectedNotes(detectedSummary);
    }, 240);
    return () => clearTimeout(timer);
  }, [promptText, tab]);

  const handleParsePrompt = () => {
    const { data: parsed, detectedSummary } = parseVietnameseGeometryProblem(promptText);
    setData((prev) => ({ ...parsed, yaw: prev.yaw, pitch: prev.pitch, darkBg: prev.darkBg }));
    setDetectedNotes(detectedSummary);
  };

  const handleConfirm = () => {
    const url = geometry3DToDataURL(data, 560, 420);
    onInsert(data, url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <Box size={20} />
            <h3>Hình học không gian 3D & Hệ trục Oxyz</h3>
          </div>
          <div className="modal-tabs">
            <button
              type="button"
              className={`tab-btn ${tab === 'prompt' ? 'active' : ''}`}
              onClick={() => setTab('prompt')}
            >
              <Sparkles size={14} />
              <span>Nhập chữ tự vẽ 3D</span>
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'studio' ? 'active' : ''}`}
              onClick={() => setTab('studio')}
            >
              Mẫu hình & Chỉnh tay
            </button>
          </div>
          <button type="button" className="icon-btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body-grid">
          {/* Left: Interactive 3D Viewport */}
          <div className="studio-preview-col">
            <div
              className="studio-canvas-frame"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
            >
              <canvas ref={canvasRef} className="studio-canvas" />
              <span className="canvas-drag-hint">Kéo chuột/ngón tay để xoay 360°</span>
            </div>

            <div className="studio-sliders">
              <label>
                <span>Chiều cao</span>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={data.heightScale}
                  onChange={(e) => setData((p) => ({ ...p, heightScale: parseFloat(e.target.value) }))}
                />
              </label>
              <label>
                <span>Thu phóng</span>
                <input
                  type="range"
                  min={0.5}
                  max={1.6}
                  step={0.05}
                  value={data.zoom}
                  onChange={(e) => setData((p) => ({ ...p, zoom: parseFloat(e.target.value) }))}
                />
              </label>
              <button
                type="button"
                className="btn-xs"
                onClick={() => setData((p) => ({ ...p, yaw: -0.58, pitch: 0.35, zoom: 1, heightScale: 1 }))}
              >
                <RotateCcw size={13} />
                <span>Góc chuẩn</span>
              </button>
            </div>

            <div className="studio-toggles">
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.autoHiddenLines}
                  onChange={(e) => setData((p) => ({ ...p, autoHiddenLines: e.target.checked }))}
                />
                <span>Tự động nét khuất (nét đứt)</span>
              </label>
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.showAxes}
                  onChange={(e) => setData((p) => ({ ...p, showAxes: e.target.checked }))}
                />
                <span>Hệ trục Oxyz</span>
              </label>
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.showLabels}
                  onChange={(e) => setData((p) => ({ ...p, showLabels: e.target.checked }))}
                />
                <span>Hiện tên đỉnh</span>
              </label>
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={Boolean(data.darkBg)}
                  onChange={(e) => setData((p) => ({ ...p, darkBg: e.target.checked }))}
                />
                <span>Nền tối</span>
              </label>
            </div>
          </div>

          {/* Right: Controls OR Offline Problem Parser */}
          <div className="studio-controls-col">
            {tab === 'studio' ? (
              <>
                <div className="control-section">
                  <h4>Mẫu hình chuẩn SGK Toán</h4>
                  <div className="preset-grid">
                    {GEOMETRY_3D_PRESETS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`preset-chip ${data.preset === item.id ? 'active' : ''}`}
                        onClick={() => handlePreset(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {data.points.length >= 2 && (
                  <div className="control-section">
                    <h4>Thêm nét phụ / Trung điểm</h4>
                    <div className="inline-form">
                      <select value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)}>
                        <option value="">Đỉnh 1</option>
                        {data.points.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)}>
                        <option value="">Đỉnh 2</option>
                        {data.points.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={edgeStyle}
                        onChange={(e) => setEdgeStyle(e.target.value as 'auto' | 'solid' | 'dashed')}
                      >
                        <option value="auto">Tự động (3D)</option>
                        <option value="dashed">Luôn nét đứt</option>
                        <option value="solid">Luôn nét liền</option>
                      </select>
                    </div>
                    <div className="inline-form" style={{ marginTop: 6 }}>
                      <button type="button" className="btn-xs" onClick={handleAddEdge}>
                        <Plus size={13} /> Nối đoạn thẳng
                      </button>
                      <button type="button" className="btn-xs" onClick={handleAddMidpoint}>
                        <Plus size={13} /> Lấy trung điểm
                      </button>
                    </div>
                  </div>
                )}

                <div className="control-section">
                  <h4>Thêm điểm tọa độ Oxyz (x; y; z)</h4>
                  <div className="inline-form oxyz-form">
                    <input
                      type="text"
                      value={newPtLabel}
                      onChange={(e) => setNewPtLabel(e.target.value)}
                      placeholder="Tên"
                      style={{ width: 48 }}
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={newPtX}
                      onChange={(e) => setNewPtX(e.target.value)}
                      placeholder="x"
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={newPtY}
                      onChange={(e) => setNewPtY(e.target.value)}
                      placeholder="y"
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={newPtZ}
                      onChange={(e) => setNewPtZ(e.target.value)}
                      placeholder="z"
                    />
                    <button type="button" className="btn-xs active" onClick={handleAddOxyzPoint}>
                      <Plus size={13} /> Thêm
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="control-section">
                <h4>Nhập đề bài tiếng Việt — Tự động vẽ 3D ngay khi gõ</h4>
                <p className="muted-hint">
                  Hỗ trợ: hình chóp S.ABCD / S.ABC (đáy hình bình hành, vuông, chữ nhật, thoi, thang vuông, tam giác
                  vuông/đều), SA/SB/SO ⊥ đáy, (SAB) ⊥ đáy, lăng trụ đứng/xiên, hình hộp, nón/trụ/cầu, trung điểm, trọng
                  tâm, hình chiếu vuông góc và tọa độ Oxyz.
                </p>
                <textarea
                  className="prompt-textarea"
                  rows={4}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirm();
                    }
                  }}
                  placeholder="VD: Cho hình chóp S.ABCD với SA vuông đáy, ABCD là hình bình hành..."
                />
                <button type="button" className="btn-primary full-width" onClick={handleParsePrompt}>
                  <Sparkles size={15} />
                  <span>Vẽ hình 3D ngay</span>
                </button>

                {detectedNotes.length > 0 && (
                  <div className="detected-box">
                    <strong>Đã nhận diện giả thiết:</strong>
                    <ul>
                      {detectedNotes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="sample-prompts">
                  <span className="sample-label">Đề mẫu bấm thử nhanh:</span>
                  {SAMPLE_PROMPTS.map((sp, i) => (
                    <button
                      key={i}
                      type="button"
                      className="sample-prompt-btn"
                      onClick={() => {
                        setPromptText(sp);
                        const { data: parsed, detectedSummary } = parseVietnameseGeometryProblem(sp);
                        setData({ ...parsed, darkBg: data.darkBg });
                        setDetectedNotes(detectedSummary);
                      }}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            Chèn hình 3D vào bảng viết
          </button>
        </div>
      </div>
    </div>
  );
};
