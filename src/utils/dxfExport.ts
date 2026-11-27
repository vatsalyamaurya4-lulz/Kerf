import {
  ExportSvgOptions,
  LaserOperation,
  MeasurementItem,
  Shape,
  SheetConfig,
} from '../types/cad';
import { getCombinedBounds, getShapeMeasurements, roundMm } from './geometry';

const LAYER_BY_OP: Record<LaserOperation, { name: string; aciColor: number }> = {
  cut: { name: 'LASER_CUT', aciColor: 1 }, // AutoCAD Red
  score: { name: 'LASER_SCORE', aciColor: 5 }, // AutoCAD Blue
  engrave: { name: 'LASER_ENGRAVE', aciColor: 7 }, // AutoCAD White/Black
};

const MEASUREMENTS_LAYER = { name: 'MEASUREMENTS_MM', aciColor: 8 };
const SHEET_LAYER = { name: 'SHEET_BOUNDS', aciColor: 9 };

function fmt(val: number, precision: 1 | 2): string {
  return roundMm(val, precision).toFixed(precision);
}

function pair(code: number, value: string | number): string {
  return `${code}\n${value}`;
}

function buildDxfLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  layer: string,
  linetype = 'CONTINUOUS',
  precision: 1 | 2 = 2
): string[] {
  return [
    pair(0, 'LINE'),
    pair(8, layer),
    pair(6, linetype),
    pair(10, fmt(x1, precision)),
    pair(20, fmt(y1, precision)),
    pair(30, '0.0'),
    pair(11, fmt(x2, precision)),
    pair(21, fmt(y2, precision)),
    pair(31, '0.0'),
  ];
}

function buildDxfCircle(
  cx: number,
  cy: number,
  r: number,
  layer: string,
  precision: 1 | 2 = 2
): string[] {
  return [
    pair(0, 'CIRCLE'),
    pair(8, layer),
    pair(10, fmt(cx, precision)),
    pair(20, fmt(cy, precision)),
    pair(30, '0.0'),
    pair(40, fmt(r, precision)),
  ];
}

function buildDxfArc(
  cx: number,
  cy: number,
  r: number,
  startAngleDeg: number,
  endAngleDeg: number,
  layer: string,
  precision: 1 | 2 = 2
): string[] {
  return [
    pair(0, 'ARC'),
    pair(8, layer),
    pair(10, fmt(cx, precision)),
    pair(20, fmt(cy, precision)),
    pair(30, '0.0'),
    pair(40, fmt(r, precision)),
    pair(50, fmt(startAngleDeg, precision)),
    pair(51, fmt(endAngleDeg, precision)),
  ];
}

/** AutoCAD R12 universal POLYLINE + VERTEX + SEQEND (100% compatible with LightBurn, RDWorks, AutoCAD, Fusion 360) */
function buildDxfPolyline(
  pts: Array<{ x: number; y: number }>,
  closed: boolean,
  layer: string,
  precision: 1 | 2 = 2
): string[] {
  if (pts.length < 2) return [];
  const out: string[] = [
    pair(0, 'POLYLINE'),
    pair(8, layer),
    pair(66, 1), // vertices follow
    pair(10, '0.0'),
    pair(20, '0.0'),
    pair(30, '0.0'),
    pair(70, closed ? 1 : 0),
  ];

  for (const p of pts) {
    out.push(
      pair(0, 'VERTEX'),
      pair(8, layer),
      pair(10, fmt(p.x, precision)),
      pair(20, fmt(p.y, precision)),
      pair(30, '0.0')
    );
  }

  out.push(pair(0, 'SEQEND'), pair(8, layer));
  return out;
}

function buildDxfText(
  x: number,
  y: number,
  text: string,
  heightMm: number,
  layer: string,
  precision: 1 | 2 = 2
): string[] {
  // Replace Unicode diameter symbol with standard DXF control code %%c
  const dxfSafeText = text.replace(/Ø/g, '%%c').replace(/[^\x20-\x7E]/g, '');
  return [
    pair(0, 'TEXT'),
    pair(8, layer),
    pair(10, fmt(x, precision)),
    pair(20, fmt(y, precision)),
    pair(30, '0.0'),
    pair(40, fmt(heightMm, precision)),
    pair(1, dxfSafeText),
    pair(72, 1), // Center horizontally
    pair(73, 2), // Middle vertically
    pair(11, fmt(x, precision)),
    pair(21, fmt(y, precision)),
    pair(31, '0.0'),
  ];
}

export interface GeneratedDxfResult {
  dxf: string;
  widthMm: number;
  heightMm: number;
  shapeCount: number;
  measurementCount: number;
  entityCount: number;
}

