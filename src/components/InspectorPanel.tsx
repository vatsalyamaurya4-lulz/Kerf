import React, { useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Pentagon,
  Trash2,
  Unlink,
} from 'lucide-react';
import {
  LASER_OPERATION_META,
  LaserOperation,
  LineShape,
  MeasurementItem,
  Shape,
  SHEET_PRESETS,
  SheetConfig,
  SnapSettings,
} from '../types/cad';
import {
  distance,
  getPolygonArea,
  getShapeBounds,
  getShapeMeasurements,
  getShapePathLength,
  lineAngleDeg,
  roundMm,
} from '../utils/geometry';

type InspectorTab = 'properties' | 'measurements' | 'objects';

interface InspectorPanelProps {
  shapes: Shape[];
  selectedIds: Set<string>;
  selectedMeasurementIds: Set<string>;
  sheet: SheetConfig;
  snap: SnapSettings;
  connectedLineGroups: LineShape[][];
  onUpdateShape: (id: string, updater: (s: Shape) => Shape) => void;
  onUpdateSheet: (next: SheetConfig) => void;
  onUpdateSnap: (next: SnapSettings) => void;
  onSelectShapes: (ids: Set<string>) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onJoinSelectedLines: () => void;
  onJoinGroupLines: (lineIds: string[]) => void;
  onExplodePolygon: (polygonId: string) => void;
  onToggleMeasurement: (measurementId: string) => void;
  onSetSelectedMeasurements: (ids: Set<string>) => void;
  onEditMeasurementValue: (measurement: MeasurementItem, newValueMm: number) => void;
  onOpenExport: () => void;
}

