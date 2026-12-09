import type {
  AssemblyPartSpec,
  CameraPreset,
  ComponentLayer,
  DrawingOrientation,
  GeometryKind,
  MaterialFinish,
  PartGeometryParams,
  RerenderFocusArea,
} from '../types/patent.ts';

const VALID_LAYERS = new Set<ComponentLayer>(['shell', 'structural', 'internal', 'fastener']);
const VALID_GEOMETRIES = new Set<GeometryKind>([
  'hollow_cylinder',
  'cylinder',
  'lathe',
  'extrude_profile',
  'tube_path',
  'gear',
  'blade_ring',
  'tube_coil',
  'bolt_ring',
  'flange',
  'box_beveled',
  'capsule',
  'torus',
  'cone',
  'sphere',
]);
const VALID_MATERIALS = new Set<MaterialFinish>([
  'brushed_steel',
  'anodized_aluminum',
  'turned_brass',
  'copper_coil',
  'titanium_dark',
  'carbon_fiber',
  'phosphor_bronze',
  'matte_polymer',
  'ceramic_white',
  'elastomer_black',
  'optical_glass',
  'blued_steel',
  'cast_iron',
  'phenolic_wood',
]);

export interface MaterialCatalogInfo {
  finish: MaterialFinish;
  name: string;
  category: 'Metal Alloy' | 'Composite' | 'Polymer & Seal' | 'Ceramic & Glass';
  swatchHex: string;
  engineeringProperties: string;
}

export const MATERIAL_CATALOG: Record<MaterialFinish, MaterialCatalogInfo> = {
  brushed_steel: {
    finish: 'brushed_steel',
    name: '304 Brushed Stainless Steel',
    category: 'Metal Alloy',
    swatchHex: '#CBD2DA',
    engineeringProperties: 'High tensile strength, corrosion resistance, precision-machined shafts & pressure shells.',
  },
  anodized_aluminum: {
    finish: 'anodized_aluminum',
    name: '6061-T6 Anodized Aluminum',
    category: 'Metal Alloy',
    swatchHex: '#7A90A6',
    engineeringProperties: 'Lightweight structural alloy with hard-coat surface wear & thermal dissipation.',
  },
  turned_brass: {
    finish: 'turned_brass',
    name: 'C360 Turned Free-Machining Brass',
    category: 'Metal Alloy',
    swatchHex: '#D8A94B',
    engineeringProperties: 'Low-friction galling resistance ideal for meshing gear trains, valve cores, and fittings.',
  },
  copper_coil: {
    finish: 'copper_coil',
    name: 'C110 Electrolytic Copper',
    category: 'Metal Alloy',
    swatchHex: '#CF6F3E',
    engineeringProperties: 'Superior thermal & electrical conductivity for heat-exchange coils, windings, and preload springs.',
  },
  titanium_dark: {
    finish: 'titanium_dark',
    name: 'Ti-6Al-4V Grade 5 Titanium',
    category: 'Metal Alloy',
    swatchHex: '#465161',
    engineeringProperties: 'Extreme strength-to-weight ratio & high-temperature fatigue endurance for rotors and carriers.',
  },
  carbon_fiber: {
    finish: 'carbon_fiber',
    name: '2×2 Twill Carbon Fiber Composite',
    category: 'Composite',
    swatchHex: '#242933',
    engineeringProperties: 'Ultra-stiff, lightweight aerospace laminate for aerodynamic cowlings and outer shrouds.',
  },
  phosphor_bronze: {
    finish: 'phosphor_bronze',
    name: 'C510 Phosphor Bronze',
    category: 'Metal Alloy',
    swatchHex: '#B67947',
    engineeringProperties: 'High fatigue & wear resistance for bearing cages, thrust bushings, and spring contacts.',
  },
  blued_steel: {
    finish: 'blued_steel',
    name: '4140 Oxide-Blued Alloy Steel',
    category: 'Metal Alloy',
    swatchHex: '#284A78',
    engineeringProperties: 'Hardened high-shear alloy steel for socket bolts, drive splines, and high-pressure stages.',
  },
  cast_iron: {
    finish: 'cast_iron',
    name: 'Ductile Sand-Cast Iron',
    category: 'Metal Alloy',
    swatchHex: '#495059',
    engineeringProperties: 'High vibration damping & compressive rigidity for heavy base flanges and stator frames.',
  },
  ceramic_white: {
    finish: 'ceramic_white',
    name: 'Alumina Technical Ceramic',
    category: 'Ceramic & Glass',
    swatchHex: '#E8ECF2',
    engineeringProperties: 'Ultra-hard thermal & electrical insulator for high-RPM bearing races and thermal barriers.',
  },
  optical_glass: {
    finish: 'optical_glass',
    name: 'Borosilicate Optical Glass',
    category: 'Ceramic & Glass',
    swatchHex: '#BFDBFE',
    engineeringProperties: 'Low thermal-expansion transparent glass for sight chambers, lenses, and pressure windows.',
  },
  elastomer_black: {
    finish: 'elastomer_black',
    name: 'Viton Fluoroelastomer',
    category: 'Polymer & Seal',
    swatchHex: '#1F242D',
    engineeringProperties: 'Chemical & high-temperature compression sealing for O-rings, gaskets, and vibration dampers.',
  },
  matte_polymer: {
    finish: 'matte_polymer',
    name: 'Delrin / PEEK Engineering Polymer',
    category: 'Polymer & Seal',
    swatchHex: '#526074',
    engineeringProperties: 'Low-friction dielectric thermoplastic for housings, guides, and lightweight brackets.',
  },
  phenolic_wood: {
    finish: 'phenolic_wood',
    name: 'Laminated Phenolic Composite',
    category: 'Composite',
    swatchHex: '#8C5E3C',
    engineeringProperties: 'Thermally insulating ergonomic grip & electrical isolation material.',
  },
};

