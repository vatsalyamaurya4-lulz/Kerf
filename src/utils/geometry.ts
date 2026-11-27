import {
  BoundingBox,
  CircleShape,
  LaserOperation,
  LineShape,
  MeasurementItem,
  PenShape,
  Point,
  PolygonShape,
  RectShape,
  Shape,
  SnapResult,
  SnapSettings,
} from '../types/cad';

export function roundMm(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function formatMm(val: number, decimals = 1): string {
  return `${roundMm(val, decimals).toFixed(decimals)} mm`;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function lineAngleDeg(a: Point, b: Point): number {
  const rad = Math.atan2(b.y - a.y, b.x - a.x);
  let deg = (rad * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return roundMm(deg, 1);
}

export function constrainAngle(start: Point, end: Point, stepDeg = 15): Point {
  const len = distance(start, end);
  if (len === 0) return end;
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const stepRad = (stepDeg * Math.PI) / 180;
  const snapped = Math.round(angle / stepRad) * stepRad;
  return {
    x: roundMm(start.x + Math.cos(snapped) * len),
    y: roundMm(start.y + Math.sin(snapped) * len),
  };
}

export function generateId(prefix = 'shp'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Ramer-Douglas-Peucker simplification in mm to produce clean laser paths */
export function simplifyPoints(points: Point[], toleranceMm = 0.45): Point[] {
  if (points.length <= 2) return points;

  const sqTol = toleranceMm * toleranceMm;

  const getSqSegDist = (p: Point, p1: Point, p2: Point): number => {
    let x = p1.x;
    let y = p1.y;
    let dx = p2.x - x;
    let dy = p2.y - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) {
        x = p2.x;
        y = p2.y;
      } else if (t > 0) {
        x += dx * t;
        y += dy * t;
      }
    }
    dx = p.x - x;
    dy = p.y - y;
    return dx * dx + dy * dy;
  };

  const simplifyStep = (pts: Point[], first: number, last: number, out: Point[]) => {
    let maxSqDist = sqTol;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const sqDist = getSqSegDist(pts[i], pts[first], pts[last]);
      if (sqDist > maxSqDist) {
        index = i;
        maxSqDist = sqDist;
      }
    }
    if (maxSqDist > sqTol && index !== -1) {
      if (index - first > 1) simplifyStep(pts, first, index, out);
      out.push(pts[index]);
      if (last - index > 1) simplifyStep(pts, index, last, out);
    }
  };

  const out: Point[] = [points[0]];
  simplifyStep(points, 0, points.length - 1, out);
  out.push(points[points.length - 1]);
  return out.map((p) => ({ x: roundMm(p.x), y: roundMm(p.y) }));
}

export function getPolylineLength(points: Point[], closed: boolean): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += distance(points[i], points[i + 1]);
  }
  if (closed && points.length > 2) {
    total += distance(points[points.length - 1], points[0]);
  }
  return total;
}

export function getPolygonArea(points: Point[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    sum += p1.x * p2.y - p2.x * p1.y;
  }
  return Math.abs(sum) / 2;
}

export function getShapePathLength(shape: Shape): number {
  switch (shape.type) {
    case 'line':
      return distance({ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 });
    case 'rectangle': {
      const r = Math.min(shape.cornerRadius, shape.width / 2, shape.height / 2);
      return 2 * (shape.width + shape.height) - r * (8 - 2 * Math.PI);
    }
    case 'circle':
      return 2 * Math.PI * shape.r;
    case 'pen':
      return getPolylineLength(shape.points, shape.closed);
    case 'polygon':
      return getPolylineLength(shape.points, shape.closed);
  }
}

