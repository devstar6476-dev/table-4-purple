import type { Portfolio, ResearchDocument, WidgetDefinition, WidgetId } from '../types';

export const DASHBOARD_WIDGETS: WidgetDefinition[] = [
  {
    id: 'timeline',
    title: 'Trend & Technology Timeline',
    description: 'Chronological patent filing velocity, academic publication curves, and AI trajectory synthesis.',
    defaultWide: true,
  },
  {
    id: 'autoLabels',
    title: 'Automated Patent Metadata & NASA TRL Matrix',
    description: 'Automated patent metadata labels (jurisdiction, CPC, claim type, subsystem), NASA TRL 1–9 grading, and editable taxonomy tags.',
    defaultWide: true,
  },
  {
    id: 'wordCloud',
    title: 'Patent Terminology Word Cloud',
    description: 'Interactive weighted TF term and technical phrase cloud across patent claims, abstracts, and automated metadata labels.',
    defaultWide: true,
  },
  {
    id: 'summaries',
    title: 'Document Summaries & Claim Tree',
    description: 'Four-part technical synthesis, independent/dependent claims, and researcher annotations.',
    defaultWide: false,
  },
  {
    id: 'diagrams',
    title: 'Patent Diagrams & 3D Volume Renderer',
    description: 'Interactive patent figure viewer with line-art contrast, numeral callouts, and 3D volume render.',
    defaultWide: false,
  },
  {
    id: 'analyst',
    title: 'Portfolio Research Analyst',
    description: 'Citation-grounded Q&A across all agricultural equipment patents and journal papers.',
    defaultWide: true,
  },
];

export const DEFAULT_WIDGET_ORDER: WidgetId[] = [
  'wordCloud',
  'autoLabels',
  'timeline',
  'diagrams',
  'summaries',
  'analyst',
];

export const DEFAULT_WIDE_WIDGETS: WidgetId[] = [
  'wordCloud',
  'autoLabels',
  'timeline',
  'analyst',
];

export const SAMPLE_PORTFOLIO: Portfolio = {
  id: 'sample_ag_equipment',
  ownerId: 'guest',
  title: 'Agricultural Equipment & Precision Machinery',
  description:
    'Focused agricultural machinery prior art portfolio combining patents.google.com filings (CPC A01B, A01C, A01D, A01F) and peer-reviewed agricultural engineering literature.',
  domainFocus: 'Agricultural Equipment & Field Machinery',
  widgetOrder: DEFAULT_WIDGET_ORDER,
  hiddenWidgets: [],
  wideWidgets: DEFAULT_WIDE_WIDGETS,
};

export const ROCKET_PORTFOLIO: Portfolio = {
  id: 'sample_space_rockets',
  ownerId: 'guest',
  title: 'Space Rockets & Launch Propulsion',
  description:
    'Aerospace launch vehicle, aerospike upper stage, thrust augmentation nozzle, and vertical landing patents retrieved from patents.google.com (CPC B64G, F02K).',
  domainFocus: 'Space Launch Vehicles & Rocket Propulsion',
  widgetOrder: ['autoLabels', 'wordCloud', 'diagrams', 'summaries', 'timeline', 'analyst'],
  hiddenWidgets: [],
  wideWidgets: ['autoLabels', 'wordCloud', 'diagrams', 'timeline', 'analyst'],
};

