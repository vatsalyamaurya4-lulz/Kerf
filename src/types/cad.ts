export interface Point {
  x: number; // in mm
  y: number; // in mm
}

export type ToolType = 'select' | 'pan' | 'pen' | 'line' | 'rectangle' | 'circle';

export type LaserOperation = 'cut' | 'score' | 'engrave';

export interface BaseShape {
  id: string;
  name: string;
  operation: LaserOperation;
  visible: boolean;
  locked?: boolean;
}

export interface LineShape extends BaseShape {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RectShape extends BaseShape {
  type: 'rectangle';
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadius: number;
}

export interface CircleShape extends BaseShape {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface PenShape extends BaseShape {
  type: 'pen';
  points: Point[];
  closed: boolean;
}

export interface PolygonShape extends BaseShape {
  type: 'polygon';
  points: Point[];
  closed: boolean;
}

export type Shape = LineShape | RectShape | CircleShape | PenShape | PolygonShape;

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface SheetConfig {
  width: number; // mm
  height: number; // mm
  gridStep: number; // mm (1, 5, 10)
  presetName: string;
}

export interface SnapSettings {
  snapToGrid: boolean;
  snapToPoints: boolean;
  gridStep: number;
}

export interface SnapResult {
  point: Point;
  kind: 'none' | 'grid' | 'endpoint' | 'midpoint' | 'center' | 'start';
  label?: string;
}

export type MeasurementKind =
  | 'width'
  | 'height'
  | 'length'
  | 'diameter'
  | 'radius'
  | 'edge'
  | 'perimeter';

export interface MeasurementItem {
  id: string;
  shapeId: string;
  shapeName: string;
  kind: MeasurementKind;
  edgeIndex?: number;
  valueMm: number;
  label: string; // e.g., "60.0 mm" or "Ø 24.0 mm"
  shortLabel: string; // e.g., "W 60.0"
  /** Start and end of the dimension line in mm */
  p1: Point;
  p2: Point;
  /** Anchor point where the text label sits in mm */
  labelPos: Point;
  /** Extension line origin points on the geometry */
  ext1?: Point;
  ext2?: Point;
  editable: boolean;
}

export type ExportFormat = 'svg' | 'dxf';

export interface ExportSvgOptions {
  filename: string;
  scope: 'sheet' | 'selection';
  strokeWidthMm: number;
  marginMm: number;
  measurementMode: 'none' | 'selected' | 'all';
  includeSheetBorder: boolean;
  precision: 1 | 2;
}

export interface VDesignLabDesktopBridge {
  isDesktop: boolean;
  platform: string;
  version: string;
  saveFile: (content: string, defaultFilename: string, extension: ExportFormat) => Promise<{ canceled: boolean; filePath?: string }>;
  onMenuExport: (callback: (format?: ExportFormat) => void) => () => void;
}

declare global {
  interface Window {
    vdesignlabDesktop?: VDesignLabDesktopBridge;
  }
}

export const LASER_OPERATION_META: Record<
  LaserOperation,
  { label: string; color: string; strokeDash?: string; description: string }
> = {
  cut: {
    label: 'Cut',
    color: '#DC2626',
    description: 'Through-cut vector path',
  },
  score: {
    label: 'Score',
    color: '#2563EB',
    description: 'Light vector crease / mark',
  },
  engrave: {
    label: 'Engrave',
    color: '#0F172A',
    description: 'Surface etch / raster path',
  },
};

export const SHEET_PRESETS: Array<{ name: string; width: number; height: number }> = [
  { name: 'Desktop K40 (300 × 200 mm)', width: 300, height: 200 },
  { name: 'Compact Bed (400 × 300 mm)', width: 400, height: 300 },
  { name: 'Standard 60W (600 × 400 mm)', width: 600, height: 400 },
  { name: 'Production Bed (900 × 600 mm)', width: 900, height: 600 },
  { name: 'A4 Sheet (297 × 210 mm)', width: 297, height: 210 },
];