export function getShapeBounds(shape: Shape): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  switch (shape.type) {
    case 'line':
      minX = Math.min(shape.x1, shape.x2);
      minY = Math.min(shape.y1, shape.y2);
      maxX = Math.max(shape.x1, shape.x2);
      maxY = Math.max(shape.y1, shape.y2);
      break;
    case 'rectangle':
      minX = shape.x;
      minY = shape.y;
      maxX = shape.x + shape.width;
      maxY = shape.y + shape.height;
      break;
    case 'circle':
      minX = shape.cx - shape.r;
      minY = shape.cy - shape.r;
      maxX = shape.cx + shape.r;
      maxY = shape.cy + shape.r;
      break;
    case 'pen':
    case 'polygon':
      for (const p of shape.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      if (!isFinite(minX)) {
        minX = minY = maxX = maxY = 0;
      }
      break;
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function getCombinedBounds(shapes: Shape[]): BoundingBox | null {
  if (shapes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of shapes) {
    const b = getShapeBounds(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function translateShape(shape: Shape, dx: number, dy: number): Shape {
  switch (shape.type) {
    case 'line':
      return {
        ...shape,
        x1: roundMm(shape.x1 + dx),
        y1: roundMm(shape.y1 + dy),
        x2: roundMm(shape.x2 + dx),
        y2: roundMm(shape.y2 + dy),
      };
    case 'rectangle':
      return {
        ...shape,
        x: roundMm(shape.x + dx),
        y: roundMm(shape.y + dy),
      };
    case 'circle':
      return {
        ...shape,
        cx: roundMm(shape.cx + dx),
        cy: roundMm(shape.cy + dy),
      };
    case 'pen':
    case 'polygon':
      return {
        ...shape,
        points: shape.points.map((p) => ({
          x: roundMm(p.x + dx),
          y: roundMm(p.y + dy),
        })),
      };
  }
}

/**
 * Joins 2 or more LineShape objects into a single closed PolygonShape.
 * Automatically orders segments end-to-end (reversing segments when needed)
 * and merges coincident or near-coincident vertices within toleranceMm.
 */
export function joinLinesToPolygon(
  lines: LineShape[],
  toleranceMm = 2.5,
  name = 'Joined Polygon'
): PolygonShape | null {
  if (lines.length < 2) return null;

  interface Seg {
    a: Point;
    b: Point;
    used: boolean;
  }

  const segs: Seg[] = lines.map((l) => ({
    a: { x: l.x1, y: l.y1 },
    b: { x: l.x2, y: l.y2 },
    used: false,
  }));

  // Build ordered chain using greedy nearest-endpoint stitching from both head and tail
  segs[0].used = true;
  const ordered: Point[] = [segs[0].a, segs[0].b];

  let remaining = segs.length - 1;
  while (remaining > 0) {
    const head = ordered[0];
    const tail = ordered[ordered.length - 1];

    let bestIdx = -1;
    let bestDist = Infinity;
    let attachAt: 'tail' | 'head' = 'tail';
    let reverse = false;

    for (let i = 0; i < segs.length; i++) {
      if (segs[i].used) continue;
      const dTailA = distance(tail, segs[i].a);
      const dTailB = distance(tail, segs[i].b);
      const dHeadA = distance(head, segs[i].a);
      const dHeadB = distance(head, segs[i].b);

      if (dTailA < bestDist) {
        bestDist = dTailA;
        bestIdx = i;
        attachAt = 'tail';
        reverse = false;
      }
      if (dTailB < bestDist) {
        bestDist = dTailB;
        bestIdx = i;
        attachAt = 'tail';
        reverse = true;
      }
      if (dHeadB < bestDist) {
        bestDist = dHeadB;
        bestIdx = i;
        attachAt = 'head';
        reverse = false;
      }
      if (dHeadA < bestDist) {
        bestDist = dHeadA;
        bestIdx = i;
        attachAt = 'head';
        reverse = true;
      }
    }

    if (bestIdx === -1) break;
    segs[bestIdx].used = true;
    remaining--;

    const segStart = reverse ? segs[bestIdx].b : segs[bestIdx].a;
    const segEnd = reverse ? segs[bestIdx].a : segs[bestIdx].b;

    if (attachAt === 'tail') {
      if (distance(tail, segStart) <= toleranceMm) {
        // Snap-merge shared vertex to average or existing endpoint
        ordered[ordered.length - 1] = {
          x: roundMm((tail.x + segStart.x) / 2),
          y: roundMm((tail.y + segStart.y) / 2),
        };
        ordered.push(segEnd);
      } else {
        ordered.push(segStart, segEnd);
      }
    } else {
      if (distance(head, segEnd) <= toleranceMm) {
        ordered[0] = {
          x: roundMm((head.x + segEnd.x) / 2),
          y: roundMm((head.y + segEnd.y) / 2),
        };
        ordered.unshift(segStart);
      } else {
        ordered.unshift(segStart, segEnd);
      }
    }
  }

  // Deduplicate consecutive very-close points and closing duplicate
  const cleaned: Point[] = [];
  for (const p of ordered) {
    if (cleaned.length === 0 || distance(cleaned[cleaned.length - 1], p) > 0.2) {
      cleaned.push({ x: roundMm(p.x), y: roundMm(p.y) });
    }
  }
  if (cleaned.length > 2 && distance(cleaned[0], cleaned[cleaned.length - 1]) <= toleranceMm) {
    cleaned[0] = {
      x: roundMm((cleaned[0].x + cleaned[cleaned.length - 1].x) / 2),
      y: roundMm((cleaned[0].y + cleaned[cleaned.length - 1].y) / 2),
    };
    cleaned.pop();
  }

  if (cleaned.length < 3) return null;

  const operation: LaserOperation = lines[0].operation;
  return {
    id: generateId('poly'),
    type: 'polygon',
    name,
    operation,
    visible: true,
    points: cleaned,
    closed: true,
  };
}

/** Explodes a PolygonShape back into individual editable LineShapes */
export function explodePolygonToLines(poly: PolygonShape): LineShape[] {
  const lines: LineShape[] = [];
  const pts = poly.points;
  const count = poly.closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    lines.push({
      id: generateId('line'),
      type: 'line',
      name: `${poly.name} Edge ${i + 1}`,
      operation: poly.operation,
      visible: poly.visible,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
    });
  }
  return lines;
}

/**
 * Finds connected chains of >= 2 LineShapes whose endpoints touch within toleranceMm.
 * Helpful for offering one-click "Join Connected Lines into Polygon".
 */
export function findConnectedLineGroups(shapes: Shape[], toleranceMm = 2.0): LineShape[][] {
  const lines = shapes.filter((s): s is LineShape => s.type === 'line' && s.visible);
  const visited = new Set<string>();
  const groups: LineShape[][] = [];

  const endpointsTouch = (a: LineShape, b: LineShape) => {
    const ptsA = [
      { x: a.x1, y: a.y1 },
      { x: a.x2, y: a.y2 },
    ];
    const ptsB = [
      { x: b.x1, y: b.y1 },
      { x: b.x2, y: b.y2 },
    ];
    for (const pa of ptsA) {
      for (const pb of ptsB) {
        if (distance(pa, pb) <= toleranceMm) return true;
      }
    }
    return false;
  };

  for (const line of lines) {
    if (visited.has(line.id)) continue;
    const queue = [line];
    const group: LineShape[] = [];
    visited.add(line.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      group.push(current);
      for (const other of lines) {
        if (!visited.has(other.id) && endpointsTouch(current, other)) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }

    if (group.length >= 2) {
      groups.push(group);
    }
  }

  return groups;
}

/** Snap pointer coordinates in mm to shape vertices/midpoints/centers or grid */
export function findSnapPoint(
  raw: Point,
  shapes: Shape[],
  snap: SnapSettings,
  thresholdMm: number,
  excludeShapeIds: Set<string> = new Set(),
  extraTarget?: { point: Point; label: string }
): SnapResult {
  if (snap.snapToPoints) {
    let bestPoint: Point | null = null;
    let bestDist = thresholdMm;
    let bestKind: SnapResult['kind'] = 'none';
    let bestLabel: string | undefined;

    if (extraTarget) {
      const d = distance(raw, extraTarget.point);
      if (d < bestDist) {
        bestDist = d;
        bestPoint = extraTarget.point;
        bestKind = 'start';
        bestLabel = extraTarget.label;
      }
    }

    for (const s of shapes) {
      if (!s.visible || excludeShapeIds.has(s.id)) continue;
      const candidates: Array<{ pt: Point; kind: SnapResult['kind']; label: string }> = [];

      if (s.type === 'line') {
        candidates.push(
          { pt: { x: s.x1, y: s.y1 }, kind: 'endpoint', label: 'Endpoint' },
          { pt: { x: s.x2, y: s.y2 }, kind: 'endpoint', label: 'Endpoint' },
          { pt: midpoint({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }), kind: 'midpoint', label: 'Midpoint' }
        );
      } else if (s.type === 'rectangle') {
        candidates.push(
          { pt: { x: s.x, y: s.y }, kind: 'endpoint', label: 'Corner' },
          { pt: { x: s.x + s.width, y: s.y }, kind: 'endpoint', label: 'Corner' },
          { pt: { x: s.x + s.width, y: s.y + s.height }, kind: 'endpoint', label: 'Corner' },
          { pt: { x: s.x, y: s.y + s.height }, kind: 'endpoint', label: 'Corner' },
          { pt: { x: s.x + s.width / 2, y: s.y + s.height / 2 }, kind: 'center', label: 'Center' }
        );
      } else if (s.type === 'circle') {
        candidates.push(
          { pt: { x: s.cx, y: s.cy }, kind: 'center', label: 'Center' },
          { pt: { x: s.cx + s.r, y: s.cy }, kind: 'endpoint', label: 'Quadrant' },
          { pt: { x: s.cx - s.r, y: s.cy }, kind: 'endpoint', label: 'Quadrant' },
          { pt: { x: s.cx, y: s.cy + s.r }, kind: 'endpoint', label: 'Quadrant' },
          { pt: { x: s.cx, y: s.cy - s.r }, kind: 'endpoint', label: 'Quadrant' }
        );
      } else if (s.type === 'polygon' || s.type === 'pen') {
        for (const p of s.points) {
          candidates.push({ pt: p, kind: 'endpoint', label: 'Vertex' });
        }
      }

      for (const c of candidates) {
        const d = distance(raw, c.pt);
        if (d < bestDist) {
          bestDist = d;
          bestPoint = c.pt;
          bestKind = c.kind;
          bestLabel = c.label;
        }
      }
    }

    if (bestPoint) {
      return { point: bestPoint, kind: bestKind, label: bestLabel };
    }
  }

  if (snap.snapToGrid && snap.gridStep > 0) {
    const step = snap.gridStep;
    return {
      point: {
        x: roundMm(Math.round(raw.x / step) * step),
        y: roundMm(Math.round(raw.y / step) * step),
      },
      kind: 'grid',
    };
  }

  return {
    point: { x: roundMm(raw.x, 1), y: roundMm(raw.y, 1) },
    kind: 'none',
  };
}

/** Generate selectable millimeter measurement annotations for a shape */
export function getShapeMeasurements(shape: Shape): MeasurementItem[] {
  if (!shape.visible) return [];
  const items: MeasurementItem[] = [];
  const offset = 8; // mm offset for architectural dimension lines

  if (shape.type === 'rectangle') {
    const w = roundMm(shape.width, 2);
    const h = roundMm(shape.height, 2);

    items.push({
      id: `m:${shape.id}:width`,
      shapeId: shape.id,
      shapeName: shape.name,
      kind: 'width',
      valueMm: w,
      label: `${w.toFixed(1)} mm`,
      shortLabel: `W ${w.toFixed(1)} mm`,
      p1: { x: shape.x, y: shape.y - offset },
      p2: { x: shape.x + shape.width, y: shape.y - offset },
      ext1: { x: shape.x, y: shape.y },
      ext2: { x: shape.x + shape.width, y: shape.y },
      labelPos: { x: shape.x + shape.width / 2, y: shape.y - offset - 3.2 },
      editable: true,
    });

    items.push({
      id: `m:${shape.id}:height`,
      shapeId: shape.id,
      shapeName: shape.name,
      kind: 'height',
      valueMm: h,
      label: `${h.toFixed(1)} mm`,
      shortLabel: `H ${h.toFixed(1)} mm`,
      p1: { x: shape.x + shape.width + offset, y: shape.y },
      p2: { x: shape.x + shape.width + offset, y: shape.y + shape.height },
      ext1: { x: shape.x + shape.width, y: shape.y },
      ext2: { x: shape.x + shape.width, y: shape.y + shape.height },
      labelPos: { x: shape.x + shape.width + offset + 3.5, y: shape.y + shape.height / 2 },
      editable: true,
    });
  } else if (shape.type === 'circle') {
    const d = roundMm(shape.r * 2, 2);
    items.push({
      id: `m:${shape.id}:diameter`,
      shapeId: shape.id,
      shapeName: shape.name,
      kind: 'diameter',
      valueMm: d,
      label: `Ø ${d.toFixed(1)} mm`,
      shortLabel: `Ø ${d.toFixed(1)} mm`,
      p1: { x: shape.cx - shape.r, y: shape.cy - shape.r - offset },
      p2: { x: shape.cx + shape.r, y: shape.cy - shape.r - offset },
      ext1: { x: shape.cx - shape.r, y: shape.cy },
      ext2: { x: shape.cx + shape.r, y: shape.cy },
      labelPos: { x: shape.cx, y: shape.cy - shape.r - offset - 3.2 },
      editable: true,
    });
  } else if (shape.type === 'line') {
    const a = { x: shape.x1, y: shape.y1 };
    const b = { x: shape.x2, y: shape.y2 };
    const len = roundMm(distance(a, b), 2);
    if (len < 0.01) return items;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const nx = -dy / len;
    const ny = dx / len;
    const dimOff = 6.5;

    const p1 = { x: a.x + nx * dimOff, y: a.y + ny * dimOff };
    const p2 = { x: b.x + nx * dimOff, y: b.y + ny * dimOff };
    const mid = midpoint(p1, p2);

    items.push({
      id: `m:${shape.id}:length`,
      shapeId: shape.id,
      shapeName: shape.name,
      kind: 'length',
      valueMm: len,
      label: `${len.toFixed(1)} mm`,
      shortLabel: `L ${len.toFixed(1)} mm`,
      p1,
      p2,
      ext1: a,
      ext2: b,
      labelPos: { x: mid.x + nx * 3.4, y: mid.y + ny * 3.4 },
      editable: true,
    });
  } else if (shape.type === 'polygon') {
    const pts = shape.points;
    if (pts.length < 2) return items;
    // Compute centroid to push edge dimension lines outward
    const cx = pts.reduce((acc, p) => acc + p.x, 0) / pts.length;
    const cy = pts.reduce((acc, p) => acc + p.y, 0) / pts.length;

    const edgeCount = shape.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const len = roundMm(distance(a, b), 2);
      if (len < 0.5) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      let nx = -dy / len;
      let ny = dx / len;
      const midEdge = midpoint(a, b);
      // Ensure normal points away from polygon centroid
      if (nx * (midEdge.x - cx) + ny * (midEdge.y - cy) < 0) {
        nx = -nx;
        ny = -ny;
      }
      const dimOff = 6.5;
      const p1 = { x: a.x + nx * dimOff, y: a.y + ny * dimOff };
      const p2 = { x: b.x + nx * dimOff, y: b.y + ny * dimOff };
      const mid = midpoint(p1, p2);

      items.push({
        id: `m:${shape.id}:edge:${i}`,
        shapeId: shape.id,
        shapeName: shape.name,
        kind: 'edge',
        edgeIndex: i,
        valueMm: len,
        label: `${len.toFixed(1)} mm`,
        shortLabel: `E${i + 1} ${len.toFixed(1)} mm`,
        p1,
        p2,
        ext1: a,
        ext2: b,
        labelPos: { x: mid.x + nx * 3.5, y: mid.y + ny * 3.5 },
        editable: true,
      });
    }
  } else if (shape.type === 'pen') {
    const b = getShapeBounds(shape);
    const len = roundMm(getPolylineLength(shape.points, shape.closed), 2);
    if (b.width > 0.5) {
      items.push({
        id: `m:${shape.id}:width`,
        shapeId: shape.id,
        shapeName: shape.name,
        kind: 'width',
        valueMm: roundMm(b.width, 2),
        label: `${b.width.toFixed(1)} mm`,
        shortLabel: `W ${b.width.toFixed(1)} mm`,
        p1: { x: b.minX, y: b.minY - offset },
        p2: { x: b.maxX, y: b.minY - offset },
        ext1: { x: b.minX, y: b.minY },
        ext2: { x: b.maxX, y: b.minY },
        labelPos: { x: b.cx, y: b.minY - offset - 3.2 },
        editable: true,
      });
    }
    if (b.height > 0.5) {
      items.push({
        id: `m:${shape.id}:height`,
        shapeId: shape.id,
        shapeName: shape.name,
        kind: 'height',
        valueMm: roundMm(b.height, 2),
        label: `${b.height.toFixed(1)} mm`,
        shortLabel: `H ${b.height.toFixed(1)} mm`,
        p1: { x: b.maxX + offset, y: b.minY },
        p2: { x: b.maxX + offset, y: b.maxY },
        ext1: { x: b.maxX, y: b.minY },
        ext2: { x: b.maxX, y: b.maxY },
        labelPos: { x: b.maxX + offset + 3.5, y: b.cy },
        editable: true,
      });
    }
    if (len > 0.5) {
      items.push({
        id: `m:${shape.id}:perimeter`,
        shapeId: shape.id,
        shapeName: shape.name,
        kind: 'perimeter',
        valueMm: len,
        label: `Path ${len.toFixed(1)} mm`,
        shortLabel: `Path ${len.toFixed(1)} mm`,
        p1: { x: b.minX, y: b.maxY + offset },
        p2: { x: b.maxX, y: b.maxY + offset },
        labelPos: { x: b.cx, y: b.maxY + offset + 3.5 },
        editable: false,
      });
    }
  }

  return items;
}

/** Apply an edited millimeter value directly to a shape via its MeasurementItem */
export function applyMeasurementEdit(
  shape: Shape,
  measurement: MeasurementItem,
  newValueMm: number
): Shape {
  const val = Math.max(0.5, roundMm(newValueMm, 2));

  if (shape.type === 'rectangle') {
    if (measurement.kind === 'width') {
      return { ...shape, width: val, cornerRadius: Math.min(shape.cornerRadius, val / 2, shape.height / 2) };
    }
    if (measurement.kind === 'height') {
      return { ...shape, height: val, cornerRadius: Math.min(shape.cornerRadius, shape.width / 2, val / 2) };
    }
  } else if (shape.type === 'circle') {
    if (measurement.kind === 'diameter') {
      return { ...shape, r: roundMm(val / 2, 2) };
    }
    if (measurement.kind === 'radius') {
      return { ...shape, r: val };
    }
  } else if (shape.type === 'line' && measurement.kind === 'length') {
    const currentLen = distance({ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 });
    if (currentLen < 0.001) {
      return { ...shape, x2: roundMm(shape.x1 + val) };
    }
    const ux = (shape.x2 - shape.x1) / currentLen;
    const uy = (shape.y2 - shape.y1) / currentLen;
    return {
      ...shape,
      x2: roundMm(shape.x1 + ux * val),
      y2: roundMm(shape.y1 + uy * val),
    };
  } else if (shape.type === 'polygon' && measurement.kind === 'edge' && measurement.edgeIndex !== undefined) {
    const idx = measurement.edgeIndex;
    const nextIdx = (idx + 1) % shape.points.length;
    const a = shape.points[idx];
    const b = shape.points[nextIdx];
    const currentLen = distance(a, b);
    if (currentLen < 0.001) return shape;
    const ux = (b.x - a.x) / currentLen;
    const uy = (b.y - a.y) / currentLen;
    const updatedPts = shape.points.map((p, i) =>
      i === nextIdx ? { x: roundMm(a.x + ux * val), y: roundMm(a.y + uy * val) } : p
    );
    return { ...shape, points: updatedPts };
  } else if (shape.type === 'pen') {
    const b = getShapeBounds(shape);
    if (measurement.kind === 'width' && b.width > 0.01) {
      const scale = val / b.width;
      return {
        ...shape,
        points: shape.points.map((p) => ({
          x: roundMm(b.minX + (p.x - b.minX) * scale),
          y: p.y,
        })),
      };
    }
    if (measurement.kind === 'height' && b.height > 0.01) {
      const scale = val / b.height;
      return {
        ...shape,
        points: shape.points.map((p) => ({
          x: p.x,
          y: roundMm(b.minY + (p.y - b.minY) * scale),
        })),
      };
    }
  }

  return shape;
}

/** Build an SVG path `d` attribute for PenShape or PolygonShape */
export function buildPointsPathD(points: Point[], closed: boolean): string {
  if (points.length === 0) return '';
  const parts = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${roundMm(p.x)} ${roundMm(p.y)}`);
  if (closed && points.length > 2) {
    parts.push('Z');
  }
  return parts.join(' ');
}

export function isShapeInMarquee(shape: Shape, marquee: BoundingBox): boolean {
  const b = getShapeBounds(shape);
  return !(
    b.maxX < marquee.minX ||
    b.minX > marquee.maxX ||
    b.maxY < marquee.minY ||
    b.minY > marquee.maxY
  );
}
