import * as THREE from 'three';
import type { MechanismRenderState } from '../../engine/GimmickSolver';

interface MechanismRig {
  id: string;
  localGroup: THREE.Group;
  buttonCap?: THREE.Object3D;
  leverArm?: THREE.Object3D;
  hammerArm?: THREE.Object3D;
  springCoil?: THREE.Object3D;
  pistonRam?: THREE.Object3D;
  springStartZ?: number;
  springEndZ?: number;
  pendulumPivot?: THREE.Object3D;
  catapultArm?: THREE.Object3D;
  boulderMesh?: THREE.Object3D;
  ramCart?: THREE.Object3D;
  ramWheels?: THREE.Object3D[];
  ramStartZ?: number;
  ramEndZ?: number;
  ramChock?: THREE.Object3D;
  pulleyWheel?: THREE.Object3D;
  dropWeight?: THREE.Object3D;
  dropRope?: THREE.Object3D;
  kickerBeam?: THREE.Object3D;
  pulleyTopY?: number;
  weightStartY?: number;
  weightEndY?: number;
}

const MAT_COLORS = {
  oak: 0xb88b58,
  walnut: 0x5a4636,
  brass: 0xc89e54,
  iron: 0x475261,
  terracotta: 0xb5483d,
  limestone: 0xe2d8c5,
  rope: 0x9c825e,
} as const;

/**
 * Builds and animates the 6 Rube Goldberg collapse mechanisms:
 * button_hammer, spring_piston, wrecking_ball, catapult_boulder,
 * battering_ram, and drop_weight_pulley.
 */
export class MechanismBuilder {
  public readonly group = new THREE.Group();