export interface MaterialGroupSummary {
  info: MaterialCatalogInfo;
  parts: AssemblyPartSpec[];
}

/**
 * Groups an assembly's parts by their fabrication material, sorted by part count descending.
 */
export function groupPartsByMaterial(parts: AssemblyPartSpec[]): MaterialGroupSummary[] {
  const map = new Map<MaterialFinish, AssemblyPartSpec[]>();
  for (const part of parts) {
    const list = map.get(part.material) ?? [];
    list.push(part);
    map.set(part.material, list);
  }
  return Array.from(map.entries())
    .map(([finish, groupParts]) => ({
      info: MATERIAL_CATALOG[finish] ?? MATERIAL_CATALOG.brushed_steel,
      parts: groupParts,
    }))
    .sort((a, b) => b.parts.length - a.parts.length);
}

export function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeVec3(
  input: unknown,
  min = -12,
  max = 12,
  fallback: [number, number, number] = [0, 0, 0]
): [number, number, number] {
  if (!Array.isArray(input) || input.length < 3) return [...fallback];
  return [
    clampFinite(input[0], min, max, fallback[0]),
    clampFinite(input[1], min, max, fallback[1]),
    clampFinite(input[2], min, max, fallback[2]),
  ];
}

export function sanitizeGeometryParams(
  geometry: GeometryKind,
  raw: Record<string, unknown> | undefined
): PartGeometryParams {
  const p = raw ?? {};
  const params: PartGeometryParams = {};

  switch (geometry) {
    case 'hollow_cylinder': {
      const outer = clampFinite(p.outerRadius ?? p.radius, 0.12, 4.5, 1.0);
      const inner = clampFinite(p.innerRadius, 0.05, Math.max(0.06, outer - 0.05), outer * 0.78);
      params.outerRadius = outer;
      params.innerRadius = Math.min(inner, outer - 0.04);
      params.height = clampFinite(p.height, 0.08, 6.0, 1.2);
      params.bevel = clampFinite(p.bevel, 0.0, 0.12, 0.03);
      break;
    }
    case 'cylinder': {
      params.radiusTop = clampFinite(p.radiusTop ?? p.radius, 0.03, 4.0, 0.35);
      params.radiusBottom = clampFinite(p.radiusBottom ?? p.radius ?? params.radiusTop, 0.03, 4.0, params.radiusTop);
      params.height = clampFinite(p.height, 0.06, 7.0, 1.0);
      break;
    }
    case 'capsule': {
      params.radius = clampFinite(p.radius, 0.04, 2.5, 0.25);
      params.height = clampFinite(p.height, 0.1, 6.0, 1.0);
      break;
    }
    case 'cone': {
      params.radiusBottom = clampFinite(p.radiusBottom ?? p.radius, 0.05, 4.0, 0.6);
      params.radiusTop = clampFinite(p.radiusTop, 0.0, params.radiusBottom, 0.05);
      params.height = clampFinite(p.height, 0.1, 5.0, 1.0);
      break;
    }
    case 'gear': {
      params.outerRadius = clampFinite(p.outerRadius ?? p.radius, 0.18, 3.5, 0.75);
      params.innerRadius = clampFinite(p.innerRadius, 0.04, params.outerRadius * 0.65, params.outerRadius * 0.28);
      params.height = clampFinite(p.height ?? p.depth, 0.08, 2.0, 0.32);
      params.teeth = Math.round(clampFinite(p.teeth, 8, 40, 16));
      break;
    }
    case 'blade_ring': {
      params.outerRadius = clampFinite(p.outerRadius ?? p.radius, 0.3, 4.0, 1.15);
      params.innerRadius = clampFinite(p.innerRadius, 0.1, params.outerRadius * 0.6, params.outerRadius * 0.32);
      params.height = clampFinite(p.height, 0.1, 1.5, 0.38);
      params.bladeCount = Math.round(clampFinite(p.bladeCount, 4, 24, 10));
      break;
    }
    case 'tube_coil': {
      params.coilRadius = clampFinite(p.coilRadius ?? p.radius, 0.12, 3.0, 0.55);
      params.coilTurns = clampFinite(p.coilTurns, 1.5, 14, 5);
      params.coilHeight = clampFinite(p.coilHeight ?? p.height, 0.25, 5.0, 1.4);
      params.wireRadius = clampFinite(p.wireRadius ?? p.tubeRadius, 0.02, 0.22, 0.065);
      break;
    }
    case 'bolt_ring': {
      params.pitchRadius = clampFinite(p.pitchRadius ?? p.radius, 0.2, 4.0, 1.1);
      params.boltCount = Math.round(clampFinite(p.boltCount, 3, 24, 8));
      params.boltRadius = clampFinite(p.boltRadius, 0.03, 0.2, 0.075);
      params.height = clampFinite(p.height, 0.06, 0.8, 0.18);
      break;
    }
    case 'flange': {
      params.outerRadius = clampFinite(p.outerRadius ?? p.radius, 0.25, 4.5, 1.25);
      params.innerRadius = clampFinite(p.innerRadius, 0.05, params.outerRadius * 0.72, params.outerRadius * 0.42);
      params.height = clampFinite(p.height, 0.06, 1.0, 0.2);
      params.boltCount = Math.round(clampFinite(p.boltCount, 4, 16, 6));
      if (p.pitchRadius !== undefined) {
        params.pitchRadius = clampFinite(
          p.pitchRadius,
          params.innerRadius + 0.08,
          params.outerRadius - 0.08,
          params.innerRadius + (params.outerRadius - params.innerRadius) * 0.68
        );
      }
      break;
    }
    case 'box_beveled': {
      params.width = clampFinite(p.width, 0.1, 5.0, 1.2);
      params.height = clampFinite(p.height, 0.1, 5.0, 0.6);
      params.depth = clampFinite(p.depth, 0.1, 5.0, 1.0);
      params.bevel = clampFinite(p.bevel, 0.01, 0.18, 0.06);
      break;
    }
    case 'torus': {
      params.radius = clampFinite(p.radius ?? p.outerRadius, 0.12, 4.0, 0.85);
      params.tubeRadius = clampFinite(p.tubeRadius ?? p.wireRadius, 0.02, 0.45, 0.09);
      break;
    }
    case 'sphere': {
      params.radius = clampFinite(p.radius, 0.08, 3.0, 0.45);
      break;
    }
    case 'lathe': {
      const rawProfile = Array.isArray(p.profile) ? p.profile : [];
      const cleanProfile: [number, number][] = [];
      for (const pt of rawProfile) {
        if (Array.isArray(pt) && pt.length >= 2) {
          cleanProfile.push([
            clampFinite(pt[0], 0.0, 4.5, 0.5),
            clampFinite(pt[1], -3.5, 3.5, 0),
          ]);
        }
      }
      params.profile =
        cleanProfile.length >= 3
          ? cleanProfile
          : [
              [0.0, -0.8],
              [0.9, -0.8],
              [0.95, 0.0],
              [0.65, 0.7],
              [0.35, 0.9],
              [0.0, 0.9],
            ];
      break;
    }
    case 'extrude_profile': {
      const rawPoly = Array.isArray(p.profile2D) ? p.profile2D : [];
      const cleanPoly: [number, number][] = [];
      for (const pt of rawPoly) {
        if (Array.isArray(pt) && pt.length >= 2) {
          cleanPoly.push([
            clampFinite(pt[0], -3.5, 3.5, 0),
            clampFinite(pt[1], -3.5, 3.5, 0),
          ]);
        }
      }
      params.profile2D =
        cleanPoly.length >= 3
          ? cleanPoly.slice(0, 32)
          : [
              [-0.8, -0.4],
              [0.8, -0.4],
              [0.6, 0.4],
              [-0.6, 0.4],
            ];
      params.depth = clampFinite(p.depth ?? p.height, 0.06, 4.0, 0.35);
      params.bevel = clampFinite(p.bevel, 0.0, 0.12, 0.03);
      if (p.holeRadius !== undefined) {
        params.holeRadius = clampFinite(p.holeRadius, 0.03, 1.5, 0.15);
      }
      break;
    }
    case 'tube_path': {
      const rawPts = Array.isArray(p.pathPoints) ? p.pathPoints : [];
      const cleanPts: [number, number, number][] = [];
      for (const pt of rawPts) {
        if (Array.isArray(pt) && pt.length >= 3) {
          cleanPts.push([
            clampFinite(pt[0], -4.0, 4.0, 0),
            clampFinite(pt[1], -4.0, 4.0, 0),
            clampFinite(pt[2], -4.0, 4.0, 0),
          ]);
        }
      }
      params.pathPoints =
        cleanPts.length >= 2
          ? cleanPts.slice(0, 24)
          : [
              [-0.8, 0, 0],
              [0, 0.6, 0],
              [0.8, 0, 0],
            ];
      params.tubeRadius = clampFinite(p.tubeRadius ?? p.wireRadius ?? p.radius, 0.025, 0.6, 0.1);
      params.closedPath = Boolean(p.closedPath);
      break;
    }
  }

  return params;
}

