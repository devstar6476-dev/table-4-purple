import { CheckCircle2, Database, ExternalLink, Info } from "lucide-react";
import type {
  GroundingSource,
  PatentPortfolioAnalysis,
  RegistrySourceReport,
} from "../types/patent";

interface PortfolioAssessmentProps {
  analysis: PatentPortfolioAnalysis;
  activeDomainFilter: string | null;
  onToggleDomainFilter: (domain: string | null) => void;
}

export function PortfolioAssessment({
  analysis,
  activeDomainFilter,
  onToggleDomainFilter,
}: PortfolioAssessmentProps) {
  const { portfolioAssessment, groundingSources, registrySources } = analysis;

  const verdictTone = (() => {
    switch (portfolioAssessment.overallVerdict) {
      case "Highly Coherent":
        return "text-emerald-700";
      case "Moderately Coherent":
        return "text-blue-700";
      case "Multi-Domain / Diversified":
        return "text-amber-700";
      case "Fragmented / Unrelated":
      case "Single Patent Only":
        return "text-slate-600";
    }
  })();

  return (
    <section
      id="assessment"
      className="bg-white border border-slate-200 rounded-lg"
      aria-labelledby="assessment-heading"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 id="assessment-heading" className="text-base font-semibold text-slate-900">
            Technological Portfolio Assessment
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Evaluation of technical purpose, domain coherence, and national patent office filing evolution
          </p>
        </div>
        <div className="text-sm font-semibold whitespace-nowrap shrink-0">
          <span className="text-slate-500 font-normal mr-2">Portfolio Coherence:</span>
          <span className={verdictTone}>{portfolioAssessment.overallVerdict}</span>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left 7 columns: Technical Purpose, Coherence Evaluation & Trajectory */}
        <div className="lg:col-span-7 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              01. What These Patents Are For
            </h3>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">
              {portfolioAssessment.whatPatentsAreFor}
            </p>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              02. Technological Coherence Evaluation
            </h3>
            <p className="mt-2 text-sm font-medium text-slate-900 leading-relaxed">
              {portfolioAssessment.verdictSummary}
            </p>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">
              {portfolioAssessment.coherenceAnalysis}
            </p>
          </div>

          <div className="pt-5 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              03. Filing Trajectory Over Time & Jurisdictions
            </h3>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">
              {portfolioAssessment.temporalTrajectory}
            </p>
          </div>

          {portfolioAssessment.strategicObservations.length > 0 && (
            <div className="pt-5 border-t border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Key Analytical Observations
              </h3>
              <ul className="mt-2.5 space-y-2">
                {portfolioAssessment.strategicObservations.map((obs, idx) => (
                  <li
                    key={idx}
                    className="text-sm text-slate-700 leading-relaxed flex items-start gap-2.5"
                  >
                    <span
                      className="font-mono text-xs text-slate-400 mt-1 tabular-nums shrink-0"
                      aria-hidden="true"
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span>{obs}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Right 5 columns: Technology Themes Filter List, Patent Office Connectors & Grounding Sources */}
        <div className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-8 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Identified Technology Clusters
              </h3>
              {activeDomainFilter && (
                <button
                  type="button"
                  onClick={() => onToggleDomainFilter(null)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear Filter
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Click a cluster to filter the submission timeline and registry.
            </p>

            <div className="mt-4 divide-y divide-slate-200 border-t border-b border-slate-200">
              {portfolioAssessment.keyTechnologyThemes.map((theme) => {
                const isActive = activeDomainFilter === theme.theme;
                return (
                  <button
                    key={theme.theme}
                    type="button"
                    onClick={() =>
                      onToggleDomainFilter(isActive ? null : theme.theme)
                    }
                    className={`w-full text-left py-3.5 px-2.5 -mx-2.5 rounded transition-colors cursor-pointer ${
                      isActive ? "bg-blue-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        className={`text-sm font-medium ${
                          isActive ? "text-blue-800" : "text-slate-900"
                        }`}
                      >
                        {theme.theme}
                      </span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                        {theme.patentCount} {theme.patentCount === 1 ? "patent" : "patents"}
                        {theme.dateSpan ? ` · ${theme.dateSpan}` : ""}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {theme.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {registrySources && registrySources.length > 0 && (
            <div className="pt-1">
              <div className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Public Patent Office Registries Queried
                </h3>
              </div>
              <ul className="mt-2.5 space-y-2">
                {registrySources.map((src: RegistrySourceReport) => {
                  const isActive = src.status === "queried";
                  return (
                    <li
                      key={src.id}
                      className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 flex items-center gap-1.5">
                          {isActive ? (
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <Info
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{src.name}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 ${
                            isActive ? "text-emerald-700 font-medium" : "text-slate-500"
                          }`}
                        >
                          {isActive
                            ? `${src.recordsFound} ${src.recordsFound === 1 ? "hit" : "hits"}`
                            : src.status === "unconfigured"
                              ? "Optional API"
                              : src.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                        {src.note || src.coverage}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {groundingSources.length > 0 && (
            <div className="pt-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Verified Registry & Search Citations
              </h3>
              <ul className="mt-2.5 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {groundingSources.map((src: GroundingSource) => (
                  <li key={src.uri}>
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-blue-700 hover:underline max-w-full"
                    >
                      <ExternalLink
                        className="w-3 h-3 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                      <span className="truncate">{src.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
