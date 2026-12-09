import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraPreset,
  MaterialFinish,
  PatentAssemblyModel,
  RenderViewMode,
} from '../types/patent';
import {
  computeExplodedPosition,
  getCameraPositionForPreset,
} from '../utils/assemblyMath';
import { buildPartGroup, type BuiltPartNodes } from '../three/geometryFactory';
import { createStudioMaterialSet, type StudioMaterialSet } from '../three/materialLibrary';
import PatentViewportCanvasFallback, {
  type PatentViewportCanvasFallbackHandle,
} from './PatentViewportCanvasFallback';

export interface PatentViewport3DHandle {
  captureSnapshot: () => string | null;
}

export interface PatentViewport3DProps {
  isActive?: boolean;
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

interface PartRuntimeEntry {
  partId: string;
  layer: PatentAssemblyModel['parts'][number]['layer'];
  materialFinish: MaterialFinish;
  basePosition: [number, number, number];
  explodeVector: [number, number, number];
  nodes: BuiltPartNodes;
  cadSolidMaterial: THREE.MeshPhysicalMaterial;
  physicalMaterial: THREE.MeshPhysicalMaterial;
  isolatedDimMaterial: THREE.MeshPhysicalMaterial;
  xrayShellMaterial: THREE.MeshPhysicalMaterial;
  blueprintMaterial: THREE.MeshStandardMaterial;
  edgeMaterial: THREE.LineBasicMaterial;
  guideLine: THREE.Line;
}

// Pre-allocated scratch vectors for zero-GC animation ticks
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3(0, 0, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const PatentViewport3D = forwardRef<PatentViewport3DHandle, PatentViewport3DProps>(
  function PatentViewport3D(
    {
      isActive = true,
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
    const canvasMountRef = useRef<HTMLDivElement | null>(null);
    const fallbackRef = useRef<PatentViewportCanvasFallbackHandle | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);

    // Store reactive state in refs so WebGLRenderer mounts exactly once
    const stateRef = useRef({
      viewMode,
      xrayOpacity,
      explodeAmount,
      selectedPartId,
      isolatedMaterial,
      hiddenPartIds,
      darkBackdrop,
      onSelectPart,
    });
    stateRef.current = {
      viewMode,
      xrayOpacity,
      explodeAmount,
      selectedPartId,
      isolatedMaterial,
      hiddenPartIds,
      darkBackdrop,
      onSelectPart,
    };

    // Internal Three.js controller handle exposed to sibling effects
    const engineRef = useRef<{
      rebuildAssembly: (model: PatentAssemblyModel) => void;
      applyVisualState: () => void;
      setBackdropTheme: (dark: boolean) => void;
      animateCameraTo: (preset: CameraPreset) => void;
      requestRender: () => void;
      captureSnapshot: () => string | null;
    } | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        captureSnapshot: () =>
          engineRef.current?.captureSnapshot() ??
          fallbackRef.current?.captureSnapshot() ??
          null,
      }),
      []
    );

