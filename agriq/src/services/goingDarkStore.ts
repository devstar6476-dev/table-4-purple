import { GoingDarkTarget } from '../types.ts';

const STORAGE_KEY = 'spaceq_going_dark_watchlist_v1';

export const STARTER_GOING_DARK_TARGETS: GoingDarkTarget[] = [
  {
    id: 'starter-gd-1',
    entityName: 'Hypersonic Rotating Detonation Propulsion Group',
    entityType: 'lab',
    domainFocus: 'Continuous rotating detonation rocket engines & high-heat-flux copper-alloy liners',
    region: 'Global / Dual-Use',
    status: 'Going Dark',
    goingDarkScore: 86,
    signalType: 'Affiliation / Defense Move',
    lastOpenPublicationYear: '2024',
    silenceMonthsEstimate: 20,
    summary:
      'After publishing 7–9 open AIAA and Journal of Propulsion and Power papers per year on annular rotating detonation wave stability and injector face cooling, open academic output abruptly halted while restricted patent filings and defense-adjacent grants rose.',
    likelyReason:
      'Lead propulsion investigators likely transitioned into a classified defense/hypersonic test program or spun out a venture-backed stealth launch propulsion company under export-control embargo.',
    recommendedAction:
      'Monitor PCT/WIPO and USPTO patent publications 18 months post-priority date, track test-stand permits, and cross-check co-author affiliation changes.',
    timeline: [
      { year: 2021, papers: 7, patents: 0 },
      { year: 2022, papers: 9, patents: 1 },
      { year: 2023, papers: 8, patents: 2 },
      { year: 2024, papers: 2, patents: 5 },
      { year: 2025, papers: 0, patents: 7 },
      { year: 2026, papers: 0, patents: 5 },
    ],
    evidence: [
      {
        title: 'Example benchmark pattern — run a live scan to pull verified sources',
        year: '2024',
        sourceType: 'journal',
        url: '',
        takeaway:
          'Demonstrates the classic "publication cliff + patent/defense surge" signature in propulsion R&D. Enter any real rocket scientist, university propulsion lab, or aerospace company above for a live grounded OSINT scan.',
      },
    ],
    checkedAt: new Date().toISOString(),
    isStarterExample: true,
  },
  {
    id: 'starter-gd-2',
    entityName: 'TU Delft Space Engineering & Propulsion Lab',
    entityType: 'lab',
    domainFocus: 'Green monopropellants, micro-thrusters & reusable launch vehicle aerodynamics',
    region: 'Netherlands / ESA',
    status: 'Normal',
    goingDarkScore: 15,
    signalType: 'Active Open Publishing',
    lastOpenPublicationYear: '2026',
    silenceMonthsEstimate: 1,
    summary:
      'Consistent open academic publishing cadence across Acta Astronautica, AIAA SciTech, and ESA symposiums alongside publicly documented student and consortium launch tests.',
    likelyReason:
      'Publicly funded European aerospace university lab operating under open-science dissemination mandates.',
    recommendedAction:
      'Keep on passive watch for spinout announcements or sudden drops in specific high-Isp propulsion co-authors.',
    timeline: [
      { year: 2021, papers: 12, patents: 1 },
      { year: 2022, papers: 14, patents: 1 },
      { year: 2023, papers: 15, patents: 2 },
      { year: 2024, papers: 16, patents: 1 },
      { year: 2025, papers: 15, patents: 2 },
      { year: 2026, papers: 13, patents: 1 },
    ],
    evidence: [
      {
        title: 'Example baseline — click Re-scan to verify live publication & patent cadence',
        year: '2026',
        sourceType: 'journal',
        url: '',
        takeaway: 'Healthy baseline control group showing steady open aerospace academic output.',
      },
    ],
    checkedAt: new Date().toISOString(),
    isStarterExample: true,
  },
];

export function loadGoingDarkWatchlist(): GoingDarkTarget[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return STARTER_GOING_DARK_TARGETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return STARTER_GOING_DARK_TARGETS;
    }
    return parsed as GoingDarkTarget[];
  } catch {
    return STARTER_GOING_DARK_TARGETS;
  }
}

export function saveGoingDarkWatchlist(targets: GoingDarkTarget[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(targets.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}
