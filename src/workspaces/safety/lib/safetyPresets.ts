import type {
  GlobalSourcePoolId,
  GlobalSourcePoolLabel,
  RecencyWindow,
  RegionScope,
  ResearchDepth,
  ResearchDomainPreset,
  TargetReadiness,
  WatchChannel,
} from '../types/research';

export interface GlobalSourcePoolOption {
  id: GlobalSourcePoolId;
  label: GlobalSourcePoolLabel;
  shortDesc: string;
}

export const GLOBAL_SOURCE_POOLS: GlobalSourcePoolOption[] = [
  {
    id: 'patents',
    label: 'Global Patents',
    shortDesc: 'USPTO, WIPO/PCT, Espacenet (EPO), UKIPO & international patent registries',
  },
  {
    id: 'academic',
    label: 'Academic & Preprints',
    shortDesc: 'arXiv, IEEE, Springer, Nature, ScienceDirect & mathematical/physics studies',
  },
  {
    id: 'defence_gov',
    label: 'Defence & Gov',
    shortDesc: 'UK MOD/Dstl, NATO STO, DARPA/DTIC, EU EDA, NIST, DEF STAN & STANAG',
  },
  {
    id: 'industry_news',
    label: 'Industry & News',
    shortDesc: 'Global defence/aerospace press, commercial R&D whitepapers & product launches',
  },
];

export const ALL_GLOBAL_POOL_IDS: GlobalSourcePoolId[] = [
  'patents',
  'academic',
  'defence_gov',
  'industry_news',
];

export const RESEARCH_DOMAIN_PRESETS: ResearchDomainPreset[] = [
  {
    id: 'autonomy-cuas',
    label: 'Autonomous Systems, Robotics & Counter-UAS',
    shortDesc:
      'Drone detection, passive RF/acoustic tracking, swarms, uncrewed ground/maritime navigation, optical defeat concepts.',
    exampleTopics:
      'Passive RF drone direction finding, GPS-denied visual odometry, acoustic rotor classification',
    sensitivityNote: 'Public / Unclassified Patents, Academic Preprints & Open Defence Releases',
  },
  {
    id: 'safety-survivability',
    label: 'Safety, PPE & Force Survivability',
    shortDesc:
      'Blast/impact energy absorbers, shear-thickening armour liners, thermal fire barriers, CBRN & respiratory filtration.',
    exampleTopics:
      'Non-Newtonian helmet pads, lithium battery thermal runaway containment, electrospun respirators',
    sensitivityNote: 'Public / Unclassified & Open Safety Standards (NFPA, NIOSH, HSE, UK MoD JSPs)',
  },
  {
    id: 'materials-power',
    label: 'Materials, Power & Thermal Resilience',
    shortDesc:
      'High-density tactical power, solid-state thermal barriers, lightweight composites, corrosion & extreme-climate coatings.',
    exampleTopics:
      'Phase-change battery cooling, intumescent composite coatings, solid-oxide micro-generators',
    sensitivityNote: 'Public Patents, NIST/DOE Reports & Open Materials Literature',
  },
  {
    id: 'comms-pnt-sensors',
    label: 'Comms, Sensors & Resilient PNT',
    shortDesc:
      'Anti-jam timing/navigation, quantum/optical magnetometry, low-observable sensing, mesh tactical relays.',
    exampleTopics:
      'Chip-scale atomic clocks, inertial quantum gyroscopes, ultra-wideband anti-jam antennas',
    sensitivityNote: 'Public Standards, arXiv/IEEE Open Papers & Patent Filings',
  },
  {
    id: 'logistics-sustainment',
    label: 'Logistics, Sustainment & Digital Twins',
    shortDesc:
      'Expeditionary water/fuel purification, field additive manufacturing, predictive fault telemetry, cold-chain resilience.',
    exampleTopics:
      'Wire-arc field metal printing, vibration bearing-life equations, solar membrane desalination',
    sensitivityNote: 'Public Standards (ISO, ASME) & Open Engineering Filings',
  },
  {
    id: 'cyber-electronic',
    label: 'Cyber Resilience & Electronic Protection',
    shortDesc:
      'Hardware root-of-trust, TEMPEST/EMI shielding, firmware integrity attestation, resilient optical bus isolation.',
    exampleTopics:
      'Physically unclonable functions (PUFs), passive RF limiter diodes, unidirectional data diodes',
    sensitivityNote: 'Open NCSC / NIST Public Guidance, Patents & Academic Papers',
  },
  {
    id: 'human-medical',
    label: 'Human Performance & Field Medical Readiness',
    shortDesc:
      'Exoskeleton load sharing, heat-stress early telemetry, haemostatic dressings, hearing & blast-overpressure protection.',
    exampleTopics:
      'Passive ankle exoskeleton clutches, blast pressure gauges, chitosan trauma sponges',
    sensitivityNote: 'Public Medical/Ergonomic Journals, Patents & Open Standards',
  },
];