  // Mount WebGL scene once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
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
        setWebglError('WebGL is unavailable in this browser environment.');
        return;
      }
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D patent model viewport');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialBg = stateRef.current.darkBackdrop ? 0x11161f : 0xf1f3f6;
    scene.background = new THREE.Color(initialBg);
    scene.fog = new THREE.Fog(initialBg, 14, 34);

    // Mandatory RoomEnvironment PBR reflections on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const initWidth = container.clientWidth || 1280;
    const initHeight = Math.max(1, container.clientHeight || 720);
    const initAspect = initWidth / initHeight;
    const computeFramedRadius = (aspect: number, explodedFactor = 0): number => {
      const portraitBoost = aspect < 1 ? 1 / Math.max(0.56, aspect) : 1;
      const base = 7.4 * portraitBoost;
      return base + explodedFactor * 2.2 * (aspect < 1 ? 1.15 : 1);
    };

    const camera = new THREE.PerspectiveCamera(38, initAspect, 0.1, 100);
    const initPos = getCameraPositionForPreset('isometric', computeFramedRadius(initAspect, 0));
    camera.position.set(initPos[0], initPos[1], initPos[2]);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 2.4;
    controls.maxDistance = 22;
    controls.target.set(0, -0.1, 0);
    controls.update();

    // 3-Point Warm/Cool Studio Lighting Rig (same light intensities on GPU & software WebGL)
    const hemiLight = new THREE.HemisphereLight(0xeef4ff, 0xcbd5e1, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6eb, 1.85);
    keyLight.position.set(5.5, 8.5, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    const d = 4.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.72);
    fillLight.position.set(-6.0, 3.2, -4.5);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.65);
    rimLight.position.set(0.5, 4.5, -7.2);
    scene.add(rimLight);

    // Drafting studio ground stage + soft contact shadow disc
    const materialSet: StudioMaterialSet = createStudioMaterialSet(renderer, isSoftwareGl);

    let gridHelper = new THREE.GridHelper(16, 32, 0xcbd5e1, 0xdbe2ea);
    gridHelper.position.y = -2.05;
    scene.add(gridHelper);

    const shadowPlaneGeo = new THREE.CircleGeometry(2.6, 48);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: materialSet.createContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const shadowDisc = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = -2.02; // Offset >= 0.02 above grid to prevent Z-fighting
    scene.add(shadowDisc);

    // Assembly root container
    const assemblyRoot = new THREE.Group();
    scene.add(assemblyRoot);

    const guideGroup = new THREE.Group();
    scene.add(guideGroup);

    let partEntries: PartRuntimeEntry[] = [];
    let interactableMeshes: THREE.Mesh[] = [];

    // Smooth animation state
    let currentExplode = stateRef.current.explodeAmount;
    let activeCameraTween: { targetPos: THREE.Vector3 } | null = null;
    let lastTickTime = performance.now();

    // On-demand render scheduler with software-WebGL afterDraw pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      frameId = window.setTimeout(cb, 32);
    };

    const stepAnimations = (dt: number): boolean => {
      let needsMoreFrames = false;
      const targetExplode = stateRef.current.explodeAmount;

      // Smoothly damp explode progression
      const explodeDelta = Math.abs(currentExplode - targetExplode);
      if (explodeDelta > 0.002) {
        currentExplode = isSoftwareGl
          ? targetExplode
          : THREE.MathUtils.damp(currentExplode, targetExplode, 9.5, dt);
        if (Math.abs(currentExplode - targetExplode) > 0.002) {
          needsMoreFrames = true;
        } else {
          currentExplode = targetExplode;
        }
      } else {
        currentExplode = targetExplode;
      }

      // Apply exploded offsets and update dashed assembly guide lines
      for (const entry of partEntries) {
        const [x, y, z] = computeExplodedPosition(
          entry.basePosition,
          entry.explodeVector,
          currentExplode
        );
        entry.nodes.group.position.set(x, y, z);

        const showGuide = currentExplode > 0.03 && entry.nodes.group.visible;
        entry.guideLine.visible = showGuide;
        if (showGuide) {
          const posAttr = entry.guideLine.geometry.getAttribute('position') as THREE.BufferAttribute;
          posAttr.setXYZ(0, entry.basePosition[0], entry.basePosition[1], entry.basePosition[2]);
          posAttr.setXYZ(1, x, y, z);
          posAttr.needsUpdate = true;
          entry.guideLine.computeLineDistances();
        }
      }

      // Smoothly glide camera preset transitions (cancels on arrival or user drag)
      if (activeCameraTween) {
        if (isSoftwareGl) {
          camera.position.copy(activeCameraTween.targetPos);
          controls.target.copy(_targetLookAt);
          activeCameraTween = null;
        } else {
          const alpha = 1 - Math.exp(-8.5 * dt);
          camera.position.lerp(activeCameraTween.targetPos, alpha);
          controls.target.lerp(_targetLookAt, alpha);
          if (camera.position.distanceTo(activeCameraTween.targetPos) < 0.025) {
            camera.position.copy(activeCameraTween.targetPos);
            controls.target.copy(_targetLookAt);
            activeCameraTween = null;
          } else {
            needsMoreFrames = true;
          }
        }
      }

      const controlsChanged = controls.update();
      if (controlsChanged && !isSoftwareGl) {
        needsMoreFrames = true;
      }

      return needsMoreFrames;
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
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTickTime) / 1000));
        lastTickTime = now;

        const keepAnimating = stepAnimations(dt);
        renderer.render(scene, camera);

        const finishFrame = () => {
          if (disposed) return;
          renderBusy = false;
          if (renderDirty || keepAnimating) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(finishFrame);
        } else {
          finishFrame();
        }
      });
    };

    // Cancel camera tween immediately when user grabs OrbitControls
    const handleControlStart = () => {
      activeCameraTween = null;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    const disposeCurrentAssembly = () => {
      for (const entry of partEntries) {
        assemblyRoot.remove(entry.nodes.group);
        guideGroup.remove(entry.guideLine);

        entry.nodes.meshes.forEach((m) => m.geometry.dispose());
        entry.nodes.edgeLines.forEach((l) => l.geometry.dispose());
        entry.cadSolidMaterial.dispose();
        entry.physicalMaterial.dispose();
        entry.isolatedDimMaterial.dispose();
        entry.xrayShellMaterial.dispose();
        entry.blueprintMaterial.dispose();
        entry.edgeMaterial.dispose();
        entry.guideLine.geometry.dispose();
        (entry.guideLine.material as THREE.Material).dispose();
      }
      partEntries = [];
      interactableMeshes = [];
    };

    const applyVisualState = () => {
      const {
        viewMode: mode,
        xrayOpacity: xOp,
        selectedPartId: selId,
        isolatedMaterial: isoMat,
        hiddenPartIds: hidden,
        darkBackdrop: isDark,
      } = stateRef.current;

      for (const entry of partEntries) {
        const isVisible = !hidden.has(entry.partId);
        entry.nodes.group.visible = isVisible;

        const isShell = entry.layer === 'shell';
        const isSelected = selId === entry.partId;
        const isDimmedByIsolation =
          mode === 'materials' && isoMat !== null && entry.materialFinish !== isoMat;

        // Update X-ray, blueprint, and isolated-dim dynamic properties
        entry.xrayShellMaterial.opacity = Math.max(0.06, Math.min(0.42, xOp));
        entry.xrayShellMaterial.color.setHex(isDark ? 0x60a5fa : 0x2563eb);
        entry.blueprintMaterial.color.setHex(isDark ? 0x1e3a8a : 0xeff6ff);
        entry.blueprintMaterial.opacity = isDark ? 0.25 : 0.45;
        entry.isolatedDimMaterial.color.setHex(isDark ? 0x334155 : 0xcbd5e1);

        // Selection emissive highlight on active solid/physical materials
        entry.cadSolidMaterial.emissive.setHex(isSelected ? 0x1d4ed8 : 0x000000);
        entry.cadSolidMaterial.emissiveIntensity = isSelected ? 0.38 : 0.0;
        entry.physicalMaterial.emissive.setHex(isSelected ? 0x1d4ed8 : 0x000000);
        entry.physicalMaterial.emissiveIntensity = isSelected ? 0.42 : 0.0;

        let activeMat: THREE.Material = entry.cadSolidMaterial;
        let showEdges = isSelected;
        let edgeColor = isSelected ? 0x2563eb : isDark ? 0x93c5fd : 0x1e3a8a;
        let edgeOpacity = isSelected ? 0.95 : 0.55;

        if (mode === 'solid') {
          activeMat = entry.cadSolidMaterial;
          showEdges = isSelected;
        } else if (mode === 'materials') {
          if (isDimmedByIsolation) {
            activeMat = entry.isolatedDimMaterial;
            showEdges = true;
            edgeColor = isDark ? 0x475569 : 0x94a3b8;
            edgeOpacity = 0.26;
          } else {
            activeMat = entry.physicalMaterial;
            showEdges = isSelected;
          }
        } else if (mode === 'xray') {
          if (isShell) {
            activeMat = entry.xrayShellMaterial;
            showEdges = true;
            edgeColor = isSelected ? 0xf59e0b : isDark ? 0x60a5fa : 0x1d4ed8;
            edgeOpacity = isSelected ? 1.0 : 0.68;
          } else {
            // Show real physical fabrication materials inside X-Ray outer shells
            activeMat = entry.physicalMaterial;
            showEdges = isSelected;
          }
        } else if (mode === 'blueprint') {
          activeMat = entry.blueprintMaterial;
          showEdges = true;
          edgeColor = isSelected ? 0xf59e0b : isDark ? 0x93c5fd : 0x1e40af;
          edgeOpacity = isSelected ? 1.0 : 0.85;
        }

        entry.edgeMaterial.color.setHex(edgeColor);
        entry.edgeMaterial.opacity = edgeOpacity;

        for (const mesh of entry.nodes.meshes) {
          mesh.material = activeMat;
          mesh.renderOrder =
            activeMat === entry.xrayShellMaterial || activeMat === entry.isolatedDimMaterial
              ? 4
              : 1;
        }
        for (const edge of entry.nodes.edgeLines) {
          edge.visible = showEdges;
          edge.renderOrder = 5;
        }
      }

      requestRender();
    };

    const rebuildAssembly = (model: PatentAssemblyModel) => {
      disposeCurrentAssembly();

      const guideMatBase = new THREE.LineDashedMaterial({
        color: stateRef.current.darkBackdrop ? 0x60a5fa : 0x2563eb,
        dashSize: 0.09,
        gapSize: 0.06,
        transparent: true,
        opacity: 0.55,
      });

      for (const part of model.parts) {
        const cadSolidMat = materialSet.createCadSolidMaterial(part.layer);
        const physicalMat = materialSet.createPhysicalMaterial(part.material, part.colorOverride);
        const isolatedDimMat = materialSet.createIsolatedDimMaterial(stateRef.current.darkBackdrop);
        const xrayMat = materialSet.createXRayShellMaterial(
          stateRef.current.xrayOpacity,
          stateRef.current.darkBackdrop
        );
        const blueprintMat = materialSet.createBlueprintFillMaterial(stateRef.current.darkBackdrop);

        // Double-walled revolved shells (lathe) render cleanly on both inner and outer surfaces
        if (part.geometry === 'lathe') {
          cadSolidMat.side = THREE.DoubleSide;
          physicalMat.side = THREE.DoubleSide;
          isolatedDimMat.side = THREE.DoubleSide;
        }

        const edgeMat = new THREE.LineBasicMaterial({
          color: 0x1d4ed8,
          transparent: true,
          opacity: 0.72,
        });

        const nodes = buildPartGroup(part, physicalMat, edgeMat);
        assemblyRoot.add(nodes.group);
        interactableMeshes.push(...nodes.meshes);

        // Dashed assembly axis guide line
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...part.position),
          new THREE.Vector3(...part.position),
        ]);
        const guideLine = new THREE.Line(lineGeo, guideMatBase.clone());
        guideLine.visible = false;
        guideGroup.add(guideLine);

        partEntries.push({
          partId: part.id,
          layer: part.layer,
          materialFinish: part.material,
          basePosition: [...part.position],
          explodeVector: [...part.explodeVector],
          nodes,
          cadSolidMaterial: cadSolidMat,
          physicalMaterial: physicalMat,
          isolatedDimMaterial: isolatedDimMat,
          xrayShellMaterial: xrayMat,
          blueprintMaterial: blueprintMat,
          edgeMaterial: edgeMat,
          guideLine,
        });
      }

      guideMatBase.dispose();

      // Normalize assembly vertical grounding so lowest mesh sits nicely above floor grid
      const box = new THREE.Box3().setFromObject(assemblyRoot);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 1);
        const targetScale = Math.min(1.15, Math.max(0.62, 2.75 / maxDim));
        assemblyRoot.scale.setScalar(targetScale);
        guideGroup.scale.setScalar(targetScale);
        assemblyRoot.position.set(-center.x * targetScale, -center.y * targetScale + 0.12, -center.z * targetScale);
        guideGroup.position.copy(assemblyRoot.position);

        // Position floor grid and contact shadow neatly below the scaled assembly
        const floorY = -(size.y * targetScale) / 2 - 0.55;
        gridHelper.position.y = floorY;
        shadowDisc.position.y = floorY + 0.03;
      }

      applyVisualState();
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      stepAnimations(0.016);
      renderer.render(scene, camera);
      requestRender();
    };

    const setBackdropTheme = (isDark: boolean) => {
      const bgHex = isDark ? 0x11161f : 0xf1f3f6;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 14, 34);

      const oldY = gridHelper.position.y;
      scene.remove(gridHelper);
      gridHelper.dispose();
      gridHelper = new THREE.GridHelper(
        16,
        32,
        isDark ? 0x2a3548 : 0xcbd5e1,
        isDark ? 0x1b2332 : 0xdbe2ea
      );
      gridHelper.position.y = oldY;
      scene.add(gridHelper);

      shadowPlaneMat.opacity = isDark ? 0.35 : 0.55;
      applyVisualState();
    };

    const animateCameraTo = (preset: CameraPreset) => {
      const r = computeFramedRadius(camera.aspect, stateRef.current.explodeAmount);
      const [cx, cy, cz] = getCameraPositionForPreset(preset, r);
      _targetCamPos.set(cx, cy, cz);
      activeCameraTween = { targetPos: _targetCamPos.clone() };
      requestRender();
    };

    const captureSnapshot = (): string | null => {
      if (disposed) return null;
      try {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    };

    engineRef.current = {
      rebuildAssembly,
      applyVisualState,
      setBackdropTheme,
      animateCameraTo,
      requestRender,
      captureSnapshot,
    };

    // Initial assembly build
    rebuildAssembly(assembly);

    // Raycasting for component click selection (distinguishing clicks from orbit drags)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos: { x: number; y: number } | null = null;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDownPos) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist > 6) return; // User was orbiting, not clicking

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const visibleInteractables = interactableMeshes.filter((m) => {
        let obj: THREE.Object3D | null = m;
        while (obj) {
          if (!obj.visible) return false;
          obj = obj.parent;
        }
        return true;
      });
      const hits = raycaster.intersectObjects(visibleInteractables, false);
      if (hits.length > 0) {
        const hitPartId = hits[0].object.userData?.partId as string | undefined;
        if (hitPartId) {
          stateRef.current.onSelectPart(hitPartId);
        }
      } else {
        stateRef.current.onSelectPart(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // WebGL context loss / restoration safety
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context was interrupted. Reloading viewport...');
    };
    const handleContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Responsive ResizeObserver — re-frame camera distance smoothly when crossing desktop/portrait breakpoints
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (entry.contentRect.width < 2 || entry.contentRect.height < 2) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      const prevAspect = camera.aspect;
      const nextAspect = w / h;
      camera.aspect = nextAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if ((prevAspect >= 1 && nextAspect < 1) || (prevAspect < 1 && nextAspect >= 1)) {
        const targetDist = computeFramedRadius(nextAspect, stateRef.current.explodeAmount);
        const dir = camera.position.clone().sub(controls.target).normalize();
        camera.position.copy(controls.target).addScaledVector(dir, targetDist);
        controls.update();
      }
      requestRender();
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      disposeCurrentAssembly();
      gridHelper.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      materialSet.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
    // Mount WebGLRenderer once; updates flow via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild 3D geometry when patent assembly changes
  useEffect(() => {
    engineRef.current?.rebuildAssembly(assembly);
  }, [assembly]);

  // Update visual materials/visibility when viewMode, xrayOpacity, selection, isolation, or hidden parts change
  useEffect(() => {
    engineRef.current?.applyVisualState();
  }, [viewMode, xrayOpacity, selectedPartId, isolatedMaterial, hiddenPartIds]);

  // Trigger smooth explode animation when explodeAmount changes
  useEffect(() => {
    engineRef.current?.requestRender();
  }, [explodeAmount]);

  // Update drafting studio backdrop theme
  useEffect(() => {
    engineRef.current?.setBackdropTheme(darkBackdrop);
  }, [darkBackdrop]);

  // Smoothly glide camera on preset request
  useEffect(() => {
    if (cameraPresetRequest) {
      engineRef.current?.animateCameraTo(cameraPresetRequest.preset);
    }
  }, [cameraPresetRequest]);

  // Force crisp resize + redraw whenever the 2D-to-3D Studio tab becomes active
  useEffect(() => {
    if (!isActive) return;
    const timer = window.setTimeout(() => {
      engineRef.current?.requestRender();
      window.dispatchEvent(new Event('resize'));
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isActive]);

  return (
    <div
      className="relative w-full h-full overflow-hidden"
      data-testid="patent-3d-viewport"
      data-patent-id={assembly.patentId}
      data-view-mode={viewMode}
      data-isolated-material={isolatedMaterial ?? ''}
      data-explode-pct={Math.round(explodeAmount * 100)}
      data-part-count={assembly.parts.length}
    >
      {/* Dedicated empty container strictly owned by WebGLRenderer */}
      <div ref={canvasMountRef} className="absolute inset-0" />

      {webglError && (
        <div className="absolute inset-0 z-20">
          <PatentViewportCanvasFallback
            ref={fallbackRef}
            assembly={assembly}
            viewMode={viewMode}
            xrayOpacity={xrayOpacity}
            explodeAmount={explodeAmount}
            selectedPartId={selectedPartId}
            isolatedMaterial={isolatedMaterial}
            hiddenPartIds={hiddenPartIds}
            darkBackdrop={darkBackdrop}
            cameraPresetRequest={cameraPresetRequest}
            onSelectPart={onSelectPart}
          />
        </div>
      )}
    </div>
  );
});

export default PatentViewport3D;
