import type {
  Geometry3DData,
  Geometry3DEdge,
  Geometry3DFace,
  Geometry3DPoint,
  Geometry3DRightAngle,
} from '../types/note';
import { createPreset3D } from './geometry3d';

/**
 * Safe client-side mathematical expression compiler.
 * Supports: +, -, *, /, ^, parentheses, implicit multiplication (2x, 3(x+1), xsin(x)),
 * functions: sin, cos, tan, cot, asin, acos, atan, sqrt, cbrt, abs, ln, log, exp, floor, ceil,
 * constants: pi, e.
 */
export function compileMathExpr(raw: string): (x: number) => number {
  let expr = raw.trim().toLowerCase();
  if (!expr) return () => NaN;

  expr = expr.replace(/^(y|f\s*\(\s*x\s*\))\s*=\s*/, '');
  expr = expr.replace(/π/g, 'pi').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  expr = expr.replace(/,/g, '.');

  const funcs = ['asin', 'acos', 'atan', 'sqrt', 'cbrt', 'floor', 'ceil', 'sin', 'cos', 'tan', 'cot', 'abs', 'log', 'exp', 'ln'];
  expr = expr
    .replace(/(\d)(x|pi|\()/g, '$1*$2')
    .replace(/(\d)(sin|cos|tan|cot|asin|acos|atan|sqrt|cbrt|abs|ln|log|exp)/g, '$1*$2')
    .replace(/(\))(x|\d|\(|pi|e\b)/g, '$1*$2')
    .replace(/\b(x|pi)(\()/g, '$1*$2')
    .replace(/\b(x)(sin|cos|tan|cot|asin|acos|atan|sqrt|cbrt|abs|ln|log|exp)/g, '$1*$2');

  expr = expr.replace(/\^/g, '**');

  const stripped = expr
    .replace(new RegExp(`\\b(${funcs.join('|')}|pi|e|x)\\b`, 'g'), '')
    .replace(/[0-9.+\-*/()\s]/g, '');
  if (stripped.length > 0) {
    return () => NaN;
  }

  const jsExpr = expr
    .replace(/\bpi\b/g, 'Math.PI')
    .replace(/\be\b/g, 'Math.E')
    .replace(/\bln\b/g, 'Math.log')
    .replace(/\blog\b/g, 'Math.log10')
    .replace(/\bcot\b/g, '__cot')
    .replace(/\b(asin|acos|atan|sqrt|cbrt|floor|ceil|sin|cos|tan|abs|exp)\b/g, 'Math.$1');

  try {
    const fn = new Function(
      'x',
      '__cot',
      `"use strict"; try { const v = (${jsExpr}); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }`
    ) as (x: number, cot: (v: number) => number) => number;
    const cot = (v: number) => 1 / Math.tan(v);
    return (x: number) => fn(x, cot);
  } catch {
    return () => NaN;
  }
}

export function evaluateConstantExpr(raw: string, useDegrees = false): number {
  let expr = raw.trim();
  if (!expr) return NaN;
  if (useDegrees) {
    expr = expr.replace(/\b(sin|cos|tan|cot)\s*\(([^)]+)\)/gi, (_, fn, inner) => `${fn}((${inner})*pi/180)`);
  }
  const fn = compileMathExpr(expr);
  return fn(0);
}

/** Simpson's numerical integral */
export function numericalIntegral(fn: (x: number) => number, a: number, b: number, n = 400): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return 0;
  const steps = n % 2 === 0 ? n : n + 1;
  const h = (b - a) / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const x = a + i * h;
    const y = fn(x);
    if (!Number.isFinite(y)) return NaN;
    const coeff = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
    sum += coeff * y;
  }
  return (sum * h) / 3;
}

/** Central finite-difference derivative */
export function numericalDerivative(fn: (x: number) => number, x: number): number {
  const h = 1e-5;
  return (fn(x + h) - fn(x - h)) / (2 * h);
}

/** Solve ax^2 + bx + c = 0 */
export function solveQuadratic(a: number, b: number, c: number): string {
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) return Math.abs(c) < 1e-12 ? 'Vô số nghiệm' : 'Vô nghiệm';
    return `x = ${(-c / b).toFixed(4).replace(/\.?0+$/, '')}`;
  }
  const delta = b * b - 4 * a * c;
  if (delta > 1e-10) {
    const x1 = (-b - Math.sqrt(delta)) / (2 * a);
    const x2 = (-b + Math.sqrt(delta)) / (2 * a);
    return `Δ = ${delta.toFixed(2)} > 0 → x₁ = ${x1.toFixed(4).replace(/\.?0+$/, '')}, x₂ = ${x2.toFixed(4).replace(/\.?0+$/, '')}`;
  }
  if (Math.abs(delta) <= 1e-10) {
    const x0 = -b / (2 * a);
    return `Nghiệm kép: x = ${x0.toFixed(4).replace(/\.?0+$/, '')}`;
  }
  const re = (-b / (2 * a)).toFixed(3).replace(/\.?0+$/, '');
  const im = (Math.sqrt(-delta) / Math.abs(2 * a)).toFixed(3).replace(/\.?0+$/, '');
  return `Vô nghiệm thực (phức: ${re} ± ${im}i)`;
}

/* ============================================================================
 *  ENHANCED OFFLINE VIETNAMESE TEXT -> 3D / OXYZ GEOMETRY BUILDER
 * ============================================================================ */

function normalizePtId(raw: string): string {
  return raw.trim().toUpperCase().replace("'", '1');
}

function findPt(points: Geometry3DPoint[], rawName: string): Geometry3DPoint | undefined {
  const norm = normalizePtId(rawName);
  const clean = rawName.trim().toUpperCase();
  return points.find((p) => p.id === norm || p.label.toUpperCase() === clean);
}

function hasEdge(edges: Geometry3DEdge[], a: string, b: string): boolean {
  return edges.some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
}

