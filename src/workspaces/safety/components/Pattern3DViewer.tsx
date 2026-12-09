import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  Activity,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  Eye,
  EyeOff,
  Focus,
  Layers,
  RefreshCw,
  RotateCcw,
  Scissors,
  Tag,
} from 'lucide-react';
import type {
  Blueprint3D,
  Blueprint3DPart,
  OriginalPatentDocument,
} from '../types/research';
import {
  buildCompositePartGroup,
  buildMathSurfaceGroup,
  createProceduralTextures,
  type CadViewMode,
} from '../lib/cadBuilder';

export interface Pattern3DHandle {
  captureSnapshots: () => Promise<{ assembledPng: string | null; explodedPng: string | null }>;
  exportGlb: (filename?: string) => void;
}

interface Pattern3DViewerProps {
  blueprint: Blueprint3D;
  title: string;
  isLoading?: boolean;
  patentDocuments?: OriginalPatentDocument[];
  onRebuildFromSheet?: (sheetUrls: string[], focusSheetLabel: string) => void;
  isRebuilding3d?: boolean;
}

type SliceAxis = 'off' | 'x' | 'y' | 'z';

const _vec3 = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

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

function formatPartBadge(part: Blueprint3DPart, fallbackIdx: number): string {
  const refNum = String(part.patentRefNumeral || '').trim();
  if (refNum && refNum.length <= 6) {
    return refNum;
  }
  return String(part.calloutNumber ?? fallbackIdx + 1);
}

function normalizeBlueprint(raw: Blueprint3D | undefined): Blueprint3D {
  if (!raw || !Array.isArray(raw.parts) || raw.parts.length === 0) {
    return {
      modelFidelity: 'conceptual',
      modelDisclaimer: 'Conceptual schematic CAD assembly.',
      parts: [
        {
          id: 'base_housing',
          plainLabel: 'Cutaway Outer Housing',
          plainRole: 'Supports and shields internal mechanism layers.',
          shape: 'cutaway_shell',
          dimensions: [2.6, 1.5, 2.6],
          position: [0, 0.9, 0],
          rotation: [0, 0, 0],
          explodeOffset: [0, -0.5, 0],
          materialStyle: 'metal',
          colorHex: '#64748b',
          isMissingPiece: false,
          calloutNumber: 1,
          assemblyGroup: 'Outer Housing',
          jointType: 'base_datum',
          detailNote: '270-degree cutaway structural shell',
        },
        {
          id: 'barrier_core',
          plainLabel: 'Layered Active Core',
          plainRole: 'Absorbs thermal, pressure, or mechanical loads.',
          shape: 'layered_panel',
          dimensions: [1.8, 0.7, 1.8],
          position: [0, 0.9, 0],
          rotation: [0, 0, 0],
          explodeOffset: [0, 0.65, 0],
          materialStyle: 'safety_accent',
          colorHex: '#2563eb',
          isMissingPiece: false,
          calloutNumber: 2,
          assemblyGroup: 'Active Core',
          parentPartId: 'base_housing',
          jointType: 'nested_inside',
          detailNote: 'Multi-ply core module',
        },
        {
          id: 'top_flange',
          plainLabel: 'Bolted Retaining Collar',
          plainRole: 'Locks the containment barrier under operating load.',
          shape: 'flanged_collar',
          dimensions: [2.1, 0.35, 2.1],
          position: [0, 1.7, 0],
          rotation: [0, 0, 0],
          explodeOffset: [0, 1.25, 0],
          materialStyle: 'metal',
          colorHex: '#475569',
          isMissingPiece: false,
          calloutNumber: 3,
          assemblyGroup: 'Outer Housing',
          parentPartId: 'base_housing',
          jointType: 'bolted_flange',
          detailNote: '6-bolt flanged collar with elastomer gasket',
        },
        {
          id: 'missing_zone',
          plainLabel: 'Undisclosed Seal / Tolerance',
          plainRole: 'Omitted parameter from public filings.',
          shape: 'box',
          dimensions: [1.3, 0.45, 1.3],
          position: [0, 1.35, 0],
          rotation: [0, 0, 0],
          explodeOffset: [1.1, 0.9, 0],
          materialStyle: 'wireframe_missing',
          colorHex: '#d97706',
          isMissingPiece: true,
          calloutNumber: 4,
          assemblyGroup: 'Omitted Spec',
          parentPartId: 'barrier_core',
          jointType: 'nested_inside',
          detailNote: 'Omitted proprietary tolerance',
        },
      ],
      flowPaths: [],
    };
  }
  return {
    ...raw,
    parts: raw.parts.map((p, idx) => ({
      ...p,
      calloutNumber: p.calloutNumber ?? idx + 1,
    })),
  };
}

interface PartGroupRecord {
  group: THREE.Group;
  mirroredGroup: THREE.Group | null;
  part: Blueprint3DPart;
  basePos: THREE.Vector3;
  mirroredBasePos: THREE.Vector3 | null;
  interactiveMeshes: THREE.Mesh[];
  primaryMaterial: THREE.MeshStandardMaterial;
  explodeGuide: THREE.Line | null;
}

