export type SensitivityCap = 'PUBLIC_UNCLASSIFIED' | 'OFFICIAL_SENSITIVE_MAX';

export type SourceType =
  | 'Patents'
  | 'Open Journals'
  | 'Public Gov Filings'
  | 'Standards & Defence Pubs';

export type ReadingLevel = 'everyday' | 'maker' | 'deep';

export type BlockerType =
  | 'Omitted Parameter'
  | 'Redacted / Official Sensitive Boundary'
  | 'Paywall / Restricted'
  | 'Unverified Claim';

export type RecencyWindow = 'any' | '30d' | '6m' | '12m' | '3y';
export type RegionScope = 'global' | 'uk_nato' | 'us_public';
export type ResearchDepth = 'all' | 'patents_only' | 'academic_math' | 'standards_gov';
export type TargetReadiness = 'all' | 'concept_math' | 'prototype' | 'fielded_standard';

export type GlobalSourcePoolId = 'patents' | 'academic' | 'defence_gov' | 'industry_news';

export type GlobalSourcePoolLabel =
  | 'Global Patents'
  | 'Academic & Preprints'
  | 'Defence & Gov'
  | 'Industry & News';

export interface SearchFilters {
  recencyWindow: RecencyWindow;
  regionScope: RegionScope;
  researchDepth: ResearchDepth;
  targetReadiness: TargetReadiness;
  mustInclude: string;
  excludeTerms: string;
}

export interface ResearchDomainPreset {
  id: string;
  label: string;
  shortDesc: string;
  exampleTopics: string;
  sensitivityNote: string;
}

export type SafetyCategoryPreset = ResearchDomainPreset;

export interface CitationItem {
  title: string;
  url: string;
  sourceKind: string;
}

export type PatentVerificationStatus =
  | 'Verified Public Patent Found'
  | 'No Patent Found (Non-Patent Product / Standard / Paper)';

export interface PatentImprovement {
  title: string;
  basedOn: string;
  currentLimitation: string;
  proposedImprovement: string;
  safetyBenefit: string;
  verificationNeeded: string;
}

export interface PatentDrawingSheet {
  sheetNumber: number;
  label: string;
  imageUrl: string;
  proxyUrl: string;
}

export interface OriginalPatentDocument {
  patentId: string;
  patentTitle: string;
  patentUrl: string;
  pdfUrl: string;
  sheets: PatentDrawingSheet[];
}

export interface CandidatePattern {
  id: string;
  plainTitle: string;
  category: string;
  sourceBadge: string;
  sourcePool?: GlobalSourcePoolLabel;
  patentStatus?: PatentVerificationStatus;
  verifiedPatentIds?: string[];
  oneLineHook: string;
  everydayAnalogy: string;
  keyBlockerHint: string;
  citations: CitationItem[];
}

export interface PlainStep {
  stepNumber: number;
  title: string;
  plainDescription: string;
  physicalInput: string;
  physicalOutput: string;
}

export interface VerifiedFact {
  claim: string;
  evidenceSource: string;
  url: string;
}

export interface MissingPieceItem {
  title: string;
  whatIsKnown: string;
  whatIsMissing: string;
  blockerType: BlockerType;
  impactNote: string;
}

export interface CrossReferenceClue {
  clueTitle: string;
  sourceHint: string;
  howItHelps: string;
  url: string;
}

export interface DiagramNode {
  id: string;
  label: string;
  sublabel: string;
  x: number; // 0-800 coordinate space
  y: number; // 0-420 coordinate space
  width: number;
  height: number;
  kind: 'everyday' | 'input' | 'process' | 'safety_barrier' | 'output' | 'missing_gap';
}

export interface DiagramEdge {
  fromId: string;
  toId: string;
  label: string;
  isDashed?: boolean;
}

