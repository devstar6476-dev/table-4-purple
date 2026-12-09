import { Eye, EyeOff, RotateCcw } from 'lucide-react';
import type { ComponentLayer, MaterialFinish, PatentAssemblyModel } from '../types/patent';
import { MATERIAL_CATALOG } from '../utils/assemblyMath';

interface ComponentsPanelProps {
  assembly: PatentAssemblyModel;
  selectedPartId: string | null;
  isolatedMaterial: MaterialFinish | null;
  hiddenPartIds: Set<string>;
  onSelectPart: (partId: string | null) => void;
  onIsolateMaterial: (finish: MaterialFinish | null) => void;
  onTogglePartVisibility: (partId: string) => void;
  onShowAllParts: () => void;
}

const LAYER_META: Record<ComponentLayer, { heading: string; label: string }> = {
  shell: { heading: 'External Housing & Shells', label: 'Outer Shell' },
  internal: { heading: 'Internal Mechanisms', label: 'Internal' },
  structural: { heading: 'Structural Bearings & Supports', label: 'Structural' },
  fastener: { heading: 'Fasteners & Pressure Seals', label: 'Fastener' },
};

export default function ComponentsPanel({
  assembly,
  selectedPartId,
  isolatedMaterial,
  hiddenPartIds,
  onSelectPart,
  onIsolateMaterial,
  onTogglePartVisibility,
  onShowAllParts,
}: ComponentsPanelProps) {
  const selectedPart = assembly.parts.find((p) => p.id === selectedPartId) ?? null;
  const groups: ComponentLayer[] = ['shell', 'internal', 'structural', 'fastener'];

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Selected Component Detail Card */}
      {selectedPart && (
        <section
          aria-label="Selected component details"
          className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-blue-800">
              Ref. {selectedPart.refNumeral}
            </span>
            <span className="text-xs text-slate-600">
              {LAYER_META[selectedPart.layer].label}
            </span>
          </div>
          <h3 className="mt-1 text-sm font-semibold text-slate-900">{selectedPart.name}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">{selectedPart.description}</p>

          {/* Physical Fabrication Material Block */}
          <div className="mt-2.5 rounded-md border border-slate-200 bg-white px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-sm border border-black/15"
                  style={{
                    backgroundColor: MATERIAL_CATALOG[selectedPart.material].swatchHex,
                  }}
                />
                {MATERIAL_CATALOG[selectedPart.material].name}
              </span>
              <button
                type="button"
                onClick={() =>
                  onIsolateMaterial(
                    isolatedMaterial === selectedPart.material ? null : selectedPart.material
                  )
                }
                className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                {isolatedMaterial === selectedPart.material ? 'Show all' : 'Isolate material'}
              </button>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
              {selectedPart.materialReason ??
                MATERIAL_CATALOG[selectedPart.material].engineeringProperties}
            </p>
          </div>

          <p className="mt-2 text-[11px] text-slate-500">
            Reconstructed from: {selectedPart.sourceFigures.join(', ')}
          </p>
        </section>
      )}

      {/* Visibility & Material filter reset bar */}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600 tabular-nums">
          {assembly.parts.length} components ({assembly.parts.length - hiddenPartIds.size} visible)
        </p>
        <div className="flex items-center gap-3">
          {isolatedMaterial && (
            <button
              type="button"
              onClick={() => onIsolateMaterial(null)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              <span>Clear material filter</span>
            </button>
          )}
          {hiddenPartIds.size > 0 && (
            <button
              type="button"
              onClick={onShowAllParts}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Show all</span>
            </button>
          )}
        </div>
      </div>

      {/* Component Groups */}
      {groups.map((layer) => {
        const layerParts = assembly.parts.filter((p) => p.layer === layer);
        if (layerParts.length === 0) return null;

        return (
          <section key={layer} aria-label={LAYER_META[layer].heading}>
            <h3 className="font-display text-xs font-semibold text-slate-500">
              {LAYER_META[layer].heading}
            </h3>
            <ul className="mt-2 flex flex-col divide-y divide-slate-200 border-t border-b border-slate-200">
              {layerParts.map((part) => {
                const isSelected = part.id === selectedPartId;
                const isHidden = hiddenPartIds.has(part.id);
                const matInfo = MATERIAL_CATALOG[part.material];
                const isDimmedByFilter =
                  isolatedMaterial !== null && part.material !== isolatedMaterial;

                return (
                  <li
                    key={part.id}
                    className={`flex items-center justify-between gap-2 py-2.5 transition-colors ${
                      isSelected ? 'bg-blue-50/70 -mx-2 px-2 rounded-md' : ''
                    } ${isDimmedByFilter ? 'opacity-45' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPart(isSelected ? null : part.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums shrink-0">
                          {part.refNumeral}
                        </span>
                        <span
                          className={`truncate text-xs font-semibold ${
                            isHidden ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {part.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 pl-6 text-[11px] text-slate-500">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/15"
                          style={{ backgroundColor: matInfo.swatchHex }}
                        />
                        <span className="truncate">
                          {matInfo.name} · {part.sourceFigures.join(', ')}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onTogglePartVisibility(part.id)}
                      aria-label={isHidden ? `Show ${part.name}` : `Hide ${part.name}`}
                      aria-pressed={isHidden}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                    >
                      {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

