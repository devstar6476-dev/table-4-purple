import React, { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Box,
  Compass,
  FileSearch,
  Gauge,
  Globe2,
  Layers,
  LayoutDashboard,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  dispatchWorkspaceHandoff,
  extractPatentIdFromText,
  getLatestGlobalSearch,
  publishGlobalSearch,
  subscribeGlobalSearch,
  type UnifiedWorkspaceId,
} from '../lib/workspaceBridge';

interface UnifiedHubProps {
  onSelectWorkspace: (ws: UnifiedWorkspaceId) => void;
}

interface SafetyCandidate {
  plainTitle?: string;
  title?: string;
  patentNumber?: string;
  sourceLabel?: string;
  summary?: string;
  plainSummary?: string;
  url?: string;
}

interface RenderPatentResult {
  patentId: string;
  title: string;
  assignee?: string;
  date?: string;
  snippet?: string;
}

interface TrlResult {
  equipmentType?: string;
  level?: number;
  label?: string;
  rationale?: string;
}

const QUICK_EXAMPLES = [
  'US4321892A',
  'Autonomous drone battery thermal safety',
  'Planetary gearbox actuator',
  'Autonomous laser weeder',
];

const MODULE_CARDS: {
  id: UnifiedWorkspaceId;
  name: string;
  tagline: string;
  highlights: string[];
  accent: string;
}[] = [
  {
    id: 'safety',
    name: 'Research & Briefings',
    tagline: '4-pool open-source & patent discovery, Daily Watch channels, Gap Index & PPTX decks',
    highlights: ['Global 4-Pool Search', 'Daily Briefings', 'Equation Explorer', '1-Click PPTX'],
    accent: 'from-blue-600 to-indigo-600',
  },
  {
    id: 'agriq',
    name: '3D Blueprint & TRL',
    tagline: 'Interactive 3D annotated engineering blueprints, NASA TRL 1–9 grading & PDF viewer',
    highlights: ['NASA TRL Meter', '3D Blueprint Lab', 'PDF Patent Viewer', 'Strategic Matrix'],
    accent: 'from-emerald-600 to-teal-600',
  },
  {
    id: 'patentledger',
    name: 'Patent Registry',
    tagline: 'Trace organizations, inventors & patent families across UKIPO, USPTO, EPO & WIPO',
    highlights: ['Global Office Connectors', 'Filing Timeline', 'Entity Directory', 'Portfolio Audit'],
    accent: 'from-violet-600 to-purple-600',
  },
  {
    id: 'render',
    name: '2D-to-3D Studio',
    tagline: 'Convert multi-sheet 2D patent line drawings into interactive X-ray & exploded 3D CAD',
    highlights: ['Multi-Sheet Vision AI', 'Exploded Assembly', 'X-Ray & Blueprint', 'Material Isolation'],
    accent: 'from-sky-600 to-blue-600',
  },
  {
    id: 'folio',
    name: 'Analytics & Map',
    tagline: 'Geospatial patent mapping, citation graphs, link analysis, word clouds & comparisons',
    highlights: ['Geospatial Map', 'Citation Graph', 'Link Analysis', 'Side-by-Side Compare'],
    accent: 'from-amber-600 to-orange-600',
  },
];

