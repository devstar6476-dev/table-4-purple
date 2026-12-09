import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, Download, Layers, Tag } from 'lucide-react';
import type { DiagramCallout, VolumeBlueprint, VolumeComponentSpec } from '../types';

interface PatentVolumeViewerProps {
  sourceImageUrl: string;
  blueprint: VolumeBlueprint;
  diagramCallouts?: DiagramCallout[];
  selectedNumeral?: string | null;
  onSelectNumeral?: (numeral: string) => void;
}

type VolumeRenderMode = 'hybrid' | 'slices' | 'cutaway';
type CameraPreset = 'iso' | 'front' | 'top';
type LabelMode = 'full' | 'numeral' | 'off';

interface ResolvedAnnotation {
  key: string;
  numeral: string;
  name: string;
  role: string;
  colorHex: string;
  componentIndex: number;
  side: 1 | -1;
  anchorLocal: [number, number, number];
  elbowLocal: [number, number, number];
  tipLocal: [number, number, number];
  fallbackBasePos: [number, number, number];
}

interface ProcessedVolumeData {
  inkTexture: THREE.CanvasTexture;
  reliefColorTexture: THREE.CanvasTexture;
  reliefAlphaTexture: THREE.CanvasTexture;
  planeW: number;
  planeH: number;
  gridW: number;
  gridH: number;
  heightField: Float32Array;
}

const _vec3 = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _projPos = new THREE.Vector3();

function normalizeNumeral(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#/, '')
    .toLowerCase();
}

