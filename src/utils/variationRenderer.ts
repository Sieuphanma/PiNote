import type { VariationTableData } from '../types/note';

export const VARIATION_PRESETS: { id: string; label: string; data: VariationTableData }[] = [
  {
    id: 'cubic',
    label: 'Hàm bậc 3 (a > 0)',
    data: {
      title: 'Bảng biến thiên hàm bậc 3',
      xLabel: 'x',
      yPrimeLabel: "y'",
      yLabel: 'y',
      showYRow: true,
      columns: [
        { x: '-∞', yPrime: '', yValue: '-∞', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '-1', yPrime: '0', yValue: '3', yPos: 'top' },
        { x: '', yPrime: '-', yValue: '', yPos: 'mid' },
        { x: '1', yPrime: '0', yValue: '-1', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '+∞', yPrime: '', yValue: '+∞', yPos: 'top' },
      ],
    },
  },
  {
    id: 'quartic',
    label: 'Hàm trùng phương bậc 4',
    data: {
      title: 'Bảng biến thiên hàm trùng phương',
      xLabel: 'x',
      yPrimeLabel: "y'",
      yLabel: 'y',
      showYRow: true,
      columns: [
        { x: '-∞', yPrime: '', yValue: '+∞', yPos: 'top' },
        { x: '', yPrime: '-', yValue: '', yPos: 'mid' },
        { x: '-1', yPrime: '0', yValue: '-1', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '0', yPrime: '0', yValue: '0', yPos: 'top' },
        { x: '', yPrime: '-', yValue: '', yPos: 'mid' },
        { x: '1', yPrime: '0', yValue: '-1', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '+∞', yPrime: '', yValue: '+∞', yPos: 'top' },
      ],
    },
  },
  {
    id: 'rational',
    label: 'Phân thức bậc 1/1 (TCĐ)',
    data: {
      title: 'Bảng biến thiên phân thức (có TCĐ)',
      xLabel: 'x',
      yPrimeLabel: "y'",
      yLabel: 'y',
      showYRow: true,
      columns: [
        { x: '-∞', yPrime: '', yValue: '2', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '1', yPrime: '||', yValue: '+∞', yPos: 'split', yRightValue: '-∞', yRightPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '+∞', yPrime: '', yValue: '2', yPos: 'top' },
      ],
    },
  },
  {
    id: 'quadratic',
    label: 'Hàm bậc 2 (Parabol)',
    data: {
      title: 'Bảng biến thiên Parabol',
      xLabel: 'x',
      yPrimeLabel: "y'",
      yLabel: 'y',
      showYRow: true,
      columns: [
        { x: '-∞', yPrime: '', yValue: '+∞', yPos: 'top' },
        { x: '', yPrime: '-', yValue: '', yPos: 'mid' },
        { x: '-b/2a', yPrime: '0', yValue: '-Δ/4a', yPos: 'bottom' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '+∞', yPrime: '', yValue: '+∞', yPos: 'top' },
      ],
    },
  },
  {
    id: 'sign',
    label: 'Bảng xét dấu f(x)',
    data: {
      title: 'Bảng xét dấu tam thức bậc hai',
      xLabel: 'x',
      yPrimeLabel: 'f(x)',
      yLabel: '',
      showYRow: false,
      columns: [
        { x: '-∞', yPrime: '', yValue: '', yPos: 'mid' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: 'x₁', yPrime: '0', yValue: '', yPos: 'mid' },
        { x: '', yPrime: '-', yValue: '', yPos: 'mid' },
        { x: 'x₂', yPrime: '0', yValue: '', yPos: 'mid' },
        { x: '', yPrime: '+', yValue: '', yPos: 'mid' },
        { x: '+∞', yPrime: '', yValue: '', yPos: 'mid' },
      ],
    },
  },
];

