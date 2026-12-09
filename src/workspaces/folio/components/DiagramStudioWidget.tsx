import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Download,
  FileCode2,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  analyzePatentDiagram,
  getPatentImageProxyUrl,
  reconstruct3DVolume,
} from '../services/api';
import type { DiagramAnalysis, ResearchDocument, VolumeBlueprint } from '../types';
import { generateProceduralPatentDrawingDataUrl } from '../utils/patentSchematic';
import { resolveDocumentTrl } from '../utils/trlGrading';
import { PatentVolumeViewer } from './PatentVolumeViewer';

interface DiagramStudioWidgetProps {
  documents: ResearchDocument[];
  selectedDoc: ResearchDocument | null;
  onSelectDocId: (id: string) => void;
  onRefreshPatentFromGoogle: (doc: ResearchDocument) => Promise<void>;
  isRefreshingPatent: boolean;
}

export function DiagramStudioWidget({
  documents,
  selectedDoc,
  onSelectDocId,
  onRefreshPatentFromGoogle,
  isRefreshingPatent,
}: DiagramStudioWidgetProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [renderMode, setRenderMode] = useState<'standard' | 'crisp' | 'blueprint'>('crisp');
  const [stageTab, setStageTab] = useState<'2d' | 'split' | '3d'>('2d');
  const [uploadedImages, setUploadedImages] = useState<
    Array<{ dataUrl: string; base64: string; mimeType: string; name: string }>
  >([]);
  const [proceduralEnabled, setProceduralEnabled] = useState(false);
  const [diagramAnalysis, setDiagramAnalysis] = useState<DiagramAnalysis | null>(null);
  const [volumeBlueprint, setVolumeBlueprint] = useState<VolumeBlueprint | null>(null);
  const [selectedNumeral, setSelectedNumeral] = useState<string | null>(null);
  const [isAnalyzingDiagram, setIsAnalyzingDiagram] = useState(false);
  const [isRendering3D, setIsRendering3D] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoRenderedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setActiveIndex(0);
    setZoom(1);
    setStageTab('2d');
    setProceduralEnabled(false);
    setDiagramAnalysis(null);
    setVolumeBlueprint(null);
    setSelectedNumeral(null);
    setErrorMsg(null);
  }, [selectedDoc?.id]);

  // Automatically trigger live 2D-to-3D volume reconstruction for the Space Rocket showcase patent on initial mount
  useEffect(() => {
    if (
      selectedDoc?.canonicalId === 'US11933249B2' &&
      selectedDoc.figureUrls.length > 0 &&
      !autoRenderedIdsRef.current.has(selectedDoc.id)
    ) {
      autoRenderedIdsRef.current.add(selectedDoc.id);
      setIsRendering3D(true);
      setErrorMsg(null);
      reconstruct3DVolume({
        figureUrl: selectedDoc.figureUrls[0],
        title: selectedDoc.title,
        claims: selectedDoc.claims,
        abstract: selectedDoc.abstract,
      })
        .then((res) => {
          setVolumeBlueprint(res.volumeBlueprint);
          setSelectedNumeral(res.volumeBlueprint.components[0]?.numeral || null);
          setStageTab('split');
        })
        .catch((err) => {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to reconstruct 3D rocket volume.'
          );
        })
        .finally(() => {
          setIsRendering3D(false);
        });
    }
  }, [selectedDoc]);

  const patentDocs = documents.filter((d) => d.sourceType === 'patent');
  const remoteFigures = selectedDoc?.figureUrls || [];

  const totalFigures = remoteFigures.length + uploadedImages.length;
  const isUploadedSlot = activeIndex >= remoteFigures.length;
  const activeRemoteUrl = !isUploadedSlot ? remoteFigures[activeIndex] || null : null;
  const activeUploaded = isUploadedSlot
    ? uploadedImages[activeIndex - remoteFigures.length] || null
    : null;

  const shouldUseProcedural =
    totalFigures === 0 &&
    Boolean(selectedDoc) &&
    (selectedDoc?.sourceType === 'patent' || proceduralEnabled);

  const proceduralDataUrl = useMemo(() => {
    if (!shouldUseProcedural || !selectedDoc) return '';
    return generateProceduralPatentDrawingDataUrl(selectedDoc);
  }, [shouldUseProcedural, selectedDoc]);

  const imgSrc = activeRemoteUrl
    ? getPatentImageProxyUrl(activeRemoteUrl)
    : activeUploaded
      ? activeUploaded.dataUrl
      : proceduralDataUrl;

  const isProceduralActive = !activeRemoteUrl && !activeUploaded && Boolean(proceduralDataUrl);

  const handleUploadDiagram = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setUploadedImages((prev) => {
        const next = [
          ...prev,
          { dataUrl, base64, mimeType: file.type || 'image/png', name: file.name },
        ];
        setActiveIndex(remoteFigures.length + next.length - 1);
        setVolumeBlueprint(null);
        setDiagramAnalysis(null);
        setStageTab('2d');
        return next;
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const resolveImagePayload = () => {
    if (activeRemoteUrl) {
      return { figureUrl: activeRemoteUrl };
    }
    if (activeUploaded) {
      return {
        imageBase64: activeUploaded.base64,
        mimeType: activeUploaded.mimeType,
      };
    }
    if (proceduralDataUrl) {
      return {
        imageBase64: proceduralDataUrl.split(',')[1] || '',
        mimeType: 'image/png',
      };
    }
    return null;
  };

  const handleExplainCallouts = async () => {
    if (!selectedDoc) return;
    const payload = resolveImagePayload();
    if (!payload) return;
    setIsAnalyzingDiagram(true);
    setErrorMsg(null);
    try {
      const res = await analyzePatentDiagram({
        ...payload,
        title: selectedDoc.title,
        claims: selectedDoc.claims,
        abstract: selectedDoc.abstract,
        figureIndex: activeIndex,
      });
      setDiagramAnalysis(res.diagramAnalysis);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze patent line drawing.');
    } finally {
      setIsAnalyzingDiagram(false);
    }
  };

  const handleRender3DVolume = async () => {
    if (!selectedDoc) return;
    const payload = resolveImagePayload();
    if (!payload) return;
    setIsRendering3D(true);
    setErrorMsg(null);
    try {
      const res = await reconstruct3DVolume({
        ...payload,
        title: selectedDoc.title,
        claims: selectedDoc.claims,
        abstract: selectedDoc.abstract,
        callouts: diagramAnalysis?.callouts,
      });
      setVolumeBlueprint(res.volumeBlueprint);
      setSelectedNumeral(res.volumeBlueprint.components[0]?.numeral || null);
      setStageTab('split');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reconstruct 3D volume from drawing.'
      );
    } finally {
      setIsRendering3D(false);
    }
  };

  const filterClass =
    renderMode === 'crisp'
      ? 'contrast-150 grayscale'
      : renderMode === 'blueprint'
        ? 'invert contrast-125'
        : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Automated Patent Diagrams &amp; 3D Volume Renderer
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
            <span>
              Renders 2D patent line drawings from patents.google.com and reconstructs interactive 3D volumetric CAD assemblies
            </span>
            {selectedDoc && (() => {
              const trl = resolveDocumentTrl(selectedDoc);
              return (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums font-medium" style={{ color: trl.spec.textHex }}>
                    <span
                      className="w-2 h-2 rounded-xs inline-block"
                      style={{ backgroundColor: trl.spec.hex }}
                    />
                    TRL {trl.level} ({trl.label}) · {trl.confidence}% Confidence
                  </span>
                </>
              );
            })()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {patentDocs.length > 0 && (
            <select
              value={selectedDoc?.id || ''}
              onChange={(e) => onSelectDocId(e.target.value)}
              className="max-w-[210px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.canonicalId} — {doc.title.slice(0, 36)}
                </option>
              ))}
            </select>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUploadDiagram}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-slate-500" />
            <span>Upload Drawing</span>
          </button>

          {selectedDoc?.sourceType === 'patent' && (
            <button
              type="button"
              onClick={() => onRefreshPatentFromGoogle(selectedDoc)}
              disabled={isRefreshingPatent}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {isRefreshingPatent ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {isRefreshingPatent
                  ? 'Fetching Figures…'
                  : remoteFigures.length > 0
                    ? 'Refresh Figures'
                    : 'Load Figures from Google Patents'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Rendering & 2D -> 3D Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'crisp', label: 'Crisp Ink' },
                { id: 'standard', label: 'Original' },
                { id: 'blueprint', label: 'Blueprint' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setRenderMode(mode.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  renderMode === mode.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {volumeBlueprint && (
            <div className="flex items-center gap-1 pl-2 border-l border-slate-200">
              {(
                [
                  { id: '2d', label: '2D Drawing' },
                  { id: 'split', label: '2D → 3D Split' },
                  { id: '3d', label: '3D Volume' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStageTab(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    stageTab === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
            aria-label="Zoom out diagram"
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200/70 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums text-[11px] text-slate-600 w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.6, +(z + 0.2).toFixed(2)))}
            aria-label="Zoom in diagram"
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200/70 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset diagram zoom"
            className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-200/70 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {imgSrc && (
            <>
              <a
                href={imgSrc}
                download={`${selectedDoc?.canonicalId || 'patent'}_fig_${activeIndex + 1}.png`}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Save 2D</span>
              </a>

              <button
                type="button"
                onClick={handleExplainCallouts}
                disabled={isAnalyzingDiagram}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 rounded transition-colors whitespace-nowrap cursor-pointer"
              >
                {isAnalyzingDiagram ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 text-blue-700" />
                )}
                <span>{isAnalyzingDiagram ? 'Inspecting…' : 'Explain Callouts'}</span>
              </button>

              <button
                type="button"
                onClick={handleRender3DVolume}
                disabled={isRendering3D}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded transition-colors whitespace-nowrap cursor-pointer"
              >
                {isRendering3D ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Box className="w-3 h-3" />
                )}
                <span>{isRendering3D ? 'Reconstructing 3D…' : 'Render 3D Volume'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stage */}
      {!imgSrc ? (
        <div className="border border-dashed border-slate-200 rounded-md p-8 text-center flex flex-col items-center gap-3 bg-slate-50/40">
          <svg
            viewBox="0 0 120 72"
            className="w-24 h-14 text-slate-300"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <rect x="8" y="8" width="104" height="56" rx="4" />
            <line x1="22" y1="24" x2="66" y2="24" />
            <line x1="22" y1="36" x2="96" y2="36" />
            <rect x="22" y="44" width="44" height="10" />
            <circle cx="88" cy="24" r="6" />
          </svg>
          <div>
            <p className="text-sm font-medium text-slate-700">
              No rendered diagrams loaded for {selectedDoc?.canonicalId || 'this document'} yet
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Upload a line drawing image or generate a technical schematic from the document specification to render a 3D volume.
            </p>
          </div>
          {selectedDoc && (
            <button
              type="button"
              onClick={() => setProceduralEnabled(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5 text-blue-700" />
              <span>Generate 2D Schematic</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {isProceduralActive && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-600">
              <span>
                Showing synthesized 2D reference schematic for{' '}
                <strong className="font-mono text-slate-800">{selectedDoc?.canonicalId}</strong>{' '}
                — click <strong>Render 3D Volume</strong> to extrude or{' '}
                <strong>Load Figures from Google Patents</strong> for filed sheets.
              </span>
            </div>
          )}

          <div
            className={
              stageTab === 'split' && volumeBlueprint
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch'
                : 'block'
            }
          >
            {/* 2D Line Drawing Pane */}
            {(stageTab === '2d' || stageTab === 'split' || !volumeBlueprint) && (
              <div
                className={`border border-slate-200 rounded-md overflow-auto ${
                  stageTab === 'split' && volumeBlueprint ? 'h-[430px]' : 'h-[320px]'
                } flex items-center justify-center p-4 ${
                  renderMode === 'blueprint' ? 'bg-slate-900' : 'bg-white'
                }`}
              >
                {imgSrc && !failedUrls[imgSrc] ? (
                  <img
                    src={imgSrc}
                    alt={`Patent diagram figure ${activeIndex + 1} for ${selectedDoc?.canonicalId || ''}`}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedUrls((prev) => ({ ...prev, [imgSrc]: true }))}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
                    className={`max-h-[360px] w-auto object-contain transition-transform duration-150 ${filterClass}`}
                  />
                ) : (
                  <div className="text-xs text-slate-500 text-center">
                    Unable to render this remote image asset. Try refreshing figures from
                    patents.google.com or uploading a local figure.
                  </div>
                )}
              </div>
            )}

            {/* 3D Volumetric WebGL Viewport */}
            {volumeBlueprint && (stageTab === '3d' || stageTab === 'split') && (
              <PatentVolumeViewer
                sourceImageUrl={imgSrc}
                blueprint={volumeBlueprint}
                diagramCallouts={diagramAnalysis?.callouts}
                selectedNumeral={selectedNumeral}
                onSelectNumeral={setSelectedNumeral}
              />
            )}
          </div>

          {totalFigures > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {Array.from({ length: totalFigures }).map((_, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setDiagramAnalysis(null);
                      setVolumeBlueprint(null);
                      setSelectedNumeral(null);
                      setStageTab('2d');
                    }}
                    className={`px-3 py-1.5 text-xs font-mono tabular-nums rounded border transition-colors shrink-0 cursor-pointer ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50 text-blue-700 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    FIG. {idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {errorMsg}
        </p>
      )}

      {volumeBlueprint && (
        <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                3D Volume Assembly — {volumeBlueprint.renderTitle}
              </h4>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {volumeBlueprint.summary}
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-600 uppercase">
              {volumeBlueprint.volumeMode.replace(/_/g, ' ')}
            </span>
          </div>
          {volumeBlueprint.components.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
              {volumeBlueprint.components.map((comp, idx) => {
                const isActive =
                  Boolean(selectedNumeral) &&
                  selectedNumeral?.replace(/^#/, '').toLowerCase() ===
                    comp.numeral.replace(/^#/, '').toLowerCase();
                return (
                  <button
                    key={`${comp.numeral}-${idx}`}
                    type="button"
                    onClick={() => setSelectedNumeral(comp.numeral)}
                    className={`text-left text-xs rounded p-2.5 flex items-start gap-2 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50/80 border-blue-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0 mt-1 border border-slate-300"
                      style={{ backgroundColor: comp.colorHex || '#64748b' }}
                    />
                    <div className="min-w-0">
                      <div className="truncate">
                        <span className="font-mono tabular-nums font-semibold text-blue-700 mr-1.5">
                          {comp.numeral}
                        </span>
                        <span className="font-medium text-slate-900">{comp.name}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{comp.role}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {diagramAnalysis && (
        <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 space-y-3">
          <div>
            <h4 className="text-xs font-semibold text-slate-900">
              {diagramAnalysis.figureTitle}
            </h4>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {diagramAnalysis.caption}
            </p>
          </div>
          {diagramAnalysis.callouts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200">
              {diagramAnalysis.callouts.map((c, idx) => {
                const isActive =
                  Boolean(selectedNumeral) &&
                  selectedNumeral?.replace(/^#/, '').toLowerCase() ===
                    c.numeral.replace(/^#/, '').toLowerCase();
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedNumeral(c.numeral)}
                    className={`text-left text-xs rounded p-2 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50/80 border-blue-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="font-mono tabular-nums font-semibold text-blue-700 mr-1.5">
                      {c.numeral}
                    </span>
                    <span className="font-medium text-slate-900">{c.component}</span>
                    <p className="text-[11px] text-slate-600 mt-0.5">{c.role}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

