import React, { useEffect, useRef, useState } from 'react';
import { Plus, Table2, Trash2, X } from 'lucide-react';
import type { VariationColumn, VariationTableData } from '../types/note';
import { renderVariationTable, VARIATION_PRESETS, variationToDataURL } from '../utils/variationRenderer';

interface VariationTableModalProps {
  initialData?: VariationTableData;
  darkMode: boolean;
  onInsert: (data: VariationTableData, dataUrl: string) => void;
  onClose: () => void;
}

export const VariationTableModal: React.FC<VariationTableModalProps> = ({
  initialData,
  darkMode,
  onInsert,
  onClose,
}) => {
  const [data, setData] = useState<VariationTableData>(
    () =>
      initialData ?? {
        ...JSON.parse(JSON.stringify(VARIATION_PRESETS[0].data)),
        darkBg: darkMode,
      }
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    const w = 620;
    const h = data.showYRow ? 240 : 124;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderVariationTable(ctx, data, w, h);
  }, [data]);

  const updateCol = (idx: number, patch: Partial<VariationColumn>) => {
    setData((prev) => ({
      ...prev,
      columns: prev.columns.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    }));
  };

  const addColumn = () => {
    setData((prev) => ({
      ...prev,
      columns: [...prev.columns, { x: '', yPrime: '+', yValue: '', yPos: 'mid' }],
    }));
  };

  const removeColumn = (idx: number) => {
    if (data.columns.length <= 3) return;
    setData((prev) => ({
      ...prev,
      columns: prev.columns.filter((_, i) => i !== idx),
    }));
  };

  const handleConfirm = () => {
    const h = data.showYRow ? 240 : 124;
    const url = variationToDataURL(data, 640, h);
    onInsert(data, url);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <Table2 size={20} />
            <h3>Bảng biến thiên & Bảng xét dấu</h3>
          </div>
          <button type="button" className="icon-btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="variation-modal-body">
          {/* Preset selector */}
          <div className="variation-presets-bar">
            {VARIATION_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="preset-chip"
                onClick={() =>
                  setData({
                    ...JSON.parse(JSON.stringify(p.data)),
                    darkBg: data.darkBg,
                  })
                }
              >
                {p.label}
              </button>
            ))}
            <label className="check-pill" style={{ marginLeft: 'auto' }}>
              <input
                type="checkbox"
                checked={data.showYRow}
                onChange={(e) => setData((p) => ({ ...p, showYRow: e.target.checked }))}
              />
              <span>Hiện dòng mũi tên y</span>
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

          {/* Live canvas preview */}
          <div className="variation-preview-wrap">
            <canvas ref={canvasRef} className="variation-canvas" />
          </div>

          {/* Editable column grid */}
          <div className="variation-editor-wrap">
            <div className="section-row-head" style={{ marginBottom: 8 }}>
              <h4>Chỉnh sửa các cột (nhập -∞, +∞, ||, +, -, 0...)</h4>
              <button type="button" className="btn-xs" onClick={addColumn}>
                <Plus size={13} /> Thêm cột
              </button>
            </div>
            <div className="variation-cols-scroll">
              <div className="variation-row-labels">
                <input
                  value={data.xLabel}
                  onChange={(e) => setData((p) => ({ ...p, xLabel: e.target.value }))}
                  title="Nhãn hàng 1"
                />
                <input
                  value={data.yPrimeLabel}
                  onChange={(e) => setData((p) => ({ ...p, yPrimeLabel: e.target.value }))}
                  title="Nhãn hàng 2"
                />
                {data.showYRow && (
                  <>
                    <input
                      value={data.yLabel}
                      onChange={(e) => setData((p) => ({ ...p, yLabel: e.target.value }))}
                      title="Nhãn hàng 3"
                    />
                    <span className="v-mini-lbl">Vị trí y</span>
                  </>
                )}
              </div>

              {data.columns.map((col, i) => (
                <div key={i} className="variation-col-card">
                  <button
                    type="button"
                    className="col-del-btn"
                    onClick={() => removeColumn(i)}
                    title="Xóa cột"
                  >
                    <Trash2 size={11} />
                  </button>
                  <input
                    value={col.x}
                    placeholder="x"
                    onChange={(e) => updateCol(i, { x: e.target.value })}
                  />
                  <select
                    value={col.yPrime}
                    onChange={(e) => updateCol(i, { yPrime: e.target.value })}
                  >
                    <option value="">(trống)</option>
                    <option value="+">+</option>
                    <option value="-">-</option>
                    <option value="0">0</option>
                    <option value="||">|| (KXĐ)</option>
                  </select>
                  {data.showYRow && (
                    <>
                      <input
                        value={col.yValue}
                        placeholder="y"
                        onChange={(e) => updateCol(i, { yValue: e.target.value })}
                      />
                      <select
                        value={col.yPos}
                        onChange={(e) =>
                          updateCol(i, { yPos: e.target.value as VariationColumn['yPos'] })
                        }
                      >
                        <option value="top">Trên</option>
                        <option value="mid">Giữa</option>
                        <option value="bottom">Dưới</option>
                        <option value="split">Tách TCĐ</option>
                      </select>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            Chèn bảng biến thiên vào bảng viết
          </button>
        </div>
      </div>
    </div>
  );
};
