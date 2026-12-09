import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  ImagePlus,
  Loader2,
  Maximize2,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { dispatchWorkspaceHandoff, looksLikePatentId } from '../../../lib/workspaceBridge';
import { getNasaTrlDefinition, parseTrlFromText } from '../data/nasaTrl.ts';
import { PatentDossier, PatentFigureItem } from '../types.ts';
import { CanvasPdfViewer } from './CanvasPdfViewer.tsx';
import { TrlMeter } from './TrlMeter.tsx';

interface PatentBriefViewProps {
  dossier: PatentDossier;
  dossiers: PatentDossier[];
  isBookmarked: boolean;
  onToggleBookmark: () => void;
  onSelectDossier: (id: string) => void;
  onLookupPatentByNumber: (patentNumber: string) => Promise<void>;
  isLookingUpPatent?: boolean;
  onFetchFigures: (dossierId: string, overridePatentNumber?: string) => Promise<void>;
  onAttachPdf: (dossierId: string, pdfDataUri: string, pdfName: string) => void;
  onAttachDiagram: (dossierId: string, name: string, dataUri: string) => void;
  onSynthesize3DFromFigures: (dossierId: string) => Promise<void>;
  isSynthesizing3D?: boolean;
  onOpen3DLab: () => void;
}

export const PatentBriefView: React.FC<PatentBriefViewProps> = ({
  dossier,
  dossiers,
  isBookmarked,
  onToggleBookmark,
  onSelectDossier,
  onLookupPatentByNumber,
  isLookingUpPatent,
  onFetchFigures,
  onAttachPdf,
  onAttachDiagram,
  onSynthesize3DFromFigures,
  isSynthesizing3D,
  onOpen3DLab,
}) => {
  const [selectedFigureIdx, setSelectedFigureIdx] = useState(0);
  const [zoomedFigure, setZoomedFigure] = useState<PatentFigureItem | null>(null);
  const [isFetchingFigures, setIsFetchingFigures] = useState(false);
  const [lookupPatentId, setLookupPatentId] = useState(dossier.patentNumber);
  const [exactSearchInput, setExactSearchInput] = useState('');
  const [exactSearchError, setExactSearchError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Build ordered Figure 1..N list combining registry figures and manually uploaded figures
  const uploadedFigures: PatentFigureItem[] = [];
  if (dossier.uploadedDiagrams && dossier.uploadedDiagrams.length > 0) {
    dossier.uploadedDiagrams.forEach((d, idx) => {
      uploadedFigures.push({
        figureNumber: idx + 1,
        label: `Figure ${idx + 1}`,
        imageUrl: d.dataUri,
      });
    });
  } else if (dossier.uploadedFigureDataUri) {
    uploadedFigures.push({
      figureNumber: 1,
      label: 'Figure 1',
      imageUrl: dossier.uploadedFigureDataUri,
    });
  }

  const fetchedFigures: PatentFigureItem[] = (dossier.fetchedFigures ?? []).map((fig, idx) => ({
    ...fig,
    figureNumber: uploadedFigures.length + idx + 1,
    label: `Figure ${uploadedFigures.length + idx + 1}`,
  }));

  const figures: PatentFigureItem[] = [...uploadedFigures, ...fetchedFigures];
  const activeFigure = figures[selectedFigureIdx] ?? figures[0] ?? null;

  const activePdfSrc = dossier.uploadedPdfDataUri || dossier.fetchedPdfUrl || null;
  const activePdfTitle =
    dossier.uploadedPdfName ||
    (dossier.fetchedPdfUrl ? `${dossier.patentNumber} — Official Patent Specification PDF` : null);
  const downloadPdfFilename =
    dossier.uploadedPdfName || `${dossier.patentNumber || 'patent'}.pdf`;
  const downloadPdfHref = dossier.uploadedPdfDataUri
    ? dossier.uploadedPdfDataUri
    : dossier.fetchedPdfUrl
    ? `${dossier.fetchedPdfUrl}&download=1&filename=${encodeURIComponent(downloadPdfFilename)}`
    : null;
  const fallbackRegistryUrl = dossier.fetchedPatentPageUrl || dossier.sourceUrls[0] || null;

  // Reset to Figure 1 when switching patents
  useEffect(() => {
    setSelectedFigureIdx(0);
    setLookupPatentId(dossier.patentNumber);
    setStatusError(null);
  }, [dossier.id, dossier.patentNumber]);

  // Clamp selectedFigureIdx if list length changes
  useEffect(() => {
    if (selectedFigureIdx >= figures.length && figures.length > 0) {
      setSelectedFigureIdx(0);
    }
  }, [figures.length, selectedFigureIdx]);

  // Automatically pull patent figures & PDF from registry when opening a patent dossier
  useEffect(() => {
    if (dossier.figuresFetchedAttempted) return;
    if (!dossier.patentNumber && dossier.sourceUrls.length === 0) return;

    let cancelled = false;
    setIsFetchingFigures(true);
    setStatusError(null);

    onFetchFigures(dossier.id)
      .catch((err) => {
        if (!cancelled) {
          setStatusError(err instanceof Error ? err.message : 'Unable to pull patent figures.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsFetchingFigures(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dossier.id, dossier.figuresFetchedAttempted, dossier.patentNumber, dossier.sourceUrls.length, onFetchFigures]);

  const handleExactPatentLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = exactSearchInput.trim();
    if (!trimmed) {
      setExactSearchError('Enter an exact patent publication number (e.g., EP4215033A1 or US10980168B2).');
      return;
    }
    setExactSearchError(null);
    try {
      await onLookupPatentByNumber(trimmed);
      setExactSearchInput('');
    } catch (err) {
      setExactSearchError(
        err instanceof Error ? err.message : 'Unable to look up that exact patent number.',
      );
    }
  };

  const handleManualPull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupPatentId.trim()) return;
    setIsFetchingFigures(true);
    setStatusError(null);
    try {
      await onFetchFigures(dossier.id, lookupPatentId.trim());
      setSelectedFigureIdx(0);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to pull patent figures.');
    } finally {
      setIsFetchingFigures(false);
    }
  };

  const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setStatusError('PDF document must be under 10 MB.');
      return;
    }
    setStatusError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAttachPdf(dossier.id, reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDiagramUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setStatusError(null);
    for (const file of files) {
      if (file.size > 6 * 1024 * 1024) {
        setStatusError(`Diagram "${file.name}" exceeds 6 MB.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          onAttachDiagram(dossier.id, file.name, reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const patentTrlLevel =
    dossier.trlLevel ?? parseTrlFromText(dossier.strategicData?.readinessLevel, 5);
  const patentTrlDef = getNasaTrlDefinition(patentTrlLevel);
  const patentTrlLabel =
    dossier.trlLabel ||
    dossier.strategicData?.readinessLevel ||
    `TRL ${patentTrlLevel} — ${patentTrlDef.shortTitle}`;
  const baselineTrlLevel = dossier.baselineTrlLevel ?? 9;
  const baselineTrlDef = getNasaTrlDefinition(baselineTrlLevel);
  const baselineTrlLabel =
    dossier.baselineTrlLabel || `TRL ${baselineTrlLevel} — ${baselineTrlDef.shortTitle}`;

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Header & Selector */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
            02. Patent
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            {dossier.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-medium text-slate-800">{dossier.patentNumber}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold text-blue-700">
              TRL {patentTrlLevel}/9
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {dossier.sourceType === 'patent'
                ? 'Patent Filing'
                : dossier.sourceType === 'journal'
                ? 'Academic Journal'
                : 'Uploaded Document'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Baseline Equipment: {dossier.baselineEquipment} (TRL {baselineTrlLevel}/9)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Patent Dossier"
            value={dossier.id}
            onChange={(e) => onSelectDossier(e.target.value)}
            className="max-w-xs truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            {dossiers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.patentNumber} — {d.title.slice(0, 42)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleBookmark}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
              isBookmarked
                ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isBookmarked ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" />
                Saved
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" />
                Bookmark
              </>
            )}
          </button>

          {looksLikePatentId(dossier.patentNumber) && (
            <>
              <button
                type="button"
                onClick={() =>
                  dispatchWorkspaceHandoff({
                    sourceWorkspace: 'agriq',
                    targetWorkspace: 'patentledger',
                    patentId: dossier.patentNumber,
                    title: dossier.title,
                  })
                }
                title={`Trace ${dossier.patentNumber} across national patent offices in PatentLedger`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
              >
                <FileSearch className="h-3.5 w-3.5 text-blue-700" />
                Trace Portfolio
              </button>

              <button
                type="button"
                onClick={() =>
                  dispatchWorkspaceHandoff({
                    sourceWorkspace: 'agriq',
                    targetWorkspace: 'safety',
                    patentId: dossier.patentNumber,
                    title: dossier.title,
                  })
                }
                title={`Open ${dossier.patentNumber} in Safety 3D CAD Cutaway Studio`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                3D CAD Cutaway
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onOpen3DLab}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            Open in 3D Blueprint Lab
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Exact Patent Number Search Bar */}
      <form
        onSubmit={handleExactPatentLookup}
        className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={exactSearchInput}
              onChange={(e) => {
                setExactSearchInput(e.target.value);
                if (exactSearchError) setExactSearchError(null);
              }}
              placeholder="Search by exact patent number (e.g., EP4215033A1, US10980168B2, WO2022101234A1)..."
              aria-label="Search by exact patent number"
              disabled={isLookingUpPatent}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
            />
          </div>

          <button
            type="submit"
            disabled={isLookingUpPatent || !exactSearchInput.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-600 disabled:opacity-60 whitespace-nowrap"
          >
            {isLookingUpPatent ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Looking Up Patent...
              </>
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                Look Up Patent
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Exact publication ID lookup — loads official patent brief, TRL calibration, drawing figures, and specification PDF directly.
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            Format: CountryCode + Number + KindCode
          </span>
        </div>

        {exactSearchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800">
            {exactSearchError}
          </div>
        )}
      </form>

      {statusError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {statusError}
        </div>
      )}

      {(dossier.renderBlocked || (dossier.blueprintData?.parts?.length ?? 0) === 0) && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                3D Rendering Guardrail Active · Not Created
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                {dossier.renderBlockedReason ||
                  'No diagrams were found in this patent or PDF. 3D rendering was skipped because 3D models must be grounded in patent figures.'}
              </p>
            </div>
          </div>
          {figures.length > 0 && (
            <button
              type="button"
              disabled={isSynthesizing3D}
              onClick={() => void onSynthesize3DFromFigures(dossier.id)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {isSynthesizing3D ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Generating 3D from Figures...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Create 3D Render from Figure(s)
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* 1. Top Full-Width Section: Patent Brief & Description */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Patent Brief &amp; Description
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500">{dossier.patentNumber}</span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left: Abstract / Claims Summary & 3D Synthesis Reference */}
          <div className="lg:col-span-7 space-y-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Abstract / Claims Summary
              </p>
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                {dossier.abstract}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                3D Synthesis Reference
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {dossier.blueprintSummary}
              </p>
            </div>
          </div>

          {/* Right: NASA TRL Calibration & Original Registry Sources */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 space-y-3.5">
              <TrlMeter
                prefix="Patent TRL"
                level={patentTrlLevel}
                label={patentTrlLabel}
                rationale={dossier.trlRationale || patentTrlDef.summary}
                showReferenceLink
              />
              <div className="border-t border-slate-200 pt-3">
                <TrlMeter
                  prefix={`Baseline (${dossier.baselineEquipment})`}
                  level={baselineTrlLevel}
                  label={baselineTrlLabel}
                  compact
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Original Registry &amp; Journal Sources
              </p>
              {dossier.fetchedPatentPageUrl || dossier.sourceUrls.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {dossier.fetchedPatentPageUrl &&
                    !dossier.sourceUrls.includes(dossier.fetchedPatentPageUrl) && (
                      <li>
                        <a
                          href={dossier.fetchedPatentPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1.5 break-all text-xs font-medium text-blue-600 hover:underline"
                        >
                          <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{dossier.fetchedPatentPageUrl}</span>
                        </a>
                      </li>
                    )}
                  {dossier.sourceUrls.map((url, idx) => (
                    <li key={idx}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1.5 break-all text-xs font-medium text-blue-600 hover:underline"
                      >
                        <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{url}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Local uploaded dossier — no external registry URLs linked.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Middle Full-Width Section: Original Patent Figures */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Original Patent Figures {figures.length > 0 ? `(${figures.length} Total)` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              Showing Figure 1 by default — click any subsequent Figure button below to display its copy
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleManualPull} className="flex items-center gap-1.5">
              <input
                type="text"
                value={lookupPatentId}
                onChange={(e) => setLookupPatentId(e.target.value)}
                placeholder="Patent ID (e.g. EP4215033A1)"
                aria-label="Patent publication number to pull figures"
                className="w-44 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isFetchingFigures}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap"
              >
                {isFetchingFigures ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
                )}
                Pull Patent Figures
              </button>
            </form>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
              <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
              Add Diagram(s)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={handleDiagramUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Numbered Figure Selector Strip (Figure 1, Figure 2, Figure 3, ...) */}
        {figures.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Patent figures">
              {figures.map((fig, idx) => {
                const isSelected = idx === selectedFigureIdx;
                return (
                  <button
                    key={`${fig.label}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedFigureIdx(idx)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    {fig.label}
                  </button>
                );
              })}
            </div>

            {figures.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedFigureIdx((prev) => Math.max(0, prev - 1))}
                  disabled={selectedFigureIdx === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedFigureIdx((prev) => Math.min(figures.length - 1, prev + 1))
                  }
                  disabled={selectedFigureIdx >= figures.length - 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Active Figure Display Canvas */}
        <div className="mt-4">
          {isFetchingFigures && figures.length === 0 ? (
            <div className="flex h-[380px] flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
              <p className="mt-3 text-sm font-medium text-slate-800">
                Pulling original patent figures &amp; specification PDF...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Retrieving rasterized drawing plates from patent registry
              </p>
            </div>
          ) : activeFigure ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {activeFigure.label} of {figures.length} · Original Patent Drawing Copy
                </span>
                <div className="flex items-center gap-3">
                  {activeFigure.sourceUrl && (
                    <a
                      href={activeFigure.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600 whitespace-nowrap"
                    >
                      Original PNG
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setZoomedFigure(activeFigure)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Full Size
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-center bg-white p-4">
                <img
                  src={activeFigure.imageUrl}
                  alt={`${activeFigure.label} of ${dossier.patentNumber}`}
                  className="max-h-[540px] w-full object-contain"
                />
              </div>
            </div>
          ) : (
            <div className="flex h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
              <Search className="h-7 w-7 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                No Patent Registry Drawings Found Automatically
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-600">
                Enter a valid patent publication number above (for example, EP4215033A1 or US20190208700A1) and click Pull Patent Figures, or attach diagram images manually.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 3. Bottom Full-Width Section: Original Patent PDF Specification */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Original Patent PDF Specification
            </h2>
            <p className="text-xs text-slate-500">
              {activePdfTitle || 'Pulled automatically when available, or upload a local PDF'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {downloadPdfHref && (
              <a
                href={downloadPdfHref}
                download={downloadPdfFilename}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              {activePdfSrc ? 'Replace PDF' : 'Attach PDF'}
              <input
                type="file"
                accept="application/pdf"
                onChange={handlePdfUpload}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="mt-4">
          {activePdfSrc ? (
            <CanvasPdfViewer
              pdfSrc={activePdfSrc}
              title={`Original patent PDF for ${dossier.title}`}
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      No Downloadable Patent PDF Hosted
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {isFetchingFigures
                        ? 'Checking patent registry for PDF specification and full text...'
                        : 'Inspect the extracted registry specification below or attach a local PDF copy.'}
                    </p>
                  </div>
                  {fallbackRegistryUrl && (
                    <a
                      href={fallbackRegistryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                    >
                      Open Official Registry Page
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {(dossier.fetchedClaimsText || dossier.fetchedDescriptionText) ? (
                <div className="max-h-[520px] space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4">
                  {dossier.fetchedClaimsText && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Extracted Patent Claims
                      </p>
                      <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                        {dossier.fetchedClaimsText}
                      </div>
                    </div>
                  )}
                  {dossier.fetchedDescriptionText && (
                    <div className={dossier.fetchedClaimsText ? 'border-t border-slate-100 pt-4' : ''}>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Extracted Technical Description
                      </p>
                      <div className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                        {dossier.fetchedDescriptionText}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex h-[260px] cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center hover:border-blue-500 hover:bg-blue-50/30">
                  <FileText className="h-8 w-8 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    Attach Local Patent Specification PDF
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-600">
                    Click here to upload a local patent PDF specification, or pull a patent ID above to load its official PDF.
                  </p>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={handlePdfUpload}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Full-size Figure Lightbox */}
      {zoomedFigure && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-6"
          role="dialog"
          aria-modal="true"
          aria-label={zoomedFigure.label}
        >
          <div className="relative max-h-[90vh] max-w-5xl overflow-auto rounded-xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
              <span className="font-mono text-xs font-medium text-slate-700">
                {zoomedFigure.label} · {dossier.patentNumber}
              </span>
              <button
                type="button"
                onClick={() => setZoomedFigure(null)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-900"
                aria-label="Close zoom preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomedFigure.imageUrl}
              alt={zoomedFigure.label}
              className="max-h-[78vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
