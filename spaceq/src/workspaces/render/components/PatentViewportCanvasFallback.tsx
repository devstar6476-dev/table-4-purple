import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import type {
  CameraPreset,
  MaterialFinish,
  PatentAssemblyModel,
  RenderViewMode,
} from '../types/patent';
import { computeExplodedPosition } from '../utils/assemblyMath';
import { buildPartGroup } from '../three/geometryFactory';

export interface PatentViewportCanvasFallbackHandle {
  captureSnapshot: () => string | null;
}

interface PatentViewportCanvasFallbackProps {
  assembly: PatentAssemblyModel;
  viewMode: RenderViewMode;
  xrayOpacity: number;
  explodeAmount: number;
  selectedPartId: string | null;
  isolatedMaterial: MaterialFinish | null;
  hiddenPartIds: Set<string>;
  darkBackdrop: boolean;
  cameraPresetRequest: { preset: CameraPreset; seq: number } | null;
  onSelectPart: (partId: string | null) => void;
}

const MATERIAL_HEX: Record<MaterialFinish, string> = {
  brushed_steel: '#94a3b8',
  anodized_aluminum: '#cbd5e1',
  turned_brass: '#d4a017',
  copper_coil: '#c2693a',
  titanium_dark: '#475569',
  carbon_fiber: '#1e293b',
  phosphor_bronze: '#b45309',
  matte_polymer: '#64748b',
  ceramic_white: '#e2e8f0',
  elastomer_black: '#334155',
  optical_glass: '#38bdf8',
  blued_steel: '#3b5998',
  cast_iron: '#52525b',
  phenolic_wood: '#854d0e',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [148, 163, 184];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

interface CachedPartTriangles {
  partId: string;
  layer: PatentAssemblyModel['parts'][number]['layer'];
  material: MaterialFinish;
  baseColor: [number, number, number];
  basePosition: [number, number, number];
  explodeVector: [number, number, number];
  /** Flattened triangles in part-local-after-rotation space: [x0,y0,z0, x1,y1,z1, x2,y2,z2, ...] */
  tris: Float32Array;
  normals: Float32Array;
}

function extractPartTriangles(assembly: PatentAssemblyModel): CachedPartTriangles[] {
  const results: CachedPartTriangles[] = [];
  const dummyMat = new THREE.MeshBasicMaterial();
  const dummyEdge = new THREE.LineBasicMaterial();
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const part of assembly.parts) {
    try {
      const built = buildPartGroup(part, dummyMat, dummyEdge);
      const group = built.group;
      group.position.set(0, 0, 0);
      group.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
      group.updateMatrixWorld(true);

      const triCoords: number[] = [];
      const normCoords: number[] = [];

      // Cap triangles per part for smooth 60fps CPU rendering
      const MAX_TRIS_PER_PART = 260;

      group.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const geo = obj.geometry as THREE.BufferGeometry;
        const pos = geo.getAttribute('position');
        if (!pos) return;
        const index = geo.getIndex();
        const totalTris = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
        const stride = Math.max(1, Math.ceil(totalTris / MAX_TRIS_PER_PART));

        for (let t = 0; t < totalTris; t += stride) {
          const i0 = index ? index.getX(t * 3) : t * 3;
          const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

          v0.fromBufferAttribute(pos, i0).applyMatrix4(obj.matrixWorld);
          v1.fromBufferAttribute(pos, i1).applyMatrix4(obj.matrixWorld);
          v2.fromBufferAttribute(pos, i2).applyMatrix4(obj.matrixWorld);

          e1.subVectors(v1, v0);
          e2.subVectors(v2, v0);
          n.crossVectors(e1, e2).normalize();

          triCoords.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
          normCoords.push(n.x, n.y, n.z);
        }
        geo.dispose();
      });

      const hex = part.colorOverride || MATERIAL_HEX[part.material] || '#94a3b8';
      results.push({
        partId: part.id,
        layer: part.layer,
        material: part.material,
        baseColor: hexToRgb(hex),
        basePosition: part.position,
        explodeVector: part.explodeVector,
        tris: new Float32Array(triCoords),
        normals: new Float32Array(normCoords),
      });
    } catch {
      // Skip any degenerate part geometry gracefully
    }
  }

  dummyMat.dispose();
  dummyEdge.dispose();
  return results;
}

