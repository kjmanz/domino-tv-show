import * as THREE from 'three';
import { mergeStaticMeshesInGroup } from './geometryMerge';

export interface AmplifierDominoRenderLike {
  scale: number;
  angle: number;
  position: [number, number, number];
  color: number;
}

export interface AmplifierRenderLike {
  id: string;
  origin: [number, number, number];
  directionYaw: number;
  dominoes: readonly AmplifierDominoRenderLike[];
}

interface AmplifierRig {
  id: string;
  root: THREE.Group;
  dominoHolders: THREE.Group[];
  dominoMeshes: THREE.Mesh[];
}

const RUNWAY_COLORS = {
  oak: 0xc99c68,
  walnut: 0x624a38,
  brass: 0xd4a44c,
} as const;

/**
 * Creates a unit beveled domino geometry (width 0.42, height 1.0, thickness 0.14)
 * with its pivot exactly at bottom-center (0, 0, 0).
 */
function createUnitBeveledDominoGeometry(): THREE.BufferGeometry {
  const width = 0.42;
  const height = 1.0;
  const thickness = 0.14;
  const bevel = 0.015;

  const hw = Math.max(0.025, (width - bevel * 2) * 0.5);
  const hh = Math.max(0.025, (height - bevel * 2) * 0.5);
  const innerD = Math.max(0.02, thickness - bevel * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  });

  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    const cz = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    geo.translate(-cx, -geo.boundingBox.min.y, -cz);
  }
  return geo;
}

/**
 * Builds and animates Domino Amplifier contraptions:
 * a wooden runway base supporting progressively larger beveled dominoes
 * culminating in a giant golden-rimmed final domino.
 */
export class AmplifierBuilder {
  public readonly group = new THREE.Group();