/**
 * Sanitizes an untrusted array of LLM-generated 3D parts into guaranteed-safe AssemblyPartSpec objects.
 */
export function sanitizeAssemblyParts(rawParts: unknown): AssemblyPartSpec[] {
  if (!Array.isArray(rawParts)) return [];
  const sanitized: AssemblyPartSpec[] = [];

  for (let i = 0; i < Math.min(rawParts.length, 24); i++) {
    const item = rawParts[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;

    const geometry: GeometryKind = VALID_GEOMETRIES.has(item.geometry as GeometryKind)
      ? (item.geometry as GeometryKind)
      : 'cylinder';

    const layer: ComponentLayer = VALID_LAYERS.has(item.layer as ComponentLayer)
      ? (item.layer as ComponentLayer)
      : i < 2
        ? 'shell'
        : 'internal';

    const material: MaterialFinish = VALID_MATERIALS.has(item.material as MaterialFinish)
      ? (item.material as MaterialFinish)
      : layer === 'shell'
        ? 'anodized_aluminum'
        : 'brushed_steel';

    const position = sanitizeVec3(item.position, -6, 6, [0, 0, 0]);
    const rotation = sanitizeVec3(item.rotation, -Math.PI * 2, Math.PI * 2, [0, 0, 0]);

    let explodeVector = sanitizeVec3(item.explodeVector, -6, 6, [0, 0, 0]);
    const mag = Math.hypot(explodeVector[0], explodeVector[1], explodeVector[2]);
    if (mag < 0.05) {
      const sign = i % 2 === 0 ? 1 : -1;
      explodeVector =
        layer === 'shell'
          ? [0, sign * (1.5 + (i % 3) * 0.35), 0]
          : [position[0] * 1.3, position[1] * 1.1 + sign * 0.5, position[2] * 1.3];
    }

    const refNumeral =
      typeof item.refNumeral === 'string' && item.refNumeral.trim()
        ? item.refNumeral.trim().slice(0, 12)
        : String((i + 1) * 10);

    const name =
      typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 80)
        : `Component ${refNumeral}`;

    const description =
      typeof item.description === 'string' && item.description.trim()
        ? item.description.trim().slice(0, 260)
        : 'Mechanical component reconstructed from multi-view patent figures.';

    const materialReason =
      typeof item.materialReason === 'string' && item.materialReason.trim()
        ? item.materialReason.trim().slice(0, 220)
        : MATERIAL_CATALOG[material].engineeringProperties;

    const sourceFigures = Array.isArray(item.sourceFigures)
      ? item.sourceFigures
          .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
          .slice(0, 6)
      : ['Fig. 1'];

    const colorOverride =
      typeof item.colorOverride === 'string' && /^#[0-9A-Fa-f]{6}$/.test(item.colorOverride)
        ? item.colorOverride
        : undefined;

    sanitized.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 48) : `part-${i + 1}`,
      refNumeral,
      name,
      description,
      layer,
      geometry,
      params: sanitizeGeometryParams(geometry, item.params as Record<string, unknown> | undefined),
      position,
      rotation,
      material,
      materialReason,
      colorOverride,
      explodeVector,
      sourceFigures,
    });
  }

  return sanitized;
}

