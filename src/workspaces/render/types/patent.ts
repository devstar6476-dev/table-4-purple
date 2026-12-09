export type DrawingOrientation =
  | 'isometric'
  | 'front'
  | 'side'
  | 'top'
  | 'section'
  | 'exploded'
  | 'detail';

export type ComponentLayer = 'shell' | 'structural' | 'internal' | 'fastener';

export type GeometryKind =
  | 'hollow_cylinder'
  | 'cylinder'
  | 'lathe'
  | 'extrude_profile'
  | 'tube_path'
  | 'gear'
  | 'blade_ring'
  | 'tube_coil'
  | 'bolt_ring'
  | 'flange'
  | 'box_beveled'
  | 'capsule'
  | 'torus'
  | 'cone'
  | 'sphere';

export type MaterialFinish =
  | 'brushed_steel'
  | 'anodized_aluminum'
  | 'turned_brass'
  | 'copper_coil'
  | 'titanium_dark'
  | 'carbon_fiber'
  | 'phosphor_bronze'
  | 'matte_polymer'
  | 'ceramic_white'
  | 'elastomer_black'
  | 'optical_glass'
  | 'blued_steel'
  | 'cast_iron'
  | 'phenolic_wood';

export type RenderViewMode = 'solid' | 'materials' | 'xray' | 'blueprint';

export type CameraPreset = 'isometric' | 'front' | 'side' | 'top' | 'section';

export interface PatentDrawingSheet {
  id: string;
  label: string;
  orientation: DrawingOrientation;
  /** Either an inline SVG data URI (for curated vault sheets) or a safe proxied URL `/api/patents/image?url=...` */
  imageUrl: string;
  /** Original source URL on patentimages.storage.googleapis.com if fetched live */
  sourceUrl?: string;
  caption: string;
  revealedFeatures: string[];
}

export interface PartGeometryParams {
  // Cylinder / Hollow Cylinder / Flange / Gear / Blade Ring / Bolt Ring / Capsule
  radius?: number;
  outerRadius?: number;
  innerRadius?: number;
  radiusTop?: number;
  radiusBottom?: number;
  height?: number;
  depth?: number;
  width?: number;
  bevel?: number;
  // Gear / Blade Ring / Bolt Ring
  teeth?: number;
  bladeCount?: number;
  boltCount?: number;
  boltRadius?: number;
  pitchRadius?: number;
  // Torus / Tube Path
  tubeRadius?: number;
  closedPath?: boolean;
  // Tube coil / helix
  coilRadius?: number;
  coilTurns?: number;
  coilHeight?: number;
  wireRadius?: number;
  // Lathe profile: array of [radius, y] pairs (supports closed cross-section wall loops for double-walled shells!)
  profile?: [number, number][];
  // Extrude 2D silhouette polygon: array of [x, y] pairs + optional circular bore hole
  profile2D?: [number, number][];
  holeRadius?: number;
  // 3D curved pipe / frame / handle spline: array of [x, y, z] control points
  pathPoints?: [number, number, number][];
}

export interface AssemblyPartSpec {
  id: string;
  refNumeral: string;
  name: string;
  description: string;
  layer: ComponentLayer;
  geometry: GeometryKind;
  params: PartGeometryParams;
  position: [number, number, number];
  rotation: [number, number, number]; // Euler radians [x, y, z]
  material: MaterialFinish;
  /** Engineering rationale explaining why this part is built from this material */
  materialReason?: string;
  colorOverride?: string;
  explodeVector: [number, number, number];
  sourceFigures: string[];
}

export type RerenderFocusArea = 'shapes' | 'alignment' | 'materials';

export interface PatentAssemblyModel {
  patentId: string;
  title: string;
  assignee: string;
  inventors: string[];
  filingYear: string;
  patentUrl: string;
  abstract: string;
  source: 'vault' | 'google_patents' | 'upload';
  /** Revision number (1 for initial render, incremented on each Re-Render) */
  revision?: number;
  msFantasticQuote: string;
  multiViewSummary: string;
  drawings: PatentDrawingSheet[];
  parts: AssemblyPartSpec[];
}

export interface PatentSearchResult {
  patentId: string;
  title: string;
  assignee: string;
  date: string;
  snippet: string;
  patentUrl: string;
  thumbnailUrl?: string;
}

export interface ReconstructResponse {
  assembly: PatentAssemblyModel;
  analyzedSheetCount: number;
  changeSummary?: string;
}
