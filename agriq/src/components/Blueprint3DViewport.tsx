import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import {
  Box,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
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
  PartGeometryKind,
  PartMaterialFinish,
  PatentAnnotation3D,
} from '../types.ts';
import { Canvas3DFallbackViewport } from './Canvas3DFallbackViewport.tsx';

interface Blueprint3DViewportProps {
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
  onRegenerate3D?: (feedbackNote?: string) => Promise<void>;
  isRegenerating3D?: boolean;
}

interface PinScreenPos {
  id: string;
  pinNumber: number;
  title: string;
  x: number;
  y: number;
  visible: boolean;
}

const _vec3 = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _bbox = new THREE.Box3();
const _bboxCenter = new THREE.Vector3();
const _bboxSize = new THREE.Vector3();

function createProceduralGeometry(kind: PartGeometryKind): THREE.BufferGeometry {
  switch (kind) {
    case 'curved_runner': {
      // J-shaped curved trailing-shoe wear element (matches EP4215033A1 wear element 40)
      const shape = new THREE.Shape();
      // Start at front upper toe lip, sweep down & around the rounded soil-engaging heel,
      // then run diagonally up along the rear runner spine to the slotted upper tail.
      shape.moveTo(-0.56, -0.02);
      shape.quadraticCurveTo(-0.62, -0.34, -0.32, -0.44);
      shape.quadraticCurveTo(-0.02, -0.50, 0.24, -0.22);
      shape.lineTo(0.58, 0.28);
      shape.lineTo(0.66, 0.44);
      shape.lineTo(0.54, 0.48);
      // Open-ended upper slot notch (44)
      shape.lineTo(0.46, 0.34);
      shape.lineTo(0.38, 0.38);
      shape.lineTo(0.46, 0.49);
      shape.lineTo(0.36, 0.47);
      // Inner top spine sloping down to front aperture ear (42)
      shape.lineTo(-0.08, -0.02);
      shape.quadraticCurveTo(-0.22, 0.08, -0.34, 0.02);
      shape.quadraticCurveTo(-0.44, -0.06, -0.44, -0.22);
      shape.quadraticCurveTo(-0.42, -0.32, -0.26, -0.32);
      shape.quadraticCurveTo(-0.08, -0.32, 0.14, -0.08);
      shape.lineTo(0.42, 0.28);
      shape.lineTo(0.38, 0.32);
      shape.lineTo(0.10, -0.04);
      shape.quadraticCurveTo(-0.14, -0.26, -0.32, -0.24);
      shape.quadraticCurveTo(-0.46, -0.22, -0.46, -0.02);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.18,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.018,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
    case 'clamping_cheek': {
      // Curved cast clamping body half (matches EP4215033A1 main body parts 30I / 30II)
      const shape = new THREE.Shape();
      shape.moveTo(-0.52, -0.08);
      shape.quadraticCurveTo(-0.56, -0.34, -0.28, -0.38);
      shape.quadraticCurveTo(-0.04, -0.40, 0.18, -0.18);
      shape.lineTo(0.56, 0.28);
      shape.quadraticCurveTo(0.62, 0.38, 0.52, 0.46);
      shape.lineTo(0.38, 0.46);
      shape.lineTo(-0.12, -0.04);
      shape.quadraticCurveTo(-0.26, 0.14, -0.42, 0.08);
      shape.quadraticCurveTo(-0.52, 0.04, -0.52, -0.08);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
    case 'curved_hood_nozzle': {
      // Sweeping arched hooded slurry/fluid outlet duct (matches EP4215033A1 pipe 80)
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.46, 0.36, 0),
        new THREE.Vector3(0.18, 0.22, 0),
        new THREE.Vector3(-0.18, 0.12, 0),
        new THREE.Vector3(-0.54, -0.26, 0),
      ]);
      const tube = new THREE.TubeGeometry(curve, 28, 0.21, 18, false);
      // Taper and flatten slightly toward the lower discharge lip for hooded spout silhouette
      const pos = tube.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const t = THREE.MathUtils.clamp((0.46 - x) / 1.0, 0, 1);
        const widthScale = 1 - t * 0.24;
        const heightStretch = 1 + Math.sin(t * Math.PI) * 0.18;
        pos.setXYZ(i, x, y * heightStretch, z * widthScale);
      }
      pos.needsUpdate = true;
      tube.computeVertexNormals();

      // Add circular inlet hose-collar flange at upper right end
      const collar = new THREE.CylinderGeometry(0.24, 0.23, 0.12, 24);
      collar.rotateZ(Math.PI * 0.34);
      collar.translate(0.48, 0.38, 0);

      const merged = BufferGeometryUtils.mergeGeometries([tube.toNonIndexed(), collar.toNonIndexed()]);
      tube.dispose();
      collar.dispose();
      const result = merged ?? new THREE.CylinderGeometry(0.2, 0.2, 1, 20);
      result.center();
      return result;
    }
    case 'leaf_spring_arm': {
      // Tapered flat steel leaf-spring support arm (matches EP4215033A1 arm 90)
      const shape = new THREE.Shape();
      shape.moveTo(-0.5, -0.055);
      shape.lineTo(0.5, -0.09);
      shape.lineTo(0.5, 0.09);
      shape.lineTo(-0.5, 0.055);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
    case 'fastener_bolt': {
      // Hex-head bolt + shank + hex nut along Z axis (matches retainers 60I, 60II)
      const shank = new THREE.CylinderGeometry(0.14, 0.14, 0.86, 16);
      shank.rotateX(Math.PI / 2);

      const head = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 6);
      head.rotateX(Math.PI / 2);
      head.translate(0, 0, 0.42);

      const washerA = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20);
      washerA.rotateX(Math.PI / 2);
      washerA.translate(0, 0, 0.31);

      const nut = new THREE.CylinderGeometry(0.28, 0.28, 0.16, 6);
      nut.rotateX(Math.PI / 2);
      nut.translate(0, 0, -0.41);

      const washerB = new THREE.CylinderGeometry(0.32, 0.32, 0.05, 20);
      washerB.rotateX(Math.PI / 2);
      washerB.translate(0, 0, -0.31);

      const partsList = [shank, head, washerA, nut, washerB].map((g) => g.toNonIndexed());
      const merged = BufferGeometryUtils.mergeGeometries(partsList);
      partsList.forEach((g) => g.dispose());
      shank.dispose();
      head.dispose();
      washerA.dispose();
      nut.dispose();
      washerB.dispose();
      const result = merged ?? new THREE.CylinderGeometry(0.16, 0.16, 1, 12);
      result.center();
      return result;
    }
    case 'bracket_plate': {
      // L-shaped flanged mounting bracket
      const shape = new THREE.Shape();
      shape.moveTo(-0.48, -0.48);
      shape.lineTo(0.48, -0.48);
      shape.lineTo(0.48, -0.22);
      shape.lineTo(-0.22, -0.22);
      shape.lineTo(-0.22, 0.48);
      shape.lineTo(-0.48, 0.48);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
    case 'pipe_elbow': {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.45, -0.45, 0),
        new THREE.Vector3(-0.45, 0.15, 0),
        new THREE.Vector3(-0.15, 0.45, 0),
        new THREE.Vector3(0.45, 0.45, 0),
      ]);
      const geo = new THREE.TubeGeometry(curve, 24, 0.18, 16, false);
      geo.center();
      return geo;
    }
    case 'cone_funnel': {
      const pts = [
        new THREE.Vector2(0.14, -0.5),
        new THREE.Vector2(0.18, -0.22),
        new THREE.Vector2(0.48, 0.42),
        new THREE.Vector2(0.50, 0.5),
        new THREE.Vector2(0.44, 0.5),
        new THREE.Vector2(0.14, -0.22),
        new THREE.Vector2(0.10, -0.5),
      ];
      return new THREE.LatheGeometry(pts, 28);
    }
    case 'tank_drum': {
      const pts = [
        new THREE.Vector2(0.01, -0.5),
        new THREE.Vector2(0.42, -0.48),
        new THREE.Vector2(0.48, -0.35),
        new THREE.Vector2(0.48, 0.35),
        new THREE.Vector2(0.42, 0.48),
        new THREE.Vector2(0.01, 0.5),
      ];
      return new THREE.LatheGeometry(pts, 28);
    }
    case 'wheel': {
      const pts = [
        new THREE.Vector2(0.22, -0.42),
        new THREE.Vector2(0.46, -0.42),
        new THREE.Vector2(0.52, -0.32),
        new THREE.Vector2(0.52, 0.32),
        new THREE.Vector2(0.46, 0.42),
        new THREE.Vector2(0.22, 0.42),
        new THREE.Vector2(0.22, -0.42),
      ];
      return new THREE.LatheGeometry(pts, 28);
    }
    case 'tine_blade': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.5, -0.18);
      shape.lineTo(0.45, -0.22);
      shape.lineTo(0.52, 0);
      shape.lineTo(0.45, 0.22);
      shape.lineTo(-0.5, 0.18);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.7,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
    case 'hydraulic_arm': {
      const geo = new THREE.CylinderGeometry(0.42, 0.42, 1, 20);
      return geo;
    }
    case 'cylinder': {
      return new THREE.CylinderGeometry(0.48, 0.48, 1, 24);
    }
    case 'manifold_tube': {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.5, 0, 0),
        new THREE.Vector3(-0.2, 0.25, 0.15),
        new THREE.Vector3(0.2, 0.25, -0.15),
        new THREE.Vector3(0.5, 0, 0),
      ]);
      return new THREE.TubeGeometry(curve, 24, 0.14, 12, false);
    }
    case 'sensor_pod': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.42, -0.35);
      shape.lineTo(0.42, -0.35);
      shape.lineTo(0.48, 0);
      shape.lineTo(0.38, 0.35);
      shape.lineTo(-0.38, 0.35);
      shape.lineTo(-0.48, 0);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.75,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 3,
      });
      geo.center();
      return geo;
    }
    case 'chassis_box':
    default: {
      const shape = new THREE.Shape();
      shape.moveTo(-0.46, -0.46);
      shape.lineTo(0.46, -0.46);
      shape.lineTo(0.46, 0.46);
      shape.lineTo(-0.46, 0.46);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        steps: 1,
        depth: 0.88,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.05,
        bevelSegments: 2,
      });
      geo.center();
      return geo;
    }
  }
}

