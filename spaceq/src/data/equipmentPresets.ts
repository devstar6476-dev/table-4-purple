import { BaselineEquipmentPreset, PatentDossier, SearchGuideConfig } from '../types.ts';

export const EQUIPMENT_PRESETS: BaselineEquipmentPreset[] = [
  {
    id: 'gas-generator-engine',
    name: 'Liquid Bipropellant Gas-Generator Rocket Engine',
    category: 'Liquid Rocket Propulsion',
    typicalUsage:
      'Open-cycle RP-1/LOX or Methalox booster engine driving turbopumps via fuel-rich preburner exhaust dumped overboard.',
    currentLimitations: [
      'Lower specific impulse (Isp) due to unrecovered gas-generator exhaust mass flow',
      'Coking and soot buildup in RP-1 cooling channels limits rapid booster reuse',
      'High parts count in welded regenerative nozzle manifolds increases manufacturing lead time',
    ],
    typicalCapexRange: '$1.2M – $4.5M / engine',
    defaultArchetype: 'slurry_injector',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Flight Proven Operations',
      rationale:
        'Open-cycle liquid gas-generator rocket engines are flight-proven commercial launch workhorses.',
    },
  },
  {
    id: 'methalox-ffsc',
    name: 'Full-Flow Staged Combustion Methalox Engine',
    category: 'High-Pressure Closed-Cycle Propulsion',
    typicalUsage:
      'Dual-preburner (fuel-rich and oxygen-rich) closed-cycle cryogenic engine for heavy-lift reusable launch vehicles.',
    currentLimitations: [
      'Extreme oxidizer-rich preburner temperatures demand exotic superalloys',
      'Complex dual-turbopump startup synchronization and cavitation risk',
      'High chamber pressure (>300 bar) induces intense thermal-fatigue cycles on regenerative liners',
    ],
    typicalCapexRange: '$2.5M – $8.0M / engine',
    defaultArchetype: 'utility_tractor',
    baselineTrl: {
      level: 8,
      label: 'TRL 8 — Flight Qualified System',
      rationale:
        'Full-flow staged combustion methalox engines have completed integrated orbital flight tests and active hot-fire qualification.',
    },
  },
  {
    id: 'solid-rocket-booster',
    name: 'Segmented Solid Rocket Booster & Gimbal Nozzle',
    category: 'Solid Propulsion & Tactical Boosters',
    typicalUsage:
      'High-thrust solid propellant motor with flex-seal thrust vector control (TVC) for heavy-lift assist and tactical launch.',
    currentLimitations: [
      'Cannot be throttled or shut down cleanly once ignited',
      'Non-reusable ablative nozzle throat erosion limits burn-profile precision',
      'Perchlorate exhaust plumes create environmental and acoustic constraints',
    ],
    typicalCapexRange: '$4.0M – $18.0M / booster',
    defaultArchetype: 'slope_harvester',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Flight Proven Operations',
      rationale:
        'Segmented solid rocket motors with gimbaled nozzles are mature, widely deployed launch and defense boosters.',
    },
  },
  {
    id: 'reusable-tps',
    name: 'Ceramic Tile Reusable Thermal Protection System (TPS)',
    category: 'Reentry & Hypersonic Structures',
    typicalUsage:
      'Silica/carbon-ceramic heat shield tiles protecting orbital spacecraft and upper stages during atmospheric reentry.',
    currentLimitations: [
      'Tile cracking, waterproofing degradation, and adhesive debonding require heavy turnaround inspection',
      'Gap heating between adjacent tiles risks burn-through under hypersonic plasma loads',
      'High areal mass penalty reduces payload-to-orbit mass fraction',
    ],
    typicalCapexRange: '$3.0M – $15.0M / vehicle',
    defaultArchetype: 'soil_aerator',
    baselineTrl: {
      level: 8,
      label: 'TRL 8 — Flight Qualified System',
      rationale:
        'Reusable ceramic tile heat shields are flight-qualified on orbital vehicles though rapid zero-refurbishment turnaround remains challenging.',
    },
  },
  {
    id: 'hall-thruster',
    name: 'Xenon Hall-Effect Ion Propulsion Thruster',
    category: 'In-Space Electric Propulsion',
    typicalUsage:
      'Magnetically confined plasma thruster for satellite orbit raising, station-keeping, and deep-space cargo.',
    currentLimitations: [
      'Xenon propellant scarcity and extreme price volatility constrain mega-constellation scaling',
      'Discharge channel wall erosion limits thruster operational lifetime',
      'Low thrust-to-power ratio requires months-long spiral orbit transfers',
    ],
    typicalCapexRange: '$350K – $1.5M / unit',
    defaultArchetype: 'sheep_handler',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Flight Proven Operations',
      rationale:
        'Hall-effect thrusters are flight-proven across thousands of commercial and government spacecraft.',
    },
  },
];