const NumField: React.FC<{
  label: string;
  value: number;
  unit?: string;
  min?: number;
  step?: number;
  onChange: (val: number) => void;
}> = ({ label, value, unit = 'mm', min, step = 0.5, onChange }) => {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      <div className="relative flex items-center">
        <input
          type="number"
          step={step}
          min={min}
          value={Number(roundMm(value, 2))}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (!isNaN(parsed)) {
              onChange(min !== undefined ? Math.max(min, parsed) : parsed);
            }
          }}
          className="w-full h-8 pl-2.5 pr-8 text-xs font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-slate-900"
        />
        {unit && (
          <span className="absolute right-2 text-[10px] font-mono text-slate-400 pointer-events-none">
            {unit}
          </span>
        )}
      </div>
    </label>
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  shapes,
  selectedIds,
  selectedMeasurementIds,
  sheet,
  snap,
  connectedLineGroups,
  onUpdateShape,
  onUpdateSheet,
  onUpdateSnap,
  onSelectShapes,
  onDuplicateSelected,
  onDeleteSelected,
  onJoinSelectedLines,
  onJoinGroupLines,
  onExplodePolygon,
  onToggleMeasurement,
  onSetSelectedMeasurements,
  onEditMeasurementValue,
  onOpenExport,
}) => {
  const [tab, setTab] = useState<InspectorTab>('properties');

  const selectedShapes = shapes.filter((s) => selectedIds.has(s.id));
  const singleShape = selectedShapes.length === 1 ? selectedShapes[0] : null;
  const selectedLines = selectedShapes.filter((s): s is LineShape => s.type === 'line');

  const allMeasurements = shapes.filter((s) => s.visible).flatMap((s) => getShapeMeasurements(s));
  const selectedShapeMeasurements = allMeasurements.filter((m) => selectedIds.has(m.shapeId));

  // Cut path totals by laser operation
  const totalsByOp = (['cut', 'score', 'engrave'] as LaserOperation[]).map((op) => {
    const opShapes = shapes.filter((s) => s.visible && s.operation === op);
    const totalLen = opShapes.reduce((acc, s) => acc + getShapePathLength(s), 0);
    return { op, count: opShapes.length, lengthMm: totalLen };
  });

  return (
    <aside className="w-[312px] bg-white border-l border-slate-200 flex flex-col shrink-0 z-10 overflow-hidden">
      {/* Segmented Inspector Tabs */}
      <div className="p-2.5 border-b border-slate-200 shrink-0">
        <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
          {(
            [
              { id: 'properties', label: 'Properties' },
              { id: 'measurements', label: `Dims (${selectedMeasurementIds.size})` },
              { id: 'objects', label: `Objects (${shapes.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-1.5 text-[11px] font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto cad-scroll p-4">
        {/* ================= PROPERTIES TAB ================= */}
        {tab === 'properties' && (
          <div className="flex flex-col gap-5">
            {selectedShapes.length === 0 && (
              <>
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-3">
                    Laser Cutting Bed (mm)
                  </h3>
                  <div className="flex flex-col gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-slate-500">Bed Preset</span>
                      <select
                        value={
                          SHEET_PRESETS.some(
                            (p) => p.width === sheet.width && p.height === sheet.height
                          )
                            ? `${sheet.width}x${sheet.height}`
                            : 'custom'
                        }
                        onChange={(e) => {
                          const found = SHEET_PRESETS.find(
                            (p) => `${p.width}x${p.height}` === e.target.value
                          );
                          if (found) {
                            onUpdateSheet({
                              ...sheet,
                              width: found.width,
                              height: found.height,
                              presetName: found.name,
                            });
                          }
                        }}
                        className="h-8 px-2.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
                      >
                        {SHEET_PRESETS.map((p) => (
                          <option key={p.name} value={`${p.width}x${p.height}`}>
                            {p.name}
                          </option>
                        ))}
                        <option value="custom">Custom Dimensions</option>
                      </select>
                    </label>

                    <div className="grid grid-cols-2 gap-2.5">
                      <NumField
                        label="Bed Width"
                        value={sheet.width}
                        min={20}
                        step={10}
                        onChange={(w) =>
                          onUpdateSheet({ ...sheet, width: w, presetName: 'Custom' })
                        }
                      />
                      <NumField
                        label="Bed Height"
                        value={sheet.height}
                        min={20}
                        step={10}
                        onChange={(h) =>
                          onUpdateSheet({ ...sheet, height: h, presetName: 'Custom' })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="h-px bg-slate-200" />

                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-3">Grid & Snapping</h3>
                  <div className="flex flex-col gap-2.5">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                        Grid Spacing
                      </span>
                      <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded-md">
                        {[1, 2, 5, 10].map((step) => (
                          <button
                            key={step}
                            type="button"
                            onClick={() => {
                              onUpdateSnap({ ...snap, gridStep: step });
                              onUpdateSheet({ ...sheet, gridStep: step });
                            }}
                            className={`py-1 text-xs font-mono tabular-nums rounded-sm transition-colors cursor-pointer ${
                              snap.gridStep === step
                                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {step} mm
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer py-0.5">
                      <span>Snap to Grid</span>
                      <input
                        type="checkbox"
                        checked={snap.snapToGrid}
                        onChange={(e) => onUpdateSnap({ ...snap, snapToGrid: e.target.checked })}
                        className="accent-slate-900"
                      />
                    </label>

                    <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer py-0.5">
                      <span>Snap to Endpoints & Centers</span>
                      <input
                        type="checkbox"
                        checked={snap.snapToPoints}
                        onChange={(e) =>
                          onUpdateSnap({ ...snap, snapToPoints: e.target.checked })
                        }
                        className="accent-slate-900"
                      />
                    </label>
                  </div>
                </div>

                <div className="h-px bg-slate-200" />

                {/* Laser Path Length Summary */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                    Laser Path Totals
                  </h3>
                  <div className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                    {totalsByOp.map(({ op, count, lengthMm }) => {
                      const meta = LASER_OPERATION_META[op];
                      return (
                        <div
                          key={op}
                          className="px-3 py-2 flex items-center justify-between text-xs bg-white"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="font-medium text-slate-800">{meta.label}</span>
                            <span className="text-slate-400">· {count}</span>
                          </div>
                          <span className="font-mono tabular-nums text-slate-700">
                            {lengthMm.toFixed(1)} mm
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {connectedLineGroups.length > 0 && (
                  <>
                    <div className="h-px bg-slate-200" />
                    <div className="flex flex-col gap-2">
                      <p className="text-xs text-slate-600">
                        {connectedLineGroups[0].length} touching lines can be merged into a closed
                        laser-cut polygon.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onJoinGroupLines(connectedLineGroups[0].map((l) => l.id))
                        }
                        className="h-8 px-3 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Pentagon className="w-3.5 h-3.5" />
                        Join {connectedLineGroups[0].length} Lines into Polygon
                      </button>
                    </div>
                  </>
                )}
              </>
            )}

            {/* Multi-selection inspector */}
            {selectedShapes.length > 1 && (
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {selectedShapes.length} Shapes Selected
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedLines.length > 0
                      ? `${selectedLines.length} lines included in selection`
                      : 'Batch edit laser operation or transform'}
                  </p>
                </div>

                {selectedLines.length >= 2 && (
                  <button
                    type="button"
                    onClick={onJoinSelectedLines}
                    className="h-9 px-3 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Pentagon className="w-4 h-4" />
                    Join {selectedLines.length} Lines into Polygon
                  </button>
                )}

                <div>
                  <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Set Laser Operation
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['cut', 'score', 'engrave'] as LaserOperation[]).map((op) => {
                      const meta = LASER_OPERATION_META[op];
                      return (
                        <button
                          key={op}
                          type="button"
                          onClick={() => {
                            for (const s of selectedShapes) {
                              onUpdateShape(s.id, (prev) => ({ ...prev, operation: op }));
                            }
                          }}
                          className="h-8 px-2 border border-slate-200 hover:bg-slate-50 rounded-md flex items-center justify-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-xs"
                            style={{ backgroundColor: meta.color }}
                          />
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    className="h-8 px-2.5 border border-slate-200 hover:bg-slate-50 rounded-md text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="h-8 px-2.5 border border-red-200 hover:bg-red-50 rounded-md text-xs font-medium text-red-600 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            )}

            {/* Single-shape detailed millimeter inspector */}
            {singleShape && (
              <div className="flex flex-col gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Shape Name
                  </label>
                  <input
                    type="text"
                    value={singleShape.name}
                    onChange={(e) =>
                      onUpdateShape(singleShape.id, (s) => ({ ...s, name: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-slate-900"
                  />
                </div>

                {/* Laser Operation Selector */}
                <div>
                  <span className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Laser Operation
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
                    {(['cut', 'score', 'engrave'] as LaserOperation[]).map((op) => {
                      const meta = LASER_OPERATION_META[op];
                      const active = singleShape.operation === op;
                      return (
                        <button
                          key={op}
                          type="button"
                          onClick={() =>
                            onUpdateShape(singleShape.id, (s) => ({ ...s, operation: op }))
                          }
                          className={`py-1.5 text-xs font-medium rounded-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="h-px bg-slate-200" />

                {/* Shape-specific millimeter parameters */}
                {singleShape.type === 'rectangle' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <NumField
                      label="X Position"
                      value={singleShape.x}
                      onChange={(x) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'rectangle' ? { ...s, x: roundMm(x) } : s
                        )
                      }
                    />
                    <NumField
                      label="Y Position"
                      value={singleShape.y}
                      onChange={(y) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'rectangle' ? { ...s, y: roundMm(y) } : s
                        )
                      }
                    />
                    <NumField
                      label="Width"
                      value={singleShape.width}
                      min={0.5}
                      onChange={(width) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'rectangle'
                            ? {
                                ...s,
                                width: roundMm(width),
                                cornerRadius: Math.min(s.cornerRadius, width / 2, s.height / 2),
                              }
                            : s
                        )
                      }
                    />
                    <NumField
                      label="Height"
                      value={singleShape.height}
                      min={0.5}
                      onChange={(height) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'rectangle'
                            ? {
                                ...s,
                                height: roundMm(height),
                                cornerRadius: Math.min(s.cornerRadius, s.width / 2, height / 2),
                              }
                            : s
                        )
                      }
                    />
                    <div className="col-span-2">
                      <NumField
                        label="Corner Fillet Radius"
                        value={singleShape.cornerRadius}
                        min={0}
                        onChange={(r) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'rectangle'
                              ? {
                                  ...s,
                                  cornerRadius: roundMm(
                                    Math.min(Math.max(0, r), s.width / 2, s.height / 2)
                                  ),
                                }
                              : s
                          )
                        }
                      />
                    </div>
                  </div>
                )}

                {singleShape.type === 'circle' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <NumField
                      label="Center X"
                      value={singleShape.cx}
                      onChange={(cx) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'circle' ? { ...s, cx: roundMm(cx) } : s
                        )
                      }
                    />
                    <NumField
                      label="Center Y"
                      value={singleShape.cy}
                      onChange={(cy) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'circle' ? { ...s, cy: roundMm(cy) } : s
                        )
                      }
                    />
                    <NumField
                      label="Radius (R)"
                      value={singleShape.r}
                      min={0.5}
                      onChange={(r) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'circle' ? { ...s, r: roundMm(r) } : s
                        )
                      }
                    />
                    <NumField
                      label="Diameter (Ø)"
                      value={singleShape.r * 2}
                      min={1}
                      onChange={(d) =>
                        onUpdateShape(singleShape.id, (s) =>
                          s.type === 'circle' ? { ...s, r: roundMm(d / 2) } : s
                        )
                      }
                    />
                  </div>
                )}

                {singleShape.type === 'line' && (
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <NumField
                        label="Start X1"
                        value={singleShape.x1}
                        onChange={(x1) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'line' ? { ...s, x1: roundMm(x1) } : s
                          )
                        }
                      />
                      <NumField
                        label="Start Y1"
                        value={singleShape.y1}
                        onChange={(y1) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'line' ? { ...s, y1: roundMm(y1) } : s
                          )
                        }
                      />
                      <NumField
                        label="End X2"
                        value={singleShape.x2}
                        onChange={(x2) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'line' ? { ...s, x2: roundMm(x2) } : s
                          )
                        }
                      />
                      <NumField
                        label="End Y2"
                        value={singleShape.y2}
                        onChange={(y2) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'line' ? { ...s, y2: roundMm(y2) } : s
                          )
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <NumField
                        label="Length"
                        value={distance(
                          { x: singleShape.x1, y: singleShape.y1 },
                          { x: singleShape.x2, y: singleShape.y2 }
                        )}
                        min={0.5}
                        onChange={(newLen) =>
                          onUpdateShape(singleShape.id, (s) => {
                            if (s.type !== 'line') return s;
                            const cur = distance({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
                            const ux = cur > 0.001 ? (s.x2 - s.x1) / cur : 1;
                            const uy = cur > 0.001 ? (s.y2 - s.y1) / cur : 0;
                            return {
                              ...s,
                              x2: roundMm(s.x1 + ux * newLen),
                              y2: roundMm(s.y1 + uy * newLen),
                            };
                          })
                        }
                      />
                      <NumField
                        label="Angle"
                        unit="deg"
                        value={lineAngleDeg(
                          { x: singleShape.x1, y: singleShape.y1 },
                          { x: singleShape.x2, y: singleShape.y2 }
                        )}
                        step={5}
                        onChange={(deg) =>
                          onUpdateShape(singleShape.id, (s) => {
                            if (s.type !== 'line') return s;
                            const len = distance({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
                            const rad = (deg * Math.PI) / 180;
                            return {
                              ...s,
                              x2: roundMm(s.x1 + Math.cos(rad) * len),
                              y2: roundMm(s.y1 + Math.sin(rad) * len),
                            };
                          })
                        }
                      />
                    </div>
                  </div>
                )}

                {(singleShape.type === 'polygon' || singleShape.type === 'pen') && (
                  <div className="flex flex-col gap-3">
                    {(() => {
                      const bounds = getShapeBounds(singleShape);
                      const pathLen = getShapePathLength(singleShape);
                      const area = singleShape.closed ? getPolygonArea(singleShape.points) : 0;
                      return (
                        <div className="grid grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                            <span className="text-[10px] text-slate-500 block">Bounding Size</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {bounds.width.toFixed(1)} × {bounds.height.toFixed(1)} mm
                            </span>
                          </div>
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                            <span className="text-[10px] text-slate-500 block">
                              {singleShape.closed ? 'Perimeter' : 'Path Length'}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {pathLen.toFixed(1)} mm
                            </span>
                          </div>
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                            <span className="text-[10px] text-slate-500 block">Vertices</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {singleShape.points.length} nodes
                            </span>
                          </div>
                          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                            <span className="text-[10px] text-slate-500 block">Area</span>
                            <span className="font-mono tabular-nums font-semibold text-slate-900">
                              {singleShape.closed ? `${area.toFixed(0)} mm²` : 'Open path'}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                      <span>Closed Loop Path</span>
                      <input
                        type="checkbox"
                        checked={singleShape.closed}
                        onChange={(e) =>
                          onUpdateShape(singleShape.id, (s) =>
                            s.type === 'polygon' || s.type === 'pen'
                              ? { ...s, closed: e.target.checked }
                              : s
                          )
                        }
                        className="accent-slate-900"
                      />
                    </label>

                    {singleShape.type === 'polygon' && (
                      <button
                        type="button"
                        onClick={() => onExplodePolygon(singleShape.id)}
                        className="h-8 px-3 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        Explode Polygon into Lines
                      </button>
                    )}
                  </div>
                )}

                {/* Quick Actions */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    className="h-8 px-2.5 border border-slate-200 hover:bg-slate-50 rounded-md text-xs font-medium text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    className="h-8 px-2.5 border border-red-200 hover:bg-red-50 rounded-md text-xs font-medium text-red-600 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= MEASUREMENTS TAB ================= */}
        {tab === 'measurements' && (
          <div className="flex flex-col gap-3.5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Selectable Millimeter Dimensions
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Check measurements to highlight on canvas and include in the exported SVG.
              </p>
            </div>

            {/* Bulk Selection Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onSetSelectedMeasurements(new Set(allMeasurements.map((m) => m.id)))
                }
                className="flex-1 h-7 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm transition-colors cursor-pointer"
              >
                Select All
              </button>
              <button
                type="button"
                disabled={selectedShapeMeasurements.length === 0}
                onClick={() =>
                  onSetSelectedMeasurements(new Set(selectedShapeMeasurements.map((m) => m.id)))
                }
                className="flex-1 h-7 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-sm transition-colors cursor-pointer"
              >
                From Selected
              </button>
              <button
                type="button"
                onClick={() => onSetSelectedMeasurements(new Set())}
                className="h-7 px-2.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-sm transition-colors cursor-pointer"
              >
                Clear
              </button>
            </div>

            {allMeasurements.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Draw shapes on the cutting bed to inspect and select mm measurements.
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                {allMeasurements.map((m) => {
                  const checked = selectedMeasurementIds.has(m.id);
                  return (
                    <div
                      key={m.id}
                      className={`px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                        checked ? 'bg-blue-50/50' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleMeasurement(m.id)}
                          className="accent-slate-900 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-800 truncate">
                            {m.shapeName}
                          </div>
                          <div className="text-[10px] text-slate-500 capitalize">
                            {m.kind === 'edge' && m.edgeIndex !== undefined
                              ? `Edge ${m.edgeIndex + 1}`
                              : m.kind}
                          </div>
                        </div>
                      </label>

                      {m.editable ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            step="0.5"
                            min="0.5"
                            value={Number(roundMm(m.valueMm, 1))}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              if (!isNaN(parsed) && parsed >= 0.5) {
                                onEditMeasurementValue(m, parsed);
                              }
                            }}
                            className="w-16 h-7 px-1.5 text-right text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-xs focus:outline-none focus:border-slate-900"
                          />
                          <span className="text-[10px] font-mono text-slate-400">mm</span>
                        </div>
                      ) : (
                        <span className="font-mono tabular-nums text-slate-700 shrink-0">
                          {m.valueMm.toFixed(1)} mm
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenExport}
              className="h-9 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export SVG / DXF ({selectedMeasurementIds.size} selected dims)
            </button>
          </div>
        )}

        {/* ================= OBJECTS TAB ================= */}
        {tab === 'objects' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">Vector Objects</h3>
              {selectedLines.length >= 2 && (
                <button
                  type="button"
                  onClick={onJoinSelectedLines}
                  className="text-[11px] font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
                >
                  <Pentagon className="w-3 h-3" />
                  Join ({selectedLines.length})
                </button>
              )}
            </div>

            {shapes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No objects on the sheet yet. Choose Pen Draw, Line, Rectangle, or Circle on the
                left.
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                {[...shapes].reverse().map((shape) => {
                  const isSelected = selectedIds.has(shape.id);
                  const opMeta = LASER_OPERATION_META[shape.operation];
                  const pathLen = getShapePathLength(shape);
                  return (
                    <div
                      key={shape.id}
                      onClick={(e) => {
                        if (e.shiftKey || e.metaKey || e.ctrlKey) {
                          const next = new Set(selectedIds);
                          if (next.has(shape.id)) next.delete(shape.id);
                          else next.add(shape.id);
                          onSelectShapes(next);
                        } else {
                          onSelectShapes(new Set([shape.id]));
                        }
                      }}
                      className={`px-2.5 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                        isSelected ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: opMeta.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{shape.name}</div>
                          <div
                            className={`text-[10px] font-mono tabular-nums ${
                              isSelected ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          >
                            {shape.type} · {opMeta.label} · {pathLen.toFixed(1)} mm
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateShape(shape.id, (s) => ({ ...s, visible: !s.visible }));
                        }}
                        title={shape.visible ? 'Hide object' : 'Show object'}
                        className={`p-1 rounded-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'text-slate-300 hover:text-white'
                            : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        {shape.visible ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              Tip: Shift+Click multiple lines here or on the canvas, then click Join to form a
              closed polygon.
            </p>
          </div>
        )}
      </div>

    </aside>
  );
};
