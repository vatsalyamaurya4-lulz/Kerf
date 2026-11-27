import {
  ExportSvgOptions,
  LASER_OPERATION_META,
  LaserOperation,
  MeasurementItem,
  Shape,
  SheetConfig,
} from '../types/cad';
import { buildPointsPathD, getCombinedBounds, getShapeMeasurements, roundMm } from './geometry';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number, precision: 1 | 2): string {
  return roundMm(n, precision).toString();
}

function renderShapeSvgElement(
  shape: Shape,
  offsetX: number,
  offsetY: number,
  strokeWidthMm: number,
  precision: 1 | 2
): string {
  const color = LASER_OPERATION_META[shape.operation].color;
  const sw = fmt(strokeWidthMm, 2);
  const titleAttr = `data-name="${escapeXml(shape.name)}" data-op="${shape.operation}"`;

  switch (shape.type) {
    case 'line':
      return `    <line x1="${fmt(shape.x1 - offsetX, precision)}" y1="${fmt(
        shape.y1 - offsetY,
        precision
      )}" x2="${fmt(shape.x2 - offsetX, precision)}" y2="${fmt(
        shape.y2 - offsetY,
        precision
      )}" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linecap="round" ${titleAttr} />`;

    case 'rectangle': {
      const rxAttr =
        shape.cornerRadius > 0
          ? ` rx="${fmt(shape.cornerRadius, precision)}" ry="${fmt(shape.cornerRadius, precision)}"`
          : '';
      return `    <rect x="${fmt(shape.x - offsetX, precision)}" y="${fmt(
        shape.y - offsetY,
        precision
      )}" width="${fmt(shape.width, precision)}" height="${fmt(
        shape.height,
        precision
      )}"${rxAttr} stroke="${color}" stroke-width="${sw}" fill="none" ${titleAttr} />`;
    }

    case 'circle':
      return `    <circle cx="${fmt(shape.cx - offsetX, precision)}" cy="${fmt(
        shape.cy - offsetY,
        precision
      )}" r="${fmt(shape.r, precision)}" stroke="${color}" stroke-width="${sw}" fill="none" ${titleAttr} />`;

    case 'polygon': {
      const shifted = shape.points.map((p) => ({
        x: roundMm(p.x - offsetX, precision),
        y: roundMm(p.y - offsetY, precision),
      }));
      if (shape.closed) {
        const ptsStr = shifted.map((p) => `${p.x},${p.y}`).join(' ');
        return `    <polygon points="${ptsStr}" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linejoin="miter" ${titleAttr} />`;
      }
      const d = buildPointsPathD(shifted, false);
      return `    <path d="${d}" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${titleAttr} />`;
    }

    case 'pen': {
      const shifted = shape.points.map((p) => ({
        x: roundMm(p.x - offsetX, precision),
        y: roundMm(p.y - offsetY, precision),
      }));
      const d = buildPointsPathD(shifted, shape.closed);
      return `    <path d="${d}" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${titleAttr} />`;
    }
  }
}

function renderMeasurementSvgElement(
  m: MeasurementItem,
  offsetX: number,
  offsetY: number,
  precision: 1 | 2
): string {
  const x1 = fmt(m.p1.x - offsetX, precision);
  const y1 = fmt(m.p1.y - offsetY, precision);
  const x2 = fmt(m.p2.x - offsetX, precision);
  const y2 = fmt(m.p2.y - offsetY, precision);
  const lx = fmt(m.labelPos.x - offsetX, precision);
  const ly = fmt(m.labelPos.y - offsetY, precision);

  const lines: string[] = [];
  if (m.ext1) {
    lines.push(
      `      <line x1="${fmt(m.ext1.x - offsetX, precision)}" y1="${fmt(
        m.ext1.y - offsetY,
        precision
      )}" x2="${x1}" y2="${y1}" stroke="#64748B" stroke-width="0.18" stroke-dasharray="0.8 0.8" />`
    );
  }
  if (m.ext2) {
    lines.push(
      `      <line x1="${fmt(m.ext2.x - offsetX, precision)}" y1="${fmt(
        m.ext2.y - offsetY,
        precision
      )}" x2="${x2}" y2="${y2}" stroke="#64748B" stroke-width="0.18" stroke-dasharray="0.8 0.8" />`
    );
  }
  lines.push(
    `      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0F172A" stroke-width="0.25" />`,
    `      <circle cx="${x1}" cy="${y1}" r="0.6" fill="#0F172A" />`,
    `      <circle cx="${x2}" cy="${y2}" r="0.6" fill="#0F172A" />`,
    `      <text x="${lx}" y="${ly}" font-family="monospace" font-size="3.2" fill="#0F172A" text-anchor="middle" dominant-baseline="middle">${escapeXml(
      m.label
    )}</text>`
  );

  return `    <g data-measurement="${escapeXml(m.id)}">\n${lines.join('\n')}\n    </g>`;
}