export default function UnifiedHub({ onSelectWorkspace }: UnifiedHubProps) {
  const [query, setQuery] = useState<string>(() => getLatestGlobalSearch()?.query ?? '');
  const [activeQuery, setActiveQuery] = useState<string>(
    () => getLatestGlobalSearch()?.query ?? '',
  );
  const [isSearching, setIsSearching] = useState(false);

  const [safetyResults, setSafetyResults] = useState<SafetyCandidate[]>([]);
  const [renderResults, setRenderResults] = useState<RenderPatentResult[]>([]);
  const [trlResult, setTrlResult] = useState<TrlResult | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    return subscribeGlobalSearch((payload) => {
      if (payload?.query) {
        setQuery(payload.query);
      }
    });
  }, []);

  const runUnifiedSearch = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setActiveQuery(trimmed);
    setHasSearched(true);
    setIsSearching(true);
    publishGlobalSearch(trimmed, 'topbar');

    const [safetyRes, renderRes, trlRes] = await Promise.allSettled([
      fetch('/api/safety/research/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          categories: ['MOD-Wide Open Research'],
          sourcePools: ['patents', 'academic', 'gov_defence', 'industry'],
        }),
      }).then((r) => (r.ok ? r.json() : null)),

      fetch(`/api/render/patents/search?q=${encodeURIComponent(trimmed)}`).then((r) =>
        r.ok ? r.json() : null,
      ),

      fetch('/api/agriq/research/device-trl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipmentType: trimmed }),
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    if (safetyRes.status === 'fulfilled' && safetyRes.value) {
      const list = Array.isArray(safetyRes.value.candidates)
        ? safetyRes.value.candidates
        : Array.isArray(safetyRes.value.results)
          ? safetyRes.value.results
          : [];
      setSafetyResults(list.slice(0, 6));
    } else {
      setSafetyResults([]);
    }

    if (renderRes.status === 'fulfilled' && renderRes.value?.results) {
      setRenderResults(
        Array.isArray(renderRes.value.results) ? renderRes.value.results.slice(0, 6) : [],
      );
    } else {
      setRenderResults([]);
    }

    if (trlRes.status === 'fulfilled' && trlRes.value && typeof trlRes.value.level === 'number') {
      setTrlResult(trlRes.value);
    } else {
      setTrlResult(null);
    }

    setIsSearching(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runUnifiedSearch(query);
  };

  const detectedPatentId = extractPatentIdFromText(activeQuery);

  const openModuleWithPatent = (target: UnifiedWorkspaceId, patentId?: string, title?: string) => {
    if (patentId) {
      dispatchWorkspaceHandoff({
        sourceWorkspace: 'safety',
        targetWorkspace: target,
        patentId,
        title,
      });
    } else {
      if (activeQuery) {
        publishGlobalSearch(activeQuery, 'topbar');
      }
      onSelectWorkspace(target);
    }
  };

  return (
    <div className="min-h-[calc(100vh-2.75rem)] bg-slate-50 text-slate-900">
      {/* Unified Hero & Cross-Engine Search */}
      <section className="bg-gradient-to-b from-slate-900 via-slate-900 to-slate-800 text-white border-b border-slate-800">
        <div className="max-w-[1360px] mx-auto px-6 py-10 sm:py-12">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-purple-200 mb-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30">
              <Sparkles className="w-3.5 h-3.5 text-purple-300" />
              <span>Team 4 · Purple Unified Patent Intelligence</span>
            </span>
            <span className="text-slate-400">
              One search across Discovery, 3D CAD, NASA TRL, Global Registries &amp; Analytics
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white max-w-3xl">
            Search once. Explore patents in 3D, trace global filings, and grade readiness in one workspace.
          </h1>

          <form onSubmit={handleSubmit} className="mt-6 max-w-3xl">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter a patent ID (e.g. US4321892A), technology, or organisation..."
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-white text-slate-900 text-sm font-medium placeholder:text-slate-400 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold shadow-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSearching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Searching all engines...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Unified Search</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">Try:</span>
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => void runUnifiedSearch(ex)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          </form>
        </div>
      </section>

      <main className="max-w-[1360px] mx-auto px-6 py-8 space-y-8">
        {/* Live Unified Cross-Engine Results */}
        {hasSearched && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Unified Results for &ldquo;{activeQuery}&rdquo;
                </h2>
                <p className="text-xs text-slate-500">
                  Synced across all 5 modules — click any action to jump directly into the full tool.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openModuleWithPatent('patentledger', detectedPatentId ?? undefined)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <FileSearch className="w-3.5 h-3.5" />
                  <span>
                    {detectedPatentId
                      ? `Trace ${detectedPatentId} in Registry`
                      : 'Trace in Patent Registry'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openModuleWithPatent('folio')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Globe2 className="w-3.5 h-3.5 text-amber-600" />
                  <span>Open Map &amp; Citations</span>
                </button>
              </div>
            </div>

            {/* NASA TRL Readiness Strip */}
            {trlResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-mono font-bold text-sm shrink-0">
                    TRL {trlResult.level}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                        NASA Technology Readiness Assessment
                      </span>
                      <span className="text-xs font-bold text-slate-900">{trlResult.label}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed max-w-3xl">
                      {trlResult.rationale}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openModuleWithPatent('agriq')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>Open 3D Blueprint &amp; TRL</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Column 1: Google Patents 2D-to-3D Ready Index */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
                  <div className="flex items-center gap-2">
                    <Box className="w-4 h-4 text-sky-600" />
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Patent Drawings &amp; 3D CAD Candidates
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModuleWithPatent('render')}
                    className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    Open 2D-to-3D Studio →
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {isSearching ? (
                    <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Searching Google Patents drawings...</span>
                    </div>
                  ) : renderResults.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No direct patent drawing hits returned for this query. Try a patent ID or open 2D-to-3D Studio.
                    </div>
                  ) : (
                    renderResults.map((item) => (
                      <div key={item.patentId} className="p-4 hover:bg-slate-50/80 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                                {item.patentId}
                              </span>
                              {item.date && (
                                <span className="text-[11px] text-slate-500">{item.date}</span>
                              )}
                              {item.assignee && (
                                <span className="text-[11px] text-slate-600 truncate">
                                  · {item.assignee}
                                </span>
                              )}
                            </div>
                            <h4 className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                              {item.title}
                            </h4>
                            {item.snippet && (
                              <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                                {item.snippet}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openModuleWithPatent('render', item.patentId, item.title)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium cursor-pointer"
                          >
                            <Box className="w-3 h-3" />
                            <span>Reconstruct in 3D</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openModuleWithPatent('patentledger', item.patentId, item.title)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 text-[11px] font-medium cursor-pointer"
                          >
                            <FileSearch className="w-3 h-3" />
                            <span>Trace in Registry</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openModuleWithPatent('safety', item.patentId, item.title)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>Full Dossier &amp; PPTX</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Column 2: 4-Pool Research & Safety Intelligence */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      Open Literature, Safety &amp; Patent Synthesis
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModuleWithPatent('safety')}
                    className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    Open Research &amp; Briefings →
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {isSearching ? (
                    <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Running 4-pool parallel discovery...</span>
                    </div>
                  ) : safetyResults.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Open Research &amp; Briefings for full domain-filtered discovery and Daily Watch channels.
                    </div>
                  ) : (
                    safetyResults.map((cand, idx) => {
                      const title = cand.plainTitle || cand.title || `Finding #${idx + 1}`;
                      const pid = extractPatentIdFromText(cand.patentNumber || title || '');
                      return (
                        <div key={`${title}-${idx}`} className="p-4 hover:bg-slate-50/80 transition-colors">
                          <div className="flex items-center gap-2">
                            {pid && (
                              <span className="font-mono text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                {pid}
                              </span>
                            )}
                            {cand.sourceLabel && (
                              <span className="text-[11px] text-slate-500">{cand.sourceLabel}</span>
                            )}
                          </div>
                          <h4 className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                            {title}
                          </h4>
                          {(cand.plainSummary || cand.summary) && (
                            <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                              {cand.plainSummary || cand.summary}
                            </p>
                          )}
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openModuleWithPatent('safety', pid ?? undefined, title)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                            >
                              <span>Inspect Dossier</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            {pid && (
                              <button
                                type="button"
                                onClick={() => openModuleWithPatent('patentledger', pid, title)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 text-[11px] font-medium cursor-pointer"
                              >
                                <FileSearch className="w-3 h-3" />
                                <span>Trace {pid}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Unified Module Launchpad */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Integrated Intelligence Modules
              </h2>
              <p className="text-xs text-slate-500">
                All 5 capabilities share one backend, one search context, and live patent ID handoffs.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {MODULE_CARDS.map((mod) => {
              const Icon =
                mod.id === 'safety'
                  ? ShieldCheck
                  : mod.id === 'agriq'
                    ? Compass
                    : mod.id === 'patentledger'
                      ? FileSearch
                      : mod.id === 'render'
                        ? Box
                        : LayoutDashboard;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onSelectWorkspace(mod.id)}
                  className="group text-left rounded-xl border border-slate-200 bg-white p-5 hover:border-blue-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg bg-gradient-to-br ${mod.accent} text-white flex items-center justify-center shadow-sm`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="mt-3 font-display text-base font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                      {mod.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{mod.tagline}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {mod.highlights.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}

            <div className="rounded-xl border border-dashed border-purple-300 bg-purple-50/60 p-5 flex flex-col justify-between">
              <div>
                <div className="w-9 h-9 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-sm">
                  <Layers className="w-4 h-4" />
                </div>
                <h3 className="mt-3 font-display text-base font-bold text-purple-950">
                  Seamless Cross-Tab Sync
                </h3>
                <p className="mt-1 text-xs text-purple-900/80 leading-relaxed">
                  Any search query or patent ID entered here—or in any module—automatically follows you across every tab, with 1-click Patent Registry tracing in the top bar.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-purple-200/70 flex items-center justify-between text-xs font-medium text-purple-800">
                <span>Team 4 · Purple Unified Suite</span>
                <span>5 Modules Active</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