export const ROCKET_DOCUMENTS: ResearchDocument[] = [
  {
    id: 'doc_us11933249b2',
    portfolioId: 'sample_space_rockets',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US11933249B2',
    sourceUrl: 'https://patents.google.com/patent/US11933249B2/en',
    title: 'Reusable upper stage rocket with aerospike engine',
    abstract:
      'Systems and methods for a fully reusable upper stage for a multi-stage launch vehicle are provided. The reusable upper stage uses an aerospike engine for main propulsion and for vertical landing. A heat shield can include a plurality of scarfed nozzles embedded radially around a semi-spherical surface of the heat shield, wherein inboard surfaces of the plurality of scarfed nozzles collectively define an aerospike contour. The heat shield can be actively cooled to dissipate heat encountered during reentry of the upper stage.',
    publicationDate: '2024-03-19',
    filingDate: '2022-07-08',
    status: 'Granted Patent',
    creators: ['James R. French', 'Roger Eugene Ramsey', 'Adam Wuerl'],
    organizations: ['Blue Origin LLC', 'Blue Origin Manufacturing LLC'],
    classifications: ['F02K9/00', 'F02K9/42', 'F02K9/60', 'B64G1/00'],
    claims: [
      '1. A reusable upper stage for a multi-stage launch vehicle, the upper stage comprising: a rocket body extending from a forward end to an aft end and defining a longitudinal axis; a heat shield at the aft end of the rocket body, the heat shield configured to spherically cap the aft end of the rocket body and dissipate heat encountered upon reentry of the upper stage into the atmosphere, the heat shield comprising: a plurality of scarfed nozzles arranged radially around the longitudinal axis of the rocket body, wherein at least an inboard portion of each scarfed nozzle defines at least a portion of an aerospike contour; and an aerospike engine located at the aft end of the rocket body, the aerospike engine comprising: at least one powerpack configured to pump propellant at high pressure to a plurality of thruster modules, wherein at least a portion of each thruster module is inset into a respective scarfed nozzle.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/dd/5e/eb/e401a910833812/US11933249-20240319-D00000.png',
      'https://patentimages.storage.googleapis.com/a6/6b/f3/9a357487bf7c23/US11933249-20240319-D00001.png',
      'https://patentimages.storage.googleapis.com/95/17/f1/0e66a1c15f7554/US11933249-20240319-D00002.png',
      'https://patentimages.storage.googleapis.com/a7/d4/c0/dfb146c9509b1a/US11933249-20240319-D00003.png',
    ],
    citedIds: ['US3112612A', 'US3131537A', 'US3314609A', 'US5201832A'],
    labels: ['Aerospike Engine', 'Reusable Upper Stage', 'Actively Cooled Heat Shield', 'Scarfed Thrusters'],
    domainCategory: 'Rocket Propulsion & Reentry',
    maturityStage: 'Prototype / Lab',
    summaryProblem:
      'Conventional bell-nozzle upper stages cannot survive orbital atmospheric reentry without heavy detachable heat shields and lose efficiency across wide altitude pressure regimes.',
    summaryMechanism:
      'Integrates radially arrayed scarfed thruster nozzles directly into an actively cooled semi-spherical aft heat shield so inboard walls form an altitude-compensating aerospike plug contour.',
    summaryClaims:
      'Claim 1 covers the longitudinal rocket body, spherical aft heat shield, radially inset scarfed nozzles forming the aerospike contour, and high-pressure powerpack feed.',
    summaryLimitations:
      'Active regenerative thermal protection across embedded scarfed nozzles adds plumbing mass and complex transient thermal management during orbital reentry.',
    figureCaptions: [],
    notes: 'Selected for 2D-to-3D aerospike upper-stage volumetric and CAD reconstruction.',
    trlLevel: 4,
    trlLabel: 'Lab Validation',
    trlConfidence: 78,
    trlRationale:
      'Granted 2024 patent details complete mechanical subsystem architecture without cited orbital flight telemetry, placing readiness at component/subsystem lab validation.',
    postalAddress: 'Kent, WA, USA',
    postalAddressSource: 'Field (73) Assignee (US11933249B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Blue Origin, LLC', address: 'Kent, WA, USA' },
      { role: 'Inventor', entity: 'James R. French', address: 'Laguna Woods, CA, USA' },
      { role: 'Inventor', entity: 'Roger Eugene Ramsey', address: 'Seattle, WA, USA' },
      { role: 'Inventor', entity: 'Adam Wuerl', address: 'Seattle, WA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Aerospike Upper Stage',
      'Thermal: Active Cooled Shield',
      'Application: Orbital Reentry',
      'Nozzle: Radial Scarfed Array',
    ],
  },
  {
    id: 'doc_us8678321b2',
    portfolioId: 'sample_space_rockets',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US8678321B2',
    sourceUrl: 'https://patents.google.com/patent/US8678321B2/en',
    title: 'Sea landing of space launch vehicles and associated systems and methods',
    abstract:
      'Launch vehicle systems and methods for landing and recovering a booster stage and/or other portions thereof on a platform at sea or on another body of water are disclosed. A reusable space launch vehicle launches nose-first over water, separates the upper stage, reorients tail-first during atmospheric reentry using bidirectional aerodynamic control surfaces, restarts its rocket engines, and executes a vertical powered landing on a sea-going landing platform.',
    publicationDate: '2014-03-25',
    filingDate: '2010-06-14',
    status: 'Granted Patent',
    creators: ['Jeffrey P. Bezos', 'Gary Lai', 'Sean R. Findlay'],
    organizations: ['Blue Origin LLC', 'Blue Origin Manufacturing LLC'],
    classifications: ['B64G1/00', 'B64G1/22', 'B64G1/62', 'B63B35/00'],
    claims: [
      '1. A method for operating a space launch vehicle, comprising: launching the space launch vehicle from earth in a nose-first orientation while igniting one or more rocket engines; reorienting the space launch vehicle to a tail-first orientation after launch; positioning a landing structure in a body of water; and vertically landing the space launch vehicle on the landing structure while providing thrust.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/46/f3/2e/afc453203d70d5/US08678321-20140325-D00001.png',
      'https://patentimages.storage.googleapis.com/a8/b4/1e/298f8179577a4e/US08678321-20140325-D00000.png',
      'https://patentimages.storage.googleapis.com/4f/18/29/cd910ea6e47a90/US08678321-20140325-D00002.png',
    ],
    citedIds: ['US2464827A', 'US2807429A', 'US2870599A', 'US3210025A'],
    labels: ['Vertical Booster Recovery', 'Sea Landing Platform', 'Tail-First Reentry', 'Launch Vehicle'],
    domainCategory: 'Launch Vehicle Recovery',
    maturityStage: 'Commercialized',
    summaryProblem:
      'Expending first-stage orbital boosters downrange in the ocean prevents reuse and drives launch cost per kilogram.',
    summaryMechanism:
      'Executes post-MECO booster flip, guided aerodynamic descent, relight retro-propulsion, and vertical touchdown onto an autonomous sea-going vessel broadcasting real-time position.',
    summaryClaims:
      'Independent Claim 1 protects nose-first orbital ascent, tail-first reorientation, ocean landing platform positioning, and propulsive vertical touchdown.',
    summaryLimitations:
      'Sea-state pitch/heave motion and downrange crosswinds impose tight touchdown envelope tolerances.',
    figureCaptions: [],
    notes: '',
    trlLevel: 9,
    trlLabel: 'Proven Operations',
    trlConfidence: 91,
    trlRationale:
      'Propulsive vertical booster recovery at sea is routinely proven in orbital launch operations across commercial launch fleets.',
    postalAddress: 'Kent, WA, USA',
    postalAddressSource: 'Field (73) Assignee (US8678321B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Blue Origin, LLC', address: 'Kent, WA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Propulsive Landing',
      'Application: Sea Platform Recovery',
      'Flight Regime: Tail-First Descent',
      'Architecture: Reusable First Stage',
    ],
  },
  {
    id: 'doc_us10822122b2',
    portfolioId: 'sample_space_rockets',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US10822122B2',
    sourceUrl: 'https://patents.google.com/patent/US10822122B2/en',
    title: 'Vertical landing systems for space vehicles and associated methods',
    abstract:
      'Methods and systems for vertically landing space vehicles are described herein. A reusable space vehicle lands in a vertical, nose-up orientation by engaging a system of tensioned arrestment cables suspended from an elevated framework during a controlled descent, releasably detaching temporary cable restraints as the rocket hull passes through the capture opening.',
    publicationDate: '2020-11-03',
    filingDate: '2017-12-27',
    status: 'Granted Patent',
    creators: ['Douglas Lewis Grose', 'Sean Robert Findlay', 'John Michael Sanders'],
    organizations: ['Blue Origin LLC', 'Blue Origin Manufacturing LLC'],
    classifications: ['B64G5/00', 'B64G1/00', 'B64G1/22'],
    claims: [
      '1. A space vehicle system comprising: a landing pad; a plurality of cables arranged above the landing pad defining an opening; a cable support structure mounted to the landing pad; a plurality of temporary restraints releasably holding medial cable portions; and a space vehicle having an engagement device configured to catch at least one cable during vertical descent.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/85/ac/67/1cb28ff7be8839/US10822122-20201103-D00000.png',
      'https://patentimages.storage.googleapis.com/ba/c5/a9/12d18e50ff31f7/US10822122-20201103-D00001.png',
      'https://patentimages.storage.googleapis.com/8a/64/d8/a33021a528f088/US10822122-20201103-D00002.png',
    ],
    citedIds: ['US2342773A', 'US2464827A', 'US2668026A'],
    labels: ['Booster Catch System', 'Cable Arrestment Tower', 'Vertical Landing', 'Launch Infrastructure'],
    domainCategory: 'Launch Infrastructure & Catch',
    maturityStage: 'Prototype / Lab',
    summaryProblem:
      'Deployable rocket landing legs add heavy dry-mass penalties to orbital stages and can suffer uneven pad impact loads.',
    summaryMechanism:
      'Suspends releasable energy-absorbing capture cables above a landing pad to snag upper-stage engagement lugs during vertical descent, eliminating onboard landing legs.',
    summaryClaims:
      'Claim 1 defines the elevated cable tower, breakaway medial cable restraints, and vehicle-mounted catch lugs.',
    summaryLimitations:
      'High-precision terminal guidance alignment is required to thread the booster fuselage cleanly within the suspended cable window.',
    figureCaptions: [],
    notes: '',
    trlLevel: 6,
    trlLabel: 'Relevant Prototype',
    trlConfidence: 74,
    trlRationale:
      'Full-scale structural tower and mechanical catch mechanisms are integrated in ground recovery architecture but lack flight-qualified operational data in the text.',
    postalAddress: 'Kent, WA, USA',
    postalAddressSource: 'Field (73) Assignee (US10822122B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Blue Origin, LLC', address: 'Kent, WA, USA' },
      { role: 'Inventor', entity: 'Douglas Lewis Grose', address: 'Auburn, WA, USA' },
      { role: 'Inventor', entity: 'Sean Robert Findlay', address: 'Mercer Island, WA, USA' },
      { role: 'Inventor', entity: 'John Michael Sanders', address: 'Sammamish, WA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Cable Catch Tower',
      'Mechanism: Breakaway Restraints',
      'Application: Legless Booster Landing',
      'Architecture: Ground Recovery Rig',
    ],
  },
  {
    id: 'doc_us11649073b2',
    portfolioId: 'sample_space_rockets',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US11649073B2',
    sourceUrl: 'https://patents.google.com/patent/US11649073B2/en',
    title: 'Control surfaces for use with high speed vehicles, and associated systems and methods',
    abstract:
      'Vehicles with bidirectional aerodynamic control surfaces toward an aft portion of a rocket are disclosed, operable to control attitude during both nose-first ascent and tail-first atmospheric descent for vertical landing while shifting the center of pressure above the center of gravity during reentry.',
    publicationDate: '2023-05-16',
    filingDate: '2019-12-26',
    status: 'Granted Patent',
    creators: ['Mark Featherstone', 'Frederick W. Boelitz', 'Roger E. Ramsey', 'David M. Biggs'],
    organizations: ['Blue Origin LLC', 'Blue Origin Manufacturing LLC'],
    classifications: ['B64G1/00', 'B64G1/22', 'B64G1/62'],
    claims: [
      '1. An aerospace system comprising: a space launch vehicle having upper and lower ends and rocket nozzles toward the lower end; configured to shift a center of pressure from below center of gravity during ascent to above center of gravity during tail-first descent via movable upper-end aerodynamic control surfaces.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/62/be/03/9de558e0132a0a/US11649073-20230516-D00000.png',
      'https://patentimages.storage.googleapis.com/57/17/2e/3c7ad6df7c39ca/US11649073-20230516-D00001.png',
      'https://patentimages.storage.googleapis.com/64/53/dc/071c4bf9da1fe2/US11649073-20230516-D00002.png',
    ],
    citedIds: ['US2342773A', 'US2464827A', 'US2475597A'],
    labels: ['Aerodynamic Fins', 'Center of Pressure', 'Reentry Control', 'Launch Vehicle'],
    domainCategory: 'Flight Control & Aerodynamics',
    maturityStage: 'Commercialized',
    summaryProblem:
      'Reusable rocket boosters transition between subsonic/supersonic nose-first ascent and high-Mach tail-first descent, reversing stability requirements.',
    summaryMechanism:
      'Articulates forward drag/control surfaces to shift aerodynamic center of pressure relative to center of gravity while aft fins stabilize bidirectional flight.',
    summaryClaims:
      'Claim 1 covers active center-of-pressure relocation between nose-first liftoff and tail-first atmospheric deceleration.',
    summaryLimitations:
      'Hypersonic thermal loads on deployed forward strakes require titanium or thermal-barrier structural alloys.',
    figureCaptions: [],
    notes: '',
    trlLevel: 8,
    trlLabel: 'System Qualified',
    trlConfidence: 87,
    trlRationale:
      'Bidirectional aerodynamic fin stabilization and center-of-pressure trim laws are flight-qualified on suborbital and orbital vertical-landing boosters.',
    postalAddress: 'Kent, WA, USA',
    postalAddressSource: 'Field (73) Assignee (US11649073B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Blue Origin, LLC', address: 'Kent, WA, USA' },
      { role: 'Inventor', entity: 'Mark Featherstone', address: 'Issaquah, WA, USA' },
      { role: 'Inventor', entity: 'Frederick W. Boelitz', address: 'Sammamish, WA, USA' },
      { role: 'Inventor', entity: 'Roger E. Ramsey', address: 'Renton, WA, USA' },
      { role: 'Inventor', entity: 'David M. Biggs', address: 'Kent, WA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Bidirectional Control Fins',
      'Mechanism: Center-of-Pressure Shift',
      'Flight Regime: Supersonic Reentry',
      'Application: Attitude Stabilization',
    ],
  },
  {
    id: 'doc_us6568171b2',
    portfolioId: 'sample_space_rockets',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US6568171B2',
    sourceUrl: 'https://patents.google.com/patent/US6568171B2/en',
    title: 'Rocket vehicle thrust augmentation within divergent section of nozzle',
    abstract:
      'Augmentation of thrust achieved by a supersonic rocket nozzle of continuous curvature is achieved by causing secondary combustion inside an annular region of the divergent section of the nozzle via circumferentially arranged liquid fuel and oxidizer injectors, preventing overexpansion flow separation at sea-level liftoff.',
    publicationDate: '2003-05-27',
    filingDate: '2001-07-05',
    status: 'Granted Patent',
    creators: ['Melvin J. Bulman'],
    organizations: ['Aerojet General Corp', 'Aerojet Rocketdyne Inc'],
    classifications: ['F02K1/00', 'F02K1/28', 'F02K1/30'],
    claims: [
      '1. A rocket propulsion system comprising: a supersonic rocket nozzle defined by a convergent section, a throat, and a supersonic divergent section; and circumferential liquid fuel and oxidizer injectors producing annular secondary combustion within the divergent section to maintain wall pressure at low altitudes.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/32/c8/50/22d981b0744701/US06568171-20030527-D00000.png',
      'https://patentimages.storage.googleapis.com/3a/d1/91/d0ac4cbb7bfe5f/US06568171-20030527-D00001.png',
      'https://patentimages.storage.googleapis.com/b2/5d/50/1fe358915bc3b5/US06568171-20030527-D00002.png',
    ],
    citedIds: ['US2939275A', 'US2952123A', 'US2981059A'],
    labels: ['Rocket Nozzle', 'Thrust Augmentation', 'Secondary Combustion', 'Overexpansion Control'],
    domainCategory: 'Liquid Rocket Propulsion',
    maturityStage: 'Prototype / Lab',
    summaryProblem:
      'High-expansion-ratio vacuum bell nozzles suffer destructive flow separation and side loads when operated at sea-level atmospheric pressure during liftoff.',
    summaryMechanism:
      'Injects secondary fuel and oxidizer tangentially along the inner divergent nozzle wall to raise local static pressure during sea-level ascent, eliminating shock separation.',
    summaryClaims:
      'Claim 1 defines the continuous-contour supersonic bell nozzle paired with opposing circumferential propellant injectors in the divergent bell.',
    summaryLimitations:
      'Adds secondary propellant feed manifolds and film-cooling thermal design constraints along the high-area-ratio skirt.',
    figureCaptions: [],
    notes: '',
    trlLevel: 5,
    trlLabel: 'Relevant Env. Test',
    trlConfidence: 81,
    trlRationale:
      'Nozzle thrust augmentation and secondary wall-injection physics are validated in hot-fire altitude simulation rigs prior to orbital flight qualification.',
    postalAddress: 'Sacramento, CA, USA',
    postalAddressSource: 'Field (73) Assignee (US6568171B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Aerojet-General Corporation', address: 'Sacramento, CA, USA' },
      { role: 'Inventor', entity: 'Melvin J. Bulman', address: 'Folsom, CA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Divergent Bell Nozzle',
      'Mechanism: Secondary Wall Combustion',
      'Application: Sea-Level Liftoff',
      'Propellant: Liquid Bipropellant',
    ],
  },
];

