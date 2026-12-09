import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type {
  CameraPreset,
  MaterialFinish,
  PatentAssemblyModel,
  RenderViewMode,
} from '../types/patent';
import { buildPartGroup, type BuiltPartNodes } from '../three/geometryFactory';
import { computeExplodedPosition, sanitizeAssemblyParts } from '../utils/assemblyMath';

interface Software3DCanvasProps {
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
  onRegisterSnapshot?: (fn: (() => string | null) | null) => void;
}

const MATERIAL_HEX: Record<MaterialFinish, string> = {
  brushed_steel: '#b8c4d0',
  anodized_aluminum: '#8fa4bd',
  turned_brass: '#c9a24b',
  copper_coil: '#c47244',
  titanium_dark: '#525d6d',
  carbon_fiber: '#2b323c',
  phosphor_bronze: '#a86e43',
  matte_polymer: '#475569',
  ceramic_white: '#e2e8f0',
  elastomer_black: '#1f2937',
  optical_glass: '#93c5fd',
  blued_steel: '#334e73',
  cast_iron: '#4b5563',
  phenolic_wood: '#8b5a3c',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [148, 163, 184];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

interface SoftwarePart {
  partId: string;
  layer: string;
  materialFinish: MaterialFinish;
  baseHex: string;
  basePosition: [number, number, number];
  explodeVector: [number, number, number];
  nodes: BuiltPartNodes;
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
  stroke?: string;
  alpha: number;
  partId: string;
}

export default function Software3DCanvas({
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
  onRegisterSnapshot,
}: Software3DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const orbitRef = useRef({
    yaw: Math.PI * 0.25,
    pitch: 0.42,
    distance: 7.4,
  });
  const builtRef = useRef<{
    root: THREE.Group;
    parts: SoftwarePart[];
    floorY: number;
  } | null>(null);
  const hitTrisRef = useRef<ProjectedTri[]>([]);

  // Register PNG snapshot callback
  useEffect(() => {
    if (!onRegisterSnapshot) return;
    onRegisterSnapshot(() => {
      try {
        return canvasRef.current?.toDataURL('image/png') ?? null;
      } catch {
        return null;
      }
    });
    return () => onRegisterSnapshot(null);
  }, [onRegisterSnapshot]);

  // Build pure-CPU Three.js meshes whenever assembly changes
  useEffect(() => {
    const dummyMat = new THREE.MeshBasicMaterial();
    const dummyEdge = new THREE.LineBasicMaterial();
    const root = new THREE.Group();
    const parts: SoftwarePart[] = [];

    const sanitized = sanitizeAssemblyParts(assembly.parts);
    for (const part of sanitized) {
      const nodes = buildPartGroup(part, dummyMat, dummyEdge);
      nodes.group.position.set(part.position[0], part.position[1], part.position[2]);
      nodes.group.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
      root.add(nodes.group);
      parts.push({
        partId: part.id,
        layer: part.layer,
        materialFinish: part.material,
        baseHex: MATERIAL_HEX[part.material] || '#94a3b8',
        basePosition: [...part.position],
        explodeVector: [...part.explodeVector],
        nodes,
      });
    }

    // Center and normalize scale to ~3.6 units
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    let floorY = -2.0;
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z, 0.5);
      const scale = 3.6 / maxDim;
      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      floorY = -(size.y * scale) / 2 - 0.55;
    }

    builtRef.current = { root, parts, floorY };

    return () => {
      dummyMat.dispose();
      dummyEdge.dispose();
      for (const p of parts) {
        p.nodes.meshes.forEach((m) => m.geometry.dispose());
        p.nodes.edgeLines.forEach((l) => l.geometry.dispose());
      }
    };
  }, [assembly]);

  // Handle camera presets
  useEffect(() => {
    if (!cameraPresetRequest) return;
    const p = cameraPresetRequest.preset;
    if (p === 'isometric') {
      orbitRef.current = { yaw: Math.PI * 0.25, pitch: 0.42, distance: 7.4 };
    } else if (p === 'front') {
      orbitRef.current = { yaw: 0, pitch: 0.08, distance: 7.4 };
    } else if (p === 'side') {
      orbitRef.current = { yaw: Math.PI * 0.5, pitch: 0.08, distance: 7.4 };
    } else if (p === 'top') {
      orbitRef.current = { yaw: 0.01, pitch: 1.42, distance: 7.6 };
    } else if (p === 'section') {
      orbitRef.current = { yaw: Math.PI * 0.18, pitch: 0.24, distance: 6.8 };
    }
  }, [cameraPresetRequest]);

  // Main render & pointer interaction effect
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lightDir1 = new THREE.Vector3(0.55, 0.78, 0.45).normalize();
    const lightDir2 = new THREE.Vector3(-0.6, 0.3, -0.5).normalize();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const camDir = new THREE.Vector3();

    const drawFrame = () => {
      const parent = canvas.parentElement;
      const width = Math.max(2, parent?.clientWidth || 1024);
      const height = Math.max(2, parent?.clientHeight || 640);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = darkBackdrop ? '#11161f' : '#f1f3f6';
      ctx.fillRect(0, 0, width, height);

      const built = builtRef.current;
      if (!built) {
        ctx.restore();
        return;
      }

      // Camera setup
      const { yaw, pitch, distance } = orbitRef.current;
      const effDist = distance + explodeAmount * 1.8;
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
      camera.position.set(
        effDist * Math.cos(pitch) * Math.sin(yaw),
        effDist * Math.sin(pitch),
        effDist * Math.cos(pitch) * Math.cos(yaw),
      );
      camera.lookAt(0, -0.1, 0);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const projectPoint = (pt: THREE.Vector3): [number, number, number] => {
        const p = pt.clone().project(camera);
        return [(p.x * 0.5 + 0.5) * width, (-p.y * 0.5 + 0.5) * height, p.z];
      };

      // Drafting floor grid
      ctx.strokeStyle = darkBackdrop ? 'rgba(148,163,184,0.12)' : 'rgba(100,116,139,0.16)';
      ctx.lineWidth = 1;
      const gridHalf = 6;
      const step = 1;
      ctx.beginPath();
      for (let g = -gridHalf; g <= gridHalf; g += step) {
        const [ax, ay, az] = projectPoint(new THREE.Vector3(g, built.floorY, -gridHalf));
        const [bx, by, bz] = projectPoint(new THREE.Vector3(g, built.floorY, gridHalf));
        if (az < 1 && bz < 1) {
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
        }
        const [cx, cy, cz] = projectPoint(new THREE.Vector3(-gridHalf, built.floorY, g));
        const [dx, dy, dz] = projectPoint(new THREE.Vector3(gridHalf, built.floorY, g));
        if (cz < 1 && dz < 1) {
          ctx.moveTo(cx, cy);
          ctx.lineTo(dx, dy);
        }
      }
      ctx.stroke();

      // Update part exploded positions
      for (const part of built.parts) {
        const [px, py, pz] = computeExplodedPosition(
          part.basePosition,
          part.explodeVector,
          explodeAmount,
        );
        part.nodes.group.position.set(px, py, pz);
      }
      built.root.updateMatrixWorld(true);

      const tris: ProjectedTri[] = [];

      for (const part of built.parts) {
        if (hiddenPartIds.has(part.partId)) continue;
        const isShell = part.layer === 'shell';
        const isSelected = selectedPartId === part.partId;
        const isDimmed =
          viewMode === 'materials' &&
          isolatedMaterial !== null &&
          part.materialFinish !== isolatedMaterial;

        const baseRgb = isSelected
          ? [37, 99, 235]
          : viewMode === 'solid'
            ? [196, 206, 218]
            : viewMode === 'blueprint'
              ? darkBackdrop
                ? [30, 58, 138]
                : [219, 234, 254]
              : isDimmed
                ? darkBackdrop
                  ? [51, 65, 85]
                  : [203, 213, 225]
                : hexToRgb(MATERIAL_HEX[part.materialFinish] || part.baseHex);

        const alpha =
          viewMode === 'xray' && isShell
            ? Math.max(0.08, Math.min(0.42, xrayOpacity))
            : viewMode === 'blueprint'
              ? darkBackdrop
                ? 0.25
                : 0.45
              : isDimmed
                ? 0.22
                : 1.0;

        const strokeColor =
          viewMode === 'blueprint'
            ? darkBackdrop
              ? 'rgba(147,197,253,0.75)'
              : 'rgba(30,58,138,0.65)'
            : isSelected
              ? 'rgba(37,99,235,0.9)'
              : viewMode === 'xray' && isShell
                ? 'rgba(59,130,246,0.35)'
                : undefined;

        for (const mesh of part.nodes.meshes) {
          const geo = mesh.geometry;
          const posAttr = geo.getAttribute('position');
          if (!posAttr) continue;
          const index = geo.getIndex();
          const worldMat = mesh.matrixWorld;
          const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
          // Cap per-mesh triangle budget gently for smooth 60fps software interaction
          const stride = triCount > 1200 ? Math.ceil(triCount / 1200) : 1;

          for (let t = 0; t < triCount; t += stride) {
            const i0 = index ? index.getX(t * 3) : t * 3;
            const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
            const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

            vA.fromBufferAttribute(posAttr, i0).applyMatrix4(worldMat);
            vB.fromBufferAttribute(posAttr, i1).applyMatrix4(worldMat);
            vC.fromBufferAttribute(posAttr, i2).applyMatrix4(worldMat);

            e1.subVectors(vB, vA);
            e2.subVectors(vC, vA);
            normal.crossVectors(e1, e2);
            const len = normal.length();
            if (len < 1e-6) continue;
            normal.divideScalar(len);

            // Backface culling for opaque solids
            if (alpha >= 0.99) {
              camDir.subVectors(camera.position, vA);
              if (normal.dot(camDir) < -0.05) continue;
            }

            const [x0, y0, z0] = projectPoint(vA);
            const [x1, y1, z1] = projectPoint(vB);
            const [x2, y2, z2] = projectPoint(vC);
            if (z0 > 1 || z1 > 1 || z2 > 1 || z0 < -1 || z1 < -1 || z2 < -1) continue;

            const diff1 = Math.max(0, normal.dot(lightDir1));
            const diff2 = Math.max(0, normal.dot(lightDir2));
            const shade = Math.min(1.18, 0.38 + diff1 * 0.62 + diff2 * 0.22);

            const r = Math.min(255, Math.round(baseRgb[0] * shade));
            const g = Math.min(255, Math.round(baseRgb[1] * shade));
            const b = Math.min(255, Math.round(baseRgb[2] * shade));

            tris.push({
              x0,
              y0,
              x1,
              y1,
              x2,
              y2,
              depth: (z0 + z1 + z2) / 3,
              fill: `rgb(${r},${g},${b})`,
              stroke: strokeColor,
              alpha,
              partId: part.partId,
            });
          }
        }
      }

      // Painter's algorithm: far to near
      tris.sort((a, b) => b.depth - a.depth);
      hitTrisRef.current = tris;

      for (const tri of tris) {
        ctx.globalAlpha = tri.alpha;
        ctx.beginPath();
        ctx.moveTo(tri.x0, tri.y0);
        ctx.lineTo(tri.x1, tri.y1);
        ctx.lineTo(tri.x2, tri.y2);
        ctx.closePath();
        ctx.fillStyle = tri.fill;
        ctx.fill();
        if (tri.stroke) {
          ctx.strokeStyle = tri.stroke;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
      ctx.restore();
    };

    drawFrame();

    // Drag-to-orbit & scroll-to-zoom controls
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      moved += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.008;
      orbitRef.current.pitch = Math.max(
        -1.35,
        Math.min(1.45, orbitRef.current.pitch + dy * 0.008),
      );
      drawFrame();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (moved < 6) {
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        // Hit-test front-to-back
        const tris = hitTrisRef.current;
        let hit: string | null = null;
        for (let i = tris.length - 1; i >= 0; i--) {
          const t = tris[i];
          const denom = (t.y1 - t.y2) * (t.x0 - t.x2) + (t.x2 - t.x1) * (t.y0 - t.y2);
          if (Math.abs(denom) < 1e-4) continue;
          const a = ((t.y1 - t.y2) * (px - t.x2) + (t.x2 - t.x1) * (py - t.y2)) / denom;
          const b = ((t.y2 - t.y0) * (px - t.x2) + (t.x0 - t.x2) * (py - t.y2)) / denom;
          const c = 1 - a - b;
          if (a >= 0 && b >= 0 && c >= 0) {
            hit = t.partId;
            break;
          }
        }
        onSelectPart(hit);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.distance = Math.max(
        3.2,
        Math.min(16, orbitRef.current.distance + e.deltaY * 0.006),
      );
      drawFrame();
    };

    const onResize = () => drawFrame();

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);

    const ro = new ResizeObserver(drawFrame);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    return () => {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
    };
  }, [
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
  ]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Interactive 3D patent model viewport (Software 3D Canvas)"
      className="absolute inset-0 w-full h-full block cursor-grab active:cursor-grabbing"
    />
  );
}
