import React from 'react';
import {
  Circle,
  Grid,
  Hand,
  Magnet,
  Minus,
  MousePointer2,
  PenTool,
  Pentagon,
  Ruler,
  Square,
} from 'lucide-react';
import { LASER_OPERATION_META, LaserOperation, SnapSettings, ToolType } from '../types/cad';

interface ToolRailProps {
  activeTool: ToolType;
  activeOperation: LaserOperation;
  snap: SnapSettings;
  showMeasurements: boolean;
  canJoinSelectedLines: boolean;
  joinableGroupCount: number;
  onSelectTool: (tool: ToolType) => void;
  onSelectOperation: (op: LaserOperation) => void;
  onToggleGridSnap: () => void;
  onTogglePointSnap: () => void;
  onToggleMeasurements: () => void;
  onJoinAction: () => void;
}

const DRAWING_TOOLS: Array<{
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
  { id: 'pan', label: 'Pan', shortcut: 'H', icon: Hand },
  { id: 'pen', label: 'Pen Draw', shortcut: 'P', icon: PenTool },
  { id: 'line', label: 'Line', shortcut: 'L', icon: Minus },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'circle', label: 'Circle', shortcut: 'C', icon: Circle },
];

export const ToolRail: React.FC<ToolRailProps> = ({
  activeTool,
  activeOperation,
  snap,
  showMeasurements,
  canJoinSelectedLines,
  joinableGroupCount,
  onSelectTool,
  onSelectOperation,
  onToggleGridSnap,
  onTogglePointSnap,
  onToggleMeasurements,
  onJoinAction,
}) => {
  const joinAvailable = canJoinSelectedLines || joinableGroupCount > 0;

  return (
    <aside className="w-[74px] bg-white border-r border-slate-200 flex flex-col items-center py-3 gap-2 shrink-0 select-none z-10 overflow-y-auto cad-scroll">
      {/* Primary CAD Tools */}
      <div className="flex flex-col items-center gap-1 w-full px-1.5">
        {DRAWING_TOOLS.map((tool, idx) => {
          const Icon = tool.icon;
          const isActive = activeTool === tool.id;
          return (
            <React.Fragment key={tool.id}>
              {idx === 2 && <div className="w-8 h-px bg-slate-200 my-1" aria-hidden="true" />}
              <button
                type="button"
                onClick={() => onSelectTool(tool.id)}
                title={`${tool.label} (${tool.shortcut})`}
                className={`w-full py-2 px-1 rounded-md flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {tool.label}
                </span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <div className="w-8 h-px bg-slate-200 my-1" aria-hidden="true" />

      {/* Join Lines into Polygon Action */}
      <div className="w-full px-1.5">
        <button
          type="button"
          onClick={onJoinAction}
          disabled={!joinAvailable}
          title={
            canJoinSelectedLines
              ? 'Join selected lines into a closed polygon (J)'
              : joinableGroupCount > 0
              ? 'Join connected lines on canvas into a closed polygon (J)'
              : 'Select 2+ lines or draw touching lines to join into a polygon'
          }
          className={`w-full py-2 px-1 rounded-md flex flex-col items-center justify-center gap-1 transition-colors border cursor-pointer disabled:cursor-not-allowed ${
            joinAvailable
              ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
              : 'bg-transparent border-transparent text-slate-400 opacity-50'
          }`}
        >
          <Pentagon className="w-4 h-4" />
          <span className="text-[10px] font-semibold leading-none whitespace-nowrap">Join Poly</span>
        </button>
      </div>

      <div className="w-8 h-px bg-slate-200 my-1" aria-hidden="true" />

      {/* Default Laser Operation for New Shapes */}
      <div className="w-full px-1.5 flex flex-col items-center gap-1">
        <span className="text-[10px] font-medium text-slate-400">Laser</span>
        {(['cut', 'score', 'engrave'] as LaserOperation[]).map((op) => {
          const meta = LASER_OPERATION_META[op];
          const isActive = activeOperation === op;
          return (
            <button
              key={op}
              type="button"
              onClick={() => onSelectOperation(op)}
              title={`${meta.label}: ${meta.description}`}
              className={`w-full py-1.5 px-1 rounded-md flex items-center justify-center gap-1.5 text-[10px] font-medium transition-colors border cursor-pointer ${
                isActive
                  ? 'bg-slate-100 border-slate-300 text-slate-900'
                  : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: meta.color }}
                aria-hidden="true"
              />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-auto w-8 h-px bg-slate-200 my-1" aria-hidden="true" />

      {/* Precision Drafting Toggles */}
      <div className="w-full px-1.5 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={onToggleMeasurements}
          title="Toggle millimeter measurements overlay (M)"
          className={`w-full py-1.5 px-1 rounded-md flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
            showMeasurements
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
          <span>Dims</span>
        </button>

        <button
          type="button"
          onClick={onToggleGridSnap}
          title={`Snap to ${snap.gridStep} mm grid (G)`}
          className={`w-full py-1.5 px-1 rounded-md flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
            snap.snapToGrid
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>Grid</span>
        </button>

        <button
          type="button"
          onClick={onTogglePointSnap}
          title="Magnetic endpoint & center snap (S)"
          className={`w-full py-1.5 px-1 rounded-md flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
            snap.snapToPoints
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'
          }`}
        >
          <Magnet className="w-3.5 h-3.5" />
          <span>Snap</span>
        </button>
      </div>
    </aside>
  );
};
