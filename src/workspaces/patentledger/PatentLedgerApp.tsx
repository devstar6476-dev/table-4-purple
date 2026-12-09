import {
  AlertCircle,
  Download,
  Globe,
  History,
  Printer,
  Search,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { EntityDirectory } from "./components/EntityDirectory";
import { PatentInspector } from "./components/PatentInspector";
import { PatentRegistryTable } from "./components/PatentRegistryTable";
import { PortfolioAssessment } from "./components/PortfolioAssessment";
import { RelatedNamesAssessment } from "./components/RelatedNamesAssessment";
import { SubmissionTimeline } from "./components/SubmissionTimeline";
import { analyzePatentPortfolio } from "./lib/api";
import {
  extractEntitiesAcrossPortfolios,
  type ActiveEntityFilter,
  type EntityKind,
  type ExtractedEntity,
} from "./lib/extractEntities";
import { exportPatentsToCsv, formatSubmissionDate } from "./lib/format";
import {
  getOfficeInfoForPatent,
  JURISDICTION_FILTER_OPTIONS,
} from "./lib/patentOffices";
import {
  consumePendingWorkspaceHandoff,
  looksLikePatentId,
  getLatestActivePatent,
  publishGlobalSearch,
  subscribeActivePatent,
  WORKSPACE_LABELS,
  type ActivePatentContext,
  subscribeWorkspaceHandoff,
  useWorkspaceGlobalSearch,
  type WorkspaceHandoffPayload,
} from "../../lib/workspaceBridge";
import type {
  JurisdictionFilter,
  PatentPortfolioAnalysis,
  QueryMode,
  RecentLookupItem,
  RelatedNamesAssessment as RelatedNamesAssessmentData,
  SearchScope,
} from "./types/patent";

const HISTORY_STORAGE_KEY = "patentledger_recent_lookups_v1";

const SAMPLE_QUERIES: Record<
  QueryMode,
  Array<{ query: string; label: string }>
> = {
  patent: [
    { query: "GB2500000A", label: "GB2500000A · UK IPO Conductive Sensor" },
    { query: "US7479949B2", label: "US7479949B2 · USPTO Multi-Touch UI" },
    { query: "US6285999B1", label: "US6285999B1 · Link-Graph Node Ranking" },
  ],
  organisation: [
    { query: "Dyson Technology Limited", label: "Dyson Technology Limited" },
    { query: "ARM Limited", label: "ARM Limited" },
    { query: "Stanford University", label: "Stanford University" },
  ],
  inventor: [
    { query: "James Dyson", label: "James Dyson" },
    { query: "Steven P. Jobs", label: "Steven P. Jobs" },
    { query: "Lawrence Page", label: "Lawrence Page" },
  ],
};

export default function PatentLedgerApp({ isActive = true }: { isActive?: boolean } = {}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [queryMode, setQueryMode] = useState<QueryMode>("patent");
  const [crossTabPatent, setCrossTabPatent] = useState<ActivePatentContext | null>(() => getLatestActivePatent());
  const [patentInput, setPatentInput] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [scope, setScope] = useState<SearchScope>("both");
  const [jurisdictionFilter, setJurisdictionFilter] =
    useState<JurisdictionFilter>("ALL");
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<PatentPortfolioAnalysis | null>(null);
  const [selectedPatentId, setSelectedPatentId] = useState<string | null>(null);
  const [activeDomainFilter, setActiveDomainFilter] = useState<string | null>(null);
  const [activeEntityFilter, setActiveEntityFilter] =
    useState<ActiveEntityFilter | null>(null);

  const [recentLookups, setRecentLookups] = useState<RecentLookupItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!loading) {
      setLoadingStage(0);
      return;
    }
    const t1 = window.setTimeout(() => setLoadingStage(1), 2400);
    const t2 = window.setTimeout(() => setLoadingStage(2), 6200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [loading]);

  const saveToHistory = (result: PatentPortfolioAnalysis) => {
    const mode = result.queryMode ?? "patent";
    const keyText =
      mode === "patent"
        ? result.queriedPatentId
        : (result.queryText ?? result.entity.name);
    const entry: RecentLookupItem = {
      patentId: keyText,
      entityName: result.entity.name,
      patentCount: result.patents.length,
      overallVerdict: result.portfolioAssessment.overallVerdict,
      analyzedAt: result.analyzedAt,
      data: result,
    };
    setRecentLookups((prev) => {
      const filtered = prev.filter(
        (item) =>
          !(
            item.patentId.toLowerCase() === entry.patentId.toLowerCase() &&
            (item.data.queryMode ?? "patent") === mode &&
            (item.data.jurisdictionFilter ?? "ALL") ===
              (result.jurisdictionFilter ?? "ALL")
          )
      );
      const next = [entry, ...filtered].slice(0, 8);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const runAnalysis = async (
    queryToSearch: string,
    targetMode: QueryMode = queryMode,
    targetScope: SearchScope = scope,
    targetJurisdiction: JurisdictionFilter = jurisdictionFilter
  ) => {
    const trimmed = queryToSearch.trim();
    if (!trimmed) {
      setError(
        targetMode === "patent"
          ? "Enter a patent or publication ID to begin."
          : `Enter an ${
              targetMode === "organisation" ? "organisation" : "inventor"
            } name to begin.`
      );
      inputRef.current?.focus();
      return;
    }

    publishGlobalSearch(trimmed, 'patentledger');
    setError(null);
    setLoading(true);
    setInputFocused(false);
    setActiveDomainFilter(null);
    setActiveEntityFilter(null);

    try {
      const result = await analyzePatentPortfolio(
        trimmed,
        targetScope,
        targetMode,
        targetJurisdiction
      );
      setAnalysis(result);
      setSelectedPatentId(result.seedPatent.patentId);
      saveToHistory(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete patent portfolio search."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runAnalysis(patentInput, queryMode, scope, jurisdictionFilter);
  };

  const runAnalysisRef = useRef(runAnalysis);
  runAnalysisRef.current = runAnalysis;

  useEffect(() => {
    const applyHandoff = (payload: WorkspaceHandoffPayload) => {
      if (payload.targetWorkspace !== "patentledger") return;
      if (payload.patentId && looksLikePatentId(payload.patentId)) {
        setQueryMode("patent");
        setJurisdictionFilter("ALL");
        setPatentInput(payload.patentId);
        void runAnalysisRef.current(payload.patentId, "patent", "both", "ALL");
      } else if (payload.organisationName && payload.organisationName.trim().length >= 2) {
        const org = payload.organisationName.trim();
        setQueryMode("organisation");
        setJurisdictionFilter("ALL");
        setPatentInput(org);
        void runAnalysisRef.current(org, "organisation", "both", "ALL");
      } else if (payload.inventorName && payload.inventorName.trim().length >= 2) {
        const inv = payload.inventorName.trim();
        setQueryMode("inventor");
        setJurisdictionFilter("ALL");
        setPatentInput(inv);
        void runAnalysisRef.current(inv, "inventor", "both", "ALL");
      }
    };

    const pending = consumePendingWorkspaceHandoff("patentledger");
    if (pending) {
      applyHandoff(pending);
    }
    return subscribeWorkspaceHandoff(applyHandoff);
  }, []);

  useEffect(() => {
    const unsub = subscribeActivePatent((ctx) => setCrossTabPatent(ctx));
    const params = new URLSearchParams(window.location.search);
    const urlPatent = params.get("patent");
    if (urlPatent && looksLikePatentId(urlPatent)) {
      const normalized = urlPatent.trim().toUpperCase().replace(/[\s,.\-_/]+/g, "");
      setQueryMode("patent");
      setJurisdictionFilter("ALL");
      setPatentInput(normalized);
      void runAnalysisRef.current(normalized, "patent", "both", "ALL");
    }
    return unsub;
  }, []);

  useWorkspaceGlobalSearch("patentledger", isActive, (syncedQuery) => {
    const mode: QueryMode = looksLikePatentId(syncedQuery) ? "patent" : "organisation";
    setQueryMode(mode);
    setJurisdictionFilter("ALL");
    setPatentInput(syncedQuery);
    void runAnalysisRef.current(syncedQuery, mode, "both", "ALL");
  });

  const handleNewLookup = () => {
    inputRef.current?.focus();
    inputRef.current?.select();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const loadFromHistory = (item: RecentLookupItem) => {
    const itemMode = item.data.queryMode ?? "patent";
    setQueryMode(itemMode);
    setJurisdictionFilter(item.data.jurisdictionFilter ?? "ALL");
    setPatentInput(item.patentId);
    setError(null);
    setActiveDomainFilter(null);
    setActiveEntityFilter(null);
    setAnalysis(item.data);
    setSelectedPatentId(item.data.seedPatent.patentId);
  };

  const handleToggleEntityFilter = (entity: ExtractedEntity | null) => {
    if (!entity) {
      setActiveEntityFilter(null);
      return;
    }
    setActiveEntityFilter({
      id: entity.id,
      name: entity.name,
      kind: entity.kind,
      patentIds: entity.patentIds,
    });
    if (
      entity.patentIds.length > 0 &&
      !entity.patentIds.includes(selectedPatentId ?? "")
    ) {
      setSelectedPatentId(entity.patentIds[0]);
    }
  };

  const handleSearchByEntity = (name: string, kind: EntityKind) => {
    const nextMode: QueryMode =
      kind === "Organisation" ? "organisation" : "inventor";
    setQueryMode(nextMode);
    setPatentInput(name);
    runAnalysis(name, nextMode, scope, jurisdictionFilter);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSearchQueryDirect = (query: string, mode: QueryMode) => {
    setQueryMode(mode);
    setPatentInput(query);
    runAnalysis(query, mode, scope, jurisdictionFilter);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUpdateRelatedNames = (nextAliases: RelatedNamesAssessmentData) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      const updated: PatentPortfolioAnalysis = {
        ...prev,
        relatedNamesAssessment: nextAliases,
      };
      saveToHistory(updated);
      return updated;
    });
  };

  const extractedPool = useMemo(() => {
    const portfolios: PatentPortfolioAnalysis[] = [];
    if (analysis) portfolios.push(analysis);
    for (const item of recentLookups) {
      portfolios.push(item.data);
    }
    if (portfolios.length === 0) return [];
    return extractEntitiesAcrossPortfolios(portfolios);
  }, [analysis, recentLookups]);

  const matchingSuggestions = useMemo(() => {
    if (queryMode === "patent" || extractedPool.length === 0) return [];
    const targetKind: EntityKind =
      queryMode === "organisation" ? "Organisation" : "Inventor";
    const q = patentInput.trim().toLowerCase();
    return extractedPool
      .filter((e) => {
        if (e.kind !== targetKind) return false;
        if (!q) return true;
        return e.name.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [queryMode, extractedPool, patentInput]);

  const selectedPatent = useMemo(() => {
    if (!analysis) return null;
    if (!selectedPatentId) return analysis.seedPatent;
    return (
      analysis.patents.find((p) => p.patentId === selectedPatentId) ??
      analysis.seedPatent
    );
  }, [analysis, selectedPatentId]);

  const knownPatentIds = useMemo(() => {
    if (!analysis) return new Set<string>();
    return new Set(analysis.patents.map((p) => p.patentId));
  }, [analysis]);

  const dateRangeLabel = useMemo(() => {
    if (!analysis || analysis.patents.length === 0) return "—";
    const first = analysis.patents[0];
    const last = analysis.patents[analysis.patents.length - 1];
    return `${formatSubmissionDate(first.submissionDate, first.datePrecision)} – ${formatSubmissionDate(
      last.submissionDate,
      last.datePrecision
    )}`;
  }, [analysis]);

  const grantedCount = useMemo(() => {
    if (!analysis) return 0;
    return analysis.patents.filter((p) => p.status === "Granted").length;
  }, [analysis]);

  const domainCount = useMemo(() => {
    if (!analysis) return 0;
    return new Set(analysis.patents.map((p) => p.technologyDomain)).size;
  }, [analysis]);

  const jurisdictionCodesSummary = useMemo(() => {
    if (!analysis || analysis.patents.length === 0) return "—";
    const codes = Array.from(
      new Set(
        analysis.patents.map(
          (p) => p.jurisdictionCode || getOfficeInfoForPatent(p.patentId).code
        )
      )
    );
    return codes.slice(0, 6).join(", ") + (codes.length > 6 ? ` +${codes.length - 6}` : "");
  }, [analysis]);

  const loadingStages = [
    "Querying BigQuery Global Patent Datasets (INPADOC/DOCDB) & resolving seed filing",
    "Searching UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE & national registers",
    "Evaluating technological portfolio coherence and plotting submission timeline",
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-11 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            PatentLedger
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            aria-label="Primary navigation"
          >
            <a
              href="#overview"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#timeline"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Timeline
            </a>
            <a
              href="#assessment"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Assessment
            </a>
            <a
              href="#directory"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Directory
            </a>
            <a
              href="#registry"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Registry
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleNewLookup}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Lookup
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8 space-y-8">
        {/* Search & Lookup Bar */}
        <section
          className="bg-white border border-slate-200 rounded-lg p-6 no-print"
          aria-labelledby="lookup-heading"
        >
          {crossTabPatent && crossTabPatent.sourceWorkspace !== "patentledger" && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs text-blue-950">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-2 w-2 rounded-full bg-blue-600" />
                <span>
                  Patent ID detected from{" "}
                  <strong>{WORKSPACE_LABELS[crossTabPatent.sourceWorkspace]}</strong>:{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-blue-800 border border-blue-200">
                    {crossTabPatent.patentId}
                  </code>
                  {crossTabPatent.title ? (
                    <span className="ml-1.5 text-slate-600">({crossTabPatent.title})</span>
                  ) : null}
                </span>
              </div>
              <a
                href={`?workspace=patentledger&patent=${encodeURIComponent(crossTabPatent.patentId)}`}
                onClick={(e) => {
                  e.preventDefault();
                  setQueryMode("patent");
                  setJurisdictionFilter("ALL");
                  setPatentInput(crossTabPatent.patentId);
                  void runAnalysis(crossTabPatent.patentId, "patent", "both", "ALL");
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                <span>Search {crossTabPatent.patentId} in PatentLedger</span>
                <span aria-hidden="true">→</span>
              </a>
            </div>
          )}
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div className="max-w-3xl">
              <h1
                id="lookup-heading"
                className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 text-balance"
              >
                Trace an organization or inventor’s patent portfolio across national & global offices
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Search public patent records across UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE,
                BigQuery global INPADOC datasets, and 100+ national patent offices.
              </p>
            </div>

            <div
              className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start shrink-0"
              role="group"
              aria-label="Search by mode"
            >
              {(
                [
                  { id: "patent", label: "Patent ID" },
                  { id: "organisation", label: "Organisation" },
                  { id: "inventor", label: "Inventor" },
                ] as const
              ).map((modeOpt) => (
                <button
                  key={modeOpt.id}
                  type="button"
                  onClick={() => {
                    setQueryMode(modeOpt.id);
                    setError(null);
                    inputRef.current?.focus();
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    queryMode === modeOpt.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {modeOpt.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-5 flex flex-col lg:flex-row lg:items-center gap-3"
          >
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={patentInput}
                onFocus={() => setInputFocused(true)}
                onBlur={() => {
                  window.setTimeout(() => setInputFocused(false), 150);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setInputFocused(false);
                }}
                onChange={(e) => setPatentInput(e.target.value)}
                placeholder={
                  queryMode === "patent"
                    ? "Enter Patent ID (e.g. GB2500000A, US7479949B2, EP3123456A1, WO2020123456A1)"
                    : queryMode === "organisation"
                      ? "Enter Organisation Name (e.g. Dyson Technology Limited, ARM Limited, Apple Inc.)"
                      : "Enter Inventor Name (e.g. James Dyson, Steven P. Jobs, Lawrence Page)"
                }
                aria-label={
                  queryMode === "patent"
                    ? "Patent ID"
                    : queryMode === "organisation"
                      ? "Organisation name"
                      : "Inventor name"
                }
                className={`w-full h-11 pl-10 pr-4 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 ${
                  queryMode === "patent" ? "font-mono" : "font-sans"
                }`}
              />

              {/* Extracted Organisation / Inventor Autocomplete Suggestions */}
              {inputFocused && matchingSuggestions.length > 0 && (
                <div
                  className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-md shadow-lg overflow-hidden"
                  role="listbox"
                  aria-label="Extracted names suggestions"
                >
                  <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                    Extracted {queryMode === "organisation" ? "organisations" : "inventors"} from
                    analyzed filings
                  </div>
                  <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                    {matchingSuggestions.map((entity) => (
                      <li key={entity.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setPatentInput(entity.name);
                            setInputFocused(false);
                            runAnalysis(
                              entity.name,
                              queryMode,
                              scope,
                              jurisdictionFilter
                            );
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50/70 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {entity.name}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                            {entity.patentCount}{" "}
                            {entity.patentCount === 1 ? "patent" : "patents"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* National / Regional Patent Office Jurisdiction Filter */}
            <div className="relative self-start lg:self-auto shrink-0">
              <Globe
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={jurisdictionFilter}
                onChange={(e) =>
                  setJurisdictionFilter(e.target.value as JurisdictionFilter)
                }
                aria-label="Filter patent office jurisdiction"
                className="h-11 pl-8 pr-8 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 cursor-pointer"
              >
                {JURISDICTION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {queryMode === "patent" && (
              <div
                className="inline-flex items-center p-1 bg-slate-100 rounded-md self-start lg:self-auto"
                role="group"
                aria-label="Search scope"
              >
                {(
                  [
                    { id: "both", label: "Org + Inventors" },
                    { id: "assignee", label: "Org Only" },
                    { id: "inventor", label: "Inventors Only" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScope(opt.id)}
                    className={`px-3 py-2 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      scope === opt.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="h-11 px-6 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? "Analyzing Portfolio..." : "Analyze Portfolio"}
            </button>
          </form>

          {/* Sample Quick Lookups */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
            <span>
              {queryMode === "patent"
                ? "Verified patent office examples:"
                : queryMode === "organisation"
                  ? "Example organisations:"
                  : "Example inventors:"}
            </span>
            {SAMPLE_QUERIES[queryMode].map((sample, idx) => (
              <span key={sample.query} className="inline-flex items-center gap-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setPatentInput(sample.query);
                    runAnalysis(
                      sample.query,
                      queryMode,
                      scope,
                      jurisdictionFilter
                    );
                  }}
                  className="text-slate-700 hover:text-blue-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                >
                  {sample.label}
                </button>
                {idx < SAMPLE_QUERIES[queryMode].length - 1 && (
                  <span className="text-slate-300" aria-hidden="true">
                    /
                  </span>
                )}
              </span>
            ))}
          </div>
        </section>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="bg-white border border-red-200 rounded-lg p-5 flex items-start gap-3"
          >
            <AlertCircle
              className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-semibold text-slate-900">
                Patent Portfolio Lookup Failed
              </p>
              <p className="mt-1 text-sm text-slate-600">{error}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                runAnalysis(patentInput, queryMode, scope, jurisdictionFilter)
              }
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-6" aria-busy="true" aria-live="polite">
            <div className="bg-white border border-slate-200 rounded-lg p-6">
              <p className="text-sm font-medium text-slate-900">
                {loadingStages[loadingStage]}
              </p>
              <div className="mt-3 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-700"
                  style={{ width: `${(loadingStage + 1) * 32}%` }}
                />
              </div>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-4 gap-6">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="space-y-2 animate-pulse">
                    <div className="h-3 w-24 bg-slate-200 rounded" />
                    <div className="h-6 w-32 bg-slate-200 rounded" />
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-6 h-80 animate-pulse flex flex-col justify-between">
              <div className="h-4 w-48 bg-slate-200 rounded" />
              <div className="space-y-4">
                <div className="h-3 w-full bg-slate-100 rounded" />
                <div className="h-3 w-5/6 bg-slate-100 rounded" />
                <div className="h-3 w-4/6 bg-slate-100 rounded" />
              </div>
              <div className="h-3 w-64 bg-slate-200 rounded" />
            </div>
          </div>
        )}

        {/* Empty State (before first analysis) */}
        {!loading && !analysis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-8">
              <h2 className="text-lg font-semibold text-slate-900">
                How PatentLedger Queries Public Patent Offices
              </h2>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
                <div>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">01</p>
                  <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                    National & Global Registries
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    Queries BigQuery’s official INPADOC/DOCDB dataset, DOCDB family mirrors, EPO
                    OPS, USPTO ODP, UK IPO, and WIPO PATENTSCOPE.
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">02</p>
                  <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                    Coherence & Alias Resolution
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    Evaluates what the patents collectively build and identifies cross-border legal
                    entity aliases (e.g. UK Ltd vs US Inc.) and family transfers.
                  </p>
                </div>
                <div>
                  <p className="font-mono text-xs text-slate-400 tabular-nums">03</p>
                  <h3 className="mt-1.5 text-sm font-semibold text-slate-900">
                    Submission Date Plot & Links
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    Plots filings chronologically across technology clusters with one-click links to
                    official national patent office registers.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <History className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Recent Lookups</span>
              </div>
              {recentLookups.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500 leading-relaxed">
                  Analyzed patent portfolios are saved locally in your browser so you can reopen
                  them instantly.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-200">
                  {recentLookups.map((item) => (
                    <li
                      key={`${item.patentId}-${item.data.jurisdictionFilter ?? "ALL"}`}
                      className="py-2.5 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() => loadFromHistory(item)}
                        className="w-full text-left group cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 group-hover:text-blue-700 tabular-nums">
                            {item.patentId}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {item.patentCount} filings
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 truncate">
                          {item.entityName} · {item.overallVerdict}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* Populated Portfolio Analysis Dashboard */}
        {!loading && analysis && (
          <div className="space-y-8">
            {/* Overview Header & KPI Strip */}
            <section
              id="overview"
              className="bg-white border border-slate-200 rounded-lg p-6"
              aria-labelledby="entity-heading"
            >
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{analysis.entity.entityType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{analysis.entity.originOrJurisdiction}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Seed: {analysis.seedPatent.patentId}
                    </span>
                    {analysis.jurisdictionFilter &&
                      analysis.jurisdictionFilter !== "ALL" && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-blue-700">
                            Office Focus: {analysis.jurisdictionFilter}
                          </span>
                        </>
                      )}
                  </div>
                  <h2
                    id="entity-heading"
                    className="mt-1.5 text-2xl font-semibold text-slate-900 tracking-tight text-balance"
                  >
                    {analysis.entity.name}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600 max-w-3xl leading-relaxed">
                    {analysis.entity.entityOverview}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 no-print">
                  <button
                    type="button"
                    onClick={() =>
                      exportPatentsToCsv(
                        analysis.entity.name,
                        analysis.queriedPatentId,
                        analysis.patents
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Print Report</span>
                  </button>
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-6">
                <div>
                  <dt className="text-xs text-slate-500">Patents Discovered</dt>
                  <dd className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                    {analysis.patents.length}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {grantedCount} granted · Offices: {jurisdictionCodesSummary}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Submission Date Span</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 font-mono tabular-nums">
                    {dateRangeLabel}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500">
                    Chronological filing window
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Technology Clusters</dt>
                  <dd className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                    {domainCount}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500">
                    Distinct technical sub-domains
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Portfolio Coherence</dt>
                  <dd className="mt-1 text-base font-semibold text-slate-900">
                    {analysis.portfolioAssessment.overallVerdict}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500 truncate">
                    Primary inventors:{" "}
                    {analysis.entity.primaryInventors.slice(0, 2).join(", ") || "Listed"}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Timeline Plot + Adjacent Patent Inspector */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-8">
                <SubmissionTimeline
                  patents={analysis.patents}
                  seedPatentId={analysis.seedPatent.patentId}
                  selectedPatentId={selectedPatent?.patentId ?? null}
                  onSelectPatent={setSelectedPatentId}
                  activeDomainFilter={activeDomainFilter}
                  activeEntityFilter={activeEntityFilter}
                  onClearEntityFilter={() => setActiveEntityFilter(null)}
                />
              </div>
              <div className="xl:col-span-4">
                <PatentInspector
                  patent={selectedPatent}
                  seedPatentId={analysis.seedPatent.patentId}
                  knownPatentIds={knownPatentIds}
                  onSelectFamilyPatent={setSelectedPatentId}
                />
              </div>
            </div>

            {/* Portfolio Assessment */}
            <PortfolioAssessment
              analysis={analysis}
              activeDomainFilter={activeDomainFilter}
              onToggleDomainFilter={setActiveDomainFilter}
            />

            {/* Similar & Related Listings Under Other Names */}
            <RelatedNamesAssessment
              analysis={analysis}
              onUpdateAssessment={handleUpdateRelatedNames}
              onSearchQuery={handleSearchQueryDirect}
              loadingPortfolio={loading}
            />

            {/* Extracted Organisations & Inventors Searchable Directory */}
            <EntityDirectory
              analysis={analysis}
              recentLookups={recentLookups}
              activeEntityFilter={activeEntityFilter}
              onToggleEntityFilter={handleToggleEntityFilter}
              onSearchByEntity={handleSearchByEntity}
              loading={loading}
            />

            {/* Patent Registry Table */}
            <PatentRegistryTable
              patents={analysis.patents}
              seedPatentId={analysis.seedPatent.patentId}
              selectedPatentId={selectedPatent?.patentId ?? null}
              onSelectPatent={setSelectedPatentId}
              activeDomainFilter={activeDomainFilter}
              onClearDomainFilter={() => setActiveDomainFilter(null)}
              activeEntityFilter={activeEntityFilter}
              onClearEntityFilter={() => setActiveEntityFilter(null)}
            />

            {/* Recent Lookups Switcher if user has >1 */}
            {recentLookups.length > 1 && (
              <section className="pt-2 no-print" aria-label="Previous lookups">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">Switch recent portfolio:</span>
                  {recentLookups.map((item) => (
                    <button
                      key={`${item.patentId}-${item.data.jurisdictionFilter ?? "ALL"}`}
                      type="button"
                      onClick={() => loadFromHistory(item)}
                      className={`hover:text-blue-700 hover:underline cursor-pointer tabular-nums ${
                        item.patentId === analysis.queriedPatentId
                          ? "font-semibold text-blue-700"
                          : "text-slate-600"
                      }`}
                    >
                      {item.patentId} ({item.entityName})
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <span>PatentLedger · National & International Patent Portfolio Explorer</span>
          <span>
            Queries UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE & BigQuery Global Patent Datasets.
          </span>
        </div>
      </footer>
    </div>
  );
}