export function generateLaserDxf(
  allShapes: Shape[],
  selectedShapeIds: Set<string>,
  selectedMeasurementIds: Set<string>,
  sheet: SheetConfig,
  options: ExportSvgOptions
): GeneratedDxfResult {
  const visibleShapes = allShapes.filter((s) => s.visible);
  const targetShapes =
    options.scope === 'selection' && selectedShapeIds.size > 0
      ? visibleShapes.filter((s) => selectedShapeIds.has(s.id))
      : visibleShapes;

  const allTargetMeasurements = targetShapes.flatMap((s) => getShapeMeasurements(s));
  const includedMeasurements: MeasurementItem[] =
    options.measurementMode === 'none'
      ? []
      : options.measurementMode === 'all'
      ? allTargetMeasurements
      : allTargetMeasurements.filter((m) => selectedMeasurementIds.has(m.id));

  let offsetX = 0;
  let offsetY = 0;
  let widthMm = sheet.width;
  let heightMm = sheet.height;

  if (options.scope === 'selection' && targetShapes.length > 0) {
    const bounds = getCombinedBounds(targetShapes);
    if (bounds) {
      let minX = bounds.minX;
      let minY = bounds.minY;
      let maxX = bounds.maxX;
      let maxY = bounds.maxY;

      for (const m of includedMeasurements) {
        minX = Math.min(minX, m.p1.x, m.p2.x, m.labelPos.x - 10);
        minY = Math.min(minY, m.p1.y, m.p2.y, m.labelPos.y - 4);
        maxX = Math.max(maxX, m.p1.x, m.p2.x, m.labelPos.x + 10);
        maxY = Math.max(maxY, m.p1.y, m.p2.y, m.labelPos.y + 4);
      }

      const margin = Math.max(0, options.marginMm);
      offsetX = roundMm(minX - margin, options.precision);
      offsetY = roundMm(minY - margin, options.precision);
      widthMm = Math.max(1, roundMm(maxX - minX + margin * 2, options.precision));
      heightMm = Math.max(1, roundMm(maxY - minY + margin * 2, options.precision));
    }
  }

  const p = options.precision;
  // Convert top-left screen-mm coordinates into standard bottom-left Cartesian CAD mm coordinates
  const toCadX = (x: number) => roundMm(x - offsetX, p);
  const toCadY = (y: number) => roundMm(heightMm - (y - offsetY), p);

  const entities: string[] = [];
  let entityCount = 0;

  if (options.includeSheetBorder && options.scope === 'sheet') {
    entities.push(
      ...buildDxfPolyline(
        [
          { x: 0, y: 0 },
          { x: widthMm, y: 0 },
          { x: widthMm, y: heightMm },
          { x: 0, y: heightMm },
        ],
        true,
        SHEET_LAYER.name,
        p
      )
    );
    entityCount += 1;
  }

  for (const shape of targetShapes) {
    const layer = LAYER_BY_OP[shape.operation].name;

    if (shape.type === 'line') {
      entities.push(
        ...buildDxfLine(
          toCadX(shape.x1),
          toCadY(shape.y1),
          toCadX(shape.x2),
          toCadY(shape.y2),
          layer,
          'CONTINUOUS',
          p
        )
      );
      entityCount += 1;
    } else if (shape.type === 'circle') {
      entities.push(...buildDxfCircle(toCadX(shape.cx), toCadY(shape.cy), shape.r, layer, p));
      entityCount += 1;
    } else if (shape.type === 'rectangle') {
      const left = toCadX(shape.x);
      const right = toCadX(shape.x + shape.width);
      const top = toCadY(shape.y);
      const bottom = toCadY(shape.y + shape.height);
      const r = Math.min(shape.cornerRadius, shape.width / 2, shape.height / 2);

      if (r <= 0.01) {
        entities.push(
          ...buildDxfPolyline(
            [
              { x: left, y: bottom },
              { x: right, y: bottom },
              { x: right, y: top },
              { x: left, y: top },
            ],
            true,
            layer,
            p
          )
        );
        entityCount += 1;
      } else {
        // Exact 4 straight edges + 4 counter-clockwise quarter-circle fillet arcs
        if (right - left > 2 * r) {
          entities.push(...buildDxfLine(left + r, top, right - r, top, layer, 'CONTINUOUS', p));
          entities.push(...buildDxfLine(left + r, bottom, right - r, bottom, layer, 'CONTINUOUS', p));
          entityCount += 2;
        }
        if (top - bottom > 2 * r) {
          entities.push(...buildDxfLine(left, bottom + r, left, top - r, layer, 'CONTINUOUS', p));
          entities.push(...buildDxfLine(right, bottom + r, right, top - r, layer, 'CONTINUOUS', p));
          entityCount += 2;
        }
        // Top-Right (0 -> 90), Top-Left (90 -> 180), Bottom-Left (180 -> 270), Bottom-Right (270 -> 360)
        entities.push(...buildDxfArc(right - r, top - r, r, 0, 90, layer, p));
        entities.push(...buildDxfArc(left + r, top - r, r, 90, 180, layer, p));
        entities.push(...buildDxfArc(left + r, bottom + r, r, 180, 270, layer, p));
        entities.push(...buildDxfArc(right - r, bottom + r, r, 270, 360, layer, p));
        entityCount += 4;
      }
    } else if (shape.type === 'polygon' || shape.type === 'pen') {
      const cadPts = shape.points.map((pt) => ({
        x: toCadX(pt.x),
        y: toCadY(pt.y),
      }));
      entities.push(...buildDxfPolyline(cadPts, shape.closed, layer, p));
      entityCount += 1;
    }
  }

  for (const m of includedMeasurements) {
    const x1 = toCadX(m.p1.x);
    const y1 = toCadY(m.p1.y);
    const x2 = toCadX(m.p2.x);
    const y2 = toCadY(m.p2.y);

    if (m.ext1) {
      entities.push(
        ...buildDxfLine(toCadX(m.ext1.x), toCadY(m.ext1.y), x1, y1, MEASUREMENTS_LAYER.name, 'DASHED', p)
      );
      entityCount += 1;
    }
    if (m.ext2) {
      entities.push(
        ...buildDxfLine(toCadX(m.ext2.x), toCadY(m.ext2.y), x2, y2, MEASUREMENTS_LAYER.name, 'DASHED', p)
      );
      entityCount += 1;
    }

    entities.push(...buildDxfLine(x1, y1, x2, y2, MEASUREMENTS_LAYER.name, 'CONTINUOUS', p));
    entities.push(...buildDxfCircle(x1, y1, 0.45, MEASUREMENTS_LAYER.name, p));
    entities.push(...buildDxfCircle(x2, y2, 0.45, MEASUREMENTS_LAYER.name, p));
    entities.push(
      ...buildDxfText(toCadX(m.labelPos.x), toCadY(m.labelPos.y), m.label, 3.0, MEASUREMENTS_LAYER.name, p)
    );
    entityCount += 4;
  }

  const layers = [
    { name: '0', aciColor: 7 },
    LAYER_BY_OP.cut,
    LAYER_BY_OP.score,
    LAYER_BY_OP.engrave,
    MEASUREMENTS_LAYER,
    SHEET_LAYER,
  ];

  const layerRecords = layers.flatMap((l) => [
    pair(0, 'LAYER'),
    pair(2, l.name),
    pair(70, 0),
    pair(62, l.aciColor),
    pair(6, 'CONTINUOUS'),
  ]);

  const sections: string[] = [
    pair(999, 'Generated by VDesignLab Laser CAD - True 1:1 millimeter AutoCAD R12 DXF'),
    pair(0, 'SECTION'),
    pair(2, 'HEADER'),
    pair(9, '$ACADVER'),
    pair(1, 'AC1009'),
    pair(9, '$MEASUREMENT'),
    pair(70, 1), // Metric
    pair(9, '$INSUNITS'),
    pair(70, 4), // Millimeters
    pair(9, '$EXTMIN'),
    pair(10, '0.0'),
    pair(20, '0.0'),
    pair(30, '0.0'),
    pair(9, '$EXTMAX'),
    pair(10, fmt(widthMm, p)),
    pair(20, fmt(heightMm, p)),
    pair(30, '0.0'),
    pair(0, 'ENDSEC'),

    pair(0, 'SECTION'),
    pair(2, 'TABLES'),

    // LTYPE table
    pair(0, 'TABLE'),
    pair(2, 'LTYPE'),
    pair(70, 2),
    pair(0, 'LTYPE'),
    pair(2, 'CONTINUOUS'),
    pair(70, 0),
    pair(3, 'Solid line'),
    pair(72, 65),
    pair(73, 0),
    pair(40, '0.0'),
    pair(0, 'LTYPE'),
    pair(2, 'DASHED'),
    pair(70, 0),
    pair(3, 'Dashed __ __ __'),
    pair(72, 65),
    pair(73, 2),
    pair(40, '3.0'),
    pair(49, '2.0'),
    pair(49, '-1.0'),
    pair(0, 'ENDTAB'),

    // LAYER table
    pair(0, 'TABLE'),
    pair(2, 'LAYER'),
    pair(70, layers.length),
    ...layerRecords,
    pair(0, 'ENDTAB'),

    pair(0, 'ENDSEC'),

    pair(0, 'SECTION'),
    pair(2, 'ENTITIES'),
    ...entities,
    pair(0, 'ENDSEC'),
    pair(0, 'EOF'),
  ];

  return {
    dxf: `${sections.join('\n')}\n`,
    widthMm,
    heightMm,
    shapeCount: targetShapes.length,
    measurementCount: includedMeasurements.length,
    entityCount,
  };
}

export async function downloadDxfFile(dxfContent: string, filename: string): Promise<void> {
  const cleanName = filename.trim().toLowerCase().endsWith('.dxf')
    ? filename.trim()
    : `${filename.trim() || 'vdesignlab-design'}.dxf`;

  if (window.vdesignlabDesktop?.saveFile) {
    await window.vdesignlabDesktop.saveFile(dxfContent, cleanName, 'dxf');
    return;
  }

  const blob = new Blob([dxfContent], { type: 'application/dxf;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = cleanName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
