import * as THREE from 'three';
import type {
  CartRenderState,
  GimmickSolver,
  HelixRenderState,
  PendulumRenderState,
  XylophoneRenderState,
} from '../../engine/GimmickSolver';
import { mergeStaticMeshesInGroup } from './geometryMerge';

interface XylophoneRig {
  ballGroup: THREE.Group;
  bars: THREE.Mesh[];
  barMats: THREE.MeshStandardMaterial[];
  barBaseY: number[];
  flagPivot: THREE.Group;
}

interface PendulumRig {
  bobPivots: THREE.Group[];
  flagPivot: THREE.Group;
}

interface CartRig {
  cartGroup: THREE.Group;
  wheels: THREE.Mesh[];
  gateArmPivot: THREE.Group;
  pitch: number;
  yaw: number;
}

interface HelixRig {
  ballGroup: THREE.Group;
  flagPivot: THREE.Group;
}

const COLORS = {
  beechwood: 0xd2b48c,
  walnut: 0x6b523e,
  slateSteel: 0x3f4a59,
  chrome: 0xe2e8f0,
  brass: 0xc89e54,
  terracotta: 0xb85244,
  cream: 0xf4efe6,
  darkBand: 0x1e293b,
} as const;

const XYLOPHONE_BAR_PALETTE = [
  0xc86454,
  0xd48454,
  0xd8a856,
  0x89a878,
  0x64969e,
  0x647e9e,
  0x806e9e,
  0xc89e54,
] as const;

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Builds and animates the 4 signature Pitagora Switch contraptions:
 * xylophone_run, pendulum_relay, rolling_cart, and marble_helix.
 */
export class PitagoraBuilder {
  public readonly group = new THREE.Group();