function createMaterial(finish: PartMaterialFinish, isSoftwareGl: boolean): THREE.MeshPhysicalMaterial {
  switch (finish) {
    case 'painted_cobalt':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#2563eb'),
        metalness: 0.25,
        roughness: 0.32,
        clearcoat: 0.85,
        clearcoatRoughness: 0.16,
      });
    case 'brushed_steel':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#cbd5e1'),
        metalness: 0.88,
        roughness: 0.24,
        anisotropy: 0.6,
      });
    case 'galvanized_iron':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#94a3b8'),
        metalness: 0.72,
        roughness: 0.44,
      });
    case 'hydraulic_brass':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#d97706'),
        metalness: 0.86,
        roughness: 0.22,
      });
    case 'matte_rubber':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#1e293b'),
        metalness: 0.05,
        roughness: 0.85,
      });
    case 'optical_glass':
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#38bdf8'),
        metalness: 0.05,
        roughness: 0.08,
        transmission: isSoftwareGl ? 0 : 0.72,
        transparent: true,
        opacity: isSoftwareGl ? 0.55 : 0.92,
        ior: 1.52,
        clearcoat: 1.0,
      });
    case 'anodized_dark':
    default:
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#334155'),
        metalness: 0.62,
        roughness: 0.38,
      });
  }
}

