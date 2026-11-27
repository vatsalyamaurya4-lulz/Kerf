import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pentagon, ZoomIn, ZoomOut } from 'lucide-react';
import {
  BoundingBox,
  CircleShape,
  LASER_OPERATION_META,
  LaserOperation,
  LineShape,
  MeasurementItem,
  PenShape,
  Point,
  RectShape,
  Shape,
  SheetConfig,
  SnapResult,
  SnapSettings,
  ToolType,
} from '../types/cad';
import {
  buildPointsPathD,
  constrainAngle,
  distance,
  findSnapPoint,
  generateId,
  getCombinedBounds,
  getShapeMeasurements,
  isShapeInMarquee,
  lineAngleDeg,
  roundMm,
  simplifyPoints,
  translateShape,
} from '../utils/geometry';

interface CanvasStageProps {
  shapes: Shape[];
  selectedIds: Set<string>;
  selectedMeasurementIds: Set<string>;
  activeTool: ToolType;
  activeOperation: LaserOperation;
  sheet: SheetConfig;
  snap: SnapSettings;
  showMeasurements: boolean;
  zoom: number;
  pan: Point;
  connectedLineGroups: LineShape[][];
  onZoomPanChange: (zoom: number, pan: Point) => void;
  onSelectShapes: (ids: Set<string>) => void;
  onAddShape: (shape: Shape) => void;
  onUpdateShapes: (updater: (prev: Shape[]) => Shape[], commitHistory?: boolean) => void;
  onCommitHistory: (snapshotShapes: Shape[]) => void;
  onToggleMeasurement: (measurementId: string) => void;
  onEditMeasurementValue: (measurement: MeasurementItem, newValueMm: number) => void;
  onJoinSelectedLines: () => void;
  onJoinGroupLines: (lineIds: string[]) => void;
}

type DragState =
  | { kind: 'pan'; startClient: Point; startPan: Point }
  | { kind: 'marquee'; startMm: Point; currentMm: Point; additive: boolean }
  | { kind: 'move'; startMm: Point; origShapes: Shape[] }
  | {
      kind: 'handle';
      shapeId: string;
      handleType: string;
      vertexIndex?: number;
      origShapes: Shape[];
    }
  | { kind: 'draw-line'; startMm: Point; currentMm: Point }
  | { kind: 'draw-rect'; startMm: Point; currentMm: Point }
  | { kind: 'draw-circle'; centerMm: Point; currentMm: Point }
  | { kind: 'draw-pen'; points: Point[] };

const RULER_SIZE = 24;
const PX_PER_MM_BASE = 3.2; // 100% zoom = 3.2 CSS px per mm

