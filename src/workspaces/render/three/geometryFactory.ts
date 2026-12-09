import * as THREE from 'three';
import type { AssemblyPartSpec } from '../types/patent';

/**
 * Creates a hollow extruded cylindrical sleeve with beveled chamfers (looks CNC machined).
 */
function buildHollowCylinderGeometry(
  outerRadius: number,
  innerRadius: number,
  height: number,
  bevel: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);

  const hole = new THREE.Path();
  hole.absarc(0, 0, Math.min(innerRadius, outerRadius - 0.03), 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const safeBevel = Math.min(bevel, (outerRadius - innerRadius) * 0.28, height * 0.18);
  const extrudeDepth = Math.max(0.04, height - safeBevel * 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: safeBevel > 0.002,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 2,
    curveSegments: 36,
  });

  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -extrudeDepth / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a circular mounting flange with a central bore and radial bolt holes.
 */
function buildFlangeGeometry(
  outerRadius: number,
  innerRadius: number,
  height: number,
  boltCount: number,
  pitchRadiusOverride?: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);

  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, Math.min(innerRadius, outerRadius * 0.72), 0, Math.PI * 2, true);
  shape.holes.push(centerHole);

  const defaultPitch = innerRadius + (outerRadius - innerRadius) * 0.68;
  const boltPitch =
    pitchRadiusOverride &&
    pitchRadiusOverride > innerRadius + 0.08 &&
    pitchRadiusOverride < outerRadius - 0.08
      ? pitchRadiusOverride
      : defaultPitch;
  const boltHoleR = Math.min((outerRadius - innerRadius) * 0.14, 0.082);
  if (boltHoleR > 0.025 && boltCount >= 3) {
    for (let i = 0; i < boltCount; i++) {
      const angle = (i / boltCount) * Math.PI * 2;
      const bx = Math.cos(angle) * boltPitch;
      const bz = Math.sin(angle) * boltPitch;
      const bHole = new THREE.Path();
      bHole.absarc(bx, bz, boltHoleR, 0, Math.PI * 2, true);
      shape.holes.push(bHole);
    }
  }

  const bevel = Math.min(0.025, height * 0.15);
  const depth = Math.max(0.04, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 32,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -depth / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates an involute-profile toothed spur gear with a central shaft bore.
 */
function buildGearGeometry(
  outerRadius: number,
  innerRadius: number,
  height: number,
  teeth: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const count = Math.max(8, Math.min(36, Math.round(teeth)));
  const rootR = outerRadius * 0.84;
  const tipR = outerRadius;
  const step = (Math.PI * 2) / count;

  for (let i = 0; i < count; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.78;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * tipR, Math.sin(a2) * tipR);
    shape.lineTo(Math.cos(a3) * tipR, Math.sin(a3) * tipR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const boreR = Math.min(innerRadius, rootR * 0.65);
  if (boreR > 0.03) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const bevel = Math.min(0.02, height * 0.12);
  const depth = Math.max(0.04, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -depth / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes an arbitrary 2D silhouette traced directly from a patent drawing (cams, levers, brackets, frames).
 */
function buildExtrudeProfileGeometry(
  profile2D: [number, number][],
  depth: number,
  bevel: number,
  holeRadius?: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  profile2D.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  if (holeRadius && holeRadius > 0.02) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const safeBevel = Math.min(bevel, depth * 0.2, 0.08);
  const extrudeDepth = Math.max(0.04, depth - safeBevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: safeBevel > 0.002,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -extrudeDepth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sweeps a circular pipe/frame/handle along arbitrary 3D spline points.
 */
function buildTubePathGeometry(
  pathPoints: [number, number, number][],
  tubeRadius: number,
  closedPath: boolean
): THREE.BufferGeometry {
  const pts = pathPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, closedPath);
  const tubularSegments = Math.min(120, Math.max(24, pts.length * 14));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, 14, closedPath);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded, chamfered rectangular block via ExtrudeGeometry.
 */
function buildBeveledBoxGeometry(
  width: number,
  height: number,
  depth: number,
  bevel: number
): THREE.BufferGeometry {
  const w = Math.max(0.1, width);
  const d = Math.max(0.1, depth);
  const h = Math.max(0.1, height);
  const r = Math.min(bevel * 1.6, w * 0.22, d * 0.22);

  const shape = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const b = Math.min(bevel, h * 0.18, r);
  const extrudeH = Math.max(0.04, h - b * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeH,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -extrudeH / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a continuous 3D helical spring or heat-exchanger coil via TubeGeometry.
 */
function buildHelicalCoilGeometry(
  coilRadius: number,
  turns: number,
  height: number,
  wireRadius: number
): THREE.BufferGeometry {
  const samples = Math.min(180, Math.max(48, Math.round(turns * 24)));
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const angle = t * turns * Math.PI * 2;
    const y = (t - 0.5) * height;
    points.push(new THREE.Vector3(Math.cos(angle) * coilRadius, y, Math.sin(angle) * coilRadius));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, samples, wireRadius, 12, false);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a chamfered cylindrical shaft via LatheGeometry so ends catch specular rim highlights.
 */
function buildChamferedCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number
): THREE.BufferGeometry {
  const hh = height / 2;
  const ch = Math.min(0.035, height * 0.1, radiusTop * 0.25, radiusBottom * 0.25);
  const pts = [
    new THREE.Vector2(0, -hh),
    new THREE.Vector2(Math.max(0.01, radiusBottom - ch), -hh),
    new THREE.Vector2(radiusBottom, -hh + ch),
    new THREE.Vector2(radiusTop, hh - ch),
    new THREE.Vector2(Math.max(0.01, radiusTop - ch), hh),
    new THREE.Vector2(0, hh),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

export interface BuiltPartNodes {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  edgeLines: THREE.LineSegments[];
}

/**
 * Builds a complete, composite CAD component Group from an AssemblyPartSpec,
 * attaching both shaded meshes and crisp EdgesGeometry blueprint lines.
 */
export function buildPartGroup(
  part: AssemblyPartSpec,
  initialMaterial: THREE.Material,
  edgeMaterial: THREE.LineBasicMaterial
): BuiltPartNodes {
  const group = new THREE.Group();
  group.name = part.id;
  group.userData = {
    partId: part.id,
    layer: part.layer,
    material: part.material,
    refNumeral: part.refNumeral,
  };

  const meshes: THREE.Mesh[] = [];
  const edgeLines: THREE.LineSegments[] = [];
  const p = part.params;

  const addMeshWithEdges = (
    geometry: THREE.BufferGeometry,
    localPos?: [number, number, number],
    localRot?: [number, number, number],
    edgeThreshold = 22
  ) => {
    const mesh = new THREE.Mesh(geometry, initialMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { partId: part.id, layer: part.layer, material: part.material };
    if (localPos) mesh.position.set(localPos[0], localPos[1], localPos[2]);
    if (localRot) mesh.rotation.set(localRot[0], localRot[1], localRot[2]);
    group.add(mesh);
    meshes.push(mesh);

    const edgesGeo = new THREE.EdgesGeometry(geometry, edgeThreshold);
    const lines = new THREE.LineSegments(edgesGeo, edgeMaterial);
    if (localPos) lines.position.set(localPos[0], localPos[1], localPos[2]);
    if (localRot) lines.rotation.set(localRot[0], localRot[1], localRot[2]);
    lines.visible = false;
    group.add(lines);
    edgeLines.push(lines);
  };

  switch (part.geometry) {
    case 'hollow_cylinder': {
      const geo = buildHollowCylinderGeometry(
        p.outerRadius ?? 1.0,
        p.innerRadius ?? 0.78,
        p.height ?? 1.2,
        p.bevel ?? 0.03
      );
      addMeshWithEdges(geo, undefined, undefined, 24);
      break;
    }

    case 'flange': {
      const geo = buildFlangeGeometry(
        p.outerRadius ?? 1.25,
        p.innerRadius ?? 0.45,
        p.height ?? 0.2,
        p.boltCount ?? 6,
        p.pitchRadius
      );
      addMeshWithEdges(geo, undefined, undefined, 22);
      break;
    }

    case 'gear': {
      const geo = buildGearGeometry(
        p.outerRadius ?? 0.6,
        p.innerRadius ?? 0.2,
        p.height ?? 0.35,
        p.teeth ?? 16
      );
      addMeshWithEdges(geo, undefined, undefined, 26);
      break;
    }

    case 'extrude_profile': {
      const geo = buildExtrudeProfileGeometry(
        p.profile2D ?? [
          [-0.7, -0.35],
          [0.7, -0.35],
          [0.5, 0.35],
          [-0.5, 0.35],
        ],
        p.depth ?? p.height ?? 0.32,
        p.bevel ?? 0.03,
        p.holeRadius
      );
      addMeshWithEdges(geo, undefined, undefined, 20);
      break;
    }

    case 'tube_path': {
      const geo = buildTubePathGeometry(
        p.pathPoints ?? [
          [-0.8, 0, 0],
          [0, 0.5, 0],
          [0.8, 0, 0],
        ],
        p.tubeRadius ?? 0.09,
        Boolean(p.closedPath)
      );
      addMeshWithEdges(geo, undefined, undefined, 30);
      break;
    }

    case 'capsule': {
      const r = p.radius ?? 0.22;
      const len = Math.max(0.05, (p.height ?? 1.0) - r * 2);
      const geo = new THREE.CapsuleGeometry(r, len, 10, 24);
      addMeshWithEdges(geo, undefined, undefined, 32);
      break;
    }

    case 'blade_ring': {
      const outerR = p.outerRadius ?? 1.15;
      const innerR = p.innerRadius ?? 0.36;
      const height = p.height ?? 0.32;
      const bladeCount = Math.max(4, Math.min(20, Math.round(p.bladeCount ?? 12)));

      const hubGeo = buildHollowCylinderGeometry(innerR, innerR * 0.48, height * 1.12, 0.02);
      addMeshWithEdges(hubGeo, undefined, undefined, 24);

      const bladeLength = Math.max(0.15, outerR - innerR * 0.92);
      const bladeGeo = buildBeveledBoxGeometry(bladeLength, height * 0.78, 0.055, 0.012);
      for (let i = 0; i < bladeCount; i++) {
        const angle = (i / bladeCount) * Math.PI * 2;
        const rMid = innerR * 0.92 + bladeLength * 0.5;
        const x = Math.cos(angle) * rMid;
        const z = Math.sin(angle) * rMid;
        const bladeWrapper = new THREE.Group();
        bladeWrapper.position.set(x, 0, z);
        bladeWrapper.rotation.set(0, -angle, 0);

        const bladeMesh = new THREE.Mesh(bladeGeo, initialMaterial);
        bladeMesh.rotation.x = 0.44;
        bladeMesh.castShadow = true;
        bladeMesh.receiveShadow = true;
        bladeMesh.userData = { partId: part.id, layer: part.layer, material: part.material };
        bladeWrapper.add(bladeMesh);
        meshes.push(bladeMesh);

        const bEdge = new THREE.LineSegments(new THREE.EdgesGeometry(bladeGeo, 25), edgeMaterial);
        bEdge.rotation.x = 0.44;
        bEdge.visible = false;
        bladeWrapper.add(bEdge);
        edgeLines.push(bEdge);

        group.add(bladeWrapper);
      }
      break;
    }

    case 'bolt_ring': {
      const pitchR = p.pitchRadius ?? 1.15;
      const count = Math.max(3, Math.min(20, Math.round(p.boltCount ?? 8)));
      const boltR = p.boltRadius ?? 0.07;
      const h = p.height ?? 0.18;

      const headGeo = new THREE.CylinderGeometry(boltR, boltR, h * 0.48, 6);
      const shankGeo = new THREE.CylinderGeometry(boltR * 0.58, boltR * 0.58, h * 0.72, 12);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const x = Math.cos(angle) * pitchR;
        const z = Math.sin(angle) * pitchR;
        addMeshWithEdges(headGeo, [x, h * 0.2, z], undefined, 20);
        addMeshWithEdges(shankGeo, [x, -h * 0.25, z], undefined, 25);
      }
      break;
    }

    case 'tube_coil': {
      const geo = buildHelicalCoilGeometry(
        p.coilRadius ?? 0.55,
        p.coilTurns ?? 5,
        p.coilHeight ?? 1.3,
        p.wireRadius ?? 0.06
      );
      addMeshWithEdges(geo, undefined, undefined, 32);
      break;
    }

    case 'lathe': {
      const rawProfile = p.profile ?? [
        [0, -0.6],
        [0.8, -0.6],
        [0.8, 0.6],
        [0, 0.6],
      ];
      const pts = rawProfile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
      const geo = new THREE.LatheGeometry(pts, 44);
      geo.computeVertexNormals();
      addMeshWithEdges(geo, undefined, undefined, 24);
      break;
    }

    case 'box_beveled': {
      const geo = buildBeveledBoxGeometry(
        p.width ?? 1.2,
        p.height ?? 0.6,
        p.depth ?? 1.0,
        p.bevel ?? 0.05
      );
      addMeshWithEdges(geo, undefined, undefined, 20);
      break;
    }

    case 'torus': {
      const geo = new THREE.TorusGeometry(p.radius ?? 0.85, p.tubeRadius ?? 0.08, 16, 42);
      addMeshWithEdges(geo, undefined, undefined, 34);
      break;
    }

    case 'cone': {
      const geo = new THREE.CylinderGeometry(
        p.radiusTop ?? 0.04,
        p.radiusBottom ?? 0.55,
        p.height ?? 0.9,
        32
      );
      addMeshWithEdges(geo, undefined, undefined, 28);
      break;
    }

    case 'sphere': {
      const geo = new THREE.SphereGeometry(p.radius ?? 0.45, 28, 22);
      addMeshWithEdges(geo, undefined, undefined, 34);
      break;
    }

    case 'cylinder':
    default: {
      const geo = buildChamferedCylinderGeometry(
        p.radiusTop ?? p.radius ?? 0.3,
        p.radiusBottom ?? p.radius ?? 0.3,
        p.height ?? 1.2
      );
      addMeshWithEdges(geo, undefined, undefined, 26);
      break;
    }
  }

  group.position.set(part.position[0], part.position[1], part.position[2]);
  group.rotation.set(part.rotation[0], part.rotation[1], part.rotation[2]);

  return { group, meshes, edgeLines };
}