export const SAMPLE_DOCUMENTS: ResearchDocument[] = [
  {
    id: 'doc_us10617056b2',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US10617056B2',
    sourceUrl: 'https://patents.google.com/patent/US10617056B2/en',
    title: 'Air seed meter disc with flow directing pockets',
    abstract:
      'A seed metering system, for use on a row crop planter, selects individual seeds from a seed reservoir and dispenses the seeds singularly at a controlled rate. A direct drive seed metering system includes a seed disc having a plurality of suction apertures with a recessed pocket adjacent to an aperture. The recessed pockets act to agitate seeds in the seed reservoir and to direct seed flow towards the suction apertures for reliable singulation at high planting speeds.',
    publicationDate: '2020-04-14',
    filingDate: '2018-03-22',
    status: 'Granted Patent',
    creators: ['Matthew J. Wilhelmi', 'Kale J. Brockmann'],
    organizations: ['Kinze Manufacturing, Inc.', 'Iowa State Research Network'],
    classifications: ['A01C7/00', 'A01C7/04', 'A01C7/08', 'A01C7/12'],
    claims: [
      '1. A seed disc for use with an air seed meter of an agricultural implement, comprising: a cylindrical structure including a plurality of seed apertures arranged in a radial array a distance from the axis of the cylindrical structure; said plurality of seed apertures positioned adjacent recessed flow-directing pockets configured to agitate and guide individual seeds toward each aperture under vacuum pressure.',
      '2. The seed disc of claim 1, wherein each recessed pocket includes an asymmetric ramp contour trailing the rotational direction of the seed disc to reduce double-seed pickup.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/9c/97/31/158284c672c0bd/US10617056-20200414-D00000.png',
      'https://patentimages.storage.googleapis.com/c3/55/d4/6e17f0cd9a3f2a/US10617056-20200414-D00001.png',
      'https://patentimages.storage.googleapis.com/fd/12/43/942f2f2c47e395/US10617056-20200414-D00002.png',
      'https://patentimages.storage.googleapis.com/0e/60/3e/4dc2ac6711c252/US10617056-20200414-D00003.png',
    ],
    citedIds: ['US4047638A', 'EP0046709A1', 'US5058766A'],
    labels: ['Row-Crop Planter', 'Air Seed Meter', 'Seed Singulation', 'Vacuum Disc'],
    domainCategory: 'Planting & Seeding Equipment',
    maturityStage: 'Commercialized',
    summaryProblem:
      'High-speed row-crop planters experience seed skips and doubles when flat vacuum discs fail to agitate irregular seed shapes inside the meter reservoir.',
    summaryMechanism:
      'Integrates sculpted recessed flow-directing pockets adjacent to radial vacuum apertures on the rotating seed disc to funnel and singulate seeds cleanly.',
    summaryClaims:
      'Claim 1 covers a cylindrical air seed meter disc with a radial array of vacuum apertures paired with flow-directing recessed pockets; dependent claims define pocket ramp geometry.',
    summaryLimitations:
      'Vacuum seal wear and varying seed coat treatments still require periodic adjustment of differential air pressure across crop types.',
    figureCaptions: [],
    notes: 'Live figures attached from patents.google.com — ready for 3D volume reconstruction.',
    postalAddress: 'Williamsburg, IA, USA',
    postalAddressSource: 'Field (73) Assignee (US10617056B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Kinze Manufacturing, Inc.', address: 'Williamsburg, IA, USA' },
      { role: 'Inventor', entity: 'Matthew J. Wilhelmi', address: 'Parnell, IA, USA' },
      { role: 'Inventor', entity: 'Kale J. Brockmann', address: 'Walcott, IA, USA' },
    ],
    metadataLabels: [
      'Subsystem: Vacuum Seed Meter',
      'Mechanism: Flow-Directing Pockets',
      'Application: High-Speed Planter',
    ],
  },
  {
    id: 'doc_us10806081b2',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US10806081B2',
    sourceUrl: 'https://patents.google.com/patent/US10806081B2/en',
    title: 'Crop deflector for a harvesting head',
    abstract:
      'Harvesting machines and agricultural harvesting heads for harvesting machines are disclosed herein. A harvesting machine includes a frame, an elongate reciprocating knife coupled to a forward edge of the frame to cut crop material adjacent to the ground, a conveyor system supported by the frame to carry cut crop material toward a central portion, a drum conveyor, and an articulated crop deflector minimizing crop loss and bunching.',
    publicationDate: '2020-10-20',
    filingDate: '2018-06-27',
    status: 'Granted Patent',
    creators: ['Jody I. Eyestone', 'Justin C. Freehill', 'Matthew J. Darr'],
    organizations: ['Deere & Company', 'Iowa State University'],
    classifications: ['A01D57/00', 'A01D57/01', 'A01D57/02', 'A01D57/03'],
    claims: [
      '1. A harvesting machine comprising: a frame; an elongate reciprocating knife coupled to a forward edge of the frame and configured to cut crop material adjacent to the ground; a conveyor system supported by the frame and configured to carry cut crop material toward a central portion of the frame; a drum conveyor; and a crop deflector positioned adjacent the drum conveyor to guide cut stalks into a feederhouse.',
      '2. The harvesting machine of claim 1, wherein the crop deflector pivots relative to the header frame in response to variations in crop density.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/10/6f/45/b3b56cbfcac987/US10806081-20201020-D00000.png',
      'https://patentimages.storage.googleapis.com/50/b3/e3/a31f1f801558e8/US10806081-20201020-D00001.png',
      'https://patentimages.storage.googleapis.com/a3/1e/1d/0538464d038377/US10806081-20201020-D00002.png',
      'https://patentimages.storage.googleapis.com/5c/ec/59/d94c9a07db2f14/US10806081-20201020-D00003.png',
    ],
    citedIds: ['US2774210A', 'US2776483A', 'US3021662A'],
    labels: ['Combine Header', 'Crop Deflector', 'Draper Conveyor', 'Harvesting Head'],
    domainCategory: 'Harvesting Machinery',
    maturityStage: 'Commercialized',
    summaryProblem:
      'Cut stalks transitioning from wide draper belts onto the central feed drum of combine headers frequently snag or wrap, causing uneven feeding and grain loss.',
    summaryMechanism:
      'Positions a contoured crop deflector along the central drum conveyor path to compress and steer cut biomass smoothly into the combine feederhouse.',
    summaryClaims:
      'Independent Claim 1 claims the frame, reciprocating cutterbar knife, lateral conveyor, central drum conveyor, and crop deflector assembly.',
    summaryLimitations:
      'Optimal deflector clearance varies between short-stemmed soybeans and tall, lodged small-grain crops.',
    figureCaptions: [],
    notes: '',
    postalAddress: 'Moline, IL, USA',
    postalAddressSource: 'Field (73) Assignee (US10806081B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Deere & Company', address: 'Moline, IL, USA' },
      { role: 'Inventor', entity: 'Jody I. Eyestone', address: 'Milan, IL, USA' },
      { role: 'Inventor', entity: 'Justin C. Freehill', address: 'Fenton, IL, USA' },
    ],
    metadataLabels: [
      'Subsystem: Combine Header Drum',
      'Mechanism: Articulated Crop Deflector',
      'Application: Small-Grain Harvest',
    ],
  },
  {
    id: 'doc_us10701857b2',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US10701857B2',
    sourceUrl: 'https://patents.google.com/patent/US10701857B2/en',
    title: 'Small diameter exit hose for liquid nutrient or chemical application system of an agricultural machine',
    abstract:
      'A mobile agricultural machine has a valve controlled to apply liquid nutrient or crop protection material to a field. An application assembly defines a conduit from the valve to a distal application tip and includes a smaller-diameter distal exit hose section downstream of a larger proximal conduit section to improve delivery responsiveness, prevent dripping, and maintain target flow pressure.',
    publicationDate: '2020-07-07',
    filingDate: '2018-06-22',
    status: 'Granted Patent',
    creators: ['Grant J. Wonderlich', 'Kenneth Herrmann'],
    organizations: ['Deere & Company', 'Precision Planting LLC'],
    classifications: ['A01C23/00', 'A01C23/04', 'A01C23/047', 'A01M7/00'],
    claims: [
      '1. A mobile agricultural machine, comprising: ground engaging elements that carry the machine over a field; a valve having an inlet end connected to a pressurized liquid source and an outlet end; a pump pumping the liquid; and a stepped application conduit having a distal section of smaller inner diameter than a proximal section to reduce shutoff lag and residual dribble.',
      '2. The mobile agricultural machine of claim 1, wherein the valve is pulse-width modulated to vary nutrient application rate across individual row units.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/5d/83/6b/94e262633b6293/US10701857-20200707-D00000.png',
      'https://patentimages.storage.googleapis.com/4f/0b/91/8b8b8f84c4ec75/US10701857-20200707-D00001.png',
      'https://patentimages.storage.googleapis.com/ad/41/4d/30b444f4365a67/US10701857-20200707-D00002.png',
      'https://patentimages.storage.googleapis.com/5a/22/07/690cf29d9e6106/US10701857-20200707-D00003.png',
    ],
    citedIds: ['US5507436A', 'US6264069B1', 'US20020043197A1'],
    labels: ['Liquid Applicator', 'PWM Valve', 'Stepped Conduit', 'Variable-Rate Nutrient'],
    domainCategory: 'Spraying & Nutrient Application',
    maturityStage: 'Commercialized',
    summaryProblem:
      'Long uniform-diameter applicator hoses trap pressurized fluid downstream of row-unit valves, causing delayed turn-on and headland over-application.',
    summaryMechanism:
      'Uses a stepped-bore exit hose with a narrower distal inner diameter downstream of the control valve to accelerate fluid velocity and eliminate post-shutoff weeping.',
    summaryClaims:
      'Claim 1 defines the mobile agricultural machine chassis, pressurized manifold, valve, and reduced-ID distal conduit geometry.',
    summaryLimitations:
      'Higher pressure drop across the narrow distal section demands tighter filtration for suspension fertilizers.',
    figureCaptions: [],
    notes: '',
    postalAddress: 'Moline, IL, USA',
    postalAddressSource: 'Field (73) Assignee (US10701857B2)',
    listedLocations: [
      { role: 'Assignee', entity: 'Deere & Company', address: 'Moline, IL, USA' },
      { role: 'Inventor', entity: 'Grant J. Wonderlich', address: 'Milan, IL, USA' },
      { role: 'Inventor', entity: 'Kenneth Herrmann', address: 'Port Byron, IL, USA' },
    ],
    metadataLabels: [
      'Subsystem: Liquid Nutrient Conduit',
      'Mechanism: Stepped-Bore PWM Valve',
      'Application: Variable-Rate Spraying',
    ],
  },
  {
    id: 'doc_us11116136b2',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'patent',
    canonicalId: 'US11116136B2',
    sourceUrl: 'https://patents.google.com/patent/US11116136B2/en',
    title: 'Concave cover plate system and methods for combine harvesters',
    abstract:
      'A removable cover plate assembly may be quickly attached, detached and adjusted to the exterior of a concave grate of a combine harvester in order to adjust the threshing and separation flow characteristics of the concave or separator grate assemblies. The cover plate assembly improves threshing capability of the rasp bar cylinder while capturing additional threshed grain.',
    publicationDate: '2021-09-14',
    filingDate: '2018-09-12',
    status: 'Granted Patent',
    creators: ['Brian Robertson'],
    organizations: ['Calmer Holding Company, LLC', 'AGCO Corporation'],
    classifications: ['A01F12/00', 'A01F12/18', 'A01F12/26', 'A01F12/185'],
    claims: [
      '1. A cover plate assembly comprising: an elongated body dimensioned to fit between two parallel arcuate side rails on the exterior of a concave grate of a combine harvester; said elongated body having two opposing ends, each end having a clasp element formed therein for grasping onto separate axial bars spanning the concave grate.',
      '2. The cover plate assembly of claim 1, wherein the clasp elements permit tool-free snap installation from outside the rotor cage.',
    ],
    figureUrls: [
      'https://patentimages.storage.googleapis.com/3a/28/88/6fcfc046fc82d3/US11116136-20210914-D00000.png',
      'https://patentimages.storage.googleapis.com/3a/fb/70/a051415cc307a7/US11116136-20210914-D00001.png',
      'https://patentimages.storage.googleapis.com/f5/ec/43/aabb4f41e2cc61/US11116136-20210914-D00002.png',
      'https://patentimages.storage.googleapis.com/7a/70/61/0aaa137452b88e/US11116136-20210914-D00003.png',
    ],
    citedIds: ['US2159664A', 'US2305964A', 'US2686523A'],
    labels: ['Combine Concave', 'Threshing Grate', 'Quick-Latch Plate', 'Grain Separation'],
    domainCategory: 'Harvesting Machinery',
    maturityStage: 'Commercialized',
    summaryProblem:
      'Switching combine harvesters between small grains, corn, and soybeans normally requires heavy bolted concave swaps or slow disassembly inside tight rotor housings.',
    summaryMechanism:
      'Introduces an exterior-mounted elongated cover plate with dual opposing bar clasps that snap between arcuate concave side rails to modulate grate openings rapidly.',
    summaryClaims:
      'Claim 1 protects the elongated cover body and opposing bar-grasping clasp geometry matched to combine concave grate rails.',
    summaryLimitations:
      'Requires operator access to the exterior concave inspection door during crop transitions.',
    figureCaptions: [],
    notes: '',
    postalAddress: 'Dallas, TX, USA',
    postalAddressSource: 'Applicant (US11116136B2 Front Page)',
    listedLocations: [
      { role: 'Applicant', entity: 'Brian Robertson', address: 'Dallas, TX, USA' },
    ],
    metadataLabels: [
      'Subsystem: Combine Concave Grate',
      'Mechanism: Tool-Free Bar Clasps',
      'Application: Multi-Crop Threshing',
    ],
  },
  {
    id: 'doc_ag_dem_2021',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'journal',
    canonicalId: '10.3390/agriculture11050425',
    sourceUrl: 'https://doi.org/10.3390/agriculture11050425',
    title: 'Applications of Discrete Element Method in the Research of Agricultural Machinery: A Review',
    abstract:
      'As a promising numerical calculation approach, the discrete element method (DEM) has been increasingly adopted in agricultural machinery research. DEM monitors dynamic and mechanical interactions between soil, crop seed, straw, and machine components across rotary tillage, subsoiling, furrow opening, seed and fertilizer metering, and crop harvesting.',
    publicationDate: '2021-05-08',
    filingDate: '',
    status: 'Agriculture (169 citations)',
    creators: ['Hongbo Zhao', 'Yuxiang Huang', 'Zhengdao Liu', 'Wenzheng Liu', 'Zhiqi Zheng'],
    organizations: ['Northwest A&F University'],
    classifications: ['Agricultural Machinery', 'Discrete Element Method', 'Seed Metering', 'Tillage'],
    claims: [],
    figureUrls: [],
    citedIds: [],
    labels: ['DEM Simulation', 'Seed & Soil Modeling', 'Threshing Dynamics', 'Peer-Reviewed'],
    domainCategory: 'Agricultural Machinery Engineering',
    maturityStage: 'Foundational Research',
    summaryProblem:
      'Physical field prototyping of planters, harvesters, and tillage tools is constrained by seasonal crop windows and opaque granular soil-seed interactions.',
    summaryMechanism:
      'Reviews discrete element particle contact models calibrated for seeds, straw residue, and cohesive soils inside rotating seed meters, concaves, and openers.',
    summaryClaims:
      'Synthesizes validated DEM calibration laws for furrow openers, pneumatic seed-metering discs, and combine threshing drums.',
    summaryLimitations:
      'High computational cost for full-scale moist straw-grain mixtures during real-time harvest simulation.',
    figureCaptions: [],
    notes: 'Foundational modeling framework behind seed-meter pocket and combine concave optimization.',
  },
  {
    id: 'doc_ag_suction_2021',
    portfolioId: 'sample_ag_equipment',
    ownerId: 'guest',
    sourceType: 'journal',
    canonicalId: '10.1088/1742-6596/2087/1/012047',
    sourceUrl: 'https://doi.org/10.1088/1742-6596/2087/1/012047',
    title: 'Theoretical and Experimental Studies on Air-Suction Roller-Type Precision Seed-Metering Device',
    abstract:
      'The seed-metering device is the core subassembly of a precision seeder. We formulate seed force and motion equations across suction pickup, carrying, and dropping stages, evaluating vacuum pressure, drum rotation speed, and positive dropping pressure via orthogonal bench experiments.',
    publicationDate: '2021-11-01',
    filingDate: '',
    status: 'J. Phys.: Conf. Ser.',
    creators: ['Huiping Si', 'Chunyuan Zhang', 'Kaiyan Lin', 'Yusheng Wu', 'Junhui Wu'],
    organizations: ['Tongji University', 'Northwest A&F University'],
    classifications: ['Precision Seeder', 'Air-Suction Metering', 'Pneumatic Planter'],
    claims: [],
    figureUrls: [],
    citedIds: [],
    labels: ['Air-Suction Seeder', 'Orthogonal Bench Test', 'Singulation Rate', 'Peer-Reviewed'],
    domainCategory: 'Planting & Seeding Equipment',
    maturityStage: 'Prototype / Lab',
    summaryProblem:
      'High-speed roller and disc vacuum seeders suffer drops in singulation accuracy when suction pressure and rotational speed fall out of balance.',
    summaryMechanism:
      'Models force balance during seed pickup and release, identifying optimal -2.87 kPa suction, 18.72 rpm drum speed, and 1.74 kPa drop assist achieving 93.8% single-seed rate.',
    summaryClaims:
      'Experimental orthogonal trials quantify vacuum-pressure sensitivity bounds across seed-carrying zones.',
    summaryLimitations:
      'Bench validation uses stationary lab stands prior to high-vibration row-unit field runs.',
    figureCaptions: [],
    notes: '',
  },
];
