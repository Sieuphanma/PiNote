import type { PaperTemplateId } from '../types/note';

export interface PaperTemplateMeta {
  id: PaperTemplateId;
  name: string;
  category: 'Cơ bản' | 'Học đường VN' | 'Toán & STEM' | 'Bảng giảng';
  bg: string;
  isDark: boolean;
  defaultInk: string;
}

export const PAPER_TEMPLATES: PaperTemplateMeta[] = [
  { id: 'ruled-vn', name: 'Vở kẻ ngang lề đỏ', category: 'Học đường VN', bg: '#ffffff', isDark: false, defaultInk: '#1e293b' },
  { id: 'grid-primary', name: 'Ô ly học sinh (4 ô)', category: 'Học đường VN', bg: '#ffffff', isDark: false, defaultInk: '#1d4ed8' },
  { id: 'grid-5mm', name: 'Ô vuông 5mm', category: 'Học đường VN', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'exam-draft', name: 'Giấy thi / Cột nháp', category: 'Học đường VN', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'cornell', name: 'Ghi chú Cornell', category: 'Học đường VN', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'oxy', name: 'Hệ trục tọa độ Oxy', category: 'Toán & STEM', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'isometric', name: 'Lưới Isometric 3D', category: 'Toán & STEM', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'graph-tech', name: 'Giấy đồ thị kỹ thuật', category: 'Toán & STEM', bg: '#fdfeff', isDark: false, defaultInk: '#0f172a' },
  { id: 'dot-grid', name: 'Giấy chấm bi (Dot)', category: 'Toán & STEM', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'grid-large', name: 'Ô vuông lớn', category: 'Cơ bản', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'ruled-minimal', name: 'Kẻ ngang tối giản', category: 'Cơ bản', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'blank', name: 'Giấy trắng trơn', category: 'Cơ bản', bg: '#ffffff', isDark: false, defaultInk: '#0f172a' },
  { id: 'cream-ruled', name: 'Giấy kem kẻ ngang', category: 'Cơ bản', bg: '#faf6eb', isDark: false, defaultInk: '#292524' },
  { id: 'cream-blank', name: 'Giấy kem chống mỏi mắt', category: 'Cơ bản', bg: '#faf6eb', isDark: false, defaultInk: '#292524' },
  { id: 'chalkboard-green', name: 'Bảng xanh phấn trắng', category: 'Bảng giảng', bg: '#15422e', isDark: true, defaultInk: '#f8fafc' },
  { id: 'blackboard-dark', name: 'Bảng đen lớp học', category: 'Bảng giảng', bg: '#14181f', isDark: true, defaultInk: '#f8fafc' },
  { id: 'dark-grid', name: 'Bảng tối ô lưới', category: 'Bảng giảng', bg: '#0f172a', isDark: true, defaultInk: '#e2e8f0' },
];

export function getTemplateMeta(id: PaperTemplateId): PaperTemplateMeta {
  return PAPER_TEMPLATES.find((t) => t.id === id) ?? PAPER_TEMPLATES[0];
}

