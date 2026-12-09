import * as THREE from 'three';
import type { Blueprint3DPart, MathSurface3D } from '../types/research';
import { evaluateMathExpression } from './mathEval';

export interface ProceduralTextureBundle {
  metalAlbedo: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  polymerBump: THREE.CanvasTexture;
  ceramicBump: THREE.CanvasTexture;
  dispose: () => void;
}

export type CadViewMode = 'shaded' | 'cutaway' | 'patent_line';

function safeColor(hex: string | undefined, fallback = '#64748B'): THREE.Color {
  try {
    if (hex && /^#[0-9a-fA-F]{3,8}$/.test(hex.trim())) {
      return new THREE.Color(hex.trim());
    }
  } catch {
    // ignore
  }
  return new THREE.Color(fallback);
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureBundle {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 1));

  // 1. Fine Brushed Metal Albedo & Roughness
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = 256;
  metalCanvas.height = 256;
  const mCtx = metalCanvas.getContext('2d')!;
  mCtx.fillStyle = '#edf1f5';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 232 + Math.floor(Math.sin(y * 1.4) * 7 + (Math.random() - 0.5) * 12);
    mCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  const metalAlbedo = new THREE.CanvasTexture(metalCanvas);
  metalAlbedo.colorSpace = THREE.SRGBColorSpace;
  metalAlbedo.wrapS = THREE.RepeatWrapping;
  metalAlbedo.wrapT = THREE.RepeatWrapping;
  metalAlbedo.repeat.set(2, 2);
  metalAlbedo.anisotropy = aniso;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const g = 96 + Math.floor(Math.random() * 52);
    rCtx.fillStyle = `rgb(${g},${g},${g})`;
    rCtx.fillRect(0, y, 256, 1);
  }
  const metalRoughness = new THREE.CanvasTexture(roughCanvas);
  metalRoughness.colorSpace = THREE.NoColorSpace;
  metalRoughness.wrapS = THREE.RepeatWrapping;
  metalRoughness.wrapT = THREE.RepeatWrapping;
  metalRoughness.anisotropy = aniso;

  // 2. Polymer Matte Micro-Stipple Bump
  const polyCanvas = document.createElement('canvas');
  polyCanvas.width = 128;
  polyCanvas.height = 128;
  const pCtx = polyCanvas.getContext('2d')!;
  pCtx.fillStyle = '#808080';
  pCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    const g = 104 + Math.floor(Math.random() * 52);
    pCtx.fillStyle = `rgb(${g},${g},${g})`;
    pCtx.fillRect(x, y, 2, 2);
  }
  const polymerBump = new THREE.CanvasTexture(polyCanvas);
  polymerBump.colorSpace = THREE.NoColorSpace;
  polymerBump.wrapS = THREE.RepeatWrapping;
  polymerBump.wrapT = THREE.RepeatWrapping;
  polymerBump.repeat.set(3, 3);

  // 3. Ceramic / Composite Fine Weave Bump
  const cerCanvas = document.createElement('canvas');
  cerCanvas.width = 128;
  cerCanvas.height = 128;
  const cCtx = cerCanvas.getContext('2d')!;
  cCtx.fillStyle = '#7e7e7e';
  cCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      cCtx.fillStyle = (x + y) % 16 === 0 ? '#a2a2a2' : '#646464';
      cCtx.fillRect(x, y, 6, 4);
    }
  }
  const ceramicBump = new THREE.CanvasTexture(cerCanvas);
  ceramicBump.colorSpace = THREE.NoColorSpace;
  ceramicBump.wrapS = THREE.RepeatWrapping;
  ceramicBump.wrapT = THREE.RepeatWrapping;
  ceramicBump.repeat.set(4, 4);

  return {
    metalAlbedo,
    metalRoughness,
    polymerBump,
    ceramicBump,
    dispose: () => {
      metalAlbedo.dispose();
      metalRoughness.dispose();
      polymerBump.dispose();
      ceramicBump.dispose();
    },
  };
}

function buildPrimaryMaterial(
  part: Blueprint3DPart,
  textures: ProceduralTextureBundle,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[],
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  const baseColor = safeColor(part.colorHex, '#64748B');
  if (part.isMissingPiece || part.materialStyle === 'wireframe_missing') {
    return new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x78350f,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.2,
      roughness: 0.4,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
      clippingPlanes,
    });
  }

  switch (part.materialStyle) {
    case 'metal':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        map: textures.metalAlbedo,
        roughnessMap: textures.metalRoughness,
        metalness: 0.84,
        roughness: 0.28,
        clearcoat: 0.12,
        clearcoatRoughness: 0.3,
        side: THREE.DoubleSide,
        clippingPlanes,
        clipShadows: true,
      });
    case 'glass':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.04,
        roughness: 0.08,
        transmission: isSoftwareGl ? 0 : 0.68,
        transparent: true,
        opacity: isSoftwareGl ? 0.38 : 0.84,
        ior: 1.5,
        thickness: 0.4,
        clearcoat: 1.0,
        depthWrite: false,
        side: THREE.DoubleSide,
        clippingPlanes,
      });
    case 'ceramic':
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        bumpMap: textures.ceramicBump,
        bumpScale: 0.015,
        metalness: 0.06,
        roughness: 0.62,
        side: THREE.DoubleSide,
        clippingPlanes,
        clipShadows: true,
      });
    case 'safety_accent':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.18,
        roughness: 0.32,
        clearcoat: 0.4,
        clearcoatRoughness: 0.24,
        side: THREE.DoubleSide,
        clippingPlanes,
        clipShadows: true,
      });
    case 'polymer':
    default:
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        bumpMap: textures.polymerBump,
        bumpScale: 0.01,
        metalness: 0.08,
        roughness: 0.56,
        side: THREE.DoubleSide,
        clippingPlanes,
        clipShadows: true,
      });
  }
}