/**
 * Computes a part's target position at a given explode progress (0 = assembled, 1 = fully exploded).
 */
export function computeExplodedPosition(
  basePosition: [number, number, number],
  explodeVector: [number, number, number],
  explodeAmount: number
): [number, number, number] {
  const t = Math.min(1, Math.max(0, explodeAmount));
  const eased = t * t * (3 - 2 * t);
  return [
    basePosition[0] + explodeVector[0] * eased,
    basePosition[1] + explodeVector[1] * eased,
    basePosition[2] + explodeVector[2] * eased,
  ];
}

/**
 * Maps a 2D patent drawing orientation to the corresponding 3D studio camera preset.
 */
export function drawingOrientationToCameraPreset(orientation: DrawingOrientation): CameraPreset {
  switch (orientation) {
    case 'front':
      return 'front';
    case 'side':
      return 'side';
    case 'top':
      return 'top';
    case 'section':
      return 'section';
    case 'isometric':
    case 'exploded':
    case 'detail':
    default:
      return 'isometric';
  }
}

/**
 * Returns spherical-derived Cartesian camera position for a given preset and orbit radius.
 */
export function getCameraPositionForPreset(
  preset: CameraPreset,
  radius = 7.4
): [number, number, number] {
  switch (preset) {
    case 'front':
      return [0, 0.2, radius];
    case 'side':
      return [radius, 0.2, 0];
    case 'top':
      return [0, radius, 0.01];
    case 'section':
      return [radius * 0.85, radius * 0.22, radius * 0.48];
    case 'isometric':
    default:
      return [radius * 0.68, radius * 0.46, radius * 0.68];
  }
}