export interface GeneratedSvgResult {
  svg: string;
  widthMm: number;
  heightMm: number;
  shapeCount: number;
  measurementCount: number;
}

export function generateLaserSvg(
  allShapes: Shape[],
  selectedShapeIds: Set<string>,
  selectedMeasurementIds: Set<string>,
  sheet: SheetConfig,
  options: ExportSvgOptions
): GeneratedSvgResult {
  const visibleShapes = allShapes.filter((s) => s.visible);
  const targetShapes =
    options.scope === 'selection' && selectedShapeIds.size > 0
      ? visibleShapes.filter((s) => selectedShapeIds.has(s.id))
      : visibleShapes;

  // Gather requested measurements
  const allTargetMeasurements = targetShapes.flatMap((s) => getShapeMeasurements(s));
  const includedMeasurements =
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
      // Expand bounding box slightly if measurements are included so labels aren't clipped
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

  const ops: LaserOperation[] = ['engrave', 'score', 'cut'];
  const groupsXml: string[] = [];

  if (options.includeSheetBorder && options.scope === 'sheet') {
    groupsXml.push(
      `  <g id="sheet-bounds">\n    <rect x="0" y="0" width="${fmt(widthMm, options.precision)}" height="${fmt(
        heightMm,
        options.precision
      )}" stroke="#CBD5E1" stroke-width="0.2" fill="none" />\n  </g>`
    );
  }

  for (const op of ops) {
    const opShapes = targetShapes.filter((s) => s.operation === op);
    if (opShapes.length === 0) continue;
    const elems = opShapes
      .map((s) => renderShapeSvgElement(s, offsetX, offsetY, options.strokeWidthMm, options.precision))
      .join('\n');
    groupsXml.push(`  <g id="laser-${op}">\n${elems}\n  </g>`);
  }

  if (includedMeasurements.length > 0) {
    const measXml = includedMeasurements
      .map((m) => renderMeasurementSvgElement(m, offsetX, offsetY, options.precision))
      .join('\n');
    groupsXml.push(`  <g id="measurements-mm">\n${measXml}\n  </g>`);
  }

  const wStr = fmt(widthMm, options.precision);
  const hStr = fmt(heightMm, options.precision);

  const svg = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${wStr}mm" height="${hStr}mm" viewBox="0 0 ${wStr} ${hStr}">`,
    `  <!-- Generated by VDesignLab Laser CAD | True 1:1 millimeter scale (${wStr}mm x ${hStr}mm) -->`,
    ...groupsXml,
    `</svg>`,
  ].join('\n');

  return {
    svg,
    widthMm,
    heightMm,
    shapeCount: targetShapes.length,
    measurementCount: includedMeasurements.length,
  };
}

export async function downloadSvgFile(svgContent: string, filename: string): Promise<void> {
  const cleanName = filename.trim().toLowerCase().endsWith('.svg')
    ? filename.trim()
    : `${filename.trim() || 'vdesignlab-design'}.svg`;

  if (window.vdesignlabDesktop?.saveFile) {
    await window.vdesignlabDesktop.saveFile(svgContent, cleanName, 'svg');
    return;
  }

  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = cleanName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
