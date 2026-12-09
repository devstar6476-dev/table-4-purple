import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { MaterialFinish, PatentAssemblyModel } from '../types/patent';
import { groupPartsByMaterial } from '../utils/assemblyMath';

interface MaterialsLegendProps {
  assembly: PatentAssemblyModel;
  isolatedMaterial: MaterialFinish | null;
  onToggleIsolateMaterial: (finish: MaterialFinish | null) => void;
  darkBackdrop: boolean;
  dockCollapsed: boolean;
}

export default function MaterialsLegend({
  assembly,
  isolatedMaterial,
  onToggleIsolateMaterial,
  darkBackdrop,
  dockCollapsed,
}: MaterialsLegendProps) {
  const [expanded, setExpanded] = useState<boolean>(true);
  const groups = useMemo(() => groupPartsByMaterial(assembly.parts), [assembly.parts]);

  const activeGroup = isolatedMaterial
    ? groups.find((g) => g.info.finish === isolatedMaterial) ?? null
    : null;

  const surfaceCls = darkBackdrop
    ? 'border-slate-700/85 bg-[#161C27]/95 text-slate-100'
    : 'border-slate-200 bg-white/95 text-slate-900';
  const mutedCls = darkBackdrop ? 'text-slate-400' : 'text-slate-500';
  const hoverRowCls = darkBackdrop ? 'hover:bg-slate-800/80' : 'hover:bg-slate-100/90';
  const activeRowCls = darkBackdrop
    ? 'bg-blue-600/25 text-white ring-1 ring-blue-500/60'
    : 'bg-blue-50 text-blue-950 ring-1 ring-blue-300';

  return (
    <aside
      aria-label="Fabrication materials breakdown"
      className={`pointer-events-auto hidden md:flex flex-col absolute left-6 z-10 w-[268px] rounded-xl border shadow-sm transition-[bottom] duration-200 ${
        dockCollapsed ? 'bottom-16' : 'bottom-28'
      } ${surfaceCls}`}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex items-center gap-1.5 text-left text-xs font-semibold tracking-tight whitespace-nowrap"
        >
          <span>Materials Breakdown</span>
          <span className={`font-mono font-normal tabular-nums ${mutedCls}`}>
            ({groups.length})
          </span>
          {expanded ? (
            <ChevronDown className={`h-3.5 w-3.5 ${mutedCls}`} />
          ) : (
            <ChevronUp className={`h-3.5 w-3.5 ${mutedCls}`} />
          )}
        </button>

        {isolatedMaterial && (
          <button
            type="button"
            onClick={() => onToggleIsolateMaterial(null)}
            className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
              darkBackdrop ? 'text-blue-400 hover:text-blue-300' : 'text-blue-700 hover:underline'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
            <span>Show all</span>
          </button>
        )}
      </div>

      {expanded && (
        <div className="border-t border-slate-200/80 dark:border-slate-700/80 px-2 py-1.5">
          <ul className="flex max-h-[210px] flex-col gap-0.5 overflow-y-auto pr-0.5">
            {groups.map(({ info, parts }) => {
              const isActive = isolatedMaterial === info.finish;
              const isCarbon = info.finish === 'carbon_fiber';
              const isGlass = info.finish === 'optical_glass';

              return (
                <li key={info.finish}>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleIsolateMaterial(isActive ? null : info.finish)
                    }
                    aria-pressed={isActive}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                      isActive ? activeRowCls : hoverRowCls
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/15"
                        style={{
                          backgroundColor: info.swatchHex,
                          backgroundImage: isCarbon
                            ? 'repeating-linear-gradient(45deg, #2d3544 0 2px, #171b22 2px 4px)'
                            : isGlass
                              ? 'linear-gradient(135deg, rgba(255,255,255,0.9), rgba(147,197,253,0.45))'
                              : undefined,
                        }}
                      />
                      <span className="truncate text-xs font-medium">{info.name}</span>
                    </span>
                    <span className={`shrink-0 font-mono text-[11px] tabular-nums ${mutedCls}`}>
                      {parts.length}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Engineering rationale for isolated material or quick hint */}
          <div
            className={`mt-1.5 border-t px-1.5 pt-2 pb-1 text-[11px] leading-relaxed ${
              darkBackdrop ? 'border-slate-700/80 text-slate-300' : 'border-slate-200 text-slate-600'
            }`}
          >
            {activeGroup ? (
              <>
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span>{activeGroup.info.category}</span>
                  <span className="font-mono text-[10px] tabular-nums">
                    Ref. {activeGroup.parts.map((p) => p.refNumeral).join(', ')}
                  </span>
                </div>
                <p className="mt-0.5">{activeGroup.info.engineeringProperties}</p>
              </>
            ) : (
              <p>Click any material to isolate its components and inspect structural role.</p>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
