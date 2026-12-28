import type {
  Geometry3DData,
  Geometry3DEdge,
  Geometry3DFace,
  Geometry3DPoint,
  Geometry3DPreset,
} from '../types/note';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const GEOMETRY_3D_PRESETS: { id: Geometry3DPreset; label: string; group: 'Đa diện' | 'Tròn xoay' | 'Tọa độ' }[] = [
  { id: 'pyramid-quad-perp', label: 'Chóp S.ABCD (SA ⊥ đáy)', group: 'Đa diện' },
  { id: 'pyramid-quad', label: 'Chóp đều S.ABCD', group: 'Đa diện' },
  { id: 'pyramid-tri-perp', label: 'Chóp S.ABC (SA ⊥ đáy)', group: 'Đa diện' },
  { id: 'pyramid-tri', label: 'Chóp tam giác S.ABC', group: 'Đa diện' },
  { id: 'prism-tri', label: 'Lăng trụ đứng ABC.A\'B\'C\'', group: 'Đa diện' },
  { id: 'prism-oblique', label: 'Lăng trụ xiên ABC.A\'B\'C\'', group: 'Đa diện' },
  { id: 'cube', label: 'Hình lập phương', group: 'Đa diện' },
  { id: 'box', label: 'Hình hộp chữ nhật', group: 'Đa diện' },
  { id: 'cone', label: 'Hình nón', group: 'Tròn xoay' },
  { id: 'cylinder', label: 'Hình trụ', group: 'Tròn xoay' },
  { id: 'sphere', label: 'Mặt cầu', group: 'Tròn xoay' },
  { id: 'oxyz', label: 'Hệ trục tọa độ Oxyz', group: 'Tọa độ' },
];