/**
 * Formats user correction notes, selected focus areas, and prior parts list into a
 * structured visual-audit prompt block for Re-Render regeneration.
 */
export function buildRerenderAuditInstructions(options: {
  correctionNotes?: string;
  focusAreas?: RerenderFocusArea[];
  previousParts: Pick<AssemblyPartSpec, 'refNumeral' | 'name' | 'geometry' | 'material' | 'position' | 'layer'>[];
  revision: number;
  hasRenderSnapshot: boolean;
}): string {
  const cleanNotes = (options.correctionNotes ?? '').trim().slice(0, 800);
  const focusList = Array.isArray(options.focusAreas) ? options.focusAreas : [];
  const focusDirectives: string[] = [];

  if (focusList.includes('shapes')) {
    focusDirectives.push(
      '- SHAPES & SILHOUETTES: Replace any generic cylinders/boxes with exact drawn silhouettes using extrude_profile (profile2D), tube_path (pathPoints), or double-walled lathe profiles.'
    );
  }
  if (focusList.includes('alignment')) {
    focusDirectives.push(
      '- ALIGNMENT & MATING: Eliminate floating gaps, misaligned bolt circles, protruding internal parts, and mismatched shaft/bore centers.'
    );
  }
  if (focusList.includes('materials')) {
    focusDirectives.push(
      '- INTERNAL PARTS & MATERIALS: Verify missing internal mechanisms from sectional sheets and assign realistic physical fabrication materials with clear materialReason.'
    );
  }

  const prevSummary = options.previousParts
    .slice(0, 20)
    .map(
      (p) =>
        `  * Ref.${p.refNumeral} "${p.name}" [${p.layer}, ${p.geometry}, ${p.material}] at [${p.position
          .map((n) => Number(n).toFixed(2))
          .join(', ')}]`
    )
    .join('\n');

  const parts: string[] = [
    `RE-RENDER CORRECTION PASS (Revision #${Math.max(2, Math.round(options.revision))}):`,
    options.hasRenderSnapshot
      ? 'The user flagged that the previous 3D render (attached as the LAST image) got component geometry, proportions, or layout wrong compared to the 2D patent drawings. Visually compare the attached 3D render screenshot against EVERY 2D patent drawing sheet and fix every discrepancy.'
      : 'The user flagged that the previous 3D render got component geometry, proportions, or layout wrong compared to the 2D patent drawings. Audit every part below against the 2D drawings and rebuild it accurately.',
  ];

  if (cleanNotes) {
    parts.push(`USER REPORTED ISSUES TO FIX FIRST:\n"${cleanNotes}"`);
  } else {
    parts.push(
      'USER REPORTED ISSUES: Automatic full visual audit requested — scrutinize silhouettes, part counts, bolt/blade/rib counts, proportions, physical contact, and internal structure against every 2D drawing sheet.'
    );
  }

  if (focusDirectives.length > 0) {
    parts.push(`PRIORITY CORRECTION AREAS:\n${focusDirectives.join('\n')}`);
  }

  if (prevSummary) {
    parts.push(
      `PREVIOUS RENDER PARTS (DO NOT BLINDLY COPY — FIX ERRORS AND REPLACE INACCURATE GEOMETRY):\n${prevSummary}`
    );
  }

  return parts.join('\n\n');
}

