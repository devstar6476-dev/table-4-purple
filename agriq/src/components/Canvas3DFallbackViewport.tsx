import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Eye,
  Grid3X3,
  GripVertical,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  BlueprintPartSpec,
  PartMaterialFinish,
  PatentAnnotation3D,
} from '../types.ts';

interface Canvas3DFallbackViewportProps {
  parts: BlueprintPartSpec[];
  annotations: PatentAnnotation3D[];
  selectedAnnotationId: string | null;
  onSelectAnnotation: (annotationId: string | null) => void;
  title: string;
  dossierMeta?: {
    id: string;
    title: string;
    patentNumber: string;
    baselineEquipment: string;
    blueprintSummary: string;
  };
  prototypeImageUrl?: string;
  patentFigureBase64?: string;
  patentFigureSourceUrl?: string;
  onPrototypeGenerated?: (imageDataUri: string) => void;
}

type Vec3 = [number, number, number];
type OverlayMode = 'split' | 'xray';

function materialColors(material: PartMaterialFinish): { fill: string; stroke: string } {
  switch (material) {
    case 'painted_cobalt':
      return { fill: '#2563eb', stroke: '#1d4ed8' };
    case 'hydraulic_brass':
      return { fill: '#d97706', stroke: '#92400e' };
    case 'brushed_steel':
      return { fill: '#94a3b8', stroke: '#475569' };
    case 'galvanized_iron':
      return { fill: '#cbd5e1', stroke: '#64748b' };
    case 'optical_glass':
      return { fill: '#38bdf8', stroke: '#0284c7' };
    case 'matte_rubber':
      return { fill: '#334155', stroke: '#0f172a' };
    case 'anodized_dark':
    default:
      return { fill: '#475569', stroke: '#1e293b' };
  }
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function rotatePoint(p: Vec3, rot: Vec3): Vec3 {
  let [x, y, z] = p;
  const [rx, ry, rz] = rot;
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    [y, z] = [y * c - z * s, y * s + z * c];
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    [x, z] = [x * c + z * s, -x * s + z * c];
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    [x, y] = [x * c - y * s, x * s + y * c];
  }
  return [x, y, z];
}

function buildPartMesh(part: BlueprintPartSpec, explodeFactor: number): {
  vertices: Vec3[];
  faces: number[][];
} {
  const [sx, sy, sz] = part.scale;
  const pos: Vec3 = [
    part.position[0] + part.explodedOffset[0] * explodeFactor,
    part.position[1] + part.explodedOffset[1] * explodeFactor,
    part.position[2] + part.explodedOffset[2] * explodeFactor,
  ];

  const isCylindrical =
    part.geometry === 'cylinder' ||
    part.geometry === 'tank_drum' ||
    part.geometry === 'manifold_tube' ||
    part.geometry === 'hydraulic_arm' ||
    part.geometry === 'pipe_elbow' ||
    part.geometry === 'wheel' ||
    part.geometry === 'fastener_bolt';

  const isCone = part.geometry === 'cone_funnel' || part.geometry === 'curved_hood_nozzle';

  const localVerts: Vec3[] = [];
  const faces: number[][] = [];

  if (isCylindrical || isCone) {
    const segs = 12;
    const rTop = isCone ? 0.18 : 0.48;
    const rBot = 0.48;
    const halfH = 0.5;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      localVerts.push([Math.cos(a) * rTop, halfH, Math.sin(a) * rTop]);
    }
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      localVerts.push([Math.cos(a) * rBot, -halfH, Math.sin(a) * rBot]);
    }
    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      faces.push([i, next, segs + next, segs + i]);
    }
    faces.push(Array.from({ length: segs }, (_, i) => i));
    faces.push(Array.from({ length: segs }, (_, i) => segs + (segs - 1 - i)));
  } else {
    const hx = 0.48;
    const hy = 0.48;
    const hz = 0.48;
    localVerts.push(
      [-hx, -hy, -hz],
      [hx, -hy, -hz],
      [hx, hy, -hz],
      [-hx, hy, -hz],
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [hx, hy, hz],
      [-hx, hy, hz],
    );
    faces.push(
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [0, 3, 7, 4],
    );
  }

  const worldVerts: Vec3[] = localVerts.map(([lx, ly, lz]) => {
    const scaled: Vec3 = [lx * sx, ly * sy, lz * sz];
    const rotated = rotatePoint(scaled, part.rotation);
    return [rotated[0] + pos[0], rotated[1] + pos[1], rotated[2] + pos[2]];
  });

  return { vertices: worldVerts, faces };
}