export interface DiagramLevelSpec {
  captionPlain: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface VisualDiagrams {
  simple: DiagramLevelSpec;
  mechanism: DiagramLevelSpec;
  overview: DiagramLevelSpec;
}

export type PartShape =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'plate'
  | 'tube'
  | 'hollow_pipe'
  | 'flanged_collar'
  | 'finned_heatsink'
  | 'layered_panel'
  | 'nozzle_valve'
  | 'spring_coil'
  | 'sensor_module'
  | 'mesh_grid'
  | 'cutaway_shell'
  | 'custom_extrude'
  | 'custom_lathe'
  | 'custom_tube'
  | 'gear_wheel'
  | 'slotted_rail'
  | 'bracket_l'
  | 'curved_arch'
  | 'parabolic_dish'
  | 'stepped_shaft'
  | 'hex_bolt';

export type PartMaterialStyle =
  | 'metal'
  | 'polymer'
  | 'glass'
  | 'ceramic'
  | 'safety_accent'
  | 'wireframe_missing';

export interface Blueprint3DPart {
  id: string;
  plainLabel: string;
  plainRole: string;
  shape: PartShape;
  dimensions: [number, number, number];
  position: [number, number, number];
  rotation: [number, number, number];
  explodeOffset: [number, number, number];
  materialStyle: PartMaterialStyle;
  colorHex: string;
  isMissingPiece: boolean;
  calloutNumber?: number;
  patentRefNumeral?: string;
  assemblyGroup?: string;
  parentPartId?: string;
  jointType?: string;
  detailNote?: string;
  profile2d?: [number, number][];
  extrudeAxis?: 'x' | 'y' | 'z';
  latheProfile?: [number, number][];
  tubePath?: [number, number, number][];
  tubeRadius?: number;
  mirrorX?: boolean;
  radialCount?: number;
  radialRadius?: number;
}

export interface Blueprint3DFlowPath {
  fromPartId: string;
  toPartId: string;
  label: string;
  colorHex: string;
}

export interface MathSurface3D {
  title: string;
  xLabel: string;
  xVar: string;
  xRange: [number, number];
  yLabel: string;
  yVar: string;
  yRange: [number, number];
  zLabel: string;
  evaluableFormula: string;
  safeThresholdZ?: number;
  thresholdLabel?: string;
  missingZoneDescription?: string;
}

export interface Blueprint3D {
  modelFidelity: 'conceptual' | 'dimension_referenced';
  modelKind?: 'hardware_cad' | 'math_surface' | 'hybrid';
  modelDisclaimer: string;
  reconstructedFromSheet?: string;
  matchingSummary?: string;
  parts: Blueprint3DPart[];
  flowPaths: Blueprint3DFlowPath[];
  mathSurface?: MathSurface3D;
}

export interface EquationVariable {
  symbol: string;
  plainName: string;
  units: string;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  isMissingConstant: boolean;
  roleNote: string;
}

export interface DecodedEquation {
  id: string;
  title: string;
  formulaDisplay: string;
  evaluableFormula: string;
  outputName: string;
  outputUnits: string;
  safeThreshold?: number;
  thresholdDirection?: 'below_is_safe' | 'above_is_safe';
  everydayExplanation: string;
  whyItMatters: string;
  missingConstantWarning?: string;
  variables: EquationVariable[];
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string;
  weight: number; // relative weight 0-100
  enabled: boolean;
}

export interface RubricScoreEntry {
  criterionId: string;
  aiScore: number; // 0-100
  userOverrideScore: number | null;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
  userNote: string;
}

export interface RubricSnapshot {
  rubricName: string;
  isDraftPendingDefinition: boolean;
  criteria: RubricCriterion[];
  scores: RubricScoreEntry[];
  compositeScore: number;
  letterGrade: string;
}

export interface SlideDraft {
  slideNumber: number;
  title: string;
  subtitle: string;
  bullets: string[];
  speakerNotes: string;
  visualType: 'none' | 'patent_drawing' | '3d_snapshots';
}

export interface ResearchDossier {
  id: string;
  ownerId: string;
  query: string;
  sensitivityCap: SensitivityCap;
  categories: string[];
  sourceTypes: SourceType[];
  plainTitle: string;
  everydayAnalogy: string;
  plainSummary: string;
  makerSummary: string;
  deepResearchSummary: string;
  plainSteps: PlainStep[];
  equations?: DecodedEquation[];
  patentStatus?: PatentVerificationStatus;
  verifiedPatentIds?: string[];
  originalPatentDrawings?: OriginalPatentDocument[];
  patentImprovements?: PatentImprovement[];
  verifiedFacts: VerifiedFact[];
  missingPieces: MissingPieceItem[];
  crossReferences: CrossReferenceClue[];
  citations: CitationItem[];
  visualDiagrams?: VisualDiagrams;
  blueprint3d: Blueprint3D;
  rubricSnapshot?: RubricSnapshot;
  slideDrafts?: SlideDraft[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DailyWatchProfile {
  id: string;
  ownerId: string;
  organizationRole: string;
  dailyCategories: string[];
  focusKeywords: string;
  regionScope?: RegionScope;
  sourceFocus?: ResearchDepth;
  sourcePools?: GlobalSourcePoolId[];
  sensitivityCap: SensitivityCap;
  autoDailyCheck: boolean;
  lastRunDate: string; // YYYY-MM-DD or ''
  updatedAtMs: number;
}

export interface WatchChannel {
  id: string;
  ownerId: string;
  name: string;
  organizationRole: string;
  dailyCategories: string[];
  focusKeywords: string;
  regionScope: RegionScope;
  sourceFocus: ResearchDepth;
  sourcePools: GlobalSourcePoolId[];
  sensitivityCap: SensitivityCap;
  autoDailyCheck: boolean;
  lastRunDate: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DailyGapFillAlert {
  gapPatternTitle: string;
  missingPieceTitle: string;
  statusTag: 'Partial Gap Closure' | 'New Cross-Reference' | 'Still Restricted' | 'Standard Update';
  whatChangedOrUpdated: string;
  howItHelpsYourGap: string;
  organizationUsefulness: string;
  sourceTitle: string;
  sourceUrl: string;
}

export type BriefingPriority = 'Immediate Review' | 'Monitor' | 'Background';

export interface DailyDevelopmentItem {
  id: string;
  plainTitle: string;
  category: string;
  sourceBadge: string;
  sourcePool?: GlobalSourcePoolLabel;
  priority?: BriefingPriority;
  actionSummary?: string;
  patentStatus?: PatentVerificationStatus;
  verifiedPatentIds?: string[];
  publishedOrUpdatedHint: string;
  oneLineHook: string;
  whyUsefulForSafetyRole: string;
  everydayAnalogy: string;
  keyBlockerHint: string;
  sourceUrl: string;
}

export interface DailyBriefing {
  id: string;
  ownerId: string;
  channelId?: string;
  channelName?: string;
  runDate: string; // YYYY-MM-DD
  organizationRole: string;
  categoriesSearched: string[];
  sourcePoolsUsed?: GlobalSourcePoolId[];
  poolCoverageCounts?: Record<string, number>;
  sensitivityCap: SensitivityCap;
  executiveBrief: string;
  gapFillAlerts: DailyGapFillAlert[];
  newDevelopments: DailyDevelopmentItem[];
  citations: CitationItem[];
  createdAtMs: number;
}