export const DEFAULT_SEARCH_GUIDE: SearchGuideConfig = {
  title: 'Rocket Propulsion & Aerospace Breakthrough Monitor',
  equipmentType: 'Liquid Bipropellant Gas-Generator Rocket Engine',
  focusAreas: [
    'Specific impulse (Isp) & thrust-to-weight',
    'Rotating detonation & pressure-gain combustion',
    'Regenerative cooling & additive-manufactured nozzles',
    'Rapid booster reusability & thermal protection',
  ],
  minYear: 2022,
  includePatents: true,
  includeAcademicJournals: true,
};

export const STARTER_DOSSIERS: PatentDossier[] = [
  {
    id: 'starter-rdre-nozzle-us',
    title: 'Additively Manufactured Annular Rotating Detonation Rocket Engine with Regenerative Micro-Channel Liner',
    patentNumber: 'US11795895B2',
    sourceType: 'patent',
    baselineEquipment: 'Liquid Bipropellant Gas-Generator Rocket Engine',
    abstract:
      'An annular rotating detonation rocket engine (RDRE) combustion chamber monolithically printed in a copper-chromium-niobium (GRCop-42) alloy with conformal regenerative micro-channels, a dual-manifold impinging propellant injector ring, an optical detonation-wave sensor array, and a truncated aerospike expansion nozzle achieving pressure-gain combustion with reduced turbopump pressure requirements.',
    sourceUrls: [
      'https://patents.google.com/patent/US11795895B2/en',
      'https://ntrs.nasa.gov/',
    ],
    trlLevel: 6,
    trlLabel: 'TRL 6 — System Prototype Demo',
    trlRationale:
      'Long-duration hot-fire test stand demonstrations (>250 seconds) validated additive copper-alloy RDRE chambers at flight-relevant thrust levels.',
    baselineTrlLevel: 9,
    baselineTrlLabel: 'TRL 9 — Flight Proven Operations',
    blueprintArchetype: 'slurry_injector',
    blueprintSummary:
      'Six-assembly 3D CAD reconstruction of an annular Rotating Detonation Rocket Engine: propellant manifold ring, impinging injector dome, regeneratively cooled GRCop-42 annular detonation chamber, high-frequency optical/pressure sensor pods, gimbal actuator mounts, and contoured expansion nozzle.',
    blueprintData: {
      parts: [
        {
          id: 'nozzle-bell',
          name: 'Contoured Expansion Nozzle',
          subsystem: 'Supersonic Expansion',
          geometry: 'cone_funnel',
          material: 'anodized_dark',
          position: [0, 0.75, 0],
          rotation: [Math.PI, 0, 0],
          scale: [1.35, 1.45, 1.35],
          explodedOffset: [0, -0.75, 0],
        },
        {
          id: 'annular-chamber',
          name: 'GRCop-42 Annular Detonation Chamber',
          subsystem: 'Pressure-Gain Combustor',
          geometry: 'tank_drum',
          material: 'hydraulic_brass',
          position: [0, 1.75, 0],
          rotation: [0, 0, 0],
          scale: [0.95, 1.15, 0.95],
          explodedOffset: [0, 0.15, 0],
        },
        {
          id: 'injector-manifold',
          name: 'Dual-Propellant Impinging Injector Ring',
          subsystem: 'Propellant Injection',
          geometry: 'cylinder',
          material: 'brushed_steel',
          position: [0, 2.45, 0],
          rotation: [0, 0, 0],
          scale: [1.1, 0.35, 1.1],
          explodedOffset: [0, 0.75, 0],
        },
        {
          id: 'regen-feed-line',
          name: 'Cryogenic Regenerative Feed Manifold',
          subsystem: 'Thermal Management',
          geometry: 'manifold_tube',
          material: 'painted_cobalt',
          position: [0.75, 1.65, 0],
          rotation: [0, 0, 0.18],
          scale: [0.22, 1.2, 0.22],
          explodedOffset: [0.65, 0.1, 0],
        },
        {
          id: 'tvc-actuator',
          name: 'Electro-Mechanical TVC Gimbal Actuator',
          subsystem: 'Thrust Vector Control',
          geometry: 'hydraulic_arm',
          material: 'galvanized_iron',
          position: [-0.82, 1.85, 0.35],
          rotation: [0, 0, -0.32],
          scale: [0.24, 1.1, 0.24],
          explodedOffset: [-0.75, 0.25, 0.3],
        },
        {
          id: 'wave-sensor-pod',
          name: 'High-Frequency Detonation Wave Sensor Pod',
          subsystem: 'Combustion Telemetry',
          geometry: 'sensor_pod',
          material: 'optical_glass',
          position: [0, 1.85, 0.68],
          rotation: [0, 0, 0],
          scale: [0.32, 0.28, 0.32],
          explodedOffset: [0, 0.2, 0.75],
        },
      ],
      annotations: [
        {
          id: 'ann-1',
          pinNumber: 1,
          partId: 'annular-chamber',
          claimRef: 'Claim 1',
          title: 'Pressure-Gain Annular Detonation Channel',
          description:
            'Sustains continuous supersonic detonation waves around the annular channel, increasing effective chamber pressure without higher turbopump discharge pressure.',
          practicalFieldImpact:
            'Delivers 8–15% theoretical Isp gain and up to 25% shorter combustion chamber length compared to deflagration engines.',
          anchor: [0.45, 1.75, 0.45],
        },
        {
          id: 'ann-2',
          pinNumber: 2,
          partId: 'regen-feed-line',
          claimRef: 'Claim 4',
          title: 'Conformal Micro-Channel Regenerative Cooling',
          description:
            'Laser powder-bed fusion (LPBF) GRCop-42 walls integrate sub-millimeter fuel cooling channels directly into the throat and annulus.',
          practicalFieldImpact:
            'Survives intense transient detonation heat fluxes (>80 MW/m²) for multi-flight reusability.',
          anchor: [0.75, 1.65, 0.15],
        },
        {
          id: 'ann-3',
          pinNumber: 3,
          partId: 'injector-manifold',
          claimRef: 'Claim 7',
          title: 'Anti-Backflow Impinging Injector Face',
          description:
            'High-stiffness micro-orifice injector plate prevents detonation shockwaves from propagating upstream into cryogenic propellant feed lines.',
          practicalFieldImpact:
            'Eliminates catastrophic feed-system coupling and enables deep throttling for propulsive landing.',
          anchor: [0, 2.45, 0.55],
        },
        {
          id: 'ann-4',
          pinNumber: 4,
          partId: 'wave-sensor-pod',
          claimRef: 'Claim 11',
          title: 'Closed-Loop Detonation Wave Telemetry',
          description:
            'High-kHz optical and piezoelectric sensors monitor wave speed and mode stability in real time.',
          practicalFieldImpact:
            'Allows autonomous flight computers to modulate mixture ratio before acoustic instability occurs.',
          anchor: [0, 1.85, 0.85],
        },
      ],
    },
    strategicData: {
      overallVerdict:
        'High-impact propulsion architecture with strong dual-use orbital and hypersonic acceleration potential; monitor additive copper-alloy supply chains and flight-demo transitions.',
      readinessLevel: 'TRL 6 — Long-Duration Hot-Fire Validated',
      baselineComparisonSummary:
        'Compared to conventional gas-generator engines, an additive RDRE cuts chamber mass and turbopump complexity while boosting thermodynamic efficiency.',
      benefits: [
        {
          title: 'Pressure-Gain Specific Impulse Boost',
          detail: 'Supersonic detonation combustion extracts more work per kilogram of propellant than constant-pressure deflagration.',
          metricEstimate: '+8% to +15% Isp',
        },
        {
          title: 'Monolithic 3D-Printed Part Consolidation',
          detail: 'Replaces hundreds of brazed manifold and injector components with a single GRCop-42 print.',
          metricEstimate: '-60% part count',
        },
      ],
      cons: [
        {
          title: 'Extreme Acoustic & Thermal-Fatigue Loading',
          detail: 'Kilohertz detonation shocks stress injector faces and cooling channels far harder than steady flames.',
          metricEstimate: 'High cyclic fatigue',
        },
      ],
      obstructions: [
        {
          category: 'Regulatory & Standards',
          severity: 'Critical',
          title: 'ITAR / Export-Control Classification',
          detail: 'High-thrust detonation propulsion and GRCop-42 powder-bed parameters fall under strict dual-use export regimes.',
          mitigation: 'Track open university publications early before commercial or defense export restrictions lock down data.',
        },
        {
          category: 'CAPEX & Supply Lead',
          severity: 'High',
          title: 'Large-Format Copper LPBF Printer Bottleneck',
          detail: 'Specialized multi-laser copper-alloy additive printers have 9–14 month procurement lead times.',
          mitigation: 'Pre-qualify contract additive aerospace foundries across allied territories.',
        },
      ],
      competitorThreats: [
        {
          competitorOrRegion: 'US & Allied NewSpace / Defense Primes',
          urgency: 'High',
          adoptionStatus: 'Active multi-minute hot-fire test stands; orbital upper-stage demos planned',
          strategicImpact: 'Could enable compact, high-delta-V upper stages and responsive tactical launch.',
        },
        {
          competitorOrRegion: 'East Asian State Propulsion Institutes',
          urgency: 'High',
          adoptionStatus: 'Rapid growth in journal publications followed by selective patenting',
          strategicImpact: 'Strong indicators of parallel hypersonic and orbital RDRE test campaigns.',
        },
      ],
      geopoliticalRisks: [
        {
          domain: 'Specialty Superalloy & Copper-Niobium Powders',
          severity: 'High',
          exposureRegion: 'Global Rare Metal Refining',
          riskSummary: 'Concentration in niobium and ultra-pure atomized alloy powders creates propulsion manufacturing chokepoints.',
          contingency: 'Diversify alloy feedstock suppliers and qualify alternative copper-zirconium compositions.',
        },
      ],
    },
    status: 'active',
    isStarterBenchmark: true,
  },
];