export function createPreset3D(preset: Geometry3DPreset): Geometry3DData {
  const base: Omit<Geometry3DData, 'preset' | 'title' | 'points' | 'edges' | 'faces'> = {
    yaw: -0.58,
    pitch: 0.36,
    zoom: 1,
    heightScale: 1,
    showAxes: preset === 'oxyz',
    showLabels: true,
    autoHiddenLines: true,
    darkBg: false,
  };

  switch (preset) {
    case 'pyramid-quad': {
      const s = 1.4;
      const h = 2.4;
      return {
        ...base,
        preset,
        title: 'Hình chóp đều S.ABCD',
        points: [
          { id: 'A', label: 'A', x: -s, y: -s, z: 0 },
          { id: 'B', label: 'B', x: s, y: -s, z: 0 },
          { id: 'C', label: 'C', x: s, y: s, z: 0 },
          { id: 'D', label: 'D', x: -s, y: s, z: 0 },
          { id: 'O', label: 'O', x: 0, y: 0, z: 0, color: '#64748b' },
          { id: 'S', label: 'S', x: 0, y: 0, z: h },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'D', style: 'auto' },
          { from: 'D', to: 'A', style: 'auto' },
          { from: 'S', to: 'A', style: 'auto' },
          { from: 'S', to: 'B', style: 'auto' },
          { from: 'S', to: 'C', style: 'auto' },
          { from: 'S', to: 'D', style: 'auto' },
          { from: 'A', to: 'C', style: 'dashed', color: '#64748b', width: 1.4 },
          { from: 'B', to: 'D', style: 'dashed', color: '#64748b', width: 1.4 },
          { from: 'S', to: 'O', style: 'dashed', color: '#dc2626', width: 1.6 },
        ],
        faces: [
          { vertices: ['A', 'D', 'C', 'B'] },
          { vertices: ['S', 'A', 'B'] },
          { vertices: ['S', 'B', 'C'] },
          { vertices: ['S', 'C', 'D'] },
          { vertices: ['S', 'D', 'A'] },
        ],
        rightAngles: [{ vertex: 'O', a: 'S', b: 'C' }],
      };
    }

    case 'pyramid-quad-perp': {
      const s = 1.45;
      const h = 2.45;
      return {
        ...base,
        yaw: -0.62,
        pitch: 0.34,
        preset,
        title: 'Hình chóp S.ABCD (SA ⊥ đáy)',
        points: [
          { id: 'A', label: 'A', x: -s, y: -s * 0.85, z: 0 },
          { id: 'B', label: 'B', x: -s * 0.35, y: s * 0.95, z: 0 },
          { id: 'C', label: 'C', x: s * 1.15, y: s * 0.95, z: 0 },
          { id: 'D', label: 'D', x: s * 0.85, y: -s * 0.85, z: 0 },
          { id: 'S', label: 'S', x: -s, y: -s * 0.85, z: h },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'D', style: 'auto' },
          { from: 'D', to: 'A', style: 'auto' },
          { from: 'S', to: 'A', style: 'auto', color: '#dc2626' },
          { from: 'S', to: 'B', style: 'auto' },
          { from: 'S', to: 'C', style: 'auto' },
          { from: 'S', to: 'D', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'D', 'C', 'B'] },
          { vertices: ['S', 'A', 'B'] },
          { vertices: ['S', 'B', 'C'] },
          { vertices: ['S', 'C', 'D'] },
          { vertices: ['S', 'D', 'A'] },
        ],
        rightAngles: [
          { vertex: 'A', a: 'S', b: 'B' },
          { vertex: 'A', a: 'S', b: 'D' },
        ],
      };
    }

    case 'pyramid-tri': {
      return {
        ...base,
        preset,
        title: 'Hình chóp tam giác S.ABC',
        points: [
          { id: 'A', label: 'A', x: -1.6, y: -0.7, z: 0 },
          { id: 'B', label: 'B', x: 0.2, y: 1.45, z: 0 },
          { id: 'C', label: 'C', x: 1.65, y: -0.55, z: 0 },
          { id: 'S', label: 'S', x: 0.05, y: 0.1, z: 2.5 },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'A', style: 'auto' },
          { from: 'S', to: 'A', style: 'auto' },
          { from: 'S', to: 'B', style: 'auto' },
          { from: 'S', to: 'C', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'C', 'B'] },
          { vertices: ['S', 'A', 'B'] },
          { vertices: ['S', 'B', 'C'] },
          { vertices: ['S', 'C', 'A'] },
        ],
      };
    }

    case 'pyramid-tri-perp': {
      return {
        ...base,
        preset,
        title: 'Hình chóp S.ABC (SA ⊥ đáy)',
        points: [
          { id: 'A', label: 'A', x: -1.45, y: -0.75, z: 0 },
          { id: 'B', label: 'B', x: 0.15, y: 1.4, z: 0 },
          { id: 'C', label: 'C', x: 1.6, y: -0.5, z: 0 },
          { id: 'S', label: 'S', x: -1.45, y: -0.75, z: 2.5 },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'A', style: 'auto' },
          { from: 'S', to: 'A', style: 'auto', color: '#dc2626' },
          { from: 'S', to: 'B', style: 'auto' },
          { from: 'S', to: 'C', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'C', 'B'] },
          { vertices: ['S', 'A', 'B'] },
          { vertices: ['S', 'B', 'C'] },
          { vertices: ['S', 'C', 'A'] },
        ],
        rightAngles: [
          { vertex: 'A', a: 'S', b: 'B' },
          { vertex: 'A', a: 'S', b: 'C' },
        ],
      };
    }

    case 'prism-tri': {
      const h = 2.3;
      return {
        ...base,
        preset,
        title: "Lăng trụ đứng ABC.A'B'C'",
        points: [
          { id: 'A', label: 'A', x: -1.5, y: -0.75, z: 0 },
          { id: 'B', label: 'B', x: 0.1, y: 1.35, z: 0 },
          { id: 'C', label: 'C', x: 1.55, y: -0.6, z: 0 },
          { id: 'A1', label: "A'", x: -1.5, y: -0.75, z: h },
          { id: 'B1', label: "B'", x: 0.1, y: 1.35, z: h },
          { id: 'C1', label: "C'", x: 1.55, y: -0.6, z: h },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'A', style: 'auto' },
          { from: 'A1', to: 'B1', style: 'auto' },
          { from: 'B1', to: 'C1', style: 'auto' },
          { from: 'C1', to: 'A1', style: 'auto' },
          { from: 'A', to: 'A1', style: 'auto' },
          { from: 'B', to: 'B1', style: 'auto' },
          { from: 'C', to: 'C1', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'C', 'B'] },
          { vertices: ['A1', 'B1', 'C1'] },
          { vertices: ['A', 'B', 'B1', 'A1'] },
          { vertices: ['B', 'C', 'C1', 'B1'] },
          { vertices: ['C', 'A', 'A1', 'C1'] },
        ],
        rightAngles: [{ vertex: 'A', a: 'A1', b: 'B' }],
      };
    }

    case 'prism-oblique': {
      const h = 2.25;
      const sx = 0.65;
      const sy = 0.25;
      return {
        ...base,
        preset,
        title: "Lăng trụ xiên ABC.A'B'C'",
        points: [
          { id: 'A', label: 'A', x: -1.65, y: -0.75, z: 0 },
          { id: 'B', label: 'B', x: -0.1, y: 1.3, z: 0 },
          { id: 'C', label: 'C', x: 1.35, y: -0.55, z: 0 },
          { id: 'A1', label: "A'", x: -1.65 + sx, y: -0.75 + sy, z: h },
          { id: 'B1', label: "B'", x: -0.1 + sx, y: 1.3 + sy, z: h },
          { id: 'C1', label: "C'", x: 1.35 + sx, y: -0.55 + sy, z: h },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'A', style: 'auto' },
          { from: 'A1', to: 'B1', style: 'auto' },
          { from: 'B1', to: 'C1', style: 'auto' },
          { from: 'C1', to: 'A1', style: 'auto' },
          { from: 'A', to: 'A1', style: 'auto' },
          { from: 'B', to: 'B1', style: 'auto' },
          { from: 'C', to: 'C1', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'C', 'B'] },
          { vertices: ['A1', 'B1', 'C1'] },
          { vertices: ['A', 'B', 'B1', 'A1'] },
          { vertices: ['B', 'C', 'C1', 'B1'] },
          { vertices: ['C', 'A', 'A1', 'C1'] },
        ],
      };
    }

    case 'cube':
    case 'box': {
      const lx = preset === 'cube' ? 1.15 : 1.55;
      const ly = preset === 'cube' ? 1.15 : 1.05;
      const lz = preset === 'cube' ? 2.3 : 1.85;
      return {
        ...base,
        preset,
        title: preset === 'cube' ? "Hình lập phương ABCD.A'B'C'D'" : "Hình hộp chữ nhật ABCD.A'B'C'D'",
        points: [
          { id: 'A', label: 'A', x: -lx, y: -ly, z: 0 },
          { id: 'B', label: 'B', x: lx, y: -ly, z: 0 },
          { id: 'C', label: 'C', x: lx, y: ly, z: 0 },
          { id: 'D', label: 'D', x: -lx, y: ly, z: 0 },
          { id: 'A1', label: "A'", x: -lx, y: -ly, z: lz },
          { id: 'B1', label: "B'", x: lx, y: -ly, z: lz },
          { id: 'C1', label: "C'", x: lx, y: ly, z: lz },
          { id: 'D1', label: "D'", x: -lx, y: ly, z: lz },
        ],
        edges: [
          { from: 'A', to: 'B', style: 'auto' },
          { from: 'B', to: 'C', style: 'auto' },
          { from: 'C', to: 'D', style: 'auto' },
          { from: 'D', to: 'A', style: 'auto' },
          { from: 'A1', to: 'B1', style: 'auto' },
          { from: 'B1', to: 'C1', style: 'auto' },
          { from: 'C1', to: 'D1', style: 'auto' },
          { from: 'D1', to: 'A1', style: 'auto' },
          { from: 'A', to: 'A1', style: 'auto' },
          { from: 'B', to: 'B1', style: 'auto' },
          { from: 'C', to: 'C1', style: 'auto' },
          { from: 'D', to: 'D1', style: 'auto' },
        ],
        faces: [
          { vertices: ['A', 'D', 'C', 'B'] },
          { vertices: ['A1', 'B1', 'C1', 'D1'] },
          { vertices: ['A', 'B', 'B1', 'A1'] },
          { vertices: ['B', 'C', 'C1', 'B1'] },
          { vertices: ['C', 'D', 'D1', 'C1'] },
          { vertices: ['D', 'A', 'A1', 'D1'] },
        ],
      };
    }

    case 'cone': {
      return {
        ...base,
        preset,
        title: 'Hình nón đỉnh S tâm O',
        points: [
          { id: 'O', label: 'O', x: 0, y: 0, z: 0, color: '#64748b' },
          { id: 'S', label: 'S', x: 0, y: 0, z: 2.6 },
          { id: 'A', label: 'A', x: 1.45, y: 0, z: 0 },
        ],
        edges: [
          { from: 'S', to: 'O', style: 'dashed', color: '#dc2626', width: 1.6 },
          { from: 'O', to: 'A', style: 'dashed', color: '#2563eb', width: 1.5 },
        ],
        faces: [],
        circles: [{ center: [0, 0, 0], radius: 1.45, normal: [0, 0, 1] }],
        rightAngles: [{ vertex: 'O', a: 'S', b: 'A' }],
      };
    }

    case 'cylinder': {
      return {
        ...base,
        preset,
        title: "Hình trụ tâm O, O'",
        points: [
          { id: 'O', label: 'O', x: 0, y: 0, z: 0, color: '#64748b' },
          { id: 'O1', label: "O'", x: 0, y: 0, z: 2.35, color: '#64748b' },
          { id: 'A', label: 'A', x: 1.35, y: 0, z: 0 },
        ],
        edges: [
          { from: 'O', to: 'O1', style: 'dashed', color: '#dc2626', width: 1.5 },
          { from: 'O', to: 'A', style: 'dashed', color: '#2563eb', width: 1.5 },
        ],
        faces: [],
        circles: [
          { center: [0, 0, 0], radius: 1.35, normal: [0, 0, 1] },
          { center: [0, 0, 2.35], radius: 1.35, normal: [0, 0, 1] },
        ],
      };
    }

    case 'sphere': {
      return {
        ...base,
        preset,
        title: 'Mặt cầu (S) tâm I, bán kính R',
        points: [
          { id: 'I', label: 'I', x: 0, y: 0, z: 1.2, color: '#dc2626' },
          { id: 'M', label: 'M', x: 1.4, y: 0.5, z: 1.7, color: '#2563eb' },
        ],
        edges: [{ from: 'I', to: 'M', style: 'dashed', color: '#2563eb', width: 1.6 }],
        faces: [],
        spheres: [{ center: [0, 0, 1.2], radius: 1.55, label: 'I' }],
      };
    }

    case 'oxyz': {
      return {
        ...base,
        yaw: -0.68,
        pitch: 0.34,
        preset,
        showAxes: true,
        title: 'Hệ trục tọa độ Oxyz',
        points: [
          { id: 'A', label: 'A(2; 1; 2)', x: 2, y: 1, z: 2, color: '#dc2626', showProjections: true },
          { id: 'B', label: 'B(0; 2; 1)', x: 0, y: 2, z: 1, color: '#2563eb', showProjections: true },
        ],
        edges: [{ from: 'A', to: 'B', style: 'solid', color: '#7c3aed', width: 2.2, arrow: true }],
        faces: [],
      };
    }
  }
}

