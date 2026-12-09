import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Eye,
  FileWarning,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { PatentDossier } from '../types.ts';
import { Blueprint3DViewport } from './Blueprint3DViewport.tsx';

interface BlueprintLabViewProps {
  dossier: PatentDossier;
  dossiers: PatentDossier[];
  onSelectDossier: (id: string) => void;
  onOpenUploadModal: () => void;
  onOpenPatentBrief: () => void;
  onOpenStrategicMatrix: () => void;
  onPrototypeGenerated: (dossierId: string, imageDataUri: string) => void;
  requirePatentDiagrams: boolean;
  onToggleRequirePatentDiagrams: (next: boolean) => void;
  onSynthesize3DFromFigures: (dossierId: string) => Promise<void>;
  onRegenerate3D: (dossierId: string, feedbackNote?: string) => Promise<void>;
  isSynthesizing3D?: boolean;
}

export const BlueprintLabView: React.FC<BlueprintLabViewProps> = ({
  dossier,
  dossiers,
  onSelectDossier,
  onOpenUploadModal,
  onOpenPatentBrief,
  onOpenStrategicMatrix,
  onPrototypeGenerated,
  requirePatentDiagrams,
  onToggleRequirePatentDiagrams,
  onSynthesize3DFromFigures,
  onRegenerate3D,
  isSynthesizing3D,
}) => {
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(
    dossier.blueprintData.annotations[0]?.id ?? null,
  );
  const [inspectorTab, setInspectorTab] = useState<'annotations' | 'bom' | 'figure'>('annotations');
  const [regenError, setRegenError] = useState<string | null>(null);

  const annotations = dossier.blueprintData?.annotations ?? [];
  const parts = dossier.blueprintData?.parts ?? [];
  const isRenderBlocked = Boolean(dossier.renderBlocked) || parts.length === 0;
  const hasAvailableFigures =
    (dossier.fetchedFigures?.length ?? 0) > 0 ||
    (dossier.uploadedDiagrams?.length ?? 0) > 0 ||
    Boolean(dossier.uploadedFigureDataUri);
  const activeAnnotation =
    annotations.find((a) => a.id === selectedAnnotationId) ?? annotations[0] ?? null;
  const primaryFigurePreview =
    dossier.uploadedFigureDataUri ||
    dossier.uploadedDiagrams?.[0]?.dataUri ||
    dossier.fetchedFigures?.[0]?.imageUrl ||
    null;

  const triggerRegenerate3D = async (feedbackNote?: string) => {
    setRegenError(null);
    try {
      await onRegenerate3D(dossier.id, feedbackNote);
      setSelectedAnnotationId(null);
    } catch (err) {
      setRegenError(
        err instanceof Error ? err.message : 'Unable to regenerate 3D render from patent drawings.',
      );
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      {/* Header & Dossier Selector Toolbar */}
      <div className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
            02. Interactive 3D Blueprint &amp; Patent Annotation Lab
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            {dossier.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-medium text-slate-800">{dossier.patentNumber}</span>
            <span aria-hidden="true">·</span>
            <span>Benchmarked against: {dossier.baselineEquipment}</span>
            <span aria-hidden="true">·</span>
            <span>{parts.length} modeled sub-assemblies</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={requirePatentDiagrams}
              onChange={(e) => onToggleRequirePatentDiagrams(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
            Require Patent Diagrams
          </label>

          <select
            aria-label="Select Patent Dossier"
            value={dossier.id}
            onChange={(e) => {
              onSelectDossier(e.target.value);
              setSelectedAnnotationId(null);
            }}
            className="max-w-xs truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            {dossiers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.patentNumber} — {d.title.slice(0, 42)}
              </option>
            ))}
          </select>

          {!isRenderBlocked && (
            <button
              type="button"
              disabled={isSynthesizing3D}
              onClick={() => void triggerRegenerate3D()}
              title="Regenerate 3D render from patent drawings if it looks inaccurate"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {isSynthesizing3D ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
              )}
              Regenerate 3D
            </button>
          )}

          <button
            type="button"
            onClick={onOpenUploadModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Patent Image
          </button>

          <button
            type="button"
            onClick={onOpenStrategicMatrix}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            Strategic &amp; Geopolitical Matrix
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {regenError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {regenError}
        </div>
      )}

      {/* Main Split: 3D Viewport (or Diagram Guardrail Notice) + Synchronized Claim Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <div className="h-[560px] lg:col-span-7 lg:h-[640px]">
          {isRenderBlocked ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/40 p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-200 bg-white text-amber-700 shadow-sm">
                <FileWarning className="h-6 w-6" />
              </div>
              <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-wider text-amber-800">
                Figure-Grounding Guardrail · 3D Render Not Created
              </p>
              <h2 className="mt-1 font-display text-xl font-semibold text-slate-900">
                No Patent Diagrams Available for 3D Reconstruction
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-700">
                {dossier.renderBlockedReason ||
                  'No diagrams were found in this patent or PDF specification. To prevent ungrounded 3D models, 3D rendering is skipped until at least one patent figure is present.'}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {(hasAvailableFigures || !requirePatentDiagrams) ? (
                  <button
                    type="button"
                    disabled={isSynthesizing3D}
                    onClick={() => void onSynthesize3DFromFigures(dossier.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isSynthesizing3D ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Generating 3D...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />
                        {hasAvailableFigures
                          ? 'Generate 3D Render from Attached Figures'
                          : 'Generate Text-Estimated 3D Render'}
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenPatentBrief}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Go to Patent to Pull / Attach Figures
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenUploadModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload New Patent Diagram
                </button>
              </div>
            </div>
          ) : (
            <Blueprint3DViewport
              parts={parts}
              annotations={annotations}
              selectedAnnotationId={activeAnnotation?.id ?? null}
              onSelectAnnotation={(id) => {
                setSelectedAnnotationId(id);
                if (id) setInspectorTab('annotations');
              }}
              title={dossier.patentNumber}
              dossierMeta={{
                id: dossier.id,
                title: dossier.title,
                patentNumber: dossier.patentNumber,
                baselineEquipment: dossier.baselineEquipment,
                blueprintSummary: dossier.blueprintSummary,
              }}
              prototypeImageUrl={dossier.prototypeImageDataUri}
              patentFigureBase64={dossier.uploadedFigureDataUri}
              patentFigureSourceUrl={dossier.fetchedFigures?.[0]?.sourceUrl}
              onPrototypeGenerated={(uri) => onPrototypeGenerated(dossier.id, uri)}
              onRegenerate3D={triggerRegenerate3D}
              isRegenerating3D={isSynthesizing3D}
            />
          )}
        </div>

        <aside className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-5 lg:h-[640px]">
          {/* Segmented Inspector Tabs */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInspectorTab('annotations')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorTab === 'annotations'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Annotations ({annotations.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('bom')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorTab === 'bom'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sub-Assemblies ({parts.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('figure')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inspectorTab === 'figure'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Source Abstract
              </button>
            </div>
          </div>

          {/* Inspector Body */}
          <div className="flex-1 overflow-y-auto p-5">
            {inspectorTab === 'annotations' && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600">
                  {dossier.blueprintSummary}
                </p>

                {annotations.map((ann) => {
                  const selected = activeAnnotation?.id === ann.id;
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => setSelectedAnnotationId(ann.id)}
                      className={`w-full rounded-lg border p-4 text-left transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/60'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${
                              selected
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {ann.pinNumber}
                          </span>
                          <span className="text-sm font-semibold text-slate-900">
                            {ann.title}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {ann.claimRef}
                        </span>
                      </div>

                      <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                        {ann.description}
                      </p>

                      <div className="mt-2.5 border-t border-slate-200/70 pt-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                          Operational Field Impact
                        </p>
                        <p className="mt-0.5 text-xs text-slate-700">{ann.practicalFieldImpact}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {inspectorTab === 'bom' && (
              <div className="divide-y divide-slate-100">
                {parts.map((part) => (
                  <div key={part.id} className="py-3 first:pt-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <Box className="h-3.5 w-3.5 text-blue-600" />
                        {part.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {part.geometry}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                      <span>{part.subsystem}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{part.material.replace('_', ' ')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {inspectorTab === 'figure' && (
              <div className="space-y-4">
                {primaryFigurePreview ? (
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] font-mono text-slate-600">
                      <span>Reference Patent Figure 1</span>
                      <span>{dossier.patentNumber}</span>
                    </div>
                    <img
                      src={primaryFigurePreview}
                      alt={`Patent figure for ${dossier.title}`}
                      className="max-h-64 w-full object-contain bg-white p-2"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                    <Eye className="mx-auto h-6 w-6 text-slate-400" />
                    <p className="mt-2 text-xs font-medium text-slate-700">
                      No Patent Figure Loaded Yet
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Open the Patent tab to pull registry drawings or upload a patent schematic image.
                    </p>
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Technical Abstract
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {dossier.abstract}
                  </p>
                </div>

                {dossier.sourceUrls.length > 0 && (
                  <div className="border-t border-slate-100 pt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Verified Source Links
                    </h3>
                    <ul className="mt-1.5 space-y-1">
                      {dossier.sourceUrls.map((url, idx) => (
                        <li key={idx}>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="break-all text-xs text-blue-600 hover:underline"
                          >
                            {url}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600 flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>
              Drag to orbit, scroll to zoom, or click any 3D component or numbered pin to inspect its patent claim.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
};
