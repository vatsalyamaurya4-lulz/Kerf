import React, { useEffect, useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, X } from 'lucide-react';
import { ExportFormat, ExportSvgOptions, Shape, SheetConfig } from '../types/cad';
import { downloadDxfFile, generateLaserDxf } from '../utils/dxfExport';
import { downloadSvgFile, generateLaserSvg } from '../utils/svgExport';

interface ExportSvgModalProps {
  isOpen: boolean;
  initialFormat?: ExportFormat;
  shapes: Shape[];
  selectedShapeIds: Set<string>;
  selectedMeasurementIds: Set<string>;
  sheet: SheetConfig;
  onClose: () => void;
}

const STROKE_PRESETS = [
  { value: 0.01, label: '0.01 mm (Epilog / Trotec hairline)' },
  { value: 0.05, label: '0.05 mm (Standard laser hairline)' },
  { value: 0.1, label: '0.10 mm (Glowforge / LightBurn)' },
  { value: 0.25, label: '0.25 mm (Drafting preview)' },
];

export const ExportSvgModal: React.FC<ExportSvgModalProps> = ({
  isOpen,
  initialFormat = 'svg',
  shapes,
  selectedShapeIds,
  selectedMeasurementIds,
  sheet,
  onClose,
}) => {
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [viewMode, setViewMode] = useState<'visual' | 'source'>('visual');
  const [options, setOptions] = useState<ExportSvgOptions>({
    filename: 'vdesignlab-laser-design',
    scope: 'sheet',
    strokeWidthMm: 0.05,
    marginMm: 5,
    measurementMode: selectedMeasurementIds.size > 0 ? 'selected' : 'none',
    includeSheetBorder: false,
    precision: 2,
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormat(initialFormat);
    setViewMode('visual');
    setOptions((prev) => ({
      ...prev,
      scope: prev.scope === 'selection' && selectedShapeIds.size === 0 ? 'sheet' : prev.scope,
      measurementMode: selectedMeasurementIds.size > 0 ? 'selected' : prev.measurementMode,
    }));
  }, [isOpen, initialFormat, selectedShapeIds.size, selectedMeasurementIds.size]);

  const generatedSvg = useMemo(
    () => generateLaserSvg(shapes, selectedShapeIds, selectedMeasurementIds, sheet, options),
    [shapes, selectedShapeIds, selectedMeasurementIds, sheet, options]
  );

  const generatedDxf = useMemo(
    () => generateLaserDxf(shapes, selectedShapeIds, selectedMeasurementIds, sheet, options),
    [shapes, selectedShapeIds, selectedMeasurementIds, sheet, options]
  );

  const previewSvg = useMemo(() => {
    const previewOpts: ExportSvgOptions = {
      ...options,
      strokeWidthMm: Math.max(0.6, generatedSvg.widthMm / 360),
    };
    return generateLaserSvg(shapes, selectedShapeIds, selectedMeasurementIds, sheet, previewOpts).svg;
  }, [shapes, selectedShapeIds, selectedMeasurementIds, sheet, options, generatedSvg.widthMm]);

  if (!isOpen) return null;

  const activeContent = format === 'svg' ? generatedSvg.svg : generatedDxf.dxf;
  const activeWidthMm = format === 'svg' ? generatedSvg.widthMm : generatedDxf.widthMm;
  const activeHeightMm = format === 'svg' ? generatedSvg.heightMm : generatedDxf.heightMm;
  const activeShapeCount = format === 'svg' ? generatedSvg.shapeCount : generatedDxf.shapeCount;
  const activeMeasCount =
    format === 'svg' ? generatedSvg.measurementCount : generatedDxf.measurementCount;

  const handleDownload = async () => {
    if (format === 'svg') {
      await downloadSvgFile(generatedSvg.svg, options.filename);
    } else {
      await downloadDxfFile(generatedDxf.dxf, options.filename);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl overflow-hidden shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Export True-Scale Vector ({format.toUpperCase()})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {format === 'svg'
                ? '1:1 physical millimeter SVG for Glowforge, LightBurn, Inkscape, and web CAM'
                : 'AutoCAD R12 (AC1009) metric millimeter DXF for LightBurn, Fusion 360, RDWorks, and AutoCAD'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-y-auto cad-scroll">
          {/* Left: Visual / Source Preview */}
          <div className="md:col-span-7 p-6 bg-slate-50 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
                <button
                  type="button"
                  onClick={() => setViewMode('visual')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-sm flex items-center gap-1 transition-colors cursor-pointer ${
                    viewMode === 'visual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('source')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-sm flex items-center gap-1 transition-colors cursor-pointer ${
                    viewMode === 'source'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  {format.toUpperCase()} Source
                </button>
              </div>
              <span className="font-mono tabular-nums text-slate-800">
                {activeWidthMm.toFixed(1)} × {activeHeightMm.toFixed(1)} mm
              </span>
            </div>

            <div className="aspect-[4/3] w-full bg-white border border-slate-200 rounded-md p-4 flex items-center justify-center overflow-hidden">
              {activeShapeCount === 0 ? (
                <p className="text-xs text-slate-400">No visible shapes to export</p>
              ) : viewMode === 'visual' ? (
                <div
                  className="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: previewSvg }}
                />
              ) : (
                <pre className="w-full h-full overflow-auto cad-scroll text-[10px] leading-relaxed font-mono text-slate-700 whitespace-pre">
                  {activeContent}
                </pre>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="font-mono tabular-nums">{activeShapeCount} shapes</span>
              <span aria-hidden="true">·</span>
              {format === 'dxf' ? (
                <>
                  <span className="font-mono tabular-nums">
                    {generatedDxf.entityCount} DXF entities
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">R12 · $INSUNITS mm</span>
                </>
              ) : (
                <>
                  <span className="font-mono tabular-nums">stroke {options.strokeWidthMm} mm</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">1:1 mm viewBox</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activeMeasCount} dims</span>
            </div>
          </div>

          {/* Right: Export Settings */}
          <div className="md:col-span-5 p-6 flex flex-col gap-4">
            {/* Format Switch */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Export Format
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setFormat('svg')}
                  className={`py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                    format === 'svg'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  SVG (.svg)
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('dxf')}
                  className={`py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                    format === 'dxf'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  DXF (.dxf)
                </button>
              </div>
            </div>

            {/* Filename */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">File Name</label>
              <div className="flex items-center">
                <input
                  type="text"
                  value={options.filename}
                  onChange={(e) => setOptions((o) => ({ ...o, filename: e.target.value }))}
                  className="w-full h-9 px-3 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-l-md focus:outline-none focus:border-slate-900"
                />
                <span className="h-9 px-2.5 flex items-center text-xs font-mono text-slate-500 bg-slate-50 border border-l-0 border-slate-200 rounded-r-md">
                  .{format}
                </span>
              </div>
            </div>

            {/* Export Scope */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Export Area</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setOptions((o) => ({ ...o, scope: 'sheet' }))}
                  className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                    options.scope === 'sheet'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Full Bed
                </button>
                <button
                  type="button"
                  disabled={selectedShapeIds.size === 0}
                  onClick={() => setOptions((o) => ({ ...o, scope: 'selection' }))}
                  className={`py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    options.scope === 'selection'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Selection ({selectedShapeIds.size})
                </button>
              </div>
            </div>

            {options.scope === 'selection' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Selection Padding (mm)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  value={options.marginMm}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, marginMm: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
                />
              </div>
            )}

            {/* Millimeter Measurements Layer */}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Millimeter Measurements Layer
              </label>
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    {
                      id: 'selected',
                      label: `Selected measurements (${selectedMeasurementIds.size})`,
                    },
                    { id: 'all', label: 'All shape measurements' },
                    { id: 'none', label: 'Cut geometry only (no dimensions)' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.id}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="measurementMode"
                      checked={options.measurementMode === item.id}
                      onChange={() => setOptions((o) => ({ ...o, measurementMode: item.id }))}
                      className="accent-slate-900"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Format-specific section */}
            {format === 'svg' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Laser Stroke Width (mm)
                </label>
                <select
                  value={options.strokeWidthMm}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, strokeWidthMm: Number(e.target.value) }))
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-slate-900"
                >
                  {STROKE_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-600 space-y-1">
                <div className="font-semibold text-slate-800">DXF Layer Mapping (ACI)</div>
                <div className="font-mono text-[10px] leading-relaxed text-slate-600">
                  LASER_CUT (Red) · LASER_SCORE (Blue)
                  <br />
                  LASER_ENGRAVE (Black) · MEASUREMENTS_MM
                </div>
                <div className="text-[10px] text-slate-500">
                  Bottom-left CAD origin (0, 0) · Fillet arcs & closed polylines
                </div>
              </div>
            )}

            {options.scope === 'sheet' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.includeSheetBorder}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, includeSheetBorder: e.target.checked }))
                  }
                  className="accent-slate-900 rounded-xs"
                />
                <span>Include outer bed border rectangle</span>
              </label>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCopy}
            disabled={activeShapeCount === 0}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? `Copied ${format.toUpperCase()}` : `Copy ${format.toUpperCase()} Code`}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={activeShapeCount === 0}
              className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .{format.toUpperCase()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