export interface PlaybookSection {
  id: string;
  title: string;
  summary: string;
  items: {
    label: string;
    detail: string;
    promptTemplate?: string;
  }[];
}

export const HACKATHON_PLAYBOOK: {
  prompts: PlaybookSection;
  guardrails: PlaybookSection;
  uxAndFunctionality: PlaybookSection;
  roadmap: PlaybookSection;
} = {
  prompts: {
    id: 'prompts',
    title: 'Optimal Multi-Stage Prompt Architecture',
    summary:
      'Break the rocket science OSINT workflow into specialized prompts rather than one monolithic prompt. Each stage enforces grounding, NASA TRL calibration, and engineering rigor.',
    items: [
      {
        label: 'Stage 1 — Aerospace Search Guide Generator',
        detail:
          'Translates any baseline rocket or propulsion system into targeted improvement criteria (Isp, thrust-to-weight, regenerative cooling, reusability, autonomous GNC).',
        promptTemplate: `Role: Principal Aerospace Propulsion & OSINT Engineer.
Task: Search recent patent filings (EPO, USPTO, WIPO, CNIPA, UKIPO) and peer-reviewed aerospace journals (2022–present) for breakthroughs improving: {{BASELINE_EQUIPMENT}}.
Engineering Focus Priorities: {{FOCUS_AREAS}}.
Output Requirements:
1. Return ONLY verifiable patents/DOIs surfaced via live Search Grounding with real source URLs.
2. Score each innovation on the NASA TRL (1–9) scale and explain its dual-use or orbital capability jump.`,
      },
      {
        label: 'Stage 2 — Patent Figure to Parametric 3D Blueprint & Annotations',
        detail:
          'Maps rocket patent images and claim text into a discrete 3D mechanical assembly (parts, materials, exploded vectors, and 3D pin anchors) tied to numbered patent claims.',
        promptTemplate: `Role: Aerospace CAD & Propulsion Systems Architect.
Input: Patent figure image (attached) + Patent claim/abstract text: {{PATENT_TEXT}}.
Task: Decompose the propulsion or flight-hardware mechanism into 6–10 distinct 3D sub-assemblies and 4–6 clickable 3D annotation pins.`,
      },
    ],
  },
  guardrails: {
    id: 'guardrails',
    title: 'Grounding & OSINT Guardrails',
    summary:
      'Prevent hallucinated patent numbers, fabricated URLs, and unverified Going Dark accusations.',
    items: [
      {
        label: 'Verified URLs Only',
        detail:
          'Every discovery candidate, Going Dark evidence item, and Intel Brief breakthrough only accepts URLs returned directly by Google Search grounding chunks.',
      },
      {
        label: 'Auditable 4-Stage Agent Trace',
        detail:
          'The Intel Brief agent logs each stage, tool used, and execution duration so human analysts can audit how conclusions were reached.',
      },
    ],
  },
  uxAndFunctionality: {
    id: 'ux',
    title: 'SpaceQ Core Capabilities',
    summary:
      'End-to-end rocket science intelligence from discovery to executive reporting.',
    items: [
      {
        label: 'Going Dark Signal Radar',
        detail:
          'Tracks propulsion researchers and university labs for abrupt drops in open academic publishing paired with patent or defense shifts.',
      },
      {
        label: 'Executive OSINT Intel Briefs',
        detail:
          'Runs a 4-stage autonomous sweep and exports a structured Markdown report for human analysts.',
      },
    ],
  },
  roadmap: {
    id: 'roadmap',
    title: 'Deployment & Next Steps',
    summary:
      'Move SpaceQ from local workstation to an always-on Cloud Run intelligence service.',
    items: [
      {
        label: 'Cloud Run + Secret Manager',
        detail:
          'Containerize SpaceQ on Cloud Run with GEMINI_API_KEY stored securely in Google Cloud Secret Manager.',
      },
      {
        label: 'Scheduled Weekly Watchlist Sweeps',
        detail:
          'Automate weekly Going Dark and Intel Brief runs via Cloud Scheduler so analysts wake up to fresh alerts.',
      },
    ],
  },
};
