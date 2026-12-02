import * as THREE from 'three';

const DUST_POOL_SIZE = 400;
const SHOCKWAVE_POOL_SIZE = 8;
const FIREWORK_POOL_SIZE = 600;
const ROCKET_POOL_SIZE = 24;

const DUST_PALETTE = [
  0xe6d3b3,
  0xd8b88a,
  0xc79e6b,
  0xf2e4cc,
  0xb88b58,
  0xd4a872,
] as const;

const FIREWORK_PALETTE = [
  0xff6b6b,
  0xffd93d,
  0x6bcb77,
  0x4d96ff,
  0xc77dff,
  0xff9f43,
  0x54e8ff,
  0xfff3b0,
] as const;

interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  age: number;
  life: number;
  baseScale: number;
  groundY: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
}

interface FireworkRocket {
  active: boolean;
  delay: number;
  elapsed: number;
  flightDuration: number;
  startX: number;
  startY: number;
  startZ: number;
  peakX: number;
  peakY: number;
  peakZ: number;
  x: number;
  y: number;
  z: number;
  trailAccum: number;
  primaryColor: number;
  secondaryColor: number;
  isNight: boolean;
  onBurst?: (pos: [number, number, number]) => void;
}

interface FireworkSpark {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
  phase: number;
  isTrail: boolean;
}

/**
 * Manages lightweight pooled particle & shockwave effects:
 * - Impact wood dust/debris + expanding shockwave rings on monument hits
 * - Finale fireworks with staggered rocket launches, trails, and chrysanthemum bursts
 */
export class EffectsBuilder {
  public readonly group = new THREE.Group();

  private readonly dustMesh: THREE.InstancedMesh;
  private readonly dustParticles: DustParticle[] = [];
  private dustCursor = 0;
  private dustNeedsSync = false;

  private readonly shockwaves: ShockwaveRing[] = [];
  private shockwaveCursor = 0;

  private readonly fireworkMesh: THREE.InstancedMesh;
  private readonly fireworkMat: THREE.MeshBasicMaterial;
  private readonly fireworkSparks: FireworkSpark[] = [];
  private sparkCursor = 0;
  private fireworkNeedsSync = false;

  private readonly rockets: FireworkRocket[] = [];
  private rocketCursor = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchColor = new THREE.Color();
  private readonly zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  private rngState = 202608;

