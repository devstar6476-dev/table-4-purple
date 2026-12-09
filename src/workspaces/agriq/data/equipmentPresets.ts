import { BaselineEquipmentPreset, PatentDossier, SearchGuideConfig } from '../types.ts';

export const EQUIPMENT_PRESETS: BaselineEquipmentPreset[] = [
  {
    id: 'slurry-tanker',
    name: 'Vacuum Slurry Tanker & Splash Plate',
    category: 'Nutrient & Application Equipment',
    typicalUsage:
      'Trailed liquid-manure tanker used for broadcast spreading across arable and grassland fields.',
    currentLimitations: [
      'High ammonia volatilization (up to 70% N loss) and uneven nutrient distribution',
      'Heavy axle loads compact soil structure and reduce infiltration capacity',
      'Fixed broadcast plates face tightening environmental compliance limits',
    ],
    typicalCapexRange: '$35,000 – $58,000',
    defaultArchetype: 'slurry_injector',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Field Proven Operations',
      rationale: 'Standard vacuum slurry tankers with broadcast splash plates are commercially mature and widely deployed globally.',
    },
  },
  {
    id: 'disc-mower',
    name: 'Tractor-Mounted Disc Mower Conditioner',
    category: 'Forage & Harvesting Machinery',
    typicalUsage:
      'PTO-driven rotary cutting and conditioning rig for silage, hay, and forage crops.',
    currentLimitations: [
      'Mechanical bevel-gear cutterbars require oil-bath lubrication and risk impact damage on rocks',
      'High PTO power draw increases tractor fuel consumption in dense crops',
      'Limited real-time obstacle sensing ahead of the cutterbar',
    ],
    typicalCapexRange: '$22,000 – $42,000',
    defaultArchetype: 'slope_harvester',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Field Proven Operations',
      rationale: 'PTO-driven bevel-gear disc mower conditioners are fully commercialized, proven baseline farm implements.',
    },
  },
  {
    id: 'precision-planter',
    name: 'Pneumatic Row-Crop Seed Drill / Planter',
    category: 'Seeding & Planting Systems',
    typicalUsage:
      'Multi-row mechanical/pneumatic metering implement for uniform seed spacing and depth control.',
    currentLimitations: [
      'Static downforce settings cause inconsistent emergence across variable soil zones',
      'Mechanical drive chains create singulation skips at higher travel speeds',
      'Limited real-time residue and furrow-moisture feedback',
    ],
    typicalCapexRange: '$45,000 – $95,000',
    defaultArchetype: 'soil_aerator',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Field Proven Operations',
      rationale: 'Conventional pneumatic and mechanical row-crop planters are commercially proven across global acreage.',
    },
  },
  {
    id: 'utility-tractor',
    name: '110 HP Diesel 4WD Utility Tractor',
    category: 'Prime Movers & Traction',
    typicalUsage:
      'Multi-purpose farm tractor for loader operations, implement haulage, PTO work, and tillage.',
    currentLimitations: [
      'High diesel fuel exposure and complex emissions after-treatment maintenance',
      'Static ballast distribution loses traction efficiency under variable draft loads',
      'Lacks semi-autonomous headland turns or real-time implement load optimization',
    ],
    typicalCapexRange: '$82,000 – $115,000',
    defaultArchetype: 'utility_tractor',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Field Proven Operations',
      rationale: 'Diesel 4WD utility tractors in the 100–120 HP class represent mature, field-proven commercial machinery.',
    },
  },
  {
    id: 'soil-aerator',
    name: 'Slit Tine Pasture & Subsoil Aerator',
    category: 'Tillage & Soil Conditioning',
    typicalUsage:
      'Mechanical slitting and sub-soiling implement designed to relieve compaction and improve root aeration.',
    currentLimitations: [
      'Uniform blade depth smears sub-surface layers when soil moisture is high',
      'High tine wear and shear-bolt breakage in stony soils',
      'No integrated penetrometer feedback for variable-depth operation',
    ],
    typicalCapexRange: '$9,000 – $18,000',
    defaultArchetype: 'soil_aerator',
    baselineTrl: {
      level: 9,
      label: 'TRL 9 — Field Proven Operations',
      rationale: 'Fixed-depth mechanical slit-tine aerators are mature, commercially proven pasture and tillage implements.',
    },
  },
];