function buildProcessedVolumeData(imageSrc: string): Promise<ProcessedVolumeData | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const naturalW = Math.max(1, img.width);
      const naturalH = Math.max(1, img.height);
      const aspect = naturalW / naturalH;

      // Preserve exact diagram aspect ratio up to 1024px so thin 1-bit patent lines survive intact
      const maxTexDim = 1024;
      const texW = aspect >= 1 ? maxTexDim : Math.max(256, Math.round(maxTexDim * aspect));
      const texH = aspect >= 1 ? Math.max(256, Math.round(maxTexDim / aspect)) : maxTexDim;

      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = texW;
      srcCanvas.height = texH;
      const srcCtx = srcCanvas.getContext('2d');
      if (!srcCtx) {
        resolve(null);
        return;
      }

      srcCtx.fillStyle = '#ffffff';
      srcCtx.fillRect(0, 0, texW, texH);
      srcCtx.imageSmoothingEnabled = false;
      srcCtx.drawImage(img, 0, 0, texW, texH);

      const srcImg = srcCtx.getImageData(0, 0, texW, texH);
      const srcData = srcImg.data;
      const totalPx = texW * texH;

      // 1. Detect thin 1px/2px dark ink lines with generous luminance threshold + 1px dilation
      const rawInk = new Uint8Array(totalPx);
      for (let i = 0; i < totalPx; i++) {
        const p = i * 4;
        const lum = 0.299 * srcData[p] + 0.587 * srcData[p + 1] + 0.114 * srcData[p + 2];
        if (lum < 242) {
          rawInk[i] = 1;
        }
      }

      const inkMask = new Uint8Array(totalPx);
      for (let y = 0; y < texH; y++) {
        for (let x = 0; x < texW; x++) {
          const idx = y * texW + x;
          if (rawInk[idx]) {
            inkMask[idx] = 1;
            continue;
          }
          // 4-neighbor dilation keeps fine patent lines continuous in 3D
          if (
            (x > 0 && rawInk[idx - 1]) ||
            (x + 1 < texW && rawInk[idx + 1]) ||
            (y > 0 && rawInk[idx - texW]) ||
            (y + 1 < texH && rawInk[idx + texW])
          ) {
            inkMask[idx] = 1;
          }
        }
      }

      // Build crisp cyan-white ink slice texture (transparent paper, bright high-contrast lines)
      const inkCanvas = document.createElement('canvas');
      inkCanvas.width = texW;
      inkCanvas.height = texH;
      const inkCtx = inkCanvas.getContext('2d');
      if (!inkCtx) {
        resolve(null);
        return;
      }
      const inkImg = inkCtx.createImageData(texW, texH);
      const inkOut = inkImg.data;
      for (let i = 0; i < totalPx; i++) {
        const p = i * 4;
        if (inkMask[i]) {
          inkOut[p] = rawInk[i] ? 224 : 125;
          inkOut[p + 1] = rawInk[i] ? 242 : 211;
          inkOut[p + 2] = 254;
          inkOut[p + 3] = rawInk[i] ? 245 : 175;
        } else {
          inkOut[p + 3] = 0;
        }
      }
      inkCtx.putImageData(inkImg, 0, 0);

      // 2. Downsample to relief grid (max 168px) for fast BFS flood-fill + distance-field height extrusion
      const maxGrid = 168;
      const gridW = aspect >= 1 ? maxGrid : Math.max(48, Math.round(maxGrid * aspect));
      const gridH = aspect >= 1 ? Math.max(48, Math.round(maxGrid / aspect)) : maxGrid;
      const gridTotal = gridW * gridH;

      const gridInk = new Uint8Array(gridTotal);
      for (let gy = 0; gy < gridH; gy++) {
        const y0 = Math.floor((gy * texH) / gridH);
        const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * texH) / gridH));
        for (let gx = 0; gx < gridW; gx++) {
          const x0 = Math.floor((gx * texW) / gridW);
          const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * texW) / gridW));
          let hit = 0;
          for (let sy = y0; sy < y1 && !hit; sy++) {
            const row = sy * texW;
            for (let sx = x0; sx < x1; sx++) {
              if (rawInk[row + sx]) {
                hit = 1;
                break;
              }
            }
          }
          gridInk[gy * gridW + gx] = hit;
        }
      }

      // BFS flood fill from outer border to mark exterior paper vs solid closed diagram shapes
      const exterior = new Uint8Array(gridTotal);
      const queue = new Int32Array(gridTotal);
      let head = 0;
      let tail = 0;

      const trySeed = (idx: number) => {
        if (!gridInk[idx] && !exterior[idx]) {
          exterior[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < gridW; x++) {
        trySeed(x);
        trySeed((gridH - 1) * gridW + x);
      }
      for (let y = 0; y < gridH; y++) {
        trySeed(y * gridW);
        trySeed(y * gridW + (gridW - 1));
      }

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % gridW;
        const cy = (cur - cx) / gridW;
        if (cx > 0) trySeed(cur - 1);
        if (cx + 1 < gridW) trySeed(cur + 1);
        if (cy > 0) trySeed(cur - gridW);
        if (cy + 1 < gridH) trySeed(cur + gridW);
      }

      // Solid mask = ink OR enclosed interior shapes
      const solid = new Uint8Array(gridTotal);
      for (let i = 0; i < gridTotal; i++) {
        if (gridInk[i] || !exterior[i]) {
          solid[i] = 1;
        }
      }

      // 2-pass Chamfer distance transform from exterior boundary -> smooth organic 3D bulge
      const dist = new Float32Array(gridTotal);
      for (let i = 0; i < gridTotal; i++) {
        dist[i] = solid[i] ? 999 : 0;
      }
      for (let y = 0; y < gridH; y++) {
        for (let x = 0; x < gridW; x++) {
          const i = y * gridW + x;
          if (!solid[i]) continue;
          let d = dist[i];
          if (x > 0) d = Math.min(d, dist[i - 1] + 1);
          if (y > 0) d = Math.min(d, dist[i - gridW] + 1);
          if (x > 0 && y > 0) d = Math.min(d, dist[i - gridW - 1] + 1.41);
          dist[i] = d;
        }
      }
      for (let y = gridH - 1; y >= 0; y--) {
        for (let x = gridW - 1; x >= 0; x--) {
          const i = y * gridW + x;
          if (!solid[i]) continue;
          let d = dist[i];
          if (x + 1 < gridW) d = Math.min(d, dist[i + 1] + 1);
          if (y + 1 < gridH) d = Math.min(d, dist[i + gridW] + 1);
          if (x + 1 < gridW && y + 1 < gridH) d = Math.min(d, dist[i + gridW + 1] + 1.41);
          dist[i] = d;
        }
      }

      // Normalize height field with smooth saturation so thin struts and wide housings both extrude cleanly
      const heightField = new Float32Array(gridTotal);
      let maxD = 1;
      for (let i = 0; i < gridTotal; i++) {
        if (dist[i] > maxD && dist[i] < 999) maxD = dist[i];
      }
      const normCap = Math.max(4, Math.min(22, maxD));
      for (let i = 0; i < gridTotal; i++) {
        if (!solid[i]) {
          heightField[i] = 0;
        } else {
          const t = Math.min(1, dist[i] / normCap);
          heightField[i] = 0.22 + 0.78 * Math.sqrt(t);
        }
      }

      // Build relief color & alpha textures at full texW x texH resolution
      const reliefColorCanvas = document.createElement('canvas');
      reliefColorCanvas.width = texW;
      reliefColorCanvas.height = texH;
      const rcCtx = reliefColorCanvas.getContext('2d');

      const reliefAlphaCanvas = document.createElement('canvas');
      reliefAlphaCanvas.width = texW;
      reliefAlphaCanvas.height = texH;
      const raCtx = reliefAlphaCanvas.getContext('2d');

      if (!rcCtx || !raCtx) {
        resolve(null);
        return;
      }

      const rcImg = rcCtx.createImageData(texW, texH);
      const raImg = raCtx.createImageData(texW, texH);
      const rcOut = rcImg.data;
      const raOut = raImg.data;

      for (let y = 0; y < texH; y++) {
        const gy = Math.min(gridH - 1, Math.floor((y * gridH) / texH));
        for (let x = 0; x < texW; x++) {
          const gx = Math.min(gridW - 1, Math.floor((x * gridW) / texW));
          const i = y * texW + x;
          const p = i * 4;
          const gIdx = gy * gridW + gx;
          const isInk = inkMask[i] === 1;
          const isSolid = isInk || solid[gIdx] === 1;

          if (isInk) {
            rcOut[p] = 186;
            rcOut[p + 1] = 230;
            rcOut[p + 2] = 253;
            rcOut[p + 3] = 255;
            raOut[p] = raOut[p + 1] = raOut[p + 2] = 255;
            raOut[p + 3] = 255;
          } else if (isSolid) {
            const hVal = heightField[gIdx];
            const shade = Math.round(52 + hVal * 62);
            rcOut[p] = Math.round(shade * 0.65);
            rcOut[p + 1] = Math.round(shade * 0.95);
            rcOut[p + 2] = Math.min(255, Math.round(shade * 1.45));
            rcOut[p + 3] = 255;
            raOut[p] = raOut[p + 1] = raOut[p + 2] = 255;
            raOut[p + 3] = 255;
          } else {
            rcOut[p + 3] = 0;
            raOut[p] = raOut[p + 1] = raOut[p + 2] = 0;
            raOut[p + 3] = 255;
          }
        }
      }
      rcCtx.putImageData(rcImg, 0, 0);
      raCtx.putImageData(raImg, 0, 0);

      const inkTexture = new THREE.CanvasTexture(inkCanvas);
      inkTexture.colorSpace = THREE.SRGBColorSpace;
      inkTexture.needsUpdate = true;

      const reliefColorTexture = new THREE.CanvasTexture(reliefColorCanvas);
      reliefColorTexture.colorSpace = THREE.SRGBColorSpace;
      reliefColorTexture.needsUpdate = true;

      const reliefAlphaTexture = new THREE.CanvasTexture(reliefAlphaCanvas);
      reliefAlphaTexture.needsUpdate = true;

      // Exact aspect-preserved 3D plane dimensions
      const maxExtent = 3.5;
      const planeW = aspect >= 1 ? maxExtent : Math.max(1.4, maxExtent * aspect);
      const planeH = aspect >= 1 ? Math.max(1.2, maxExtent / aspect) : maxExtent;

      resolve({
        inkTexture,
        reliefColorTexture,
        reliefAlphaTexture,
        planeW,
        planeH,
        gridW,
        gridH,
        heightField,
      });
    };
    img.onerror = () => resolve(null);
    img.src = imageSrc;
  });
}

