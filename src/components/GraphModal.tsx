import React, { useEffect, useRef, useState } from 'react';
import { LineChart, Plus, Trash2, X } from 'lucide-react';
import type { GraphData } from '../types/note';
import { createDefaultGraphData, graphToDataURL, renderGraph } from '../utils/graphRenderer';
import { uid } from '../db/storage';

interface GraphModalProps {
  initialData?: GraphData;
  darkMode: boolean;
  onInsert: (data: GraphData, dataUrl: string) => void;
  onClose: () => void;
}

const GRAPH_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#7c3aed', '#d97706', '#0891b2'];

const QUICK_FUNCTIONS = [
  { label: 'Bậc nhất (ax + b)', expr: '2x - 1' },
  { label: 'Parabol (Bậc 2)', expr: 'x^2 - 2x - 1' },
  { label: 'Bậc 3', expr: 'x^3 - 3x + 1' },
  { label: 'Trùng phương', expr: 'x^4 - 2x^2' },
  { label: 'Phân thức (TCĐ/TCN)', expr: '(2x - 1)/(x - 1)' },
  { label: 'Lượng giác', expr: '2*sin(x)' },
  { label: 'Hàm mũ / Log', expr: 'ln(x + 2)' },
];

export const GraphModal: React.FC<GraphModalProps> = ({
  initialData,
  darkMode,
  onInsert,
  onClose,
}) => {
  const [data, setData] = useState<GraphData>(
    () => initialData ?? { ...createDefaultGraphData(), darkBg: darkMode }
  );
  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number | null>(null);
  const [integralResult, setIntegralResult] = useState<number | undefined>(undefined);
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
    const res = renderGraph(ctx, data, w, h);
    setIntegralResult(res.integralValue);
  }, [data]);

  const addFunction = () => {
    const presetExpr = selectedPresetIdx !== null ? QUICK_FUNCTIONS[selectedPresetIdx].expr : '';
    setData((prev) => ({
      ...prev,
      functions: [
        ...prev.functions,
        {
          id: uid('fn'),
          expr: presetExpr,
          color: GRAPH_COLORS[prev.functions.length % GRAPH_COLORS.length],
          visible: true,
        },
      ],
    }));
  };

  const handleConfirm = () => {
    const url = graphToDataURL(data, 580, 430);
    onInsert(data, url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <LineChart size={20} />
            <h3>Đồ thị hàm số y = f(x) & Tích phân</h3>
          </div>
          <button type="button" className="icon-btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body-grid">
          <div className="studio-preview-col">
            <div className="studio-canvas-frame">
              <canvas ref={canvasRef} className="studio-canvas" />
            </div>

            <div className="studio-toggles">
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.showGrid}
                  onChange={(e) => setData((p) => ({ ...p, showGrid: e.target.checked }))}
                />
                <span>Lưới tọa độ</span>
              </label>
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.showExtrema}
                  onChange={(e) => setData((p) => ({ ...p, showExtrema: e.target.checked }))}
                />
                <span>Chấm điểm cực trị</span>
              </label>
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={data.showAsymptotes}
                  onChange={(e) => setData((p) => ({ ...p, showAsymptotes: e.target.checked }))}
                />
                <span>Đường tiệm cận</span>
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

          <div className="studio-controls-col">
            <div className="control-section">
              <div className="section-row-head">
                <h4>Danh sách hàm số</h4>
                <button type="button" className="btn-xs active" onClick={addFunction}>
                  <Plus size={13} /> Thêm hàm
                </button>
              </div>
              <div className="fn-list">
                {data.functions.length === 0 ? (
                  <p className="muted-hint" style={{ margin: '4px 0 8px' }}>
                    Danh sách đang trống. Chọn mẫu bên dưới rồi bấm <strong>+ Thêm hàm</strong> (hoặc bấm{' '}
                    <strong>+ Thêm hàm</strong> để tự nhập).
                  </p>
                ) : (
                  data.functions.map((f, idx) => (
                    <div key={f.id} className="fn-row">
                      <input
                        type="checkbox"
                        checked={f.visible}
                        onChange={(e) =>
                          setData((p) => ({
                            ...p,
                            functions: p.functions.map((it) =>
                              it.id === f.id ? { ...it, visible: e.target.checked } : it
                            ),
                          }))
                        }
                      />
                      <input
                        type="color"
                        className="color-chip-input"
                        value={f.color}
                        onChange={(e) =>
                          setData((p) => ({
                            ...p,
                            functions: p.functions.map((it) =>
                              it.id === f.id ? { ...it, color: e.target.value } : it
                            ),
                          }))
                        }
                      />
                      <span className="fn-prefix">y =</span>
                      <input
                        type="text"
                        className="fn-input"
                        autoFocus={!f.expr}
                        value={f.expr}
                        placeholder="VD: 2x - 1, x^2 - 2x..."
                        onChange={(e) =>
                          setData((p) => ({
                            ...p,
                            functions: p.functions.map((it) =>
                              it.id === f.id ? { ...it, expr: e.target.value } : it
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        title="Xóa hàm này"
                        onClick={() =>
                          setData((p) => ({
                            ...p,
                            functions: p.functions.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
              <div className="quick-fn-chips">
                {QUICK_FUNCTIONS.map((q, idx) => (
                  <button
                    key={q.label}
                    type="button"
                    className={`preset-chip ${selectedPresetIdx === idx ? 'active' : ''}`}
                    onClick={() => setSelectedPresetIdx((cur) => (cur === idx ? null : idx))}
                    title={`Chọn mẫu ${q.label} (y = ${q.expr}), sau đó bấm "+ Thêm hàm"`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-section">
              <h4>Tô miền tích phân ∫ f(x) dx</h4>
              <label className="check-pill" style={{ marginBottom: 8 }}>
                <input
                  type="checkbox"
                  checked={Boolean(data.integral?.enabled)}
                  onChange={(e) =>
                    setData((p) => ({
                      ...p,
                      integral: {
                        enabled: e.target.checked,
                        fnIndex: p.integral?.fnIndex ?? 0,
                        a: p.integral?.a ?? -1,
                        b: p.integral?.b ?? 1,
                      },
                    }))
                  }
                />
                <span>Bật tô màu miền tích phân (hàm #1)</span>
              </label>
              {data.integral?.enabled && (
                <div className="inline-form">
                  <label className="mini-field">
                    <span>Cận a</span>
                    <input
                      type="number"
                      step="0.5"
                      value={data.integral.a}
                      onChange={(e) =>
                        setData((p) => ({
                          ...p,
                          integral: { ...p.integral!, a: parseFloat(e.target.value) || 0 },
                        }))
                      }
                    />
                  </label>
                  <label className="mini-field">
                    <span>Cận b</span>
                    <input
                      type="number"
                      step="0.5"
                      value={data.integral.b}
                      onChange={(e) =>
                        setData((p) => ({
                          ...p,
                          integral: { ...p.integral!, b: parseFloat(e.target.value) || 0 },
                        }))
                      }
                    />
                  </label>
                  {integralResult !== undefined && Number.isFinite(integralResult) && (
                    <div className="integral-badge">≈ {integralResult.toFixed(4)}</div>
                  )}
                </div>
              )}
            </div>

            <div className="control-section">
              <h4>Miền hiển thị trục tọa độ</h4>
              <div className="range-grid">
                <label className="mini-field">
                  <span>x min</span>
                  <input
                    type="number"
                    value={data.xMin}
                    onChange={(e) => setData((p) => ({ ...p, xMin: parseFloat(e.target.value) || -5 }))}
                  />
                </label>
                <label className="mini-field">
                  <span>x max</span>
                  <input
                    type="number"
                    value={data.xMax}
                    onChange={(e) => setData((p) => ({ ...p, xMax: parseFloat(e.target.value) || 5 }))}
                  />
                </label>
                <label className="mini-field">
                  <span>y min</span>
                  <input
                    type="number"
                    value={data.yMin}
                    onChange={(e) => setData((p) => ({ ...p, yMin: parseFloat(e.target.value) || -4 }))}
                  />
                </label>
                <label className="mini-field">
                  <span>y max</span>
                  <input
                    type="number"
                    value={data.yMax}
                    onChange={(e) => setData((p) => ({ ...p, yMax: parseFloat(e.target.value) || 5 }))}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            Chèn đồ thị vào bảng viết
          </button>
        </div>
      </div>
    </div>
  );
};