// Backward-compatible alias
export const SAFETY_CATEGORY_PRESETS = RESEARCH_DOMAIN_PRESETS;

export const MOD_ROLE_SUGGESTIONS = [
  'Dstl / Defence R&D Analyst',
  'Capability & Acquisition Officer',
  'Safety, PPE & Survivability Lead',
  'Autonomous Systems & Counter-UAS Lead',
  'Logistics & Sustainment Engineer',
  'Cyber & Electronic Resilience Officer',
];

export const RECENCY_OPTIONS: { value: RecencyWindow; label: string }[] = [
  { value: 'any', label: 'Any Publication Date' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '6m', label: 'Last 6 Months' },
  { value: '12m', label: 'Last 12 Months' },
  { value: '3y', label: 'Last 3 Years' },
];

export const REGION_SCOPE_OPTIONS: { value: RegionScope; label: string }[] = [
  { value: 'global', label: 'Global Open Sources' },
  { value: 'uk_nato', label: 'UK & NATO Allies (UK MOD / Dstl / NATO STO / UKIPO)' },
  { value: 'us_public', label: 'US Public Registries (USPTO / DARPA / NIST / DTIC Public)' },
];

export const SOURCE_DEPTH_OPTIONS: { value: ResearchDepth; label: string }[] = [
  { value: 'all', label: 'All Evidence (Patents + Papers + Standards)' },
  { value: 'patents_only', label: 'Verified Patents Only' },
  { value: 'academic_math', label: 'Academic Papers & Governing Equations' },
  { value: 'standards_gov', label: 'Standards, Test Methods & Gov Releases' },
];

export const READINESS_OPTIONS: { value: TargetReadiness; label: string }[] = [
  { value: 'all', label: 'All Readiness Stages' },
  { value: 'concept_math', label: 'Early Concept & Mathematical Models (TRL 1–3)' },
  { value: 'prototype', label: 'Lab / Field Prototype Hardware (TRL 4–6)' },
  { value: 'fielded_standard', label: 'Qualified / Fielded Standards (TRL 7–9)' },
];

export const MOD_QUICK_EXAMPLES = [
  'Passive acoustic & RF counter-UAS drone detection',
  'GPS-denied visual-inertial navigation & resilient PNT',
  'Lithium-ion battery thermal runaway barrier',
  'Unidirectional hardware data diode for ICS isolation',
  'Shear-thickening impact liner for helmets',
  'Expeditionary wire-arc additive metal repair',
];

export function buildStarterWatchChannels(ownerId = 'local_draft'): WatchChannel[] {
  const now = Date.now();
  return [
    {
      id: 'ch_autonomy_cuas',
      ownerId,
      name: 'Autonomy, Counter-UAS & Resilient PNT',
      organizationRole: 'Dstl / Defence R&D Analyst',
      dailyCategories: [
        RESEARCH_DOMAIN_PRESETS[0].label,
        RESEARCH_DOMAIN_PRESETS[3].label,
      ],
      focusKeywords: 'counter-UAS passive RF, GPS-denied navigation, swarm detection',
      regionScope: 'global',
      sourceFocus: 'all',
      sourcePools: [...ALL_GLOBAL_POOL_IDS],
      sensitivityCap: 'OFFICIAL_SENSITIVE_MAX',
      autoDailyCheck: true,
      lastRunDate: '',
      createdAtMs: now,
      updatedAtMs: now,
    },
    {
      id: 'ch_safety_survivability',
      ownerId,
      name: 'Safety, PPE & Thermal Survivability',
      organizationRole: 'Safety, PPE & Survivability Lead',
      dailyCategories: [
        RESEARCH_DOMAIN_PRESETS[1].label,
        RESEARCH_DOMAIN_PRESETS[2].label,
      ],
      focusKeywords: 'lithium battery thermal barrier, shear-thickening helmet liner, blast protection',
      regionScope: 'global',
      sourceFocus: 'all',
      sourcePools: [...ALL_GLOBAL_POOL_IDS],
      sensitivityCap: 'OFFICIAL_SENSITIVE_MAX',
      autoDailyCheck: false,
      lastRunDate: '',
      createdAtMs: now - 1000,
      updatedAtMs: now - 1000,
    },
  ];
}