  constructor() {
    this.group.name = 'SceneEffects';

    // 1. Impact Wood Dust & Debris Pool (InstancedMesh, 400 particles)
    const dustGeo = new THREE.BoxGeometry(0.16, 0.11, 0.14);
    const dustMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, DUST_POOL_SIZE);
    this.dustMesh.frustumCulled = false;
    this.dustMesh.castShadow = false;
    this.dustMesh.receiveShadow = false;
    this.dustMesh.visible = false;
    this.disposables.push(dustGeo, dustMat, this.dustMesh);
    this.group.add(this.dustMesh);

    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      this.dustParticles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        spinX: 0,
        spinY: 0,
        spinZ: 0,
        age: 0,
        life: 1,
        baseScale: 1,
        groundY: 0.04,
      });
      this.dustMesh.setMatrixAt(i, this.zeroMat);
      this.scratchColor.setHex(DUST_PALETTE[i % DUST_PALETTE.length]);
      this.dustMesh.setColorAt(i, this.scratchColor);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    if (this.dustMesh.instanceColor) {
      this.dustMesh.instanceColor.needsUpdate = true;
    }

    // 2. Shockwave Rings Pool (8 rings)
    const ringGeo = new THREE.RingGeometry(0.62, 0.96, 36);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.disposables.push(ringGeo);

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf6deb3,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.disposables.push(ringMat);
      this.group.add(mesh);
      this.shockwaves.push({
        mesh,
        active: false,
        age: 0,
        life: 0.65,
        maxScale: 4.5,
      });
    }

    // 3. Finale Fireworks Spark Pool (InstancedMesh, 600 particles)
    const sparkGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.fireworkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.fireworkMesh = new THREE.InstancedMesh(
      sparkGeo,
      this.fireworkMat,
      FIREWORK_POOL_SIZE
    );
    this.fireworkMesh.frustumCulled = false;
    this.fireworkMesh.castShadow = false;
    this.fireworkMesh.receiveShadow = false;
    this.fireworkMesh.visible = false;
    this.disposables.push(sparkGeo, this.fireworkMat, this.fireworkMesh);
    this.group.add(this.fireworkMesh);

    for (let i = 0; i < FIREWORK_POOL_SIZE; i++) {
      this.fireworkSparks.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        baseScale: 1,
        phase: 0,
        isTrail: false,
      });
      this.fireworkMesh.setMatrixAt(i, this.zeroMat);
      this.scratchColor.setHex(FIREWORK_PALETTE[i % FIREWORK_PALETTE.length]);
      this.fireworkMesh.setColorAt(i, this.scratchColor);
    }
    this.fireworkMesh.instanceMatrix.needsUpdate = true;
    if (this.fireworkMesh.instanceColor) {
      this.fireworkMesh.instanceColor.needsUpdate = true;
    }

    // 4. Pre-allocated Rocket Slots
    for (let i = 0; i < ROCKET_POOL_SIZE; i++) {
      this.rockets.push({
        active: false,
        delay: 0,
        elapsed: 0,
        flightDuration: 1,
        startX: 0,
        startY: 0,
        startZ: 0,
        peakX: 0,
        peakY: 32,
        peakZ: 0,
        x: 0,
        y: 0,
        z: 0,
        trailAccum: 0,
        primaryColor: 0xffd93d,
        secondaryColor: 0xff6b6b,
        isNight: false,
      });
    }
  }

  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  /**
   * Bursts warm wood dust/chips and an expanding ground shockwave ring at `origin`.
   */
  public spawnImpactDust(
    origin: [number, number, number],
    intensity = 1
  ): void {
    const safeIntensity = Math.min(3.0, Math.max(0.35, intensity));
    const speedScale = Math.sqrt(safeIntensity);
    const count = Math.min(72, Math.round(36 * safeIntensity));
    const groundY = Math.max(0.03, origin[1] + 0.03);

    let colorDirty = false;
    for (let i = 0; i < count; i++) {
      const idx = this.dustCursor;
      this.dustCursor = (this.dustCursor + 1) % DUST_POOL_SIZE;

      const p = this.dustParticles[idx];
      const angle = this.rand() * Math.PI * 2;
      const radialSpeed = (2.2 + this.rand() * 7.2) * speedScale;
      const spawnOffset = 0.2 + this.rand() * 0.75;

      p.active = true;
      p.x = origin[0] + Math.cos(angle) * spawnOffset;
      p.y = Math.max(groundY + 0.08, origin[1] + 0.15 + this.rand() * 0.65);
      p.z = origin[2] + Math.sin(angle) * spawnOffset;
      p.vx = Math.cos(angle) * radialSpeed;
      p.vy = (2.6 + this.rand() * 6.8) * speedScale;
      p.vz = Math.sin(angle) * radialSpeed;
      p.rx = this.rand() * Math.PI * 2;
      p.ry = this.rand() * Math.PI * 2;
      p.rz = this.rand() * Math.PI * 2;
      p.spinX = (this.rand() - 0.5) * 14;
      p.spinY = (this.rand() - 0.5) * 14;
      p.spinZ = (this.rand() - 0.5) * 14;
      p.age = 0;
      p.life = 0.75 + this.rand() * 0.75;
      p.baseScale = (0.65 + this.rand() * 0.95) * Math.min(1.45, 0.8 + safeIntensity * 0.25);
      p.groundY = groundY;

      const hex = DUST_PALETTE[Math.floor(this.rand() * DUST_PALETTE.length)];
      this.scratchColor.setHex(hex);
      this.dustMesh.setColorAt(idx, this.scratchColor);
      colorDirty = true;
    }

    if (colorDirty && this.dustMesh.instanceColor) {
      this.dustMesh.instanceColor.needsUpdate = true;
    }
    this.dustMesh.visible = true;
    this.dustNeedsSync = true;

    // Trigger shockwave ring on the ground
    const ring = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % SHOCKWAVE_POOL_SIZE;
    ring.active = true;
    ring.age = 0;
    ring.life = 0.55 + safeIntensity * 0.12;
    ring.maxScale = 3.8 + safeIntensity * 2.4;
    ring.mesh.position.set(origin[0], groundY, origin[2]);
    ring.mesh.scale.setScalar(0.4);
    ring.mesh.material.opacity = 0.72;
    ring.mesh.visible = true;
  }

  /**
   * Schedules staggered firework rockets around `center` (radius 18..48m, peak y 26..52m).
   */
  public launchFireworks(
    center: [number, number, number],
    count = 8,
    isNight = false,
    onBurst?: (pos: [number, number, number]) => void
  ): void {
    const rocketCount = Math.min(ROCKET_POOL_SIZE, Math.max(1, Math.round(count)));
    this.fireworkMat.opacity = isNight ? 1.0 : 0.88;

    for (let i = 0; i < rocketCount; i++) {
      const slot = this.rockets[this.rocketCursor];
      this.rocketCursor = (this.rocketCursor + 1) % ROCKET_POOL_SIZE;

      const angle = (i / rocketCount) * Math.PI * 2 + (this.rand() - 0.5) * 0.55;
      const radius = 18 + this.rand() * 30;
      const startX = center[0] + Math.cos(angle) * radius;
      const startY = Math.max(0.1, center[1]);
      const startZ = center[2] + Math.sin(angle) * radius;
      const peakY = 26 + this.rand() * 26;
      const driftX = (this.rand() - 0.5) * 5;
      const driftZ = (this.rand() - 0.5) * 5;

      const cIdx = Math.floor(this.rand() * FIREWORK_PALETTE.length);
      const cIdx2 = (cIdx + 2 + Math.floor(this.rand() * 3)) % FIREWORK_PALETTE.length;

      slot.active = true;
      slot.delay = i * 0.32 + this.rand() * 0.22;
      slot.elapsed = 0;
      slot.flightDuration = 0.72 + this.rand() * 0.42;
      slot.startX = startX;
      slot.startY = startY;
      slot.startZ = startZ;
      slot.peakX = startX + driftX;
      slot.peakY = peakY;
      slot.peakZ = startZ + driftZ;
      slot.x = startX;
      slot.y = startY;
      slot.z = startZ;
      slot.trailAccum = 0;
      slot.primaryColor = FIREWORK_PALETTE[cIdx];
      slot.secondaryColor = FIREWORK_PALETTE[cIdx2];
      slot.isNight = isNight;
      slot.onBurst = onBurst;
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    life: number,
    baseScale: number,
    isTrail: boolean
  ): void {
    const idx = this.sparkCursor;
    this.sparkCursor = (this.sparkCursor + 1) % FIREWORK_POOL_SIZE;

    const s = this.fireworkSparks[idx];
    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.age = 0;
    s.life = life;
    s.baseScale = baseScale;
    s.phase = this.rand() * Math.PI * 2;
    s.isTrail = isTrail;

    this.scratchColor.setHex(colorHex);
    this.fireworkMesh.setColorAt(idx, this.scratchColor);
    if (this.fireworkMesh.instanceColor) {
      this.fireworkMesh.instanceColor.needsUpdate = true;
    }
    this.fireworkMesh.visible = true;
    this.fireworkNeedsSync = true;
  }

  private burstRocket(rocket: FireworkRocket): void {
    const sparkCount = 58;
    const scaleBoost = rocket.isNight ? 1.2 : 1.0;

    // Outer chrysanthemum shell + inner contrasting ring
    for (let i = 0; i < sparkCount; i++) {
      const isInner = i >= 40;
      // Golden-angle Fibonacci distribution over sphere for crisp shell
      const t = (i + 0.5) / sparkCount;
      const phi = Math.acos(1 - 2 * t);
      const theta = i * 2.39996323 + this.rand() * 0.25;
      const sinPhi = Math.sin(phi);

      const dirX = sinPhi * Math.cos(theta);
      const dirY = Math.cos(phi);
      const dirZ = sinPhi * Math.sin(theta);

      const speed = isInner
        ? 5.5 + this.rand() * 3.5
        : 10.5 + this.rand() * 5.5;
      const hex = isInner ? rocket.secondaryColor : rocket.primaryColor;

      this.spawnSpark(
        rocket.x,
        rocket.y,
        rocket.z,
        dirX * speed,
        dirY * speed + 1.4,
        dirZ * speed,
        hex,
        (isInner ? 1.0 : 1.35) + this.rand() * 0.45,
        (isInner ? 1.05 : 1.35) * scaleBoost,
        false
      );
    }

    rocket.onBurst?.([rocket.x, rocket.y, rocket.z]);
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    if (safeDt <= 0) return;

    // 1. Update Dust & Debris Particles
    let anyDustActive = false;
    if (this.dustNeedsSync || this.dustMesh.visible) {
      for (let i = 0; i < DUST_POOL_SIZE; i++) {
        const p = this.dustParticles[i];
        if (!p.active) continue;

        p.age += safeDt;
        if (p.age >= p.life) {
          p.active = false;
          this.dustMesh.setMatrixAt(i, this.zeroMat);
          this.dustNeedsSync = true;
          continue;
        }

        anyDustActive = true;
        p.vy -= 16.5 * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.z += p.vz * safeDt;

        if (p.y <= p.groundY) {
          p.y = p.groundY;
          p.vy = Math.abs(p.vy) * 0.34;
          p.vx *= 0.68;
          p.vz *= 0.68;
        }

        p.rx += p.spinX * safeDt;
        p.ry += p.spinY * safeDt;
        p.rz += p.spinZ * safeDt;

        const lifeT = p.age / p.life;
        const fade = lifeT < 0.35 ? 1 : Math.max(0, 1 - (lifeT - 0.35) / 0.65);
        const s = p.baseScale * fade;

        this.scratchPos.set(p.x, p.y, p.z);
        this.scratchEuler.set(p.rx, p.ry, p.rz);
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchScale.setScalar(s);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.dustMesh.setMatrixAt(i, this.scratchMat);
        this.dustNeedsSync = true;
      }

      if (this.dustNeedsSync) {
        this.dustMesh.instanceMatrix.needsUpdate = true;
        this.dustNeedsSync = false;
      }
      if (!anyDustActive) {
        this.dustMesh.visible = false;
      }
    }

    // 2. Update Shockwave Rings
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const ring = this.shockwaves[i];
      if (!ring.active) continue;

      ring.age += safeDt;
      if (ring.age >= ring.life) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }

      const t = ring.age / ring.life;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const scale = 0.4 + easeOut * (ring.maxScale - 0.4);
      ring.mesh.scale.setScalar(scale);
      ring.mesh.material.opacity = 0.72 * (1 - t) * (1 - t);
    }

    // 3. Update Firework Rockets (staggered launches + ascending trail sparks)
    for (let i = 0; i < ROCKET_POOL_SIZE; i++) {
      const r = this.rockets[i];
      if (!r.active) continue;

      if (r.delay > 0) {
        r.delay -= safeDt;
        continue;
      }

      r.elapsed += safeDt;
      const t = Math.min(1, r.elapsed / r.flightDuration);
      const easeY = 1 - (1 - t) * (1 - t);

      r.x = r.startX + (r.peakX - r.startX) * t;
      r.y = r.startY + (r.peakY - r.startY) * easeY;
      r.z = r.startZ + (r.peakZ - r.startZ) * t;

      r.trailAccum += safeDt;
      if (r.trailAccum >= 0.024) {
        r.trailAccum = 0;
        this.spawnSpark(
          r.x,
          r.y,
          r.z,
          (this.rand() - 0.5) * 1.4,
          -2.4 - this.rand() * 1.6,
          (this.rand() - 0.5) * 1.4,
          0xffe4a3,
          0.32 + this.rand() * 0.14,
          0.7,
          true
        );
      }

      if (t >= 1) {
        r.active = false;
        this.burstRocket(r);
        r.onBurst = undefined;
      }
    }

    // 4. Update Firework Sparks
    let anySparkActive = false;
    if (this.fireworkNeedsSync || this.fireworkMesh.visible) {
      const drag = Math.exp(-1.55 * safeDt);
      for (let i = 0; i < FIREWORK_POOL_SIZE; i++) {
        const s = this.fireworkSparks[i];
        if (!s.active) continue;

        s.age += safeDt;
        if (s.age >= s.life) {
          s.active = false;
          this.fireworkMesh.setMatrixAt(i, this.zeroMat);
          this.fireworkNeedsSync = true;
          continue;
        }

        anySparkActive = true;
        if (!s.isTrail) {
          s.vx *= drag;
          s.vy = s.vy * drag - 5.6 * safeDt;
          s.vz *= drag;
        } else {
          s.vy -= 4.0 * safeDt;
        }
        s.x += s.vx * safeDt;
        s.y += s.vy * safeDt;
        s.z += s.vz * safeDt;

        const lifeT = s.age / s.life;
        const fade = lifeT < 0.25 ? 1 : Math.max(0, 1 - (lifeT - 0.25) / 0.75);
        const twinkle = s.isTrail
          ? 1
          : 0.78 + 0.26 * Math.sin(s.age * 28 + s.phase);
        const scale = s.baseScale * fade * twinkle;

        this.scratchPos.set(s.x, s.y, s.z);
        this.scratchQuat.identity();
        this.scratchScale.setScalar(scale);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.fireworkMesh.setMatrixAt(i, this.scratchMat);
        this.fireworkNeedsSync = true;
      }

      if (this.fireworkNeedsSync) {
        this.fireworkMesh.instanceMatrix.needsUpdate = true;
        this.fireworkNeedsSync = false;
      }
      if (!anySparkActive) {
        this.fireworkMesh.visible = false;
      }
    }
  }

  public hasActiveEffects(): boolean {
    if (this.dustMesh.visible || this.fireworkMesh.visible) {
      return true;
    }
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      if (this.shockwaves[i].active) return true;
    }
    for (let i = 0; i < ROCKET_POOL_SIZE; i++) {
      if (this.rockets[i].active) return true;
    }
    return false;
  }

  public clear(): void {
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      if (this.dustParticles[i].active) {
        this.dustParticles[i].active = false;
        this.dustMesh.setMatrixAt(i, this.zeroMat);
      }
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.dustMesh.visible = false;
    this.dustNeedsSync = false;

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const ring = this.shockwaves[i];
      ring.active = false;
      ring.mesh.visible = false;
    }

    for (let i = 0; i < ROCKET_POOL_SIZE; i++) {
      const r = this.rockets[i];
      r.active = false;
      r.onBurst = undefined;
    }

    for (let i = 0; i < FIREWORK_POOL_SIZE; i++) {
      if (this.fireworkSparks[i].active) {
        this.fireworkSparks[i].active = false;
        this.fireworkMesh.setMatrixAt(i, this.zeroMat);
      }
    }
    this.fireworkMesh.instanceMatrix.needsUpdate = true;
    this.fireworkMesh.visible = false;
    this.fireworkNeedsSync = false;
  }

  public dispose(): void {
    this.clear();
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
