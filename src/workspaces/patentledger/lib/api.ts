import type {
  JurisdictionFilter,
  PatentPortfolioAnalysis,
  QueryMode,
  RelatedNamesAssessment,
  SearchScope,
} from "../types/patent";

export async function analyzePatentPortfolio(
  query: string,
  scope: SearchScope,
  queryMode: QueryMode = "patent",
  jurisdictionFilter: JurisdictionFilter = "ALL"
): Promise<PatentPortfolioAnalysis> {
  const response = await fetch("/api/patentledger/analyze-patent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query,
      patentId: queryMode === "patent" ? query : undefined,
      queryMode,
      scope,
      jurisdictionFilter,
    }),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === "string" && payload.error.trim().length > 0
        ? payload.error
        : `Request failed with status ${response.status}`
    );
  }

  return payload as PatentPortfolioAnalysis;
}

export async function assessRelatedNames(params: {
  targetName: string;
  queryMode: QueryMode;
  seedPatentId: string;
  knownAssignees: string[];
  knownInventors: string[];
}): Promise<RelatedNamesAssessment> {
  const response = await fetch("/api/patentledger/assess-aliases", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === "string" && payload.error.trim().length > 0
        ? payload.error
        : `Request failed with status ${response.status}`
    );
  }

  return payload as RelatedNamesAssessment;
}