function buildSymmetricReliefGeometry(data: ProcessedVolumeData, depthHalf: number): THREE.BufferGeometry {
  const segX = Math.max(24, Math.min(140, data.gridW - 1));
  const segY = Math.max(24, Math.min(140, data.gridH - 1));

  const front = new THREE.PlaneGeometry(data.planeW, data.planeH, segX, segY);
  const fPos = front.attributes.position as THREE.BufferAttribute;
  const fUv = front.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < fPos.count; i++) {
    const u = fUv.getX(i);
    const v = 1 - fUv.getY(i);
    const gx = Math.min(data.gridW - 1, Math.max(0, Math.round(u * (data.gridW - 1))));
    const gy = Math.min(data.gridH - 1, Math.max(0, Math.round(v * (data.gridH - 1))));
    const h = data.heightField[gy * data.gridW + gx];
    fPos.setZ(i, h * depthHalf);
  }
  fPos.needsUpdate = true;
  front.computeVertexNormals();
  return front;
}

function createMaterialForSpec(
  spec: VolumeComponentSpec,
  isSoftwareGl: boolean,
  cutawayOpacity: number
): THREE.MeshPhysicalMaterial {
  const rawHex = (spec.colorHex || '#64748b').trim();
  const baseColor = new THREE.Color(/^#[0-9a-fA-F]{3,8}$/.test(rawHex) ? rawHex : '#64748b');
  const clampedOpacity = Math.min(1, Math.max(0.22, spec.opacity ?? 0.9)) * cutawayOpacity;

  switch (spec.materialKind) {
    case 'brushed_metal':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.88,
        roughness: 0.24,
        anisotropy: 0.75,
        clearcoat: 0.2,
        transparent: clampedOpacity < 0.99,
        opacity: clampedOpacity,
      });
    case 'copper':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.92,
        roughness: 0.22,
        anisotropy: 0.6,
        transparent: clampedOpacity < 0.99,
        opacity: clampedOpacity,
      });
    case 'ceramic':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.05,
        roughness: 0.55,
        clearcoat: 0.35,
        clearcoatRoughness: 0.25,
        transparent: clampedOpacity < 0.99,
        opacity: clampedOpacity,
      });
    case 'electrolyte':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.08,
        roughness: 0.2,
        transmission: isSoftwareGl ? 0 : 0.45,
        thickness: 0.8,
        ior: 1.48,
        transparent: true,
        opacity: Math.min(0.86, clampedOpacity),
      });
    case 'translucent_shell':
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.0,
        roughness: 0.12,
        transmission: isSoftwareGl ? 0 : 0.75,
        ior: 1.52,
        clearcoat: 1.0,
        transparent: true,
        opacity: Math.min(0.42, clampedOpacity),
        depthWrite: false,
      });
    default:
      return new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: 0.14,
        roughness: 0.56,
        transparent: clampedOpacity < 0.99,
        opacity: clampedOpacity,
      });
  }
}

