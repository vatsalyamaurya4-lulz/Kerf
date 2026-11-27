import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { ExportSvgOptions, Shape, SheetConfig } from '../types/cad';
import { downloadSvgFile, generateLaserSvg } from '../utils/svgExport';

interface ExportSvgModalProps {
  isOpen: boolean;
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
  shapes,
  selectedShapeIds,
  selectedMeasurementIds,
  sheet,
  onClose,
}) => {
  const [options, setOptions] = useState<ExportSvgOptions>({
    filename: 'kerflab-laser-design',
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
    setOptions((prev) => ({
      ...prev,
      scope: prev.scope === 'selection' && selectedShapeIds.size === 0 ? 'sheet' : prev.scope,
      measurementMode: selectedMeasurementIds.size > 0 ? 'selected' : prev.measurementMode,
    }));
  }, [isOpen, selectedShapeIds.size, selectedMeasurementIds.size]);

  const generated = useMemo(
    () => generateLaserSvg(shapes, selectedShapeIds, selectedMeasurementIds, sheet, options),
    [shapes, selectedShapeIds, selectedMeasurementIds, sheet, options]
  );

  const previewSvg = useMemo(() => {
    // Boost stroke width slightly ONLY for visual preview legibility inside the modal
    const previewOpts: ExportSvgOptions = {
      ...options,
      strokeWidthMm: Math.max(0.6, generated.widthMm / 360),
    };
    return generateLaserSvg(shapes, selectedShapeIds, selectedMeasurementIds, sheet, previewOpts).svg;
  }, [shapes, selectedShapeIds, selectedMeasurementIds, sheet, options, generated.widthMm]);

  if (!isOpen) return null;

  const handleDownload = () => {
    downloadSvgFile(generated.svg, options.filename);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generated.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback not needed if denied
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
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Export True-Scale SVG</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              1:1 physical millimeter coordinates ready for LightBurn, Glowforge, RDWorks, and Inkscape
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-y-auto cad-scroll">
          {/* Left: Visual SVG Preview */}
          <div className="md:col-span-7 p-6 bg-slate-50 flex flex-col gap-4">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium text-slate-800">SVG Output Preview</span>
              <span className="font-mono tabular-nums">
                {generated.widthMm.toFixed(1)} × {generated.heightMm.toFixed(1)} mm
              </span>
            </div>

            <div className="aspect-[4/3] w-full bg-white border border-slate-200 rounded-md p-4 flex items-center justify-center overflow-hidden">
              {generated.shapeCount === 0 ? (
                <p className="text-xs text-slate-400">No visible shapes to export</p>
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full [&>svg]:w-auto [&>svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: previewSvg }}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="font-mono tabular-nums">{generated.shapeCount} vector paths</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {generated.measurementCount} mm measurements
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                stroke {options.strokeWidthMm} mm
              </span>
            </div>
          </div>

          {/* Right: Export Settings */}
          <div className="md:col-span-5 p-6 flex flex-col gap-4">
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
                  .svg
                </span>
              </div>
            </div>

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
            disabled={generated.shapeCount === 0}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied SVG' : 'Copy SVG Code'}</span>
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
              disabled={generated.shapeCount === 0}
              className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .SVG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