/**
 * Computes a concise human-readable diff summary between a previous assembly and a re-rendered assembly.
 */
export function summarizeAssemblyDiff(
  previousParts: Pick<AssemblyPartSpec, 'refNumeral' | 'geometry' | 'material'>[],
  nextParts: Pick<AssemblyPartSpec, 'refNumeral' | 'geometry' | 'material'>[]
): string {
  const prevByRef = new Map(previousParts.map((p) => [p.refNumeral, p]));
  let geometryChanged = 0;
  let materialChanged = 0;
  let added = 0;

  for (const part of nextParts) {
    const prev = prevByRef.get(part.refNumeral);
    if (!prev) {
      added++;
    } else {
      if (prev.geometry !== part.geometry) geometryChanged++;
      if (prev.material !== part.material) materialChanged++;
    }
  }

  const notes: string[] = [`${nextParts.length} components`];
  if (geometryChanged > 0) notes.push(`${geometryChanged} geometry shape${geometryChanged === 1 ? '' : 's'} rebuilt`);
  if (added > 0) notes.push(`${added} new part${added === 1 ? '' : 's'} added`);
  if (materialChanged > 0) notes.push(`${materialChanged} material${materialChanged === 1 ? '' : 's'} refined`);
  if (geometryChanged === 0 && added === 0 && materialChanged === 0) {
    notes.push('coordinates & proportions recalibrated');
  }
  return notes.join(' · ');
}