  private readonly rigs = new Map<string, MechanismRig>();
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'CollapseMechanisms';
  }

  public build(states: MechanismRenderState[]): void {
    this.clear();
    for (const state of states) {
      const rig = this.createRig(state);
      this.rigs.set(state.id, rig);
      this.group.add(rig.localGroup);
      if (rig.boulderMesh) {
        this.group.add(rig.boulderMesh);
      }
    }
    this.sync(states);
  }

  public sync(states: MechanismRenderState[]): void {
    for (const state of states) {
      const rig = this.rigs.get(state.id);
      if (!rig) continue;
      this.syncRig(rig, state);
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
    for (const mat of this.materialCache.values()) {
      mat.dispose();
    }
    this.materialCache.clear();
  }

  private getMat(
    color: number,
    roughness = 0.6,
    metalness = 0.08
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

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addCyl(
    parent: THREE.Object3D,
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, segs)),
      mat
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private createRig(state: MechanismRenderState): MechanismRig {
    const localGroup = new THREE.Group();
    localGroup.name = `Mech_${state.mechanism}_${state.id}`;
    localGroup.position.set(state.origin[0], state.origin[1], state.origin[2]);
    localGroup.rotation.y = state.directionYaw;

    const span = Math.max(0.9, state.triggerOffset - state.impactOffset);
    const s = Math.min(state.scale, Math.max(0.42, span / 2.0));

    switch (state.mechanism) {
      case 'button_hammer':
        return this.buildButtonHammer(localGroup, state, s);
      case 'spring_piston':
        return this.buildSpringPiston(localGroup, state, s);
      case 'wrecking_ball':
        return this.buildWreckingBall(localGroup, state, s);
      case 'catapult_boulder':
        return this.buildCatapultBoulder(localGroup, state, s);
      case 'battering_ram':
        return this.buildBatteringRam(localGroup, state, s);
      case 'drop_weight_pulley':
        return this.buildDropWeightPulley(localGroup, state, s);
    }
  }

  private buildTriggerButtonPad(
    parent: THREE.Object3D,
    zPos: number,
    s: number
  ): THREE.Object3D {
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const buttonMat = this.getMat(MAT_COLORS.terracotta, 0.48, 0.08);

    this.addBox(parent, 1.05 * s, 0.14 * s, 1.05 * s, 0, 0.07 * s, zPos, walnut);
    this.addCyl(parent, 0.38 * s, 0.42 * s, 0.1 * s, 16, 0, 0.19 * s, zPos, brass);
    const cap = this.addCyl(
      parent,
      0.3 * s,
      0.33 * s,
      0.22 * s,
      16,
      0,
      0.28 * s,
      zPos,
      buttonMat
    );
    return cap;
  }

  private buildTriggerLever(
    parent: THREE.Object3D,
    zPos: number,
    s: number
  ): THREE.Object3D {
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const buttonMat = this.getMat(MAT_COLORS.terracotta, 0.48, 0.08);

    // Low trip lever centered at triggerOffset so falling domino trips it cleanly
    this.addBox(parent, 1.2 * s, 0.12 * s, 0.7 * s, 0, 0.06 * s, zPos, walnut);
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.14 * s, zPos);
    this.addBox(pivot, 0.14 * s, 0.52 * s, 0.12 * s, 0, 0.24 * s, 0, brass);
    this.addBox(pivot, 0.45 * s, 0.16 * s, 0.18 * s, 0, 0.48 * s, 0, buttonMat);
    parent.add(pivot);
    return pivot;
  }

  private buildButtonHammer(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const oak = this.getMat(MAT_COLORS.oak, 0.62, 0.04);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const iron = this.getMat(MAT_COLORS.iron, 0.44, 0.62);

    const buttonCap = this.buildTriggerButtonPad(localGroup, -state.triggerOffset, s);

    const armLen = Math.min(2.6 * s, Math.max(0.85, (state.triggerOffset - state.impactOffset) * 0.85));
    const gantryZ = -(state.impactOffset + armLen);
    const pivotY = Math.max(1.25, 2.5 * s);

    // Linkage rod connecting button pad to gantry
    const rodLen = Math.max(0.2, Math.abs(gantryZ - -state.triggerOffset));
    this.addBox(
      localGroup,
      0.1 * s,
      0.08 * s,
      rodLen,
      0,
      0.06 * s,
      (-state.triggerOffset + gantryZ) * 0.5,
      brass
    );

    // A-Frame wooden gantry straddling the lane
    const legHalfX = 0.95 * s;
    for (const sign of [-1, 1]) {
      this.addBox(localGroup, 0.24 * s, 0.16 * s, 1.3 * s, sign * legHalfX, 0.08 * s, gantryZ, walnut);
      const leg = this.addBox(
        localGroup,
        0.18 * s,
        pivotY + 0.35 * s,
        0.2 * s,
        sign * legHalfX,
        pivotY * 0.5,
        gantryZ,
        oak
      );
      leg.rotation.z = sign * 0.12;
    }
    this.addCyl(localGroup, 0.1 * s, 0.1 * s, legHalfX * 2.1, 12, 0, pivotY, gantryZ, iron).rotation.z =
      Math.PI * 0.5;

    // Pivoted giant wooden mallet (arm extends along +Z; theta=0 strikes -impactOffset)
    const hammerArm = new THREE.Group();
    hammerArm.position.set(0, pivotY, gantryZ);
    this.addBox(hammerArm, 0.2 * s, 0.2 * s, armLen, 0, 0, armLen * 0.5, oak);
    // Mallet head at +armLen
    const head = this.addCyl(
      hammerArm,
      0.48 * s,
      0.48 * s,
      1.25 * s,
      16,
      0,
      0,
      armLen,
      walnut
    );
    head.rotation.z = Math.PI * 0.5;
    // Brass striking bands
    for (const bx of [-0.52 * s, 0.52 * s]) {
      const band = this.addCyl(
        hammerArm,
        0.5 * s,
        0.5 * s,
        0.16 * s,
        16,
        bx,
        0,
        armLen,
        brass
      );
      band.rotation.z = Math.PI * 0.5;
    }
    localGroup.add(hammerArm);

    return {
      id: state.id,
      localGroup,
      buttonCap,
      hammerArm,
    };
  }

  private buildSpringPiston(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const oak = this.getMat(MAT_COLORS.oak, 0.62, 0.04);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const iron = this.getMat(MAT_COLORS.iron, 0.44, 0.62);

    const buttonCap = this.buildTriggerButtonPad(localGroup, -state.triggerOffset, s);

    const housingStart = -(state.triggerOffset - 0.55 * s);
    const housingEnd = -(state.impactOffset + 0.45 * s);
    const housingLen = Math.max(0.8, housingEnd - housingStart);
    const housingMid = (housingStart + housingEnd) * 0.5;

    // Timber launcher housing cradle
    this.addBox(localGroup, 1.3 * s, 0.26 * s, housingLen, 0, 0.13 * s, housingMid, walnut);
    for (const sign of [-1, 1]) {
      this.addBox(localGroup, 0.18 * s, 0.95 * s, housingLen, sign * 0.58 * s, 0.55 * s, housingMid, oak);
    }
    this.addBox(localGroup, 1.32 * s, 0.16 * s, 0.4 * s, 0, 1.05 * s, housingStart + 0.2 * s, brass);

    // Multi-ring brass coil spring anchored at housingStart (stretches along +Z)
    const springCoil = new THREE.Group();
    springCoil.position.set(0, 0.68 * s, housingStart + 0.15 * s);
    const coilRings = 8;
    const baseCoilSpan = Math.max(0.6, housingLen - 0.35 * s);
    const torusGeo = this.trackGeo(new THREE.TorusGeometry(0.28 * s, 0.045 * s, 10, 20));
    for (let i = 0; i < coilRings; i++) {
      const ring = new THREE.Mesh(torusGeo, brass);
      ring.position.z = ((i + 0.5) / coilRings) * baseCoilSpan;
      ring.castShadow = true;
      springCoil.add(ring);
    }
    localGroup.add(springCoil);

    // Sliding iron rod + wide wooden striker ram
    const pistonRam = new THREE.Group();
    const startRamZ = housingStart + baseCoilSpan * 0.35;
    pistonRam.position.set(0, 0.68 * s, startRamZ);
    const rod = this.addCyl(
      pistonRam,
      0.11 * s,
      0.11 * s,
      baseCoilSpan * 0.85,
      12,
      0,
      0,
      -baseCoilSpan * 0.4,
      iron
    );
    rod.rotation.x = Math.PI * 0.5;
    this.addBox(pistonRam, 1.55 * s, 0.85 * s, 0.38 * s, 0, 0, 0, oak);
    this.addBox(pistonRam, 1.62 * s, 0.9 * s, 0.12 * s, 0, 0, 0.18 * s, brass);
    localGroup.add(pistonRam);

    return {
      id: state.id,
      localGroup,
      buttonCap,
      springCoil,
      pistonRam,
      springStartZ: startRamZ,
      springEndZ: -(state.impactOffset + 0.18 * s),
    };
  }

  private buildWreckingBall(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const iron = this.getMat(MAT_COLORS.iron, 0.44, 0.62);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);

    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    const gantryZ = -(state.impactOffset + 0.6 * s);
    const gantryH = 9.5 * s;
    const legSpreadX = 2.6 * s;
    const legSpreadZ = 2.0 * s;

    // Tall matte-steel A-frame crane gantry
    const topPos = new THREE.Vector3(0, gantryH, gantryZ);
    const up = new THREE.Vector3(0, 1, 0);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const foot = new THREE.Vector3(sx * legSpreadX, 0, gantryZ + sz * legSpreadZ);
      this.addBox(localGroup, 0.75 * s, 0.35 * s, 0.75 * s, foot.x, 0.175 * s, foot.z, walnut);

      const dir = new THREE.Vector3().subVectors(topPos, foot);
      const len = dir.length();
      const legMesh = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, len, 8)),
        iron
      );
      legMesh.position.copy(foot).add(topPos).multiplyScalar(0.5);
      legMesh.quaternion.setFromUnitVectors(up, dir.normalize());
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      localGroup.add(legMesh);
    }

    // Overhead axle beam
    this.addBox(localGroup, 1.8 * s, 0.45 * s, 1.2 * s, 0, gantryH, gantryZ, iron);
    this.addCyl(localGroup, 0.22 * s, 0.22 * s, 1.9 * s, 12, 0, gantryH, gantryZ, brass).rotation.z =
      Math.PI * 0.5;

    // Pendulum cable + heavy dark-iron wrecking ball sphere
    const cableLen = 6.2 * s;
    const pendulumPivot = new THREE.Group();
    pendulumPivot.position.set(0, gantryH, gantryZ);
    this.addCyl(pendulumPivot, 0.06 * s, 0.06 * s, cableLen, 8, 0, -cableLen * 0.5, 0, brass);
    const ballMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.15 * s, 20, 16)),
      iron
    );
    ballMesh.position.set(0, -cableLen, 0);
    ballMesh.castShadow = true;
    ballMesh.receiveShadow = true;
    pendulumPivot.add(ballMesh);
    localGroup.add(pendulumPivot);

    return {
      id: state.id,
      localGroup,
      leverArm,
      pendulumPivot,
    };
  }

  private buildCatapultBoulder(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const oak = this.getMat(MAT_COLORS.oak, 0.62, 0.04);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const limestone = this.getMat(MAT_COLORS.limestone, 0.74, 0.03);

    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    const catZ = -(state.triggerOffset - 1.5 * s);
    const chassis = new THREE.Group();
    chassis.position.set(0, 0, catZ);

    // Wheeled wooden siege frame
    this.addBox(chassis, 1.9 * s, 0.24 * s, 2.8 * s, 0, 0.45 * s, 0, walnut);
    for (const sx of [-1.05 * s, 1.05 * s]) {
      for (const sz of [-1.0 * s, 1.0 * s]) {
        const wheel = this.addCyl(chassis, 0.42 * s, 0.42 * s, 0.18 * s, 14, sx, 0.42 * s, sz, oak);
        wheel.rotation.z = Math.PI * 0.5;
      }
      this.addBox(chassis, 0.2 * s, 1.3 * s, 0.25 * s, sx * 0.75, 1.15 * s, 0.4 * s, oak);
    }
    // Crossbar stop
    this.addBox(chassis, 1.8 * s, 0.25 * s, 0.25 * s, 0, 1.7 * s, 0.4 * s, brass);

    // Pivoted throwing arm with wooden bucket (negative X = cocked back toward -Z)
    const catapultArm = new THREE.Group();
    catapultArm.position.set(0, 0.65 * s, 0.55 * s);
    this.addBox(catapultArm, 0.22 * s, 1.85 * s, 0.2 * s, 0, 0.92 * s, 0, oak);
    this.addBox(catapultArm, 0.78 * s, 0.22 * s, 0.78 * s, 0, 1.9 * s, 0, walnut);
    chassis.add(catapultArm);
    localGroup.add(chassis);

    // World-space carved limestone boulder driven directly by state.projectilePosition
    const boulderMesh = new THREE.Mesh(
      this.trackGeo(new THREE.DodecahedronGeometry(0.68 * s, 1)),
      limestone
    );
    boulderMesh.castShadow = true;
    boulderMesh.receiveShadow = true;

    return {
      id: state.id,
      localGroup,
      leverArm,
      catapultArm,
      boulderMesh,
    };
  }

  private buildBatteringRam(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const oak = this.getMat(MAT_COLORS.oak, 0.62, 0.04);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const iron = this.getMat(MAT_COLORS.iron, 0.44, 0.62);

    const railStartZ = -(state.triggerOffset - 0.5 * s);
    const railEndZ = -(state.impactOffset - 0.1 * s);
    const railLen = Math.max(1.2, railEndZ - railStartZ);
    const railMidZ = (railStartZ + railEndZ) * 0.5;

    // Dual gently sloped timber guide rails
    for (const sx of [-0.72 * s, 0.72 * s]) {
      const rail = this.addBox(localGroup, 0.18 * s, 0.18 * s, railLen, sx, 0.14 * s, railMidZ, walnut);
      rail.rotation.x = 0.03;
    }

    // Flip-down wheel chock at -triggerOffset
    const ramChock = new THREE.Group();
    ramChock.position.set(0, 0.12 * s, -state.triggerOffset + 0.15 * s);
    this.addBox(ramChock, 1.3 * s, 0.42 * s, 0.16 * s, 0, 0.21 * s, 0, brass);
    localGroup.add(ramChock);

    // 4-wheeled siege cart + bronze-capped battering ram log
    const ramCart = new THREE.Group();
    const ramStartZ = railStartZ + 1.4 * s;
    const ramEndZ = -(state.impactOffset + 1.55 * s);
    ramCart.position.set(0, 0.18 * s, ramStartZ);

    this.addBox(ramCart, 1.55 * s, 0.22 * s, 2.3 * s, 0, 0.42 * s, 0, walnut);
    const ramWheels: THREE.Object3D[] = [];
    for (const sx of [-0.88 * s, 0.88 * s]) {
      for (const sz of [-0.78 * s, 0.78 * s]) {
        const w = this.addCyl(ramCart, 0.34 * s, 0.34 * s, 0.16 * s, 14, sx, 0.34 * s, sz, iron);
        w.rotation.z = Math.PI * 0.5;
        ramWheels.push(w);
      }
      this.addBox(ramCart, 0.14 * s, 0.9 * s, 0.18 * s, sx * 0.68, 0.92 * s, 0, oak);
    }

    // Heavy timber log + bronze ram head pointing along +Z
    const log = this.addCyl(ramCart, 0.3 * s, 0.34 * s, 3.1 * s, 14, 0, 1.05 * s, 0.1 * s, oak);
    log.rotation.x = Math.PI * 0.5;
    const tip = this.addCyl(ramCart, 0.42 * s, 0.33 * s, 0.48 * s, 14, 0, 1.05 * s, 1.65 * s, brass);
    tip.rotation.x = Math.PI * 0.5;

    localGroup.add(ramCart);

    return {
      id: state.id,
      localGroup,
      ramCart,
      ramWheels,
      ramStartZ,
      ramEndZ,
      ramChock,
    };
  }

  private buildDropWeightPulley(
    localGroup: THREE.Group,
    state: MechanismRenderState,
    s: number
  ): MechanismRig {
    const oak = this.getMat(MAT_COLORS.oak, 0.62, 0.04);
    const walnut = this.getMat(MAT_COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(MAT_COLORS.brass, 0.34, 0.72);
    const iron = this.getMat(MAT_COLORS.iron, 0.44, 0.62);
    const ropeMat = this.getMat(MAT_COLORS.rope, 0.85, 0.02);

    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    const frameZ = -(state.impactOffset + 1.05 * s);
    const frameH = 8.4 * s;
    const postX = 1.45 * s;

    // Tall wooden gallows frame beside -impactOffset
    for (const sign of [-1, 1]) {
      this.addBox(localGroup, 0.55 * s, 0.28 * s, 0.8 * s, sign * postX, 0.14 * s, frameZ, walnut);
      this.addBox(localGroup, 0.28 * s, frameH, 0.28 * s, sign * postX, frameH * 0.5, frameZ, oak);
    }
    this.addBox(localGroup, postX * 2.4, 0.36 * s, 0.42 * s, 0, frameH, frameZ, walnut);

    // Rotating brass pulley wheel at top
    const pulleyWheel = this.addCyl(
      localGroup,
      0.55 * s,
      0.55 * s,
      0.2 * s,
      18,
      0,
      frameH - 0.38 * s,
      frameZ,
      brass
    );
    pulleyWheel.rotation.z = Math.PI * 0.5;

    const pulleyTopY = frameH - 0.38 * s;
    const weightStartY = frameH - 1.5 * s;
    const weightEndY = 1.25 * s;

    // Vertical rope (unit height 1 cylinder scaled between pulley and weight)
    const dropRope = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 1.0, 8)),
      ropeMat
    );
    dropRope.castShadow = true;
    localGroup.add(dropRope);

    // Heavy iron/brass counterweight block
    const dropWeight = new THREE.Group();
    dropWeight.position.set(0, weightStartY, frameZ);
    this.addBox(dropWeight, 1.2 * s, 1.05 * s, 1.1 * s, 0, 0, 0, iron);
    this.addBox(dropWeight, 1.28 * s, 0.2 * s, 1.18 * s, 0, 0.35 * s, 0, brass);
    localGroup.add(dropWeight);

    // Hinged seesaw kicker beam: weight slams -Z tail down, +Z brass head snaps up into monument
    const kickerBeam = new THREE.Group();
    kickerBeam.position.set(0, 0.55 * s, frameZ + 0.45 * s);
    this.addBox(kickerBeam, 0.65 * s, 0.22 * s, 1.95 * s, 0, 0, 0.08 * s, oak);
    this.addBox(kickerBeam, 0.72 * s, 0.34 * s, 0.24 * s, 0, 0.05 * s, 0.98 * s, brass);
    localGroup.add(kickerBeam);

    return {
      id: state.id,
      localGroup,
      leverArm,
      pulleyWheel,
      dropWeight,
      dropRope,
      kickerBeam,
      pulleyTopY,
      weightStartY,
      weightEndY,
    };
  }

  private syncRig(rig: MechanismRig, state: MechanismRenderState): void {
    const span = Math.max(0.9, state.triggerOffset - state.impactOffset);
    const s = Math.min(state.scale, Math.max(0.42, span / 2.0));
    const p = state.progress;
    const post = state.postImpact;

    if (rig.buttonCap) {
      rig.buttonCap.position.y = (0.28 - 0.11 * state.buttonPress) * s;
    }
    if (rig.leverArm) {
      rig.leverArm.rotation.x = state.buttonPress * 1.15;
    }

    switch (state.mechanism) {
      case 'button_hammer': {
        if (rig.hammerArm) {
          if (state.phase === 'armed') {
            rig.hammerArm.rotation.x = -1.25;
          } else if (state.phase === 'acting') {
            const ease = p * p;
            rig.hammerArm.rotation.x = -1.25 * (1 - ease);
          } else {
            const recoil =
              post < 1.2 ? -0.2 * Math.sin(post * 9.0) * Math.exp(-post * 4.2) : 0;
            rig.hammerArm.rotation.x = Math.min(0, recoil);
          }
        }
        break;
      }

      case 'spring_piston': {
        const startZ = rig.springStartZ ?? -state.triggerOffset;
        const endZ = rig.springEndZ ?? -state.impactOffset;
        let t = 0;
        if (state.phase === 'acting') {
          t = 1 - Math.pow(1 - p, 2);
        } else if (state.phase === 'impacted') {
          const bounce = post < 0.8 ? 0.1 * Math.exp(-post * 5.5) * Math.sin(post * 14) : 0;
          t = Math.max(0.78, 0.94 - bounce);
        }
        const curZ = startZ + (endZ - startZ) * t;
        if (rig.pistonRam) {
          rig.pistonRam.position.z = curZ;
        }
        if (rig.springCoil) {
          rig.springCoil.scale.z = 0.28 + 0.72 * t;
        }
        break;
      }

      case 'wrecking_ball': {
        if (rig.pendulumPivot) {
          if (state.phase === 'armed') {
            rig.pendulumPivot.rotation.x = 0.95;
          } else if (state.phase === 'acting') {
            const swing = 1 - Math.cos(p * Math.PI * 0.5);
            rig.pendulumPivot.rotation.x = 0.95 - 1.03 * swing;
          } else {
            const damp =
              post < 2.2 ? -0.18 * Math.sin(post * 4.6) * Math.exp(-post * 1.9) : 0;
            rig.pendulumPivot.rotation.x = -0.04 + damp;
          }
        }
        break;
      }

      case 'catapult_boulder': {
        if (rig.catapultArm) {
          if (state.phase === 'armed') {
            rig.catapultArm.rotation.x = -1.26;
          } else if (state.phase === 'acting') {
            const whip = Math.min(1, p / 0.34);
            const ease = 1 - Math.pow(1 - whip, 3);
            const vib = p > 0.34 ? Math.sin((p - 0.34) * 28) * 0.05 * Math.exp(-(p - 0.34) * 5) : 0;
            rig.catapultArm.rotation.x = -1.26 + 1.62 * ease + vib;
          } else {
            rig.catapultArm.rotation.x = 0.36;
          }
        }
        if (rig.boulderMesh) {
          if (state.projectilePosition) {
            rig.boulderMesh.position.set(
              state.projectilePosition[0],
              state.projectilePosition[1],
              state.projectilePosition[2]
            );
          } else {
            rig.boulderMesh.position.set(
              state.origin[0] - Math.sin(state.directionYaw) * (state.triggerOffset - 1.2 * s),
              state.origin[1] + 1.45 * s,
              state.origin[2] - Math.cos(state.directionYaw) * (state.triggerOffset - 1.2 * s)
            );
          }
          rig.boulderMesh.rotation.set(state.projectileSpin ?? 0, state.directionYaw, 0);
        }
        break;
      }

      case 'battering_ram': {
        if (rig.ramChock) {
          rig.ramChock.rotation.x = state.buttonPress * 1.45;
        }
        const startZ = rig.ramStartZ ?? -state.triggerOffset;
        const endZ = rig.ramEndZ ?? -state.impactOffset;
        let t = 0;
        if (state.phase === 'acting') {
          t = p * p;
        } else if (state.phase === 'impacted') {
          const rebound = post < 1.2 ? 0.16 * (1 - Math.exp(-post * 4)) : 0.16;
          t = 1 - rebound;
        }
        if (rig.ramCart) {
          rig.ramCart.position.z = startZ + (endZ - startZ) * t;
        }
        if (rig.ramWheels) {
          const wheelAngle = (t * Math.abs(endZ - startZ)) / Math.max(0.15, 0.34 * s);
          for (const w of rig.ramWheels) {
            w.rotation.x = wheelAngle;
          }
        }
        break;
      }

      case 'drop_weight_pulley': {
        const startY = rig.weightStartY ?? 6.5 * s;
        const endY = rig.weightEndY ?? 1.25 * s;
        const topY = rig.pulleyTopY ?? 8.0 * s;

        let dropT = 0;
        let kickT = 0;
        if (state.phase === 'acting') {
          dropT = Math.min(1, p / 0.82);
          dropT = dropT * dropT;
          kickT = p > 0.82 ? (p - 0.82) / 0.18 : 0;
        } else if (state.phase === 'impacted') {
          dropT = 1;
          kickT = Math.max(0.45, 1 - Math.min(1, post * 0.8) * 0.55);
        }

        const wy = startY + (endY - startY) * dropT;
        if (rig.dropWeight) {
          rig.dropWeight.position.y = wy;
        }
        if (rig.dropRope) {
          const ropeLen = Math.max(0.2, topY - wy);
          rig.dropRope.scale.y = ropeLen;
          rig.dropRope.position.y = wy + ropeLen * 0.5;
          rig.dropRope.position.z = -(state.impactOffset + 1.05 * s);
        }
        if (rig.pulleyWheel) {
          rig.pulleyWheel.rotation.x = dropT * 6.5;
        }
        if (rig.kickerBeam) {
          rig.kickerBeam.rotation.x = -kickT * 0.62;
        }
        break;
      }
    }
  }
}
