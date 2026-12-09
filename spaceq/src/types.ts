export type SourceType = 'patent' | 'journal' | 'uploaded';

export type BlueprintArchetype =
  | 'slurry_injector'
  | 'slope_harvester'
  | 'sheep_handler'
  | 'utility_tractor'
  | 'soil_aerator';

export type PartGeometryKind =
  | 'chassis_box'
  | 'cylinder'
  | 'wheel'
  | 'tine_blade'
  | 'tank_drum'
  | 'hydraulic_arm'
  | 'sensor_pod'
  | 'manifold_tube'
  | 'curved_runner'
  | 'clamping_cheek'
  | 'curved_hood_nozzle'
  | 'leaf_spring_arm'
  | 'fastener_bolt'
  | 'bracket_plate'
  | 'pipe_elbow'
  | 'cone_funnel';

export type PartMaterialFinish =
  | 'painted_cobalt'
  | 'brushed_steel'
  | 'galvanized_iron'
  | 'hydraulic_brass'
  | 'matte_rubber'
  | 'optical_glass'
  | 'anodized_dark';

export interface BlueprintPartSpec {
  id: string;
  name: string;
  subsystem: string;
  geometry: PartGeometryKind;
  material: PartMaterialFinish;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  explodedOffset: [number, number, number];
}

export interface PatentAnnotation3D {
  id: string;
  pinNumber: number;
  partId: string;
  claimRef: string;
  title: string;
  description: string;
  practicalFieldImpact: string;
  anchor: [number, number, number];
}

export interface Blueprint3DModel {
  archetype: BlueprintArchetype;
  title: string;
  summary: string;
  parts: BlueprintPartSpec[];
  annotations: PatentAnnotation3D[];
}

export type RiskSeverity = 'Low' | 'Moderate' | 'High' | 'Critical';

export interface ComparisonItem {
  title: string;
  detail: string;
  metricEstimate?: string;
}

export interface ObstructionItem {
  category:
    | 'IP & Licensing'
    | 'Regulatory & Standards'
    | 'Operational & Field Fit'
    | 'CAPEX & Supply Lead';
  severity: RiskSeverity;
  title: string;
  detail: string;
  mitigation: string;
}

export interface CompetitorThreatItem {
  competitorOrRegion: string;
  urgency: RiskSeverity;
  adoptionStatus: string;
  strategicImpact: string;
}

export interface GeopoliticalRiskItem {
  domain: string;
  severity: RiskSeverity;
  exposureRegion: string;
  riskSummary: string;
  contingency: string;
}

export interface StrategicAssessment {
  overallVerdict: string;
  readinessLevel: string;
  baselineComparisonSummary: string;
  benefits: ComparisonItem[];
  cons: ComparisonItem[];
  obstructions: ObstructionItem[];
  competitorThreats: CompetitorThreatItem[];
  geopoliticalRisks: GeopoliticalRiskItem[];
}

export interface PatentFigureItem {
  figureNumber: number;
  label: string;
  imageUrl: string;
  sourceUrl?: string;
}

export interface TrlAssessment {
  level: number;
  label: string;
  rationale: string;
}

export interface PatentDossier {
  id: string;
  title: string;
  patentNumber: string;
  sourceType: SourceType;
  baselineEquipment: string;
  abstract: string;
  sourceUrls: string[];
  uploadedFigureDataUri?: string;
  uploadedPdfDataUri?: string;
  uploadedPdfName?: string;
  uploadedDiagrams?: Array<{ name: string; dataUri: string }>;
  fetchedFigures?: PatentFigureItem[];
  fetchedPdfUrl?: string;
  fetchedPatentPageUrl?: string;
  fetchedClaimsText?: string;
  fetchedDescriptionText?: string;
  figuresFetchedAttempted?: boolean;
  prototypeImageDataUri?: string;
  renderBlocked?: boolean;
  renderBlockedReason?: string;
  trlLevel?: number;
  trlLabel?: string;
  trlRationale?: string;
  baselineTrlLevel?: number;
  baselineTrlLabel?: string;
  blueprintArchetype: BlueprintArchetype;
  blueprintSummary: string;
  blueprintData: {
    parts: BlueprintPartSpec[];
    annotations: PatentAnnotation3D[];
  };
  strategicData: StrategicAssessment;
  status: 'active' | 'archived';
  createdAt?: string;
  isStarterBenchmark?: boolean;
}