export function renderVariationTable(
  ctx: CanvasRenderingContext2D,
  data: VariationTableData,
  width: number,
  height: number
): void {
  const isDark = Boolean(data.darkBg);
  const bg = isDark ? '#0f172a' : '#ffffff';
  const fg = isDark ? '#f1f5f9' : '#0f172a';
  const border = isDark ? '#475569' : '#334155';
  const arrowColor = isDark ? '#38bdf8' : '#2563eb';
  const signPlus = '#16a34a';
  const signMinus = '#dc2626';

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const pad = 14;
  const tableW = width - pad * 2;
  const tableH = height - pad * 2;
  const labelColW = 68;
  const row1H = 44;
  const row2H = 44;
  const row3H = data.showYRow ? Math.max(96, tableH - row1H - row2H) : 0;
  const actualH = row1H + row2H + row3H;

  // Outer frame
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(pad, pad, tableW, actualH);

  // Label divider & row dividers
  ctx.beginPath();
  ctx.moveTo(pad + labelColW, pad);
  ctx.lineTo(pad + labelColW, pad + actualH);
  ctx.moveTo(pad, pad + row1H);
  ctx.lineTo(pad + tableW, pad + row1H);
  if (data.showYRow) {
    ctx.moveTo(pad, pad + row1H + row2H);
    ctx.lineTo(pad + tableW, pad + row1H + row2H);
  }
  ctx.stroke();

  // Left header labels
  ctx.fillStyle = fg;
  ctx.font = 'italic 700 18px "Times New Roman", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.xLabel || 'x', pad + labelColW / 2, pad + row1H / 2);
  ctx.fillText(data.yPrimeLabel || "y'", pad + labelColW / 2, pad + row1H + row2H / 2);
  if (data.showYRow) {
    ctx.fillText(data.yLabel || 'y', pad + labelColW / 2, pad + row1H + row2H + row3H / 2);
  }

  const cols = data.columns;
  const n = Math.max(1, cols.length);
  const contentX = pad + labelColW;
  const contentW = tableW - labelColW;
  const colW = contentW / n;

  const colCenterX = (i: number) => contentX + (i + 0.5) * colW;
  const yTop = pad + row1H + row2H + 22;
  const yBot = pad + row1H + row2H + row3H - 22;
  const yMid = pad + row1H + row2H + row3H / 2;

  // Draw double bar helper for undefined points ('||')
  const drawDoubleBar = (x: number, y1: number, y2: number) => {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - 3, y1);
    ctx.lineTo(x - 3, y2);
    ctx.moveTo(x + 3, y1);
    ctx.lineTo(x + 3, y2);
    ctx.stroke();
  };

  // Draw arrow helper
  const drawArrow = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const shrink = 18;
    const sx = x1 + (dx / len) * shrink;
    const sy = y1 + (dy / len) * shrink;
    const ex = x2 - (dx / len) * shrink;
    const ey = y2 - (dy / len) * shrink;

    ctx.strokeStyle = arrowColor;
    ctx.fillStyle = arrowColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const ang = Math.atan2(ey - sy, ex - sx);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 9 * Math.cos(ang - 0.38), ey - 9 * Math.sin(ang - 0.38));
    ctx.lineTo(ex - 9 * Math.cos(ang + 0.38), ey - 9 * Math.sin(ang + 0.38));
    ctx.closePath();
    ctx.fill();
  };

  // Render Row 1 (x), Row 2 (y'), and Row 3 (y values)
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    const cx = colCenterX(i);

    // Row 1: x value
    if (c.x) {
      ctx.fillStyle = fg;
      ctx.font = '600 16px "Times New Roman", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.x, cx, pad + row1H / 2);
    }

    // Row 2: y'
    if (c.yPrime === '||') {
      drawDoubleBar(cx, pad + row1H, pad + row1H + row2H);
      if (data.showYRow) {
        drawDoubleBar(cx, pad + row1H + row2H, pad + actualH);
      }
    } else if (c.yPrime) {
      ctx.font = c.yPrime === '+' || c.yPrime === '-' ? '700 20px system-ui, sans-serif' : '600 16px "Times New Roman", serif';
      ctx.fillStyle = c.yPrime === '+' ? signPlus : c.yPrime === '-' ? signMinus : fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.yPrime, cx, pad + row1H + row2H / 2);
    }

    // Row 3: y values
    if (data.showYRow) {
      ctx.font = '600 16px "Times New Roman", Georgia, serif';
      ctx.fillStyle = fg;
      if (c.yPos === 'split' || c.yPrime === '||') {
        if (c.yValue) {
          ctx.textAlign = 'right';
          ctx.fillText(c.yValue, cx - 10, c.yValue.includes('-') ? yBot : yTop);
        }
        if (c.yRightValue) {
          ctx.textAlign = 'left';
          ctx.fillText(c.yRightValue, cx + 10, c.yRightPos === 'top' ? yTop : yBot);
        }
      } else if (c.yValue) {
        ctx.textAlign = 'center';
        const py = c.yPos === 'top' ? yTop : c.yPos === 'bottom' ? yBot : yMid;
        ctx.fillText(c.yValue, cx, py);
      }
    }
  }

  // Draw variation arrows between consecutive value columns
  if (data.showYRow) {
    const valIndices: number[] = [];
    cols.forEach((c, i) => {
      if (c.yValue || c.yPrime === '||') valIndices.push(i);
    });

    for (let k = 0; k < valIndices.length - 1; k++) {
      const i1 = valIndices[k];
      const i2 = valIndices[k + 1];
      const c1 = cols[i1];
      const c2 = cols[i2];

      // Determine start Y from c1 (right side if split)
      let y1 = yMid;
      if (c1.yPos === 'split' || c1.yPrime === '||') {
        y1 = c1.yRightPos === 'top' ? yTop : yBot;
      } else {
        y1 = c1.yPos === 'top' ? yTop : c1.yPos === 'bottom' ? yBot : yMid;
      }

      // Determine end Y at c2 (left side if split)
      let y2 = yMid;
      if (c2.yPos === 'split' || c2.yPrime === '||') {
        y2 = c2.yValue?.includes('-') ? yBot : yTop;
      } else {
        y2 = c2.yPos === 'top' ? yTop : c2.yPos === 'bottom' ? yBot : yMid;
      }

      const x1 = colCenterX(i1) + (c1.yPrime === '||' ? 12 : 4);
      const x2 = colCenterX(i2) - (c2.yPrime === '||' ? 12 : 4);
      drawArrow(x1, y1, x2, y2);
    }
  }

  ctx.restore();
}

export function variationToDataURL(data: VariationTableData, width = 620, height?: number): string {
  const h = height ?? (data.showYRow ? 240 : 124);
  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = width * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  renderVariationTable(ctx, data, width, h);
  return canvas.toDataURL('image/png');
}