function addTechnicalEdges(
  mesh: THREE.Mesh,
  clippingPlanes: THREE.Plane[],
  colorHex = 0x0f172a,
  opacity = 0.32,
  threshold = 22,
) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const lineMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    clippingPlanes,
  });
  const lines = new THREE.LineSegments(edges, lineMat);
  lines.userData.isEdgeOutline = true;
  lines.userData.defaultColor = colorHex;
  lines.userData.defaultOpacity = opacity;
  mesh.add(lines);
}

function createRoundedRectShape(w: number, d: number, rFactor = 0.09): THREE.Shape {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const r = Math.min(hw, hd) * rFactor;
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

function createHollowRingExtrude(
  outerR: number,
  innerR: number,
  height: number,
  arcAngle = Math.PI * 2,
): THREE.BufferGeometry {
  const safeOuter = Math.max(0.12, outerR);
  const safeInner = Math.max(0.04, Math.min(safeOuter * 0.88, innerR));
  const shape = new THREE.Shape();
  if (arcAngle >= Math.PI * 1.99) {
    shape.absarc(0, 0, safeOuter, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, safeInner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  } else {
    const start = Math.PI * 0.25;
    const end = start + arcAngle;
    shape.moveTo(Math.cos(start) * safeInner, Math.sin(start) * safeInner);
    shape.lineTo(Math.cos(start) * safeOuter, Math.sin(start) * safeOuter);
    shape.absarc(0, 0, safeOuter, start, end, false);
    shape.lineTo(Math.cos(end) * safeInner, Math.sin(end) * safeInner);
    shape.absarc(0, 0, safeInner, end, start, true);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.06, height),
    bevelEnabled: true,
    bevelThickness: Math.min(0.018, height * 0.08),
    bevelSize: Math.min(0.015, safeOuter * 0.04),
    bevelSegments: 2,
    curveSegments: 36,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

function buildCustomExtrudeGeometry(
  profile2d: [number, number][] | undefined,
  sx: number,
  sy: number,
  sz: number,
  extrudeAxis: 'x' | 'y' | 'z' = 'z',
): THREE.BufferGeometry {
  const cleanPts: THREE.Vector2[] = [];
  if (Array.isArray(profile2d)) {
    for (const pair of profile2d) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const x = Number(pair[0]);
      const y = Number(pair[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const cx = clamp(x, -3.4, 3.4);
      const cy = clamp(y, -3.4, 3.4);
      const prev = cleanPts[cleanPts.length - 1];
      if (!prev || Math.hypot(cx - prev.x, cy - prev.y) > 0.015) {
        cleanPts.push(new THREE.Vector2(cx, cy));
      }
    }
  }
  if (
    cleanPts.length > 2 &&
    Math.hypot(
      cleanPts[0].x - cleanPts[cleanPts.length - 1].x,
      cleanPts[0].y - cleanPts[cleanPts.length - 1].y,
    ) < 0.015
  ) {
    cleanPts.pop();
  }

  let shape: THREE.Shape;
  if (cleanPts.length >= 3) {
    shape = new THREE.Shape(cleanPts);
    shape.closePath();
  } else {
    shape = createRoundedRectShape(sx, sy, 0.08);
  }

  const depth =
    extrudeAxis === 'x'
      ? Math.max(0.08, sx)
      : extrudeAxis === 'y'
        ? Math.max(0.08, sy)
        : Math.max(0.08, sz);

  const bevel = Math.min(0.02, depth * 0.12);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 24,
  });

  if (extrudeAxis === 'x') {
    geo.rotateY(Math.PI / 2);
  } else if (extrudeAxis === 'y') {
    geo.rotateX(-Math.PI / 2);
  }
  geo.center();
  return geo;
}

function buildCustomLatheGeometry(
  latheProfile: [number, number][] | undefined,
  sx: number,
  sy: number,
  sz: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  if (Array.isArray(latheProfile)) {
    for (const pair of latheProfile) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const r = Number(pair[0]);
      const y = Number(pair[1]);
      if (!Number.isFinite(r) || !Number.isFinite(y)) continue;
      const cr = clamp(Math.abs(r), 0, 2.8);
      const cy = clamp(y, -2.8, 2.8);
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(cr - prev.x, cy - prev.y) > 0.01) {
        pts.push(new THREE.Vector2(cr, cy));
      }
    }
  }

  if (pts.length >= 3) {
    const geo = new THREE.LatheGeometry(pts, 36);
    geo.center();
    return geo;
  }

  // Fallback clean chamfered cylinder
  const r = Math.max(sx, sz) * 0.48;
  const fallbackPts = [
    new THREE.Vector2(0, -sy * 0.5),
    new THREE.Vector2(r * 0.94, -sy * 0.5),
    new THREE.Vector2(r, -sy * 0.44),
    new THREE.Vector2(r, sy * 0.44),
    new THREE.Vector2(r * 0.94, sy * 0.5),
    new THREE.Vector2(0, sy * 0.5),
  ];
  const geo = new THREE.LatheGeometry(fallbackPts, 36);
  geo.center();
  return geo;
}