  private readonly xylophones = new Map<string, XylophoneRig>();
  private readonly pendulums = new Map<string, PendulumRig>();
  private readonly carts = new Map<string, CartRig>();
  private readonly helices = new Map<string, HelixRig>();

  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'PitagoraContraptions';
  }

  public build(solver: GimmickSolver): void {
    this.clear();

    for (const xylo of solver.getXylophoneStates()) {
      this.xylophones.set(xylo.id, this.buildXylophone(xylo));
    }
    for (const pend of solver.getPendulumStates()) {
      this.pendulums.set(pend.id, this.buildPendulum(pend));
    }
    for (const cart of solver.getCartStates()) {
      this.carts.set(cart.id, this.buildCart(cart));
    }
    for (const helix of solver.getHelixStates()) {
      this.helices.set(helix.id, this.buildHelix(helix));
    }

    this.sync(solver);
  }

  public sync(solver: GimmickSolver): void {
    for (const state of solver.getXylophoneStates()) {
      const rig = this.xylophones.get(state.id);
      if (rig) this.syncXylophone(rig, state);
    }
    for (const state of solver.getPendulumStates()) {
      const rig = this.pendulums.get(state.id);
      if (rig) this.syncPendulum(rig, state);
    }
    for (const state of solver.getCartStates()) {
      const rig = this.carts.get(state.id);
      if (rig) this.syncCart(rig, state);
    }
    for (const state of solver.getHelixStates()) {
      const rig = this.helices.get(state.id);
      if (rig) this.syncHelix(rig, state);
    }
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.xylophones.clear();
    this.pendulums.clear();
    this.carts.clear();
    this.helices.clear();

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
    roughness = 0.56,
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

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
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
    const mesh = new THREE.Mesh(this.track(new THREE.BoxGeometry(w, h, d)), mat);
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
      this.track(new THREE.CylinderGeometry(rTop, rBot, h, segs)),
      mat
    );
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addStrut(
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    radius: number,
    mat: THREE.Material,
    segs = 8
  ): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = Math.max(0.02, dir.length());
    const mesh = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(radius, radius, len, segs)),
      mat
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private createChromeBall(radius: number): THREE.Group {
    const holder = new THREE.Group();
    const chrome = this.getMat(COLORS.chrome, 0.14, 0.92);
    const bandMat = this.getMat(COLORS.darkBand, 0.38, 0.45);

    const sphere = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(radius, 22, 18)),
      chrome
    );
    sphere.castShadow = true;
    sphere.receiveShadow = true;

    const band = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(radius * 0.99, radius * 0.08, 8, 22)),
      bandMat
    );
    band.rotation.y = Math.PI * 0.5;

    holder.add(sphere, band);
    return holder;
  }

  private createFlagTexture(label: string): THREE.CanvasTexture {
    const w = 256;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#f8f3ea';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#c89e54';
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = '#b85244';
    ctx.fillRect(14, 14, w - 28, 12);

    ctx.fillStyle = '#1e293b';
    ctx.font = '900 44px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || 'ピタゴラ!', w * 0.5, h * 0.58);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return this.track(tex);
  }

  private createPopFlag(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    label: string,
    facingYaw = 0
  ): THREE.Group {
    const walnut = this.getMat(COLORS.walnut, 0.65, 0.06);
    const brass = this.getMat(COLORS.brass, 0.34, 0.72);

    const postBase = new THREE.Group();
    postBase.position.set(x, y, z);
    postBase.rotation.y = facingYaw;
    this.addBox(postBase, 0.38, 0.14, 0.38, 0, 0.07, 0, walnut);
    this.addCyl(postBase, 0.06, 0.08, 0.8, 10, 0, 0.45, 0, brass);

    const flagPivot = new THREE.Group();
    flagPivot.position.set(0, 0.78, 0);
    // Flag pole extends upward +Y; rotation.z = -(PI/2 - flagAngle) pops from horizontal to upright
    this.addCyl(flagPivot, 0.035, 0.035, 1.35, 8, 0, 0.675, 0, brass);

    const tex = this.createFlagTexture(label);
    const signMat = this.track(
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.5,
        metalness: 0.04,
      })
    );
    const sign = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(1.15, 0.58, 0.06)),
      signMat
    );
    sign.position.set(0.58, 1.05, 0);
    sign.castShadow = true;
    flagPivot.add(sign);

    postBase.add(flagPivot);
    parent.add(postBase);
    return flagPivot;
  }

  // ---------------------------------------------------------------------------
  // 1. Xylophone Run
  // ---------------------------------------------------------------------------
  private buildXylophone(state: XylophoneRenderState): XylophoneRig {
    const beech = this.getMat(COLORS.beechwood, 0.62, 0.04);
    const walnut = this.getMat(COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(COLORS.brass, 0.34, 0.72);

    const holder = new THREE.Group();
    holder.name = `Xylophone_${state.id}`;

    const start = new THREE.Vector3(...state.origin);
    const end = new THREE.Vector3(...state.endPosition);
    const delta = new THREE.Vector3().subVectors(end, start);
    const horizDist = Math.max(0.5, Math.hypot(delta.x, delta.z));
    const slopeLen = Math.max(0.5, delta.length());
    const pitch = Math.atan2(start.y - end.y, horizDist);
    const yaw = state.directionYaw;

    const frame = new THREE.Group();
    frame.position.copy(start);
    frame.rotation.order = 'YXZ';
    frame.rotation.y = yaw;
    frame.rotation.x = pitch;

    // Inclined beechwood rail bed + side trim rails
    this.addBox(frame, 0.96, 0.12, slopeLen + 0.3, 0, -0.08, slopeLen * 0.5, walnut);
    for (const sx of [-0.44, 0.44]) {
      this.addBox(frame, 0.09, 0.22, slopeLen + 0.3, sx, 0.04, slopeLen * 0.5, beech);
    }

    // Support posts down to y=0 along the chute
    for (const u of [0.1, 0.5, 0.9]) {
      const wx = start.x + delta.x * u;
      const wy = start.y + delta.y * u;
      const wz = start.z + delta.z * u;
      if (wy > 0.16) {
        this.addBox(holder, 0.72, wy - 0.06, 0.28, wx, (wy - 0.06) * 0.5, wz, walnut);
      }
    }

    // 8 musical xylophone tone bars along the slope at u = 0.12 + i * 0.105
    const bars: THREE.Mesh[] = [];
    const barMats: THREE.MeshStandardMaterial[] = [];
    const barBaseY: number[] = [];

    for (let i = 0; i < 8; i++) {
      const u = 0.12 + i * 0.105;
      const barW = 1.24 - i * 0.045;
      const barZ = u * slopeLen;
      const barY = -0.01;
      const barColor = XYLOPHONE_BAR_PALETTE[i % XYLOPHONE_BAR_PALETTE.length];
      const barMat = this.track(
        new THREE.MeshStandardMaterial({
          color: barColor,
          roughness: 0.46,
          metalness: 0.12,
          emissive: COLORS.brass,
          emissiveIntensity: 0,
        })
      );
      const bar = this.addBox(frame, barW, 0.08, 0.26, 0, barY, barZ, barMat);
      // Small brass pin caps
      for (const sx of [-barW * 0.36, barW * 0.36]) {
        this.addCyl(frame, 0.025, 0.025, 0.1, 8, sx, barY + 0.01, barZ, brass);
      }
      bars.push(bar);
      barMats.push(barMat);
      barBaseY.push(barY);
    }

    holder.add(frame);

    // Hinged Pitagora flag near endPosition
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const flagPivot = this.createPopFlag(
      holder,
      end.x + rightX * 0.85,
      end.y,
      end.z + rightZ * 0.85,
      state.flagLabel,
      yaw + Math.PI * 0.2
    );

    const ballGroup = this.createChromeBall(state.ballRadius);
    holder.add(ballGroup);

    const merged = mergeStaticMeshesInGroup(
      holder,
      new Set<THREE.Object3D>([ballGroup, flagPivot, ...bars])
    );
    this.disposables.push(...merged);

    this.group.add(holder);

    return {
      ballGroup,
      bars,
      barMats,
      barBaseY,
      flagPivot,
    };
  }

  private syncXylophone(rig: XylophoneRig, state: XylophoneRenderState): void {
    rig.ballGroup.visible = state.active;
    rig.ballGroup.position.set(
      state.ballPosition[0],
      state.ballPosition[1],
      state.ballPosition[2]
    );
    rig.ballGroup.rotation.set(state.rotationX, 0, state.rotationZ);

    for (let i = 0; i < rig.bars.length; i++) {
      const bounce = state.barBounce[i] ?? 0;
      rig.bars[i].position.y = rig.barBaseY[i] - bounce * 0.075;
      rig.barMats[i].emissiveIntensity = bounce * 0.65;
    }

    rig.flagPivot.rotation.z = -(Math.PI * 0.5 - state.flagAngle);
  }

  // ---------------------------------------------------------------------------
  // 2. Pendulum Relay (Newton's Cradle)
  // ---------------------------------------------------------------------------
  private buildPendulum(state: PendulumRenderState): PendulumRig {
    const beech = this.getMat(COLORS.beechwood, 0.62, 0.04);
    const walnut = this.getMat(COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(COLORS.brass, 0.34, 0.72);

    const root = new THREE.Group();
    root.name = `Pendulum_${state.id}`;
    root.position.set(state.origin[0], state.origin[1], state.origin[2]);
    root.rotation.y = state.directionYaw;

    const H = state.pivotHeight; // 2.6
    const halfX = 0.72;
    const halfZ = 1.48;
    const cableLen = Math.max(0.8, H - 0.55); // 2.05

    // Base side skids (leave center domino lane completely unobstructed!)
    for (const sx of [-halfX, halfX]) {
      this.addBox(root, 0.24, 0.14, halfZ * 2.2, sx, 0.07, 0, walnut);
      for (const sz of [-halfZ, halfZ]) {
        this.addStrut(
          root,
          new THREE.Vector3(sx, 0.1, sz),
          new THREE.Vector3(sx * 0.76, H, sz * 0.85),
          0.075,
          beech
        );
      }
      // Top longitudinal crossbar
      this.addBox(root, 0.14, 0.14, halfZ * 1.78, sx * 0.76, H, 0, walnut);
    }

    // End upper braces
    for (const sz of [-halfZ * 0.85, halfZ * 0.85]) {
      this.addBox(root, halfX * 1.62, 0.14, 0.14, 0, H, sz, brass);
    }

    // 5 twin-string suspended chrome spheres
    const bobPivots: THREE.Group[] = [];
    for (let k = 0; k < 5; k++) {
      const zOff = (k - 2) * state.spacing;
      const pivot = new THREE.Group();
      pivot.position.set(0, H, zOff);

      const bobCenter = new THREE.Vector3(0, -cableLen, 0);
      this.addStrut(
        pivot,
        new THREE.Vector3(-halfX * 0.72, 0, 0),
        bobCenter,
        0.018,
        brass,
        6
      );
      this.addStrut(
        pivot,
        new THREE.Vector3(halfX * 0.72, 0, 0),
        bobCenter,
        0.018,
        brass,
        6
      );

      const bob = this.createChromeBall(state.bobRadius);
      bob.position.copy(bobCenter);
      pivot.add(bob);

      root.add(pivot);
      bobPivots.push(pivot);
    }

    // Top signal flag popping on relay completion
    const flagPivot = this.createPopFlag(
      root,
      halfX * 0.76,
      H + 0.05,
      halfZ * 0.4,
      state.flagLabel,
      Math.PI * 0.15
    );

    const merged = mergeStaticMeshesInGroup(
      root,
      new Set<THREE.Object3D>([flagPivot, ...bobPivots])
    );
    this.disposables.push(...merged);

    this.group.add(root);
    return { bobPivots, flagPivot };
  }

  private syncPendulum(rig: PendulumRig, state: PendulumRenderState): void {
    for (let k = 0; k < rig.bobPivots.length; k++) {
      const ang = state.angles[k] ?? 0;
      // Negative rotation around X swings (0, -L, 0) toward +Z (directionYaw)
      rig.bobPivots[k].rotation.x = -ang;
    }
    rig.flagPivot.rotation.z = -(Math.PI * 0.5 - state.flagAngle);
  }

  // ---------------------------------------------------------------------------
  // 3. Rolling Cart
  // ---------------------------------------------------------------------------
  private buildCart(state: CartRenderState): CartRig {
    const beech = this.getMat(COLORS.beechwood, 0.62, 0.04);
    const walnut = this.getMat(COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(COLORS.brass, 0.34, 0.72);
    const terracotta = this.getMat(COLORS.terracotta, 0.5, 0.08);
    const iron = this.getMat(COLORS.slateSteel, 0.46, 0.55);

    const holder = new THREE.Group();
    holder.name = `RollingCart_${state.id}`;

    const start = new THREE.Vector3(...state.origin);
    const end = new THREE.Vector3(...state.endPosition);
    const delta = new THREE.Vector3().subVectors(end, start);
    const horizDist = Math.max(0.5, Math.hypot(delta.x, delta.z));
    const trackLen = Math.max(0.5, delta.length());
    const pitch = Math.atan2(start.y - end.y, horizDist);
    const yaw = state.directionYaw;

    const trackGroup = new THREE.Group();
    trackGroup.position.copy(start);
    trackGroup.rotation.order = 'YXZ';
    trackGroup.rotation.y = yaw;
    trackGroup.rotation.x = pitch;

    // Twin wooden rails + sleepers
    for (const sx of [-0.42, 0.42]) {
      this.addBox(trackGroup, 0.1, 0.1, trackLen + 0.4, sx, 0.05, trackLen * 0.5, iron);
    }
    const sleeperCount = Math.max(4, Math.floor(trackLen / 0.75));
    for (let i = 0; i <= sleeperCount; i++) {
      const sz = (i / sleeperCount) * trackLen;
      this.addBox(trackGroup, 1.15, 0.06, 0.18, 0, -0.02, sz, walnut);
    }

    // Support trestle posts if elevated
    for (const u of [0.08, 0.35, 0.65, 0.92]) {
      const wy = start.y + delta.y * u;
      if (wy > 0.12) {
        const wx = start.x + delta.x * u;
        const wz = start.z + delta.z * u;
        this.addBox(holder, 0.85, wy - 0.05, 0.24, wx, (wy - 0.05) * 0.5, wz, walnut);
      }
    }

    holder.add(trackGroup);

    // Semaphore crossing gate arch at t = 0.48
    const gateT = 0.48;
    const gatePos = new THREE.Vector3().lerpVectors(start, end, gateT);
    const gateGroup = new THREE.Group();
    gateGroup.position.copy(gatePos);
    gateGroup.rotation.y = yaw;

    for (const sx of [-0.92, 0.92]) {
      this.addBox(gateGroup, 0.22, 0.14, 0.36, sx, 0.07, 0, walnut);
      this.addBox(gateGroup, 0.14, 1.85, 0.14, sx, 0.92, 0, beech);
    }
    this.addBox(gateGroup, 2.1, 0.14, 0.16, 0, 1.85, 0, walnut);

    // Pivoted striped semaphore arm + Pitagora flag plate on left post
    const gateArmPivot = new THREE.Group();
    gateArmPivot.position.set(-0.88, 1.05, 0.1);
    this.addBox(gateArmPivot, 1.68, 0.14, 0.08, 0.84, 0, 0, terracotta);
    this.addBox(gateArmPivot, 0.5, 0.16, 0.09, 0.55, 0, 0, this.getMat(COLORS.cream, 0.6, 0.03));
    this.addBox(gateArmPivot, 0.4, 0.16, 0.09, 1.32, 0, 0, this.getMat(COLORS.cream, 0.6, 0.03));

    const plateTex = this.createFlagTexture(state.flagLabel);
    const plateMat = this.track(
      new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5, metalness: 0.04 })
    );
    const plate = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(0.95, 0.46, 0.06)),
      plateMat
    );
    plate.position.set(0.95, 0.34, 0);
    plate.castShadow = true;
    gateArmPivot.add(plate);
    gateGroup.add(gateArmPivot);
    holder.add(gateGroup);

    // 4-wheeled wooden Pitagora railcar
    const cartGroup = new THREE.Group();
    cartGroup.rotation.order = 'YXZ';
    cartGroup.rotation.y = yaw;
    cartGroup.rotation.x = pitch;

    this.addBox(cartGroup, 0.95, 0.18, 1.45, 0, 0.34, 0, beech);
    this.addBox(cartGroup, 1.0, 0.12, 1.48, 0, 0.46, 0, terracotta);
    this.addBox(cartGroup, 0.68, 0.36, 0.72, 0, 0.7, -0.1, walnut);
    // Front brass bumper
    this.addBox(cartGroup, 0.92, 0.16, 0.14, 0, 0.34, 0.78, brass);

    const wheels: THREE.Mesh[] = [];
    for (const sx of [-0.52, 0.52]) {
      for (const sz of [-0.46, 0.46]) {
        const wheel = this.addCyl(cartGroup, 0.22, 0.22, 0.1, 14, sx, 0.22, sz, brass);
        wheel.rotation.z = Math.PI * 0.5;
        wheels.push(wheel);
      }
    }

    holder.add(cartGroup);

    const merged = mergeStaticMeshesInGroup(
      holder,
      new Set<THREE.Object3D>([cartGroup, gateArmPivot])
    );
    this.disposables.push(...merged);

    this.group.add(holder);

    return {
      cartGroup,
      wheels,
      gateArmPivot,
      pitch,
      yaw,
    };
  }

  private syncCart(rig: CartRig, state: CartRenderState): void {
    rig.cartGroup.visible = state.active;
    rig.cartGroup.position.set(
      state.position[0],
      state.position[1] + 0.08,
      state.position[2]
    );
    for (const w of rig.wheels) {
      w.rotation.x = state.wheelAngle;
    }
    rig.gateArmPivot.rotation.z = state.gateFlagAngle;
  }

  // ---------------------------------------------------------------------------
  // 4. Marble Helix
  // ---------------------------------------------------------------------------
  private buildHelix(state: HelixRenderState): HelixRig {
    const beech = this.getMat(COLORS.beechwood, 0.62, 0.04);
    const walnut = this.getMat(COLORS.walnut, 0.68, 0.05);
    const brass = this.getMat(COLORS.brass, 0.34, 0.72);

    const holder = new THREE.Group();
    holder.name = `MarbleHelix_${state.id}`;

    const [cx, y0, cz] = state.origin;
    const R = state.helixRadius;
    const turns = state.helixTurns;
    const yaw = state.directionYaw;
    const bottomY = y0 + state.ballRadius + 0.12;
    const topY = state.topY;
    const mastH = topY - y0 + 0.75;

    // Turned beechwood central mast + brass base collar & cap
    this.addCyl(holder, 0.62, 0.74, 0.28, 16, cx, y0 + 0.14, cz, walnut);
    this.addCyl(holder, 0.42, 0.46, 0.22, 16, cx, y0 + 0.38, cz, brass);
    this.addCyl(holder, 0.24, 0.3, mastH, 16, cx, y0 + mastH * 0.5, cz, beech);
    this.addCyl(holder, 0.34, 0.26, 0.24, 16, cx, y0 + mastH + 0.08, cz, brass);

    // Phase 1: 56-segment 3D helical wooden U-trough matching GimmickSolver parametric formula
    const endTheta = turns * Math.PI * 2;
    const segCount = Math.max(48, Math.round(turns * 24));
    const bedDrop = state.ballRadius + 0.04;

    const evalPoint = (s: number): THREE.Vector3 => {
      const phi = endTheta * s - endTheta - yaw;
      return new THREE.Vector3(
        cx + R * Math.cos(phi),
        topY + (bottomY - topY) * s - bedDrop,
        cz + R * Math.sin(phi)
      );
    };

    for (let i = 0; i < segCount; i++) {
      const s0 = i / segCount;
      const s1 = (i + 1) / segCount;
      const sMid = (s0 + s1) * 0.5;
      const p0 = evalPoint(s0);
      const p1 = evalPoint(s1);
      const pMid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);

      const dir = new THREE.Vector3().subVectors(p1, p0);
      const segLen = dir.length() + 0.04;

      const segGroup = new THREE.Group();
      segGroup.position.copy(pMid);
      const targetLook = new THREE.Vector3().copy(pMid).add(dir);
      segGroup.lookAt(targetLook);

      this.addBox(segGroup, 0.58, 0.08, segLen, 0, 0, 0, beech);
      this.addBox(segGroup, 0.07, 0.2, segLen, -0.29, 0.08, 0, walnut);
      this.addBox(segGroup, 0.07, 0.2, segLen, 0.29, 0.08, 0, walnut);
      holder.add(segGroup);

      // Horizontal radial support strut back to central mast every 6 segments
      if (i % 6 === 0 || i === segCount - 1) {
        const mastAnchor = new THREE.Vector3(cx, pMid.y, cz);
        this.addStrut(holder, mastAnchor, pMid, 0.045, brass, 6);
        // Vertical outer edge leg on lowest turn for grounded feel
        if (sMid > 0.85 && pMid.y > y0 + 0.18) {
          this.addBox(holder, 0.12, pMid.y - y0, 0.12, pMid.x, (pMid.y + y0) * 0.5, pMid.z, walnut);
        }
      }
    }

    // Phase 2: tangent exit chute from s=1 (phi = -yaw) straight along forward to endPosition
    const exitPhi = -yaw;
    const exitBed = new THREE.Vector3(
      cx + R * Math.cos(exitPhi),
      bottomY - bedDrop,
      cz + R * Math.sin(exitPhi)
    );
    const endBed = new THREE.Vector3(
      state.endPosition[0],
      state.endPosition[1] + 0.08,
      state.endPosition[2]
    );
    const exitDir = new THREE.Vector3().subVectors(endBed, exitBed);
    const exitLen = Math.max(0.4, exitDir.length());
    const exitMid = new THREE.Vector3().addVectors(exitBed, endBed).multiplyScalar(0.5);

    const exitChute = new THREE.Group();
    exitChute.position.copy(exitMid);
    exitChute.lookAt(new THREE.Vector3().copy(exitMid).add(exitDir));
    this.addBox(exitChute, 0.58, 0.08, exitLen + 0.1, 0, 0, 0, beech);
    this.addBox(exitChute, 0.07, 0.2, exitLen + 0.1, -0.29, 0.08, 0, walnut);
    this.addBox(exitChute, 0.07, 0.2, exitLen + 0.1, 0.29, 0.08, 0, walnut);
    holder.add(exitChute);

    // Hinged finish flag beside endPosition
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const flagPivot = this.createPopFlag(
      holder,
      state.endPosition[0] + rightX * 0.72,
      state.endPosition[1],
      state.endPosition[2] + rightZ * 0.72,
      state.flagLabel,
      yaw + Math.PI * 0.2
    );

    const ballGroup = this.createChromeBall(state.ballRadius);
    holder.add(ballGroup);

    const merged = mergeStaticMeshesInGroup(
      holder,
      new Set<THREE.Object3D>([ballGroup, flagPivot])
    );
    this.disposables.push(...merged);

    this.group.add(holder);

    return { ballGroup, flagPivot };
  }

  private syncHelix(rig: HelixRig, state: HelixRenderState): void {
    rig.ballGroup.visible = state.active;
    rig.ballGroup.position.set(
      state.ballPosition[0],
      state.ballPosition[1],
      state.ballPosition[2]
    );
    rig.ballGroup.rotation.set(state.rotationX, 0, state.rotationZ);
    rig.flagPivot.rotation.z = -(Math.PI * 0.5 - state.flagAngle);
  }
}
