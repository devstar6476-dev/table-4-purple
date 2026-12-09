import { ArrowUpRight, Download, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  exportEntitiesToCsv,
  extractEntitiesAcrossPortfolios,
  extractEntitiesFromPatents,
  type ActiveEntityFilter,
  type EntityKind,
  type ExtractedEntity,
} from "../lib/extractEntities";
import { formatSubmissionDate } from "../lib/format";
import type {
  PatentPortfolioAnalysis,
  RecentLookupItem,
} from "../types/patent";

type KindFilter = "ALL" | EntityKind;
type SortMode = "filings" | "alpha" | "recent";
type SourceMode = "current" | "all_saved";

interface EntityDirectoryProps {
  analysis: PatentPortfolioAnalysis;
  recentLookups: RecentLookupItem[];
  activeEntityFilter: ActiveEntityFilter | null;
  onToggleEntityFilter: (entity: ExtractedEntity | null) => void;
  onSearchByEntity: (name: string, kind: EntityKind) => void;
  loading: boolean;
}

export function EntityDirectory({
  analysis,
  recentLookups,
  activeEntityFilter,
  onToggleEntityFilter,
  onSearchByEntity,
  loading,
}: EntityDirectoryProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("filings");
  const [sourceMode, setSourceMode] = useState<SourceMode>("current");

  const hasSavedPortfolios = recentLookups.length > 1;

  const extractedEntities = useMemo(() => {
    if (sourceMode === "all_saved" && hasSavedPortfolios) {
      return extractEntitiesAcrossPortfolios(recentLookups.map((r) => r.data));
    }
    return extractEntitiesFromPatents(
      analysis.patents,
      analysis.seedPatent.patentId
    );
  }, [analysis, recentLookups, sourceMode, hasSavedPortfolios]);

  const counts = useMemo(() => {
    let orgs = 0;
    let inventors = 0;
    for (const entity of extractedEntities) {
      if (entity.kind === "Organisation") orgs++;
      else inventors++;
    }
    return { total: extractedEntities.length, orgs, inventors };
  }, [extractedEntities]);

  const filteredEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return extractedEntities
      .filter((entity) => {
        if (kindFilter !== "ALL" && entity.kind !== kindFilter) {
          return false;
        }
        if (!q) return true;
        return (
          entity.name.toLowerCase().includes(q) ||
          entity.kind.toLowerCase().includes(q) ||
          entity.domains.some((d) => d.toLowerCase().includes(q)) ||
          entity.patentIds.some((id) => id.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortMode === "alpha") {
          return a.name.localeCompare(b.name);
        }
        if (sortMode === "recent") {
          const dateCmp = b.lastSubmissionDate.localeCompare(a.lastSubmissionDate);
          if (dateCmp !== 0) return dateCmp;
          return b.patentCount - a.patentCount;
        }
        if (b.patentCount !== a.patentCount) {
          return b.patentCount - a.patentCount;
        }
        return a.name.localeCompare(b.name);
      });
  }, [extractedEntities, kindFilter, searchQuery, sortMode]);

  const isCurrentSource = sourceMode === "current";

  return (
    <section
      id="directory"
      className="bg-white border border-slate-200 rounded-lg"
      aria-labelledby="directory-heading"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 id="directory-heading" className="text-base font-semibold text-slate-900">
            Extracted Organisations & Inventors
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {counts.orgs} {counts.orgs === 1 ? "organisation" : "organisations"} ·{" "}
            {counts.inventors} {counts.inventors === 1 ? "inventor" : "inventors"} extracted
            {hasSavedPortfolios && !isCurrentSource
              ? ` across ${recentLookups.length} saved portfolios`
              : ` from ${analysis.patents.length} filings`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 no-print">
          {hasSavedPortfolios && (
            <div
              className="inline-flex items-center p-1 bg-slate-100 rounded-md"
              role="group"
              aria-label="Extraction source"
            >
              <button
                type="button"
                onClick={() => setSourceMode("current")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceMode === "current"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Current Portfolio
              </button>
              <button
                type="button"
                onClick={() => setSourceMode("all_saved")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceMode === "all_saved"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All Saved ({recentLookups.length})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              exportEntitiesToCsv(filteredEntities, analysis.queriedPatentId)
            }
            disabled={filteredEntities.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export List</span>
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="px-6 py-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search organisation, inventor, domain, or ID..."
              aria-label="Search extracted organisations and inventors"
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 w-72 max-w-full"
            />
          </div>

          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="group"
            aria-label="Filter extracted list by entity type"
          >
            {(
              [
                { id: "ALL", label: `All (${counts.total})` },
                { id: "Organisation", label: `Organisations (${counts.orgs})` },
                { id: "Inventor", label: `Inventors (${counts.inventors})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  kindFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 whitespace-nowrap">Sort:</span>
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="group"
            aria-label="Sort extracted list"
          >
            {(
              [
                { id: "filings", label: "Most Filings" },
                { id: "alpha", label: "A–Z" },
                { id: "recent", label: "Latest Filing" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortMode(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sortMode === opt.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Entity Filter Notice */}
      {activeEntityFilter && (
        <div className="px-6 py-2.5 border-b border-slate-200 bg-blue-50/70 flex items-center justify-between gap-4 text-xs">
          <p className="text-slate-700">
            Timeline and registry filtered to{" "}
            <span className="font-semibold text-slate-900">
              {activeEntityFilter.name}
            </span>{" "}
            ({activeEntityFilter.kind} ·{" "}
            <span className="tabular-nums">
              {activeEntityFilter.patentIds.length}
            </span>{" "}
            {activeEntityFilter.patentIds.length === 1 ? "patent" : "patents"})
          </p>
          <button
            type="button"
            onClick={() => onToggleEntityFilter(null)}
            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear Filter</span>
          </button>
        </div>
      )}

      {/* Searchable Directory List */}
      <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200">
        {filteredEntities.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-slate-500">
            No organisations or inventors match “{searchQuery}”.
          </div>
        ) : (
          filteredEntities.map((entity) => {
            const isSelected = activeEntityFilter?.id === entity.id;
            const spanText =
              entity.firstSubmissionDate === entity.lastSubmissionDate
                ? formatSubmissionDate(entity.firstSubmissionDate, "day")
                : `${formatSubmissionDate(entity.firstSubmissionDate, "month")} – ${formatSubmissionDate(
                    entity.lastSubmissionDate,
                    "month"
                  )}`;

            return (
              <div
                key={entity.id}
                className={`px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                  isSelected ? "bg-blue-50/60" : "hover:bg-slate-50"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-sm font-semibold text-slate-900">
                      {entity.name}
                    </span>
                    <span className="text-xs text-slate-500">
                      {entity.kind}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      {entity.patentCount}{" "}
                      {entity.patentCount === 1 ? "patent" : "patents"} (
                      {entity.grantedCount} granted)
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {spanText}
                    </span>
                  </div>
                  {entity.domains.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500 truncate">
                      {entity.domains.join(" · ")}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 no-print">
                  {isCurrentSource && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleEntityFilter(isSelected ? null : entity)
                      }
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? "bg-blue-700 text-white border-blue-700 hover:bg-blue-800"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {isSelected ? "Showing in Plot" : "Filter Plot"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onSearchByEntity(entity.name, entity.kind)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:bg-blue-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title={`Search full patent portfolio for ${entity.name}`}
                  >
                    <span>Search Name</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
