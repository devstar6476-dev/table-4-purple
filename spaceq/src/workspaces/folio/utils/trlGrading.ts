import type { ResearchDocument } from '../types';

export interface NasaTrlSpec {
  level: number;
  shortLabel: string;
  title: string;
  description: string;
  band: 'Concept (1–3)' | 'Validation (4–6)' | 'Operational (7–9)';
  hex: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
}

export const NASA_TRL_LEVELS: NasaTrlSpec[] = [
  {
    level: 1,
    shortLabel: 'Basic Principles',
    title: 'TRL 1 — Basic Principles Observed & Reported',
    description: 'Lowest level of readiness; scientific research begins translating into applied concepts.',
    band: 'Concept (1–3)',
    hex: '#475569',
    bgHex: '#F1F5F9',
    borderHex: '#CBD5E1',
    textHex: '#334155',
  },
  {
    level: 2,
    shortLabel: 'Concept Formulated',
    title: 'TRL 2 — Technology Concept & Application Formulated',
    description: 'Invention practical application conceptualized; analytical speculation without physical proof.',
    band: 'Concept (1–3)',
    hex: '#4338CA',
    bgHex: '#EEF2FF',
    borderHex: '#C7D2FE',
    textHex: '#3730A3',
  },
  {
    level: 3,
    shortLabel: 'Proof of Concept',
    title: 'TRL 3 — Analytical & Experimental Proof of Concept',
    description: 'Active R&D initiated including analytical studies and laboratory bench validation.',
    band: 'Concept (1–3)',
    hex: '#2563EB',
    bgHex: '#EFF6FF',
    borderHex: '#BFDBFE',
    textHex: '#1D4ED8',
  },
  {
    level: 4,
    shortLabel: 'Lab Validation',
    title: 'TRL 4 — Component/Breadboard Validated in Laboratory',
    description: 'Basic technological components integrated to establish they work together in lab conditions.',
    band: 'Validation (4–6)',
    hex: '#0284C7',
    bgHex: '#E0F2FE',
    borderHex: '#BAE6FD',
    textHex: '#0369A1',
  },
  {
    level: 5,
    shortLabel: 'Relevant Env. Test',
    title: 'TRL 5 — Component Validated in Relevant Environment',
    description: 'High-fidelity component fidelity integrated with realistic supporting hardware/simulations.',
    band: 'Validation (4–6)',
    hex: '#0D9488',
    bgHex: '#CCFBF1',
    borderHex: '#99F6E4',
    textHex: '#0F766E',
  },
  {
    level: 6,
    shortLabel: 'Relevant Prototype',
    title: 'TRL 6 — System/Subsystem Prototype Demonstrated',
    description: 'Representative engineering prototype tested in high-fidelity or simulated operational environment.',
    band: 'Validation (4–6)',
    hex: '#D97706',
    bgHex: '#FEF3C7',
    borderHex: '#FDE68A',
    textHex: '#B45309',
  },
  {
    level: 7,
    shortLabel: 'Operational Demo',
    title: 'TRL 7 — System Prototype Demonstrated in Operational Environment',
    description: 'Full-scale prototype demonstrated in actual flight, field, or operational environment.',
    band: 'Operational (7–9)',
    hex: '#EA580C',
    bgHex: '#FFEDD5',
    borderHex: '#FED7AA',
    textHex: '#C2410C',
  },
  {
    level: 8,
    shortLabel: 'System Qualified',
    title: 'TRL 8 — Actual System Completed & Qualified',
    description: 'End-item system completed and qualified through formal test and demonstration.',
    band: 'Operational (7–9)',
    hex: '#059669',
    bgHex: '#D1FAE5',
    borderHex: '#A7F3D0',
    textHex: '#047857',
  },
  {
    level: 9,
    shortLabel: 'Proven Operations',
    title: 'TRL 9 — Actual System Proven in Mission Operations',
    description: 'Technology proven through successful mission operations and commercial deployment.',
    band: 'Operational (7–9)',
    hex: '#15803D',
    bgHex: '#DCFCE7',
    borderHex: '#BBF7D0',
    textHex: '#166534',
  },
];

export function getNasaTrlSpec(level: number | undefined): NasaTrlSpec {
  const clamped = Math.min(9, Math.max(1, Math.round(level || 3)));
  return NASA_TRL_LEVELS[clamped - 1] || NASA_TRL_LEVELS[2];
}

export function getConfidenceBand(confidence: number | undefined): {
  label: 'High Confidence' | 'Moderate Confidence' | 'Exploratory';
  percent: number;
  textColor: string;
  barColor: string;
} {
  const pct = Math.min(100, Math.max(0, Math.round(confidence ?? 55)));
  if (pct >= 80) {
    return {
      label: 'High Confidence',
      percent: pct,
      textColor: '#047857',
      barColor: '#059669',
    };
  }
  if (pct >= 60) {
    return {
      label: 'Moderate Confidence',
      percent: pct,
      textColor: '#B45309',
      barColor: '#D97706',
    };
  }
  return {
    label: 'Exploratory',
    percent: pct,
    textColor: '#475569',
    barColor: '#64748B',
  };
}

/**
 * Returns explicit AI-graded TRL & confidence if stored on the document, or a deterministic
 * baseline assessment derived from legal grant status, maturity stage, and claim depth.
 */
export function resolveDocumentTrl(doc: ResearchDocument): {
  level: number;
  label: string;
  confidence: number;
  rationale: string;
  isAiGraded: boolean;
  spec: NasaTrlSpec;
} {
  if (typeof doc.trlLevel === 'number' && doc.trlLevel >= 1 && doc.trlLevel <= 9) {
    const spec = getNasaTrlSpec(doc.trlLevel);
    return {
      level: spec.level,
      label: doc.trlLabel || spec.shortLabel,
      confidence:
        typeof doc.trlConfidence === 'number'
          ? Math.min(100, Math.max(1, Math.round(doc.trlConfidence)))
          : 75,
      rationale:
        doc.trlRationale ||
        `Graded at TRL ${spec.level} (${spec.shortLabel}) from specification and claim evidence.`,
      isAiGraded: true,
      spec,
    };
  }

  // Deterministic baseline when document has not yet run AI TRL grading
  const stage = `${doc.maturityStage} ${doc.status}`.toLowerCase();
  let level = 3;
  let confidence = 54;
  if (/commercial|proven|active|granted/.test(stage)) {
    level = doc.claims.length >= 2 ? 7 : 6;
    confidence = doc.claims.length >= 2 ? 72 : 62;
  } else if (/prototype|lab|bench/.test(stage)) {
    level = 4;
    confidence = 65;
  } else if (/foundational|preprint|published application/.test(stage)) {
    level = 2;
    confidence = 58;
  }
  const spec = getNasaTrlSpec(level);
  return {
    level: spec.level,
    label: spec.shortLabel,
    confidence,
    rationale: `Baseline estimate from ${doc.status || 'record status'} and ${doc.claims.length} parsed claims. Run Auto-Label / Assess TRL for full specification grading.`,
    isAiGraded: false,
    spec,
  };
}