interface Projected {
  sx: number;
  sy: number;
  depth: number; // larger = closer to viewer
  cam: Vec3;
}

const CAM_DIST = 14 / 0.65; // exact camera Z distance matching persp = 14 / (14 - cam.z * 0.65)

function sub3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Exact Möller–Trumbore ray-triangle occlusion test in camera space.
 * Ray shoots from camera eye E = (0, 0, CAM_DIST) toward sample point X (u = 1).
 * Returns true if any solid hull triangle intersects strictly between E and X (0 < u < 1 - eps).
 */
function isCamPointOccluded(pt: Vec3, hullTriangles: [Vec3, Vec3, Vec3][]): boolean {
  const eye: Vec3 = { x: 0, y: 0, z: CAM_DIST };
  const dir = sub3(pt, eye);

  for (let i = 0; i < hullTriangles.length; i++) {
    const [v0, v1, v2] = hullTriangles[i];
    const e1 = sub3(v1, v0);
    const e2 = sub3(v2, v0);
    const h = cross3(dir, e2);
    const a = dot3(e1, h);
    if (Math.abs(a) < 1e-8) continue;

    const f = 1 / a;
    const s = sub3(eye, v0);
    const b1 = f * dot3(s, h);
    if (b1 < -1e-4 || b1 > 1 + 1e-4) continue;

    const q = cross3(s, e1);
    const b2 = f * dot3(dir, q);
    if (b2 < -1e-4 || b1 + b2 > 1 + 1e-4) continue;

    const u = f * dot3(e2, q);
    if (u > 1e-4 && u < 1 - 2e-4) {
      return true;
    }
  }
  return false;
}

