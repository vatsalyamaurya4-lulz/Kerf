import React from 'react';
import { Download, Maximize2, Redo2, Trash2, Undo2 } from 'lucide-react';
import { SheetConfig } from '../types/cad';
import { DESIGN_TEMPLATES } from '../utils/templates';

interface TopBarProps {
  sheet: SheetConfig;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  selectedMeasurementCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onFitView: () => void;
  onLoadTemplate: (templateId: string) => void;
  onClearAll: () => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  sheet,
  canUndo,
  canRedo,
  zoom,
  selectedMeasurementCount,
  onUndo,
  onRedo,
  onFitView,
  onLoadTemplate,
  onClearAll,
  onOpenExport,
}) => {
  return (
    <header className="h-13 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-8 shrink-0 select-none z-20">
      {/* Zone 1: Single-element brand wordmark */}
      <div className="flex items-center shrink-0">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          VDesignLab
        </span>
      </div>

      {/* Zone 2: Concise workspace controls */}
      <div className="flex items-center gap-5 min-w-0">
        <div className="flex items-center gap-2">
          <label htmlFor="template-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Template
          </label>
          <select
            id="template-select"
            defaultValue="bracket-demo"
            onChange={(e) => onLoadTemplate(e.target.value)}
            className="h-8 px-2.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/15 cursor-pointer"
          >
            {DESIGN_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <span className="h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />

        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
          <span className="font-mono tabular-nums text-slate-800 font-medium">
            {sheet.width} × {sheet.height} mm
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
          {selectedMeasurementCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-700">
                {selectedMeasurementCount} mm dims selected
              </span>
            </>
          )}
        </div>

        <span className="hidden lg:block h-4 w-px bg-slate-200 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="h-8 w-8 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="h-8 w-8 flex items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-35 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onFitView}
            title="Fit cutting bed to screen (0)"
            className="h-8 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit Bed</span>
          </button>
          <button
            type="button"
            onClick={onClearAll}
            title="Clear all shapes"
            className="h-8 px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Clear</span>
          </button>
        </div>
      </div>

      {/* Zone 3: Primary CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="h-9 px-4 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white text-xs font-semibold rounded-md flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export SVG / DXF
        </button>
      </div>
    </header>
  );
};
