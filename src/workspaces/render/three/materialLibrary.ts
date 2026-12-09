import * as THREE from 'three';
import type { ComponentLayer, MaterialFinish } from '../types/patent';

export interface StudioMaterialSet {
  /** Clean neutral industrial CAD drafting material for 'solid' geometry-focus view */
  createCadSolidMaterial: (layer: ComponentLayer) => THREE.MeshPhysicalMaterial;
  /** Full realistic textured fabrication material for 'materials' view */
  createPhysicalMaterial: (
    finish: MaterialFinish,
    colorOverride?: string
  ) => THREE.MeshPhysicalMaterial;
  /** Ghosted translucent material when another material is isolated in Materials view */
  createIsolatedDimMaterial: (darkBackdrop: boolean) => THREE.MeshPhysicalMaterial;
  /** Translucent X-Ray shell material */
  createXRayShellMaterial: (opacity: number, darkBackdrop: boolean) => THREE.MeshPhysicalMaterial;
  /** Blueprint semi-transparent fill */
  createBlueprintFillMaterial: (darkBackdrop: boolean) => THREE.MeshStandardMaterial;
  createContactShadowTexture: () => THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Tileable fine brushed-metal directional striation map (bump/roughness).
 */
function buildBrushedMetalMap(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const shade = 110 + Math.floor(Math.sin(y * 1.9) * 16 + ((y * 41) % 25) - 12);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1);
    }
    for (let i = 0; i < 460; i++) {
      const x = (i * 97) % size;
      const y = (i * 53) % size;
      const w = 20 + (i % 52);
      const bright = i % 2 === 0 ? 168 : 88;
      ctx.fillStyle = `rgba(${bright},${bright},${bright},0.38)`;
      ctx.fillRect(x, y, w, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable 2x2 twill carbon-fiber composite albedo + bump texture.
 */
function buildCarbonFiberTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 128;
  const cell = 16;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#181c23';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(0, 0, size, size);

    for (let gy = 0; gy < size / cell; gy++) {
      for (let gx = 0; gx < size / cell; gx++) {
        // 2x2 diagonal twill weave pattern
        const phase = (gx + gy) % 4;
        const isWarp = phase < 2;
        const x = gx * cell;
        const y = gy * cell;

        if (isWarp) {
          const grad = cCtx.createLinearGradient(x, y, x + cell, y);
          grad.addColorStop(0, '#1f2530');
          grad.addColorStop(0.5, '#3b4454');
          grad.addColorStop(1, '#1c212b');
          cCtx.fillStyle = grad;
          cCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

          bCtx.fillStyle = '#d4d4d4';
          bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        } else {
          const grad = cCtx.createLinearGradient(x, y, x, y + cell);
          grad.addColorStop(0, '#141820');
          grad.addColorStop(0.5, '#2b3340');
          grad.addColorStop(1, '#12151c');
          cCtx.fillStyle = grad;
          cCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);

          bCtx.fillStyle = '#8e8e8e';
          bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);
  map.anisotropy = maxAnisotropy;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(5, 5);
  bump.anisotropy = maxAnisotropy;
  bump.colorSpace = THREE.NoColorSpace;
  bump.needsUpdate = true;

  return { map, bump };
}

/**
 * Tileable sand-cast iron & bead-blasted micro-stipple bump texture.
 */
function buildCastStippleMap(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.8 + rand() * 2.2;
      const val = Math.floor(85 + rand() * 90);
      ctx.fillStyle = `rgb(${val},${val},${val})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable laminated phenolic / hardwood grain texture.
 */
function buildPhenolicWoodMap(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#8c5e3c';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const wave = Math.sin(y * 0.28) * 14 + Math.cos(y * 0.09) * 10;
      const r = Math.min(255, Math.max(0, Math.round(140 + wave)));
      const g = Math.min(255, Math.max(0, Math.round(92 + wave * 0.7)));
      const b = Math.min(255, Math.max(0, Math.round(58 + wave * 0.5)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a soft radial contact shadow disc texture for grounding the 3D assembly.
 */
function buildContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface FinishPreset {
  color: number;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  bumpScale?: number;
  textureKind?: 'brushed' | 'carbon' | 'stipple' | 'wood';
  isGlass?: boolean;
}

const FINISH_PRESETS: Record<MaterialFinish, FinishPreset> = {
  brushed_steel: {
    color: 0xd1d7df,
    metalness: 0.92,
    roughness: 0.22,
    bumpScale: 0.011,
    textureKind: 'brushed',
  },
  anodized_aluminum: {
    color: 0x768b9f,
    metalness: 0.64,
    roughness: 0.44,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    bumpScale: 0.005,
    textureKind: 'stipple',
  },
  turned_brass: {
    color: 0xdca944,
    metalness: 0.91,
    roughness: 0.24,
    bumpScale: 0.01,
    textureKind: 'brushed',
  },
  copper_coil: {
    color: 0xd46e3a,
    metalness: 0.92,
    roughness: 0.21,
    bumpScale: 0.007,
    textureKind: 'brushed',
  },
  titanium_dark: {
    color: 0x454f5e,
    metalness: 0.84,
    roughness: 0.3,
    bumpScale: 0.008,
    textureKind: 'brushed',
  },
  carbon_fiber: {
    color: 0xffffff,
    metalness: 0.22,
    roughness: 0.28,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    bumpScale: 0.014,
    textureKind: 'carbon',
  },
  phosphor_bronze: {
    color: 0xba7b45,
    metalness: 0.86,
    roughness: 0.29,
    bumpScale: 0.009,
    textureKind: 'brushed',
  },
  matte_polymer: {
    color: 0x526074,
    metalness: 0.05,
    roughness: 0.72,
    bumpScale: 0.004,
    textureKind: 'stipple',
  },
  ceramic_white: {
    color: 0xedf1f6,
    metalness: 0.04,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  },
  elastomer_black: {
    color: 0x1c2129,
    metalness: 0.02,
    roughness: 0.9,
    bumpScale: 0.008,
    textureKind: 'stipple',
  },
  optical_glass: {
    color: 0xdbeafe,
    metalness: 0.0,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    isGlass: true,
  },
  blued_steel: {
    color: 0x264b7c,
    metalness: 0.88,
    roughness: 0.22,
    clearcoat: 0.38,
    bumpScale: 0.006,
    textureKind: 'brushed',
  },
  cast_iron: {
    color: 0x454c56,
    metalness: 0.62,
    roughness: 0.66,
    bumpScale: 0.018,
    textureKind: 'stipple',
  },
  phenolic_wood: {
    color: 0xffffff,
    metalness: 0.05,
    roughness: 0.42,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
    bumpScale: 0.007,
    textureKind: 'wood',
  },
};

const CAD_SOLID_SHADES: Record<ComponentLayer, { color: number; roughness: number; metalness: number }> = {
  shell: { color: 0xbac4d0, roughness: 0.46, metalness: 0.22 },
  structural: { color: 0x8e9bab, roughness: 0.52, metalness: 0.28 },
  internal: { color: 0xd4dbe3, roughness: 0.36, metalness: 0.32 },
  fastener: { color: 0x5c697a, roughness: 0.42, metalness: 0.4 },
};

export function createStudioMaterialSet(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): StudioMaterialSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const brushedBump = buildBrushedMetalMap(maxAniso);
  const castStipple = buildCastStippleMap(maxAniso);
  const carbonTextures = buildCarbonFiberTextures(maxAniso);
  const woodMap = buildPhenolicWoodMap(maxAniso);
  const shadowTex = buildContactShadowTexture();

  return {
    createCadSolidMaterial(layer: ComponentLayer) {
      const shade = CAD_SOLID_SHADES[layer] ?? CAD_SOLID_SHADES.internal;
      return new THREE.MeshPhysicalMaterial({
        color: shade.color,
        metalness: shade.metalness,
        roughness: shade.roughness,
        envMapIntensity: 0.9,
      });
    },

    createPhysicalMaterial(finish: MaterialFinish, colorOverride?: string) {
      const preset = FINISH_PRESETS[finish] ?? FINISH_PRESETS.brushed_steel;
      const mat = new THREE.MeshPhysicalMaterial({
        color:
          preset.textureKind === 'carbon' || preset.textureKind === 'wood'
            ? new THREE.Color(0xffffff)
            : colorOverride
              ? new THREE.Color(colorOverride)
              : new THREE.Color(preset.color),
        metalness: preset.metalness,
        roughness: preset.roughness,
        clearcoat: preset.clearcoat ?? 0,
        clearcoatRoughness: preset.clearcoatRoughness ?? 0.2,
        envMapIntensity: 1.32,
      });

      if (preset.textureKind === 'brushed') {
        mat.bumpMap = brushedBump;
        mat.bumpScale = preset.bumpScale ?? 0.008;
      } else if (preset.textureKind === 'stipple') {
        mat.bumpMap = castStipple;
        mat.bumpScale = preset.bumpScale ?? 0.01;
      } else if (preset.textureKind === 'carbon') {
        mat.map = carbonTextures.map;
        mat.bumpMap = carbonTextures.bump;
        mat.bumpScale = preset.bumpScale ?? 0.014;
      } else if (preset.textureKind === 'wood') {
        mat.map = woodMap;
        mat.bumpMap = brushedBump;
        mat.bumpScale = preset.bumpScale ?? 0.006;
      }

      if (preset.isGlass) {
        if (isSoftwareGl) {
          mat.transparent = true;
          mat.opacity = 0.32;
          mat.depthWrite = false;
        } else {
          mat.transmission = 0.86;
          mat.ior = 1.52;
          mat.thickness = 0.35;
          mat.transparent = true;
          mat.opacity = 0.92;
          mat.depthWrite = false;
        }
      }

      return mat;
    },

    createIsolatedDimMaterial(darkBackdrop: boolean) {
      return new THREE.MeshPhysicalMaterial({
        color: darkBackdrop ? 0x334155 : 0xcbd5e1,
        metalness: 0.08,
        roughness: 0.65,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
    },

    createXRayShellMaterial(opacity: number, darkBackdrop: boolean) {
      return new THREE.MeshPhysicalMaterial({
        color: darkBackdrop ? 0x60a5fa : 0x2563eb,
        metalness: 0.1,
        roughness: 0.18,
        transparent: true,
        opacity: Math.max(0.05, Math.min(0.45, opacity)),
        depthWrite: false,
        side: THREE.DoubleSide,
        envMapIntensity: 0.5,
      });
    },

    createBlueprintFillMaterial(darkBackdrop: boolean) {
      return new THREE.MeshStandardMaterial({
        color: darkBackdrop ? 0x172554 : 0xeff6ff,
        metalness: 0.05,
        roughness: 0.85,
        transparent: true,
        opacity: darkBackdrop ? 0.24 : 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
    },

    createContactShadowTexture() {
      return shadowTex;
    },

    dispose() {
      brushedBump.dispose();
      castStipple.dispose();
      carbonTextures.map.dispose();
      carbonTextures.bump.dispose();
      woodMap.dispose();
      shadowTex.dispose();
    },
  };
}
