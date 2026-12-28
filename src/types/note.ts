export type PaperTemplateId =
  | 'blank'
  | 'ruled-vn'
  | 'ruled-minimal'
  | 'grid-5mm'
  | 'grid-primary'
  | 'grid-large'
  | 'dot-grid'
  | 'oxy'
  | 'isometric'
  | 'graph-tech'
  | 'chalkboard-green'
  | 'blackboard-dark'
  | 'cream-ruled'
  | 'cream-blank'
  | 'cornell'
  | 'exam-draft'
  | 'dark-grid';

export type ToolType =
  | 'pen'
  | 'fineliner'
  | 'chalk'
  | 'highlighter'
  | 'laser'
  | 'eraser-stroke'
  | 'eraser-area'
  | 'lasso'
  | 'hand'
  | 'text'
  | 'line'
  | 'dashed-line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'axes2d';

export interface StrokePoint {
  x: number;
  y: number;
  p: number; // pressure 0.1..1
  t?: number;
}

export interface Stroke {
  id: string;
  tool: 'pen' | 'fineliner' | 'chalk' | 'highlighter' | 'line' | 'dashed-line' | 'arrow' | 'rect' | 'ellipse' | 'triangle' | 'axes2d';
  color: string;
  size: number;
  opacity: number;
  points: StrokePoint[];
}

export interface Geometry3DPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  color?: string;
  showProjections?: boolean; // Oxyz dashed guide lines
}

export interface Geometry3DEdge {
  from: string;
  to: string;
  style?: 'auto' | 'solid' | 'dashed';
  color?: string;
  width?: number;
  arrow?: boolean;
}

export interface Geometry3DFace {
  vertices: string[];
  fill?: string;
}

export interface Geometry3DSphere {
  center: [number, number, number];
  radius: number;
  label?: string;
  color?: string;
}

export interface Geometry3DCircle {
  center: [number, number, number];
  radius: number;
  normal: [number, number, number];
  color?: string;
}

export interface Geometry3DRightAngle {
  vertex: string;
  a: string;
  b: string;
}

export type Geometry3DPreset =
  | 'pyramid-tri'
  | 'pyramid-tri-perp'
  | 'pyramid-quad'
  | 'pyramid-quad-perp'
  | 'prism-tri'
  | 'prism-oblique'
  | 'cube'
  | 'box'
  | 'cone'
  | 'cylinder'
  | 'sphere'
  | 'oxyz';

export interface Geometry3DData {
  preset: Geometry3DPreset;
  title: string;
  yaw: number;   // radians
  pitch: number; // radians
  zoom: number;
  heightScale: number;
  showAxes: boolean;
  showLabels: boolean;
  autoHiddenLines: boolean;
  darkBg?: boolean;
  points: Geometry3DPoint[];
  edges: Geometry3DEdge[];
  faces: Geometry3DFace[];
  spheres?: Geometry3DSphere[];
  circles?: Geometry3DCircle[];
  rightAngles?: Geometry3DRightAngle[];
  sourcePrompt?: string;
}

export interface GraphFunctionItem {
  id: string;
  expr: string;
  color: string;
  visible: boolean;
  label?: string;
}

export interface GraphData {
  functions: GraphFunctionItem[];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  showGrid: boolean;
  showExtrema: boolean;
  showAsymptotes: boolean;
  integral?: {
    enabled: boolean;
    fnIndex: number;
    a: number;
    b: number;
  };
  darkBg?: boolean;
}

export interface VariationColumn {
  x: string;
  yPrime: string;      // '+', '-', '0', '||', ''
  yValue: string;      // top/bottom/mid value
  yPos: 'top' | 'mid' | 'bottom' | 'split';
  yRightValue?: string; // for vertical asymptote split (left / right limit)
  yRightPos?: 'top' | 'bottom';
}

export interface VariationTableData {
  title: string;
  xLabel: string;
  yPrimeLabel: string;
  yLabel: string;
  showYRow: boolean;
  columns: VariationColumn[];
  darkBg?: boolean;
}

export type CanvasObjectType = 'image' | 'text' | 'geometry3d' | 'graph' | 'variation';

export interface CanvasObject {
  id: string;
  type: CanvasObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  // Type-specific payloads:
  src?: string;           // dataURL for image / rendered preview
  caption?: string;
  text?: string;          // plain or LaTeX ($...$)
  fontSize?: number;
  textColor?: string;
  bgColor?: string;
  geometry3d?: Geometry3DData;
  graph?: GraphData;
  variation?: VariationTableData;
}

export interface Page {
  id: string;
  title: string;
  template: PaperTemplateId;
  width: number;   // logical canvas width (default 1400)
  height: number;  // logical canvas height (default 1980 - A4 portrait ratio)
  strokes: Stroke[];
  objects: CanvasObject[];
  backgroundImage?: string; // optional PDF page snapshot as background
  updatedAt: number;
}

export interface Notebook {
  id: string;
  title: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  pages: Page[];
  activePageId: string;
  pdfFileId?: string;
  pdfFileName?: string;
  docStrokes?: Record<number, Stroke[]>;
}

export interface StoredPdfFile {
  id: string;
  name: string;
  data: ArrayBuffer;
  updatedAt: number;
}

export interface PinoteBackupBundle {
  format: 'pinote-backup-v1';
  exportedAt: number;
  notebooks: Notebook[];
}

export interface AppSettings {
  theme: 'light' | 'dark';
  palmRejection: boolean;
  pressureSensitivity: boolean;
  showRuler: boolean;
}