  private readonly rigs = new Map<string, AmplifierRig>();
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly unitDominoGeo: THREE.BufferGeometry;
  private readonly goldRimTopGeo: THREE.BoxGeometry;
  private readonly goldRimSideGeo: THREE.BoxGeometry;
  private readonly goldRimMat: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'DominoAmplifiers';
    this.unitDominoGeo = createUnitBeveledDominoGeometry();
    this.goldRimTopGeo = new THREE.BoxGeometry(0.432, 0.036, 0.152);
    this.goldRimSideGeo = new THREE.BoxGeometry(0.024, 0.97, 0.148);
    this.goldRimMat = new THREE.MeshStandardMaterial({
      color: RUNWAY_COLORS.brass,
      emissive: 0x8a6420,
      emissiveIntensity: 0.24,
      metalness: 0.78,
      roughness: 0.24,
    });
  }

  public build(states: readonly AmplifierRenderLike[]): void {
    this.clear();

    for (const state of states) {
      const rig = this.createRig(state);
      this.rigs.set(state.id, rig);
      this.group.add(rig.root);
    }

    this.sync(states);
  }

  public sync(states: readonly AmplifierRenderLike[]): void {
    for (let i = 0; i < states.length; i++) {
      const state = states[i];
      const rig = this.rigs.get(state.id);
      if (!rig) continue;

      const count = Math.min(rig.dominoMeshes.length, state.dominoes.length);
      for (let dIdx = 0; dIdx < count; dIdx++) {
        const d = state.dominoes[dIdx];
        rig.dominoMeshes[dIdx].rotation.x = d.angle;
        rig.dominoHolders[dIdx].position.set(
          d.position[0],
          d.position[1],
          d.position[2]
        );
      }
    }
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.rigs.clear();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.unitDominoGeo.dispose();
    this.goldRimTopGeo.dispose();
    this.goldRimSideGeo.dispose();
    this.goldRimMat.dispose();
    for (const mat of this.materialCache.values()) {
      mat.dispose();
    }
    this.materialCache.clear();
  }

  private getMat(
    color: number,
    roughness = 0.56,
    metalness = 0.06
  ): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}`;
    let mat = this.materialCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.materialCache.set(key, mat);
    }
    return mat;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposables.push(geo);
    return geo;
  }

  private createRig(state: AmplifierRenderLike): AmplifierRig {
    const root = new THREE.Group();
    root.name = `Amplifier_${state.id}`;

    // 1. Wooden runway base aligned along state.directionYaw from state.origin
    const runwayGroup = this.buildRunwayBase(state);
    const mergedRunway = mergeStaticMeshesInGroup(runwayGroup);
    this.disposables.push(...mergedRunway);
    root.add(runwayGroup);

    // 2. Scaled beveled domino meshes (bottom-center pivot y=0)
    const dominoHolders: THREE.Group[] = [];
    const dominoMeshes: THREE.Mesh[] = [];
    const count = state.dominoes.length;

    for (let i = 0; i < count; i++) {
      const d = state.dominoes[i];
      const holder = new THREE.Group();
      holder.position.set(d.position[0], d.position[1], d.position[2]);
      holder.rotation.y = state.directionYaw;

      const mat = this.getMat(d.color, 0.52, 0.04);
      const mesh = new THREE.Mesh(this.unitDominoGeo, mat);
      mesh.scale.setScalar(d.scale);
      mesh.rotation.x = d.angle;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // Subtle golden rim on the giant final domino
      if (i === count - 1) {
        const topRim = new THREE.Mesh(this.goldRimTopGeo, this.goldRimMat);
        topRim.position.set(0, 0.985, 0);
        topRim.castShadow = true;

        const leftRim = new THREE.Mesh(this.goldRimSideGeo, this.goldRimMat);
        leftRim.position.set(-0.205, 0.49, 0);
        leftRim.castShadow = true;

        const rightRim = new THREE.Mesh(this.goldRimSideGeo, this.goldRimMat);
        rightRim.position.set(0.205, 0.49, 0);
        rightRim.castShadow = true;

        mesh.add(topRim, leftRim, rightRim);
      }

      holder.add(mesh);
      root.add(holder);
      dominoHolders.push(holder);
      dominoMeshes.push(mesh);
    }

    return {
      id: state.id,
      root,
      dominoHolders,
      dominoMeshes,
    };
  }

  private buildRunwayBase(state: AmplifierRenderLike): THREE.Group {
    const runway = new THREE.Group();
    runway.position.set(state.origin[0], state.origin[1], state.origin[2]);
    runway.rotation.y = state.directionYaw;

    const oakMat = this.getMat(RUNWAY_COLORS.oak, 0.66, 0.04);
    const walnutMat = this.getMat(RUNWAY_COLORS.walnut, 0.72, 0.05);
    const brassMat = this.getMat(RUNWAY_COLORS.brass, 0.32, 0.72);

    const fwdX = Math.sin(state.directionYaw);
    const fwdZ = Math.cos(state.directionYaw);

    let minZ = -0.3;
    let maxZ = 3.2;
    let maxScale = 1.0;

    if (state.dominoes.length > 0) {
      minZ = Infinity;
      maxZ = -Infinity;
      maxScale = 0.5;
      for (const d of state.dominoes) {
        const dx = d.position[0] - state.origin[0];
        const dz = d.position[2] - state.origin[2];
        const proj = dx * fwdX + dz * fwdZ;
        if (proj < minZ) minZ = proj;
        if (proj > maxZ) maxZ = proj;
        if (d.scale > maxScale) maxScale = d.scale;
      }
    }

    const startZ = minZ - 0.55;
    const endZ = maxZ + Math.max(0.75, maxScale * 0.65);
    const length = Math.max(1.8, endZ - startZ);
    const centerZ = (startZ + endZ) * 0.5;
    const runwayWidth = Math.max(1.2, maxScale * 0.42 + 0.58);

    // Main wooden runway deck (top slightly proud of y=0 to avoid z-fighting)
    const deck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(runwayWidth, 0.036, length)),
      oakMat
    );
    deck.position.set(0, -0.01, centerZ);
    deck.receiveShadow = true;
    deck.castShadow = false;
    runway.add(deck);

    // Walnut side guide rails
    const railWidth = 0.08;
    const railHeight = 0.055;
    const railGeo = this.trackGeo(
      new THREE.BoxGeometry(railWidth, railHeight, length)
    );
    for (const sign of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, walnutMat);
      rail.position.set(
        sign * (runwayWidth * 0.5 - railWidth * 0.5),
        railHeight * 0.5 - 0.004,
        centerZ
      );
      rail.castShadow = true;
      rail.receiveShadow = true;
      runway.add(rail);
    }

    // Subtle brass step cleats aligned with each domino along the rails
    const cleatGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.025, 0.05));
    for (const d of state.dominoes) {
      const dx = d.position[0] - state.origin[0];
      const dz = d.position[2] - state.origin[2];
      const proj = dx * fwdX + dz * fwdZ;
      for (const sign of [-1, 1]) {
        const cleat = new THREE.Mesh(cleatGeo, brassMat);
        cleat.position.set(
          sign * (runwayWidth * 0.5 - railWidth * 0.5),
          railHeight + 0.006,
          proj
        );
        runway.add(cleat);
      }
    }

    return runway;
  }
}
