export type WidgetId =
  | 'timeline'
  | 'linkGraph'
  | 'citationGraph'
  | 'autoLabels'
  | 'wordCloud'
  | 'summaries'
  | 'diagrams'
  | 'analyst';

export type ViewTab = 'dashboard' | 'discover' | 'reader' | 'links' | 'geospatial' | 'compare' | 'library';

export type InterestLevel = 'high' | 'medium' | 'watch';

export interface PatentLibraryEntry {
  id: string;
  ownerId: string;
  canonicalId: string;
  sourceType: 'patent' | 'journal' | 'uploaded';
  sourceUrl: string;
  title: string;
  abstract: string;
  filingDate: string;
  publicationDate: string;
  status: string;
  creators: string[];
  organizations: string[];
  classifications: string[];
  labels: string[];
  metadataLabels: string[];
  domainCategory: string;
  postalAddress: string;
  interestLevel: InterestLevel;
  collectionTag: string;
  notes: string;
  sourcePortfolioTitle: string;
  trlLevel?: number;
  trlLabel?: string;
  trlConfidence?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WidgetDefinition {
  id: WidgetId;
  title: string;
  description: string;
  defaultWide: boolean;
}

export interface Portfolio {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  domainFocus: string;
  widgetOrder: WidgetId[];
  hiddenWidgets: WidgetId[];
  wideWidgets: WidgetId[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchDocument {
  id: string;
  portfolioId: string;
  ownerId: string;
  sourceType: 'patent' | 'journal' | 'uploaded';
  canonicalId: string;
  sourceUrl: string;
  title: string;
  abstract: string;
  publicationDate: string;
  filingDate: string;
  status: string;
  creators: string[];
  organizations: string[];
  classifications: string[];
  claims: string[];
  figureUrls: string[];
  citedIds: string[];
  labels: string[];
  domainCategory: string;
  maturityStage: string;
  summaryProblem: string;
  summaryMechanism: string;
  summaryClaims: string;
  summaryLimitations: string;
  figureCaptions: string[];
  notes: string;
  trlLevel?: number;
  trlLabel?: string;
  trlConfidence?: number;
  trlRationale?: string;
  postalAddress?: string;
  postalAddressSource?: string;
  listedLocations?: Array<{ role: string; entity: string; address: string }>;
  metadataLabels?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId: string;
  granularity: string;
}

export interface ComparisonRow {
  claimElement: string;
  overlapLevel: string;
  matchedReferenceId: string;
  evidence: string;
  delta: string;
}

export interface ComparisonMatrix {
  id: string;
  portfolioId: string;
  ownerId: string;
  title: string;
  targetDocId: string;
  referenceDocIds: string[];
  synthesis: string;
  rows: ComparisonRow[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiagramCallout {
  numeral: string;
  component: string;
  role: string;
}

export interface DiagramAnalysis {
  figureTitle: string;
  caption: string;
  callouts: DiagramCallout[];
}

export interface VolumeComponentSpec {
  numeral: string;
  name: string;
  role: string;
  shape:
    | 'plate'
    | 'box'
    | 'cylinder'
    | 'cone'
    | 'ring'
    | 'dome'
    | 'housing'
    | 'arc_plate'
    | 'perforated_disc'
    | 'tube'
    | 'polygon'
    | string;
  width: number;
  height: number;
  depth: number;
  posX: number;
  posY: number;
  posZ: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  holeCount?: number;
  arcDegrees?: number;
  contour2D?: Array<{ x: number; y: number }>;
  path3D?: Array<{ x: number; y: number; z: number }>;
  materialKind:
    | 'brushed_metal'
    | 'ceramic'
    | 'polymer'
    | 'electrolyte'
    | 'copper'
    | 'translucent_shell'
    | string;
  colorHex: string;
  opacity: number;
}

export interface VolumeBlueprint {
  renderTitle: string;
  summary: string;
  volumeMode: 'layered_stack' | 'cylindrical_core' | 'mechanical_housing' | string;
  components: VolumeComponentSpec[];
}

export interface NetworkIntelligence {
  trendHeadline: string;
  trendNarrative: string;
  emergingThemes: string[];
  keyInflections: Array<{ year: string; event: string }>;
  inferredLinks: Array<{
    sourceEntity: string;
    targetEntity: string;
    relationship: string;
    rationale: string;
  }>;
}

export interface SearchResultPayload {
  interpreted: {
    patentKeywords: string;
    academicKeywords: string;
    yearFrom?: number | null;
    yearTo?: number | null;
    interpretedSummary: string;
  };
  patents: Array<Omit<ResearchDocument, 'id' | 'portfolioId' | 'ownerId' | 'labels' | 'domainCategory' | 'maturityStage' | 'summaryProblem' | 'summaryMechanism' | 'summaryClaims' | 'summaryLimitations' | 'figureCaptions' | 'notes'>>;
  journals: Array<Omit<ResearchDocument, 'id' | 'portfolioId' | 'ownerId' | 'labels' | 'domainCategory' | 'maturityStage' | 'summaryProblem' | 'summaryMechanism' | 'summaryClaims' | 'summaryLimitations' | 'figureCaptions' | 'notes'>>;
}

export interface InventorPatentHistoryPayload {
  inventorName: string;
  googlePatentsSearchUrl: string;
  patents: SearchResultPayload['patents'];
}

export type OrganizationSearchMode = 'patents' | 'co_assignees' | 'academic' | 'all';

export interface OrganizationSearchPayload {
  organizationName: string;
  mode: OrganizationSearchMode;
  googlePatentsSearchUrl: string;
  patents: SearchResultPayload['patents'];
  journals: SearchResultPayload['journals'];
  discoveredInventors: string[];
  discoveredCoAssignees: string[];
}

export interface CitationReference {
  canonicalId: string;
  title: string;
  assignee: string;
  priorityDate: string;
  publicationDate: string;
  sourceUrl: string;
}

export interface PatentCitationBundle {
  canonicalId: string;
  backward: CitationReference[];
  forward: CitationReference[];
  totalBackward: number;
  totalForward: number;
}

export interface PatentJournalCrossRef {
  patentCanonicalId: string;
  patentTitle: string;
  journalCanonicalId: string;
  journalTitle: string;
  matchScore: number;
  relationshipLabel: string;
  temporalRelation: string;
  sharedTerms: string[];
  sharedCollaborators: string[];
  isAuthoredByIndividual: boolean;
}

export interface ScholarJournalRecord
  extends Omit<
    ResearchDocument,
    | 'id'
    | 'portfolioId'
    | 'ownerId'
    | 'labels'
    | 'domainCategory'
    | 'maturityStage'
    | 'summaryProblem'
    | 'summaryMechanism'
    | 'summaryClaims'
    | 'summaryLimitations'
    | 'figureCaptions'
    | 'notes'
  > {
  citationCount?: number;
  venue?: string;
  googleScholarUrl: string;
  matchKind: 'authored' | 'topical_crossref';
  authorMatchScore: number;
  crossReferences: PatentJournalCrossRef[];
}

export interface ScholarCrossRefPayload {
  personName: string;
  googleScholarAuthorUrl: string;
  googleScholarTopicUrl: string;
  openAlexAuthorId?: string;
  openAlexWorksCount?: number;
  openAlexCitedByCount?: number;
  journals: ScholarJournalRecord[];
  crossReferences: PatentJournalCrossRef[];
}