function buildCustomTubeGroup(
  tubePath: [number, number, number][] | undefined,
  tubeRadius: number | undefined,
  sx: number,
  sy: number,
  sz: number,
): { tubeGeo: THREE.BufferGeometry; startPt: THREE.Vector3; endPt: THREE.Vector3; radius: number } {
  const pts: THREE.Vector3[] = [];
  if (Array.isArray(tubePath)) {
    for (const triple of tubePath) {
      if (!Array.isArray(triple) || triple.length < 3) continue;
      const x = Number(triple[0]);
      const y = Number(triple[1]);
      const z = Number(triple[2]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const v = new THREE.Vector3(clamp(x, -3.5, 3.5), clamp(y, -3.5, 3.5), clamp(z, -3.5, 3.5));
      const prev = pts[pts.length - 1];
      if (!prev || v.distanceTo(prev) > 0.02) {
        pts.push(v);
      }
    }
  }

  const finalPts =
    pts.length >= 2
      ? pts
      : [
          new THREE.Vector3(-sx * 0.5, 0, 0),
          new THREE.Vector3(0, sy * 0.25, sz * 0.12),
          new THREE.Vector3(sx * 0.5, 0, 0),
        ];

  const curve = new THREE.CatmullRomCurve3(finalPts);
  const radius = clamp(
    typeof tubeRadius === 'number' && Number.isFinite(tubeRadius)
      ? tubeRadius
      : Math.min(sx, sy, sz) * 0.22,
    0.03,
    0.35,
  );
  const tubularSegments = Math.max(24, finalPts.length * 12);
  const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, 16, false);

  return {
    tubeGeo,
    startPt: finalPts[0],
    endPt: finalPts[finalPts.length - 1],
    radius,
  };
}

function createSpurGearGeometry(outerR: number, thickness: number): THREE.BufferGeometry {
  const teeth = Math.max(10, Math.min(20, Math.round(outerR * 18)));
  const rootR = outerR * 0.82;
  const boreR = outerR * 0.32;
  const shape = new THREE.Shape();

  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.78;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.06, thickness),
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

function createSlottedRailGeometry(sx: number, sy: number, sz: number): THREE.BufferGeometry {
  // Precision C-channel / T-slot cross-section extruded along X
  const hw = sz * 0.5;
  const hh = sy * 0.5;
  const wall = Math.min(sz, sy) * 0.2;
  const lip = sz * 0.16;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, hh);
  s.lineTo(hw - lip, hh);
  s.lineTo(hw - lip, hh - wall);
  s.lineTo(hw - wall, hh - wall);
  s.lineTo(hw - wall, -hh + wall);
  s.lineTo(-hw + wall, -hh + wall);
  s.lineTo(-hw + wall, hh - wall);
  s.lineTo(-hw + lip, hh - wall);
  s.lineTo(-hw + lip, hh);
  s.lineTo(-hw, hh);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.15, sx),
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geo.rotateY(Math.PI / 2);
  geo.center();
  return geo;
}

function createBracketLGeometry(sx: number, sy: number, sz: number): THREE.BufferGeometry {
  const t = Math.max(0.07, Math.min(sx, sy) * 0.22);
  const s = new THREE.Shape();
  s.moveTo(-sx * 0.5, -sy * 0.5);
  s.lineTo(sx * 0.5, -sy * 0.5);
  s.lineTo(sx * 0.5, -sy * 0.5 + t);
  s.lineTo(-sx * 0.5 + t * 1.45, -sy * 0.5 + t);
  s.lineTo(-sx * 0.5 + t, -sy * 0.5 + t * 1.45);
  s.lineTo(-sx * 0.5 + t, sy * 0.5);
  s.lineTo(-sx * 0.5, sy * 0.5);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.08, sz),
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createCurvedArchGeometry(sx: number, sy: number, sz: number): THREE.BufferGeometry {
  const outerR = sx * 0.5;
  const thick = Math.max(0.08, Math.min(sx, sy) * 0.24);
  const innerR = Math.max(0.08, outerR - thick);
  const legH = Math.max(0.05, sy - outerR);

  const s = new THREE.Shape();
  s.moveTo(-outerR, -sy * 0.5);
  s.lineTo(-outerR, -sy * 0.5 + legH);
  s.absarc(0, -sy * 0.5 + legH, outerR, Math.PI, 0, true);
  s.lineTo(outerR, -sy * 0.5);
  s.lineTo(innerR, -sy * 0.5);
  s.lineTo(innerR, -sy * 0.5 + legH);
  s.absarc(0, -sy * 0.5 + legH, innerR, 0, Math.PI, false);
  s.lineTo(-innerR, -sy * 0.5);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.08, sz),
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 28,
  });
  geo.center();
  return geo;
}

function createParabolicDishGeometry(outerR: number, depth: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 12;
  const wall = Math.max(0.04, depth * 0.14);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = t * outerR;
    const y = -depth * 0.5 + t * t * depth;
    pts.push(new THREE.Vector2(r, y));
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const r = t * outerR;
    const y = -depth * 0.5 + t * t * depth - wall;
    pts.push(new THREE.Vector2(Math.max(0, r - wall * 0.35), y));
  }
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.center();
  return geo;
}