export function renderPaperTemplate(
  ctx: CanvasRenderingContext2D,
  templateId: PaperTemplateId,
  width: number,
  height: number
): void {
  const meta = getTemplateMeta(templateId);
  ctx.save();
  ctx.fillStyle = meta.bg;
  ctx.fillRect(0, 0, width, height);

  const line = (x1: number, y1: number, x2: number, y2: number, color: string, lw = 1) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  switch (templateId) {
    case 'blank':
    case 'cream-blank':
      break;

    case 'ruled-vn': {
      const topHeader = 110;
      const step = 44;
      // Subtle header double line
      line(0, topHeader - 4, width, topHeader - 4, '#93c5fd', 1.4);
      line(0, topHeader, width, topHeader, '#93c5fd', 1.4);
      for (let y = topHeader + step; y < height - 30; y += step) {
        line(0, y, width, y, '#cbd5e1', 1);
      }
      // Red Vietnamese vertical margin
      line(145, 0, 145, height, '#f87171', 1.6);
      line(151, 0, 151, height, 'rgba(248,113,113,0.45)', 1);
      break;
    }

    case 'ruled-minimal':
    case 'cream-ruled': {
      const col = templateId === 'cream-ruled' ? '#e2d8c3' : '#e2e8f0';
      const step = 46;
      for (let y = 90; y < height - 20; y += step) {
        line(48, y, width - 48, y, col, 1);
      }
      break;
    }

    case 'grid-primary': {
      // 4-subgrid Vietnamese elementary school grid
      const sub = 16;
      const major = sub * 4;
      for (let x = 0; x <= width; x += sub) {
        const isMajor = x % major === 0;
        line(x, 0, x, height, isMajor ? '#93c5fd' : '#e0f2fe', isMajor ? 1.2 : 0.7);
      }
      for (let y = 0; y <= height; y += sub) {
        const isMajor = y % major === 0;
        line(0, y, width, y, isMajor ? '#93c5fd' : '#e0f2fe', isMajor ? 1.2 : 0.7);
      }
      line(major * 2, 0, major * 2, height, '#f87171', 1.6);
      break;
    }

    case 'grid-5mm': {
      const step = 36;
      for (let x = step; x < width; x += step) {
        line(x, 0, x, height, '#e2e8f0', 1);
      }
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, '#e2e8f0', 1);
      }
      break;
    }

    case 'grid-large': {
      const step = 64;
      for (let x = step; x < width; x += step) {
        line(x, 0, x, height, '#cbd5e1', 1.1);
      }
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, '#cbd5e1', 1.1);
      }
      break;
    }

    case 'dot-grid': {
      const step = 38;
      ctx.fillStyle = '#94a3b8';
      for (let x = step; x < width; x += step) {
        for (let y = step; y < height; y += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'graph-tech': {
      const sub = 14;
      const mid = sub * 5;
      for (let x = 0; x <= width; x += sub) {
        const isMajor = x % mid === 0;
        line(x, 0, x, height, isMajor ? '#7dd3fc' : '#e0f2fe', isMajor ? 1.25 : 0.65);
      }
      for (let y = 0; y <= height; y += sub) {
        const isMajor = y % mid === 0;
        line(0, y, width, y, isMajor ? '#7dd3fc' : '#e0f2fe', isMajor ? 1.25 : 0.65);
      }
      break;
    }

    case 'oxy': {
      const step = 45;
      const cx = Math.round(width / 2 / step) * step;
      const cy = Math.round(height / 2 / step) * step;
      for (let x = 0; x <= width; x += step) {
        line(x, 0, x, height, '#e2e8f0', 1);
      }
      for (let y = 0; y <= height; y += step) {
        line(0, y, width, y, '#e2e8f0', 1);
      }
      // Axes
      line(30, cy, width - 30, cy, '#334155', 2);
      line(cx, height - 30, cx, 30, '#334155', 2);
      // Arrows
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(width - 24, cy);
      ctx.lineTo(width - 38, cy - 6);
      ctx.lineTo(width - 38, cy + 6);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx, 24);
      ctx.lineTo(cx - 6, 38);
      ctx.lineTo(cx + 6, 38);
      ctx.fill();

      // Ticks & Labels
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.fillText('x', width - 42, cy + 22);
      ctx.fillText('y', cx + 14, 42);
      ctx.fillText('O', cx - 20, cy + 20);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = '#64748b';
      for (let i = -12; i <= 12; i++) {
        if (i === 0) continue;
        const tx = cx + i * step;
        if (tx > 55 && tx < width - 55) {
          line(tx, cy - 4, tx, cy + 4, '#475569', 1.4);
          if (i % 2 === 0 || Math.abs(i) <= 4) {
            ctx.fillText(String(i), tx - 5, cy + 18);
          }
        }
        const ty = cy - i * step;
        if (ty > 55 && ty < height - 55) {
          line(cx - 4, ty, cx + 4, ty, '#475569', 1.4);
          if (i % 2 === 0 || Math.abs(i) <= 4) {
            ctx.fillText(String(i), cx + 9, ty + 4);
          }
        }
      }
      break;
    }

    case 'isometric': {
      const step = 48;
      const dx = step * Math.cos(Math.PI / 6);
      const dy = step * Math.sin(Math.PI / 6);
      ctx.strokeStyle = '#dbeafe';
      ctx.lineWidth = 1;
      // Vertical lines
      for (let x = 0; x <= width; x += dx) {
        line(x, 0, x, height, '#e2e8f0', 0.9);
      }
      // +30 deg & -30 deg diagonals
      const diagCount = Math.ceil((width + height) / step) + 4;
      for (let k = -diagCount; k <= diagCount; k++) {
        const y0 = k * step;
        // down-right
        line(0, y0, width, y0 + width * (dy / dx), '#e2e8f0', 0.9);
        // up-right
        line(0, y0, width, y0 - width * (dy / dx), '#e2e8f0', 0.9);
      }
      break;
    }

    case 'cornell': {
      const headerY = 135;
      const cueX = 340;
      const footerY = height - 260;
      const step = 44;
      for (let y = headerY + step; y < footerY; y += step) {
        line(cueX, y, width - 36, y, '#e2e8f0', 1);
      }
      for (let y = footerY + step; y < height - 30; y += step) {
        line(36, y, width - 36, y, '#e2e8f0', 1);
      }
      line(36, headerY, width - 36, headerY, '#64748b', 1.8);
      line(cueX, headerY, cueX, footerY, '#64748b', 1.8);
      line(36, footerY, width - 36, footerY, '#64748b', 1.8);
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('CHỦ ĐỀ / NGÀY', 44, 52);
      ctx.fillText('TỪ KHÓA / CÂU HỎI', 44, headerY + 26);
      ctx.fillText('NỘI DUNG GHI CHÉP', cueX + 18, headerY + 26);
      ctx.fillText('TÓM TẮT', 44, footerY + 26);
      break;
    }

    case 'exam-draft': {
      const splitX = Math.round(width * 0.68);
      const step = 44;
      for (let y = 100; y < height - 30; y += step) {
        line(40, y, splitX - 18, y, '#e2e8f0', 1);
      }
      // Right side dot grid for scratch work
      ctx.fillStyle = '#cbd5e1';
      for (let x = splitX + 26; x < width - 24; x += 32) {
        for (let y = 100; y < height - 30; y += 32) {
          ctx.beginPath();
          ctx.arc(x, y, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.setLineDash([8, 6]);
      line(splitX, 60, splitX, height - 40, '#94a3b8', 1.5);
      ctx.setLineDash([]);
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('BÀI GIẢI', 44, 72);
      ctx.fillText('NHÁP / HÌNH VẼ', splitX + 20, 72);
      break;
    }

    case 'chalkboard-green': {
      // Subtle chalkboard texture & faint grid
      const step = 64;
      for (let x = step; x < width; x += step) {
        line(x, 0, x, height, 'rgba(255,255,255,0.045)', 1);
      }
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, 'rgba(255,255,255,0.045)', 1);
      }
      // Subtle wooden frame accent at bottom
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(0, 0, width, 12);
      break;
    }

    case 'blackboard-dark': {
      const step = 56;
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, 'rgba(255,255,255,0.04)', 1);
      }
      break;
    }

    case 'dark-grid': {
      const step = 42;
      for (let x = step; x < width; x += step) {
        line(x, 0, x, height, 'rgba(148,163,184,0.12)', 1);
      }
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, 'rgba(148,163,184,0.12)', 1);
      }
      break;
    }
  }

  ctx.restore();
}
