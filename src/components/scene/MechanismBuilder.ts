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
  frameZ?: number;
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

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Builds and animates the 6 Rube Goldberg collapse mechanisms calibrated to
 * each monument's exact solid `impactLocalPos` ([ix, iy, iz]) so every striker
 * penetrates +0.32m into a real monument block at `progress === 1.0`.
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

  private addLinkageConduit(
    parent: THREE.Object3D,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    y: number,
    radius: number,
    mat: THREE.Material
  ): void {
    const p1 = new THREE.Vector3(x1, y, z1);
    const p2 = new THREE.Vector3(x2, y, z2);
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    if (len < 0.05) return;
    const mesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(radius, radius, len, 8)),
      mat
    );
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  private createRig(state: MechanismRenderState): MechanismRig {
    const localGroup = new THREE.Group();
    localGroup.name = `Mech_${state.mechanism}_${state.id}`;
    localGroup.position.set(state.origin[0], state.origin[1], state.origin[2]);
    localGroup.rotation.y = state.directionYaw;

    const span = Math.max(0.9, state.triggerOffset - state.impactOffset);
    const s = Math.min(state.scale, Math.max(0.45, span / 1.9));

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

    const [ix, iy, iz] = state.impactLocalPos;
    const buttonCap = this.buildTriggerButtonPad(localGroup, -state.triggerOffset, s);

    const targetZ = iz + 0.32 * s;
    const armLen = Math.min(2.6 * s, Math.max(1.1 * s, (state.triggerOffset + iz) * 0.55));
    const gantryZ = targetZ - armLen;
    const pivotY = Math.max(0.75 * s, iy);

    // Angled brass linkage conduit from trigger pad (0, -triggerOffset) to gantry base (ix, gantryZ)
    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset,
      ix,
      gantryZ,
      0.06 * s,
      0.055 * s,
      brass
    );

    // A-Frame wooden gantry straddling x = ix
    const legHalfX = 0.92 * s;
    for (const sign of [-1, 1]) {
      this.addBox(
        localGroup,
        0.24 * s,
        0.16 * s,
        1.25 * s,
        ix + sign * legHalfX,
        0.08 * s,
        gantryZ,
        walnut
      );
      const leg = this.addBox(
        localGroup,
        0.18 * s,
        pivotY + 0.35 * s,
        0.2 * s,
        ix + sign * legHalfX,
        pivotY * 0.5,
        gantryZ,
        oak
      );
      leg.rotation.z = sign * 0.1;
    }
    this.addCyl(
      localGroup,
      0.1 * s,
      0.1 * s,
      legHalfX * 2.1,
      12,
      ix,
      pivotY,
      gantryZ,
      iron
    ).rotation.z = Math.PI * 0.5;

    // Pivoted wooden mallet (at theta=0, head center is at (ix, pivotY, targetZ) = (ix, iy, iz + 0.32*s))
    const hammerArm = new THREE.Group();
    hammerArm.position.set(ix, pivotY, gantryZ);
    this.addBox(hammerArm, 0.2 * s, 0.2 * s, armLen, 0, 0, armLen * 0.5, oak);
    const head = this.addCyl(
      hammerArm,
      0.46 * s,
      0.46 * s,
      1.18 * s,
      16,
      0,
      0,
      armLen,
      walnut
    );
    head.rotation.z = Math.PI * 0.5;
    for (const bx of [-0.48 * s, 0.48 * s]) {
      const band = this.addCyl(
        hammerArm,
        0.48 * s,
        0.48 * s,
        0.15 * s,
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

    const [ix, iy, iz] = state.impactLocalPos;
    const buttonCap = this.buildTriggerButtonPad(localGroup, -state.triggerOffset, s);

    const targetFaceZ = iz + 0.32 * s;
    const housingStart = -(state.triggerOffset - 0.65 * s);
    const housingEnd = targetFaceZ - 0.52 * s;
    const housingLen = Math.max(1.2 * s, housingEnd - housingStart);
    const housingMid = (housingStart + housingEnd) * 0.5;
    const centerlineY = Math.max(0.45 * s, iy);

    // Angled brass trigger conduit to housing rear
    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset,
      ix,
      housingStart,
      0.06 * s,
      0.05 * s,
      brass
    );

    // Timber launcher housing cradle aligned at x = ix, centerlineY = iy
    const cradleBaseY = Math.max(0.12 * s, centerlineY - 0.46 * s);
    if (cradleBaseY > 0.16 * s) {
      for (const lz of [housingStart + 0.35 * s, housingEnd - 0.35 * s]) {
        this.addBox(localGroup, 1.15 * s, cradleBaseY, 0.32 * s, ix, cradleBaseY * 0.5, lz, walnut);
      }
    }
    this.addBox(localGroup, 1.25 * s, 0.24 * s, housingLen, ix, cradleBaseY, housingMid, walnut);
    for (const sign of [-1, 1]) {
      this.addBox(
        localGroup,
        0.16 * s,
        0.82 * s,
        housingLen,
        ix + sign * 0.54 * s,
        centerlineY,
        housingMid,
        oak
      );
    }
    this.addBox(
      localGroup,
      1.28 * s,
      0.16 * s,
      0.4 * s,
      ix,
      centerlineY + 0.42 * s,
      housingStart + 0.2 * s,
      brass
    );

    // Multi-ring brass coil spring anchored at housingStart
    const springCoil = new THREE.Group();
    springCoil.position.set(ix, centerlineY, housingStart + 0.15 * s);
    const coilRings = 8;
    const baseCoilSpan = Math.max(0.7 * s, housingLen - 0.25 * s);
    const torusGeo = this.trackGeo(new THREE.TorusGeometry(0.26 * s, 0.042 * s, 10, 20));
    for (let i = 0; i < coilRings; i++) {
      const ring = new THREE.Mesh(torusGeo, brass);
      ring.position.z = ((i + 0.5) / coilRings) * baseCoilSpan;
      ring.castShadow = true;
      springCoil.add(ring);
    }
    localGroup.add(springCoil);

    // Sliding iron rod + wide striker ram (front brass face sits at z = +0.24*s in pistonRam)
    const pistonRam = new THREE.Group();
    const startRamZ = housingStart + baseCoilSpan * 0.35;
    const endRamZ = targetFaceZ - 0.24 * s;
    pistonRam.position.set(ix, centerlineY, startRamZ);
    const rod = this.addCyl(
      pistonRam,
      0.11 * s,
      0.11 * s,
      baseCoilSpan * 0.85,
      12,
      0,
      0,
      -baseCoilSpan * 0.42,
      iron
    );
    rod.rotation.x = Math.PI * 0.5;
    this.addBox(pistonRam, 1.48 * s, 0.82 * s, 0.36 * s, 0, 0, 0, oak);
    this.addBox(pistonRam, 1.54 * s, 0.86 * s, 0.12 * s, 0, 0, 0.18 * s, brass);
    localGroup.add(pistonRam);

    return {
      id: state.id,
      localGroup,
      buttonCap,
      springCoil,
      pistonRam,
      springStartZ: startRamZ,
      springEndZ: endRamZ,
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

    const [ix, iy, iz] = state.impactLocalPos;
    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    // Swing slightly past vertical (theta = -0.10 rad) at impact so ball surges into (ix, iy, iz + 0.32*s)
    const impactTheta = -0.1;
    const gantryH = Math.max(iy + 5.5 * s, 9.2 * s);
    const cableLen = (gantryH - iy) / Math.cos(impactTheta);
    const targetZ = iz + 0.32 * s;
    const pivotZ = targetZ + cableLen * Math.sin(impactTheta); // sin(-0.1) is negative, so pivotZ = targetZ - L*sin(0.1)

    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset,
      ix,
      pivotZ,
      0.06 * s,
      0.045 * s,
      brass
    );

    const legSpreadX = 2.5 * s;
    const legSpreadZ = 1.9 * s;
    const topPos = new THREE.Vector3(ix, gantryH, pivotZ);
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const foot = new THREE.Vector3(ix + sx * legSpreadX, 0, pivotZ + sz * legSpreadZ);
      this.addBox(localGroup, 0.72 * s, 0.34 * s, 0.72 * s, foot.x, 0.17 * s, foot.z, walnut);

      const dir = new THREE.Vector3().subVectors(topPos, foot);
      const len = dir.length();
      const legMesh = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, len, 8)),
        iron
      );
      legMesh.position.copy(foot).add(topPos).multiplyScalar(0.5);
      legMesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      localGroup.add(legMesh);
    }

    this.addBox(localGroup, 1.8 * s, 0.44 * s, 1.15 * s, ix, gantryH, pivotZ, iron);
    this.addCyl(
      localGroup,
      0.22 * s,
      0.22 * s,
      1.9 * s,
      12,
      ix,
      gantryH,
      pivotZ,
      brass
    ).rotation.z = Math.PI * 0.5;

    const pendulumPivot = new THREE.Group();
    pendulumPivot.position.set(ix, gantryH, pivotZ);
    this.addCyl(pendulumPivot, 0.06 * s, 0.06 * s, cableLen, 8, 0, -cableLen * 0.5, 0, brass);
    const ballMesh = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.1 * s, 20, 16)),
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

    const [ix] = state.impactLocalPos;
    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    const catZ = -(state.triggerOffset - 1.5 * s);
    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset,
      ix,
      catZ,
      0.06 * s,
      0.045 * s,
      brass
    );

    const chassis = new THREE.Group();
    chassis.position.set(ix, 0, catZ);

    this.addBox(chassis, 1.9 * s, 0.24 * s, 2.8 * s, 0, 0.45 * s, 0, walnut);
    for (const sx of [-1.05 * s, 1.05 * s]) {
      for (const sz of [-1.0 * s, 1.0 * s]) {
        const wheel = this.addCyl(chassis, 0.42 * s, 0.42 * s, 0.18 * s, 14, sx, 0.42 * s, sz, oak);
        wheel.rotation.z = Math.PI * 0.5;
      }
      this.addBox(chassis, 0.2 * s, 1.3 * s, 0.25 * s, sx * 0.75, 1.15 * s, 0.4 * s, oak);
    }
    this.addBox(chassis, 1.8 * s, 0.25 * s, 0.25 * s, 0, 1.7 * s, 0.4 * s, brass);

    const catapultArm = new THREE.Group();
    catapultArm.position.set(0, 0.65 * s, 0.55 * s);
    this.addBox(catapultArm, 0.22 * s, 1.85 * s, 0.2 * s, 0, 0.92 * s, 0, oak);
    this.addBox(catapultArm, 0.78 * s, 0.22 * s, 0.78 * s, 0, 1.9 * s, 0, walnut);
    chassis.add(catapultArm);
    localGroup.add(chassis);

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

    const [ix, iy, iz] = state.impactLocalPos;
    const targetNoseZ = iz + 0.32 * s;
    const railStartZ = -(state.triggerOffset - 0.55 * s);
    const railEndZ = targetNoseZ - 0.1 * s;
    const railLen = Math.max(1.4 * s, railEndZ - railStartZ);
    const railMidZ = (railStartZ + railEndZ) * 0.5;

    // Angled linkage from trigger chock at (0, -triggerOffset) to rail start (ix, railStartZ)
    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset + 0.15 * s,
      ix,
      railStartZ,
      0.08 * s,
      0.05 * s,
      brass
    );

    for (const sx of [-0.72 * s, 0.72 * s]) {
      this.addBox(localGroup, 0.18 * s, 0.18 * s, railLen, ix + sx, 0.12 * s, railMidZ, walnut);
    }

    const ramChock = new THREE.Group();
    ramChock.position.set(0, 0.12 * s, -state.triggerOffset + 0.15 * s);
    this.addBox(ramChock, 1.3 * s, 0.42 * s, 0.16 * s, 0, 0.21 * s, 0, brass);
    localGroup.add(ramChock);

    // Cart + log aligned at x = ix, log center at y = iy (ram nose tip at local z = +1.89*s)
    const ramCart = new THREE.Group();
    const ramStartZ = railStartZ + 1.35 * s;
    const ramEndZ = targetNoseZ - 1.89 * s;
    ramCart.position.set(ix, 0.18 * s, ramStartZ);

    const logLocalY = Math.max(0.75 * s, iy - 0.18 * s);
    this.addBox(ramCart, 1.55 * s, 0.22 * s, 2.3 * s, 0, 0.42 * s, 0, walnut);
    const ramWheels: THREE.Object3D[] = [];
    for (const sx of [-0.88 * s, 0.88 * s]) {
      for (const sz of [-0.78 * s, 0.78 * s]) {
        const w = this.addCyl(ramCart, 0.34 * s, 0.34 * s, 0.16 * s, 14, sx, 0.34 * s, sz, iron);
        w.rotation.z = Math.PI * 0.5;
        ramWheels.push(w);
      }
      const postH = Math.max(0.6 * s, logLocalY - 0.35 * s);
      this.addBox(ramCart, 0.14 * s, postH, 0.18 * s, sx * 0.68, 0.45 * s + postH * 0.5, 0, oak);
    }

    const log = this.addCyl(ramCart, 0.3 * s, 0.34 * s, 3.1 * s, 14, 0, logLocalY, 0.1 * s, oak);
    log.rotation.x = Math.PI * 0.5;
    const tip = this.addCyl(ramCart, 0.42 * s, 0.33 * s, 0.48 * s, 14, 0, logLocalY, 1.65 * s, brass);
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

    const [ix, iy, iz] = state.impactLocalPos;
    const leverArm = this.buildTriggerLever(localGroup, -state.triggerOffset, s);

    // Calibrate kicker beam so at kickT=1 (rotation.x=0), brass head hits (ix, iy, iz + 0.32*s)
    const targetZ = iz + 0.32 * s;
    const headLen = 1.25 * s;
    const pivotZ = targetZ - headLen;
    const frameZ = pivotZ - 0.68 * s;
    const pivotY = Math.max(0.75 * s, iy);
    const frameH = Math.max(pivotY + 6.5 * s, 8.4 * s);
    const postX = 1.42 * s;

    // Angled linkage from ground trip-lever at (0, -triggerOffset) to gallows frame (ix, frameZ)
    this.addLinkageConduit(
      localGroup,
      0,
      -state.triggerOffset,
      ix,
      frameZ,
      0.06 * s,
      0.045 * s,
      brass
    );

    // Tall wooden gallows frame aligned at x = ix
    for (const sign of [-1, 1]) {
      this.addBox(
        localGroup,
        0.55 * s,
        0.28 * s,
        0.8 * s,
        ix + sign * postX,
        0.14 * s,
        frameZ,
        walnut
      );
      this.addBox(
        localGroup,
        0.28 * s,
        frameH,
        0.28 * s,
        ix + sign * postX,
        frameH * 0.5,
        frameZ,
        oak
      );
    }
    this.addBox(localGroup, postX * 2.4, 0.36 * s, 0.42 * s, ix, frameH, frameZ, walnut);

    // Kicker beam fulcrum post at (ix, pivotY, pivotZ)
    this.addBox(localGroup, 0.42 * s, pivotY, 0.42 * s, ix, pivotY * 0.5, pivotZ, walnut);

    const pulleyTopY = frameH - 0.38 * s;
    const pulleyWheel = this.addCyl(
      localGroup,
      0.55 * s,
      0.55 * s,
      0.2 * s,
      18,
      ix,
      pulleyTopY,
      frameZ,
      brass
    );
    pulleyWheel.rotation.z = Math.PI * 0.5;

    const weightStartY = frameH - 1.5 * s;
    const weightEndY = pivotY + 0.58 * s;

    const dropRope = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 1.0, 8)),
      ropeMat
    );
    dropRope.position.x = ix;
    dropRope.castShadow = true;
    localGroup.add(dropRope);

    const dropWeight = new THREE.Group();
    dropWeight.position.set(ix, weightStartY, frameZ);
    this.addBox(dropWeight, 1.18 * s, 1.02 * s, 1.08 * s, 0, 0, 0, iron);
    this.addBox(dropWeight, 1.26 * s, 0.2 * s, 1.16 * s, 0, 0.35 * s, 0, brass);
    localGroup.add(dropWeight);

    // Hinged seesaw kicker beam: tail at -0.68*s under weight, brass head at +headLen hits (ix, iy, targetZ)
    const kickerBeam = new THREE.Group();
    kickerBeam.position.set(ix, pivotY, pivotZ);
    const totalLen = headLen + 0.88 * s;
    const midOffset = (headLen - 0.88 * s) * 0.5;
    this.addBox(kickerBeam, 0.62 * s, 0.22 * s, totalLen, 0, 0, midOffset, oak);
    this.addBox(kickerBeam, 0.72 * s, 0.36 * s, 0.28 * s, 0, 0, headLen - 0.14 * s, brass);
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
      frameZ,
    };
  }

  private syncRig(rig: MechanismRig, state: MechanismRenderState): void {
    const span = Math.max(0.9, state.triggerOffset - state.impactOffset);
    const s = Math.min(state.scale, Math.max(0.45, span / 1.9));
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
            rig.pendulumPivot.rotation.x = 0.92;
          } else if (state.phase === 'acting') {
            const swing = 1 - Math.cos(p * Math.PI * 0.5);
            rig.pendulumPivot.rotation.x = 0.92 - 1.02 * swing;
          } else {
            const damp =
              post < 2.2 ? -0.18 * Math.sin(post * 4.6) * Math.exp(-post * 1.9) : 0;
            rig.pendulumPivot.rotation.x = -0.1 + damp;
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
            const [ix] = state.impactLocalPos;
            const fx = Math.sin(state.directionYaw);
            const fz = Math.cos(state.directionYaw);
            const rx = Math.cos(state.directionYaw);
            const rz = -Math.sin(state.directionYaw);
            const backDist = state.triggerOffset - 1.2 * s;
            rig.boulderMesh.position.set(
              state.origin[0] + rx * ix - fx * backDist,
              state.origin[1] + 1.45 * s,
              state.origin[2] + rz * ix - fz * backDist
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
        const endY = rig.weightEndY ?? 1.5 * s;
        const topY = rig.pulleyTopY ?? 8.0 * s;

        let dropT = 0;
        let kickT = 0;
        if (state.phase === 'acting') {
          dropT = Math.min(1, p / 0.82);
          dropT = dropT * dropT;
          kickT = p > 0.82 ? (p - 0.82) / 0.18 : 0;
        } else if (state.phase === 'impacted') {
          dropT = 1;
          kickT = Math.max(0.55, 1 - Math.min(1, post * 0.8) * 0.45);
        }

        const wy = startY + (endY - startY) * dropT;
        if (rig.dropWeight) {
          rig.dropWeight.position.y = wy;
        }
        if (rig.dropRope) {
          const ropeLen = Math.max(0.2, topY - wy);
          rig.dropRope.scale.y = ropeLen;
          rig.dropRope.position.y = wy + ropeLen * 0.5;
          rig.dropRope.position.z = rig.frameZ ?? -(state.impactOffset + 1.05 * s);
        }
        if (rig.pulleyWheel) {
          rig.pulleyWheel.rotation.x = dropT * 6.5;
        }
        if (rig.kickerBeam) {
          // Cocked down (+0.48) when armed; snaps UP & FORWARD to 0 rad at kickT = 1 hitting (ix, iy, iz + 0.32*s)
          rig.kickerBeam.rotation.x = 0.48 * (1 - kickT);
        }
        break;
      }
    }
  }
}