function rotatePoint(p: Vec3, yaw: number, pitch: number, centerZ: number): Vec3 {
  const cz = p.z - centerZ;
  // Right-handed 3D camera rotation: yaw around +Z, then pitch looking down from -Y toward +Y.
  // Front points (-ry) project lower on screen (-vy) and closer to camera (+vz).
  // Back points (+ry) project higher on screen (+vy) and farther from camera (-vz).
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const rx = p.x * cy - p.y * sy;
  const ry = p.x * sy + p.y * cy;
  const rz = cz;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const vx = rx;
  const vy = ry * sp + rz * cp;  // screen up
  const vz = -ry * cp + rz * sp; // depth toward camera (+vz = closer)
  return { x: vx, y: vy, z: vz };
}

export function renderGeometry3D(
  ctx: CanvasRenderingContext2D,
  data: Geometry3DData,
  width: number,
  height: number
): void {
  const isDark = Boolean(data.darkBg);
  const fg = isDark ? '#f1f5f9' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#64748b';
  const bg = isDark ? '#0f172a' : '#ffffff';

  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Compute centroid Z for centered rotation
  let minZ = 0;
  let maxZ = 2;
  const scaledPoints: Geometry3DPoint[] = data.points.map((pt) => {
    const z = pt.z * (data.heightScale || 1);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    return { ...pt, z };
  });
  const centerZ = data.showAxes ? 0.6 : (minZ + maxZ) * 0.45;
  const scale = Math.min(width, height) * 0.21 * (data.zoom || 1);
  const cx = width * 0.5;
  const cy = height * 0.54;

  const project = (p: Vec3): Projected => {
    const cam = rotatePoint(p, data.yaw, data.pitch, centerZ);
    const persp = 14 / (14 - cam.z * 0.65);
    return {
      sx: cx + cam.x * scale * persp,
      sy: cy - cam.y * scale * persp,
      depth: cam.z,
      cam,
    };
  };

  const ptMap = new Map<string, { pt: Geometry3DPoint; proj: Projected }>();
  for (const pt of scaledPoints) {
    ptMap.set(pt.id, { pt, proj: project({ x: pt.x, y: pt.y, z: pt.z }) });
  }

  // 1. Optional Oxyz Axes + (Oxy) grid
  if (data.showAxes) {
    const axisLen = 3.2;
    const gridMax = 3;
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.32)';
    ctx.lineWidth = 1;
    for (let i = -gridMax; i <= gridMax; i++) {
      const a1 = project({ x: i, y: -gridMax, z: 0 });
      const b1 = project({ x: i, y: gridMax, z: 0 });
      ctx.beginPath();
      ctx.moveTo(a1.sx, a1.sy);
      ctx.lineTo(b1.sx, b1.sy);
      ctx.stroke();

      const a2 = project({ x: -gridMax, y: i, z: 0 });
      const b2 = project({ x: gridMax, y: i, z: 0 });
      ctx.beginPath();
      ctx.moveTo(a2.sx, a2.sy);
      ctx.lineTo(b2.sx, b2.sy);
      ctx.stroke();
    }

    const drawAxis = (end: Vec3, neg: Vec3, label: string, color: string) => {
      const p0 = project({ x: 0, y: 0, z: 0 });
      const p1 = project(end);
      const pn = project(neg);

      // Negative axis dashed
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(pn.sx, pn.sy);
      ctx.stroke();
      ctx.restore();

      // Positive axis solid + arrow
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();

      const ang = Math.atan2(p1.sy - p0.sy, p1.sx - p0.sx);
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p1.sx - 10 * Math.cos(ang - 0.35), p1.sy - 10 * Math.sin(ang - 0.35));
      ctx.lineTo(p1.sx - 10 * Math.cos(ang + 0.35), p1.sy - 10 * Math.sin(ang + 0.35));
      ctx.closePath();
      ctx.fill();

      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(label, p1.sx + 7, p1.sy + 4);
    };

    drawAxis({ x: axisLen, y: 0, z: 0 }, { x: -1.8, y: 0, z: 0 }, 'x', '#ef4444');
    drawAxis({ x: 0, y: axisLen, z: 0 }, { x: 0, y: -1.8, z: 0 }, 'y', '#10b981');
    drawAxis({ x: 0, y: 0, z: axisLen }, { x: 0, y: 0, z: -1.2 }, 'z', '#3b82f6');

    const orig = project({ x: 0, y: 0, z: 0 });
    ctx.fillStyle = fg;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('O', orig.sx - 14, orig.sy + 14);
  }

  // 2. Compute face visibility (winding-independent outward normal test against polyhedron centroid!)
  const solidVertSet = new Set<string>();
  for (const face of data.faces) {
    if (!face.fill) face.vertices.forEach((id) => solidVertSet.add(id));
  }
  const polyCentroid: Vec3 = { x: 0, y: 0, z: 0 };
  let solidVertCount = 0;
  solidVertSet.forEach((id) => {
    const cam = ptMap.get(id)?.proj.cam;
    if (cam) {
      polyCentroid.x += cam.x;
      polyCentroid.y += cam.y;
      polyCentroid.z += cam.z;
      solidVertCount++;
    }
  });
  if (solidVertCount > 0) {
    polyCentroid.x /= solidVertCount;
    polyCentroid.y /= solidVertCount;
    polyCentroid.z /= solidVertCount;
  }

  const faceVisible: boolean[] = [];
  for (const face of data.faces) {
    const verts = face.vertices.map((id) => ptMap.get(id)?.proj).filter(Boolean) as Projected[];
    if (verts.length < 3) {
      faceVisible.push(true);
      continue;
    }
    const v0 = verts[0].cam;
    const v1 = verts[1].cam;
    const v2 = verts[2].cam;
    let nVec = cross3(sub3(v1, v0), sub3(v2, v0));
    // Auto-orient normal outward away from polyhedron centroid so CW/CCW vertex order never breaks culling!
    if (solidVertCount >= 4 && !face.fill) {
      const fCenter: Vec3 = { x: 0, y: 0, z: 0 };
      for (const v of verts) {
        fCenter.x += v.cam.x;
        fCenter.y += v.cam.y;
        fCenter.z += v.cam.z;
      }
      fCenter.x /= verts.length;
      fCenter.y /= verts.length;
      fCenter.z /= verts.length;
      if (dot3(nVec, sub3(fCenter, polyCentroid)) < 0) {
        nVec = { x: -nVec.x, y: -nVec.y, z: -nVec.z };
      }
    }
    const toEye = sub3({ x: 0, y: 0, z: CAM_DIST }, v0);
    faceVisible.push(dot3(nVec, toEye) > 0);
  }

  // Subtle translucent fill for front-facing faces
  for (let i = 0; i < data.faces.length; i++) {
    const face = data.faces[i];
    const verts = face.vertices.map((id) => ptMap.get(id)?.proj).filter(Boolean) as Projected[];
    if (verts.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(verts[0].sx, verts[0].sy);
    for (let k = 1; k < verts.length; k++) ctx.lineTo(verts[k].sx, verts[k].sy);
    ctx.closePath();
    ctx.fillStyle =
      face.fill ??
      (faceVisible[i]
        ? isDark
          ? 'rgba(56, 189, 248, 0.08)'
          : 'rgba(37, 99, 235, 0.055)'
        : 'rgba(148, 163, 184, 0.02)');
    ctx.fill();
  }

  // Map edge key -> whether at least one adjacent face is front-facing
  const edgeKey = (a: string, b: string) => (a < b ? `${a}__${b}` : `${b}__${a}`);
  const edgeFaceInfo = new Map<string, { visibleCount: number; totalCount: number }>();
  // Build triangulated solid hull in camera space for exact 3D ray-triangle occlusion of ANY edge (including interior segments like MN!)
  const hullTriangles: [Vec3, Vec3, Vec3][] = [];

  data.faces.forEach((face: Geometry3DFace, fi: number) => {
    const n = face.vertices.length;
    for (let i = 0; i < n; i++) {
      const key = edgeKey(face.vertices[i], face.vertices[(i + 1) % n]);
      const info = edgeFaceInfo.get(key) ?? { visibleCount: 0, totalCount: 0 };
      info.totalCount += 1;
      if (faceVisible[fi]) info.visibleCount += 1;
      edgeFaceInfo.set(key, info);
    }

    // Only solid hull faces (without custom translucent section fill) occlude edges behind them
    if (!face.fill && n >= 3) {
      const camVerts = face.vertices.map((id) => ptMap.get(id)?.proj.cam).filter(Boolean) as Vec3[];
      for (let i = 1; i < camVerts.length - 1; i++) {
        hullTriangles.push([camVerts[0], camVerts[i], camVerts[i + 1]]);
      }
    }
  });

  // 3. Render 3D Circles (for cone, cylinder) + silhouette generatrices
  if (data.circles && data.circles.length > 0) {
    const segs = 72;
    const sampledCircles: Projected[][] = [];

    for (const circ of data.circles) {
      const [cx0, cy0, cz0] = circ.center;
      const czScaled = cz0 * (data.heightScale || 1);
      const pts: Projected[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        const p = project({
          x: cx0 + circ.radius * Math.cos(t),
          y: cy0 + circ.radius * Math.sin(t),
          z: czScaled,
        });
        pts.push(p);
      }
      sampledCircles.push(pts);

      // Determine whether this circle is the top cap (visible) or bottom base (half hidden)
      const isTopBase = data.circles.length === 2 && cz0 > 0.1 && data.pitch > -0.05;
      const centerProj = project({ x: cx0, y: cy0, z: czScaled });

      for (let i = 0; i < segs; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const avgDepth = (a.depth + b.depth) / 2;
        const hidden = data.autoHiddenLines && !isTopBase && avgDepth < centerProj.depth - 0.02;
        ctx.save();
        ctx.strokeStyle = circ.color ?? fg;
        ctx.lineWidth = hidden ? 1.6 : 2.2;
        if (hidden) ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Draw outer tangent generatrices for cone / cylinder
    if (data.preset === 'cone' && sampledCircles.length === 1) {
      const apex = ptMap.get('S')?.proj;
      if (apex) {
        const pts = sampledCircles[0];
        let leftPt = pts[0];
        let rightPt = pts[0];
        for (const p of pts) {
          if (p.sx < leftPt.sx) leftPt = p;
          if (p.sx > rightPt.sx) rightPt = p;
        }
        ctx.strokeStyle = fg;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(apex.sx, apex.sy);
        ctx.lineTo(leftPt.sx, leftPt.sy);
        ctx.moveTo(apex.sx, apex.sy);
        ctx.lineTo(rightPt.sx, rightPt.sy);
        ctx.stroke();
      }
    } else if (data.preset === 'cylinder' && sampledCircles.length === 2) {
      const bot = sampledCircles[0];
      const top = sampledCircles[1];
      let leftIdx = 0;
      let rightIdx = 0;
      for (let i = 0; i < bot.length; i++) {
        if (bot[i].sx < bot[leftIdx].sx) leftIdx = i;
        if (bot[i].sx > bot[rightIdx].sx) rightIdx = i;
      }
      ctx.strokeStyle = fg;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(bot[leftIdx].sx, bot[leftIdx].sy);
      ctx.lineTo(top[leftIdx].sx, top[leftIdx].sy);
      ctx.moveTo(bot[rightIdx].sx, bot[rightIdx].sy);
      ctx.lineTo(top[rightIdx].sx, top[rightIdx].sy);
      ctx.stroke();
    }
  }

  // 4. Render Spheres
  if (data.spheres && data.spheres.length > 0) {
    for (const sp of data.spheres) {
      const [sx0, sy0, sz0] = sp.center;
      const cProj = project({ x: sx0, y: sy0, z: sz0 * (data.heightScale || 1) });
      const edgeProj = project({ x: sx0 + sp.radius, y: sy0, z: sz0 * (data.heightScale || 1) });
      const rPx = Math.max(
        20,
        Math.hypot(edgeProj.sx - cProj.sx, edgeProj.sy - cProj.sy) * 1.02,
        sp.radius * scale
      );

      // Soft sphere shading
      const grad = ctx.createRadialGradient(
        cProj.sx - rPx * 0.3,
        cProj.sy - rPx * 0.3,
        rPx * 0.1,
        cProj.sx,
        cProj.sy,
        rPx
      );
      grad.addColorStop(0, isDark ? 'rgba(96,165,250,0.22)' : 'rgba(59,130,246,0.14)');
      grad.addColorStop(1, isDark ? 'rgba(30,58,138,0.06)' : 'rgba(37,99,235,0.03)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cProj.sx, cProj.sy, rPx, 0, Math.PI * 2);
      ctx.fill();

      // Outer contour
      ctx.strokeStyle = sp.color ?? fg;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cProj.sx, cProj.sy, rPx, 0, Math.PI * 2);
      ctx.stroke();

      // Equator ellipse (front solid, back dashed)
      const segs = 64;
      for (let i = 0; i < segs; i++) {
        const t1 = (i / segs) * Math.PI * 2;
        const t2 = ((i + 1) / segs) * Math.PI * 2;
        const p1 = project({
          x: sx0 + sp.radius * Math.cos(t1),
          y: sy0 + sp.radius * Math.sin(t1),
          z: sz0 * (data.heightScale || 1),
        });
        const p2 = project({
          x: sx0 + sp.radius * Math.cos(t2),
          y: sy0 + sp.radius * Math.sin(t2),
          z: sz0 * (data.heightScale || 1),
        });
        const back = (p1.depth + p2.depth) / 2 < cProj.depth;
        ctx.save();
        ctx.strokeStyle = sp.color ?? muted;
        ctx.lineWidth = back ? 1.3 : 1.8;
        if (back && data.autoHiddenLines) ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        ctx.lineTo(p2.sx, p2.sy);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 5. Point coordinate projections in Oxyz
  for (const pt of scaledPoints) {
    if (!pt.showProjections) continue;
    const p = project({ x: pt.x, y: pt.y, z: pt.z });
    const pxy = project({ x: pt.x, y: pt.y, z: 0 });
    const px = project({ x: pt.x, y: 0, z: 0 });
    const py = project({ x: 0, y: pt.y, z: 0 });
    const pz = project({ x: 0, y: 0, z: pt.z });

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = pt.color ? `${pt.color}99` : muted;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(pxy.sx, pxy.sy);
    ctx.moveTo(pxy.sx, pxy.sy);
    ctx.lineTo(px.sx, px.sy);
    ctx.moveTo(pxy.sx, pxy.sy);
    ctx.lineTo(py.sx, py.sy);
    ctx.moveTo(p.sx, p.sy);
    ctx.lineTo(pz.sx, pz.sy);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Edges (with exact 3D Ray-Triangle Occlusion for both hull edges AND interior/auxiliary segments!)
  const projectCam = (cam: Vec3) => {
    const persp = 14 / (14 - cam.z * 0.65);
    return {
      sx: cx + cam.x * scale * persp,
      sy: cy - cam.y * scale * persp,
    };
  };

  for (const edge of data.edges as Geometry3DEdge[]) {
    const a = ptMap.get(edge.from);
    const b = ptMap.get(edge.to);
    if (!a || !b) continue;

    const strokeColor = edge.color ?? fg;

    // Explicit forced solid or forced dashed (or auto hidden lines turned off)
    if (edge.style === 'dashed' || edge.style === 'solid' || !data.autoHiddenLines) {
      const isDashed = edge.style === 'dashed';
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = edge.width ?? (isDashed ? 1.65 : 2.3);
      if (isDashed) ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(a.proj.sx, a.proj.sy);
      ctx.lineTo(b.proj.sx, b.proj.sy);
      ctx.stroke();
      ctx.restore();
    } else {
      // Automatic 3D occlusion mode:
      const info = edgeFaceInfo.get(edgeKey(edge.from, edge.to));
      if (info && info.totalCount > 0 && hullTriangles.length > 0) {
        // Polyhedron boundary edge: hidden if both adjacent faces are back-facing OR midpoint is occluded by another face
        const midCam: Vec3 = {
          x: (a.proj.cam.x + b.proj.cam.x) * 0.5,
          y: (a.proj.cam.y + b.proj.cam.y) * 0.5,
          z: (a.proj.cam.z + b.proj.cam.z) * 0.5,
        };
        const isDashed = info.visibleCount === 0 || isCamPointOccluded(midCam, hullTriangles);
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = edge.width ?? (isDashed ? 1.65 : 2.3);
        if (isDashed) ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(a.proj.sx, a.proj.sy);
        ctx.lineTo(b.proj.sx, b.proj.sy);
        ctx.stroke();
        ctx.restore();
      } else if (hullTriangles.length > 0) {
        // Interior / auxiliary / cross-section segment (e.g., MN, diagonals, medians, altitudes):
        // Subdivide along segment in 3D camera space & test exact ray-triangle occlusion per sub-segment!
        const SUBS = 24;
        const hiddenFlags: boolean[] = [];
        for (let k = 0; k < SUBS; k++) {
          const t = (k + 0.5) / SUBS;
          const sampleCam: Vec3 = {
            x: a.proj.cam.x + (b.proj.cam.x - a.proj.cam.x) * t,
            y: a.proj.cam.y + (b.proj.cam.y - a.proj.cam.y) * t,
            z: a.proj.cam.z + (b.proj.cam.z - a.proj.cam.z) * t,
          };
          hiddenFlags.push(isCamPointOccluded(sampleCam, hullTriangles));
        }

        // Merge contiguous runs of identical visibility so dash pattern stays smooth & crisp
        let runStart = 0;
        while (runStart < SUBS) {
          const isHidden = hiddenFlags[runStart];
          let runEnd = runStart + 1;
          while (runEnd < SUBS && hiddenFlags[runEnd] === isHidden) {
            runEnd++;
          }
          const t0 = runStart / SUBS;
          const t1 = runEnd / SUBS;
          const p0 = projectCam({
            x: a.proj.cam.x + (b.proj.cam.x - a.proj.cam.x) * t0,
            y: a.proj.cam.y + (b.proj.cam.y - a.proj.cam.y) * t0,
            z: a.proj.cam.z + (b.proj.cam.z - a.proj.cam.z) * t0,
          });
          const p1 = projectCam({
            x: a.proj.cam.x + (b.proj.cam.x - a.proj.cam.x) * t1,
            y: a.proj.cam.y + (b.proj.cam.y - a.proj.cam.y) * t1,
            z: a.proj.cam.z + (b.proj.cam.z - a.proj.cam.z) * t1,
          });
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = edge.width ?? (isHidden ? 1.65 : 2.2);
          if (isHidden) ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
          ctx.restore();
          runStart = runEnd;
        }
      } else {
        // No solid hull (e.g. pure Oxyz axes)
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = edge.width ?? 2.2;
        ctx.beginPath();
        ctx.moveTo(a.proj.sx, a.proj.sy);
        ctx.lineTo(b.proj.sx, b.proj.sy);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (edge.arrow) {
      ctx.save();
      const ang = Math.atan2(b.proj.sy - a.proj.sy, b.proj.sx - a.proj.sx);
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(b.proj.sx, b.proj.sy);
      ctx.lineTo(b.proj.sx - 11 * Math.cos(ang - 0.32), b.proj.sy - 11 * Math.sin(ang - 0.32));
      ctx.lineTo(b.proj.sx - 11 * Math.cos(ang + 0.32), b.proj.sy - 11 * Math.sin(ang + 0.32));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 7. Right-angle markers (⊥)
  if (data.rightAngles) {
    for (const ra of data.rightAngles) {
      const v = ptMap.get(ra.vertex)?.pt;
      const pa = ptMap.get(ra.a)?.pt;
      const pb = ptMap.get(ra.b)?.pt;
      if (!v || !pa || !pb) continue;
      const norm = (dx: number, dy: number, dz: number): Vec3 => {
        const len = Math.hypot(dx, dy, dz) || 1;
        return { x: dx / len, y: dy / len, z: dz / len };
      };
      const u1 = norm(pa.x - v.x, pa.y - v.y, pa.z - v.z);
      const u2 = norm(pb.x - v.x, pb.y - v.y, pb.z - v.z);
      const sz = 0.24;
      const p1 = project({ x: v.x + u1.x * sz, y: v.y + u1.y * sz, z: v.z + u1.z * sz });
      const p2 = project({
        x: v.x + (u1.x + u2.x) * sz,
        y: v.y + (u1.y + u2.y) * sz,
        z: v.z + (u1.z + u2.z) * sz,
      });
      const p3 = project({ x: v.x + u2.x * sz, y: v.y + u2.y * sz, z: v.z + u2.z * sz });
      ctx.save();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 8. Vertices & Labels
  if (data.showLabels) {
    let avgX = 0;
    let avgY = 0;
    let count = 0;
    ptMap.forEach(({ proj }) => {
      avgX += proj.sx;
      avgY += proj.sy;
      count++;
    });
    if (count > 0) {
      avgX /= count;
      avgY /= count;
    }

    ptMap.forEach(({ pt, proj }) => {
      ctx.fillStyle = pt.color ?? '#2563eb';
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, 3.6, 0, Math.PI * 2);
      ctx.fill();

      const dx = proj.sx - avgX;
      const dy = proj.sy - avgY;
      const len = Math.hypot(dx, dy) || 1;
      const ox = (dx / len) * 14;
      const oy = (dy / len) * 14;

      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = pt.color ?? fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pt.label, proj.sx + ox, proj.sy + oy);
    });
  }

  // Title watermark (subtle)
  if (data.title) {
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(data.title, 12, 10);
  }

  ctx.restore();
}

export function geometry3DToDataURL(data: Geometry3DData, width = 560, height = 440): string {
  const canvas = document.createElement('canvas');
  const dpr = 2;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  renderGeometry3D(ctx, data, width, height);
  return canvas.toDataURL('image/png');
}
