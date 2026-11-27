/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasStage } from './components/CanvasStage';
import { ExportSvgModal } from './components/ExportSvgModal';
import { InspectorPanel } from './components/InspectorPanel';
import { ToolRail } from './components/ToolRail';
import { TopBar } from './components/TopBar';
import {
  ExportFormat,
  LaserOperation,
  LineShape,
  MeasurementItem,
  Point,
  PolygonShape,
  Shape,
  SheetConfig,
  SnapSettings,
  ToolType,
} from './types/cad';
import {
  applyMeasurementEdit,
  explodePolygonToLines,
  findConnectedLineGroups,
  generateId,
  getShapeMeasurements,
  joinLinesToPolygon,
  translateShape,
} from './utils/geometry';
import { DESIGN_TEMPLATES } from './utils/templates';

const INITIAL_TEMPLATE = DESIGN_TEMPLATES[0];

export default function App() {
  const [shapes, setShapes] = useState<Shape[]>(INITIAL_TEMPLATE.shapes);
  const [historyPast, setHistoryPast] = useState<Shape[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<Shape[][]>([]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedMeasurementIds, setSelectedMeasurementIds] = useState<Set<string>>(
    () => new Set(INITIAL_TEMPLATE.defaultSelectedMeasurements)
  );

  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [activeOperation, setActiveOperation] = useState<LaserOperation>('cut');
  const [showMeasurements, setShowMeasurements] = useState<boolean>(true);
  const [sheet, setSheet] = useState<SheetConfig>(INITIAL_TEMPLATE.sheet);
  const [snap, setSnap] = useState<SnapSettings>({
    snapToGrid: true,
    snapToPoints: true,
    gridStep: 5,
  });

  const [zoom, setZoom] = useState<number>(0.88);
  const [pan, setPan] = useState<Point>({ x: 48, y: 42 });
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('svg');
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!window.vdesignlabDesktop?.onMenuExport) return;
    return window.vdesignlabDesktop.onMenuExport((fmt) => {
      if (fmt) setExportFormat(fmt);
      setIsExportOpen(true);
    });
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3200);
  }, []);

  const pushHistory = useCallback((prevShapes: Shape[]) => {
    setHistoryPast((past) => [...past.slice(-49), prevShapes]);
    setHistoryFuture([]);
  }, []);

  const fitBedToViewport = useCallback(
    (targetSheet: SheetConfig = sheet) => {
      const availW = Math.max(320, window.innerWidth - 74 - 312 - 24 - 80);
      const availH = Math.max(240, window.innerHeight - 52 - 24 - 80);
      const basePxPerMm = 3.2;
      const zoomX = availW / (targetSheet.width * basePxPerMm);
      const zoomY = availH / (targetSheet.height * basePxPerMm);
      const nextZoom = Math.min(2.2, Math.max(0.3, Math.min(zoomX, zoomY)));
      const scale = basePxPerMm * nextZoom;
      const nextPan = {
        x: Math.round((availW + 80 - targetSheet.width * scale) / 2),
        y: Math.round((availH + 80 - targetSheet.height * scale) / 2),
      };
      setZoom(nextZoom);
      setPan(nextPan);
    },
    [sheet]
  );

  useEffect(() => {
    fitBedToViewport(INITIAL_TEMPLATE.sheet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectedLineGroups = useMemo(
    () => findConnectedLineGroups(shapes, 2.5),
    [shapes]
  );

  const selectedLines = useMemo(
    () => shapes.filter((s): s is LineShape => s.type === 'line' && selectedIds.has(s.id)),
    [shapes, selectedIds]
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((future) => [shapes, ...future]);
      setShapes(previous);
      setSelectedIds(new Set());
      return past.slice(0, -1);
    });
  }, [shapes]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((past) => [...past, shapes]);
      setShapes(next);
      setSelectedIds(new Set());
      return future.slice(1);
    });
  }, [shapes]);

  const handleAddShape = useCallback(
    (newShape: Shape) => {
      pushHistory(shapes);
      setShapes((prev) => [...prev, newShape]);
      setSelectedIds(new Set([newShape.id]));

      // Automatically select primary measurement(s) of newly drawn shape so users can export immediately
      const newDims = getShapeMeasurements(newShape);
      if (newDims.length > 0 && newDims.length <= 2) {
        setSelectedMeasurementIds((prev) => {
          const next = new Set(prev);
          for (const d of newDims) next.add(d.id);
          return next;
        });
      }
    },
    [shapes, pushHistory]
  );

  const handleUpdateShapes = useCallback(
    (updater: (prev: Shape[]) => Shape[], commitHistory = true) => {
      setShapes((prev) => {
        if (commitHistory) pushHistory(prev);
        return updater(prev);
      });
    },
    [pushHistory]
  );

  const handleUpdateSingleShape = useCallback(
    (id: string, updater: (s: Shape) => Shape) => {
      setShapes((prev) => {
        pushHistory(prev);
        return prev.map((s) => (s.id === id ? updater(s) : s));
      });
    },
    [pushHistory]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    pushHistory(shapes);
    setShapes((prev) => prev.filter((s) => !selectedIds.has(s.id)));
    setSelectedMeasurementIds((prev) => {
      const next = new Set<string>();
      for (const mid of prev) {
        const shapeId = mid.split(':')[1];
        if (!selectedIds.has(shapeId)) next.add(mid);
      }
      return next;
    });
    setSelectedIds(new Set());
  }, [selectedIds, shapes, pushHistory]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    pushHistory(shapes);
    const clones: Shape[] = [];
    const nextSel = new Set<string>();
    for (const s of shapes) {
      if (selectedIds.has(s.id)) {
        const copy = translateShape(
          { ...s, id: generateId(s.type.slice(0, 4)), name: `${s.name} Copy` },
          10,
          10
        );
        clones.push(copy);
        nextSel.add(copy.id);
      }
    }
    setShapes((prev) => [...prev, ...clones]);
    setSelectedIds(nextSel);
    showNotice(`Duplicated ${clones.length} ${clones.length === 1 ? 'shape' : 'shapes'}`);
  }, [selectedIds, shapes, pushHistory, showNotice]);

  const joinLineIdsIntoPolygon = useCallback(
    (lineIds: string[]) => {
      const targetIdSet = new Set(lineIds);
      const lines = shapes.filter(
        (s): s is LineShape => s.type === 'line' && targetIdSet.has(s.id)
      );
      if (lines.length < 2) {
        showNotice('Select at least 2 lines to join into a polygon');
        return;
      }

      const polyCount = shapes.filter((s) => s.type === 'polygon').length + 1;
      const joined = joinLinesToPolygon(lines, 3.0, `Polygon ${polyCount}`);
      if (!joined) {
        showNotice('Could not join lines — need at least 3 distinct vertices');
        return;
      }

      pushHistory(shapes);
      setShapes((prev) => [...prev.filter((s) => !targetIdSet.has(s.id)), joined]);
      setSelectedIds(new Set([joined.id]));

      // Clean old line measurement selections and auto-select the new polygon edge measurements
      const polyDims = getShapeMeasurements(joined);
      setSelectedMeasurementIds((prev) => {
        const next = new Set<string>();
        for (const mid of prev) {
          const shapeId = mid.split(':')[1];
          if (!targetIdSet.has(shapeId)) next.add(mid);
        }
        for (const d of polyDims) next.add(d.id);
        return next;
      });

      setActiveTool('select');
      showNotice(`Joined ${lines.length} lines into a closed ${joined.points.length}-vertex polygon`);
    },
    [shapes, pushHistory, showNotice]
  );

  const handleJoinAction = useCallback(() => {
    if (selectedLines.length >= 2) {
      joinLineIdsIntoPolygon(selectedLines.map((l) => l.id));
    } else if (connectedLineGroups.length > 0) {
      joinLineIdsIntoPolygon(connectedLineGroups[0].map((l) => l.id));
    } else {
      showNotice('Draw touching lines or Shift+Click 2+ lines to join into a polygon');
    }
  }, [selectedLines, connectedLineGroups, joinLineIdsIntoPolygon, showNotice]);

  const handleExplodePolygon = useCallback(
    (polygonId: string) => {
      const poly = shapes.find(
        (s): s is PolygonShape => s.id === polygonId && s.type === 'polygon'
      );
      if (!poly) return;
      const lines = explodePolygonToLines(poly);
      pushHistory(shapes);
      setShapes((prev) => [...prev.filter((s) => s.id !== polygonId), ...lines]);
      setSelectedIds(new Set(lines.map((l) => l.id)));
      showNotice(`Exploded polygon into ${lines.length} editable lines`);
    },
    [shapes, pushHistory, showNotice]
  );

  const handleToggleMeasurement = useCallback((measurementId: string) => {
    setSelectedMeasurementIds((prev) => {
      const next = new Set(prev);
      if (next.has(measurementId)) next.delete(measurementId);
      else next.add(measurementId);
      return next;
    });
  }, []);

  const handleEditMeasurementValue = useCallback(
    (measurement: MeasurementItem, newValueMm: number) => {
      setShapes((prev) => {
        pushHistory(prev);
        return prev.map((s) =>
          s.id === measurement.shapeId ? applyMeasurementEdit(s, measurement, newValueMm) : s
        );
      });
    },
    [pushHistory]
  );

  const handleLoadTemplate = useCallback(
    (templateId: string) => {
      const tpl = DESIGN_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      pushHistory(shapes);
      setSheet(tpl.sheet);
      setSnap((prev) => ({ ...prev, gridStep: tpl.sheet.gridStep }));
      setShapes(tpl.shapes);
      setSelectedIds(new Set());
      setSelectedMeasurementIds(new Set(tpl.defaultSelectedMeasurements));
      fitBedToViewport(tpl.sheet);
      showNotice(`Loaded template: ${tpl.name}`);
    },
    [shapes, pushHistory, fitBedToViewport, showNotice]
  );

  const handleClearAll = useCallback(() => {
    if (shapes.length === 0) return;
    pushHistory(shapes);
    setShapes([]);
    setSelectedIds(new Set());
    setSelectedMeasurementIds(new Set());
    showNotice('Cleared cutting bed');
  }, [shapes, pushHistory, showNotice]);

  // Global keyboard shortcuts
  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isExportOpen || isInputFocused(e.target)) return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedIds(new Set(shapes.filter((s) => s.visible).map((s) => s.id)));
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      // Precision mm nudging with Arrow keys
      if (
        selectedIds.size > 0 &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        handleUpdateShapes(
          (prev) => prev.map((s) => (selectedIds.has(s.id) ? translateShape(s, dx, dy) : s)),
          true
        );
        return;
      }

      if (mod) return;

      if (key === 'v') setActiveTool('select');
      else if (key === 'h') setActiveTool('pan');
      else if (key === 'p') setActiveTool('pen');
      else if (key === 'l') setActiveTool('line');
      else if (key === 'r') setActiveTool('rectangle');
      else if (key === 'c') setActiveTool('circle');
      else if (key === 'j') handleJoinAction();
      else if (key === 'm') setShowMeasurements((v) => !v);
      else if (key === 'g') setSnap((s) => ({ ...s, snapToGrid: !s.snapToGrid }));
      else if (key === 's') setSnap((s) => ({ ...s, snapToPoints: !s.snapToPoints }));
      else if (key === '0') fitBedToViewport();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isExportOpen,
    shapes,
    selectedIds,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleUpdateShapes,
    handleJoinAction,
    fitBedToViewport,
  ]);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 text-slate-900 overflow-hidden">
      <TopBar
        sheet={sheet}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        zoom={zoom}
        selectedMeasurementCount={selectedMeasurementIds.size}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onFitView={() => fitBedToViewport()}
        onLoadTemplate={handleLoadTemplate}
        onClearAll={handleClearAll}
        onOpenExport={() => setIsExportOpen(true)}
      />

      <div className="flex-1 flex min-h-0 relative">
        <ToolRail
          activeTool={activeTool}
          activeOperation={activeOperation}
          snap={snap}
          showMeasurements={showMeasurements}
          canJoinSelectedLines={selectedLines.length >= 2}
          joinableGroupCount={connectedLineGroups.length}
          onSelectTool={setActiveTool}
          onSelectOperation={setActiveOperation}
          onToggleGridSnap={() => setSnap((s) => ({ ...s, snapToGrid: !s.snapToGrid }))}
          onTogglePointSnap={() => setSnap((s) => ({ ...s, snapToPoints: !s.snapToPoints }))}
          onToggleMeasurements={() => setShowMeasurements((v) => !v)}
          onJoinAction={handleJoinAction}
        />

        <CanvasStage
          shapes={shapes}
          selectedIds={selectedIds}
          selectedMeasurementIds={selectedMeasurementIds}
          activeTool={activeTool}
          activeOperation={activeOperation}
          sheet={sheet}
          snap={snap}
          showMeasurements={showMeasurements}
          zoom={zoom}
          pan={pan}
          connectedLineGroups={connectedLineGroups}
          onZoomPanChange={(nextZoom, nextPan) => {
            setZoom(nextZoom);
            setPan(nextPan);
          }}
          onSelectShapes={setSelectedIds}
          onAddShape={handleAddShape}
          onUpdateShapes={handleUpdateShapes}
          onCommitHistory={pushHistory}
          onToggleMeasurement={handleToggleMeasurement}
          onEditMeasurementValue={handleEditMeasurementValue}
          onJoinSelectedLines={() => joinLineIdsIntoPolygon(selectedLines.map((l) => l.id))}
          onJoinGroupLines={joinLineIdsIntoPolygon}
        />

        <InspectorPanel
          shapes={shapes}
          selectedIds={selectedIds}
          selectedMeasurementIds={selectedMeasurementIds}
          sheet={sheet}
          snap={snap}
          connectedLineGroups={connectedLineGroups}
          onUpdateShape={handleUpdateSingleShape}
          onUpdateSheet={(nextSheet) => {
            setSheet(nextSheet);
            fitBedToViewport(nextSheet);
          }}
          onUpdateSnap={setSnap}
          onSelectShapes={setSelectedIds}
          onDuplicateSelected={handleDuplicateSelected}
          onDeleteSelected={handleDeleteSelected}
          onJoinSelectedLines={() => joinLineIdsIntoPolygon(selectedLines.map((l) => l.id))}
          onJoinGroupLines={joinLineIdsIntoPolygon}
          onExplodePolygon={handleExplodePolygon}
          onToggleMeasurement={handleToggleMeasurement}
          onSetSelectedMeasurements={setSelectedMeasurementIds}
          onEditMeasurementValue={handleEditMeasurementValue}
          onOpenExport={() => setIsExportOpen(true)}
        />

        {/* Quiet Floating Confirmation Toast */}
        {notice && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white text-xs font-medium px-3.5 py-2 rounded-md shadow-md">
            {notice}
          </div>
        )}
      </div>

      <ExportSvgModal
        isOpen={isExportOpen}
        initialFormat={exportFormat}
        shapes={shapes}
        selectedShapeIds={selectedIds}
        selectedMeasurementIds={selectedMeasurementIds}
        sheet={sheet}
        onClose={() => setIsExportOpen(false)}
      />
    </div>
  );
}
