import React from 'react';
import { X } from 'lucide-react';
import type { PaperTemplateId } from '../types/note';
import { PAPER_TEMPLATES } from '../utils/templates';

interface TemplatePickerProps {
  activeTemplate: PaperTemplateId;
  onSelect: (id: PaperTemplateId) => void;
  onClose: () => void;
}

const CATEGORIES = ['Học đường VN', 'Toán & STEM', 'Cơ bản', 'Bảng giảng'] as const;

export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  activeTemplate,
  onSelect,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-medium" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Chọn mẫu giấy học đường & STEM (17 mẫu)</h3>
          <button type="button" className="icon-btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="template-picker-body">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="template-cat-section">
              <h4>{cat}</h4>
              <div className="template-grid">
                {PAPER_TEMPLATES.filter((t) => t.category === cat).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`template-card ${activeTemplate === tpl.id ? 'active' : ''}`}
                    onClick={() => {
                      onSelect(tpl.id);
                      onClose();
                    }}
                  >
                    <div
                      className={`template-thumb tpl-${tpl.id}`}
                      style={{ backgroundColor: tpl.bg }}
                    />
                    <span>{tpl.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