export const Pattern3DViewer = forwardRef<Pattern3DHandle, Pattern3DViewerProps>(
  (
    {
      blueprint: rawBlueprint,
      title,
      isLoading = false,
      patentDocuments = [],
      onRebuildFromSheet,
      isRebuilding3d = false,
    },
    ref,
  ) => {
    const blueprint = useMemo(() => normalizeBlueprint(rawBlueprint), [rawBlueprint]);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const calloutLayerRef = useRef<HTMLDivElement | null>(null);
    const calloutElRefs = useRef<Record<string, HTMLButtonElement | null>>({});

    // Flatten available official patent sheets for Side-by-Side Compare & Sheet Rebuild
    const availableSheets = useMemo(() => {
      const list: Array<{
        patentId: string;
        sheetNumber: number;
        label: string;
        imageUrl: string;
        proxyUrl: string;
      }> = [];
      for (const doc of patentDocuments || []) {
        for (const sh of doc.sheets || []) {
          list.push({
            patentId: doc.patentId,
            sheetNumber: sh.sheetNumber,
            label: `${doc.patentId} · ${sh.label}`,
            imageUrl: sh.imageUrl,
            proxyUrl: sh.proxyUrl,
          });
        }
      }
      return list;
    }, [patentDocuments]);

    const hasPatentSheets = availableSheets.length > 0;
    const hasMathSurface = Boolean(blueprint.mathSurface?.evaluableFormula);

    const [sceneTab, setSceneTab] = useState<'cad' | 'math'>(
      blueprint.modelKind === 'math_surface' && hasMathSurface ? 'math' : 'cad',
    );
    const [compareMode, setCompareMode] = useState(false);
    const [compareSheetIdx, setCompareSheetIdx] = useState(0);
    const [explodeAmount, setExplodeAmount] = useState(0);
    const [viewMode, setViewMode] = useState<CadViewMode>('shaded');
    const [showCallouts, setShowCallouts] = useState(true);
    const [selectedPart, setSelectedPart] = useState<Blueprint3DPart | null>(null);
    const [hiddenPartIds, setHiddenPartIds] = useState<string[]>([]);
    const [sliceAxis, setSliceAxis] = useState<SliceAxis>('off');
    const [slicePosition, setSlicePosition] = useState(0);
    const [dockCollapsed, setDockCollapsed] = useState(false);
    const [webglUnavailable, setWebglUnavailable] = useState(false);

    useEffect(() => {
      if (blueprint.modelKind === 'math_surface' && blueprint.mathSurface?.evaluableFormula) {
        setSceneTab('math');
      } else {
        setSceneTab('cad');
      }
      setSelectedPart(null);
      setHiddenPartIds([]);
      setSliceAxis('off');
      setSlicePosition(0);
      setCompareSheetIdx(0);
    }, [blueprint]);

    useEffect(() => {
      if (!hasPatentSheets && compareMode) {
        setCompareMode(false);
      }
    }, [hasPatentSheets, compareMode]);

    const explodeTargetRef = useRef(0);
    const explodeCurrentRef = useRef(0);
    const showCalloutsRef = useRef(true);
    const hiddenIdsRef = useRef<Set<string>>(new Set());

    const runtimeRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      assemblyGroup: THREE.Group;
      partRecords: PartGroupRecord[];
      center: THREE.Vector3;
      radius: number;
      boundsBox: THREE.Box3;
      requestRender: () => void;
      applyExplodeImmediate: (val: number) => void;
      applyViewMode: (mode: CadViewMode) => void;
      applySlice: (axis: SliceAxis, normPos: number) => void;
      applyVisibility: (hiddenIds: string[]) => void;
      selectPartById: (id: string) => void;
      updateCalloutPositions: () => void;
    } | null>(null);

    useEffect(() => {
      explodeTargetRef.current = explodeAmount;
      runtimeRef.current?.requestRender();
    }, [explodeAmount]);

    useEffect(() => {
      runtimeRef.current?.applyViewMode(viewMode);
    }, [viewMode]);

    useEffect(() => {
      runtimeRef.current?.applySlice(sliceAxis, slicePosition);
    }, [sliceAxis, slicePosition]);

    useEffect(() => {
      hiddenIdsRef.current = new Set(hiddenPartIds);
      runtimeRef.current?.applyVisibility(hiddenPartIds);
    }, [hiddenPartIds]);

    useEffect(() => {
      showCalloutsRef.current = showCallouts;
      if (calloutLayerRef.current) {
        calloutLayerRef.current.style.display = showCallouts ? 'block' : 'none';
      }
      runtimeRef.current?.updateCalloutPositions();
    }, [showCallouts]);

    useImperativeHandle(ref, () => ({
      captureSnapshots: async () => {
        const rt = runtimeRef.current;
        if (!rt) return { assembledPng: null, explodedPng: null };

        const prevPos = rt.camera.position.clone();
        const prevTarget = rt.controls.target.clone();
        const prevExplode = explodeCurrentRef.current;

        const dist = Math.max(4.5, rt.radius * 2.15);
        rt.camera.position.set(
          rt.center.x + dist * 0.72,
          rt.center.y + dist * 0.54,
          rt.center.z + dist * 0.78,
        );
        rt.controls.target.copy(rt.center);
        rt.controls.update();

        rt.applySlice('off', 0);
        rt.applyVisibility([]);
        rt.applyExplodeImmediate(0);
        rt.renderer.render(rt.scene, rt.camera);
        const assembledPng = rt.renderer.domElement.toDataURL('image/png');

        rt.applyExplodeImmediate(1);
        rt.renderer.render(rt.scene, rt.camera);
        const explodedPng = rt.renderer.domElement.toDataURL('image/png');

        rt.camera.position.copy(prevPos);
        rt.controls.target.copy(prevTarget);
        rt.applyExplodeImmediate(prevExplode);
        rt.applyVisibility(hiddenPartIds);
        rt.applySlice(sliceAxis, slicePosition);
        rt.controls.update();
        rt.requestRender();

        return { assembledPng, explodedPng };
      },
      exportGlb: (filename?: string) => {
        const rt = runtimeRef.current;
        if (!rt) return;
        const exporter = new GLTFExporter();
        exporter.parse(
          rt.assemblyGroup,
          (result) => {
            const blob =
              result instanceof ArrayBuffer
                ? new Blob([result], { type: 'model/gltf-binary' })
                : new Blob([JSON.stringify(result)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const safeName = (filename || title || 'safety-pattern-3d')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-|-$/g, '');
            a.download = `${safeName}.glb`;
            a.click();
            URL.revokeObjectURL(url);
          },
          (err) => {
            console.error('GLTF export failed:', err);
          },
          { binary: true },
        );
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      setWebglUnavailable(false);
      const isSoftwareGl = detectSoftwareWebGL();
      const width = container.clientWidth || 720;
      const height = container.clientHeight || 480;

      let renderer: THREE.WebGLRenderer;
      let scene: THREE.Scene;
      let camera: THREE.PerspectiveCamera;
      let envRT: THREE.WebGLRenderTarget;
      let textures: ReturnType<typeof createProceduralTextures>;

      const clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 100);
      const clippingPlanes = [clipPlane];

      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf1f5f9);
        scene.fog = new THREE.Fog(0xf1f5f9, 18, 44);

        camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 120);

        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;
        renderer.localClippingEnabled = true;
        renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = !isSoftwareGl;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        const roomEnv = new RoomEnvironment();
        envRT = pmremGenerator.fromScene(roomEnv, 0.04);
        scene.environment = envRT.texture;
        roomEnv.dispose();
        pmremGenerator.dispose();

        textures = createProceduralTextures(renderer.capabilities.getMaxAnisotropy());
      } catch (err) {
        console.error('WebGL initialization failed, switching to 2.5D fallback:', err);
        setWebglUnavailable(true);
        return;
      }

      // Studio CAD lighting rig
      const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.95);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
      keyLight.position.set(6, 11, 6);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -7;
      keyLight.shadow.camera.right = 7;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -7;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.9);
      rimLight.position.set(-6, 5, -5);
      scene.add(rimLight);

      const grid = new THREE.GridHelper(14, 28, 0xcbd5e1, 0xe2e8f0);
      grid.position.y = 0;
      scene.add(grid);

      const shadowGeo = new THREE.PlaneGeometry(11, 11);
      const shadowMat = new THREE.ShadowMaterial({ opacity: 0.14 });
      const shadowFloor = new THREE.Mesh(shadowGeo, shadowMat);
      shadowFloor.rotation.x = -Math.PI / 2;
      shadowFloor.position.y = 0.008;
      shadowFloor.receiveShadow = true;
      scene.add(shadowFloor);

      const assemblyGroup = new THREE.Group();
      scene.add(assemblyGroup);

      const partRecords: PartGroupRecord[] = [];
      const partPositionMap = new Map<string, THREE.Vector3>();
      let mathSurfaceRefs: ReturnType<typeof buildMathSurfaceGroup> | null = null;
      const flowGroup = new THREE.Group();
      const explodeGuidesGroup = new THREE.Group();
      scene.add(explodeGuidesGroup);

      // Visual translucent indicator for the active cross-section cutting plane
      const sectionIndicatorGeo = new THREE.PlaneGeometry(6.2, 6.2);
      const sectionIndicatorMat = new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const sectionIndicator = new THREE.Mesh(sectionIndicatorGeo, sectionIndicatorMat);
      const sectionBorder = new THREE.LineSegments(
        new THREE.EdgesGeometry(sectionIndicatorGeo),
        new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.55 }),
      );
      sectionIndicator.add(sectionBorder);
      sectionIndicator.visible = false;
      scene.add(sectionIndicator);

      if (sceneTab === 'math' && blueprint.mathSurface) {
        mathSurfaceRefs = buildMathSurfaceGroup(blueprint.mathSurface);
        assemblyGroup.add(mathSurfaceRefs.group);
      } else {
        for (const part of blueprint.parts) {
          const { group, interactiveMeshes, primaryMaterial } = buildCompositePartGroup(
            part,
            textures,
            isSoftwareGl,
            clippingPlanes,
          );

          const pos = Array.isArray(part.position) ? part.position : [0, 1, 0];
          const rot = Array.isArray(part.rotation) ? part.rotation : [0, 0, 0];
          const px = Number.isFinite(Number(pos[0])) ? Number(pos[0]) : 0;
          const py = Number.isFinite(Number(pos[1])) ? Math.max(0.08, Number(pos[1])) : 0.8;
          const pz = Number.isFinite(Number(pos[2])) ? Number(pos[2]) : 0;
          const rx = Number(rot[0]) || 0;
          const ry = Number(rot[1]) || 0;
          const rz = Number(rot[2]) || 0;

          group.position.set(px, py, pz);
          group.rotation.set(rx, ry, rz);
          assemblyGroup.add(group);

          // Optional exact symmetric X-mirror twin
          let mirroredGroup: THREE.Group | null = null;
          let mirroredBasePos: THREE.Vector3 | null = null;
          const combinedInteractive = [...interactiveMeshes];

          if (part.mirrorX && Math.abs(px) > 0.08) {
            const builtTwin = buildCompositePartGroup(
              part,
              textures,
              isSoftwareGl,
              clippingPlanes,
            );
            mirroredGroup = builtTwin.group;
            mirroredGroup.position.set(-px, py, pz);
            mirroredGroup.rotation.set(rx, -ry, -rz);
            assemblyGroup.add(mirroredGroup);
            mirroredBasePos = mirroredGroup.position.clone();
            combinedInteractive.push(...builtTwin.interactiveMeshes);
          }

          // Subtle dashed guide line shown during Exploded View
          const guideGeo = new THREE.BufferGeometry().setFromPoints([
            group.position.clone(),
            group.position.clone(),
          ]);
          const guideMat = new THREE.LineDashedMaterial({
            color: 0x3b82f6,
            dashSize: 0.08,
            gapSize: 0.06,
            transparent: true,
            opacity: 0.5,
          });
          const explodeGuide = new THREE.Line(guideGeo, guideMat);
          explodeGuide.visible = false;
          explodeGuidesGroup.add(explodeGuide);

          partRecords.push({
            group,
            mirroredGroup,
            part,
            basePos: group.position.clone(),
            mirroredBasePos,
            interactiveMeshes: combinedInteractive,
            primaryMaterial,
            explodeGuide,
          });
          partPositionMap.set(part.id, group.position.clone());
        }

        // Flow conduits with directional arrow cones
        for (const fp of blueprint.flowPaths ?? []) {
          const start = partPositionMap.get(fp.fromPartId);
          const end = partPositionMap.get(fp.toPartId);
          if (!start || !end || start.distanceToSquared(end) < 0.001) continue;
          const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.45, 0));
          const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
          const col = safeColor(fp.colorHex, '#2563EB');
          const tubeMat = new THREE.MeshStandardMaterial({
            color: col,
            roughness: 0.34,
            metalness: 0.15,
            clippingPlanes,
          });
          const tubeGeo = new THREE.TubeGeometry(curve, 22, 0.026, 10, false);
          flowGroup.add(new THREE.Mesh(tubeGeo, tubeMat));

          const arrowPos = curve.getPoint(0.65);
          const tangent = curve.getTangent(0.65).normalize();
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.19, 14), tubeMat);
          cone.position.copy(arrowPos);
          cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
          flowGroup.add(cone);
        }
        assemblyGroup.add(flowGroup);
      }

      // Auto-frame camera cleanly around the assembly bounding box
      const boundsBox = new THREE.Box3().setFromObject(assemblyGroup);
      const center = new THREE.Vector3(0, 1, 0);
      const size = new THREE.Vector3(3, 2, 3);
      if (!boundsBox.isEmpty()) {
        boundsBox.getCenter(center);
        boundsBox.getSize(size);
      }
      const radius = Math.max(1.7, size.length() * 0.54);
      const dist = radius * 2.15;
      camera.position.set(
        center.x + dist * 0.72,
        center.y + dist * 0.52,
        center.z + dist * 0.78,
      );

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(center);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minDistance = 1.2;
      controls.maxDistance = Math.max(18, dist * 3.2);
      controls.maxPolarAngle = Math.PI / 2 - 0.02;
      controls.update();

      const updateCalloutPositions = () => {
        if (!showCalloutsRef.current || !container) return;
        const w = container.clientWidth || 720;
        const h = container.clientHeight || 480;
        for (const rec of partRecords) {
          const el = calloutElRefs.current[rec.part.id];
          if (!el) continue;
          if (hiddenIdsRef.current.has(rec.part.id)) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            continue;
          }
          _projVec.copy(rec.group.position);
          _projVec.y += 0.16;
          _projVec.project(camera);
          if (_projVec.z > 1 || _projVec.z < -1) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            continue;
          }
          const x = (_projVec.x * 0.5 + 0.5) * w;
          const y = (-_projVec.y * 0.5 + 0.5) * h;
          if (x < 22 || x > w - 22 || y < 22 || y > h - 72) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
          } else {
            el.style.opacity = '1';
            el.style.pointerEvents = 'auto';
            el.style.transform = `translate3d(${Math.round(x - 14)}px, ${Math.round(y - 12)}px, 0)`;
          }
        }
      };

      const applyExplodeImmediate = (val: number) => {
        explodeCurrentRef.current = val;
        if (mathSurfaceRefs) {
          if (mathSurfaceRefs.thresholdPlane) {
            const baseY = Number(mathSurfaceRefs.thresholdPlane.userData.baseY ?? 1.4);
            mathSurfaceRefs.thresholdPlane.position.y = baseY + val * 1.1;
          }
          const mBase = mathSurfaceRefs.missingZone.userData.basePos as THREE.Vector3;
          mathSurfaceRefs.missingZone.position.set(
            mBase.x + val * 0.85,
            mBase.y + val * 0.75,
            mBase.z - val * 0.85,
          );
          return;
        }
        for (const rec of partRecords) {
          const off = Array.isArray(rec.part.explodeOffset)
            ? rec.part.explodeOffset
            : [0, 0.7, 0];
          const ex = Number(off[0]) || 0;
          const ey = Number(off[1]) || 0;
          const ez = Number(off[2]) || 0;

          rec.group.position.set(
            rec.basePos.x + ex * val,
            Math.max(0.08, rec.basePos.y + ey * val),
            rec.basePos.z + ez * val,
          );

          if (rec.mirroredGroup && rec.mirroredBasePos) {
            rec.mirroredGroup.position.set(
              rec.mirroredBasePos.x - ex * val,
              Math.max(0.08, rec.mirroredBasePos.y + ey * val),
              rec.mirroredBasePos.z + ez * val,
            );
          }

          if (rec.explodeGuide) {
            const showGuide = val > 0.04 && !hiddenIdsRef.current.has(rec.part.id);
            rec.explodeGuide.visible = showGuide;
            if (showGuide) {
              const posAttr = rec.explodeGuide.geometry.getAttribute(
                'position',
              ) as THREE.BufferAttribute;
              posAttr.setXYZ(0, rec.basePos.x, rec.basePos.y, rec.basePos.z);
              posAttr.setXYZ(
                1,
                rec.group.position.x,
                rec.group.position.y,
                rec.group.position.z,
              );
              posAttr.needsUpdate = true;
              rec.explodeGuide.computeLineDistances();
            }
          }
        }
        flowGroup.visible = val < 0.14;
        updateCalloutPositions();
      };

      const applySlice = (axis: SliceAxis, normPos: number) => {
        if (axis === 'off' || sceneTab === 'math') {
          clipPlane.normal.set(-1, 0, 0);
          clipPlane.constant = 100;
          sectionIndicator.visible = false;
        } else {
          const t = (normPos + 1) * 0.5; // 0..1
          const pad = 0.25;
          if (axis === 'x') {
            const coord = THREE.MathUtils.lerp(boundsBox.min.x - pad, boundsBox.max.x + pad, t);
            clipPlane.normal.set(-1, 0, 0);
            clipPlane.constant = coord;
            sectionIndicator.rotation.set(0, Math.PI / 2, 0);
            sectionIndicator.position.set(coord, center.y, center.z);
          } else if (axis === 'y') {
            const coord = THREE.MathUtils.lerp(boundsBox.min.y - pad, boundsBox.max.y + pad, t);
            clipPlane.normal.set(0, -1, 0);
            clipPlane.constant = coord;
            sectionIndicator.rotation.set(Math.PI / 2, 0, 0);
            sectionIndicator.position.set(center.x, coord, center.z);
          } else {
            const coord = THREE.MathUtils.lerp(boundsBox.min.z - pad, boundsBox.max.z + pad, t);
            clipPlane.normal.set(0, 0, -1);
            clipPlane.constant = coord;
            sectionIndicator.rotation.set(0, 0, 0);
            sectionIndicator.position.set(center.x, center.y, coord);
          }
          sectionIndicator.visible = true;
        }
        requestRender();
      };

      const applyVisibility = (hiddenIds: string[]) => {
        const set = new Set(hiddenIds);
        for (const rec of partRecords) {
          const vis = !set.has(rec.part.id);
          rec.group.visible = vis;
          if (rec.mirroredGroup) rec.mirroredGroup.visible = vis;
          if (rec.explodeGuide) {
            rec.explodeGuide.visible = vis && explodeCurrentRef.current > 0.04;
          }
        }
        updateCalloutPositions();
        requestRender();
      };

      const applyViewMode = (mode: CadViewMode) => {
        scene.background = new THREE.Color(mode === 'patent_line' ? 0xf8fafc : 0xf1f5f9);
        for (const rec of partRecords) {
          const isMissing =
            rec.part.isMissingPiece || rec.part.materialStyle === 'wireframe_missing';
          const isShell =
            rec.part.shape === 'cutaway_shell' ||
            rec.part.shape === 'box' ||
            rec.part.shape === 'cylinder' ||
            rec.part.shape === 'hollow_pipe' ||
            rec.part.shape === 'custom_extrude';

          for (const mesh of rec.interactiveMeshes) {
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (isMissing) continue;

            if (mode === 'patent_line') {
              mat.color.setHex(
                rec.part.materialStyle === 'safety_accent' ? 0x2563eb : 0xf8fafc,
              );
              mat.metalness = 0.05;
              mat.roughness = 0.9;
              mat.transparent = false;
              mat.opacity = 1;
              mat.depthWrite = true;
            } else if (mode === 'cutaway') {
              mat.color.setHex(mesh.userData.baseColorHex ?? 0x64748b);
              if (isShell) {
                mat.transparent = true;
                mat.opacity = 0.26;
                mat.depthWrite = false;
              } else {
                mat.transparent = Boolean(mesh.userData.originalTransparent);
                mat.opacity = Number(mesh.userData.originalOpacity ?? 1);
                mat.depthWrite = !mat.transparent;
              }
            } else {
              mat.color.setHex(mesh.userData.baseColorHex ?? 0x64748b);
              mat.transparent = Boolean(mesh.userData.originalTransparent);
              mat.opacity = Number(mesh.userData.originalOpacity ?? 1);
              mat.depthWrite = !mat.transparent;
              mat.metalness = rec.part.materialStyle === 'metal' ? 0.84 : 0.14;
              mat.roughness = rec.part.materialStyle === 'metal' ? 0.28 : 0.56;
            }
            mat.needsUpdate = true;

            mesh.traverse((child) => {
              if ((child as THREE.LineSegments).isLineSegments && child.userData.isEdgeOutline) {
                const lmat = (child as THREE.LineSegments).material as THREE.LineBasicMaterial;
                if (mode === 'patent_line') {
                  lmat.color.setHex(0x0f172a);
                  lmat.opacity = 0.92;
                } else {
                  lmat.color.setHex(child.userData.defaultColor ?? 0x0f172a);
                  lmat.opacity = child.userData.defaultOpacity ?? 0.3;
                }
              }
            });
          }
        }
        requestRender();
      };

      const selectPartById = (id: string) => {
        for (const rec of partRecords) {
          for (const m of rec.interactiveMeshes) {
            const mat = m.material as THREE.MeshStandardMaterial;
            mat.emissive.setHex(m.userData.originalEmissive ?? 0x000000);
          }
        }
        const match = partRecords.find((r) => r.part.id === id);
        if (match) {
          for (const m of match.interactiveMeshes) {
            const mat = m.material as THREE.MeshStandardMaterial;
            mat.emissive.setHex(0x1d4ed8);
          }
          setSelectedPart(match.part);
        } else {
          setSelectedPart(null);
        }
        requestRender();
      };

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 16);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function requestRender() {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          renderDirty = false;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          const diff = Math.abs(explodeTargetRef.current - explodeCurrentRef.current);
          if (diff > 0.002) {
            const nextVal = THREE.MathUtils.damp(
              explodeCurrentRef.current,
              explodeTargetRef.current,
              8,
              dt,
            );
            applyExplodeImmediate(nextVal);
            renderDirty = true;
          }

          controls.update();
          updateCalloutPositions();
          renderer.render(scene, camera);
          const done = () => {
            renderBusy = false;
            if (renderDirty) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      controls.addEventListener('change', requestRender);

      const raycaster = new THREE.Raycaster();
      raycaster.layers.set(1);
      const pointer = new THREE.Vector2();
      const allInteractiveMeshes = partRecords.flatMap((r) => r.interactiveMeshes);

      const onPointerClick = (ev: MouseEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const visibleMeshes = allInteractiveMeshes.filter((m) => {
          let cur: THREE.Object3D | null = m;
          while (cur) {
            if (!cur.visible) return false;
            cur = cur.parent;
          }
          return true;
        });
        const hits = raycaster.intersectObjects(visibleMeshes, false);
        if (hits.length > 0) {
          const hitMesh = hits[0].object as THREE.Mesh;
          selectPartById(String(hitMesh.userData.partId || ''));
        } else {
          selectPartById('');
        }
      };

      renderer.domElement.addEventListener('click', onPointerClick);

      const updateSize = () => {
        if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
        const w = container.clientWidth || 720;
        const h = container.clientHeight || 480;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        updateCalloutPositions();
        requestRender();
      };

      const resizeObserver =
        typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
      resizeObserver?.observe(container);
      window.addEventListener('resize', updateSize);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      renderer.render(scene, camera);

      runtimeRef.current = {
        renderer,
        scene,
        camera,
        controls,
        assemblyGroup,
        partRecords,
        center,
        radius,
        boundsBox,
        requestRender,
        applyExplodeImmediate,
        applyViewMode,
        applySlice,
        applyVisibility,
        selectPartById,
        updateCalloutPositions,
      };

      applyViewMode(viewMode);
      applyVisibility(hiddenPartIds);
      applySlice(sliceAxis, slicePosition);
      updateCalloutPositions();
      requestRender();

      return () => {
        resizeObserver?.disconnect();
        window.removeEventListener('resize', updateSize);
        renderer.domElement.removeEventListener('click', onPointerClick);
        controls.removeEventListener('change', requestRender);
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        controls.dispose();
        envRT.dispose();
        textures.dispose();
        scene.traverse((obj) => {
          if (
            (obj as THREE.Mesh).isMesh ||
            (obj as THREE.LineSegments).isLineSegments ||
            (obj as THREE.Line).isLine
          ) {
            const m = obj as THREE.Mesh;
            m.geometry.dispose();
            if (Array.isArray(m.material)) {
              m.material.forEach((mat) => mat.dispose());
            } else if (m.material) {
              m.material.dispose();
            }
          }
        });
        renderer.dispose();
        runtimeRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [blueprint, sceneTab]);

    const setCameraPreset = (preset: 'iso' | 'front' | 'side' | 'top') => {
      const rt = runtimeRef.current;
      if (!rt) return;
      const d = rt.radius * 2.15;
      if (preset === 'iso')
        _vec3.set(rt.center.x + d * 0.72, rt.center.y + d * 0.52, rt.center.z + d * 0.78);
      if (preset === 'front')
        _vec3.set(rt.center.x, rt.center.y + d * 0.14, rt.center.z + d * 1.08);
      if (preset === 'side')
        _vec3.set(rt.center.x + d * 1.08, rt.center.y + d * 0.14, rt.center.z);
      if (preset === 'top')
        _vec3.set(rt.center.x + 0.01, rt.center.y + d * 1.2, rt.center.z + 0.25);
      rt.camera.position.copy(_vec3);
      rt.controls.target.copy(rt.center);
      rt.controls.update();
      rt.updateCalloutPositions();
      rt.requestRender();
    };

    const handleSaveSnapshotPng = () => {
      const rt = runtimeRef.current;
      if (!rt) return;
      rt.renderer.render(rt.scene, rt.camera);
      const url = rt.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'safety-3d-cad'}.png`;
      a.click();
    };

    const togglePartVisibility = (partId: string) => {
      setHiddenPartIds((prev) =>
        prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId],
      );
    };

    const isolatePart = (partId: string) => {
      const others = blueprint.parts.filter((p) => p.id !== partId).map((p) => p.id);
      const isAlreadyIsolated =
        hiddenPartIds.length === others.length && !hiddenPartIds.includes(partId);
      setHiddenPartIds(isAlreadyIsolated ? [] : others);
    };

    const activeCompareSheet = availableSheets[compareSheetIdx] || availableSheets[0] || null;
    const busyOverlay = isLoading || isRebuilding3d;

    return (
      <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
        {/* Top Studio Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700">
            {sceneTab === 'math' ? (
              <Activity className="h-4 w-4 text-blue-600" />
            ) : (
              <Box className="h-4 w-4 text-blue-600" />
            )}
            <span className="font-semibold text-slate-900">
              {sceneTab === 'math'
                ? '3D Mathematical Safety Surface'
                : '3D Patent-Matched Parametric CAD Studio'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="font-mono text-[11px] text-slate-500">
              {sceneTab === 'math'
                ? blueprint.mathSurface?.title || 'Equation Response Field'
                : `${blueprint.parts.length} mated parts`}
            </span>
            {sceneTab === 'cad' && blueprint.reconstructedFromSheet && (
              <>
                <span className="text-slate-300">|</span>
                <span className="font-mono text-[11px] text-blue-700">
                  {blueprint.reconstructedFromSheet}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasMathSurface && (
              <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSceneTab('cad')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    sceneTab === 'cad' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Hardware CAD
                </button>
                <button
                  type="button"
                  onClick={() => setSceneTab('math')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    sceneTab === 'math' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  3D Math Surface
                </button>
              </div>
            )}

            {sceneTab === 'cad' && hasPatentSheets && (
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareMode
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>{compareMode ? 'Exit Compare' : 'Compare to Patent Plate'}</span>
              </button>
            )}

            {!webglUnavailable && (
              <>
                {sceneTab === 'cad' && (
                  <button
                    type="button"
                    onClick={() => setShowCallouts((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showCallouts
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Tag className="h-3.5 w-3.5" />
                    <span>Ref Pins</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveSnapshotPng}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>PNG</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const rt = runtimeRef.current;
                if (!rt) return;
                const exporter = new GLTFExporter();
                exporter.parse(
                  rt.assemblyGroup,
                  (result) => {
                    const blob =
                      result instanceof ArrayBuffer
                        ? new Blob([result], { type: 'model/gltf-binary' })
                        : new Blob([JSON.stringify(result)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'safety-model'}.glb`;
                    a.click();
                    URL.revokeObjectURL(url);
                  },
                  (err) => console.error(err),
                  { binary: true },
                );
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.GLB</span>
            </button>
          </div>
        </div>

        {/* Main Viewport Stage (Single or Side-by-Side Patent Plate Compare) */}
        <div
          className={
            compareMode && activeCompareSheet
              ? 'grid grid-cols-1 lg:grid-cols-12 border-b border-slate-100'
              : 'w-full'
          }
        >
          {compareMode && activeCompareSheet && (
            <div className="lg:col-span-5 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 bg-white h-[500px]">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50 text-xs">
                <span className="font-mono font-semibold text-slate-800 truncate">
                  {activeCompareSheet.label}
                </span>
                {onRebuildFromSheet && (
                  <button
                    type="button"
                    disabled={busyOverlay}
                    onClick={() =>
                      onRebuildFromSheet(
                        [activeCompareSheet.imageUrl],
                        `${activeCompareSheet.label} (Vision-Matched)`,
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3 w-3 ${isRebuilding3d ? 'animate-spin' : ''}`} />
                    <span>Rebuild 3D from Sheet</span>
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-auto p-3 flex items-center justify-center bg-white">
                <img
                  src={activeCompareSheet.proxyUrl}
                  alt={activeCompareSheet.label}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
              {availableSheets.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-t border-slate-200 bg-slate-50">
                  {availableSheets.map((sh, i) => (
                    <button
                      key={`${sh.patentId}_${sh.sheetNumber}`}
                      type="button"
                      onClick={() => setCompareSheetIdx(i)}
                      className={`px-2 py-1 rounded text-[11px] font-mono font-medium cursor-pointer shrink-0 ${
                        i === compareSheetIdx
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      S{sh.sheetNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div
            className={`relative h-[500px] bg-slate-100 ${
              compareMode && activeCompareSheet ? 'lg:col-span-7' : 'w-full'
            }`}
          >
            {busyOverlay && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-100/90">
                <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-white border border-slate-200 shadow-xs text-xs font-medium text-slate-700">
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                  <span>
                    {isRebuilding3d
                      ? 'Reconstructing parametric 3D CAD from selected patent sheet...'
                      : 'Analyzing patent plate & building parametric 3D CAD assembly...'}
                  </span>
                </div>
              </div>
            )}

            {webglUnavailable ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-slate-100">
                <svg viewBox="0 0 700 340" className="w-full h-full max-h-[340px]">
                  {blueprint.parts.map((part, i) => {
                    const px = 65 + i * 42 + (part.explodeOffset?.[0] ?? 0) * explodeAmount * 30;
                    const py = 240 - i * 14 - (part.explodeOffset?.[1] ?? 0) * explodeAmount * 30;
                    return (
                      <g
                        key={part.id}
                        onClick={() => setSelectedPart(part)}
                        className="cursor-pointer"
                      >
                        <polygon
                          points={`${px},${py} ${px + 90},${py - 28} ${px + 180},${py} ${px + 90},${py + 28}`}
                          fill={part.isMissingPiece ? '#FFFBEB' : part.colorHex || '#64748B'}
                          fillOpacity={part.isMissingPiece ? 0.65 : 0.88}
                          stroke={part.isMissingPiece ? '#D97706' : '#0F172A'}
                          strokeWidth={part.isMissingPiece ? 2 : 1.2}
                          strokeDasharray={part.isMissingPiece ? '5 4' : undefined}
                        />
                        <text
                          x={px + 90}
                          y={py + 4}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill={part.isMissingPiece ? '#92400E' : '#0F172A'}
                        >
                          [{formatPartBadge(part, i)}] {part.plainLabel.slice(0, 16)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="text-xs text-slate-500 mt-1">
                  2.5D Isometric Layer View (WebGL unavailable in this browser context)
                </p>
              </div>
            ) : (
              <>
                <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
                {/* Projected Patent Reference Numeral Pins */}
                {sceneTab === 'cad' && (
                  <div
                    ref={calloutLayerRef}
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                  >
                    {blueprint.parts.map((part, idx) => {
                      const isSel = selectedPart?.id === part.id;
                      const badge = formatPartBadge(part, idx);
                      return (
                        <button
                          key={part.id}
                          ref={(el) => {
                            calloutElRefs.current[part.id] = el;
                          }}
                          type="button"
                          onClick={() => runtimeRef.current?.selectPartById(part.id)}
                          title={`${part.patentRefNumeral ? `Patent Ref ${part.patentRefNumeral}: ` : ''}${part.plainLabel}`}
                          className={`pointer-events-auto absolute top-0 left-0 min-w-6 h-6 px-1.5 rounded-md font-mono text-[10px] font-bold flex items-center justify-center border shadow-xs transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-blue-600 text-white border-white ring-2 ring-blue-400'
                              : part.isMissingPiece
                                ? 'bg-amber-500 text-white border-white'
                                : 'bg-white text-slate-900 border-slate-400 hover:border-blue-600'
                          }`}
                        >
                          {badge}
                        </button>
                      );
                    })}
                  </div>
                )}
                {sceneTab === 'math' && blueprint.mathSurface && (
                  <div className="absolute top-3 left-3 max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-xs text-[11px] space-y-1 z-10">
                    <div className="font-semibold text-slate-900">
                      {blueprint.mathSurface.title}
                    </div>
                    <div className="text-slate-600">
                      X: {blueprint.mathSurface.xLabel} · Y: {blueprint.mathSurface.yLabel}
                    </div>
                    <div className="text-slate-600">
                      Height (Z): {blueprint.mathSurface.zLabel}
                    </div>
                    {blueprint.mathSurface.thresholdLabel && (
                      <div className="font-mono text-red-700">
                        Red Plane: {blueprint.mathSurface.thresholdLabel}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Selected Part Engineering Inspector */}
            {selectedPart && (
              <div className="absolute top-3 left-3 max-w-xs rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm text-xs z-10 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-slate-900">
                    <span className="font-mono text-blue-700 mr-1">
                      {selectedPart.patentRefNumeral
                        ? `Ref ${selectedPart.patentRefNumeral}`
                        : `[${selectedPart.calloutNumber ?? '·'}]`}
                    </span>
                    {selectedPart.plainLabel}
                  </div>
                  {selectedPart.isMissingPiece && (
                    <span className="font-mono text-[10px] font-semibold text-amber-700 shrink-0">
                      OMITTED
                    </span>
                  )}
                </div>
                <p className="text-slate-600 leading-relaxed">{selectedPart.plainRole}</p>
                <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-slate-500">
                  {selectedPart.assemblyGroup && <span>Group: {selectedPart.assemblyGroup}</span>}
                  {selectedPart.jointType && <span>Joint: {selectedPart.jointType}</span>}
                  <span>Geometry: {selectedPart.shape}</span>
                </div>
                {selectedPart.detailNote && (
                  <p className="font-mono text-[11px] text-slate-500">{selectedPart.detailNote}</p>
                )}
                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => togglePartVisibility(selectedPart.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {hiddenPartIds.includes(selectedPart.id) ? (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>Show</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3 w-3" />
                        <span>Hide</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => isolatePart(selectedPart.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Focus className="h-3 w-3" />
                    <span>Isolate</span>
                  </button>
                </div>
              </div>
            )}

            {/* Unified Collapsible Bottom CAD Control Dock */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[min(860px,96%)] flex flex-col items-center z-10">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="mb-1 inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded-t-md hover:text-slate-900 cursor-pointer"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    <span>Show CAD Controls</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    <span>Hide Controls</span>
                  </>
                )}
              </button>

              {!dockCollapsed && (
                <div className="w-full space-y-2 px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl shadow-sm text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Explode Slider */}
                    <div className="flex items-center gap-2 flex-1 min-w-[155px]">
                      <span className="font-medium text-slate-700 whitespace-nowrap">Explode</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={explodeAmount}
                        onChange={(e) => setExplodeAmount(Number(e.target.value))}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                      <span className="font-mono tabular-nums text-slate-500 w-9 text-right">
                        {Math.round(explodeAmount * 100)}%
                      </span>
                    </div>

                    {/* CAD Render Modes */}
                    <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
                      <Eye className="h-3.5 w-3.5 text-slate-400 mr-0.5" />
                      {(
                        [
                          { key: 'shaded', label: 'CAD' },
                          { key: 'cutaway', label: 'X-Ray' },
                          { key: 'patent_line', label: 'Patent Line' },
                        ] as { key: CadViewMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setViewMode(m.key)}
                          className={`px-2 py-1 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                            viewMode === m.key
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Camera Presets */}
                    <div className="flex items-center gap-0.5 border-l border-slate-200 pl-3">
                      {(['iso', 'front', 'side', 'top'] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCameraPreset(preset)}
                          className="px-2 py-1 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium cursor-pointer capitalize whitespace-nowrap"
                        >
                          {preset}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setExplodeAmount(0);
                          setViewMode('shaded');
                          setSliceAxis('off');
                          setSlicePosition(0);
                          setHiddenPartIds([]);
                          setCameraPreset('iso');
                        }}
                        title="Reset View & Unhide All"
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Interactive Cross-Section Slicer Row */}
                  {sceneTab === 'cad' && !webglUnavailable && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 shrink-0">
                        <Scissors className="h-3.5 w-3.5 text-blue-600" />
                        <span>Cross-Section Cut:</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {(['off', 'x', 'y', 'z'] as SliceAxis[]).map((axis) => (
                          <button
                            key={axis}
                            type="button"
                            onClick={() => {
                              setSliceAxis(axis);
                              if (axis !== 'off' && sliceAxis === 'off') {
                                setSlicePosition(0.15);
                              }
                            }}
                            className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase font-semibold cursor-pointer ${
                              sliceAxis === axis
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {axis}
                          </button>
                        ))}
                      </div>
                      {sliceAxis !== 'off' && (
                        <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                          <input
                            type="range"
                            min={-1}
                            max={1}
                            step={0.02}
                            value={slicePosition}
                            onChange={(e) => setSlicePosition(Number(e.target.value))}
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                          <span className="font-mono text-[11px] text-slate-500 w-10 text-right">
                            {Math.round(((slicePosition + 1) / 2) * 100)}%
                          </span>
                        </div>
                      )}
                      {hiddenPartIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHiddenPartIds([])}
                          className="ml-auto text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                        >
                          Show all ({hiddenPartIds.length} hidden)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Assembly Tree / Patent Reference Index & Vision-Match Notes */}
        <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 space-y-2.5">
          {sceneTab === 'cad' && blueprint.matchingSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <div className="flex items-start gap-2">
                <Layers className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" />
                <span>{blueprint.matchingSummary}</span>
              </div>
              {hasPatentSheets && !compareMode && (
                <button
                  type="button"
                  onClick={() => setCompareMode(true)}
                  className="text-[11px] font-semibold text-blue-600 hover:underline shrink-0 cursor-pointer"
                >
                  Open Side-by-Side Plate Compare
                </button>
              )}
            </div>
          )}

          {sceneTab === 'math' && blueprint.mathSurface ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                <strong>Surface Equation:</strong>{' '}
                <code className="font-mono text-slate-900">
                  {blueprint.mathSurface.evaluableFormula}
                </code>
              </span>
              {blueprint.mathSurface.missingZoneDescription && (
                <span className="font-mono text-[11px] text-amber-800">
                  Amber cage = {blueprint.mathSurface.missingZoneDescription}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {blueprint.parts.map((part, idx) => {
                const active = selectedPart?.id === part.id;
                const isHidden = hiddenPartIds.includes(part.id);
                const badge = formatPartBadge(part, idx);
                return (
                  <div
                    key={part.id}
                    className={`inline-flex items-center rounded-md border text-[11px] font-medium transition-colors overflow-hidden ${
                      isHidden
                        ? 'border-slate-200 bg-slate-100 text-slate-400 opacity-70'
                        : active
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : part.isMissingPiece
                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                            : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isHidden) togglePartVisibility(part.id);
                        if (webglUnavailable) {
                          setSelectedPart(part);
                        } else {
                          runtimeRef.current?.selectPartById(part.id);
                        }
                      }}
                      className="px-2 py-1 hover:bg-black/5 cursor-pointer whitespace-nowrap"
                    >
                      <span className="font-mono font-bold mr-1">
                        {part.patentRefNumeral ? `Ref ${badge}` : `[${badge}]`}
                      </span>
                      {part.plainLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePartVisibility(part.id)}
                      title={isHidden ? 'Show part' : 'Hide part'}
                      className="px-1.5 py-1 border-l border-current/10 hover:bg-black/5 cursor-pointer"
                    >
                      {isHidden ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3 opacity-60" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>{blueprint.modelDisclaimer}</span>
            <span className="font-mono text-[11px] text-amber-700">
              {sceneTab === 'math'
                ? 'Green = Safe · Red Plane = Limit · Amber Cage = Uncalibrated'
                : 'Amber wireframe = Omitted / Blocked parameter'}
            </span>
          </div>
        </div>
      </div>
    );
  },
);

Pattern3DViewer.displayName = 'Pattern3DViewer';