export const CanvasStage: React.FC<CanvasStageProps> = ({
  shapes,
  selectedIds,
  selectedMeasurementIds,
  activeTool,
  activeOperation,
  sheet,
  snap,
  showMeasurements,
  zoom,
  pan,
  connectedLineGroups,
  onZoomPanChange,
  onSelectShapes,
  onAddShape,
  onUpdateShapes,
  onCommitHistory,
  onToggleMeasurement,
  onEditMeasurementValue,
  onJoinSelectedLines,
  onJoinGroupLines,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1000, height: 700 });
  const [cursorMm, setCursorMm] = useState<Point | null>(null);
  const [snapFeedback, setSnapFeedback] = useState<SnapResult | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingMeasurement, setEditingMeasurement] = useState<{
    item: MeasurementItem;
    inputValue: string;
  } | null>(null);

  const scale = PX_PER_MM_BASE * zoom; // screen px per 1 mm

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setViewportSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTypingInInput(e.target)) {
        setSpacePressed(true);
      }
      if (e.key === 'Escape') {
        setDrag(null);
        setEditingMeasurement(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const isTypingInInput = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  };

  const clientToMm = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const sx = clientX - rect.left - RULER_SIZE;
      const sy = clientY - rect.top - RULER_SIZE;
      return {
        x: (sx - pan.x) / scale,
        y: (sy - pan.y) / scale,
      };
    },
    [pan, scale]
  );

  const mmToScreen = useCallback(
    (pt: Point): Point => ({
      x: pt.x * scale + pan.x,
      y: pt.y * scale + pan.y,
    }),
    [pan, scale]
  );

  const snapThresholdMm = Math.max(1.2, 11 / scale);

  const visibleShapes = useMemo(() => shapes.filter((s) => s.visible), [shapes]);

  const allMeasurements = useMemo(
    () => visibleShapes.flatMap((s) => getShapeMeasurements(s)),
    [visibleShapes]
  );

  // Selected lines check for contextual Join button
  const selectedLines = useMemo(
    () =>
      visibleShapes.filter(
        (s): s is LineShape => s.type === 'line' && selectedIds.has(s.id)
      ),
    [visibleShapes, selectedIds]
  );

  const selectionBounds = useMemo(() => {
    const sel = visibleShapes.filter((s) => selectedIds.has(s.id));
    return getCombinedBounds(sel);
  }, [visibleShapes, selectedIds]);

  // Wheel zoom centered at mouse pointer
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left - RULER_SIZE;
      const mouseY = e.clientY - rect.top - RULER_SIZE;

      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextZoom = Math.min(8, Math.max(0.25, zoom * factor));
      const nextScale = PX_PER_MM_BASE * nextZoom;

      const worldX = (mouseX - pan.x) / scale;
      const worldY = (mouseY - pan.y) / scale;

      const nextPan = {
        x: mouseX - worldX * nextScale,
        y: mouseY - worldY * nextScale,
      };
      onZoomPanChange(nextZoom, nextPan);
    },
    [zoom, pan, scale, onZoomPanChange]
  );

  const startPanning = (clientX: number, clientY: number) => {
    setDrag({
      kind: 'pan',
      startClient: { x: clientX, y: clientY },
      startPan: { ...pan },
    });
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (editingMeasurement) {
      setEditingMeasurement(null);
    }

    // Middle mouse or Pan tool or Spacebar drag
    if (e.button === 1 || activeTool === 'pan' || spacePressed) {
      e.preventDefault();
      startPanning(e.clientX, e.clientY);
      return;
    }

    if (e.button !== 0) return;

    const rawMm = clientToMm(e.clientX, e.clientY);
    const snapped = findSnapPoint(rawMm, shapes, snap, snapThresholdMm);
    const pt = snapped.point;

    if (activeTool === 'select') {
      // Clicked empty canvas -> start marquee selection
      if (!e.shiftKey) {
        onSelectShapes(new Set());
      }
      setDrag({
        kind: 'marquee',
        startMm: rawMm,
        currentMm: rawMm,
        additive: e.shiftKey,
      });
    } else if (activeTool === 'line') {
      setDrag({ kind: 'draw-line', startMm: pt, currentMm: pt });
    } else if (activeTool === 'rectangle') {
      setDrag({ kind: 'draw-rect', startMm: pt, currentMm: pt });
    } else if (activeTool === 'circle') {
      setDrag({ kind: 'draw-circle', centerMm: pt, currentMm: pt });
    } else if (activeTool === 'pen') {
      setDrag({ kind: 'draw-pen', points: [pt] });
    }
  };

  const handleShapeMouseDown = (e: React.MouseEvent, shape: Shape) => {
    if (activeTool !== 'select' || spacePressed || e.button !== 0) return;
    e.stopPropagation();

    let nextSelected = new Set(selectedIds);
    if (e.shiftKey) {
      if (nextSelected.has(shape.id)) {
        nextSelected.delete(shape.id);
      } else {
        nextSelected.add(shape.id);
      }
      onSelectShapes(nextSelected);
      return;
    }

    if (!nextSelected.has(shape.id)) {
      nextSelected = new Set([shape.id]);
      onSelectShapes(nextSelected);
    }

    const rawMm = clientToMm(e.clientX, e.clientY);
    setDrag({
      kind: 'move',
      startMm: rawMm,
      origShapes: shapes,
    });
  };

  const handleControlHandleMouseDown = (
    e: React.MouseEvent,
    shapeId: string,
    handleType: string,
    vertexIndex?: number
  ) => {
    if (activeTool !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    setDrag({
      kind: 'handle',
      shapeId,
      handleType,
      vertexIndex,
      origShapes: shapes,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rawMm = clientToMm(e.clientX, e.clientY);

    if (!drag) {
      const snapped = findSnapPoint(rawMm, shapes, snap, snapThresholdMm);
      setCursorMm(snapped.point);
      setSnapFeedback(snapped.kind !== 'none' && snapped.kind !== 'grid' ? snapped : null);
      return;
    }

    if (drag.kind === 'pan') {
      const dx = e.clientX - drag.startClient.x;
      const dy = e.clientY - drag.startClient.y;
      onZoomPanChange(zoom, {
        x: drag.startPan.x + dx,
        y: drag.startPan.y + dy,
      });
      return;
    }

    if (drag.kind === 'marquee') {
      setCursorMm(rawMm);
      setDrag({ ...drag, currentMm: rawMm });
      return;
    }

    if (drag.kind === 'move') {
      let dx = rawMm.x - drag.startMm.x;
      let dy = rawMm.y - drag.startMm.y;
      if (snap.snapToGrid && snap.gridStep > 0) {
        dx = Math.round(dx / snap.gridStep) * snap.gridStep;
        dy = Math.round(dy / snap.gridStep) * snap.gridStep;
      } else {
        dx = roundMm(dx, 1);
        dy = roundMm(dy, 1);
      }
      setCursorMm(rawMm);
      onUpdateShapes(
        () =>
          drag.origShapes.map((s) =>
            selectedIds.has(s.id) ? translateShape(s, dx, dy) : s
          ),
        false
      );
      return;
    }

    if (drag.kind === 'handle') {
      const snapped = findSnapPoint(
        rawMm,
        drag.origShapes,
        snap,
        snapThresholdMm,
        new Set([drag.shapeId])
      );
      const pt = snapped.point;
      setCursorMm(pt);
      setSnapFeedback(snapped.kind !== 'none' && snapped.kind !== 'grid' ? snapped : null);

      onUpdateShapes(
        () =>
          drag.origShapes.map((s) => {
            if (s.id !== drag.shapeId) return s;

            if (s.type === 'line') {
              if (drag.handleType === 'p1') {
                const target = e.shiftKey
                  ? constrainAngle({ x: s.x2, y: s.y2 }, pt)
                  : pt;
                return { ...s, x1: roundMm(target.x), y1: roundMm(target.y) };
              }
              if (drag.handleType === 'p2') {
                const target = e.shiftKey
                  ? constrainAngle({ x: s.x1, y: s.y1 }, pt)
                  : pt;
                return { ...s, x2: roundMm(target.x), y2: roundMm(target.y) };
              }
            }

            if (s.type === 'circle' && drag.handleType === 'radius') {
              const r = Math.max(1, roundMm(distance({ x: s.cx, y: s.cy }, pt)));
              return { ...s, r };
            }

            if (s.type === 'rectangle') {
              let x1 = s.x;
              let y1 = s.y;
              let x2 = s.x + s.width;
              let y2 = s.y + s.height;

              if (drag.handleType.includes('w')) x1 = pt.x;
              if (drag.handleType.includes('e')) x2 = pt.x;
              if (drag.handleType.includes('n')) y1 = pt.y;
              if (drag.handleType.includes('s')) y2 = pt.y;

              const nx = Math.min(x1, x2);
              const ny = Math.min(y1, y2);
              const nw = Math.max(1, roundMm(Math.abs(x2 - x1)));
              const nh = Math.max(1, roundMm(Math.abs(y2 - y1)));
              return {
                ...s,
                x: roundMm(nx),
                y: roundMm(ny),
                width: nw,
                height: nh,
                cornerRadius: Math.min(s.cornerRadius, nw / 2, nh / 2),
              };
            }

            if ((s.type === 'polygon' || s.type === 'pen') && drag.handleType === 'vertex' && drag.vertexIndex !== undefined) {
              const nextPts = s.points.map((p, i) =>
                i === drag.vertexIndex ? { x: roundMm(pt.x), y: roundMm(pt.y) } : p
              );
              return { ...s, points: nextPts };
            }

            return s;
          }),
        false
      );
      return;
    }

    if (drag.kind === 'draw-line') {
      const snapped = findSnapPoint(rawMm, shapes, snap, snapThresholdMm);
      let target = snapped.point;
      if (e.shiftKey) {
        target = constrainAngle(drag.startMm, target, 15);
      }
      setCursorMm(target);
      setSnapFeedback(snapped.kind !== 'none' && snapped.kind !== 'grid' ? snapped : null);
      setDrag({ ...drag, currentMm: target });
      return;
    }

    if (drag.kind === 'draw-rect') {
      const snapped = findSnapPoint(rawMm, shapes, snap, snapThresholdMm);
      let target = snapped.point;
      if (e.shiftKey) {
        const dx = target.x - drag.startMm.x;
        const dy = target.y - drag.startMm.y;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        target = {
          x: roundMm(drag.startMm.x + Math.sign(dx || 1) * side),
          y: roundMm(drag.startMm.y + Math.sign(dy || 1) * side),
        };
      }
      setCursorMm(target);
      setSnapFeedback(snapped.kind !== 'none' && snapped.kind !== 'grid' ? snapped : null);
      setDrag({ ...drag, currentMm: target });
      return;
    }

    if (drag.kind === 'draw-circle') {
      const snapped = findSnapPoint(rawMm, shapes, snap, snapThresholdMm);
      setCursorMm(snapped.point);
      setSnapFeedback(snapped.kind !== 'none' && snapped.kind !== 'grid' ? snapped : null);
      setDrag({ ...drag, currentMm: snapped.point });
      return;
    }

    if (drag.kind === 'draw-pen') {
      const startPt = drag.points[0];
      const extraTarget =
        drag.points.length > 6 ? { point: startPt, label: 'Close Path' } : undefined;
      const snapped = findSnapPoint(
        rawMm,
        [],
        { snapToGrid: false, snapToPoints: Boolean(extraTarget), gridStep: snap.gridStep },
        snapThresholdMm,
        new Set(),
        extraTarget
      );
      const pt = { x: roundMm(snapped.point.x, 1), y: roundMm(snapped.point.y, 1) };
      setCursorMm(pt);
      setSnapFeedback(snapped.kind === 'start' ? snapped : null);

      const last = drag.points[drag.points.length - 1];
      if (distance(last, pt) >= Math.max(0.6, 2.5 / scale)) {
        setDrag({ ...drag, points: [...drag.points, pt] });
      }
    }
  };

  const handleMouseUp = () => {
    if (!drag) return;

    if (drag.kind === 'marquee') {
      const minX = Math.min(drag.startMm.x, drag.currentMm.x);
      const minY = Math.min(drag.startMm.y, drag.currentMm.y);
      const maxX = Math.max(drag.startMm.x, drag.currentMm.x);
      const maxY = Math.max(drag.startMm.y, drag.currentMm.y);
      if (maxX - minX > 1 || maxY - minY > 1) {
        const box: BoundingBox = {
          minX,
          minY,
          maxX,
          maxY,
          width: maxX - minX,
          height: maxY - minY,
          cx: (minX + maxX) / 2,
          cy: (minY + maxY) / 2,
        };
        const next = drag.additive ? new Set(selectedIds) : new Set<string>();
        for (const s of visibleShapes) {
          if (isShapeInMarquee(s, box)) next.add(s.id);
        }
        onSelectShapes(next);
      }
    } else if (drag.kind === 'move' || drag.kind === 'handle') {
      onCommitHistory(drag.origShapes);
    } else if (drag.kind === 'draw-line') {
      const len = distance(drag.startMm, drag.currentMm);
      if (len >= 0.8) {
        const lineCount = shapes.filter((s) => s.type === 'line').length + 1;
        const newLine: LineShape = {
          id: generateId('line'),
          type: 'line',
          name: `Line ${lineCount}`,
          operation: activeOperation,
          visible: true,
          x1: roundMm(drag.startMm.x),
          y1: roundMm(drag.startMm.y),
          x2: roundMm(drag.currentMm.x),
          y2: roundMm(drag.currentMm.y),
        };
        onAddShape(newLine);
      }
    } else if (drag.kind === 'draw-rect') {
      const x = Math.min(drag.startMm.x, drag.currentMm.x);
      const y = Math.min(drag.startMm.y, drag.currentMm.y);
      const width = Math.abs(drag.currentMm.x - drag.startMm.x);
      const height = Math.abs(drag.currentMm.y - drag.startMm.y);
      if (width >= 1 && height >= 1) {
        const rectCount = shapes.filter((s) => s.type === 'rectangle').length + 1;
        const newRect: RectShape = {
          id: generateId('rect'),
          type: 'rectangle',
          name: `Rectangle ${rectCount}`,
          operation: activeOperation,
          visible: true,
          x: roundMm(x),
          y: roundMm(y),
          width: roundMm(width),
          height: roundMm(height),
          cornerRadius: 0,
        };
        onAddShape(newRect);
      }
    } else if (drag.kind === 'draw-circle') {
      const r = distance(drag.centerMm, drag.currentMm);
      if (r >= 1) {
        const circleCount = shapes.filter((s) => s.type === 'circle').length + 1;
        const newCircle: CircleShape = {
          id: generateId('circ'),
          type: 'circle',
          name: `Circle ${circleCount}`,
          operation: activeOperation,
          visible: true,
          cx: roundMm(drag.centerMm.x),
          cy: roundMm(drag.centerMm.y),
          r: roundMm(r),
        };
        onAddShape(newCircle);
      }
    } else if (drag.kind === 'draw-pen') {
      if (drag.points.length >= 2) {
        const startPt = drag.points[0];
        const endPt = drag.points[drag.points.length - 1];
        const shouldClose =
          drag.points.length > 6 && distance(startPt, endPt) <= snapThresholdMm * 1.4;
        const simplified = simplifyPoints(
          shouldClose ? drag.points.slice(0, -1) : drag.points,
          Math.max(0.35, 1.4 / scale)
        );
        if (simplified.length >= 2) {
          const penCount = shapes.filter((s) => s.type === 'pen').length + 1;
          const newPen: PenShape = {
            id: generateId('pen'),
            type: 'pen',
            name: `Pen Path ${penCount}`,
            operation: activeOperation,
            visible: true,
            points: simplified,
            closed: shouldClose && simplified.length >= 3,
          };
          onAddShape(newPen);
        }
      }
    }

    setDrag(null);
    setSnapFeedback(null);
  };

  // Compute dynamic ruler ticks in mm
  const rulerTicks = useMemo(() => {
    const viewW = Math.max(100, viewportSize.width - RULER_SIZE);
    const viewH = Math.max(100, viewportSize.height - RULER_SIZE);
    const minX = Math.floor(-pan.x / scale);
    const maxX = Math.ceil((viewW - pan.x) / scale);
    const minY = Math.floor(-pan.y / scale);
    const maxY = Math.ceil((viewH - pan.y) / scale);

    // Choose major tick step in mm so ticks sit comfortably ~50-90px apart
    const targetMm = 65 / scale;
    const steps = [1, 2, 5, 10, 20, 50, 100, 200];
    const major = steps.find((s) => s >= targetMm) ?? 200;
    const minor = major >= 50 ? major / 5 : major >= 10 ? major / 2 : major;

    const xTicks: Array<{ mm: number; px: number; isMajor: boolean }> = [];
    const startX = Math.floor(minX / minor) * minor;
    for (let x = startX; x <= maxX; x += minor) {
      xTicks.push({ mm: x, px: x * scale + pan.x, isMajor: x % major === 0 });
    }

    const yTicks: Array<{ mm: number; px: number; isMajor: boolean }> = [];
    const startY = Math.floor(minY / minor) * minor;
    for (let y = startY; y <= maxY; y += minor) {
      yTicks.push({ mm: y, px: y * scale + pan.y, isMajor: y % major === 0 });
    }

    return { xTicks, yTicks };
  }, [viewportSize, pan, scale]);

  // Live drawing preview label
  const liveReadout = useMemo(() => {
    if (!drag) return null;
    if (drag.kind === 'draw-line') {
      const len = distance(drag.startMm, drag.currentMm);
      const ang = lineAngleDeg(drag.startMm, drag.currentMm);
      return {
        pos: mmToScreen(drag.currentMm),
        text: `L ${len.toFixed(1)} mm · ${ang.toFixed(1)}°`,
      };
    }
    if (drag.kind === 'draw-rect') {
      const w = Math.abs(drag.currentMm.x - drag.startMm.x);
      const h = Math.abs(drag.currentMm.y - drag.startMm.y);
      return {
        pos: mmToScreen(drag.currentMm),
        text: `${w.toFixed(1)} × ${h.toFixed(1)} mm`,
      };
    }
    if (drag.kind === 'draw-circle') {
      const r = distance(drag.centerMm, drag.currentMm);
      return {
        pos: mmToScreen(drag.currentMm),
        text: `Ø ${(r * 2).toFixed(1)} mm (R ${r.toFixed(1)})`,
      };
    }
    if (drag.kind === 'draw-pen' && drag.points.length > 1) {
      let total = 0;
      for (let i = 0; i < drag.points.length - 1; i++) {
        total += distance(drag.points[i], drag.points[i + 1]);
      }
      return {
        pos: mmToScreen(drag.points[drag.points.length - 1]),
        text: `Path ${total.toFixed(1)} mm`,
      };
    }
    return null;
  }, [drag, mmToScreen]);

  const cursorClass =
    drag?.kind === 'pan'
      ? 'cursor-grabbing'
      : activeTool === 'pan' || spacePressed
      ? 'cursor-grab'
      : activeTool === 'select'
      ? 'cursor-default'
      : 'cursor-crosshair';

  const commitInlineMeasurement = () => {
    if (!editingMeasurement) return;
    const parsed = parseFloat(editingMeasurement.inputValue);
    if (!isNaN(parsed) && parsed > 0) {
      onEditMeasurementValue(editingMeasurement.item, parsed);
    }
    setEditingMeasurement(null);
  };

  // Determine floating Join Polygon prompt position
  const floatingJoinTarget = useMemo(() => {
    if (selectedLines.length >= 2 && selectionBounds) {
      return {
        mode: 'selected' as const,
        count: selectedLines.length,
        screenPos: mmToScreen({ x: selectionBounds.cx, y: selectionBounds.minY }),
      };
    }
    return null;
  }, [selectedLines, selectionBounds, mmToScreen]);

  const gridMajor = Math.max(10, snap.gridStep * 2);
  const gridMinor = snap.gridStep;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 bg-slate-100 overflow-hidden select-none"
    >
      {/* Top-Left Ruler Origin Box */}
      <div
        className="absolute top-0 left-0 bg-white border-r border-b border-slate-200 z-20 flex items-center justify-center text-[9px] font-mono text-slate-400"
        style={{ width: RULER_SIZE, height: RULER_SIZE }}
      >
        mm
      </div>

      {/* Horizontal Top Ruler */}
      <div
        className="absolute top-0 right-0 bg-white border-b border-slate-200 z-10 overflow-hidden"
        style={{ left: RULER_SIZE, height: RULER_SIZE }}
      >
        <svg className="w-full h-full">
          {rulerTicks.xTicks.map((t) => (
            <g key={`rx-${t.mm}`} transform={`translate(${t.px}, 0)`}>
              <line
                x1={0}
                y1={t.isMajor ? 10 : 17}
                x2={0}
                y2={RULER_SIZE}
                stroke={t.isMajor ? '#94A3B8' : '#CBD5E1'}
                strokeWidth={1}
              />
              {t.isMajor && (
                <text
                  x={3}
                  y={10}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#64748B"
                >
                  {t.mm}
                </text>
              )}
            </g>
          ))}
          {cursorMm && (
            <line
              x1={cursorMm.x * scale + pan.x}
              y1={0}
              x2={cursorMm.x * scale + pan.x}
              y2={RULER_SIZE}
              stroke="#DC2626"
              strokeWidth={1.25}
            />
          )}
        </svg>
      </div>

      {/* Vertical Left Ruler */}
      <div
        className="absolute left-0 bottom-0 bg-white border-r border-slate-200 z-10 overflow-hidden"
        style={{ top: RULER_SIZE, width: RULER_SIZE }}
      >
        <svg className="w-full h-full">
          {rulerTicks.yTicks.map((t) => (
            <g key={`ry-${t.mm}`} transform={`translate(0, ${t.px})`}>
              <line
                x1={t.isMajor ? 10 : 17}
                y1={0}
                x2={RULER_SIZE}
                y2={0}
                stroke={t.isMajor ? '#94A3B8' : '#CBD5E1'}
                strokeWidth={1}
              />
              {t.isMajor && (
                <text
                  x={9}
                  y={-3}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fill="#64748B"
                  transform="rotate(-90 9 -3)"
                >
                  {t.mm}
                </text>
              )}
            </g>
          ))}
          {cursorMm && (
            <line
              x1={0}
              y1={cursorMm.y * scale + pan.y}
              x2={RULER_SIZE}
              y2={cursorMm.y * scale + pan.y}
              stroke="#DC2626"
              strokeWidth={1.25}
            />
          )}
        </svg>
      </div>

      {/* Main Interactive SVG Viewport */}
      <svg
        className={`absolute inset-0 ${cursorClass}`}
        style={{
          left: RULER_SIZE,
          top: RULER_SIZE,
          width: `calc(100% - ${RULER_SIZE}px)`,
          height: `calc(100% - ${RULER_SIZE}px)`,
        }}
        onWheel={handleWheel}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setCursorMm(null);
          setSnapFeedback(null);
        }}
      >
        <defs>
          <pattern
            id="cad-grid-minor"
            width={gridMinor * scale}
            height={gridMinor * scale}
            patternUnits="userSpaceOnUse"
            x={pan.x}
            y={pan.y}
          >
            <path
              d={`M ${gridMinor * scale} 0 L 0 0 0 ${gridMinor * scale}`}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth={1}
            />
          </pattern>
          <pattern
            id="cad-grid-major"
            width={gridMajor * scale}
            height={gridMajor * scale}
            patternUnits="userSpaceOnUse"
            x={pan.x}
            y={pan.y}
          >
            <rect width={gridMajor * scale} height={gridMajor * scale} fill="url(#cad-grid-minor)" />
            <path
              d={`M ${gridMajor * scale} 0 L 0 0 0 ${gridMajor * scale}`}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth={1}
            />
          </pattern>
        </defs>

        {/* World Space Group (1 unit = 1 mm, scaled cleanly to screen pixels) */}
        <g transform={`translate(${pan.x}, ${pan.y})`}>
          {/* Laser Material Sheet Bed */}
          <rect
            x={0}
            y={0}
            width={sheet.width * scale}
            height={sheet.height * scale}
            fill="#FFFFFF"
            stroke="#CBD5E1"
            strokeWidth={1.25}
            style={{ filter: 'drop-shadow(0 1px 4px rgba(15, 23, 42, 0.06))' }}
          />
          <rect
            x={0}
            y={0}
            width={sheet.width * scale}
            height={sheet.height * scale}
            fill="url(#cad-grid-major)"
            pointerEvents="none"
          />

          {/* Bed Origin Crosshair (0,0 mm) */}
          <g pointerEvents="none">
            <line x1={-6} y1={0} x2={6} y2={0} stroke="#94A3B8" strokeWidth={1} />
            <line x1={0} y1={-6} x2={0} y2={6} stroke="#94A3B8" strokeWidth={1} />
            <text
              x={sheet.width * scale - 4}
              y={sheet.height * scale + 14}
              textAnchor="end"
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              Bed {sheet.width} × {sheet.height} mm
            </text>
          </g>

          {/* Render All Visible Vector Shapes */}
          {visibleShapes.map((shape) => {
            const isSelected = selectedIds.has(shape.id);
            const opColor = LASER_OPERATION_META[shape.operation].color;
            const strokeW = isSelected ? 2.2 : 1.65;
            const hitStrokeW = Math.max(12, 6 * scale * 0.25);

            if (shape.type === 'line') {
              return (
                <g key={shape.id} onMouseDown={(e) => handleShapeMouseDown(e, shape)}>
                  <line
                    x1={shape.x1 * scale}
                    y1={shape.y1 * scale}
                    x2={shape.x2 * scale}
                    y2={shape.y2 * scale}
                    stroke="transparent"
                    strokeWidth={hitStrokeW}
                    className={activeTool === 'select' ? 'cursor-move' : ''}
                  />
                  {isSelected && (
                    <line
                      x1={shape.x1 * scale}
                      y1={shape.y1 * scale}
                      x2={shape.x2 * scale}
                      y2={shape.y2 * scale}
                      stroke="#2563EB"
                      strokeOpacity={0.22}
                      strokeWidth={7}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )}
                  <line
                    x1={shape.x1 * scale}
                    y1={shape.y1 * scale}
                    x2={shape.x2 * scale}
                    y2={shape.y2 * scale}
                    stroke={opColor}
                    strokeWidth={strokeW}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                </g>
              );
            }

            if (shape.type === 'rectangle') {
              return (
                <g key={shape.id} onMouseDown={(e) => handleShapeMouseDown(e, shape)}>
                  <rect
                    x={shape.x * scale}
                    y={shape.y * scale}
                    width={shape.width * scale}
                    height={shape.height * scale}
                    rx={shape.cornerRadius * scale}
                    ry={shape.cornerRadius * scale}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={hitStrokeW}
                    className={activeTool === 'select' ? 'cursor-move' : ''}
                  />
                  {isSelected && (
                    <rect
                      x={shape.x * scale}
                      y={shape.y * scale}
                      width={shape.width * scale}
                      height={shape.height * scale}
                      rx={shape.cornerRadius * scale}
                      ry={shape.cornerRadius * scale}
                      fill="rgba(37, 99, 235, 0.04)"
                      stroke="#2563EB"
                      strokeOpacity={0.28}
                      strokeWidth={6}
                      pointerEvents="none"
                    />
                  )}
                  <rect
                    x={shape.x * scale}
                    y={shape.y * scale}
                    width={shape.width * scale}
                    height={shape.height * scale}
                    rx={shape.cornerRadius * scale}
                    ry={shape.cornerRadius * scale}
                    fill={shape.operation === 'engrave' ? 'rgba(15, 23, 42, 0.06)' : 'none'}
                    stroke={opColor}
                    strokeWidth={strokeW}
                    pointerEvents="none"
                  />
                </g>
              );
            }

            if (shape.type === 'circle') {
              return (
                <g key={shape.id} onMouseDown={(e) => handleShapeMouseDown(e, shape)}>
                  <circle
                    cx={shape.cx * scale}
                    cy={shape.cy * scale}
                    r={shape.r * scale}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={hitStrokeW}
                    className={activeTool === 'select' ? 'cursor-move' : ''}
                  />
                  {isSelected && (
                    <circle
                      cx={shape.cx * scale}
                      cy={shape.cy * scale}
                      r={shape.r * scale}
                      fill="rgba(37, 99, 235, 0.04)"
                      stroke="#2563EB"
                      strokeOpacity={0.28}
                      strokeWidth={6}
                      pointerEvents="none"
                    />
                  )}
                  <circle
                    cx={shape.cx * scale}
                    cy={shape.cy * scale}
                    r={shape.r * scale}
                    fill={shape.operation === 'engrave' ? 'rgba(15, 23, 42, 0.06)' : 'none'}
                    stroke={opColor}
                    strokeWidth={strokeW}
                    pointerEvents="none"
                  />
                  {/* Subtle center cross for circles */}
                  <g pointerEvents="none" opacity={isSelected ? 0.8 : 0.35}>
                    <line
                      x1={shape.cx * scale - 3}
                      y1={shape.cy * scale}
                      x2={shape.cx * scale + 3}
                      y2={shape.cy * scale}
                      stroke="#64748B"
                      strokeWidth={1}
                    />
                    <line
                      x1={shape.cx * scale}
                      y1={shape.cy * scale - 3}
                      x2={shape.cx * scale}
                      y2={shape.cy * scale + 3}
                      stroke="#64748B"
                      strokeWidth={1}
                    />
                  </g>
                </g>
              );
            }

            if (shape.type === 'polygon' || shape.type === 'pen') {
              const scaledPts = shape.points.map((p) => ({
                x: p.x * scale,
                y: p.y * scale,
              }));
              const d = buildPointsPathD(scaledPts, shape.closed);
              const fillColor =
                shape.closed && shape.operation === 'engrave'
                  ? 'rgba(15, 23, 42, 0.07)'
                  : shape.closed && shape.type === 'polygon'
                  ? 'rgba(220, 38, 38, 0.03)'
                  : 'none';
              return (
                <g key={shape.id} onMouseDown={(e) => handleShapeMouseDown(e, shape)}>
                  <path
                    d={d}
                    fill={shape.closed ? 'transparent' : 'none'}
                    stroke="transparent"
                    strokeWidth={hitStrokeW}
                    className={activeTool === 'select' ? 'cursor-move' : ''}
                  />
                  {isSelected && (
                    <path
                      d={d}
                      fill={shape.closed ? 'rgba(37, 99, 235, 0.05)' : 'none'}
                      stroke="#2563EB"
                      strokeOpacity={0.28}
                      strokeWidth={6}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )}
                  <path
                    d={d}
                    fill={fillColor}
                    stroke={opColor}
                    strokeWidth={strokeW}
                    strokeLinejoin={shape.type === 'polygon' ? 'miter' : 'round'}
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                </g>
              );
            }

            return null;
          })}

          {/* Millimeter Measurement Annotations Overlay */}
          {showMeasurements &&
            allMeasurements.map((m) => {
              const isSelectedMeas = selectedMeasurementIds.has(m.id);
              const isParentSelected = selectedIds.has(m.shapeId);
              // Show all measurements if selected, or parent selected, or always show clean subtle dims
              const strokeColor = isSelectedMeas
                ? '#0F172A'
                : isParentSelected
                ? '#2563EB'
                : '#94A3B8';
              const textBg = isSelectedMeas
                ? '#0F172A'
                : isParentSelected
                ? '#EFF6FF'
                : '#FFFFFF';
              const textFill = isSelectedMeas
                ? '#FFFFFF'
                : isParentSelected
                ? '#1D4ED8'
                : '#475569';
              const borderStroke = isSelectedMeas
                ? '#0F172A'
                : isParentSelected
                ? '#93C5FD'
                : '#CBD5E1';

              const x1 = m.p1.x * scale;
              const y1 = m.p1.y * scale;
              const x2 = m.p2.x * scale;
              const y2 = m.p2.y * scale;
              const lx = m.labelPos.x * scale;
              const ly = m.labelPos.y * scale;
              const boxW = Math.max(46, m.label.length * 6.5 + 12);
              const boxH = 18;

              return (
                <g key={m.id}>
                  {/* Extension lines */}
                  {m.ext1 && (
                    <line
                      x1={m.ext1.x * scale}
                      y1={m.ext1.y * scale}
                      x2={x1}
                      y2={y1}
                      stroke={strokeColor}
                      strokeOpacity={0.45}
                      strokeWidth={0.9}
                      strokeDasharray="3 3"
                      pointerEvents="none"
                    />
                  )}
                  {m.ext2 && (
                    <line
                      x1={m.ext2.x * scale}
                      y1={m.ext2.y * scale}
                      x2={x2}
                      y2={y2}
                      stroke={strokeColor}
                      strokeOpacity={0.45}
                      strokeWidth={0.9}
                      strokeDasharray="3 3"
                      pointerEvents="none"
                    />
                  )}
                  {/* Dimension line & endpoints */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={strokeColor}
                    strokeWidth={isSelectedMeas ? 1.35 : 1}
                    pointerEvents="none"
                  />
                  <circle cx={x1} cy={y1} r={2.2} fill={strokeColor} pointerEvents="none" />
                  <circle cx={x2} cy={y2} r={2.2} fill={strokeColor} pointerEvents="none" />

                  {/* Clickable Measurement Tag (Click = select for SVG export, Double-click = edit mm) */}
                  <g
                    transform={`translate(${lx}, ${ly})`}
                    className="cursor-pointer"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMeasurement(m.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (m.editable) {
                        setEditingMeasurement({
                          item: m,
                          inputValue: m.valueMm.toString(),
                        });
                      }
                    }}
                  >
                    <title>
                      {isSelectedMeas
                        ? 'Selected for SVG export · Click to deselect · Double-click to edit mm'
                        : 'Click to select measurement for SVG export · Double-click to edit mm'}
                    </title>
                    <rect
                      x={-boxW / 2}
                      y={-boxH / 2}
                      width={boxW}
                      height={boxH}
                      rx={3}
                      fill={textBg}
                      stroke={borderStroke}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={10}
                      fontWeight={isSelectedMeas ? 600 : 500}
                      fontFamily="JetBrains Mono, monospace"
                      fill={textFill}
                    >
                      {m.label}
                    </text>
                  </g>
                </g>
              );
            })}

          {/* Interactive Transform / Vertex Handles for Single Selected Shape */}
          {activeTool === 'select' &&
            selectedIds.size === 1 &&
            visibleShapes
              .filter((s) => selectedIds.has(s.id))
              .map((shape) => {
                if (shape.type === 'line') {
                  return (
                    <g key={`h-${shape.id}`}>
                      {[
                        { key: 'p1', x: shape.x1, y: shape.y1 },
                        { key: 'p2', x: shape.x2, y: shape.y2 },
                      ].map((pt) => (
                        <circle
                          key={pt.key}
                          cx={pt.x * scale}
                          cy={pt.y * scale}
                          r={5}
                          fill="#FFFFFF"
                          stroke="#2563EB"
                          strokeWidth={1.75}
                          className="cursor-crosshair"
                          onMouseDown={(e) =>
                            handleControlHandleMouseDown(e, shape.id, pt.key)
                          }
                        />
                      ))}
                    </g>
                  );
                }

                if (shape.type === 'rectangle') {
                  const handles = [
                    { key: 'nw', x: shape.x, y: shape.y, cur: 'cursor-nwse-resize' },
                    { key: 'ne', x: shape.x + shape.width, y: shape.y, cur: 'cursor-nesw-resize' },
                    {
                      key: 'se',
                      x: shape.x + shape.width,
                      y: shape.y + shape.height,
                      cur: 'cursor-nwse-resize',
                    },
                    { key: 'sw', x: shape.x, y: shape.y + shape.height, cur: 'cursor-nesw-resize' },
                  ];
                  return (
                    <g key={`h-${shape.id}`}>
                      {handles.map((h) => (
                        <rect
                          key={h.key}
                          x={h.x * scale - 4}
                          y={h.y * scale - 4}
                          width={8}
                          height={8}
                          rx={1.5}
                          fill="#FFFFFF"
                          stroke="#2563EB"
                          strokeWidth={1.5}
                          className={h.cur}
                          onMouseDown={(e) =>
                            handleControlHandleMouseDown(e, shape.id, h.key)
                          }
                        />
                      ))}
                    </g>
                  );
                }

                if (shape.type === 'circle') {
                  return (
                    <g key={`h-${shape.id}`}>
                      <line
                        x1={shape.cx * scale}
                        y1={shape.cy * scale}
                        x2={(shape.cx + shape.r) * scale}
                        y2={shape.cy * scale}
                        stroke="#2563EB"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        pointerEvents="none"
                      />
                      <circle
                        cx={(shape.cx + shape.r) * scale}
                        cy={shape.cy * scale}
                        r={5}
                        fill="#FFFFFF"
                        stroke="#2563EB"
                        strokeWidth={1.75}
                        className="cursor-ew-resize"
                        onMouseDown={(e) =>
                          handleControlHandleMouseDown(e, shape.id, 'radius')
                        }
                      />
                    </g>
                  );
                }

                if (shape.type === 'polygon' || (shape.type === 'pen' && shape.points.length <= 24)) {
                  return (
                    <g key={`h-${shape.id}`}>
                      {shape.points.map((pt, idx) => (
                        <circle
                          key={`${shape.id}-v-${idx}`}
                          cx={pt.x * scale}
                          cy={pt.y * scale}
                          r={4.5}
                          fill="#FFFFFF"
                          stroke="#2563EB"
                          strokeWidth={1.6}
                          className="cursor-move"
                          onMouseDown={(e) =>
                            handleControlHandleMouseDown(e, shape.id, 'vertex', idx)
                          }
                        />
                      ))}
                    </g>
                  );
                }

                return null;
              })}

          {/* Multi-Selection Bounding Box */}
          {activeTool === 'select' && selectedIds.size > 1 && selectionBounds && (
            <rect
              x={selectionBounds.minX * scale - 4}
              y={selectionBounds.minY * scale - 4}
              width={selectionBounds.width * scale + 8}
              height={selectionBounds.height * scale + 8}
              fill="none"
              stroke="#2563EB"
              strokeWidth={1.25}
              strokeDasharray="5 4"
              pointerEvents="none"
            />
          )}

          {/* Live Drawing Previews */}
          {drag?.kind === 'draw-line' && (
            <line
              x1={drag.startMm.x * scale}
              y1={drag.startMm.y * scale}
              x2={drag.currentMm.x * scale}
              y2={drag.currentMm.y * scale}
              stroke={LASER_OPERATION_META[activeOperation].color}
              strokeWidth={1.75}
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )}

          {drag?.kind === 'draw-rect' && (
            <rect
              x={Math.min(drag.startMm.x, drag.currentMm.x) * scale}
              y={Math.min(drag.startMm.y, drag.currentMm.y) * scale}
              width={Math.abs(drag.currentMm.x - drag.startMm.x) * scale}
              height={Math.abs(drag.currentMm.y - drag.startMm.y) * scale}
              fill="rgba(220, 38, 38, 0.04)"
              stroke={LASER_OPERATION_META[activeOperation].color}
              strokeWidth={1.75}
              strokeDasharray="5 3"
              pointerEvents="none"
            />
          )}

          {drag?.kind === 'draw-circle' && (
            <g pointerEvents="none">
              <circle
                cx={drag.centerMm.x * scale}
                cy={drag.centerMm.y * scale}
                r={distance(drag.centerMm, drag.currentMm) * scale}
                fill="rgba(220, 38, 38, 0.04)"
                stroke={LASER_OPERATION_META[activeOperation].color}
                strokeWidth={1.75}
                strokeDasharray="5 3"
              />
              <line
                x1={drag.centerMm.x * scale}
                y1={drag.centerMm.y * scale}
                x2={drag.currentMm.x * scale}
                y2={drag.currentMm.y * scale}
                stroke="#64748B"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            </g>
          )}

          {drag?.kind === 'draw-pen' && drag.points.length > 1 && (
            <path
              d={buildPointsPathD(
                drag.points.map((p) => ({ x: p.x * scale, y: p.y * scale })),
                false
              )}
              fill="none"
              stroke={LASER_OPERATION_META[activeOperation].color}
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}

          {/* Marquee Selection Rectangle */}
          {drag?.kind === 'marquee' && (
            <rect
              x={Math.min(drag.startMm.x, drag.currentMm.x) * scale}
              y={Math.min(drag.startMm.y, drag.currentMm.y) * scale}
              width={Math.abs(drag.currentMm.x - drag.startMm.x) * scale}
              height={Math.abs(drag.currentMm.y - drag.startMm.y) * scale}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="#2563EB"
              strokeWidth={1}
              pointerEvents="none"
            />
          )}

          {/* Magnetic Snap Target Ring */}
          {snapFeedback && (
            <g
              transform={`translate(${snapFeedback.point.x * scale}, ${snapFeedback.point.y * scale})`}
              pointerEvents="none"
            >
              <circle
                cx={0}
                cy={0}
                r={6}
                fill="none"
                stroke={snapFeedback.kind === 'start' ? '#16A34A' : '#0284C7'}
                strokeWidth={1.75}
              />
              <circle
                cx={0}
                cy={0}
                r={2}
                fill={snapFeedback.kind === 'start' ? '#16A34A' : '#0284C7'}
              />
              {snapFeedback.label && (
                <text
                  x={9}
                  y={-7}
                  fontSize={10}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight={600}
                  fill={snapFeedback.kind === 'start' ? '#15803D' : '#0369A1'}
                >
                  {snapFeedback.label}
                </text>
              )}
            </g>
          )}
        </g>
      </svg>

      {/* Live Cursor Drawing Dimension HUD */}
      {liveReadout && (
        <div
          className="pointer-events-none absolute z-30 bg-slate-900 text-white text-[11px] font-mono tabular-nums px-2 py-1 rounded-sm shadow-sm whitespace-nowrap"
          style={{
            left: Math.min(viewportSize.width - 150, RULER_SIZE + liveReadout.pos.x + 14),
            top: Math.max(RULER_SIZE + 8, RULER_SIZE + liveReadout.pos.y - 28),
          }}
        >
          {liveReadout.text}
        </div>
      )}

      {/* Inline Measurement Double-Click Editor */}
      {editingMeasurement && (
        <div
          className="absolute z-40 bg-white border border-slate-900 rounded-md shadow-lg p-1.5 flex items-center gap-1.5"
          style={{
            left: Math.max(
              RULER_SIZE + 8,
              Math.min(
                viewportSize.width - 180,
                RULER_SIZE + editingMeasurement.item.labelPos.x * scale + pan.x - 68
              )
            ),
            top: Math.max(
              RULER_SIZE + 8,
              RULER_SIZE + editingMeasurement.item.labelPos.y * scale + pan.y - 18
            ),
          }}
        >
          <input
            type="number"
            step="0.5"
            autoFocus
            value={editingMeasurement.inputValue}
            onChange={(e) =>
              setEditingMeasurement({ ...editingMeasurement, inputValue: e.target.value })
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitInlineMeasurement();
              if (e.key === 'Escape') setEditingMeasurement(null);
            }}
            onBlur={commitInlineMeasurement}
            className="w-20 h-7 px-2 text-xs font-mono tabular-nums text-slate-900 border border-slate-200 rounded-xs focus:outline-none focus:border-slate-900"
          />
          <span className="text-[11px] font-mono text-slate-500 pr-1">mm</span>
        </div>
      )}

      {/* Contextual Floating Action: Join Selected Lines into Polygon */}
      {floatingJoinTarget && (
        <div
          className="absolute z-30 -translate-x-1/2"
          style={{
            left: Math.max(
              RULER_SIZE + 110,
              Math.min(viewportSize.width - 120, RULER_SIZE + floatingJoinTarget.screenPos.x)
            ),
            top: Math.max(RULER_SIZE + 10, RULER_SIZE + floatingJoinTarget.screenPos.y - 46),
          }}
        >
          <button
            type="button"
            onClick={onJoinSelectedLines}
            className="h-8 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md shadow-md flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Pentagon className="w-3.5 h-3.5 text-red-400" />
            <span>Join {floatingJoinTarget.count} Lines into Polygon</span>
          </button>
        </div>
      )}

      {/* Smart Banner for Touching Unjoined Lines (when not already multi-selected) */}
      {!floatingJoinTarget && connectedLineGroups.length > 0 && (
        <div className="absolute top-9 right-4 z-20 bg-white border border-slate-200 rounded-md shadow-xs px-3 py-2 flex items-center gap-3">
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-slate-900">
              {connectedLineGroups[0].length} connected lines
            </span>{' '}
            detected
          </div>
          <button
            type="button"
            onClick={() => onJoinGroupLines(connectedLineGroups[0].map((l) => l.id))}
            className="h-7 px-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium rounded-sm flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Pentagon className="w-3 h-3" />
            <span>Join into Polygon</span>
          </button>
        </div>
      )}

      {/* Bottom-Left Subtle Coordinate & Zoom HUD */}
      <div className="absolute bottom-3 left-9 z-20 flex items-center gap-2 bg-white/95 border border-slate-200 rounded-md px-2.5 py-1.5 text-[11px] font-mono tabular-nums text-slate-600">
        <span>
          X {cursorMm ? cursorMm.x.toFixed(1) : '—'} · Y {cursorMm ? cursorMm.y.toFixed(1) : '—'} mm
        </span>
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <button
          type="button"
          onClick={() => onZoomPanChange(Math.max(0.25, zoom / 1.2), pan)}
          className="hover:text-slate-900 cursor-pointer"
          title="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="w-10 text-center text-slate-800">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => onZoomPanChange(Math.min(8, zoom * 1.2), pan)}
          className="hover:text-slate-900 cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
