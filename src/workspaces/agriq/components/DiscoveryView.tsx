import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSearch,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { EQUIPMENT_PRESETS } from '../data/equipmentPresets.ts';
import { getNasaTrlDefinition } from '../data/nasaTrl.ts';
import { normalizePatentKey } from '../services/patentHistoryStore.ts';
import { DiscoveryCandidate, SearchGuideConfig, TrlAssessment } from '../types.ts';
import { TrlMeter } from './TrlMeter.tsx';
import { dispatchWorkspaceHandoff, looksLikePatentId } from '../../../lib/workspaceBridge';

export interface DeviceTrlState extends TrlAssessment {
  equipmentName: string;
}

interface DiscoveryViewProps {
  guide: SearchGuideConfig;
  onUpdateGuide: (next: SearchGuideConfig) => void;
  onSaveGuide: (guide: SearchGuideConfig) => Promise<void>;
  savedGuides: SearchGuideConfig[];
  deviceTrl: DeviceTrlState;
  isAssessingDeviceTrl: boolean;
  onAssessDeviceTrl: (equipmentName: string) => Promise<void>;
  candidates: DiscoveryCandidate[];
  onRunDiscovery: (customQuery: string) => Promise<void>;
  isSearching: boolean;
  searchError: string | null;
  analyzingCandidateId: string | null;
  onAnalyzeCandidate: (candidate: DiscoveryCandidate) => Promise<void>;
  bookmarkedKeys: Set<string>;
  onToggleBookmarkCandidate: (candidate: DiscoveryCandidate) => void;
  onRecordCandidateClick: (candidate: DiscoveryCandidate) => void;
  isSignedIn: boolean;
  requirePatentDiagrams: boolean;
  onToggleRequirePatentDiagrams: (next: boolean) => void;
}

const FOCUS_PRESETS = [
  'Precision application & input reduction',
  'Soil compaction reduction',
  'Fuel & energy efficiency',
  'Durability & low-maintenance actuators',
  'Autonomous obstacle & crop sensing',
  'Electric / hybrid PTO drive retrofit',
];