function addEdgeIfMissing(edges: Geometry3DEdge[], edge: Geometry3DEdge): void {
  if (edge.from !== edge.to && !hasEdge(edges, edge.from, edge.to)) {
    edges.push(edge);
  }
}

/** Build exact 2D base polygon coordinates in the z=0 plane matching Vietnamese textbook geometry */
function buildQuadBase(lower: string): {
  pts: [number, number][];
  desc: string;
  rightAngles: Geometry3DRightAngle[];
} {
  // Coordinates ordered A, B, C, D counter-clockwise when viewed from +Z
  if (lower.includes('hình bình hành') || lower.includes('bình hành')) {
    return {
      pts: [
        [-1.65, -0.95], // A
        [-0.55, 1.05],  // B
        [1.75, 1.05],   // C
        [0.65, -0.95],  // D
      ],
      desc: 'Đáy ABCD là hình bình hành',
      rightAngles: [],
    };
  }

  if (lower.includes('hình thoi')) {
    return {
      pts: [
        [-1.6, -0.85],  // A
        [-0.35, 1.1],   // B
        [1.6, 0.85],    // C
        [0.35, -1.1],   // D
      ],
      desc: 'Đáy ABCD là hình thoi (AC ⊥ BD)',
      rightAngles: [],
    };
  }

  if (lower.includes('hình thang vuông')) {
    if (/vuông\s+tại\s+a\s*(?:và|,|&)\s*d/i.test(lower)) {
      return {
        pts: [
          [-1.55, -0.95], // A (90°)
          [1.65, -0.95],  // B (đáy lớn AB)
          [0.15, 1.05],   // C (đáy nhỏ CD)
          [-1.55, 1.05],  // D (90°)
        ],
        desc: 'Đáy ABCD là hình thang vuông tại A và D (AB // CD)',
        rightAngles: [
          { vertex: 'A', a: 'B', b: 'D' },
          { vertex: 'D', a: 'A', b: 'C' },
        ],
      };
    }
    return {
      pts: [
        [-1.55, -0.95], // A (90°)
        [-1.55, 1.05],  // B (90°)
        [0.25, 1.05],   // C (đáy nhỏ BC)
        [1.65, -0.95],  // D (đáy lớn AD)
      ],
      desc: 'Đáy ABCD là hình thang vuông tại A và B (AD // BC)',
      rightAngles: [
        { vertex: 'A', a: 'B', b: 'D' },
        { vertex: 'B', a: 'A', b: 'C' },
      ],
    };
  }

  if (lower.includes('hình thang')) {
    return {
      pts: [
        [-1.65, -0.95], // A
        [1.65, -0.95],  // B (đáy lớn)
        [0.85, 1.05],   // C (đáy nhỏ)
        [-0.85, 1.05],  // D
      ],
      desc: lower.includes('thang cân') ? 'Đáy ABCD là hình thang cân' : 'Đáy ABCD là hình thang (AB // CD)',
      rightAngles: [],
    };
  }

  if (lower.includes('hình chữ nhật') || lower.includes('chữ nhật')) {
    return {
      pts: [
        [-1.7, -0.95], // A
        [1.7, -0.95],  // B
        [1.7, 0.95],   // C
        [-1.7, 0.95],  // D
      ],
      desc: 'Đáy ABCD là hình chữ nhật',
      rightAngles: [{ vertex: 'A', a: 'B', b: 'D' }],
    };
  }

  if (lower.includes('hình vuông')) {
    return {
      pts: [
        [-1.35, -1.35], // A
        [1.35, -1.35],  // B
        [1.35, 1.35],   // C
        [-1.35, 1.35],  // D
      ],
      desc: 'Đáy ABCD là hình vuông',
      rightAngles: [{ vertex: 'A', a: 'B', b: 'D' }],
    };
  }

  // Generic convex quadrilateral
  return {
    pts: [
      [-1.55, -1.05],
      [1.35, -1.2],
      [1.55, 1.05],
      [-1.15, 1.15],
    ],
    desc: 'Đáy tứ giác ABCD',
    rightAngles: [],
  };
}

function buildTriBase(lower: string, labels: [string, string, string] = ['A', 'B', 'C']): {
  pts: [number, number][];
  desc: string;
  rightAngles: Geometry3DRightAngle[];
} {
  const [v1, v2, v3] = labels;
  const triName = `Δ${v1}${v2}${v3}`;
  if (new RegExp(`vuông(?:\\s+cân)?\\s+tại\\s+${v1.toLowerCase()}\\b`, 'i').test(lower)) {
    return {
      pts: [
        [-1.4, -0.95],
        [-1.4, 1.35],
        [1.65, -0.95],
      ],
      desc: `Đáy ${triName} vuông tại ${v1}`,
      rightAngles: [{ vertex: v1, a: v2, b: v3 }],
    };
  }
  if (new RegExp(`vuông(?:\\s+cân)?\\s+tại\\s+${v2.toLowerCase()}\\b`, 'i').test(lower)) {
    return {
      pts: [
        [-1.55, -0.85],
        [0.0, 1.35],
        [1.55, 0.25],
      ],
      desc: `Đáy ${triName} vuông tại ${v2}`,
      rightAngles: [{ vertex: v2, a: v1, b: v3 }],
    };
  }
  if (new RegExp(`vuông(?:\\s+cân)?\\s+tại\\s+${v3.toLowerCase()}\\b`, 'i').test(lower)) {
    return {
      pts: [
        [-1.6, -0.8],
        [1.45, 1.3],
        [1.45, -0.8],
      ],
      desc: `Đáy ${triName} vuông tại ${v3}`,
      rightAngles: [{ vertex: v3, a: v1, b: v2 }],
    };
  }
  if (lower.includes('tam giác đều') || lower.includes('đáy đều') || lower.includes('tứ diện đều')) {
    return {
      pts: [
        [-1.55, -0.9],
        [0.0, 1.75],
        [1.55, -0.9],
      ],
      desc: `Đáy ${triName} là tam giác đều`,
      rightAngles: [],
    };
  }
  return {
    pts: [
      [-1.55, -0.75],
      [0.15, 1.45],
      [1.6, -0.55],
    ],
    desc: `Đáy tam giác ${v1}${v2}${v3}`,
    rightAngles: [],
  };
}

