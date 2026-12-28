import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  Notebook,
  Page,
  PaperTemplateId,
  PinoteBackupBundle,
  StoredPdfFile,
} from '../types/note';

interface PiNoteDB extends DBSchema {
  notebooks: {
    key: string;
    value: Notebook;
  };
  pdfs: {
    key: string;
    value: StoredPdfFile;
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'pinote-offline-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PiNoteDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<PiNoteDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('notebooks')) {
          db.createObjectStore('notebooks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('pdfs')) {
          db.createObjectStore('pdfs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
  }
  return dbPromise;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createBlankPage(
  index = 1,
  template: PaperTemplateId = 'ruled-vn',
  width = 1400,
  height = 1980
): Page {
  return {
    id: uid('pg'),
    title: `Trang ${index}`,
    template,
    width,
    height,
    strokes: [],
    objects: [],
    updatedAt: Date.now(),
  };
}

export const NOTEBOOK_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#334155',
];

export function createNewNotebook(
  title = 'Vở Toán học mới',
  template: PaperTemplateId = 'ruled-vn',
  color = NOTEBOOK_COLORS[0]
): Notebook {
  const firstPage = createBlankPage(1, template);
  const now = Date.now();
  return {
    id: uid('nb'),
    title,
    color,
    createdAt: now,
    updatedAt: now,
    pages: [firstPage],
    activePageId: firstPage.id,
  };
}

export async function loadAllNotebooks(): Promise<Notebook[]> {
  const db = await getDB();
  const list = await db.getAll('notebooks');
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  return list;
}

export async function saveNotebook(notebook: Notebook): Promise<void> {
  const db = await getDB();
  await db.put('notebooks', { ...notebook, updatedAt: Date.now() });
}

export async function deleteNotebookById(id: string): Promise<void> {
  const db = await getDB();
  const nb = await db.get('notebooks', id);
  if (nb?.pdfFileId) {
    await db.delete('pdfs', nb.pdfFileId);
  }
  await db.delete('notebooks', id);
}

export async function savePdfFile(file: StoredPdfFile): Promise<void> {
  const db = await getDB();
  await db.put('pdfs', file);
}

export async function loadPdfFile(id: string): Promise<StoredPdfFile | undefined> {
  const db = await getDB();
  return db.get('pdfs', id);
}

export async function deletePdfFile(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('pdfs', id);
}

export async function clearAllSessionData(): Promise<void> {
  const db = await getDB();
  await Promise.all([
    db.clear('notebooks'),
    db.clear('pdfs'),
    db.delete('meta', 'activeNotebookId'),
  ]);
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDB();
  const saved = (await db.get('meta', 'settings')) as Partial<AppSettings> | undefined;
  return {
    theme: saved?.theme ?? 'light',
    palmRejection: saved?.palmRejection ?? false,
    pressureSensitivity: saved?.pressureSensitivity ?? true,
    showRuler: saved?.showRuler ?? false,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('meta', settings, 'settings');
}

export async function loadActiveNotebookId(): Promise<string | null> {
  const db = await getDB();
  return ((await db.get('meta', 'activeNotebookId')) as string | undefined) ?? null;
}

export async function saveActiveNotebookId(id: string): Promise<void> {
  const db = await getDB();
  await db.put('meta', id, 'activeNotebookId');
}

export function downloadPinoteBackup(notebooks: Notebook[], filename: string): void {
  const bundle: PinoteBackupBundle = {
    format: 'pinote-backup-v1',
    exportedAt: Date.now(),
    notebooks,
  };
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pinote') ? filename : `${filename}.pinote`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export async function parsePinoteBackup(file: File): Promise<Notebook[]> {
  const text = await file.text();
  const parsed = JSON.parse(text) as PinoteBackupBundle;
  if (parsed?.format !== 'pinote-backup-v1' || !Array.isArray(parsed.notebooks)) {
    throw new Error('File không đúng định dạng sao lưu .pinote hợp lệ.');
  }
  return parsed.notebooks.map((nb) => ({
    ...nb,
    id: uid('nb'),
    pdfFileId: undefined,
    pdfFileName: undefined,
    updatedAt: Date.now(),
  }));
}