export const DiscoveryView: React.FC<DiscoveryViewProps> = ({
  guide,
  onUpdateGuide,
  onSaveGuide,
  savedGuides,
  deviceTrl,
  isAssessingDeviceTrl,
  onAssessDeviceTrl,
  candidates,
  onRunDiscovery,
  isSearching,
  searchError,
  analyzingCandidateId,
  onAnalyzeCandidate,
  bookmarkedKeys,
  onToggleBookmarkCandidate,
  onRecordCandidateClick,
  isSignedIn,
  requirePatentDiagrams,
  onToggleRequirePatentDiagrams,
}) => {
  const [customQuery, setCustomQuery] = useState('');
  const [guideSavedMsg, setGuideSavedMsg] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const matchedPreset = EQUIPMENT_PRESETS.find(
    (b) => b.name.toLowerCase() === guide.equipmentType.trim().toLowerCase(),
  );

  const toggleFocusArea = (area: string) => {
    const exists = guide.focusAreas.includes(area);
    const next = exists
      ? guide.focusAreas.filter((a) => a !== area)
      : [...guide.focusAreas, area].slice(0, 8);
    onUpdateGuide({ ...guide, focusAreas: next });
  };

  const handleSaveGuide = async () => {
    try {
      await onSaveGuide(guide);
      setGuideSavedMsg('Guide saved to workspace.');
      window.setTimeout(() => setGuideSavedMsg(null), 3000);
    } catch (err) {
      setGuideSavedMsg(err instanceof Error ? err.message : 'Unable to save guide.');
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 border-b border-slate-200 pb-5">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
          01. Guided Research &amp; Grounded Discovery
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance">
          Agricultural Equipment Patent &amp; Journal Monitor
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
          Enter any agricultural equipment, check its baseline NASA TRL, search live patents and journals via Google Search grounding, and bookmark or promote breakthroughs into Patent &amp; 3D Blueprint Lab.
        </p>
      </div>

      {/* Compact Top Search Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Equipment Search Input + Presets */}
          <div className="lg:col-span-5">
            <label
              htmlFor="equipment-input"
              className="block text-xs font-semibold text-slate-800 mb-1.5"
            >
              Target Agricultural Equipment (Any Type)
            </label>
            <input
              id="equipment-input"
              type="text"
              value={guide.equipmentType}
              onChange={(e) => onUpdateGuide({ ...guide, equipmentType: e.target.value })}
              placeholder="e.g., Combine Harvester, Orchard Sprayer, Seed Drill, Round Baler"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EQUIPMENT_PRESETS.map((eq) => {
                const isCurrent =
                  eq.name.toLowerCase() === guide.equipmentType.trim().toLowerCase();
                return (
                  <button
                    key={eq.id}
                    type="button"
                    onClick={() => onUpdateGuide({ ...guide, equipmentType: eq.name })}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      isCurrent
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    {eq.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Assigned Search Device NASA TRL */}
          <div className="lg:col-span-4">
            <span className="block text-xs font-semibold text-slate-800 mb-1.5">
              Assigned Search Device Readiness
            </span>
            <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-3">
              {isAssessingDeviceTrl ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  <span>
                    Assigning NASA TRL for &ldquo;{guide.equipmentType.trim()}&rdquo;...
                  </span>
                </div>
              ) : guide.equipmentType.trim() ? (
                <div className="space-y-1.5">
                  <TrlMeter
                    prefix="Search Device"
                    level={deviceTrl.level}
                    label={deviceTrl.label}
                    rationale={deviceTrl.rationale}
                    showReferenceLink
                  />
                  {deviceTrl.equipmentName.trim().toLowerCase() !==
                    guide.equipmentType.trim().toLowerCase() && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void onAssessDeviceTrl(guide.equipmentType)}
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Assess NASA TRL for &ldquo;{guide.equipmentType.trim()}&rdquo;
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Enter an agricultural device to assign its baseline NASA TRL (1–9).
                </p>
              )}
            </div>
          </div>

          {/* Primary Search CTA + Compact Controls */}
          <div className="flex flex-col gap-2 lg:col-span-3 lg:pt-5">
            <button
              type="button"
              disabled={isSearching || !guide.equipmentType.trim()}
              onClick={() => void onRunDiscovery(customQuery)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {isSearching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Searching Patents...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Find Grounded Breakthroughs
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
                Filters &amp; Priorities ({guide.focusAreas.length})
                {showFilters ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {isSignedIn && (
                <button
                  type="button"
                  onClick={() => void handleSaveGuide()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  Save Guide
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compact Inline Query, Year, Sources & Guardrail Strip */}
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3.5 md:grid-cols-12 md:items-center">
          <div className="md:col-span-5">
            <input
              id="custom-query"
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              aria-label="Additional Research Prompt"
              placeholder="Optional prompt: e.g., central tyre inflation, ultrasonic flow metering"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 md:col-span-7 md:justify-end">
            <label className="flex items-center gap-1.5 text-xs text-slate-700">
              <span className="font-medium text-slate-600">Since</span>
              <input
                id="min-year"
                type="number"
                min={2015}
                max={2026}
                value={guide.minYear}
                onChange={(e) =>
                  onUpdateGuide({ ...guide, minYear: Number(e.target.value) || 2022 })
                }
                className="w-20 rounded-md border border-slate-300 px-2 py-1 font-mono text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={guide.includePatents}
                onChange={(e) =>
                  onUpdateGuide({ ...guide, includePatents: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-blue-600"
              />
              Patents
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={guide.includeAcademicJournals}
                onChange={(e) =>
                  onUpdateGuide({ ...guide, includeAcademicJournals: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded accent-blue-600"
              />
              Journals
            </label>

            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={requirePatentDiagrams}
                onChange={(e) => onToggleRequirePatentDiagrams(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-blue-600"
              />
              Require patent figures for 3D
            </label>
          </div>
        </div>

        {guideSavedMsg && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            {guideSavedMsg}
          </p>
        )}

        {/* Expandable Breakthrough Priorities & Baseline Details */}
        {showFilters && (
          <div className="border-t border-slate-100 pt-4 space-y-4">
            {savedGuides.length > 0 && (
              <div className="max-w-sm">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Load Saved Search Guide
                </label>
                <select
                  value=""
                  onChange={(e) => {
                    const found = savedGuides.find((g) => g.id === e.target.value);
                    if (found) onUpdateGuide(found);
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Select a saved guide preset...</option>
                  {savedGuides.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} ({g.equipmentType})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <span className="block text-xs font-semibold text-slate-800 mb-2">
                Breakthrough Priorities ({guide.focusAreas.length}/6 selected)
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {FOCUS_PRESETS.map((area) => {
                  const active = guide.focusAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleFocusArea(area)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 font-medium text-blue-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                      </span>
                      <span className="leading-snug">{area}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {matchedPreset && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{matchedPreset.category}</span>
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    Baseline CAPEX: {matchedPreset.typicalCapexRange}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {matchedPreset.typicalUsage}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Full-Width Grounded Discovery Results */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Live Search Grounding Results
            </h2>
            <p className="text-xs text-slate-500">
              Grounded against patent registries and agricultural engineering literature · Bookmark candidates or open them in Patent
            </p>
          </div>
          {candidates.length > 0 && (
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {candidates.length} matches
            </span>
          )}
        </div>

        {searchError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <div>
              <p className="font-semibold">Grounded Search Error</p>
              <p className="mt-0.5">{searchError}</p>
            </div>
          </div>
        )}

        {isSearching && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-lg border border-slate-200 p-4 space-y-2.5"
              >
                <div className="h-3 w-1/3 rounded bg-slate-200" />
                <div className="h-4 w-3/4 rounded bg-slate-200" />
                <div className="h-14 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        )}

        {!isSearching && candidates.length === 0 && !searchError && (
          <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
            <FileSearch className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-800">
              Ready to Query Patents &amp; Academic Journals
            </p>
            <p className="mx-auto mt-1 max-w-lg text-xs text-slate-600">
              Enter any agricultural equipment type in the search bar above and click &ldquo;Find Grounded Breakthroughs&rdquo; to retrieve real patents and research papers with diagram counts, NASA TRL scores, and bookmarking.
            </p>
          </div>
        )}

        {!isSearching && candidates.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {candidates.map((item) => {
              const isBusy = analyzingCandidateId === item.id;
              const entryKey = normalizePatentKey(item.identifier, item.id);
              const isBookmarked = bookmarkedKeys.has(entryKey);

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <BookOpen className="h-3.5 w-3.5 text-blue-600" />
                        {item.sourceType === 'patent' ? 'Patent Filing' : 'Academic Journal'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.identifier}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.publicationYear}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.assigneeOrInstitution}</span>
                      {typeof item.hasDiagrams === 'boolean' && (
                        <>
                          <span aria-hidden="true">·</span>
                          {item.hasDiagrams ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="font-mono tabular-nums">
                                {item.diagramCount ?? 1}
                              </span>{' '}
                              {(item.diagramCount ?? 1) === 1 ? 'Diagram' : 'Diagrams'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              No Diagrams
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-base font-semibold text-slate-900">
                      {item.title}
                    </h3>

                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3">
                      <TrlMeter
                        prefix="Result TRL"
                        level={item.trlLevel ?? 5}
                        label={
                          item.trlLabel ||
                          `TRL ${item.trlLevel ?? 5} — ${getNasaTrlDefinition(item.trlLevel ?? 5).shortTitle}`
                        }
                        rationale={item.trlRationale}
                        showReferenceLink
                      />
                      <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                        Search Device Baseline: TRL {deviceTrl.level}/9 ({guide.equipmentType})
                      </p>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-slate-600">
                      {item.abstract}
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Key Breakthrough
                        </p>
                        <p className="mt-0.5 text-xs text-slate-800">{item.keyBreakthrough}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Operational Relevance
                        </p>
                        <p className="mt-0.5 text-xs text-slate-800">
                          {item.operationalRelevance}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-3">
                      {item.sourceUrls.slice(0, 3).map((url, idx) => (
                        <a
                          key={idx}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onRecordCandidateClick(item)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          Source {idx + 1}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          dispatchWorkspaceHandoff({
                            sourceWorkspace: 'agriq',
                            targetWorkspace: 'patentledger',
                            patentId: looksLikePatentId(item.identifier)
                              ? item.identifier
                              : undefined,
                            organisationName: item.assigneeOrInstitution,
                            title: item.title,
                          })
                        }
                        title={
                          looksLikePatentId(item.identifier)
                            ? `Trace ${item.identifier} portfolio across national patent offices in PatentLedger`
                            : `Trace ${item.assigneeOrInstitution} patent portfolio in PatentLedger`
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                      >
                        <FileSearch className="h-3.5 w-3.5 text-blue-700" />
                        Trace Portfolio
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleBookmarkCandidate(item)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                          isBookmarked
                            ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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

                      <button
                        type="button"
                        disabled={Boolean(analyzingCandidateId)}
                        onClick={() => void onAnalyzeCandidate(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Synthesizing 3D &amp; Risk...
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Generate 3D Render &amp; Risk Audit
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
