import { ArrowUpRight, RefreshCw } from "lucide-react";
import { useState } from "react";
import { assessRelatedNames } from "../lib/api";
import type {
  PatentPortfolioAnalysis,
  QueryMode,
  RelatedNameCandidate,
  RelatedNamesAssessment as RelatedNamesAssessmentData,
} from "../types/patent";

interface RelatedNamesAssessmentProps {
  analysis: PatentPortfolioAnalysis;
  onUpdateAssessment: (next: RelatedNamesAssessmentData) => void;
  onSearchQuery: (query: string, mode: QueryMode) => void;
  loadingPortfolio: boolean;
}

export function RelatedNamesAssessment({
  analysis,
  onUpdateAssessment,
  onSearchQuery,
  loadingPortfolio,
}: RelatedNamesAssessmentProps) {
  const [checking, setChecking] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);

  const assessment = analysis.relatedNamesAssessment;

  const runAliasCheck = async () => {
    setChecking(true);
    setAliasError(null);
    try {
      const knownAssignees = Array.from(
        new Set(analysis.patents.map((p) => p.assignee).filter(Boolean))
      );
      const knownInventors = Array.from(
        new Set(analysis.patents.flatMap((p) => p.inventors).filter(Boolean))
      );
      const targetName =
        analysis.queryMode === "inventor" || analysis.queryMode === "organisation"
          ? analysis.queryText || analysis.entity.name
          : analysis.entity.name;

      const result = await assessRelatedNames({
        targetName,
        queryMode: analysis.queryMode ?? "patent",
        seedPatentId: analysis.seedPatent.patentId,
        knownAssignees,
        knownInventors,
      });
      onUpdateAssessment(result);
    } catch (err) {
      setAliasError(
        err instanceof Error ? err.message : "Unable to assess related listings."
      );
    } finally {
      setChecking(false);
    }
  };

  const handleCandidateSearch = (candidate: RelatedNameCandidate) => {
    if (candidate.kind === "Inventor") {
      onSearchQuery(candidate.name, "inventor");
      return;
    }
    if (candidate.kind === "Organisation") {
      onSearchQuery(candidate.name, "organisation");
      return;
    }
    if (candidate.examplePatentIds.length > 0) {
      onSearchQuery(candidate.examplePatentIds[0], "patent");
    }
  };

  const confidenceTone = (conf: RelatedNameCandidate["confidence"]) => {
    switch (conf) {
      case "Confirmed":
        return "text-emerald-700";
      case "Likely":
        return "text-blue-700";
      case "Possible":
        return "text-amber-700";
    }
  };

  return (
    <section
      id="related-names"
      className="bg-white border border-slate-200 rounded-lg"
      aria-labelledby="related-names-heading"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 id="related-names-heading" className="text-base font-semibold text-slate-900">
            Similar & Related Listings Under Other Names
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Assessment of corporate aliases, historical rebrands, subsidiaries, inventor variants,
            and reassigned patent families
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 no-print">
          {assessment && (
            <span
              className={`text-xs font-semibold whitespace-nowrap ${
                assessment.hasOtherNames ? "text-blue-700" : "text-slate-600"
              }`}
            >
              {assessment.hasOtherNames
                ? `${assessment.candidates.length} Alternate ${
                    assessment.candidates.length === 1 ? "Listing" : "Listings"
                  } Identified`
                : "No Alternate Names Found"}
            </span>
          )}
          <button
            type="button"
            disabled={checking || loadingPortfolio}
            onClick={runAliasCheck}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>
              {checking
                ? "Checking Registries..."
                : assessment
                  ? "Re-check Aliases"
                  : "Assess Related Names"}
            </span>
          </button>
        </div>
      </div>

      {aliasError && (
        <div className="px-6 py-3 border-b border-slate-200 bg-red-50/70 text-xs text-red-700">
          {aliasError}
        </div>
      )}

      {!assessment ? (
        <div className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
            Run an alias and corporate-lineage check to determine whether{" "}
            <span className="font-medium text-slate-900">{analysis.entity.name}</span> or
            associated inventors also hold similar or related patents under former corporate names,
            subsidiaries, spelling variants, or spinouts.
          </p>
          <button
            type="button"
            disabled={checking || loadingPortfolio}
            onClick={runAliasCheck}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {checking ? "Checking..." : "Run Alias Assessment"}
          </button>
        </div>
      ) : (
        <div>
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/40">
            <p className="text-sm text-slate-700 leading-relaxed">{assessment.summary}</p>
          </div>

          {assessment.candidates.length === 0 ? (
            <div className="px-6 py-8 text-sm text-slate-500">
              No distinct alternate entity names, rebrands, or spelling variants with separate
              patent listings were identified for this query.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {assessment.candidates.map((candidate, idx) => (
                <div
                  key={`${candidate.name}-${idx}`}
                  className="px-6 py-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className="text-sm font-semibold text-slate-900">
                        {candidate.name}
                      </span>
                      <span className="text-xs text-slate-500">{candidate.kind}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-700">
                        {candidate.relationshipType}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className={`text-xs font-medium ${confidenceTone(candidate.confidence)}`}>
                        {candidate.confidence}
                      </span>
                      {candidate.dateSpan && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {candidate.dateSpan}
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed">
                      {candidate.rationale}
                    </p>

                    {candidate.examplePatentIds.length > 0 && (
                      <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span>Example filings:</span>
                        {candidate.examplePatentIds.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            disabled={loadingPortfolio}
                            onClick={() => onSearchQuery(pid, "patent")}
                            className="font-mono text-xs text-blue-700 hover:underline tabular-nums cursor-pointer disabled:opacity-50"
                          >
                            {pid}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center shrink-0 no-print">
                    <button
                      type="button"
                      disabled={
                        loadingPortfolio ||
                        (candidate.kind === "Patent Family" &&
                          candidate.examplePatentIds.length === 0)
                      }
                      onClick={() => handleCandidateSearch(candidate)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:bg-blue-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>
                        {candidate.kind === "Patent Family"
                          ? "Inspect Filing"
                          : "Search This Name"}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
