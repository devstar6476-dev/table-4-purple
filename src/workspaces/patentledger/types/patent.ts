export type SearchScope = "both" | "assignee" | "inventor";

export type QueryMode = "patent" | "organisation" | "inventor";

export type JurisdictionFilter =
  | "ALL"
  | "GB"
  | "US"
  | "EP"
  | "WO"
  | "JP"
  | "DE"
  | "CN"
  | "CA"
  | "AU";

export type PatentStatus = "Granted" | "Application" | "Expired" | "Abandoned";

export type DatePrecision = "day" | "month" | "year";

export type RelevanceTier =
  | "Seed Patent"
  | "Core Continuation"
  | "Adjacent Technology"
  | "Peripheral / Divergent";

export type CoherenceVerdict =
  | "Highly Coherent"
  | "Moderately Coherent"
  | "Multi-Domain / Diversified"
  | "Fragmented / Unrelated"
  | "Single Patent Only";

export interface PatentOfficeLink {
  label: string;
  shortLabel: string;
  officeCode: string;
  url: string;
  isOfficialOffice: boolean;
}

export interface PatentRecord {
  patentId: string;
  title: string;
  submissionDate: string;
  datePrecision: DatePrecision;
  publicationDate: string | null;
  status: PatentStatus;
  inventors: string[];
  assignee: string;
  technologyDomain: string;
  summary: string;
  relevanceToSeed: RelevanceTier;
  sourceUrl: string;
  jurisdictionCode?: string;
  patentOfficeName?: string;
  applicationNumber?: string | null;
  familyPatentIds?: string[];
  verifiedByRegistries?: string[];
  officeLinks?: PatentOfficeLink[];
}

export interface RegistrySourceReport {
  id: string;
  name: string;
  coverage: string;
  status: "queried" | "unconfigured" | "skipped" | "error";
  recordsFound: number;
  note?: string;
}

export interface TechnologyTheme {
  theme: string;
  patentCount: number;
  dateSpan: string;
  description: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export type AliasRelationshipType =
  | "Corporate Alias / Rebrand"
  | "Subsidiary / Parent Entity"
  | "Acquired / Predecessor Entity"
  | "Inventor Name Variant"
  | "Co-Inventor / Spinout"
  | "Patent Family / Assignment Transfer";

export interface RelatedNameCandidate {
  name: string;
  kind: "Organisation" | "Inventor" | "Patent Family";
  relationshipType: AliasRelationshipType;
  confidence: "Confirmed" | "Likely" | "Possible";
  rationale: string;
  examplePatentIds: string[];
  dateSpan: string;
}

export interface RelatedNamesAssessment {
  hasOtherNames: boolean;
  summary: string;
  candidates: RelatedNameCandidate[];
}

export interface PatentPortfolioAnalysis {
  queriedPatentId: string;
  queryMode?: QueryMode;
  queryText?: string;
  jurisdictionFilter?: JurisdictionFilter;
  searchScope: SearchScope;
  analyzedAt: string;
  seedPatent: PatentRecord;
  entity: {
    name: string;
    entityType: "Organization" | "Individual" | "Joint";
    primaryInventors: string[];
    originOrJurisdiction: string;
    entityOverview: string;
  };
  patents: PatentRecord[];
  portfolioAssessment: {
    overallVerdict: CoherenceVerdict;
    verdictSummary: string;
    whatPatentsAreFor: string;
    coherenceAnalysis: string;
    temporalTrajectory: string;
    keyTechnologyThemes: TechnologyTheme[];
    strategicObservations: string[];
  };
  relatedNamesAssessment?: RelatedNamesAssessment;
  groundingSources: GroundingSource[];
  registrySources?: RegistrySourceReport[];
}

export interface RecentLookupItem {
  patentId: string;
  entityName: string;
  patentCount: number;
  overallVerdict: CoherenceVerdict;
  analyzedAt: string;
  data: PatentPortfolioAnalysis;
}