function createSteppedShaftGeometry(outerR: number, lengthY: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0, -lengthY * 0.5),
    new THREE.Vector2(outerR * 0.58, -lengthY * 0.5),
    new THREE.Vector2(outerR * 0.62, -lengthY * 0.45),
    new THREE.Vector2(outerR * 0.62, -lengthY * 0.24),
    new THREE.Vector2(outerR, -lengthY * 0.22),
    new THREE.Vector2(outerR, lengthY * 0.22),
    new THREE.Vector2(outerR * 0.62, lengthY * 0.24),
    new THREE.Vector2(outerR * 0.62, lengthY * 0.45),
    new THREE.Vector2(outerR * 0.58, lengthY * 0.5),
    new THREE.Vector2(0, lengthY * 0.5),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.center();
  return geo;
}

export function buildCompositePartGroup(
  part: Blueprint3DPart,
  textures: ProceduralTextureBundle,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[] = [],
): {
  group: THREE.Group;
  interactiveMeshes: THREE.Mesh[];
  primaryMaterial: THREE.MeshStandardMaterial;
} {
  const rootGroup = new THREE.Group();
  const unitGroup = new THREE.Group();

  const dims = Array.isArray(part.dimensions) ? part.dimensions : [1, 1, 1];
  const sx = clamp(Math.abs(Number(dims[0]) || 1), 0.14, 4.4);
  const sy = clamp(Math.abs(Number(dims[1]) || 1), 0.1, 4.4);
  const sz = clamp(Math.abs(Number(dims[2]) || 1), 0.14, 4.4);

  const primaryMat = buildPrimaryMaterial(part, textures, isSoftwareGl, clippingPlanes);
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.82,
    roughness: 0.28,
    side: THREE.DoubleSide,
    clippingPlanes,
    clipShadows: true,
  });
  const gasketMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.05,
    roughness: 0.82,
    side: THREE.DoubleSide,
    clippingPlanes,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: safeColor(part.colorHex, '#2563eb').clone().offsetHSL(0, 0.04, 0.08),
    metalness: 0.3,
    roughness: 0.36,
    side: THREE.DoubleSide,
    clippingPlanes,
    clipShadows: true,
  });

  const interactiveMeshes: THREE.Mesh[] = [];
  const registerMesh = (mesh: THREE.Mesh, isPrimary = false, targetParent: THREE.Group = unitGroup) => {
    mesh.castShadow = !part.isMissingPiece;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mesh.userData = {
      partId: part.id,
      isPrimary,
      baseColorHex: mat.color.getHex(),
      originalEmissive: mat.emissive.getHex(),
      originalOpacity: mat.opacity,
      originalTransparent: mat.transparent,
    };
    targetParent.add(mesh);
    interactiveMeshes.push(mesh);
    return mesh;
  };

  if (part.isMissingPiece || part.materialStyle === 'wireframe_missing') {
    const missingGeo =
      part.shape === 'custom_extrude' && Array.isArray(part.profile2d) && part.profile2d.length >= 3
        ? buildCustomExtrudeGeometry(part.profile2d, sx, sy, sz, part.extrudeAxis || 'z')
        : part.shape === 'custom_lathe' && Array.isArray(part.latheProfile) && part.latheProfile.length >= 3
          ? buildCustomLatheGeometry(part.latheProfile, sx, sy, sz)
          : (() => {
              const s = createRoundedRectShape(sx, sz, 0.08);
              const g = new THREE.ExtrudeGeometry(s, {
                depth: Math.max(0.1, sy * 0.9),
                bevelEnabled: true,
                bevelThickness: 0.015,
                bevelSize: 0.015,
                bevelSegments: 1,
              });
              g.rotateX(Math.PI / 2);
              g.center();
              return g;
            })();

    const core = registerMesh(new THREE.Mesh(missingGeo, primaryMat), true);
    addTechnicalEdges(core, clippingPlanes, 0xd97706, 0.95, 14);

    const wireCage = new THREE.Mesh(
      new THREE.BoxGeometry(sx * 1.03, sy * 1.03, sz * 1.03),
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0x92400e,
        emissiveIntensity: 0.35,
        wireframe: true,
        transparent: true,
        opacity: 0.5,
        clippingPlanes,
      }),
    );
    registerMesh(wireCage, false);
    rootGroup.add(unitGroup);
    return { group: rootGroup, interactiveMeshes, primaryMaterial: primaryMat };
  }

  switch (part.shape) {
    case 'custom_extrude': {
      const geo = buildCustomExtrudeGeometry(part.profile2d, sx, sy, sz, part.extrudeAxis || 'z');
      const mesh = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(mesh, clippingPlanes, 0x0f172a, 0.32, 22);
      break;
    }

    case 'custom_lathe': {
      const geo = buildCustomLatheGeometry(part.latheProfile, sx, sy, sz);
      const mesh = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(mesh, clippingPlanes, 0x0f172a, 0.24, 28);
      break;
    }

    case 'custom_tube':
    case 'tube': {
      const { tubeGeo, startPt, endPt, radius } = buildCustomTubeGroup(
        part.tubePath,
        part.tubeRadius,
        sx,
        sy,
        sz,
      );
      const tubeMesh = registerMesh(new THREE.Mesh(tubeGeo, primaryMat), true);
      addTechnicalEdges(tubeMesh, clippingPlanes, 0x0f172a, 0.2, 35);

      const capGeo = new THREE.SphereGeometry(radius * 1.04, 14, 10);
      const startCap = new THREE.Mesh(capGeo, darkMetalMat);
      startCap.position.copy(startPt);
      registerMesh(startCap);
      const endCap = new THREE.Mesh(capGeo.clone(), darkMetalMat);
      endCap.position.copy(endPt);
      registerMesh(endCap);
      break;
    }

    case 'gear_wheel': {
      const outerR = Math.max(sx, sz) * 0.5;
      const geo = createSpurGearGeometry(outerR, sy);
      const gear = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(gear, clippingPlanes, 0x0f172a, 0.34, 22);

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR * 0.42, outerR * 0.42, sy * 1.25, 24),
        darkMetalMat,
      );
      registerMesh(hub);
      break;
    }

    case 'slotted_rail': {
      const geo = createSlottedRailGeometry(sx, sy, sz);
      const rail = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(rail, clippingPlanes, 0x0f172a, 0.32, 20);
      break;
    }

    case 'bracket_l': {
      const geo = createBracketLGeometry(sx, sy, sz);
      const bracket = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(bracket, clippingPlanes, 0x0f172a, 0.32, 22);
      break;
    }

    case 'curved_arch': {
      const geo = createCurvedArchGeometry(sx, sy, sz);
      const arch = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(arch, clippingPlanes, 0x0f172a, 0.3, 24);
      break;
    }

    case 'parabolic_dish': {
      const outerR = Math.max(sx, sz) * 0.5;
      const geo = createParabolicDishGeometry(outerR, sy);
      const dish = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(dish, clippingPlanes, 0x0f172a, 0.24, 28);

      const feedRod = new THREE.Mesh(
        new THREE.CylinderGeometry(outerR * 0.06, outerR * 0.09, sy * 0.9, 16),
        darkMetalMat,
      );
      feedRod.position.y = sy * 0.22;
      registerMesh(feedRod);
      break;
    }

    case 'stepped_shaft': {
      const r = Math.max(sx, sz) * 0.5;
      const geo = createSteppedShaftGeometry(r, sy);
      const shaft = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(shaft, clippingPlanes, 0x0f172a, 0.26, 26);
      break;
    }

    case 'hex_bolt': {
      const r = Math.max(sx, sz) * 0.45;
      const headH = Math.max(0.08, sy * 0.3);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r, headH, 6), primaryMat);
      head.position.y = sy * 0.5 - headH * 0.5;
      registerMesh(head, true);
      addTechnicalEdges(head, clippingPlanes, 0x0f172a, 0.38, 18);

      const shank = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.56, r * 0.56, sy * 0.72, 20),
        darkMetalMat,
      );
      shank.position.y = -sy * 0.14;
      registerMesh(shank);
      break;
    }

    case 'cutaway_shell': {
      const outerR = Math.max(sx, sz) * 0.5;
      const innerR = outerR * 0.8;
      const shellGeo = createHollowRingExtrude(outerR, innerR, sy, Math.PI * 1.5);
      const shell = registerMesh(new THREE.Mesh(shellGeo, primaryMat), true);
      addTechnicalEdges(shell, clippingPlanes, 0x0f172a, 0.32, 22);
      break;
    }

    case 'hollow_pipe': {
      const outerR = Math.max(sx, sz) * 0.5;
      const innerR = outerR * 0.74;
      const pipeGeo = createHollowRingExtrude(outerR, innerR, sy, Math.PI * 2);
      const pipe = registerMesh(new THREE.Mesh(pipeGeo, primaryMat), true);
      addTechnicalEdges(pipe, clippingPlanes, 0x0f172a, 0.26, 25);
      break;
    }

    case 'flanged_collar': {
      const outerR = Math.max(sx, sz) * 0.5;
      const innerR = outerR * 0.58;
      const bodyGeo = createHollowRingExtrude(outerR, innerR, sy * 0.72, Math.PI * 2);
      const body = registerMesh(new THREE.Mesh(bodyGeo, primaryMat), true);
      addTechnicalEdges(body, clippingPlanes, 0x0f172a, 0.3, 24);

      const gasketGeo = new THREE.TorusGeometry(innerR * 1.02, Math.max(0.025, outerR * 0.065), 12, 32);
      gasketGeo.rotateX(Math.PI / 2);
      const gasket = new THREE.Mesh(gasketGeo, gasketMat);
      gasket.position.y = sy * 0.28;
      registerMesh(gasket);

      const boltCount = 6;
      const boltR = (outerR + innerR) * 0.52;
      const boltGeo = new THREE.CylinderGeometry(0.04, 0.04, sy * 0.86, 6);
      for (let i = 0; i < boltCount; i++) {
        const ang = (i / boltCount) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, darkMetalMat);
        bolt.position.set(Math.cos(ang) * boltR, sy * 0.06, Math.sin(ang) * boltR);
        registerMesh(bolt);
      }
      break;
    }

    case 'finned_heatsink': {
      const baseShape = createRoundedRectShape(sx, sz, 0.08);
      const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
        depth: Math.max(0.07, sy * 0.24),
        bevelEnabled: true,
        bevelThickness: 0.016,
        bevelSize: 0.016,
        bevelSegments: 2,
      });
      baseGeo.rotateX(Math.PI / 2);
      baseGeo.center();
      const base = registerMesh(new THREE.Mesh(baseGeo, primaryMat), true);
      base.position.y = -sy * 0.34;
      addTechnicalEdges(base, clippingPlanes, 0x0f172a, 0.26, 25);

      const finCount = Math.max(4, Math.min(10, Math.round(sx * 3.5)));
      const finThickness = Math.min(0.055, (sx * 0.44) / finCount);
      const finGeo = new THREE.BoxGeometry(finThickness, sy * 0.72, sz * 0.88);
      for (let i = 0; i < finCount; i++) {
        const t = finCount === 1 ? 0 : i / (finCount - 1) - 0.5;
        const fin = new THREE.Mesh(finGeo, primaryMat);
        fin.position.set(t * sx * 0.82, sy * 0.12, 0);
        registerMesh(fin);
      }
      break;
    }

    case 'layered_panel': {
      const layerH = Math.max(0.055, sy / 3.15);
      const s1 = new THREE.Mesh(
        new THREE.ExtrudeGeometry(createRoundedRectShape(sx, sz, 0.06), {
          depth: layerH,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.012,
          bevelSegments: 2,
        }),
        darkMetalMat,
      );
      s1.geometry.rotateX(Math.PI / 2);
      s1.geometry.center();
      s1.position.y = -layerH * 1.04;
      registerMesh(s1);
      addTechnicalEdges(s1, clippingPlanes, 0x0f172a, 0.24, 24);

      const s2 = new THREE.Mesh(
        new THREE.ExtrudeGeometry(createRoundedRectShape(sx * 0.96, sz * 0.96, 0.06), {
          depth: layerH * 1.04,
          bevelEnabled: true,
          bevelThickness: 0.01,
          bevelSize: 0.01,
          bevelSegments: 1,
        }),
        primaryMat,
      );
      s2.geometry.rotateX(Math.PI / 2);
      s2.geometry.center();
      registerMesh(s2, true);
      addTechnicalEdges(s2, clippingPlanes, 0x0f172a, 0.28, 24);

      const s3 = new THREE.Mesh(
        new THREE.ExtrudeGeometry(createRoundedRectShape(sx * 0.92, sz * 0.88, 0.06), {
          depth: layerH * 0.92,
          bevelEnabled: true,
          bevelThickness: 0.012,
          bevelSize: 0.012,
          bevelSegments: 2,
        }),
        accentMat,
      );
      s3.geometry.rotateX(Math.PI / 2);
      s3.geometry.center();
      s3.position.set(0, layerH * 1.04, 0);
      registerMesh(s3);
      addTechnicalEdges(s3, clippingPlanes, 0x0f172a, 0.26, 24);
      break;
    }

    case 'nozzle_valve': {
      const r = Math.max(sx, sz) * 0.48;
      const pts = [
        new THREE.Vector2(r * 0.22, -sy * 0.5),
        new THREE.Vector2(r * 0.95, -sy * 0.5),
        new THREE.Vector2(r * 0.95, -sy * 0.34),
        new THREE.Vector2(r * 0.52, -sy * 0.24),
        new THREE.Vector2(r * 0.4, 0),
        new THREE.Vector2(r * 0.72, sy * 0.38),
        new THREE.Vector2(r * 0.84, sy * 0.5),
        new THREE.Vector2(r * 0.58, sy * 0.5),
        new THREE.Vector2(r * 0.24, sy * 0.05),
      ];
      const latheGeo = new THREE.LatheGeometry(pts, 32);
      const body = registerMesh(new THREE.Mesh(latheGeo, primaryMat), true);
      addTechnicalEdges(body, clippingPlanes, 0x0f172a, 0.22, 28);
      break;
    }

    case 'spring_coil': {
      const coilR = Math.max(sx, sz) * 0.4;
      const turns = 5.5;
      const pts: THREE.Vector3[] = [];
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = t * turns * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(ang) * coilR,
            (t - 0.5) * sy * 0.88,
            Math.sin(ang) * coilR,
          ),
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 72, Math.max(0.032, coilR * 0.12), 10, false);
      registerMesh(new THREE.Mesh(tubeGeo, primaryMat), true);
      break;
    }

    case 'sensor_module': {
      const boxShape = createRoundedRectShape(sx, sz, 0.14);
      const bodyGeo = new THREE.ExtrudeGeometry(boxShape, {
        depth: sy * 0.88,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.022,
        bevelSegments: 2,
      });
      bodyGeo.rotateX(Math.PI / 2);
      bodyGeo.center();
      const body = registerMesh(new THREE.Mesh(bodyGeo, primaryMat), true);
      addTechnicalEdges(body, clippingPlanes, 0x0f172a, 0.3, 22);

      const bezelR = Math.min(sx, sy) * 0.28;
      const bezel = new THREE.Mesh(
        new THREE.CylinderGeometry(bezelR, bezelR * 1.08, sz * 0.22, 24),
        darkMetalMat,
      );
      bezel.rotation.x = Math.PI / 2;
      bezel.position.z = sz * 0.48;
      registerMesh(bezel);

      const lens = new THREE.Mesh(
        new THREE.SphereGeometry(bezelR * 0.78, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
        new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          roughness: 0.08,
          metalness: 0.1,
          clearcoat: 1,
          clippingPlanes,
        }),
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.z = sz * 0.52;
      registerMesh(lens);
      break;
    }

    case 'mesh_grid': {
      const frame = new THREE.Shape();
      frame.moveTo(-sx * 0.5, -sz * 0.5);
      frame.lineTo(sx * 0.5, -sz * 0.5);
      frame.lineTo(sx * 0.5, sz * 0.5);
      frame.lineTo(-sx * 0.5, sz * 0.5);
      frame.closePath();
      const hole = new THREE.Path();
      const inset = Math.min(sx, sz) * 0.12;
      hole.moveTo(-sx * 0.5 + inset, -sz * 0.5 + inset);
      hole.lineTo(-sx * 0.5 + inset, sz * 0.5 - inset);
      hole.lineTo(sx * 0.5 - inset, sz * 0.5 - inset);
      hole.lineTo(sx * 0.5 - inset, -sz * 0.5 + inset);
      hole.closePath();
      frame.holes.push(hole);

      const frameGeo = new THREE.ExtrudeGeometry(frame, {
        depth: Math.max(0.06, sy * 0.84),
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 1,
      });
      frameGeo.rotateX(Math.PI / 2);
      frameGeo.center();
      const frameMesh = registerMesh(new THREE.Mesh(frameGeo, darkMetalMat), true);
      addTechnicalEdges(frameMesh, clippingPlanes, 0x0f172a, 0.3, 22);

      const barCount = 5;
      const xBarGeo = new THREE.BoxGeometry(sx - inset * 1.8, sy * 0.35, 0.03);
      const zBarGeo = new THREE.BoxGeometry(0.03, sy * 0.35, sz - inset * 1.8);
      for (let i = 0; i < barCount; i++) {
        const f = (i / (barCount - 1) - 0.5) * 0.72;
        const bx = new THREE.Mesh(xBarGeo, primaryMat);
        bx.position.z = f * sz;
        registerMesh(bx);
        const bz = new THREE.Mesh(zBarGeo, primaryMat);
        bz.position.x = f * sx;
        registerMesh(bz);
      }
      break;
    }

    case 'cylinder': {
      // Clean chamfered machined cylinder (no arbitrary ribs)
      const r = Math.max(sx, sz) * 0.5;
      const bevel = Math.min(0.025, r * 0.08, sy * 0.08);
      const pts = [
        new THREE.Vector2(0, -sy * 0.5),
        new THREE.Vector2(r - bevel, -sy * 0.5),
        new THREE.Vector2(r, -sy * 0.5 + bevel),
        new THREE.Vector2(r, sy * 0.5 - bevel),
        new THREE.Vector2(r - bevel, sy * 0.5),
        new THREE.Vector2(0, sy * 0.5),
      ];
      const cylGeo = new THREE.LatheGeometry(pts, 36);
      const cyl = registerMesh(new THREE.Mesh(cylGeo, primaryMat), true);
      addTechnicalEdges(cyl, clippingPlanes, 0x0f172a, 0.24, 28);
      break;
    }

    case 'cone': {
      // Clean precision cone / frustum
      const r = Math.max(sx, sz) * 0.5;
      const pts = [
        new THREE.Vector2(0, -sy * 0.5),
        new THREE.Vector2(r, -sy * 0.5),
        new THREE.Vector2(r, -sy * 0.45),
        new THREE.Vector2(r * 0.08, sy * 0.48),
        new THREE.Vector2(0, sy * 0.5),
      ];
      const coneGeo = new THREE.LatheGeometry(pts, 32);
      const cone = registerMesh(new THREE.Mesh(coneGeo, primaryMat), true);
      addTechnicalEdges(cone, clippingPlanes, 0x0f172a, 0.24, 28);
      break;
    }

    case 'torus': {
      // Clean precision ring / torus (no arbitrary clamping blocks)
      const majorR = Math.max(sx, sz) * 0.44;
      const minorR = Math.max(0.055, Math.min(majorR * 0.45, sy * 0.35));
      const torusGeo = new THREE.TorusGeometry(majorR, minorR, 20, 44);
      torusGeo.rotateX(Math.PI / 2);
      const torus = registerMesh(new THREE.Mesh(torusGeo, primaryMat), true);
      addTechnicalEdges(torus, clippingPlanes, 0x0f172a, 0.18, 35);
      break;
    }

    case 'sphere': {
      // Clean precision sphere / dome
      const r = Math.max(sx, sy, sz) * 0.5;
      const sphereGeo = new THREE.SphereGeometry(r, 32, 22);
      sphereGeo.scale(sx / (r * 2), sy / (r * 2), sz / (r * 2));
      registerMesh(new THREE.Mesh(sphereGeo, primaryMat), true);
      break;
    }

    case 'plate': {
      // Clean chamfered structural plate (no arbitrary corner bosses)
      const shape = createRoundedRectShape(sx, sz, 0.08);
      const bevel = Math.min(0.018, sy * 0.15);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.04, sy - bevel * 2),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      geo.rotateX(Math.PI / 2);
      geo.center();
      const plate = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(plate, clippingPlanes, 0x0f172a, 0.3, 22);
      break;
    }

    case 'box':
    default: {
      // Clean chamfered CAD block / housing (no arbitrary inspection hatch)
      const shape = createRoundedRectShape(sx, sz, 0.06);
      const bevel = Math.min(0.02, Math.min(sx, sy, sz) * 0.08);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.06, sy - bevel * 2),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      geo.rotateX(Math.PI / 2);
      geo.center();
      const body = registerMesh(new THREE.Mesh(geo, primaryMat), true);
      addTechnicalEdges(body, clippingPlanes, 0x0f172a, 0.3, 22);
      break;
    }
  }

  // Optional circular radial pattern array (e.g., bolts, blades, fins, antenna elements)
  const radialCount =
    typeof part.radialCount === 'number' && Number.isFinite(part.radialCount)
      ? Math.round(clamp(part.radialCount, 1, 12))
      : 1;
  const radialRadius =
    typeof part.radialRadius === 'number' && Number.isFinite(part.radialRadius)
      ? clamp(Math.abs(part.radialRadius), 0.15, 2.4)
      : 0;

  if (radialCount >= 2 && radialRadius > 0.05) {
    for (let i = 0; i < radialCount; i++) {
      const ang = (i / radialCount) * Math.PI * 2;
      const instance = i === 0 ? unitGroup : unitGroup.clone(true);
      instance.position.set(Math.cos(ang) * radialRadius, 0, Math.sin(ang) * radialRadius);
      instance.rotation.y = -ang;
      if (i > 0) {
        instance.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.layers.enable(1);
            interactiveMeshes.push(m);
          }
        });
      }
      rootGroup.add(instance);
    }
  } else {
    rootGroup.add(unitGroup);
  }

  return { group: rootGroup, interactiveMeshes, primaryMaterial: primaryMat };
}

