import { jsPDF } from 'jspdf';
import type { CanvasObject, Notebook, Page } from '../types/note';
import { renderPaperTemplate } from './templates';
import { renderStroke } from './strokeRenderer';
import { renderGeometry3D } from './geometry3d';
import { renderGraph } from './graphRenderer';
import { renderVariationTable } from './variationRenderer';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function renderPageToCanvas(page: Page, scale = 1.5): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // 1. Paper template
  renderPaperTemplate(ctx, page.template, page.width, page.height);

  // 2. Optional PDF page background image
  if (page.backgroundImage) {
    try {
      const bgImg = await loadImage(page.backgroundImage);
      const ratio = Math.min(page.width / bgImg.width, page.height / bgImg.height);
      const w = bgImg.width * ratio;
      const h = bgImg.height * ratio;
      ctx.drawImage(bgImg, (page.width - w) / 2, (page.height - h) / 2, w, h);
    } catch {
      // Ignore broken background image
    }
  }

  // 3. Embedded Canvas Objects (Images, 3D, Graphs, Variation tables, Text)
  for (const obj of page.objects as CanvasObject[]) {
    ctx.save();
    if (obj.type === 'geometry3d' && obj.geometry3d) {
      ctx.translate(obj.x, obj.y);
      renderGeometry3D(ctx, obj.geometry3d, obj.width, obj.height);
    } else if (obj.type === 'graph' && obj.graph) {
      ctx.translate(obj.x, obj.y);
      renderGraph(ctx, obj.graph, obj.width, obj.height);
    } else if (obj.type === 'variation' && obj.variation) {
      ctx.translate(obj.x, obj.y);
      renderVariationTable(ctx, obj.variation, obj.width, obj.height);
    } else if (obj.type === 'image' && obj.src) {
      try {
        const img = await loadImage(obj.src);
        ctx.drawImage(img, obj.x, obj.y, obj.width, obj.height);
      } catch {
        // Ignore broken image
      }
    } else if (obj.type === 'text' && obj.text) {
      if (obj.bgColor && obj.bgColor !== 'transparent') {
        ctx.fillStyle = obj.bgColor;
        ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
      }
      ctx.fillStyle = obj.textColor ?? '#0f172a';
      const fs = obj.fontSize ?? 22;
      ctx.font = `500 ${fs}px system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'top';
      const lines = obj.text.split('\n');
      let cy = obj.y + 8;
      for (const ln of lines) {
        ctx.fillText(ln, obj.x + 10, cy, obj.width - 20);
        cy += fs * 1.4;
      }
    }
    ctx.restore();
  }

  // 4. Ink & 2D shape strokes on top
  for (const stroke of page.strokes) {
    renderStroke(ctx, stroke, false);
  }

  return canvas;
}

export async function exportPageAsPng(page: Page, filename: string): Promise<void> {
  const canvas = await renderPageToCanvas(page, 2);
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.replace(/[^\w\u00C0-\u024F\u1E00-\u1EFF -]/g, '_')}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function exportNotebookAsPdf(notebook: Notebook): Promise<void> {
  const first = notebook.pages[0];
  const orientation = first.width > first.height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'px',
    format: [first.width, first.height],
    hotfixes: ['px_scaling'],
  });

  for (let i = 0; i < notebook.pages.length; i++) {
    const pg = notebook.pages[i];
    if (i > 0) {
      pdf.addPage([pg.width, pg.height], pg.width > pg.height ? 'landscape' : 'portrait');
    }
    const canvas = await renderPageToCanvas(pg, 1.5);
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    pdf.addImage(imgData, 'JPEG', 0, 0, pg.width, pg.height);
  }

  const safeName = notebook.title.replace(/[^\w\u00C0-\u024F\u1E00-\u1EFF -]/g, '_') || 'PiNote';
  pdf.save(`${safeName}.pdf`);
}