export const DEFAULT_SEARCH_GUIDE: SearchGuideConfig = {
  title: 'Agricultural Machinery Breakthrough Monitor',
  equipmentType: 'Vacuum Slurry Tanker & Splash Plate',
  focusAreas: [
    'Precision application & input reduction',
    'Soil compaction reduction',
    'Fuel & energy efficiency',
    'Durability & low-maintenance actuators',
  ],
  minYear: 2022,
  includePatents: true,
  includeAcademicJournals: true,
};

export const STARTER_DOSSIERS: PatentDossier[] = [
  {
    id: 'starter-slurry-injector-ep',
    title: 'A Trailing Shoe for Slurry Application with Exchangeable Wear Element (Samson Agro)',
    patentNumber: 'EP4215033A1',
    sourceType: 'patent',
    baselineEquipment: 'Vacuum Slurry Tanker & Splash Plate',
    abstract:
      'A trailing shoe (10) for slurry application comprising a two-part clamped main body (20: 30I, 30II) forming a lower wear guide (22), an upper arm channel (26) for a leaf-spring support arm (90), and a slide rail (34) gripped by a curved slurry outlet pipe (80). An exchangeable curved wear element (40) engages the soil and is releasably locked inside the wear guide by two through-bolt retainers (60I, 60II) via a closed front recess (42) and an open-ended upper slot (44).',
    sourceUrls: [
      'https://patents.google.com/patent/EP4215033A1/en',
      'https://www.sciencedirect.com/topics/agricultural-and-biological-sciences/slurry-application',
    ],
    trlLevel: 7,
    trlLabel: 'TRL 7 — Operational Prototype Demo',
    trlRationale:
      'Demonstrated as a complete modular trailing-shoe assembly with quick-change wear blade, split clamping body, and hooded slurry outlet pipe ready for field boom deployment.',
    baselineTrlLevel: 9,
    baselineTrlLabel: 'TRL 9 — Field Proven Operations',
    blueprintArchetype: 'slurry_injector',
    blueprintSummary:
      'Eight-part faithful reconstruction of EP4215033A1 Fig. 1 & Fig. 2: hooded curved slurry outlet pipe (80), angled leaf-spring support arm (90), split clamping main body halves (30I & 30II), curved exchangeable soil-engaging wear element (40), and dual releasable bolt retainers (60I & 60II).',
    blueprintData: {
      parts: [
        {
          id: 'wear-element-40',
          name: 'Exchangeable Curved Wear Element (40)',
          subsystem: 'Soil-Engaging Runner',
          geometry: 'curved_runner',
          material: 'anodized_dark',
          position: [0.0, 0.88, 0.0],
          rotation: [0, 0, 0],
          scale: [1.85, 1.85, 1.0],
          explodedOffset: [0, -0.78, 0],
        },
        {
          id: 'main-body-30i',
          name: 'First Main Body Clamp Half (30I)',
          subsystem: 'Split Main Body (20)',
          geometry: 'clamping_cheek',
          material: 'galvanized_iron',
          position: [0.04, 1.02, 0.19],
          rotation: [0, 0, 0],
          scale: [1.75, 1.75, 1.0],
          explodedOffset: [0, 0, 0.78],
        },
        {
          id: 'main-body-30ii',
          name: 'Second Main Body Clamp Half (30II)',
          subsystem: 'Split Main Body (20)',
          geometry: 'clamping_cheek',
          material: 'galvanized_iron',
          position: [0.04, 1.02, -0.19],
          rotation: [0, 0, 0],
          scale: [1.75, 1.75, 1.0],
          explodedOffset: [0, 0, -0.78],
        },
        {
          id: 'slurry-outlet-pipe-80',
          name: 'Hooded Curved Slurry Outlet Pipe (80)',
          subsystem: 'Slurry Discharge Duct',
          geometry: 'curved_hood_nozzle',
          material: 'matte_rubber',
          position: [-0.18, 1.66, 0.0],
          rotation: [0, 0, 0],
          scale: [1.85, 1.85, 1.32],
          explodedOffset: [-0.12, 0.92, 0],
        },
        {
          id: 'hose-collar-clamp',
          name: 'Inlet Hose Collar Flange',
          subsystem: 'Slurry Discharge Duct',
          geometry: 'cylinder',
          material: 'brushed_steel',
          position: [0.68, 2.34, 0.0],
          rotation: [0, 0, 1.04],
          scale: [0.56, 0.14, 0.56],
          explodedOffset: [0.22, 1.18, 0],
        },
        {
          id: 'support-arm-90',
          name: 'Tapered Leaf-Spring Support Arm (90)',
          subsystem: 'Boom Mounting Interface',
          geometry: 'leaf_spring_arm',
          material: 'brushed_steel',
          position: [1.14, 2.02, 0.0],
          rotation: [0, 0, 0.78],
          scale: [2.45, 1.0, 1.15],
          explodedOffset: [0.85, 0.85, 0],
        },
        {
          id: 'retainer-60i',
          name: 'Front Retainer Bolt & Nut (60I)',
          subsystem: 'Releasable Fasteners (24I)',
          geometry: 'fastener_bolt',
          material: 'hydraulic_brass',
          position: [-0.46, 0.96, 0.0],
          rotation: [0, 0, 0],
          scale: [0.34, 0.34, 0.74],
          explodedOffset: [0, 0, 1.35],
        },
        {
          id: 'retainer-60ii',
          name: 'Upper Retainer Bolt & Nut (60II)',
          subsystem: 'Releasable Fasteners (24II)',
          geometry: 'fastener_bolt',
          material: 'hydraulic_brass',
          position: [0.76, 1.62, 0.0],
          rotation: [0, 0, 0],
          scale: [0.34, 0.34, 0.74],
          explodedOffset: [0, 0, 1.35],
        },
      ],
      annotations: [
        {
          id: 'ann-1',
          pinNumber: 1,
          partId: 'wear-element-40',
          claimRef: 'Claim 1 & 7 (Fig. 1–2)',
          title: 'Exchangeable Curved Wear Element (40)',
          description:
            'Hardened curved soil-engaging runner seated in wear guide (22), with a closed front bolt recess (42) and open-ended upper slot (44) so worn blades swap rapidly without replacing the full shoe.',
          practicalFieldImpact:
            'Cuts replacement time by ~30 seconds per shoe across 60–96 shoe booms (~48 min saved per changeout) and lets operators swap blade profiles for local soil conditions.',
          anchor: [-0.35, 0.38, 0.14],
        },
        {
          id: 'ann-2',
          pinNumber: 2,
          partId: 'main-body-30i',
          claimRef: 'Claim 4 & 5 (Fig. 2)',
          title: 'Two-Part Clamped Main Body (30I & 30II)',
          description:
            'Mirrored cast cheek plates clamped together to define the lower wear guide (22), internal arm-channel narrowing protrusions (32), and upper slide rail (34).',
          practicalFieldImpact:
            'Protects the structural carrier from soil abrasion so only the inexpensive lower wear runner is consumed in field use.',
          anchor: [0.06, 1.02, 0.30],
        },
        {
          id: 'ann-3',
          pinNumber: 3,
          partId: 'slurry-outlet-pipe-80',
          claimRef: 'Claim 6 (Fig. 1–2)',
          title: 'Curved Hooded Slurry Outlet Pipe (80)',
          description:
            'Molded curved discharge hood gripping slide (34) on the main body to channel liquid slurry directly into the parted soil slot behind the runner.',
          practicalFieldImpact:
            'Deposits manure cleanly below the crop canopy to curb ammonia volatilization while remaining intact when swapping wear blades.',
          anchor: [-0.32, 1.88, 0.16],
        },
        {
          id: 'ann-4',
          pinNumber: 4,
          partId: 'retainer-60i',
          claimRef: 'Claim 1 & 2 (Fig. 1–2)',
          title: 'Releasable Bolt Retainers (60I & 60II)',
          description:
            'Through-bolts and nuts inserted via common apertures (24I, 24II) clamping both body halves and friction-locking the wear element inside the wear guide.',
          practicalFieldImpact:
            'Releasing just the lower retainer and loosening the upper bolt allows fast wrench-only blade removal without disassembling the hose or support arm.',
          anchor: [-0.46, 0.96, 0.34],
        },
        {
          id: 'ann-5',
          pinNumber: 5,
          partId: 'support-arm-90',
          claimRef: 'Claim 3 & 5 (Fig. 1–2)',
          title: 'Leaf-Spring Support Arm (90) & Arm Channel (26)',
          description:
            'Tapered flat spring steel arm inserted into arm channel (26) and retained by local narrowing protrusions (32) to apply steady downward contour pressure.',
          practicalFieldImpact:
            'Maintains ground-following tension across uneven fields while simplifying initial boom assembly.',
          anchor: [1.32, 2.20, 0.10],
        },
      ],
    },
    strategicData: {
      overallVerdict:
        'High-value practical wear-part innovation for contractors running 40–96+ trailing-shoe booms; low retrofit friction and immediate maintenance-hour savings.',
      readinessLevel: 'TRL 7 — Operational Prototype Demo',
      baselineComparisonSummary:
        'Upgrades fixed one-piece trailing shoes and broadcast splash plates with a modular split-body shoe whose soil-contact runner swaps in seconds.',
      benefits: [
        {
          title: 'Environmental & Ammonia Compliance',
          detail:
            'Meets tightening precision-spreading standards while generating automated field-by-field nutrient logs.',
          metricEstimate: '-58% to -64% NH3 loss',
        },
        {
          title: 'Synthetic Fertilizer Displacement',
          detail:
            'Higher nitrogen retention directly offsets synthetic ammonium nitrate purchases across forage and arable rotations.',
          metricEstimate: '$55–$85/ha/yr saved',
        },
        {
          title: 'Reduced Soil Compaction',
          detail:
            'Pneumatic boom weight transfer plus wide flotation tyres preserve soil porosity and crop yield.',
          metricEstimate: '+8% spring DM yield',
        },
      ],
      cons: [
        {
          title: 'Increased Rear Overhang Mass',
          detail:
            'Additional 850 kg boom mass behind the tanker axle can lighten tractor drawbar load during steep climbs.',
          metricEstimate: '+850 kg rear mass',
        },
        {
          title: 'Optical Window Fouling & Calibration Drift',
          detail:
            'Inline NIR sapphire lens requires pressurized wash cycles and periodic calibration against lab assays.',
          metricEstimate: 'Monthly recalibration',
        },
      ],
      obstructions: [
        {
          category: 'IP & Licensing',
          severity: 'Moderate',
          title: 'Active European & International Patent Coverage',
          detail:
            'Core NIR closed-loop valve modulation claims are active; retrofit manufacturers require cross-licensing or an alternative ultrasonic flow-meter workaround.',
          mitigation: 'License regional sub-assembly rights or pair a non-patented trailing shoe with lab calibration curves.',
        },
        {
          category: 'CAPEX & Supply Lead',
          severity: 'High',
          title: 'High Upfront Retrofit Cost for Smaller Farms',
          detail:
            'Complete NIR + trailing-shoe package adds $30k–$40k, challenging solo-farm payback timelines.',
          mitigation: 'Target shared machinery cooperatives and contract operators using agricultural modernization grants.',
        },
        {
          category: 'Operational & Field Fit',
          severity: 'Moderate',
          title: 'Transport Width & Gate Clearance',
          detail:
            'Wide 7.5 m booms must fold strictly within 2.55 m transport width for narrow farm lanes and gateways.',
          mitigation: 'Specify 6.0 m vertical-fold chassis geometry with breakaway spring-loaded outer wings.',
        },
      ],
      competitorThreats: [
        {
          competitorOrRegion: 'European Precision Application OEMs (Joskin, SlurryKat, Samson)',
          urgency: 'High',
          adoptionStatus: 'Commercializing integrated NIR + dribble-bar units across dealer networks',
          strategicImpact:
            'Early contractor adopters win multi-year spreading contracts by offering verifiable nutrient-audit reports.',
        },
        {
          competitorOrRegion: 'Regional Agricultural Contracting Rings',
          urgency: 'Moderate',
          adoptionStatus: 'Piloting telemetry-equipped tankers for precision agronomy packages',
          strategicImpact:
            'Tech-enabled contractors can capture premium margin over conventional broadcast operators.',
        },
      ],
      geopoliticalRisks: [
        {
          domain: 'NIR Optical & Micro-Spectrometer Supply',
          severity: 'High',
          exposureRegion: 'East Asia / European Photonics Supply Chain',
          riskSummary:
            'InGaAs photodiode arrays used in 900–1700 nm agricultural NIR sensors face dual-use export scrutiny and long semiconductor lead times.',
          contingency: 'Dual-source MEMS spectrometer modules or maintain 6-month buffer inventory for fleet maintenance.',
        },
        {
          domain: 'Cross-Border Machinery & Telemetry Divergence',
          severity: 'Moderate',
          exposureRegion: 'EU / UK / North America Standards Borders',
          riskSummary:
            'Diverging hydraulic brake safety and radio-telemetry rules can delay imported continental boom assemblies at customs.',
          contingency: 'Use modular regional fabrication partners for final chassis welding and certification.',
        },
      ],
    },
    status: 'active',
    isStarterBenchmark: true,
  },
  {
    id: 'starter-slope-harvester-gb',
    title: 'Electric Disc Mower Deck with Individual Brushless Cutter Drives & Active Stability Control',
    patentNumber: 'JP2020528275A',
    sourceType: 'patent',
    baselineEquipment: 'Tractor-Mounted Disc Mower Conditioner',
    abstract:
      'Combines individual electric disc cutter drive units with balanced frame suspension and obstacle-protection actuation to eliminate oil-bath spur gearbeds, lower PTO power draw, and protect cutting heads from stone impact.',
    sourceUrls: [
      'https://patents.google.com/patent/JP2020528275A/en',
      'https://www.sciencedirect.com/journal/biosystems-engineering',
    ],
    trlLevel: 5,
    trlLabel: 'TRL 5 — Breadboard Realistic Simulation',
    trlRationale:
      'Electric individual cutter pod architecture and stability control are validated at engineering testbed/breadboard level prior to ruggedized commercial farm trials.',
    baselineTrlLevel: 9,
    baselineTrlLabel: 'TRL 9 — Field Proven Operations',
    blueprintArchetype: 'slope_harvester',
    blueprintSummary:
      'Active-stabilized mowing deck with sliding ballast frame, twin 48V electric cutter pods, hydraulic three-point mast, and forward LiDAR obstacle bar.',
    blueprintData: {
      parts: [
        {
          id: 'hitch-mast',
          name: 'Three-Point Active Leveling Mast',
          subsystem: 'Tractor Interface',
          geometry: 'chassis_box',
          material: 'galvanized_iron',
          position: [0, 0.9, -0.9],
          rotation: [0, 0, 0],
          scale: [0.85, 1.15, 0.35],
          explodedOffset: [0, 0.5, -0.7],
        },
        {
          id: 'ballast-rail',
          name: 'IMU Sliding Counterweight Actuator',
          subsystem: 'Lateral Stability',
          geometry: 'hydraulic_arm',
          material: 'hydraulic_brass',
          position: [0, 1.1, -0.45],
          rotation: [0, 0, Math.PI / 2],
          scale: [0.22, 1.8, 0.22],
          explodedOffset: [0, 0.85, -0.2],
        },
        {
          id: 'cutter-hood',
          name: 'Reinforced Composite Mower Hood',
          subsystem: 'Debris Containment',
          geometry: 'chassis_box',
          material: 'painted_cobalt',
          position: [0, 0.62, 0.35],
          rotation: [0, 0, 0],
          scale: [2.7, 0.28, 1.1],
          explodedOffset: [0, 0.7, 0.2],
        },
        {
          id: 'lidar-bar',
          name: 'Forward Solid-State LiDAR Stone Scanner',
          subsystem: 'Obstacle Avoidance',
          geometry: 'sensor_pod',
          material: 'optical_glass',
          position: [0, 0.92, 0.95],
          rotation: [0, 0, 0],
          scale: [1.4, 0.18, 0.22],
          explodedOffset: [0, 0.8, 0.85],
        },
        {
          id: 'electric-pod-l',
          name: '48V Brushless Cutter Drive Pod (Left)',
          subsystem: 'Electric Propulsion',
          geometry: 'cylinder',
          material: 'brushed_steel',
          position: [-0.8, 0.32, 0.35],
          rotation: [0, 0, 0],
          scale: [0.55, 0.25, 0.55],
          explodedOffset: [-0.6, -0.2, 0.2],
        },
        {
          id: 'electric-pod-r',
          name: '48V Brushless Cutter Drive Pod (Right)',
          subsystem: 'Electric Propulsion',
          geometry: 'cylinder',
          material: 'brushed_steel',
          position: [0.8, 0.32, 0.35],
          rotation: [0, 0, 0],
          scale: [0.55, 0.25, 0.55],
          explodedOffset: [0.6, -0.2, 0.2],
        },
        {
          id: 'skid-blades',
          name: 'Quick-Lift Segmented Cutting Blades',
          subsystem: 'Ground Interface',
          geometry: 'tine_blade',
          material: 'anodized_dark',
          position: [0, 0.16, 0.35],
          rotation: [0, 0, 0],
          scale: [2.5, 0.12, 0.75],
          explodedOffset: [0, -0.45, 0.3],
        },
      ],
      annotations: [
        {
          id: 'ann-s1',
          pinNumber: 1,
          partId: 'ballast-rail',
          claimRef: 'Claim 1',
          title: 'Closed-Loop IMU Counterweight Shuttle',
          description:
            'Shifts 240 kg laterally when chassis roll exceeds 10°, balancing tyre traction on uneven ground.',
          practicalFieldImpact:
            'Improves operator safety and cut uniformity across undulating and terraced fields.',
          anchor: [0.35, 1.25, -0.45],
        },
        {
          id: 'ann-s2',
          pinNumber: 2,
          partId: 'lidar-bar',
          claimRef: 'Claim 3',
          title: 'Multi-Return Canopy-Penetrating LiDAR',
          description:
            'Distinguishes dense forage canopy from protruding stones or debris 2.5 m ahead of the cutterbar.',
          practicalFieldImpact:
            'Prevents catastrophic gearbed fractures and costly downtime in stony fields.',
          anchor: [0, 1.05, 0.98],
        },
        {
          id: 'ann-s3',
          pinNumber: 3,
          partId: 'electric-pod-l',
          claimRef: 'Claim 5',
          title: 'Direct-Drive 48V Hub Motors (No Oil Bed)',
          description:
            'Eliminates oil-filled spur-gear cutterbars, removing lubricant leak risk and reducing driveline drag.',
          practicalFieldImpact:
            'Zero gear-oil spill liability near waterways and lower seasonal servicing overhead.',
          anchor: [-0.85, 0.48, 0.35],
        },
      ],
    },
    strategicData: {
      overallVerdict:
        'Promising medium-term R&D target; high sensor cost requires ruggedized sealing before wide commercial deployment.',
      readinessLevel: 'TRL 5 — Prototype Field Validation',
      baselineComparisonSummary:
        'Replaces mechanical PTO bevel-gear mowers with stabilized 48V electric pods and active obstacle avoidance.',
      benefits: [
        {
          title: 'Major Stability & Safety Margin Gain',
          detail: 'Active ballast shifting improves lateral stability margin by 18%–24% on uneven terrain.',
          metricEstimate: '+22% stability margin',
        },
        {
          title: 'Zero Cutterbar Oil Contamination',
          detail: 'Eliminating the oil-bath cutter bed prevents $4k+ repair bills and hydraulic/gear oil leaks.',
          metricEstimate: '0 L cutter oil',
        },
      ],
      cons: [
        {
          title: 'LiDAR Occlusion in Heavy Mist & Lodged Crops',
          detail: 'Dense lodged grass and heavy rain can trigger false-positive blade lifts.',
          metricEstimate: '8–12% false lift rate',
        },
      ],
      obstructions: [
        {
          category: 'CAPEX & Supply Lead',
          severity: 'High',
          title: '48V Tractor Generator Compatibility',
          detail: 'Most existing 2015–2023 utility tractors lack standardized AEF high-voltage 48V/700V implement power ports.',
          mitigation: 'Include a PTO-driven compact 48V alternator pack on the hitch mast.',
        },
        {
          category: 'IP & Licensing',
          severity: 'Low',
          title: 'Pending Patent Application Window',
          detail: 'Patent is at A-publication stage; Freedom-to-Operate clearance remains open for co-development.',
          mitigation: 'Engage university agri-robotics partners for early joint-licensing.',
        },
      ],
      competitorThreats: [
        {
          competitorOrRegion: 'Global Forage Equipment OEMs (Pöttinger, Krone, Kuhn)',
          urgency: 'High',
          adoptionStatus: 'Integrating active telemetry and electrified drives into commercial mower lines',
          strategicImpact: 'Major OEMs could bundle similar safety packages into dealer networks within 18 months.',
        },
      ],
      geopoliticalRisks: [
        {
          domain: 'Neodymium Permanent Magnets & LiDAR ASICs',
          severity: 'Critical',
          exposureRegion: 'Rare-Earth Processing & Semiconductor Fab Chokepoints',
          riskSummary:
            'High-torque 48V hub motors rely on NdFeB rare-earth magnets subject to export-quota volatility and price spikes.',
          contingency: 'Evaluate switched-reluctance or ferrite-assisted motor topologies to eliminate heavy rare-earth exposure.',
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
      'Break the workflow into specialized prompts rather than one monolithic prompt. Each stage enforces grounding, structural constraints, and engineering rigor.',
    items: [
      {
        label: 'Stage 1 — Equipment Search Guide Generator',
        detail:
          'Translates any generic farming machine into targeted engineering improvement criteria (energy efficiency, soil protection, precision input control, autonomous sensing, actuator durability).',
        promptTemplate: `Role: Principal Agricultural R&D Engineer.
Task: Search recent patent filings (EPO, UKIPO, USPTO, WIPO) and peer-reviewed agricultural engineering journals (2022–present) for breakthroughs improving: {{BASELINE_EQUIPMENT}}.
Engineering Focus Priorities: {{FOCUS_AREAS}}.
Output Requirements:
1. Return ONLY verifiable patents/DOIs surfaced via live Search Grounding with real source URLs.
2. Explain specifically how each innovation improves efficiency, durability, or operating economics over the baseline tool.`,
      },
      {
        label: 'Stage 2 — Patent Figure to Parametric 3D Blueprint & Annotations',
        detail:
          'Maps patent images and claim text into a discrete 3D mechanical assembly (parts, materials, exploded vectors, and 3D pin anchors) tied to numbered patent claims.',
        promptTemplate: `Role: CAD & Mechanical Systems Architect.
Input: Patent figure image (attached) + Patent claim/abstract text: {{PATENT_TEXT}}.
Task: Decompose the mechanism into 6–10 distinct 3D sub-assemblies and 4–6 clickable 3D annotation pins.
Rules:
- Every annotation MUST cite a specific claim or figure callout from the input; never invent unseen components.
- Assign each part a physical material finish, spatial bounding coordinate, and exploded-view offset vector.
- Include a "practicalFieldImpact" note explaining real-world maintenance, reliability, or operating impact.`,
      },
      {
        label: 'Stage 3 — Comparative Assessment, FTO Obstructions & Geopolitical Risk',
        detail:
          'Evaluates benefits, cons, IP/regulatory obstructions, competitor adoption urgency, and critical-mineral/export-control geopolitical risks.',
        promptTemplate: `Role: AgriTech Competitive Intelligence & Geopolitical Risk Analyst.
Compare: "{{PATENT_TITLE}}" against baseline equipment: "{{BASELINE_EQUIPMENT}}".
Produce a structured Strategic Matrix covering:
1. Operational Benefits & Engineering Cons (with concrete metric ranges where supported).
2. Acquisition Obstructions across 4 axes: IP/Licensing (FTO), Regulatory & Standards, Operational/Field Fit, and CAPEX Payback.
3. Competitor Threats: Which OEMs or regional operators already hold or are piloting equivalent tech?
4. Geopolitical Risks: Expose dependencies on rare-earth magnets, photonics/chips, hydraulic valves, or trade-border divergence, with actionable contingencies.`,
      },
    ],
  },
  guardrails: {
    id: 'guardrails',
    title: 'Mandatory Guardrails & Verification Gates',
    summary:
      'High-stakes patent, FTO, and geopolitical assessments require strict anti-hallucination and legal boundaries.',
    items: [
      {
        label: '1. Live Grounding Over Parametric Recall',
        detail:
          'Never invent patent numbers (e.g., EP/GB/US IDs) or journal DOIs from memory. Always bind discovery queries to Google Search Grounding and surface clickable grounding URLs directly in the UI.',
      },
      {
        label: '2. Freedom-to-Operate (FTO) Legal Disclaimer',
        detail:
          'Present IP and licensing findings strictly as R&D triage signals, never formal legal clearance. Flag regional patent designation boundaries.',
      },
      {
        label: '3. Multimodal Fidelity Gate on 3D Annotations',
        detail:
          'When generating 3D parts and annotations from an uploaded patent drawing, label inferred sub-assemblies clearly vs. explicitly claimed structures so engineers do not mistake visual synthesis for CAD tolerances.',
      },
      {
        label: '4. No Unverified Score Inflation',
        detail:
          'Replace arbitrary "95/100 Innovation Scores" with explicit Technology Readiness Levels (TRL 1–9), severity bands (Low / Moderate / High / Critical), and cited trade-offs.',
      },
      {
        label: '5. Server-Side Secret Isolation & Input Bounds',
        detail:
          'Keep Gemini API keys strictly on the Express backend proxy; validate uploaded image MIME types/sizes and enforce Firestore schema limits on saved dossiers.',
      },
    ],
  },
  uxAndFunctionality: {
    id: 'ux',
    title: 'User Functionality & Interface Architecture',
    summary:
      'Designed around a Technical R&D Blueprint Lab aesthetic—crisp white surfaces, steel hairlines, cobalt action focal points, and zero decorative clutter.',
    items: [
      {
        label: 'Universal Equipment Search Workbench',
        detail:
          'Type any generic agricultural machine (combine harvesters, seed drills, orchard sprayers, tractors, balers) paired with tunable engineering priority toggles—with zero mandatory location or terrain fields.',
      },
      {
        label: 'Unobstructed Three.js 3D Blueprint Viewport',
        detail:
          'Full-height 3D inspection canvas with smooth damped OrbitControls, exploded-view slider, Blueprint Wireframe vs. Studio PBR Metal switch, and a collapsible bottom control dock.',
      },
      {
        label: 'Bidirectional 3D Pin & Claim Inspector',
        detail:
          'Clicking a numbered 3D pin in the viewport highlights the exact mechanical sub-part and scrolls to its claim explanation; clicking a list row highlights the corresponding 3D component.',
      },
      {
        label: 'Multimodal Patent Figure Upload',
        detail:
          'Drop in a PNG/JPG patent diagram or paste patent claims to synthesize a custom annotated 3D model and comparative geopolitical dossier in one step.',
      },
    ],
  },
  roadmap: {
    id: 'roadmap',
    title: 'Step-by-Step Hackathon Execution Roadmap',
    summary:
      'A repeatable 5-phase sequence for shipping an end-to-end AgriTech intelligence prototype within hackathon time constraints.',
    items: [
      {
        label: 'Step 1 — Define Equipment Baselines & Risk Taxonomy (Hours 0–2)',
        detail:
          'Establish representative agricultural equipment presets alongside free-text support and a standardized 5-pillar strategic evaluation schema.',
      },
      {
        label: 'Step 2 — Wire Grounded Patent & Journal Discovery (Hours 2–5)',
        detail:
          'Build the server-side Gemini + Google Search Grounding endpoint to retrieve real patents/papers and extract verifiable source URLs.',
      },
      {
        label: 'Step 3 — Build Parametric Three.js Blueprint Renderer (Hours 5–10)',
        detail:
          'Implement the composite multi-part Three.js assembly engine, exploded-view damping, wireframe mode, and raycasted 3D-to-HTML annotation pins.',
      },
      {
        label: 'Step 4 — Connect Multimodal Analysis & Strategic Matrix (Hours 10–15)',
        detail:
          'Accept patent image uploads + text to output both the 3D assembly JSON and the competitive/geopolitical risk matrix, backed by Firestore persistence.',
      },
      {
        label: 'Step 5 — Guardrail Audit & Judge Demo Polish (Hours 15–18)',
        detail:
          'Verify citation links, test software-WebGL fallback rendering, check WCAG contrast, and rehearse the 3-minute patent-to-3D-risk pitch.',
      },
    ],
  },
};