const PatentViewportCanvasFallback = forwardRef<
  PatentViewportCanvasFallbackHandle,
  PatentViewportCanvasFallbackProps
>(function PatentViewportCanvasFallback(
  {
    assembly,
    viewMode,
    xrayOpacity,
    explodeAmount,
    selectedPartId,
    isolatedMaterial,
    hiddenPartIds,
    darkBackdrop,
    cameraPresetRequest,
    onSelectPart,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [yaw, setYaw] = useState(0.68);
  const [pitch, setPitch] = useState(0.42);
  const [zoom, setZoom] = useState(1.0);
  const [size, setSize] = useState({ width: 960, height: 640 });

  const dragRef = useRef<{ active: boolean; moved: boolean; x: number; y: number }>({
    active: false,
    moved: false,
    x: 0,
    y: 0,
  });

  const cachedParts = useMemo(() => extractPartTriangles(assembly), [assembly]);

  const boundingRadius = useMemo(() => {
    let maxR = 1.5;
    for (const part of cachedParts) {
      const [bx, by, bz] = part.basePosition;
      const d = Math.hypot(bx, by, bz) + 1.2;
      if (d > maxR) maxR = d;
    }
    return Math.min(10, Math.max(2.2, maxR));
  }, [cachedParts]);

  useImperativeHandle(
    ref,
    () => ({
      captureSnapshot: () => {
        try {
          return canvasRef.current?.toDataURL('image/png') ?? null;
        } catch {
          return null;
        }
      },
    }),
    []
  );

  // Observe container resizes
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth || 960;
      const h = el.clientHeight || 640;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Respond to camera presets
  useEffect(() => {
    if (!cameraPresetRequest) return;
    switch (cameraPresetRequest.preset) {
      case 'front':
        setYaw(0);
        setPitch(0.05);
        setZoom(1.05);
        break;
      case 'side':
        setYaw(Math.PI / 2);
        setPitch(0.05);
        setZoom(1.05);
        break;
      case 'top':
        setYaw(0.01);
        setPitch(1.38);
        setZoom(1.05);
        break;
      case 'section':
        setYaw(0.35);
        setPitch(0.18);
        setZoom(1.18);
        break;
      case 'isometric':
      default:
        setYaw(0.68);
        setPitch(0.42);
        setZoom(1.0);
        break;
    }
  }, [cameraPresetRequest]);

  // Render 3D scene onto 2D Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { width, height } = size;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Backdrop
    const isBlueprint = viewMode === 'blueprint';
    ctx.fillStyle = isBlueprint ? '#0f2544' : darkBackdrop ? '#11161f' : '#f1f3f6';
    ctx.fillRect(0, 0, width, height);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const camDist = (boundingRadius * 2.55) / Math.max(0.4, Math.min(2.6, zoom));
    const focal = Math.min(width, height) * 0.92;

    const project = (x: number, y: number, z: number): [number, number, number] => {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosP - z1 * sinP;
      const z2 = y * sinP + z1 * cosP;
      const depth = camDist + z2;
      const scale = focal / Math.max(0.8, depth);
      return [width / 2 + x1 * scale, height / 2 - y2 * scale, depth];
    };

    // Subtle CAD ground grid
    ctx.strokeStyle = isBlueprint
      ? 'rgba(147, 197, 253, 0.16)'
      : darkBackdrop
        ? 'rgba(148, 163, 184, 0.14)'
        : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    const gridY = -boundingRadius * 0.55;
    const gridSpan = Math.ceil(boundingRadius);
    for (let i = -gridSpan; i <= gridSpan; i++) {
      const a = project(i, gridY, -gridSpan);
      const b = project(i, gridY, gridSpan);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();

      const c = project(-gridSpan, gridY, i);
      const d = project(gridSpan, gridY, i);
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.stroke();
    }

    interface ProjectedTri {
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      depth: number;
      fill: string;
      stroke: string;
      alpha: number;
      lineWidth: number;
      wireOnly: boolean;
    }

    const triList: ProjectedTri[] = [];

    for (const part of cachedParts) {
      if (hiddenPartIds.has(part.partId)) continue;

      const [px, py, pz] = computeExplodedPosition(
        part.basePosition,
        part.explodeVector,
        explodeAmount
      );

      const isSelected = selectedPartId === part.partId;
      const isDimmedByIsolation =
        isolatedMaterial !== null && part.material !== isolatedMaterial;
      const isXrayShell = viewMode === 'xray' && part.layer === 'shell';

      const alpha = isSelected
        ? 0.96
        : isDimmedByIsolation
          ? 0.14
          : isXrayShell
            ? Math.max(0.08, Math.min(0.65, xrayOpacity))
            : viewMode === 'blueprint'
              ? 0.85
              : 0.92;

      const baseRgb: [number, number, number] = isSelected
        ? [59, 130, 246]
        : viewMode === 'solid'
          ? [180, 194, 212]
          : viewMode === 'blueprint'
            ? [30, 64, 128]
            : part.baseColor;

      const tris = part.tris;
      const norms = part.normals;
      const count = norms.length / 3;

      for (let t = 0; t < count; t++) {
        const base = t * 9;
        const p0 = project(tris[base] + px, tris[base + 1] + py, tris[base + 2] + pz);
        const p1 = project(tris[base + 3] + px, tris[base + 4] + py, tris[base + 5] + pz);
        const p2 = project(tris[base + 6] + px, tris[base + 7] + py, tris[base + 8] + pz);

        const depth = (p0[2] + p1[2] + p2[2]) / 3;
        if (depth <= 0.5) continue;

        const nx = norms[t * 3];
        const ny = norms[t * 3 + 1];
        const nz = norms[t * 3 + 2];
        const light = Math.abs(nx * 0.42 + ny * 0.78 + nz * 0.46);
        const shade = 0.52 + light * 0.58;

        const r = Math.min(255, Math.round(baseRgb[0] * shade));
        const g = Math.min(255, Math.round(baseRgb[1] * shade));
        const b = Math.min(255, Math.round(baseRgb[2] * shade));

        triList.push({
          x0: p0[0],
          y0: p0[1],
          x1: p1[0],
          y1: p1[1],
          x2: p2[0],
          y2: p2[1],
          depth,
          fill: `rgb(${r},${g},${b})`,
          stroke: isSelected
            ? '#93c5fd'
            : isBlueprint
              ? '#93c5fd'
              : darkBackdrop
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(15,23,42,0.14)',
          alpha,
          lineWidth: isSelected ? 1.2 : isBlueprint ? 0.9 : 0.45,
          wireOnly: false,
        });
      }
    }

    // Painter's algorithm (back to front)
    triList.sort((a, b) => b.depth - a.depth);

    for (const tri of triList) {
      ctx.globalAlpha = tri.alpha;
      ctx.beginPath();
      ctx.moveTo(tri.x0, tri.y0);
      ctx.lineTo(tri.x1, tri.y1);
      ctx.lineTo(tri.x2, tri.y2);
      ctx.closePath();
      if (!tri.wireOnly) {
        ctx.fillStyle = tri.fill;
        ctx.fill();
      }
      ctx.strokeStyle = tri.stroke;
      ctx.lineWidth = tri.lineWidth;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, [
    cachedParts,
    size,
    yaw,
    pitch,
    zoom,
    boundingRadius,
    viewMode,
    xrayOpacity,
    explodeAmount,
    selectedPartId,
    isolatedMaterial,
    hiddenPartIds,
    darkBackdrop,
  ]);

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = { active: true, moved: false, x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      dragRef.current.moved = true;
    }
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    setYaw((prev) => prev + dx * 0.009);
    setPitch((prev) => Math.max(-1.45, Math.min(1.45, prev + dy * 0.008)));
  };

  const handlePointerUp = () => {
    if (dragRef.current.active && !dragRef.current.moved && selectedPartId) {
      onSelectPart(null);
    }
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((prev) => Math.max(0.45, Math.min(2.4, prev - e.deltaY * 0.001)));
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
    >
      <canvas ref={canvasRef} className="block h-full w-full cursor-grab active:cursor-grabbing" />
      <div className="pointer-events-none absolute top-3 left-3 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-xs">
        3D Canvas Studio · Drag to orbit · Scroll to zoom
      </div>
    </div>
  );
});

export default PatentViewportCanvasFallback;