/** Detect requested height ratio e.g. SA = 2a, SA = a√3, chiều cao = 3 */
function detectHeightValue(lower: string): number {
  if (/=\s*2\s*a\b|cao\s*(?:bằng|=)\s*2/i.test(lower)) return 2.9;
  if (/=\s*3\s*a\b|cao\s*(?:bằng|=)\s*3/i.test(lower)) return 3.2;
  if (/a\s*√\s*3|a\s*căn\s*3/i.test(lower)) return 2.75;
  if (/a\s*√\s*2|a\s*căn\s*2/i.test(lower)) return 2.55;
  return 2.45;
}

/**
 * Offline Vietnamese Math Geometry Problem -> Interactive 3D / Oxyz Scene Parser!
 * Runs 100% locally in browser with zero server/API calls.
 */
export function parseVietnameseGeometryProblem(rawText: string): {
  data: Geometry3DData;
  detectedSummary: string[];
} {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const summary: string[] = [];

  // 1. Check for Oxyz coordinate geometry problems
  const hasCoordPoint = /[A-Z]'?\s*\(\s*-?\d+(?:[.,]\d+)?\s*[;,]\s*-?\d+(?:[.,]\d+)?\s*[;,]\s*-?\d+(?:[.,]\d+)?\s*\)/.test(text);
  const sphereEqMatch = text.match(
    /\(\s*x\s*([+-]\s*\d+(?:[.,]\d+)?)?\s*\)\s*(?:\^2|²)\s*\+\s*\(\s*y\s*([+-]\s*\d+(?:[.,]\d+)?)?\s*\)\s*(?:\^2|²)\s*\+\s*\(\s*z\s*([+-]\s*\d+(?:[.,]\d+)?)?\s*\)\s*(?:\^2|²)\s*=\s*(\d+(?:[.,]\d+)?)/i
  );
  const hasOxyz = lower.includes('oxyz') || hasCoordPoint || Boolean(sphereEqMatch);

  if (hasOxyz) {
    const scene = createPreset3D('oxyz');
    scene.points = [];
    scene.edges = [];
    scene.spheres = [];
    scene.title = 'Hệ trục Oxyz (tự dựng)';
    scene.sourcePrompt = text;

    const ptRegex = /\b([A-Z]'?)\s*\(\s*(-?\d+(?:[.,]\d+)?)\s*[;,]\s*(-?\d+(?:[.,]\d+)?)\s*[;,]\s*(-?\d+(?:[.,]\d+)?)\s*\)/g;
    const palette = ['#dc2626', '#2563eb', '#059669', '#7c3aed', '#d97706', '#0891b2'];
    let match: RegExpExecArray | null;
    let idx = 0;
    const seen = new Set<string>();
    let maxCoord = 3;

    while ((match = ptRegex.exec(text)) !== null) {
      const label = match[1];
      if (seen.has(label)) continue;
      seen.add(label);
      const x = parseFloat(match[2].replace(',', '.'));
      const y = parseFloat(match[3].replace(',', '.'));
      const z = parseFloat(match[4].replace(',', '.'));
      maxCoord = Math.max(maxCoord, Math.abs(x), Math.abs(y), Math.abs(z));
      scene.points.push({
        id: label,
        label: `${label}(${x};${y};${z})`,
        x,
        y,
        z,
        color: palette[idx % palette.length],
        showProjections: true,
      });
      summary.push(`Điểm ${label}(${x}; ${y}; ${z})`);
      idx++;
    }

    // Parse standard sphere equation (x-a)^2 + (y-b)^2 + (z-c)^2 = R^2
    if (sphereEqMatch) {
      const parseShift = (s?: string) => (s ? -parseFloat(s.replace(/\s+/g, '').replace(',', '.')) : 0);
      const ix = parseShift(sphereEqMatch[1]);
      const iy = parseShift(sphereEqMatch[2]);
      const iz = parseShift(sphereEqMatch[3]);
      const r2 = parseFloat(sphereEqMatch[4].replace(',', '.'));
      const r = Number(Math.sqrt(Math.max(0.1, r2)).toFixed(2));
      maxCoord = Math.max(maxCoord, Math.abs(ix) + r, Math.abs(iy) + r, Math.abs(iz) + r);
      if (!seen.has('I')) {
        scene.points.push({
          id: 'I',
          label: `I(${ix};${iy};${iz})`,
          x: ix,
          y: iy,
          z: iz,
          color: '#dc2626',
          showProjections: true,
        });
      }
      scene.spheres = [{ center: [ix, iy, iz], radius: r, color: '#0284c7' }];
      summary.push(`Mặt cầu (S) tâm I(${ix}; ${iy}; ${iz}), R = ${r}`);
    } else if (lower.includes('mặt cầu')) {
      const radiusMatch = text.match(/bán\s*kính\s*(?:R\s*=\s*)?(\d+(?:[.,]\d+)?)/i);
      const centerPt = scene.points.find((p) => p.id === 'I') ?? scene.points[0] ?? { x: 0, y: 0, z: 0, id: 'I' };
      const r = radiusMatch ? parseFloat(radiusMatch[1].replace(',', '.')) : 1.8;
      maxCoord = Math.max(maxCoord, Math.abs(centerPt.x) + r, Math.abs(centerPt.y) + r, Math.abs(centerPt.z) + r);
      scene.spheres = [{ center: [centerPt.x, centerPt.y, centerPt.z], radius: r, color: '#0284c7' }];
      summary.push(`Mặt cầu tâm ${centerPt.id}, bán kính R = ${r}`);
    }

    if (maxCoord > 3.5) {
      scene.zoom = Math.max(0.38, 3.2 / maxCoord);
    }

    if (scene.points.length >= 2) {
      if (lower.includes('tam giác') && scene.points.length >= 3) {
        const [a, b, c] = scene.points;
        scene.edges.push(
          { from: a.id, to: b.id, style: 'solid', color: '#2563eb' },
          { from: b.id, to: c.id, style: 'solid', color: '#2563eb' },
          { from: c.id, to: a.id, style: 'solid', color: '#2563eb' }
        );
        summary.push(`Tam giác ${a.id}${b.id}${c.id}`);
      } else if (lower.includes('tứ diện') && scene.points.length >= 4) {
        for (let i = 0; i < 4; i++) {
          for (let j = i + 1; j < 4; j++) {
            scene.edges.push({ from: scene.points[i].id, to: scene.points[j].id, style: 'solid', color: '#2563eb' });
          }
        }
        summary.push('Tứ diện nối 4 đỉnh');
      } else {
        for (let i = 0; i < scene.points.length - 1; i++) {
          scene.edges.push({
            from: scene.points[i].id,
            to: scene.points[i + 1].id,
            style: 'solid',
            color: '#7c3aed',
            arrow: lower.includes('vectơ') || lower.includes('vector'),
          });
        }
      }
    }

    if (scene.points.length === 0 && (!scene.spheres || scene.spheres.length === 0)) {
      return { data: createPreset3D('oxyz'), detectedSummary: ['Hệ trục Oxyz mặc định'] };
    }
    return { data: scene, detectedSummary: summary };
  }

  // 2. Solid Geometry Builder
  const height = detectHeightValue(lower);
  let scene: Geometry3DData;

  if (lower.includes('lập phương')) {
    scene = createPreset3D('cube');
    summary.push("Hình lập phương ABCD.A'B'C'D'");
  } else if (lower.includes('hình hộp')) {
    const isObliqueBox = lower.includes('xiên') || lower.includes('hình thoi') || lower.includes('bình hành');
    if (isObliqueBox && !lower.includes('chữ nhật') && !lower.includes('đứng')) {
      const base = buildQuadBase(lower.includes('hình thoi') ? 'hình thoi' : 'hình bình hành');
      const sx = 0.55;
      const sy = 0.25;
      const pts: Geometry3DPoint[] = [
        ...(['A', 'B', 'C', 'D'] as const).map((id, i) => ({ id, label: id, x: base.pts[i][0], y: base.pts[i][1], z: 0 })),
        ...(['A', 'B', 'C', 'D'] as const).map((id, i) => ({
          id: `${id}1`,
          label: `${id}'`,
          x: base.pts[i][0] + sx,
          y: base.pts[i][1] + sy,
          z: height * 0.85,
        })),
      ];
      scene = {
        ...createPreset3D('box'),
        title: "Hình hộp ABCD.A'B'C'D'",
        points: pts,
      };
      summary.push(`Hình hộp ABCD.A'B'C'D' (${base.desc})`);
    } else {
      scene = createPreset3D('box');
      summary.push("Hình hộp chữ nhật ABCD.A'B'C'D'");
    }
  } else if (lower.includes('lăng trụ')) {
    const isQuadPrism =
      lower.includes('abcd') ||
      lower.includes('tứ giác') ||
      lower.includes('hình vuông') ||
      lower.includes('hình chữ nhật') ||
      lower.includes('hình thoi') ||
      lower.includes('hình bình hành');
    const isOblique = lower.includes('xiên') || /hình\s+chiếu\s+của\s+[a-d]'/i.test(lower);

    if (isQuadPrism) {
      const base = buildQuadBase(lower);
      const sx = isOblique ? 0.65 : 0;
      const sy = isOblique ? 0.22 : 0;
      const pts: Geometry3DPoint[] = [
        ...(['A', 'B', 'C', 'D'] as const).map((id, i) => ({ id, label: id, x: base.pts[i][0], y: base.pts[i][1], z: 0 })),
        ...(['A', 'B', 'C', 'D'] as const).map((id, i) => ({
          id: `${id}1`,
          label: `${id}'`,
          x: base.pts[i][0] + sx,
          y: base.pts[i][1] + sy,
          z: height,
        })),
      ];
      scene = {
        ...createPreset3D('box'),
        title: isOblique ? "Lăng trụ xiên ABCD.A'B'C'D'" : "Lăng trụ đứng ABCD.A'B'C'D'",
        points: pts,
        rightAngles: isOblique ? base.rightAngles : [...base.rightAngles, { vertex: 'A', a: 'A1', b: 'B' }],
      };
      summary.push(`${isOblique ? 'Lăng trụ xiên' : 'Lăng trụ đứng'} tứ giác`, base.desc);
    } else {
      const base = buildTriBase(lower);
      let sx = isOblique ? 0.72 : 0;
      let sy = isOblique ? 0.28 : 0;
      const extraPts: Geometry3DPoint[] = [];
      const extraEdges: Geometry3DEdge[] = [];
      const extraRA: Geometry3DRightAngle[] = [...base.rightAngles];

      // Check projection of A' onto midpoint / centroid of ABC
      if (isOblique && /trọng\s+tâm|tâm/i.test(lower)) {
        const gx = (base.pts[0][0] + base.pts[1][0] + base.pts[2][0]) / 3;
        const gy = (base.pts[0][1] + base.pts[1][1] + base.pts[2][1]) / 3;
        sx = gx - base.pts[0][0];
        sy = gy - base.pts[0][1];
        extraPts.push({ id: 'G', label: 'G', x: gx, y: gy, z: 0, color: '#dc2626' });
        extraEdges.push({ from: 'A1', to: 'G', style: 'dashed', color: '#dc2626', width: 1.7 });
        extraRA.push({ vertex: 'G', a: 'A1', b: 'A' });
        summary.push("Hình chiếu của A' lên (ABC) là trọng tâm G");
      } else if (!isOblique) {
        extraRA.push({ vertex: 'A', a: 'A1', b: 'B' });
      }

      const pts: Geometry3DPoint[] = [
        { id: 'A', label: 'A', x: base.pts[0][0], y: base.pts[0][1], z: 0 },
        { id: 'B', label: 'B', x: base.pts[1][0], y: base.pts[1][1], z: 0 },
        { id: 'C', label: 'C', x: base.pts[2][0], y: base.pts[2][1], z: 0 },
        { id: 'A1', label: "A'", x: base.pts[0][0] + sx, y: base.pts[0][1] + sy, z: height },
        { id: 'B1', label: "B'", x: base.pts[1][0] + sx, y: base.pts[1][1] + sy, z: height },
        { id: 'C1', label: "C'", x: base.pts[2][0] + sx, y: base.pts[2][1] + sy, z: height },
        ...extraPts,
      ];
      const basePrism = createPreset3D(isOblique ? 'prism-oblique' : 'prism-tri');
      scene = {
        ...basePrism,
        points: pts,
        edges: [...basePrism.edges, ...extraEdges],
        rightAngles: extraRA,
      };
      summary.push(isOblique ? "Lăng trụ xiên ABC.A'B'C'" : "Lăng trụ đứng ABC.A'B'C'", base.desc);
    }
  } else if (lower.includes('hình nón') || lower.includes('khối nón')) {
    scene = createPreset3D('cone');
    summary.push('Hình nón đỉnh S tâm O');
  } else if (lower.includes('hình trụ') || lower.includes('khối trụ')) {
    scene = createPreset3D('cylinder');
    summary.push("Hình trụ tâm O, O'");
  } else if (lower.includes('mặt cầu') || lower.includes('khối cầu')) {
    scene = createPreset3D('sphere');
    summary.push('Mặt cầu tâm I, bán kính R');
  } else {
    // PYRAMIDS & TETRAHEDRA (Chóp S.ABCD, S.ABC, Tứ diện ABCD)
    const isQuad =
      lower.includes('abcd') && !lower.includes('tứ diện')
        ? true
        : lower.includes('tứ giác') ||
          lower.includes('hình vuông') ||
          lower.includes('hình chữ nhật') ||
          lower.includes('hình bình hành') ||
          lower.includes('bình hành') ||
          lower.includes('hình thoi') ||
          lower.includes('hình thang');

    if (isQuad) {
      const base = buildQuadBase(lower);
      const pts: Geometry3DPoint[] = [
        { id: 'A', label: 'A', x: base.pts[0][0], y: base.pts[0][1], z: 0 },
        { id: 'B', label: 'B', x: base.pts[1][0], y: base.pts[1][1], z: 0 },
        { id: 'C', label: 'C', x: base.pts[2][0], y: base.pts[2][1], z: 0 },
        { id: 'D', label: 'D', x: base.pts[3][0], y: base.pts[3][1], z: 0 },
      ];
      const edges: Geometry3DEdge[] = [
        { from: 'A', to: 'B', style: 'auto' },
        { from: 'B', to: 'C', style: 'auto' },
        { from: 'C', to: 'D', style: 'auto' },
        { from: 'D', to: 'A', style: 'auto' },
        { from: 'S', to: 'A', style: 'auto' },
        { from: 'S', to: 'B', style: 'auto' },
        { from: 'S', to: 'C', style: 'auto' },
        { from: 'S', to: 'D', style: 'auto' },
      ];
      const faces: Geometry3DFace[] = [
        { vertices: ['A', 'D', 'C', 'B'] },
        { vertices: ['S', 'A', 'B'] },
        { vertices: ['S', 'B', 'C'] },
        { vertices: ['S', 'C', 'D'] },
        { vertices: ['S', 'D', 'A'] },
      ];
      const rightAngles: Geometry3DRightAngle[] = [...base.rightAngles];

      // Determine apex S position based on altitude / perpendicularity statement!
      const perpVertexMatch = text.match(/\bS([ABCD])\s*(?:vuông(?:\s+góc)?|⊥)/i);
      const perpFaceMatch = text.match(/\(?\s*S([ABCD])([ABCD])\s*\)?\s*(?:vuông(?:\s+góc)?|⊥)\s*(?:với\s+)?(?:mặt\s+phẳng\s+)?(?:đáy|\(ABCD\))/i);
      const isRegular = lower.includes('chóp đều') || /\bso\s*(?:vuông|⊥)/i.test(lower) || lower.includes('cạnh bên bằng nhau');

      let sx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
      let sy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;
      let title = 'Hình chóp S.ABCD';

      if (perpVertexMatch) {
        const footId = perpVertexMatch[1].toUpperCase();
        const foot = findPt(pts, footId)!;
        sx = foot.x;
        sy = foot.y;
        const se = edges.find((e) => e.from === 'S' && e.to === footId);
        if (se) se.color = '#dc2626';
        // Pick two adjacent base vertices for right-angle markers
        const adjMap: Record<string, [string, string]> = {
          A: ['B', 'D'],
          B: ['A', 'C'],
          C: ['B', 'D'],
          D: ['A', 'C'],
        };
        const [n1, n2] = adjMap[footId];
        rightAngles.push({ vertex: footId, a: 'S', b: n1 }, { vertex: footId, a: 'S', b: n2 });
        title = `Hình chóp S.ABCD (S${footId} ⊥ đáy)`;
        summary.push(`Hình chóp S.ABCD có S${footId} ⊥ (ABCD)`, base.desc);
      } else if (perpFaceMatch) {
        const p1 = findPt(pts, perpFaceMatch[1])!;
        const p2 = findPt(pts, perpFaceMatch[2])!;
        const hx = (p1.x + p2.x) / 2;
        const hy = (p1.y + p2.y) / 2;
        sx = hx;
        sy = hy;
        pts.push({ id: 'H', label: 'H', x: hx, y: hy, z: 0, color: '#dc2626' });
        edges.push({ from: 'S', to: 'H', style: 'dashed', color: '#dc2626', width: 1.7 });
        rightAngles.push({ vertex: 'H', a: 'S', b: p1.id });
        title = `Hình chóp S.ABCD ((S${p1.id}${p2.id}) ⊥ đáy)`;
        summary.push(`Mặt bên (S${p1.id}${p2.id}) ⊥ (ABCD), SH ⊥ ${p1.id}${p2.id}`, base.desc);
      } else if (isRegular) {
        pts.push({ id: 'O', label: 'O', x: sx, y: sy, z: 0, color: '#64748b' });
        addEdgeIfMissing(edges, { from: 'A', to: 'C', style: 'dashed', color: '#64748b', width: 1.4 });
        addEdgeIfMissing(edges, { from: 'B', to: 'D', style: 'dashed', color: '#64748b', width: 1.4 });
        edges.push({ from: 'S', to: 'O', style: 'dashed', color: '#dc2626', width: 1.7 });
        rightAngles.push({ vertex: 'O', a: 'S', b: 'C' });
        title = 'Hình chóp đều S.ABCD (SO ⊥ đáy)';
        summary.push('Hình chóp S.ABCD có SO ⊥ (ABCD)', base.desc);
      } else {
        // General oblique pyramid: slight offset so figure looks 3D and clear
        sx -= 0.25;
        sy -= 0.15;
        summary.push('Hình chóp tứ giác S.ABCD', base.desc);
      }

      // If rhombus, add perpendicular diagonals AC ⊥ BD
      if (lower.includes('hình thoi') && !findPt(pts, 'O')) {
        const ox = (pts[0].x + pts[2].x) / 2;
        const oy = (pts[0].y + pts[2].y) / 2;
        pts.push({ id: 'O', label: 'O', x: ox, y: oy, z: 0, color: '#64748b' });
        addEdgeIfMissing(edges, { from: 'A', to: 'C', style: 'dashed', color: '#64748b', width: 1.4 });
        addEdgeIfMissing(edges, { from: 'B', to: 'D', style: 'dashed', color: '#64748b', width: 1.4 });
        rightAngles.push({ vertex: 'O', a: 'A', b: 'B' });
      }

      pts.push({ id: 'S', label: 'S', x: sx, y: sy, z: height });

      scene = {
        preset: perpVertexMatch ? 'pyramid-quad-perp' : 'pyramid-quad',
        title,
        yaw: -0.62,
        pitch: 0.34,
        zoom: 1,
        heightScale: 1,
        showAxes: false,
        showLabels: true,
        autoHiddenLines: true,
        darkBg: false,
        points: pts,
        edges,
        faces,
        rightAngles,
      };
    } else {
      // Triangular Pyramid S.ABC (or Tetrahedron ABCD)
      const isTetra = lower.includes('tứ diện');
      const apexId = isTetra ? 'A' : 'S';
      const [b1, b2, b3]: [string, string, string] = isTetra ? ['B', 'C', 'D'] : ['A', 'B', 'C'];
      const base = buildTriBase(lower, [b1, b2, b3]);

      const pts: Geometry3DPoint[] = [
        { id: b1, label: b1, x: base.pts[0][0], y: base.pts[0][1], z: 0 },
        { id: b2, label: b2, x: base.pts[1][0], y: base.pts[1][1], z: 0 },
        { id: b3, label: b3, x: base.pts[2][0], y: base.pts[2][1], z: 0 },
      ];
      const edges: Geometry3DEdge[] = [
        { from: b1, to: b2, style: 'auto' },
        { from: b2, to: b3, style: 'auto' },
        { from: b3, to: b1, style: 'auto' },
        { from: apexId, to: b1, style: 'auto' },
        { from: apexId, to: b2, style: 'auto' },
        { from: apexId, to: b3, style: 'auto' },
      ];
      const faces: Geometry3DFace[] = [
        { vertices: [b1, b3, b2] },
        { vertices: [apexId, b1, b2] },
        { vertices: [apexId, b2, b3] },
        { vertices: [apexId, b3, b1] },
      ];
      const rightAngles: Geometry3DRightAngle[] = [...base.rightAngles];

      const perpVertexMatch = text.match(new RegExp(`\\b${apexId}([${b1}${b2}${b3}])\\s*(?:vuông(?:\\s+góc)?|⊥)`, 'i'));
      const perpFaceMatch = text.match(
        new RegExp(`\\(?\\s*${apexId}([${b1}${b2}${b3}])([${b1}${b2}${b3}])\\s*\\)?\\s*(?:vuông(?:\\s+góc)?|⊥)\\s*(?:với\\s+)?(?:mặt\\s+phẳng\\s+)?(?:đáy|\\(${b1}${b2}${b3}\\))`, 'i')
      );
      const isRegular = lower.includes('chóp đều') || lower.includes('tứ diện đều') || /\bso\s*(?:vuông|⊥)/i.test(lower);

      let sx = (pts[0].x + pts[1].x + pts[2].x) / 3;
      let sy = (pts[0].y + pts[1].y + pts[2].y) / 3;
      let title = isTetra ? 'Tứ diện ABCD' : 'Hình chóp S.ABC';

      if (perpVertexMatch) {
        const footId = perpVertexMatch[1].toUpperCase();
        const foot = findPt(pts, footId)!;
        sx = foot.x;
        sy = foot.y;
        const se = edges.find((e) => e.from === apexId && e.to === footId);
        if (se) se.color = '#dc2626';
        const others = [b1, b2, b3].filter((v) => v !== footId);
        rightAngles.push(
          { vertex: footId, a: apexId, b: others[0] },
          { vertex: footId, a: apexId, b: others[1] }
        );
        title = `${isTetra ? 'Tứ diện ABCD' : 'Hình chóp S.ABC'} (${apexId}${footId} ⊥ đáy)`;
        summary.push(`${title}`, base.desc);
      } else if (perpFaceMatch) {
        const p1 = findPt(pts, perpFaceMatch[1])!;
        const p2 = findPt(pts, perpFaceMatch[2])!;
        sx = (p1.x + p2.x) / 2;
        sy = (p1.y + p2.y) / 2;
        pts.push({ id: 'H', label: 'H', x: sx, y: sy, z: 0, color: '#dc2626' });
        edges.push({ from: apexId, to: 'H', style: 'dashed', color: '#dc2626', width: 1.7 });
        rightAngles.push({ vertex: 'H', a: apexId, b: p1.id });
        title = `Hình chóp ${apexId}.${b1}${b2}${b3} ((${apexId}${p1.id}${p2.id}) ⊥ đáy)`;
        summary.push(`Mặt bên (${apexId}${p1.id}${p2.id}) ⊥ đáy, ${apexId}H ⊥ ${p1.id}${p2.id}`, base.desc);
      } else if (isRegular) {
        pts.push({ id: 'G', label: 'G', x: sx, y: sy, z: 0, color: '#64748b' });
        edges.push({ from: apexId, to: 'G', style: 'dashed', color: '#dc2626', width: 1.7 });
        rightAngles.push({ vertex: 'G', a: apexId, b: b1 });
        title = isTetra ? 'Tứ diện đều ABCD' : 'Hình chóp đều S.ABC';
        summary.push(title, base.desc);
      } else {
        summary.push(title, base.desc);
      }

      pts.push({ id: apexId, label: apexId, x: sx, y: sy, z: height });

      scene = {
        preset: perpVertexMatch ? 'pyramid-tri-perp' : 'pyramid-tri',
        title,
        yaw: -0.58,
        pitch: 0.35,
        zoom: 1,
        heightScale: 1,
        showAxes: false,
        showLabels: true,
        autoHiddenLines: true,
        darkBg: false,
        points: pts,
        edges,
        faces,
        rightAngles,
      };
    }
  }

  scene.sourcePrompt = text;
  scene.rightAngles = scene.rightAngles ?? [];

  // 3. Auxiliary Constructions from Vietnamese Problem Statement!
  const addedExtraIds: string[] = [];

  // 3A. Center O of base ("O là tâm đáy" / "O là giao điểm AC và BD")
  if (
    (/\bo\s+(?:là\s+)?(?:tâm|giao\s+điểm)/i.test(text) || lower.includes('giao điểm của ac và bd')) &&
    !findPt(scene.points, 'O')
  ) {
    const pA = findPt(scene.points, 'A');
    const pC = findPt(scene.points, 'C');
    const pB = findPt(scene.points, 'B');
    const pD = findPt(scene.points, 'D');
    if (pA && pC && pB && pD) {
      scene.points.push({
        id: 'O',
        label: 'O',
        x: (pA.x + pC.x) / 2,
        y: (pA.y + pC.y) / 2,
        z: (pA.z + pC.z) / 2,
        color: '#64748b',
      });
      addEdgeIfMissing(scene.edges, { from: 'A', to: 'C', style: 'dashed', color: '#64748b', width: 1.4 });
      addEdgeIfMissing(scene.edges, { from: 'B', to: 'D', style: 'dashed', color: '#64748b', width: 1.4 });
      summary.push('Tâm O = AC ∩ BD');
    }
  }

  // 3B. Paired midpoints: "M, N lần lượt là trung điểm của SA và BC"
  const pairedMidRegex =
    /\b([MNPQHKIEF])\s*[,và&]+\s*([MNPQHKIEF])\s+(?:lần\s+lượt\s+)?(?:là\s+)?trung\s+điểm\s+(?:của\s+)?(?:các\s+cạnh\s+|cạnh\s+)?([A-Z]'?)([A-Z]'?)\s*(?:,|và|&)\s*([A-Z]'?)([A-Z]'?)/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pairedMidRegex.exec(text)) !== null) {
    const pairs: [string, string, string][] = [
      [pm[1].toUpperCase(), pm[3], pm[4]],
      [pm[2].toUpperCase(), pm[5], pm[6]],
    ];
    for (const [newId, v1, v2] of pairs) {
      const p1 = findPt(scene.points, v1);
      const p2 = findPt(scene.points, v2);
      if (p1 && p2 && !findPt(scene.points, newId)) {
        scene.points.push({
          id: newId,
          label: newId,
          x: (p1.x + p2.x) / 2,
          y: (p1.y + p2.y) / 2,
          z: (p1.z + p2.z) / 2,
          color: '#059669',
        });
        addedExtraIds.push(newId);
        summary.push(`${newId} là trung điểm ${p1.label}${p2.label}`);
      }
    }
  }

  // 3C. Single midpoints: "M là trung điểm SC", "N trung điểm của SD"
  const midRegex =
    /\b([MNPQHKIEF])\s+(?:là\s+)?trung\s+điểm\s+(?:của\s+)?(?:cạnh\s+|đoạn\s+)?([A-Z]'?)([A-Z]'?)/gi;
  let midMatch: RegExpExecArray | null;
  while ((midMatch = midRegex.exec(text)) !== null) {
    const newId = midMatch[1].toUpperCase();
    const p1 = findPt(scene.points, midMatch[2]);
    const p2 = findPt(scene.points, midMatch[3]);
    if (p1 && p2 && !findPt(scene.points, newId)) {
      scene.points.push({
        id: newId,
        label: newId,
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
        z: (p1.z + p2.z) / 2,
        color: '#059669',
      });
      addedExtraIds.push(newId);
      summary.push(`${newId} là trung điểm ${p1.label}${p2.label}`);
    }
  }

  // 3D. Centroid: "G là trọng tâm tam giác ABC"
  const centroidRegex = /\b([G])\s+(?:là\s+)?trọng\s+tâm\s+(?:tam\s+giác\s+|Δ\s*)?([A-Z]'?)([A-Z]'?)([A-Z]'?)/gi;
  let cm: RegExpExecArray | null;
  while ((cm = centroidRegex.exec(text)) !== null) {
    const gid = cm[1].toUpperCase();
    const p1 = findPt(scene.points, cm[2]);
    const p2 = findPt(scene.points, cm[3]);
    const p3 = findPt(scene.points, cm[4]);
    if (p1 && p2 && p3 && !findPt(scene.points, gid)) {
      scene.points.push({
        id: gid,
        label: gid,
        x: (p1.x + p2.x + p3.x) / 3,
        y: (p1.y + p2.y + p3.y) / 3,
        z: (p1.z + p2.z + p3.z) / 3,
        color: '#d97706',
      });
      addedExtraIds.push(gid);
      summary.push(`${gid} là trọng tâm Δ${p1.label}${p2.label}${p3.label}`);
    }
  }

  // 3E. Perpendicular projection onto an edge: "H là hình chiếu của A lên SB"
  const projRegex =
    /\b([HKMN])\s+(?:là\s+)?hình\s+chiếu\s+(?:vuông\s+góc\s+)?(?:của\s+)?([A-Z]'?)\s+(?:lên|xuống|trên)\s+(?:đường\s+thẳng\s+|cạnh\s+)?([A-Z]'?)([A-Z]'?)/gi;
  let prm: RegExpExecArray | null;
  while ((prm = projRegex.exec(text)) !== null) {
    const hid = prm[1].toUpperCase();
    const pSrc = findPt(scene.points, prm[2]);
    const pU = findPt(scene.points, prm[3]);
    const pV = findPt(scene.points, prm[4]);
    if (pSrc && pU && pV && !findPt(scene.points, hid)) {
      const dx = pV.x - pU.x;
      const dy = pV.y - pU.y;
      const dz = pV.z - pU.z;
      const len2 = dx * dx + dy * dy + dz * dz || 1;
      const t = ((pSrc.x - pU.x) * dx + (pSrc.y - pU.y) * dy + (pSrc.z - pU.z) * dz) / len2;
      const clampedT = Math.max(0.15, Math.min(0.85, t));
      scene.points.push({
        id: hid,
        label: hid,
        x: pU.x + clampedT * dx,
        y: pU.y + clampedT * dy,
        z: pU.z + clampedT * dz,
        color: '#dc2626',
      });
      addEdgeIfMissing(scene.edges, { from: pSrc.id, to: hid, style: 'auto', color: '#dc2626', width: 1.8 });
      scene.rightAngles.push({ vertex: hid, a: pSrc.id, b: pU.id });
      addedExtraIds.push(hid);
      summary.push(`${hid} là hình chiếu của ${pSrc.label} lên ${pU.label}${pV.label} (${pSrc.label}${hid} ⊥ ${pU.label}${pV.label})`);
    }
  }

  // 3F. Highlight explicit plane / cross-section mentioned like "(AMN)" or "(MBD)"
  const planeRegex = /\(([A-Z]'?)([A-Z]'?)([A-Z]'?)\)/g;
  let plm: RegExpExecArray | null;
  while ((plm = planeRegex.exec(text)) !== null) {
    const p1 = findPt(scene.points, plm[1]);
    const p2 = findPt(scene.points, plm[2]);
    const p3 = findPt(scene.points, plm[3]);
    if (p1 && p2 && p3) {
      const touchesExtra = [p1.id, p2.id, p3.id].some((id) => addedExtraIds.includes(id));
      if (touchesExtra) {
        addEdgeIfMissing(scene.edges, { from: p1.id, to: p2.id, style: 'auto', color: '#059669', width: 2 });
        addEdgeIfMissing(scene.edges, { from: p2.id, to: p3.id, style: 'auto', color: '#059669', width: 2 });
        addEdgeIfMissing(scene.edges, { from: p3.id, to: p1.id, style: 'auto', color: '#059669', width: 2 });
        scene.faces.push({ vertices: [p1.id, p2.id, p3.id], fill: 'rgba(16, 185, 129, 0.14)' });
      }
    }
  }

  // Auto-connect newly created midpoints/auxiliary points using exact 3D occlusion ('auto')
  if (addedExtraIds.length >= 2) {
    for (let i = 0; i < addedExtraIds.length - 1; i++) {
      addEdgeIfMissing(scene.edges, {
        from: addedExtraIds[i],
        to: addedExtraIds[i + 1],
        style: 'auto',
        color: '#059669',
        width: 2,
      });
    }
  } else if (addedExtraIds.length === 1 && findPt(scene.points, 'A')) {
    addEdgeIfMissing(scene.edges, {
      from: 'A',
      to: addedExtraIds[0],
      style: 'auto',
      color: '#059669',
      width: 1.9,
    });
  }

  // Add diagonals AC / BD when mentioned in prompt (with auto 3D occlusion)
  if (/\bac\b/i.test(lower) && findPt(scene.points, 'A') && findPt(scene.points, 'C')) {
    addEdgeIfMissing(scene.edges, { from: 'A', to: 'C', style: 'auto', color: '#64748b', width: 1.5 });
  }
  if (/\bbd\b/i.test(lower) && findPt(scene.points, 'B') && findPt(scene.points, 'D')) {
    addEdgeIfMissing(scene.edges, { from: 'B', to: 'D', style: 'auto', color: '#64748b', width: 1.5 });
  }

  return { data: scene, detectedSummary: summary };
}