export const Canvas3DFallbackViewport: React.FC<Canvas3DFallbackViewportProps> = ({
  parts,
  annotations,
  selectedAnnotationId,
  onSelectAnnotation,
  title,
  dossierMeta,
  prototypeImageUrl,
  patentFigureBase64,
  patentFigureSourceUrl,
  onPrototypeGenerated,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [yaw, setYaw] = useState(0.65);
  const [pitch, setPitch] = useState(0.38);
  const [zoom, setZoom] = useState(1.0);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [wireframe, setWireframe] = useState(false);
  const [pinCoords, setPinCoords] = useState<
    Array<{ id: string; pinNumber: number; title: string; x: number; y: number }>
  >([]);

  // Real-world 3D prototype overlay state
  const [localPrototypeUrl, setLocalPrototypeUrl] = useState<string | null>(
    prototypeImageUrl ?? null,
  );
  const [isGeneratingPrototype, setIsGeneratingPrototype] = useState(false);
  const [prototypeError, setPrototypeError] = useState<string | null>(null);
  const [overlayVisible, setOverlayVisible] = useState(Boolean(prototypeImageUrl));
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('split');
  const [splitPercent, setSplitPercent] = useState(55);
  const [xrayOpacity, setXrayOpacity] = useState(72);

  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const wipeDragRef = useRef(false);

  useEffect(() => {
    setLocalPrototypeUrl(prototypeImageUrl ?? null);
    setOverlayVisible(Boolean(prototypeImageUrl));
    setPrototypeError(null);
  }, [dossierMeta?.id, prototypeImageUrl]);

  const activePrototypeUrl = prototypeImageUrl || localPrototypeUrl;

  const centerOffset = useMemo<Vec3>(() => {
    if (parts.length === 0) return [0, 1.2, 0];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const p of parts) {
      cx += p.position[0];
      cy += p.position[1];
      cz += p.position[2];
    }
    return [cx / parts.length, cy / parts.length, cz / parts.length];
  }, [parts]);

  const selectedPartId = useMemo(() => {
    if (!selectedAnnotationId) return null;
    return annotations.find((a) => a.id === selectedAnnotationId)?.partId ?? null;
  }, [annotations, selectedAnnotationId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 500;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear with clean technical blueprint background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, height);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const camDist = 6.2 / Math.max(0.45, Math.min(2.4, zoom));
    const focal = Math.min(width, height) * 0.95;

    const project = (world: Vec3): { x: number; y: number; z: number } => {
      const dx = world[0] - centerOffset[0];
      const dy = world[1] - centerOffset[1];
      const dz = world[2] - centerOffset[2];

      const x1 = dx * cosY - dz * sinY;
      const z1 = dx * sinY + dz * cosY;
      const y2 = dy * cosP - z1 * sinP;
      const z2 = dy * sinP + z1 * cosP;

      const depth = camDist + z2;
      const scale = focal / Math.max(1.0, depth);
      return {
        x: width / 2 + x1 * scale,
        y: height / 2 - y2 * scale,
        z: depth,
      };
    };

    // Draw subtle 3D CAD floor grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const gridY = Math.min(0, centerOffset[1] - 1.4);
    for (let i = -3; i <= 3; i++) {
      const a = project([i, gridY, -3]);
      const b = project([i, gridY, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = project([-3, gridY, i]);
      const d = project([3, gridY, i]);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    const drawList: Array<{
      pts: Array<{ x: number; y: number }>;
      depth: number;
      fill: string;
      stroke: string;
      highlighted: boolean;
    }> = [];

    for (const part of parts) {
      const { vertices, faces } = buildPartMesh(part, explodeFactor);
      const projected = vertices.map(project);
      const colors = materialColors(part.material);
      const highlighted = selectedPartId === part.id;

      for (const face of faces) {
        const facePts = face.map((idx) => projected[idx]);
        const avgDepth = facePts.reduce((acc, p) => acc + p.z, 0) / facePts.length;

        const v0 = vertices[face[0]];
        const v1 = vertices[face[1]];
        const v2 = vertices[face[2]];
        const ux = v1[0] - v0[0];
        const uy = v1[1] - v0[1];
        const uz = v1[2] - v0[2];
        const vx = v2[0] - v0[0];
        const vy = v2[1] - v0[1];
        const vz = v2[2] - v0[2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        const lightDot = Math.abs((nx * 0.45 + ny * 0.75 + nz * 0.48) / len);
        const shade = 0.72 + lightDot * 0.38;

        drawList.push({
          pts: facePts.map((p) => ({ x: p.x, y: p.y })),
          depth: avgDepth,
          fill: highlighted ? '#3b82f6' : shadeHex(colors.fill, shade),
          stroke: highlighted ? '#1d4ed8' : colors.stroke,
          highlighted,
        });
      }
    }

    drawList.sort((a, b) => b.depth - a.depth);

    for (const poly of drawList) {
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();

      if (!wireframe) {
        ctx.fillStyle = poly.fill;
        ctx.globalAlpha = poly.highlighted ? 0.92 : 0.86;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = wireframe ? '#2563eb' : poly.stroke;
      ctx.lineWidth = poly.highlighted ? 1.8 : wireframe ? 1.1 : 0.8;
      ctx.stroke();
    }

    const nextPins = annotations.map((ann) => {
      const part = parts.find((p) => p.id === ann.partId);
      const anchor: Vec3 = [
        ann.anchor[0] + (part ? part.explodedOffset[0] * explodeFactor : 0),
        ann.anchor[1] + (part ? part.explodedOffset[1] * explodeFactor : 0),
        ann.anchor[2] + (part ? part.explodedOffset[2] * explodeFactor : 0),
      ];
      const pt = project(anchor);
      return {
        id: ann.id,
        pinNumber: ann.pinNumber,
        title: ann.title,
        x: pt.x,
        y: pt.y,
      };
    });
    setPinCoords(nextPins);
  }, [parts, annotations, yaw, pitch, zoom, explodeFactor, wireframe, centerOffset, selectedPartId]);

  const handleGenerateRealWorldLayer = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isGeneratingPrototype) return;
    setIsGeneratingPrototype(true);
    setPrototypeError(null);
    try {
      const snapshot = canvas.toDataURL('image/png');
      const response = await fetch('/api/patent/prototype-render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          renderImageBase64: snapshot,
          patentFigureBase64,
          patentFigureSourceUrl,
          title: dossierMeta?.title || title,
          patentNumber: dossierMeta?.patentNumber || 'R&D Concept',
          baselineEquipment: dossierMeta?.baselineEquipment || 'Rocket Propulsion System',
          blueprintSummary: dossierMeta?.blueprintSummary || title,
          partNames: parts.map((p) => p.name),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.imageDataUri) {
        throw new Error(data.error || 'Failed to render real-world 3D prototype layer.');
      }
      setLocalPrototypeUrl(data.imageDataUri);
      setOverlayVisible(true);
      onPrototypeGenerated?.(data.imageDataUri);
    } catch (err) {
      setPrototypeError(
        err instanceof Error ? err.message : 'Failed to generate real-world 3D layer.',
      );
    } finally {
      setIsGeneratingPrototype(false);
    }
  };

  const handleDownloadPrototype = () => {
    if (!activePrototypeUrl) return;
    const a = document.createElement('a');
    a.href = activePrototypeUrl;
    a.download = `spaceq-realworld-${dossierMeta?.patentNumber || 'prototype'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(5, Math.min(95, Math.round(pct))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (wipeDragRef.current) return;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (wipeDragRef.current) {
      updateSplitFromClientX(e.clientX);
      return;
    }
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    setYaw((prev) => prev + dx * 0.009);
    setPitch((prev) => Math.max(-1.2, Math.min(1.2, prev + dy * 0.008)));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    wipeDragRef.current = false;
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((prev) => Math.max(0.55, Math.min(2.2, prev - e.deltaY * 0.001)));
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full min-h-[520px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onWheel={handleWheel}
    >
      {/* Base Layer: Interactive 3D CAD Diagram */}
      <canvas ref={canvasRef} className="block h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Overlay Layer: Real-World Photorealistic 3D Prototype */}
      {activePrototypeUrl && overlayVisible && (
        <div
          className="pointer-events-none absolute inset-0"
          style={
            overlayMode === 'split'
              ? { clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }
              : { opacity: xrayOpacity / 100 }
          }
        >
          <img
            src={activePrototypeUrl}
            alt={`Real-world 3D prototype render of ${title}`}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      {/* Split-Screen Wipe Handle */}
      {activePrototypeUrl && overlayVisible && overlayMode === 'split' && (
        <div
          style={{ left: `${splitPercent}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            wipeDragRef.current = true;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!wipeDragRef.current) return;
            e.stopPropagation();
            updateSplitFromClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            wipeDragRef.current = false;
          }}
          className="absolute top-0 bottom-0 z-20 -translate-x-1/2 w-6 cursor-ew-resize flex items-center justify-center"
          title="Drag to compare Real-World 3D Model vs 3D CAD Diagram"
        >
          <div className="h-full w-0.5 bg-blue-600 shadow-sm" />
          <div className="absolute flex h-9 w-7 items-center justify-center rounded-full border-2 border-blue-600 bg-white text-blue-600 shadow-md">
            <GripVertical className="h-4 w-4" />
          </div>
        </div>
      )}

      {/* Top-left CAD / Layer Status Badge */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white/92 px-3 py-1.5 text-[11px] font-medium text-slate-700 backdrop-blur-xs shadow-xs">
        <span className="h-2 w-2 rounded-full bg-blue-600" />
        <span className="font-semibold text-slate-900">
          {activePrototypeUrl && overlayVisible
            ? overlayMode === 'split'
              ? 'Real-World 3D Model  |  3D CAD Diagram'
              : `X-Ray Real-World Layer (${xrayOpacity}%)`
            : 'Interactive 3D CAD Diagram'}
        </span>
      </div>

      {/* Top-right Real-World Layer Action Pill */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-3 right-3 z-20 flex items-center gap-1.5"
      >
        {!activePrototypeUrl ? (
          <button
            type="button"
            onClick={handleGenerateRealWorldLayer}
            disabled={isGeneratingPrototype}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-600 disabled:opacity-60"
          >
            {isGeneratingPrototype ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Rendering Real-World 3D...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Overlay Real-World 3D Model
              </>
            )}
          </button>
        ) : (
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-xs backdrop-blur-xs">
            <button
              type="button"
              onClick={() => setOverlayVisible((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                overlayVisible
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Eye className="h-3 w-3" />
              {overlayVisible ? 'Layer On' : 'Layer Off'}
            </button>
            {overlayVisible && (
              <>
                <button
                  type="button"
                  onClick={() => setOverlayMode('split')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    overlayMode === 'split'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Split Wipe
                </button>
                <button
                  type="button"
                  onClick={() => setOverlayMode('xray')}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    overlayMode === 'xray'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  X-Ray Blend
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleGenerateRealWorldLayer}
              disabled={isGeneratingPrototype}
              title="Re-render from current camera angle"
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isGeneratingPrototype ? 'animate-spin text-blue-600' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={handleDownloadPrototype}
              title="Download real-world prototype PNG"
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Prototype error toast */}
      {prototypeError && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-14 right-3 z-20 flex max-w-xs items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-700 shadow-xs"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{prototypeError}</span>
        </div>
      )}

      {/* Clickable 3D Annotation Pins (always above overlay so claims stay inspectable) */}
      {pinCoords.map((pin) => {
        const isSelected = selectedAnnotationId === pin.id;
        return (
          <button
            key={pin.id}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectAnnotation(isSelected ? null : pin.id);
            }}
            style={{
              left: `${pin.x}px`,
              top: `${pin.y}px`,
            }}
            title={`${pin.pinNumber}. ${pin.title}`}
            className={`absolute z-30 -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 font-mono text-xs font-bold shadow-md transition-transform hover:scale-110 ${
              isSelected
                ? 'border-white bg-blue-600 text-white scale-110 ring-4 ring-blue-500/25'
                : 'border-white bg-slate-900 text-white hover:bg-blue-600'
            }`}
          >
            {pin.pinNumber}
          </button>
        );
      })}

      {/* Bottom Control Bar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-slate-500 shrink-0" />
            <span className="text-xs font-medium text-slate-700 whitespace-nowrap">Explode</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={explodeFactor}
              onChange={(e) => setExplodeFactor(Number(e.target.value))}
              className="w-24 accent-blue-600"
              aria-label={`Explode view for ${title}`}
            />
            <span className="font-mono text-[11px] text-slate-500 w-8">
              {Math.round(explodeFactor * 100)}%
            </span>
          </div>

          {activePrototypeUrl && overlayVisible && overlayMode === 'xray' && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
              <Eye className="h-3.5 w-3.5 text-blue-600 shrink-0" />
              <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                Real-World Opacity
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={2}
                value={xrayOpacity}
                onChange={(e) => setXrayOpacity(Number(e.target.value))}
                className="w-24 accent-blue-600"
              />
              <span className="font-mono text-[11px] text-slate-500 w-8">{xrayOpacity}%</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              wireframe
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            Wireframe
          </button>
          <button
            type="button"
            onClick={() => {
              setYaw(0.65);
              setPitch(0.38);
              setZoom(1.0);
              setExplodeFactor(0);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset View
          </button>
        </div>
      </div>
    </div>
  );
};