export const Blueprint3DViewport: React.FC<Blueprint3DViewportProps> = ({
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
  onRegenerate3D,
  isRegenerating3D,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [explodeTarget, setExplodeTarget] = useState(0);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [pinPositions, setPinPositions] = useState<PinScreenPos[]>([]);

  // Pull-across Real-World 3D Prototype overlay state
  const [revealPercent, setRevealPercent] = useState(0);
  const [isDraggingWipe, setIsDraggingWipe] = useState(false);
  const [isGeneratingPrototype, setIsGeneratingPrototype] = useState(false);
  const [prototypeError, setPrototypeError] = useState<string | null>(null);

  const explodeTargetRef = useRef(0);
  const wireframeRef = useRef(false);
  const selectedAnnotationRef = useRef<string | null>(selectedAnnotationId);
  const partsRef = useRef<BlueprintPartSpec[]>(parts);
  const annotationsRef = useRef<PatentAnnotation3D[]>(annotations);
  const onSelectAnnotationRef = useRef(onSelectAnnotation);
  const triggerRenderRef = useRef<() => void>(() => {});
  const resetCameraRef = useRef<() => void>(() => {});
  const rebuildAssemblyRef = useRef<() => void>(() => {});
  const captureSnapshotRef = useRef<() => string | null>(() => null);
  const generationRequestedRef = useRef(false);
  const dragStartClientXRef = useRef(0);
  const didDragMoveRef = useRef(false);

  explodeTargetRef.current = explodeTarget;
  wireframeRef.current = wireframeMode;
  selectedAnnotationRef.current = selectedAnnotationId;
  partsRef.current = parts;
  annotationsRef.current = annotations;
  onSelectAnnotationRef.current = onSelectAnnotation;

  useEffect(() => {
    setRevealPercent(0);
    setPrototypeError(null);
    generationRequestedRef.current = false;
  }, [dossierMeta?.id]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          failIfMajorPerformanceCaveat: false,
        });
      } catch {
        setWebglUnavailable(true);
        return;
      }
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const onContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f8fafc');
    scene.fog = new THREE.Fog('#f8fafc', 11, 24);

    let envTex: THREE.Texture | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();
    } catch {
      // Software WebGL drivers may not support PMREM; standard scene lighting still renders cleanly
    }

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    const defaultCamPos = new THREE.Vector3(4.2, 2.75, 4.4);
    const defaultTarget = new THREE.Vector3(0, 0.65, 0.2);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.0;
    controls.maxDistance = 12.0;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.update();

    // 3-point studio lighting rig
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
    keyLight.position.set(4.5, 6.5, 4.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.85);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-4.5, 3.2, -4.0);
    scene.add(rimLight);

    // Ground blueprint plane + contact shadow
    const grid = new THREE.GridHelper(16, 32, 0x93c5fd, 0xdbeafe);
    grid.position.y = 0.004;
    scene.add(grid);

    const floorMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    interface MeshEntry {
      part: BlueprintPartSpec;
      mesh: THREE.Mesh;
      edgeLines: THREE.LineSegments;
      solidMaterial: THREE.MeshPhysicalMaterial;
      basePos: THREE.Vector3;
      explodeVec: THREE.Vector3;
    }

    let entries: MeshEntry[] = [];
    const wireLineMat = new THREE.LineBasicMaterial({
      color: 0x1d4ed8,
      transparent: true,
      opacity: 0.72,
    });
    const ghostMeshMat = new THREE.MeshPhysicalMaterial({
      color: 0xeff6ff,
      metalness: 0.05,
      roughness: 0.75,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    const clearAssembly = () => {
      for (const e of entries) {
        e.mesh.geometry.dispose();
        e.edgeLines.geometry.dispose();
        e.solidMaterial.dispose();
        assemblyGroup.remove(e.mesh);
      }
      entries = [];
    };

    const frameAssemblyCamera = () => {
      if (assemblyGroup.children.length === 0) {
        defaultTarget.set(0, 0.65, 0.2);
        defaultCamPos.set(4.2, 2.75, 4.4);
      } else {
        assemblyGroup.updateWorldMatrix(true, true);
        _bbox.setFromObject(assemblyGroup);
        if (!_bbox.isEmpty()) {
          _bbox.getCenter(_bboxCenter);
          _bbox.getSize(_bboxSize);
          const maxDim = Math.max(_bboxSize.x, _bboxSize.y, _bboxSize.z, 1.4);
          const dist = Math.max(2.6, maxDim * 1.85);
          defaultTarget.copy(_bboxCenter);
          defaultCamPos.set(
            _bboxCenter.x + dist * 0.62,
            _bboxCenter.y + dist * 0.42,
            _bboxCenter.z + dist * 0.78,
          );
        }
      }
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
    };

    const buildAssembly = () => {
      clearAssembly();
      const currentParts = partsRef.current;

      for (const part of currentParts) {
        const geo = createProceduralGeometry(part.geometry);
        const solidMaterial = createMaterial(part.material, isSoftwareGl);
        const mesh = new THREE.Mesh(geo, solidMaterial);
        mesh.position.set(part.position[0], part.position[1], part.position[2]);
        mesh.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);
        mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
        mesh.layers.enable(1);
        mesh.userData.partId = part.id;

        const edgesGeo = new THREE.EdgesGeometry(geo, 18);
        const edgeLines = new THREE.LineSegments(edgesGeo, wireLineMat);
        edgeLines.visible = wireframeRef.current;
        mesh.add(edgeLines);

        assemblyGroup.add(mesh);
        entries.push({
          part,
          mesh,
          edgeLines,
          solidMaterial,
          basePos: new THREE.Vector3(...part.position),
          explodeVec: new THREE.Vector3(...part.explodedOffset),
        });
      }

      frameAssemblyCamera();
    };

    buildAssembly();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let currentExplode = 0;
    let lastTime = performance.now();
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const updatePinProjections = () => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      const nextPins: PinScreenPos[] = annotationsRef.current.map((ann) => {
        const matching = entries.find((e) => e.part.id === ann.partId);
        _vec3.set(ann.anchor[0], ann.anchor[1], ann.anchor[2]);
        if (matching) {
          _vec3.addScaledVector(matching.explodeVec, currentExplode);
        }
        _projVec.copy(_vec3).project(camera);
        const x = ((_projVec.x + 1) / 2) * w;
        const y = ((-_projVec.y + 1) / 2) * h;
        const visible = _projVec.z < 1 && x >= 16 && x <= w - 16 && y >= 16 && y <= h - 16;
        return {
          id: ann.id,
          pinNumber: ann.pinNumber,
          title: ann.title,
          x,
          y,
          visible,
        };
      });
      setPinPositions(nextPins);
    };

    const afterDraw = (cb: () => void) => {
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
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        const now = performance.now();
        const delta = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        const targetExp = explodeTargetRef.current;
        const expDiff = Math.abs(targetExp - currentExplode);
        if (expDiff > 0.001) {
          currentExplode = THREE.MathUtils.damp(currentExplode, targetExp, 7.5, delta);
          renderDirty = true;
        } else {
          currentExplode = targetExp;
        }

        const activeAnn = annotationsRef.current.find((a) => a.id === selectedAnnotationRef.current);
        for (const e of entries) {
          e.mesh.position.copy(e.basePos).addScaledVector(e.explodeVec, currentExplode);
          const isHighlighted = activeAnn?.partId === e.part.id;
          if (wireframeRef.current) {
            e.mesh.material = ghostMeshMat;
            e.edgeLines.visible = true;
          } else {
            e.mesh.material = e.solidMaterial;
            e.edgeLines.visible = isHighlighted;
            e.solidMaterial.emissive.setHex(isHighlighted ? 0x1d4ed8 : 0x000000);
            e.solidMaterial.emissiveIntensity = isHighlighted ? 0.32 : 0;
          }
        }

        const moved = controls.update();
        if (moved && !isSoftwareGl) {
          renderDirty = true;
        }

        renderer.render(scene, camera);
        updatePinProjections();

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    triggerRenderRef.current = requestRender;
    resetCameraRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      requestRender();
    };
    rebuildAssemblyRef.current = () => {
      buildAssembly();
      requestRender();
    };
    captureSnapshotRef.current = () => {
      try {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    };

    controls.addEventListener('change', requestRender);

    // Raycasting on click (ignore drag)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(assemblyGroup.children, false);
      if (hits.length > 0) {
        const hitPartId = hits[0].object.userData.partId;
        const matched = annotationsRef.current.find((a) => a.partId === hitPartId);
        if (matched) {
          onSelectAnnotationRef.current(matched.id);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      clearAssembly();
      wireLineMat.dispose();
      ghostMeshMat.dispose();
      floorMat.dispose();
      floorMesh.geometry.dispose();
      envTex?.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    rebuildAssemblyRef.current();
  }, [parts]);

  useEffect(() => {
    triggerRenderRef.current();
  }, [explodeTarget, wireframeMode, selectedAnnotationId, annotations]);

  const generatePrototypeFromView = async (targetReveal = 65) => {
    if (isGeneratingPrototype || generationRequestedRef.current) return;
    const renderImageBase64 = captureSnapshotRef.current();
    if (!renderImageBase64) {
      setPrototypeError('Unable to capture 3D viewport frame for prototype synthesis.');
      return;
    }

    generationRequestedRef.current = true;
    setIsGeneratingPrototype(true);
    setPrototypeError(null);
    setRevealPercent((prev) => (prev < 20 ? targetReveal : prev));

    try {
      const response = await fetch('/api/patent/prototype-render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          renderImageBase64,
          patentFigureBase64,
          patentFigureSourceUrl,
          title: dossierMeta?.title || title,
          patentNumber: dossierMeta?.patentNumber || title,
          baselineEquipment: dossierMeta?.baselineEquipment || 'Rocket Propulsion System',
          blueprintSummary: dossierMeta?.blueprintSummary || '',
          partNames: parts.map((p) => p.name),
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.imageDataUri) {
        throw new Error(payload.error || 'Failed to generate real-world prototype image.');
      }
      onPrototypeGenerated?.(payload.imageDataUri);
    } catch (err) {
      setPrototypeError(
        err instanceof Error ? err.message : 'Unable to synthesize real-world prototype image.',
      );
    } finally {
      generationRequestedRef.current = false;
      setIsGeneratingPrototype(false);
    }
  };

  const updateRevealFromPointer = (clientX: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setRevealPercent(pct);
    return pct;
  };

  const handleWipePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingWipe(true);
    dragStartClientXRef.current = e.clientX;
    didDragMoveRef.current = false;
  };

  const handleWipePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!isDraggingWipe) return;
    e.stopPropagation();
    if (Math.abs(e.clientX - dragStartClientXRef.current) > 4) {
      didDragMoveRef.current = true;
    }
    const pct = updateRevealFromPointer(e.clientX);
    if (pct > 14 && !prototypeImageUrl && !isGeneratingPrototype && !generationRequestedRef.current) {
      void generatePrototypeFromView(Math.max(60, pct));
    }
  };

  const handleWipePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!isDraggingWipe) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    setIsDraggingWipe(false);

    if (!didDragMoveRef.current) {
      // Single click on collapsed left pull-tab opens split & triggers prototype render
      if (revealPercent < 10) {
        if (!prototypeImageUrl && !isGeneratingPrototype) {
          void generatePrototypeFromView(65);
        } else {
          setRevealPercent(65);
        }
      }
      return;
    }

    const finalPct = updateRevealFromPointer(e.clientX);
    if (finalPct < 4) {
      setRevealPercent(0);
    } else if (finalPct > 96) {
      setRevealPercent(100);
    }
  };

  if (webglUnavailable) {
    return (
      <Canvas3DFallbackViewport
        parts={parts}
        annotations={annotations}
        selectedAnnotationId={selectedAnnotationId}
        onSelectAnnotation={onSelectAnnotation}
        title={title}
        dossierMeta={dossierMeta}
        prototypeImageUrl={prototypeImageUrl}
        patentFigureBase64={patentFigureBase64}
        patentFigureSourceUrl={patentFigureSourceUrl}
        onPrototypeGenerated={onPrototypeGenerated}
      />
    );
  }

  return (
    <div
      ref={viewportRef}
      className="relative h-full min-h-[520px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50 select-none"
    >
      {/* Dedicated WebGL mount container */}
      <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Minimal top-left title badge (solid/rgba surface, zero backdrop-blur) */}
      {revealPercent < 25 && (
        <div className="pointer-events-none absolute top-4 left-4 z-10 max-w-xs rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2 shadow-sm">
          <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-blue-600">
            3D Blueprint Assembly
          </p>
          <p className="truncate text-xs font-semibold text-slate-900">{title}</p>
        </div>
      )}

      {/* Projected 3D clickable annotation pins (visible on the uncovered 3D side) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {pinPositions.map((pin) => {
          if (!pin.visible) return null;
          const viewportW = viewportRef.current?.clientWidth || 1;
          const pinPct = (pin.x / viewportW) * 100;
          if (revealPercent > 4 && pinPct < revealPercent) return null;
          const isSelected = selectedAnnotationId === pin.id;
          return (
            <button
              key={pin.id}
              type="button"
              onClick={() => onSelectAnnotation(isSelected ? null : pin.id)}
              title={pin.title}
              style={{
                transform: `translate(${pin.x}px, ${pin.y}px) translate(-50%, -50%)`,
              }}
              className={`pointer-events-auto absolute top-0 left-0 flex h-7 min-w-[28px] items-center justify-center rounded-full border px-2 font-mono text-xs font-semibold tabular-nums shadow-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isSelected
                  ? 'border-blue-700 bg-blue-600 text-white ring-4 ring-blue-600/20'
                  : 'border-slate-300 bg-white text-slate-900 hover:border-blue-500 hover:text-blue-700'
              }`}
            >
              {pin.pinNumber}
            </button>
          );
        })}
      </div>

      {/* Pull-Across Real-World 3D Prototype Clipped Layer */}
      {revealPercent > 0.5 && (
        <div
          className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - revealPercent}% 0 0)` }}
        >
          {prototypeImageUrl ? (
            <img
              src={prototypeImageUrl}
              alt={`Real-world 3D prototype render for ${title}`}
              draggable={false}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-slate-900/92 px-6 text-center text-white">
              {isGeneratingPrototype ? (
                <>
                  <Loader2 className="h-8 w-8 animate-spin text-blue-400" />
                  <p className="mt-3 font-display text-sm font-semibold">
                    Synthesizing Real-World 3D Prototype...
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-slate-300">
                    Rendering physical steel chassis, hydraulics, and proving-ground lighting from your 3D view
                  </p>
                </>
              ) : prototypeError ? (
                <>
                  <p className="font-display text-sm font-semibold text-red-300">
                    Prototype Render Failed
                  </p>
                  <p className="mt-1 max-w-xs text-xs text-slate-300">{prototypeError}</p>
                  <button
                    type="button"
                    onClick={() => void generatePrototypeFromView(Math.max(65, revealPercent))}
                    className="pointer-events-auto mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry Prototype Render
                  </button>
                </>
              ) : (
                <>
                  <Sparkles className="h-7 w-7 text-blue-400" />
                  <p className="mt-2 text-xs font-medium text-slate-200">
                    Pull further across to synthesize real-world 3D prototype
                  </p>
                </>
              )}
            </div>
          )}

          {/* Top-left Prototype Overlay Header inside revealed slice */}
          {revealPercent > 28 && (
            <div className="pointer-events-auto absolute top-4 left-4 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-white shadow-sm">
              <div>
                <p className="font-mono text-[10px] font-medium uppercase tracking-wider text-blue-300">
                  Real-World 3D Prototype
                </p>
                <p className="max-w-[200px] truncate text-xs font-semibold">{title}</p>
              </div>
              {prototypeImageUrl && (
                <div className="flex items-center gap-1.5 border-l border-slate-700 pl-2.5">
                  <button
                    type="button"
                    disabled={isGeneratingPrototype}
                    onClick={() => void generatePrototypeFromView(revealPercent)}
                    title="Re-render real-world prototype matching current 3D camera angle"
                    className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-100 hover:bg-blue-600 disabled:opacity-50"
                  >
                    {isGeneratingPrototype ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Match View
                  </button>
                  <a
                    href={prototypeImageUrl}
                    download={`${(dossierMeta?.patentNumber || title).replace(/\s+/g, '-')}-prototype.png`}
                    title="Download real-world prototype PNG"
                    className="inline-flex items-center rounded bg-slate-800 p-1 text-slate-100 hover:bg-blue-600"
                  >
                    <Download className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Draggable Split Wipe Divider & Edge Pull Tab */}
      {revealPercent <= 0.5 ? (
        <button
          type="button"
          onPointerDown={handleWipePointerDown}
          onPointerMove={handleWipePointerMove}
          onPointerUp={handleWipePointerUp}
          title="Drag across or click to pull over a real-world 3D prototype render"
          className="group absolute top-1/2 left-0 z-[18] -translate-y-1/2 flex items-center gap-1.5 rounded-r-lg border border-l-0 border-blue-600 bg-blue-600 px-2.5 py-3 text-white shadow-md transition-colors hover:bg-blue-700 cursor-ew-resize touch-none"
        >
          <GripVertical className="h-4 w-4 shrink-0 opacity-90" />
          <span className="font-mono text-[11px] font-semibold tracking-wide whitespace-nowrap">
            Pull for Real Prototype
          </span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
        </button>
      ) : (
        <div
          style={{ left: `${revealPercent}%` }}
          className="pointer-events-none absolute top-0 bottom-0 z-[18] -translate-x-1/2 flex flex-col items-center"
        >
          <div className="h-full w-0.5 bg-blue-600 shadow-sm" />
          <button
            type="button"
            aria-label="Drag split line between real-world prototype and 3D CAD render"
            onPointerDown={handleWipePointerDown}
            onPointerMove={handleWipePointerMove}
            onPointerUp={handleWipePointerUp}
            className="pointer-events-auto absolute top-1/2 -translate-y-1/2 flex h-10 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-md hover:bg-blue-700 cursor-ew-resize touch-none"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Regenerating 3D Overlay */}
      {isRegenerating3D && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/85 px-6 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="mt-3 font-display text-sm font-semibold text-slate-900">
            Regenerating 3D Render from Patent Drawings...
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-600">
            Re-inspecting the original patent figures and claims to rebuild part shapes, angles, and positions
          </p>
        </div>
      )}

      {/* Collapsible bottom control dock (zero viewport occlusion) */}
      <div className="pointer-events-none absolute right-4 bottom-4 left-4 z-20 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white/95 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm hover:text-slate-900"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 shadow-sm">
            <div className="flex min-w-[140px] flex-1 items-center gap-2.5">
              <Layers className="h-4 w-4 shrink-0 text-slate-500" />
              <label htmlFor="explode-range" className="whitespace-nowrap text-xs font-medium text-slate-700">
                Explode
              </label>
              <input
                id="explode-range"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodeTarget}
                onChange={(e) => setExplodeTarget(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-blue-600"
              />
              <span className="w-8 text-right font-mono text-xs tabular-nums text-slate-600">
                {Math.round(explodeTarget * 100)}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWireframeMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  wireframeMode
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                {wireframeMode ? 'CAD Wireframe' : 'Studio PBR'}
              </button>

              <button
                type="button"
                onClick={() => resetCameraRef.current()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset View
              </button>

              {onRegenerate3D && (
                <button
                  type="button"
                  disabled={isRegenerating3D}
                  onClick={() => {
                    setRevealPercent(0);
                    void onRegenerate3D();
                  }}
                  title="Regenerate 3D render from the original patent drawings if the model looks inaccurate"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 whitespace-nowrap hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                >
                  {isRegenerating3D ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-blue-600" />
                  )}
                  Regenerate 3D
                </button>
              )}

              {prototypeImageUrl ? (
                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setRevealPercent(0)}
                    className={`rounded px-2 py-1 ${
                      revealPercent < 15 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    3D CAD
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealPercent(50)}
                    className={`rounded px-2 py-1 ${
                      revealPercent >= 15 && revealPercent <= 85
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    50% Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealPercent(100)}
                    className={`rounded px-2 py-1 ${
                      revealPercent > 85 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Prototype
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isGeneratingPrototype}
                  onClick={() => void generatePrototypeFromView(65)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-700 disabled:opacity-60"
                >
                  {isGeneratingPrototype ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  Real Prototype
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