function createGeometryForSpec(spec: VolumeComponentSpec): THREE.BufferGeometry {
  const w = Math.max(0.14, Math.min(3.8, spec.width || 1.4));
  const h = Math.max(0.06, Math.min(3.8, spec.height || 0.28));
  const d = Math.max(0.14, Math.min(3.4, spec.depth || 1.2));

  switch (spec.shape) {
    case 'cylinder':
      return new THREE.CylinderGeometry(w * 0.46, w * 0.46, h, 32);

    case 'cone': {
      const labelCorpus = `${spec.name || ''} ${spec.role || ''}`;
      const isNozzleOrRamp = /(nozzle|bell|skirt|ramp|frustum|hopper|funnel|collar)/i.test(labelCorpus);
      const topR = isNozzleOrRamp ? w * 0.22 : w * 0.04;
      const botR = w * 0.48;
      return new THREE.CylinderGeometry(topR, botR, h, 32);
    }

    case 'perforated_disc': {
      const outerR = Math.max(w, d) * 0.48;
      const holeCount = Math.max(4, Math.min(24, Math.round(spec.holeCount || 12)));
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);

      const centerHole = new THREE.Path();
      centerHole.absarc(0, 0, outerR * 0.18, 0, Math.PI * 2, true);
      shape.holes.push(centerHole);

      const ringR = outerR * 0.72;
      const holeR = Math.min(outerR * 0.1, (Math.PI * ringR) / (holeCount * 1.45));
      for (let i = 0; i < holeCount; i++) {
        const theta = (i / holeCount) * Math.PI * 2;
        const hx = Math.cos(theta) * ringR;
        const hy = Math.sin(theta) * ringR;
        const ap = new THREE.Path();
        ap.absarc(hx, hy, holeR, 0, Math.PI * 2, true);
        shape.holes.push(ap);
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: Math.min(0.015, h * 0.15),
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      geo.rotateX(Math.PI / 2);
      geo.center();
      return geo;
    }

    case 'arc_plate': {
      const outerR = Math.max(w, d) * 0.5;
      const innerR = Math.max(0.12, outerR - Math.max(0.08, h));
      const spanRad = THREE.MathUtils.degToRad(Math.max(35, Math.min(270, spec.arcDegrees || 135)));
      const startA = -spanRad / 2;
      const endA = spanRad / 2;

      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, startA, endA, false);
      shape.lineTo(Math.cos(endA) * innerR, Math.sin(endA) * innerR);
      shape.absarc(0, 0, innerR, endA, startA, true);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: d,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }

    case 'tube': {
      const hasCustomPath = Array.isArray(spec.path3D) && spec.path3D.length >= 2;
      const pts = hasCustomPath
        ? spec.path3D!.map((p) => new THREE.Vector3(p.x, p.y, p.z))
        : [
            new THREE.Vector3(-w * 0.45, 0, 0),
            new THREE.Vector3(0, h * 0.25, d * 0.18),
            new THREE.Vector3(w * 0.45, 0, 0),
          ];
      // Guard against duplicate consecutive points
      const cleanPts = pts.filter((pt, i) => i === 0 || pt.distanceTo(pts[i - 1]) > 0.02);
      if (cleanPts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(cleanPts);
        const radius = Math.max(0.03, Math.min(0.24, Math.min(w, h, d) * 0.22));
        const geo = new THREE.TubeGeometry(curve, 36, radius, 14, false);
        geo.computeBoundingBox();
        const center = new THREE.Vector3();
        geo.boundingBox?.getCenter(center);
        const posOffset = Math.hypot(spec.posX || 0, spec.posY || 0, spec.posZ || 0);
        // If path3D already carries world-space offset while posX/Y/Z is 0, keep exact path coordinates;
        // otherwise center geometry at local origin so mesh.position places it without double-offsetting.
        if (!hasCustomPath || posOffset > 0.05 || center.length() < 0.08) {
          geo.center();
        }
        return geo;
      }
      return new THREE.CylinderGeometry(0.08, 0.08, w, 18);
    }

    case 'polygon': {
      const pts = Array.isArray(spec.contour2D) ? spec.contour2D : [];
      if (pts.length >= 3) {
        const shape = new THREE.Shape();
        pts.forEach((pt, idx) => {
          const sx = Math.max(-1.2, Math.min(1.2, pt.x)) * (w * 0.5);
          const sy = Math.max(-1.2, Math.min(1.2, pt.y)) * (d * 0.5);
          if (idx === 0) shape.moveTo(sx, sy);
          else shape.lineTo(sx, sy);
        });
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: Math.max(0.06, h),
          bevelEnabled: true,
          bevelThickness: 0.015,
          bevelSize: 0.015,
          bevelSegments: 2,
        });
        geo.rotateX(Math.PI / 2);
        geo.center();
        return geo;
      }
      // Fall through to rounded box if polygon is invalid
      break;
    }

    case 'ring': {
      const outerR = w * 0.48;
      const innerR = outerR * 0.62;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      geo.rotateX(Math.PI / 2);
      geo.center();
      return geo;
    }

    case 'dome':
      return new THREE.SphereGeometry(w * 0.46, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);

    default:
      break;
  }

  // Default / plate / box / housing rounded extrusion
  const hw = w / 2;
  const hd = d / 2;
  const r = Math.min(0.08, hw * 0.25, hd * 0.25);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.06, h - 0.02),
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