export interface BaselineEquipmentPreset {
  id: string;
  name: string;
  category: string;
  typicalUsage: string;
  currentLimitations: string[];
  typicalCapexRange: string;
  defaultArchetype: BlueprintArchetype;
  baselineTrl: TrlAssessment;
}

export interface SearchGuideConfig {
  id?: string;
  title: string;
  equipmentType: string;
  focusAreas: string[];
  minYear: number;
  includePatents: boolean;
  includeAcademicJournals: boolean;
}

export interface DiscoveryCandidate {
  id: string;
  title: string;
  identifier: string;
  sourceType: 'patent' | 'journal';
  publicationYear: string;
  assigneeOrInstitution: string;
  abstract: string;
  operationalRelevance: string;
  keyBreakthrough: string;
  sourceUrls: string[];
  hasDiagrams?: boolean;
  diagramCount?: number;
  trlLevel: number;
  trlLabel: string;
  trlRationale: string;
}

export interface SavedPatentEntry {
  key: string;
  dossierId?: string;
  patentNumber: string;
  title: string;
  sourceType: SourceType;
  baselineEquipment: string;
  abstract: string;
  sourceUrls: string[];
  hasDiagrams?: boolean;
  diagramCount?: number;
  trlLevel?: number;
  trlLabel?: string;
  trlRationale?: string;
  candidateSnapshot?: DiscoveryCandidate;
  savedAt?: string;
  clickedAt?: string;
}

export type GoingDarkStatus = 'Normal' | 'Watch' | 'Elevated' | 'Going Dark';

export type GoingDarkSignalType =
  | 'Publication Drop'
  | 'Patent Shift'
  | 'Affiliation / Defense Move'
  | 'Stealth Commercialization'
  | 'Active Open Publishing';

export type GoingDarkEntityType = 'researcher' | 'lab' | 'organization';

export interface YearlyPublicationPoint {
  year: number;
  papers: number;
  patents: number;
}

export interface GoingDarkEvidence {
  title: string;
  year: string;
  sourceType: 'journal' | 'patent' | 'news' | 'grant';
  url: string;
  takeaway: string;
}

export interface GoingDarkTarget {
  id: string;
  entityName: string;
  entityType: GoingDarkEntityType;
  domainFocus: string;
  region?: string;
  status: GoingDarkStatus;
  goingDarkScore: number;
  signalType: GoingDarkSignalType;
  lastOpenPublicationYear: string;
  silenceMonthsEstimate: number;
  summary: string;
  likelyReason: string;
  recommendedAction: string;
  timeline: YearlyPublicationPoint[];
  evidence: GoingDarkEvidence[];
  checkedAt: string;
  isStarterExample?: boolean;
}

export interface AgentTraceStep {
  stepNumber: number;
  stage: string;
  toolUsed: string;
  summary: string;
  durationMs: number;
}

export interface IntelBriefBreakthrough {
  title: string;
  identifier: string;
  sourceType: 'patent' | 'journal';
  assigneeOrInstitution: string;
  trlLevel: number;
  trlLabel: string;
  dualUseSignificance: string;
  sourceUrl: string;
}

export interface IntelBriefGoingDarkAlert {
  entityName: string;
  status: GoingDarkStatus;
  goingDarkScore: number;
  signalType: GoingDarkSignalType;
  likelyDriver: string;
  analystImplication: string;
}

export interface IntelBriefRiskItem {
  domain: string;
  severity: RiskSeverity;
  regionOrActor: string;
  assessment: string;
  countermeasure: string;
}

export interface IntelBriefReport {
  id: string;
  missionTopic: string;
  regionScope: string;
  generatedAt: string;
  classificationBanner: string;
  overallThreatLevel: RiskSeverity;
  headline: string;
  bluf: string;
  keyFindings: string[];
  topBreakthroughs: IntelBriefBreakthrough[];
  goingDarkAlerts: IntelBriefGoingDarkAlert[];
  riskMatrix: IntelBriefRiskItem[];
  recommendedActions: string[];
  agentTrace: AgentTraceStep[];
  markdownReport: string;
}

