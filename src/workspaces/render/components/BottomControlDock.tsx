import { useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Expand,
  Eye,
  Layers,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Scan,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type { CameraPreset, RenderViewMode, RerenderFocusArea } from '../types/patent';

interface BottomControlDockProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  viewMode: RenderViewMode;
  onChangeViewMode: (mode: RenderViewMode) => void;
  xrayOpacity: number;
  onChangeXrayOpacity: (val: number) => void;
  explodeAmount: number;
  onChangeExplodeAmount: (val: number) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  darkBackdrop: boolean;
  onToggleBackdrop: () => void;
  drawerOpen: boolean;
  isReconstructing: boolean;
  canRevert: boolean;
  revision: number;
  onRerender: (correctionNotes: string, focusAreas: RerenderFocusArea[]) => void;
  onRevertRender: () => void;
}

const FOCUS_OPTIONS: Array<{ id: RerenderFocusArea; label: string }> = [
  { id: 'shapes', label: 'Shapes & silhouettes' },
  { id: 'alignment', label: 'Alignment & mating' },
  { id: 'materials', label: 'Internal parts & materials' },
];

export default function BottomControlDock({
  collapsed,
  onToggleCollapsed,
  viewMode,
  onChangeViewMode,
  xrayOpacity,
  onChangeXrayOpacity,
  explodeAmount,
  onChangeExplodeAmount,
  onCameraPreset,
  darkBackdrop,
  onToggleBackdrop,
  drawerOpen,
  isReconstructing,
  canRevert,
  revision,
  onRerender,
  onRevertRender,
}: BottomControlDockProps) {
  const [rerenderOpen, setRerenderOpen] = useState<boolean>(false);
  const [correctionNotes, setCorrectionNotes] = useState<string>('');
  const [focusAreas, setFocusAreas] = useState<RerenderFocusArea[]>(['shapes', 'alignment']);

  const isExploded = explodeAmount > 0.5;
  const surfaceCls = darkBackdrop
    ? 'bg-[#161C27]/95 text-slate-100 border-slate-700/80'
    : 'bg-white/95 text-slate-900 border-slate-200';
  const subTextCls = darkBackdrop ? 'text-slate-400' : 'text-slate-500';
  const segBgCls = darkBackdrop ? 'bg-slate-800/90' : 'bg-slate-100';
  const segActiveCls = darkBackdrop
    ? 'bg-blue-600 text-white shadow-xs'
    : 'bg-white text-slate-900 shadow-xs';
  const segIdleCls = darkBackdrop
    ? 'text-slate-300 hover:text-white'
    : 'text-slate-600 hover:text-slate-900';
  const dividerCls = darkBackdrop ? 'bg-slate-700' : 'bg-slate-200';

  const toggleFocus = (area: RerenderFocusArea) => {
    setFocusAreas((prev) =>
      prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area]
    );
  };

  const handleSubmitRerender = (e: FormEvent) => {
    e.preventDefault();
    if (isReconstructing) return;
    setRerenderOpen(false);
    onRerender(correctionNotes.trim(), focusAreas);
  };

  return (
    <div
      className={`pointer-events-none absolute right-0 bottom-3 left-0 z-20 flex flex-col items-center px-3 transition-[right] duration-200 ease-out sm:bottom-4 ${
        drawerOpen ? 'lg:right-[420px]' : ''
      } ${darkBackdrop ? 'cad-dark' : ''}`}
    >
      {/* Compact Re-Render Correction Popover (anchored directly above dock) */}
      {rerenderOpen && !collapsed && (
        <form
          onSubmit={handleSubmitRerender}
          role="dialog"
          aria-label="Re-render 3D model with visual corrections"
          className={`pointer-events-auto mb-2 w-full max-w-[500px] rounded-xl border p-4 shadow-lg ${surfaceCls}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold">
                Re-Render 3D Model
              </h2>
              <p className={`mt-0.5 text-xs leading-relaxed ${subTextCls}`}>
                Ms Fantastic will inspect this 3D render against the 2D patent drawings and rebuild
                what is wrong.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRerenderOpen(false)}
              aria-label="Close re-render panel"
              className={`rounded-md p-1 transition-colors ${segIdleCls}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3">
            <label
              htmlFor="rerender-notes"
              className={`block text-xs font-medium ${
                darkBackdrop ? 'text-slate-200' : 'text-slate-700'
              }`}
            >
              What looks wrong? <span className={`font-normal ${subTextCls}`}>(optional)</span>
            </label>
            <textarea
              id="rerender-notes"
              rows={2}
              value={correctionNotes}
              onChange={(e) => setCorrectionNotes(e.target.value)}
              placeholder="e.g. Outer housing profile doesn't match Fig. 1, missing internal shaft, wrong bolt count..."
              className={`mt-1.5 w-full resize-none rounded-lg border px-3 py-2 text-xs leading-relaxed focus:outline-2 focus:outline-blue-600 ${
                darkBackdrop
                  ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500'
                  : 'border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-400'
              }`}
            />
          </div>

          <fieldset className="mt-2.5">
            <legend className={`text-[11px] font-medium ${subTextCls}`}>Focus checks</legend>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {FOCUS_OPTIONS.map((opt) => {
                const checked = focusAreas.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFocus(opt.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-700"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {canRevert && (
                <button
                  type="button"
                  onClick={() => {
                    setRerenderOpen(false);
                    onRevertRender();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    darkBackdrop
                      ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Revert to Rev {Math.max(1, revision - 1)}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRerenderOpen(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${segIdleCls}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isReconstructing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isReconstructing ? 'animate-spin' : ''}`} />
                <span>Re-Render Now</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Collapsible Zen / Cinema toggle attached to top edge of dock */}
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show 3D controls' : 'Hide 3D controls'}
        className={`pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${surfaceCls}`}
      >
        {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
      </button>

      {!collapsed && (
        <div
          role="region"
          aria-label="3D model inspection controls"
          className={`pointer-events-auto flex w-full max-w-[1140px] flex-wrap items-center justify-between gap-x-3 gap-y-2.5 rounded-xl border px-3 py-2.5 shadow-sm lg:flex-nowrap ${surfaceCls}`}
        >
          {/* 1. Render Mode Segmented Control (Solid / Materials / X-Ray / Blueprint) */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Render mode"
              className={`inline-flex items-center gap-0.5 rounded-lg p-0.5 ${segBgCls}`}
            >
              <button
                type="button"
                onClick={() => onChangeViewMode('solid')}
                aria-pressed={viewMode === 'solid'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'solid' ? segActiveCls : segIdleCls
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Solid</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('materials')}
                aria-pressed={viewMode === 'materials'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'materials' ? segActiveCls : segIdleCls
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Materials</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('xray')}
                aria-pressed={viewMode === 'xray'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'xray' ? segActiveCls : segIdleCls
                }`}
              >
                <Scan className="h-3.5 w-3.5" />
                <span>X-Ray</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('blueprint')}
                aria-pressed={viewMode === 'blueprint'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'blueprint' ? segActiveCls : segIdleCls
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Blueprint</span>
              </button>
            </div>

            {viewMode === 'xray' && (
              <div className="hidden items-center gap-1.5 xl:flex">
                <label
                  htmlFor="xray-shell-opacity"
                  className={`text-xs font-medium whitespace-nowrap ${subTextCls}`}
                >
                  Shell
                </label>
                <input
                  id="xray-shell-opacity"
                  type="range"
                  min={6}
                  max={40}
                  step={1}
                  value={Math.round(xrayOpacity * 100)}
                  onChange={(e) => onChangeXrayOpacity(Number(e.target.value) / 100)}
                  aria-label="X-Ray outer shell opacity"
                  className="cad-slider w-14"
                />
              </div>
            )}
          </div>

          <div className={`hidden h-5 w-px lg:block ${dividerCls}`} aria-hidden="true" />

          {/* 2. Exploded Assembly Control */}
          <div className="flex flex-1 min-w-[165px] items-center gap-2.5">
            <button
              type="button"
              onClick={() => onChangeExplodeAmount(isExploded ? 0 : 1)}
              aria-pressed={isExploded}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isExploded
                  ? 'bg-blue-700 text-white hover:bg-blue-800'
                  : darkBackdrop
                    ? 'bg-slate-800 text-slate-100 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
            >
              <Expand className="h-3.5 w-3.5" />
              <span>{isExploded ? 'Assemble' : 'Explode'}</span>
            </button>

            <div className="flex flex-1 items-center gap-2">
              <input
                id="explode-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(explodeAmount * 100)}
                onChange={(e) => onChangeExplodeAmount(Number(e.target.value) / 100)}
                aria-label="Exploded view separation percentage"
                className="cad-slider w-full min-w-[60px]"
              />
              <span
                className={`w-9 text-right font-mono text-xs font-medium tabular-nums ${subTextCls}`}
              >
                {Math.round(explodeAmount * 100)}%
              </span>
            </div>
          </div>

          <div className={`hidden h-5 w-px lg:block ${dividerCls}`} aria-hidden="true" />

          {/* 3. Re-Render Action + Camera Orientations & Backdrop Toggle */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setRerenderOpen((prev) => !prev)}
              aria-expanded={rerenderOpen}
              disabled={isReconstructing}
              title="Re-render object if geometry or parts look wrong"
              className={`mr-1 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                rerenderOpen
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : darkBackdrop
                    ? 'border-blue-500/50 bg-blue-950/50 text-blue-300 hover:bg-blue-900/60'
                    : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isReconstructing ? 'animate-spin' : ''}`} />
              <span>Re-Render</span>
            </button>

            {(
              [
                ['isometric', 'Iso'],
                ['front', 'Front'],
                ['side', 'Side'],
                ['top', 'Top'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onCameraPreset(preset)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${segIdleCls} ${
                  darkBackdrop ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => onCameraPreset('isometric')}
              aria-label="Reset camera view"
              title="Reset View"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors shrink-0 ${segIdleCls} ${
                darkBackdrop ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleBackdrop}
              aria-label={darkBackdrop ? 'Switch to light studio backdrop' : 'Switch to dark studio backdrop'}
              title={darkBackdrop ? 'Light Studio' : 'Dark Studio'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors shrink-0 ${segIdleCls} ${
                darkBackdrop ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
            >
              {darkBackdrop ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