export function PatentVolumeViewer({
  sourceImageUrl,
  blueprint,
  diagramCallouts = [],
  selectedNumeral: externalSelectedNumeral,
  onSelectNumeral,
}: PatentVolumeViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [renderMode, setRenderMode] = useState<VolumeRenderMode>('hybrid');
  const [labelMode, setLabelMode] = useState<LabelMode>('full');
  const [explodeFactor, setExplodeFactor] = useState(0.28);
  const [sliceSpread, setSliceSpread] = useState(0.55);
  const [cutawayAlpha, setCutawayAlpha] = useState(0.72);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [internalSelectedNumeral, setInternalSelectedNumeral] = useState<string>(
    blueprint.components[0]?.numeral || ''
  );
  const [contextLost, setContextLost] = useState(false);

  const annotations = useMemo<ResolvedAnnotation[]>(() => {
    const specs = blueprint.components.slice(0, 14);
    const calloutByNorm = new Map<string, DiagramCallout>();
    for (const c of diagramCallouts) {
      const key = normalizeNumeral(c.numeral);
      if (key && !calloutByNorm.has(key)) {
        calloutByNorm.set(key, c);
      }
    }

    const usedCallouts = new Set<string>();
    const list: ResolvedAnnotation[] = [];

    specs.forEach((spec, idx) => {
      const norm = normalizeNumeral(spec.numeral);
      const matched = calloutByNorm.get(norm);
      if (matched) usedCallouts.add(norm);

      const side: 1 | -1 = idx % 2 === 0 ? 1 : -1;
      const halfW = Math.max(0.22, (spec.width || 1.2) * 0.42);
      const halfH = Math.max(0.08, (spec.height || 0.25) * 0.32);
      const anchorX = side * Math.min(1.25, halfW);
      const anchorY = halfH * 0.35;
      const anchorZ = ((idx % 3) - 1) * 0.14;

      const elbowX = anchorX + side * 0.48;
      const elbowY = anchorY + 0.12 + ((idx % 4) - 1.5) * 0.08;
      const elbowZ = anchorZ * 1.3;

      const tipX = elbowX + side * 0.3;
      const tipY = elbowY;
      const tipZ = elbowZ;

      list.push({
        key: `comp-${idx}-${spec.numeral}`,
        numeral: spec.numeral || matched?.numeral || String(idx + 1),
        name: matched?.component || spec.name,
        role: matched?.role || spec.role,
        colorHex: (spec.colorHex || '#38bdf8').trim(),
        componentIndex: idx,
        side,
        anchorLocal: [anchorX, anchorY, anchorZ],
        elbowLocal: [elbowX, elbowY, elbowZ],
        tipLocal: [tipX, tipY, tipZ],
        fallbackBasePos: [spec.posX || 0, spec.posY ?? 0, spec.posZ || 0],
      });
    });

    let extraIdx = 0;
    for (const c of diagramCallouts) {
      const norm = normalizeNumeral(c.numeral);
      if (!norm || usedCallouts.has(norm) || list.length >= 16) continue;
      usedCallouts.add(norm);

      const targetCompIdx = specs.length > 0 ? extraIdx % specs.length : -1;
      const targetSpec = targetCompIdx >= 0 ? specs[targetCompIdx] : null;
      const side: 1 | -1 = (specs.length + extraIdx) % 2 === 0 ? 1 : -1;
      const yOffset = (extraIdx - 1) * 0.34;

      const anchorLocal: [number, number, number] = [
        side * Math.min(1.05, (targetSpec?.width || 1.2) * 0.4),
        0.12 + yOffset * 0.35,
        side * 0.25,
      ];
      const elbowLocal: [number, number, number] = [
        anchorLocal[0] + side * 0.56,
        anchorLocal[1] + 0.2,
        anchorLocal[2] + side * 0.22,
      ];
      const tipLocal: [number, number, number] = [
        elbowLocal[0] + side * 0.3,
        elbowLocal[1],
        elbowLocal[2],
      ];

      list.push({
        key: `extra-${extraIdx}-${c.numeral}`,
        numeral: c.numeral,
        name: c.component,
        role: c.role,
        colorHex: '#38bdf8',
        componentIndex: targetCompIdx,
        side,
        anchorLocal,
        elbowLocal,
        tipLocal,
        fallbackBasePos: [0, yOffset * 0.5, 0],
      });
      extraIdx++;
    }

    return list;
  }, [blueprint, diagramCallouts]);

  const activeNumeral =
    externalSelectedNumeral !== undefined && externalSelectedNumeral !== null
      ? externalSelectedNumeral
      : internalSelectedNumeral;

  const selectedAnnotation = useMemo(() => {
    const normActive = normalizeNumeral(activeNumeral);
    return (
      annotations.find((a) => normalizeNumeral(a.numeral) === normActive) ||
      annotations[0] ||
      null
    );
  }, [annotations, activeNumeral]);

  const selectPartByNumeral = (numeral: string) => {
    setInternalSelectedNumeral(numeral);
    onSelectNumeral?.(numeral);
  };

  const stateRef = useRef({
    renderMode,
    labelMode,
    explodeFactor,
    sliceSpread,
    cutawayAlpha,
    activeNumeral,
  });
  stateRef.current = {
    renderMode,
    labelMode,
    explodeFactor,
    sliceSpread,
    cutawayAlpha,
    activeNumeral,
  };

  const actionsRef = useRef<{
    setCameraPreset: (preset: CameraPreset) => void;
    exportPng: () => void;
    requestRender: () => void;
  } | null>(null);

  useEffect(() => {
    actionsRef.current?.requestRender();
  }, [renderMode, labelMode, explodeFactor, sliceSpread, cutawayAlpha, activeNumeral]);

  useEffect(() => {
    if (blueprint.components[0]?.numeral) {
      setInternalSelectedNumeral(blueprint.components[0].numeral);
    }
  }, [blueprint]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const containerEl: HTMLDivElement = container;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = containerEl.clientWidth || 640;
    const height = containerEl.clientHeight || 380;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);
    scene.fog = new THREE.FogExp2(0x0f172a, 0.036);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(4.4, 3.0, 5.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
        preserveDrawingBuffer: true,
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          preserveDrawingBuffer: true,
          failIfMajorPerformanceCaveat: false,
        });
      } catch {
        setContextLost(true);
        return;
      }
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    containerEl.innerHTML = '';
    containerEl.appendChild(renderer.domElement);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();
    } catch {
      // Software WebGL may not support PMREM; standard lighting still renders cleanly
    }

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 1.9);
    keyLight.position.set(5, 7, 4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95);
    rimLight.position.set(-5, 3, -5);
    scene.add(rimLight);

    const gridHelper = new THREE.GridHelper(12, 24, 0x334155, 0x1e293b);
    gridHelper.position.y = -2.0;
    scene.add(gridHelper);

    const floorGeo = new THREE.PlaneGeometry(14, 14);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.35 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -2.01;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.0;
    controls.maxDistance = 16;
    controls.target.set(0, 0, 0);

    // Group 1: AI-reconstructed CAD Volume Assembly (up to 14 oriented parts)
    const cadGroup = new THREE.Group();
    scene.add(cadGroup);

    const disposables: Array<{ dispose: () => void }> = [
      ...(envRT ? [envRT] : []),
      floorGeo,
      floorMat,
    ];
    const partEntries: Array<{
      mesh: THREE.Mesh;
      edges: THREE.LineSegments;
      edgeMat: THREE.LineBasicMaterial;
      basePos: THREE.Vector3;
      spec: VolumeComponentSpec;
      material: THREE.MeshPhysicalMaterial;
    }> = [];

    const specs = blueprint.components.slice(0, 14);
    specs.forEach((spec, idx) => {
      const geo = createGeometryForSpec(spec);
      const mat = createMaterialForSpec(spec, isSoftwareGl, 1);
      const mesh = new THREE.Mesh(geo, mat);

      const basePos = new THREE.Vector3(
        spec.posX || 0,
        spec.posY ?? (idx - specs.length / 2) * 0.3,
        spec.posZ || 0
      );
      mesh.position.copy(basePos);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(spec.rotX || 0),
        THREE.MathUtils.degToRad(spec.rotY || 0),
        THREE.MathUtils.degToRad(spec.rotZ || 0)
      );
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.userData.spec = spec;
      mesh.layers.enable(1);

      const edgeGeo = new THREE.EdgesGeometry(geo, 20);
      const edgeMat = new THREE.LineBasicMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.42,
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      mesh.add(edges);

      cadGroup.add(mesh);
      partEntries.push({ mesh, edges, edgeMat, basePos, spec, material: mat });
      disposables.push(geo, mat, edgeGeo, edgeMat);
    });

    // Compute camera fit distance from bounding box so full shapes never clip
    let fitRadius = 2.6;
    if (partEntries.length > 0) {
      const box = new THREE.Box3().setFromObject(cadGroup);
      const sphere = new THREE.Sphere();
      box.getBoundingSphere(sphere);
      if (Number.isFinite(sphere.radius) && sphere.radius > 0.5) {
        fitRadius = Math.max(2.2, Math.min(4.6, sphere.radius * 1.15));
      }
    }
    camera.position.set(fitRadius * 1.45, fitRadius * 1.0, fitRadius * 1.65);

    // Group 2: 3D Leader Lines & Anchor Nodes for Labelled Diagram Annotations
    const annotationGroup = new THREE.Group();
    scene.add(annotationGroup);

    const dotGeo = new THREE.SphereGeometry(0.038, 12, 10);
    disposables.push(dotGeo);

    const annotationEntries = annotations.map((ann) => {
      const holder = new THREE.Group();
      const dotMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const anchorDot = new THREE.Mesh(dotGeo, dotMat);
      anchorDot.position.set(...ann.anchorLocal);
      holder.add(anchorDot);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...ann.anchorLocal),
        new THREE.Vector3(...ann.elbowLocal),
        new THREE.Vector3(...ann.tipLocal),
      ]);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.78,
      });
      const leaderLine = new THREE.Line(lineGeo, lineMat);
      holder.add(leaderLine);

      const tipAnchor = new THREE.Object3D();
      tipAnchor.position.set(...ann.tipLocal);
      holder.add(tipAnchor);

      annotationGroup.add(holder);
      disposables.push(dotMat, lineGeo, lineMat);

      return {
        ann,
        holder,
        dotMat,
        lineMat,
        tipAnchor,
        lastScreenX: 0,
        lastScreenY: 0,
        visibleInView: false,
      };
    });

    // Group 3: Exact-Aspect 2D-to-3D Relief Mesh + Crisp Volumetric Ink Slices
    const volumeGroup = new THREE.Group();
    scene.add(volumeGroup);
    const sliceMeshes: Array<{ mesh: THREE.Mesh; baseZ: number }> = [];
    let reliefFront: THREE.Mesh | null = null;
    let reliefBack: THREE.Mesh | null = null;
    let bboxWire: THREE.LineSegments | null = null;
    let reliefBaseDepth = 0.35;

    let userHasOrbited = false;
    let disposed = false;
    void buildProcessedVolumeData(sourceImageUrl).then((volData) => {
      if (!volData || disposed) {
        volData?.inkTexture.dispose();
        volData?.reliefColorTexture.dispose();
        volData?.reliefAlphaTexture.dispose();
        return;
      }

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      volData.inkTexture.anisotropy = maxAniso;
      volData.reliefColorTexture.anisotropy = maxAniso;
      disposables.push(
        volData.inkTexture,
        volData.reliefColorTexture,
        volData.reliefAlphaTexture
      );

      // Update camera fit radius if diagram plane is wider/taller than CAD parts
      const diagRadius = Math.hypot(volData.planeW * 0.5, volData.planeH * 0.5);
      if (diagRadius > fitRadius) {
        fitRadius = Math.min(4.8, diagRadius * 1.15);
        if (!userHasOrbited) {
          camera.position.set(fitRadius * 1.45, fitRadius * 1.0, fitRadius * 1.65);
        }
      }

      // Solid 3D relief extrusion of every closed shape in the drawing
      const reliefGeo = buildSymmetricReliefGeometry(volData, reliefBaseDepth);
      const reliefMat = new THREE.MeshStandardMaterial({
        map: volData.reliefColorTexture,
        alphaMap: volData.reliefAlphaTexture,
        alphaTest: 0.18,
        roughness: 0.45,
        metalness: 0.25,
        side: THREE.DoubleSide,
      });
      reliefFront = new THREE.Mesh(reliefGeo, reliefMat);
      reliefBack = new THREE.Mesh(reliefGeo, reliefMat);
      reliefBack.scale.z = -1;
      volumeGroup.add(reliefFront);
      volumeGroup.add(reliefBack);
      disposables.push(reliefGeo, reliefMat);

      // Crisp 14-slice ink contours preserving all thin diagram lines and callout silhouettes
      const sliceGeo = new THREE.PlaneGeometry(volData.planeW, volData.planeH);
      disposables.push(sliceGeo);
      const sliceCount = 14;
      for (let i = 0; i < sliceCount; i++) {
        const t = i / (sliceCount - 1) - 0.5;
        const isEdgeSlice = i === 0 || i === sliceCount - 1;
        const sliceMat = new THREE.MeshBasicMaterial({
          map: volData.inkTexture,
          transparent: true,
          opacity: isEdgeSlice ? 0.88 : 0.34 - Math.abs(t) * 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const slice = new THREE.Mesh(sliceGeo, sliceMat);
        const baseZ = t * 1.45;
        slice.position.set(0, 0, baseZ);
        volumeGroup.add(slice);
        sliceMeshes.push({ mesh: slice, baseZ });
        disposables.push(sliceMat);
      }

      const bboxGeo = new THREE.BoxGeometry(volData.planeW + 0.14, volData.planeH + 0.14, 1.6);
      const bboxEdges = new THREE.EdgesGeometry(bboxGeo);
      const bboxMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
      });
      bboxWire = new THREE.LineSegments(bboxEdges, bboxMat);
      volumeGroup.add(bboxWire);
      disposables.push(bboxGeo, bboxEdges, bboxMat);

      requestRender();
    });

    let cameraGoal: THREE.Vector3 | null = null;
    let currentExplode = stateRef.current.explodeFactor;
    let currentSpread = stateRef.current.sliceSpread;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateAnnotationPositions(viewW: number, viewH: number) {
      const show = stateRef.current.labelMode !== 'off';
      const selectedNorm = normalizeNumeral(stateRef.current.activeNumeral);
      annotationGroup.visible = show;

      for (const entry of annotationEntries) {
        const comp = entry.ann.componentIndex >= 0 ? partEntries[entry.ann.componentIndex] : null;
        if (comp) {
          entry.holder.position.copy(comp.mesh.position);
        } else {
          entry.holder.position.set(
            entry.ann.fallbackBasePos[0] * (1 + currentExplode * 1.1),
            entry.ann.fallbackBasePos[1] * (1 + currentExplode * 1.1),
            entry.ann.fallbackBasePos[2] * (1 + currentExplode * 1.1)
          );
        }

        const isSelected = Boolean(
          selectedNorm && normalizeNumeral(entry.ann.numeral) === selectedNorm
        );
        entry.dotMat.color.setHex(isSelected ? 0xfacc15 : 0x38bdf8);
        entry.lineMat.color.setHex(isSelected ? 0xfacc15 : 0x38bdf8);
        entry.lineMat.opacity = isSelected ? 0.96 : 0.65;

        entry.holder.updateMatrixWorld(true);
        entry.tipAnchor.getWorldPosition(_worldPos);
        _projPos.copy(_worldPos).project(camera);

        const inFront = _projPos.z >= -1 && _projPos.z <= 1;
        const sx = ((_projPos.x + 1) / 2) * viewW;
        const sy = (-(_projPos.y - 1) / 2) * viewH;
        const onScreen = inFront && sx >= 16 && sx <= viewW - 16 && sy >= 16 && sy <= viewH - 44;

        entry.lastScreenX = sx;
        entry.lastScreenY = sy;
        entry.visibleInView = show && onScreen;

        const el = labelBtnRefs.current[entry.ann.key];
        if (el) {
          if (entry.visibleInView) {
            el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(${
              entry.ann.side > 0 ? '4px' : 'calc(-100% - 4px)'
            }, -50%)`;
            el.style.opacity = '1';
            el.style.pointerEvents = 'auto';
          } else {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
          }
        }
      }
    }

    function applySceneState(dt: number): boolean {
      const {
        renderMode: mode,
        explodeFactor: targetExplode,
        sliceSpread: targetSpread,
        cutawayAlpha: alpha,
        activeNumeral: selectedRaw,
      } = stateRef.current;

      const selectedNorm = normalizeNumeral(selectedRaw);

      cadGroup.visible = mode !== 'slices';
      volumeGroup.visible = mode !== 'cutaway';

      currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 9, dt);
      currentSpread = THREE.MathUtils.damp(currentSpread, targetSpread, 9, dt);

      partEntries.forEach((entry, idx) => {
        const offsetScale = 1 + currentExplode * 1.35;
        const verticalSpread = (idx - (partEntries.length - 1) / 2) * currentExplode * 0.18;
        entry.mesh.position.set(
          entry.basePos.x * offsetScale,
          entry.basePos.y * offsetScale + verticalSpread,
          entry.basePos.z * offsetScale
        );
        const baseOp = Math.min(1, Math.max(0.22, entry.spec.opacity ?? 0.9));
        const effectiveAlpha = mode === 'cutaway' ? Math.max(0.7, alpha) : alpha;
        entry.material.opacity = baseOp * effectiveAlpha;
        entry.material.transparent = entry.material.opacity < 0.99;
        entry.material.depthWrite = entry.material.opacity > 0.85;

        const isSelected = Boolean(
          selectedNorm && normalizeNumeral(entry.spec.numeral) === selectedNorm
        );
        entry.edgeMat.color.setHex(isSelected ? 0xfacc15 : 0x93c5fd);
        entry.edgeMat.opacity = isSelected ? 0.95 : 0.42;
        entry.material.emissive.setHex(isSelected ? 0x1d4ed8 : 0x000000);
        entry.material.emissiveIntensity = isSelected ? 0.34 : 0;
      });

      const depthFactor = 0.35 + currentSpread * 1.3;
      sliceMeshes.forEach((s) => {
        s.mesh.position.z = s.baseZ * depthFactor;
      });
      if (reliefFront && reliefBack) {
        reliefFront.scale.z = depthFactor;
        reliefBack.scale.z = -depthFactor;
      }
      if (bboxWire) {
        bboxWire.scale.z = depthFactor;
      }

      let needsMore =
        Math.abs(currentExplode - targetExplode) > 0.004 ||
        Math.abs(currentSpread - targetSpread) > 0.004;

      if (cameraGoal) {
        camera.position.lerp(cameraGoal, 1 - Math.exp(-8 * dt));
        if (camera.position.distanceTo(cameraGoal) < 0.03) {
          camera.position.copy(cameraGoal);
          cameraGoal = null;
        } else {
          needsMore = true;
        }
      }

      return needsMore;
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        renderDirty = false;
        const more = applySceneState(dt);
        controls.update();
        updateAnnotationPositions(containerEl.clientWidth || width, containerEl.clientHeight || height);
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || more) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      userHasOrbited = true;
      cameraGoal = null;
    });

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(cadGroup.children, false);
      if (hits.length > 0) {
        const hitSpec = hits[0].object.userData.spec as VolumeComponentSpec | undefined;
        if (hitSpec?.numeral) {
          selectPartByNumeral(hitSpec.numeral);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!containerEl || disposed) return;
      const w = containerEl.clientWidth || 640;
      const h = containerEl.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(containerEl);

    actionsRef.current = {
      setCameraPreset: (preset) => {
        if (preset === 'iso') {
          cameraGoal = _vec3.set(fitRadius * 1.45, fitRadius * 1.0, fitRadius * 1.65).clone();
        }
        if (preset === 'front') {
          cameraGoal = _vec3.set(0, 0.25, fitRadius * 2.15).clone();
        }
        if (preset === 'top') {
          cameraGoal = _vec3.set(0.01, fitRadius * 2.2, 0.45).clone();
        }
        requestRender();
      },
      exportPng: () => {
        const w = containerEl.clientWidth || width;
        const h = containerEl.clientHeight || height;
        updateAnnotationPositions(w, h);
        renderer.render(scene, camera);

        const composite = document.createElement('canvas');
        composite.width = renderer.domElement.width;
        composite.height = renderer.domElement.height;
        const ctx = composite.getContext('2d');
        if (ctx) {
          ctx.drawImage(renderer.domElement, 0, 0);
          const dpr = composite.width / w;
          if (stateRef.current.labelMode !== 'off') {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
            for (const entry of annotationEntries) {
              if (!entry.visibleInView) continue;
              const text =
                stateRef.current.labelMode === 'numeral'
                  ? `#${entry.ann.numeral}`
                  : `#${entry.ann.numeral} ${entry.ann.name}`;
              const textW = ctx.measureText(text).width;
              const boxW = Math.min(180, textW + 14);
              const boxH = 22;
              const bx =
                entry.ann.side > 0 ? entry.lastScreenX + 4 : entry.lastScreenX - boxW - 4;
              const by = entry.lastScreenY - boxH / 2;

              ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
              ctx.lineWidth = 1;
              ctx.fillRect(bx, by, boxW, boxH);
              ctx.strokeRect(bx, by, boxW, boxH);
              ctx.fillStyle = '#f8fafc';
              ctx.fillText(text, bx + 7, by + 15, boxW - 12);
            }
            ctx.restore();
          }
          const link = document.createElement('a');
          link.href = composite.toDataURL('image/png');
          link.download = 'patent-3d-volume-annotated.png';
          link.click();
        }
      },
      requestRender,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
    };
  }, [sourceImageUrl, blueprint, annotations]);

  return (
    <div className="relative w-full h-[430px] rounded-md overflow-hidden border border-slate-300 bg-slate-900 select-none">
      {/* Isolated WebGL Mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* 3D-Projected Diagram Callout Pins */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        {annotations.map((ann) => {
          const isSelected =
            selectedAnnotation &&
            normalizeNumeral(selectedAnnotation.numeral) === normalizeNumeral(ann.numeral);
          return (
            <button
              key={ann.key}
              ref={(el) => {
                labelBtnRefs.current[ann.key] = el;
              }}
              type="button"
              onClick={() => selectPartByNumeral(ann.numeral)}
              style={{ opacity: 0, left: 0, top: 0 }}
              title={`${ann.numeral} — ${ann.name}: ${ann.role}`}
              className={`absolute flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] leading-tight whitespace-nowrap transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-slate-950/95 border border-amber-400 text-white shadow-sm'
                  : 'bg-slate-950/88 border border-sky-400/50 text-slate-100 hover:border-sky-300'
              }`}
            >
              <span
                className={`font-mono tabular-nums font-semibold ${
                  isSelected ? 'text-amber-300' : 'text-sky-300'
                }`}
              >
                {ann.numeral}
              </span>
              {labelMode === 'full' && (
                <span className="max-w-[125px] truncate font-medium text-slate-100">
                  {ann.name}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Top-Left Readout */}
      <div className="absolute top-3 left-3 z-20 max-w-[270px] pointer-events-auto bg-slate-950/92 border border-slate-700/80 rounded-md px-3 py-2 text-xs text-slate-100">
        <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
          3D Volume · {annotations.length} Annotated Parts
        </div>
        <div className="font-semibold text-white mt-0.5 truncate">{blueprint.renderTitle}</div>
        {selectedAnnotation && (
          <div className="mt-1.5 pt-1.5 border-t border-slate-800 text-[11px] text-slate-300">
            <span className="font-mono text-amber-300 font-semibold mr-1.5">
              #{selectedAnnotation.numeral}
            </span>
            <span className="font-medium text-white">{selectedAnnotation.name}</span>
            <p className="text-slate-400 mt-0.5 line-clamp-2">{selectedAnnotation.role}</p>
          </div>
        )}
      </div>

      {/* Top-Right Save PNG Trigger */}
      <div className="absolute top-3 right-3 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={() => actionsRef.current?.exportPng()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-white bg-slate-950/92 hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-sky-300" />
          <span>Save 3D PNG</span>
        </button>
      </div>

      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-xs text-slate-200 z-30">
          WebGL context paused — waiting for graphics context restore.
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(95%,780px)] flex flex-col items-center pointer-events-auto">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1 text-[10px] font-medium text-slate-200 bg-slate-950/95 border border-b-0 border-slate-700 rounded-t-md hover:text-white cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" />
              <span>Show 3D Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="w-full bg-slate-950/95 border border-slate-700 rounded-md px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 text-[11px] text-slate-200">
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded border border-slate-800">
              {(
                [
                  { id: 'hybrid', label: 'Hybrid' },
                  { id: 'slices', label: '2D→3D Relief' },
                  { id: 'cutaway', label: 'CAD Parts' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setRenderMode(mode.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    renderMode === mode.id
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded border border-slate-800">
              <Tag className="w-3 h-3 text-sky-300 ml-1.5 mr-0.5" />
              {(
                [
                  { id: 'full', label: 'Labels' },
                  { id: 'numeral', label: '#Only' },
                  { id: 'off', label: 'Off' },
                ] as const
              ).map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => setLabelMode(lm.id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    labelMode === lm.id
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {lm.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <label className="flex items-center gap-1">
                <Layers className="w-3 h-3 text-sky-300" />
                <span>Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={explodeFactor}
                  onChange={(e) => setExplodeFactor(Number(e.target.value))}
                  className="w-14 accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="flex items-center gap-1">
                <span>Depth</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={sliceSpread}
                  onChange={(e) => setSliceSpread(Number(e.target.value))}
                  className="w-14 accent-blue-600 cursor-pointer"
                />
              </label>

              <label className="flex items-center gap-1">
                <span>Alpha</span>
                <input
                  type="range"
                  min={0.3}
                  max={1}
                  step={0.05}
                  value={cutawayAlpha}
                  onChange={(e) => setCutawayAlpha(Number(e.target.value))}
                  className="w-12 accent-blue-600 cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center gap-1">
              <Camera className="w-3 h-3 text-slate-400 mr-0.5" />
              {(
                [
                  { id: 'iso', label: 'Iso' },
                  { id: 'front', label: 'Front' },
                  { id: 'top', label: 'Top' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => actionsRef.current?.setCameraPreset(cam.id)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