export function buildMathSurfaceGroup(surface: MathSurface3D): {
  group: THREE.Group;
  surfaceMesh: THREE.Mesh;
  thresholdPlane: THREE.Mesh | null;
  missingZone: THREE.Mesh;
} {
  const group = new THREE.Group();
  const segs = 28;
  const span = 4.2;

  const [xMin, xMaxRaw] = Array.isArray(surface.xRange) ? surface.xRange : [0, 10];
  const [yMin, yMaxRaw] = Array.isArray(surface.yRange) ? surface.yRange : [0, 10];
  const xMax = xMaxRaw > xMin ? xMaxRaw : xMin + 10;
  const yMax = yMaxRaw > yMin ? yMaxRaw : yMin + 10;

  const xVar = surface.xVar || 'x';
  const yVar = surface.yVar || 'y';

  const rawZ: number[] = [];
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let iy = 0; iy <= segs; iy++) {
    const ty = iy / segs;
    const yVal = yMin + ty * (yMax - yMin);
    for (let ix = 0; ix <= segs; ix++) {
      const tx = ix / segs;
      const xVal = xMin + tx * (xMax - xMin);
      const val = evaluateMathExpression(surface.evaluableFormula, {
        [xVar]: xVal,
        [yVar]: yVal,
        x: xVal,
        y: yVal,
      });
      const z =
        val !== null && Number.isFinite(val) ? val : Math.sin(tx * 3.1) * Math.cos(ty * 2.5) + 1.5;
      rawZ.push(z);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  const zSpan = Math.max(1e-5, maxZ - minZ);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const cSafe = new THREE.Color(0x059669);
  const cMid = new THREE.Color(0x2563eb);
  const cHigh = new THREE.Color(0xdc2626);
  const tmpColor = new THREE.Color();

  for (let iy = 0; iy <= segs; iy++) {
    const ty = iy / segs;
    const pz = (ty - 0.5) * span;
    for (let ix = 0; ix <= segs; ix++) {
      const tx = ix / segs;
      const px = (tx - 0.5) * span;
      const normH = (rawZ[iy * (segs + 1) + ix] - minZ) / zSpan;
      const py = 0.35 + normH * 2.3;
      positions.push(px, py, pz);

      if (normH < 0.5) {
        tmpColor.copy(cSafe).lerp(cMid, normH * 2);
      } else {
        tmpColor.copy(cMid).lerp(cHigh, (normH - 0.5) * 2);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (let iy = 0; iy < segs; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iy * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  surfGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  surfGeo.setIndex(indices);
  surfGeo.computeVertexNormals();

  const surfMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.38,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const surfaceMesh = new THREE.Mesh(surfGeo, surfMat);
  surfaceMesh.castShadow = true;
  surfaceMesh.receiveShadow = true;
  group.add(surfaceMesh);

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    wireframe: true,
    transparent: true,
    opacity: 0.14,
  });
  const wireOverlay = new THREE.Mesh(surfGeo, wireMat);
  wireOverlay.position.y = 0.006;
  group.add(wireOverlay);

  let thresholdPlane: THREE.Mesh | null = null;
  if (typeof surface.safeThresholdZ === 'number' && Number.isFinite(surface.safeThresholdZ)) {
    const normT = Math.max(0.05, Math.min(0.95, (surface.safeThresholdZ - minZ) / zSpan));
    const planeY = 0.35 + normT * 2.3;
    thresholdPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(span + 0.3, span + 0.3),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    thresholdPlane.rotation.x = -Math.PI / 2;
    thresholdPlane.position.y = planeY;
    thresholdPlane.userData.baseY = planeY;
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(thresholdPlane.geometry),
      new THREE.LineBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.7 }),
    );
    thresholdPlane.add(edge);
    group.add(thresholdPlane);
  }

  const missingZone = new THREE.Mesh(
    new THREE.BoxGeometry(span * 0.34, 2.4, span * 0.34),
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    }),
  );
  missingZone.position.set(span * 0.34, 1.5, -span * 0.34);
  missingZone.userData.basePos = missingZone.position.clone();
  group.add(missingZone);

  const axisMat = new THREE.LineBasicMaterial({ color: 0x475569 });
  const half = span * 0.52;
  const axesGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-half, 0.2, -half),
    new THREE.Vector3(half, 0.2, -half),
    new THREE.Vector3(-half, 0.2, -half),
    new THREE.Vector3(-half, 2.8, -half),
    new THREE.Vector3(-half, 0.2, -half),
    new THREE.Vector3(-half, 0.2, half),
  ]);
  group.add(new THREE.LineSegments(axesGeo, axisMat));

  return { group, surfaceMesh, thresholdPlane, missingZone };
}
