import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  FileDown,
  FileImage,
  FolderArchive,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Notebook, Page } from '../types/note';
import { NOTEBOOK_COLORS } from '../db/storage';
import { getTemplateMeta } from '../utils/templates';

interface SidebarProps {
  open: boolean;
  notebooks: Notebook[];
  activeNotebook: Notebook;
  activePage: Page;
  onClose: () => void;
  onSelectNotebook: (id: string) => void;
  onCreateNotebook: (title: string, color: string) => void;
  onRenameNotebook: (id: string, title: string) => void;
  onDeleteNotebook: (id: string) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onExportPng: () => void;
  onExportPdf: () => void;
  onBackupNotebook: () => void;
  onBackupAll: () => void;
  onImportBackup: (file: File) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  notebooks,
  activeNotebook,
  activePage,
  onClose,
  onSelectNotebook,
  onCreateNotebook,
  onRenameNotebook,
  onDeleteNotebook,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onExportPng,
  onExportPdf,
  onBackupNotebook,
  onBackupAll,
  onImportBackup,
}) => {
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newColor, setNewColor] = useState(NOTEBOOK_COLORS[0]);
  const [editingNbId, setEditingNbId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const submitCreate = () => {
    const title = newTitle.trim() || `Vở Toán ${notebooks.length + 1}`;
    onCreateNotebook(title, newColor);
    setNewTitle('');
    setCreating(false);
  };

  return (
    <aside className="sidebar-drawer">
      <div className="sidebar-brand">
        <div className="brand-logo">
          <span className="brand-pi">π</span>
          <div>
            <strong>PiNote</strong>
            <small>Offline STEM Whiteboard</small>
          </div>
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} title="Thu gọn thanh bên">
          <X size={17} />
        </button>
      </div>

      {/* Notebooks Section */}
      <div className="sidebar-section">
        <div className="sidebar-section-head">
          <span>
            <BookOpen size={14} /> THƯ VIỆN VỞ ({notebooks.length})
          </span>
          <button type="button" className="btn-xs active" onClick={() => setCreating((v) => !v)}>
            <Plus size={13} /> Tạo vở
          </button>
        </div>

        {creating && (
          <div className="new-nb-form">
            <input
              autoFocus
              type="text"
              placeholder="Tên vở (VD: Hình học 12)..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitCreate();
                if (e.key === 'Escape') setCreating(false);
              }}
            />
            <div className="color-row">
              {NOTEBOOK_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`nb-color-dot ${newColor === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setNewColor(c)}
                />
              ))}
            </div>
            <div className="inline-form">
              <button type="button" className="btn-xs active" onClick={submitCreate}>
                Tạo ngay
              </button>
              <button type="button" className="btn-xs" onClick={() => setCreating(false)}>
                Hủy
              </button>
            </div>
          </div>
        )}

        <div className="nb-list">
          {notebooks.map((nb) => {
            const isActive = nb.id === activeNotebook.id;
            return (
              <div
                key={nb.id}
                className={`nb-item ${isActive ? 'active' : ''}`}
                onClick={() => onSelectNotebook(nb.id)}
              >
                <span className="nb-spine" style={{ background: nb.color }} />
                {editingNbId === nb.id ? (
                  <input
                    autoFocus
                    className="nb-rename-input"
                    defaultValue={nb.title}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v) onRenameNotebook(nb.id, v);
                      setEditingNbId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                ) : (
                  <div
                    className="nb-info"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingNbId(nb.id);
                    }}
                    title="Nhấp đúp để đổi tên vở"
                  >
                    <strong>{nb.title}</strong>
                    <small>{nb.pages.length} trang</small>
                  </div>
                )}
                {notebooks.length > 1 && (
                  <button
                    type="button"
                    className="icon-btn-xs danger"
                    title="Xóa vở"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Xóa vở "${nb.title}"?`)) onDeleteNotebook(nb.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Pages in Active Notebook */}
      <div className="sidebar-section pages-section">
        <div className="sidebar-section-head">
          <span>TRANG TRONG VỞ ({activeNotebook.pages.length})</span>
          <button type="button" className="btn-xs" onClick={onAddPage}>
            <Plus size={13} /> Thêm trang
          </button>
        </div>

        <div className="pages-list">
          {activeNotebook.pages.map((pg, idx) => {
            const isActive = pg.id === activePage.id;
            const tpl = getTemplateMeta(pg.template);
            return (
              <div
                key={pg.id}
                className={`page-item ${isActive ? 'active' : ''}`}
                onClick={() => onSelectPage(pg.id)}
              >
                <div className="page-mini-badge" style={{ background: tpl.bg, color: tpl.isDark ? '#fff' : '#334155' }}>
                  {idx + 1}
                </div>
                <div className="page-item-meta">
                  <strong>{pg.title}</strong>
                  <small>
                    {tpl.name} · {pg.strokes.length} nét
                  </small>
                </div>
                <div className="page-item-actions">
                  <button
                    type="button"
                    className="icon-btn-xs"
                    title="Nhân bản trang"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicatePage(pg.id);
                    }}
                  >
                    <Copy size={12} />
                  </button>
                  {activeNotebook.pages.length > 1 && (
                    <button
                      type="button"
                      className="icon-btn-xs danger"
                      title="Xóa trang"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePage(pg.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Export & Portable Offline Backup */}
      <div className="sidebar-footer">
        <div className="sidebar-section-head" style={{ marginBottom: 6 }}>
          <span>XUẤT FILE & SAO LƯU DI ĐỘNG</span>
        </div>
        <div className="export-grid">
          <button type="button" className="btn-xs" onClick={onExportPng}>
            <FileImage size={13} /> Xuất PNG
          </button>
          <button type="button" className="btn-xs" onClick={onExportPdf}>
            <FileDown size={13} /> Xuất PDF
          </button>
          <button type="button" className="btn-xs" onClick={onBackupNotebook} title="Lưu vở này ra file .pinote">
            <Download size={13} /> Lưu .pinote
          </button>
          <button type="button" className="btn-xs" onClick={onBackupAll} title="Sao lưu toàn bộ thư viện">
            <FolderArchive size={13} /> Lưu tất cả
          </button>
        </div>
        <button
          type="button"
          className="btn-xs full-width"
          style={{ marginTop: 6, justifyContent: 'center' }}
          onClick={() => importRef.current?.click()}
        >
          <Upload size={13} /> Khôi phục / Mở file .pinote
        </button>
        <input
          ref={importRef}
          type="file"
          accept=".pinote,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportBackup(f);
            e.target.value = '';
          }}
        />
      </div>
    </aside>
  );
};
