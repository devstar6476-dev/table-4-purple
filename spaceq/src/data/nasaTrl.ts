export const NASA_TRL_REFERENCE_URL =
  'https://www.nasa.gov/directorates/somd/space-communications-navigation-program/technology-readiness-levels/';

export interface NasaTrlDefinition {
  level: number;
  shortTitle: string;
  summary: string;
}

export const NASA_TRL_DEFINITIONS: NasaTrlDefinition[] = [
  {
    level: 1,
    shortTitle: 'Basic Principles Observed',
    summary: 'Scientific research is beginning and translated into future R&D.',
  },
  {
    level: 2,
    shortTitle: 'Technology Concept Formulated',
    summary: 'Basic principles studied and practical applications formulated without experimental proof.',
  },
  {
    level: 3,
    shortTitle: 'Experimental Proof of Concept',
    summary: 'Active analytical and laboratory studies validate viability with a proof-of-concept model.',
  },
  {
    level: 4,
    shortTitle: 'Component Lab Validation',
    summary: 'Multiple component pieces are integrated and tested together in a laboratory setting.',
  },
  {
    level: 5,
    shortTitle: 'Breadboard Realistic Simulation',
    summary: 'Breadboard system undergoes rigorous testing in near-realistic simulated environments.',
  },
  {
    level: 6,
    shortTitle: 'Functional Prototype Model',
    summary: 'Fully functional prototype or representational model demonstrated in a relevant environment.',
  },
  {
    level: 7,
    shortTitle: 'Operational Prototype Demo',
    summary: 'Working prototype demonstrated in an operational target environment.',
  },
  {
    level: 8,
    shortTitle: 'System Qualified & Ready',
    summary: 'Actual system completed, qualified, and ready for integration into commercial workflows.',
  },
  {
    level: 9,
    shortTitle: 'Field Proven Operations',
    summary: 'Actual system proven through successful commercial or operational deployment.',
  },
];

export function clampTrlLevel(value: unknown, fallback = 5): number {
  const num = typeof value === 'number' ? Math.round(value) : Number(value);
  if (Number.isFinite(num) && num >= 1 && num <= 9) {
    return Math.round(num);
  }
  return fallback;
}

export function parseTrlFromText(raw?: string | null, fallback = 5): number {
  if (!raw) return fallback;
  const match = raw.match(/TRL\s*([1-9])/i);
  return match?.[1] ? Number(match[1]) : fallback;
}

export function getNasaTrlDefinition(level?: number): NasaTrlDefinition {
  const clamped = clampTrlLevel(level, 5);
  return NASA_TRL_DEFINITIONS[clamped - 1] ?? NASA_TRL_DEFINITIONS[4];
}
