import * as THREE from 'three';
import type { SceneryTheme } from '../../types/domino';
import { mergeStaticMeshesInGroup } from './geometryMerge';
import type { VenueBounds } from './VenueBuilder';

interface CloudPuff {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  instanceIndex: number;
}

interface CloudCluster {
  speed: number;
  baseZ: number;
  x: number;
  y: number;
  puffs: CloudPuff[];
}

interface PetalParticle {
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
  phase: number;
}

const SUN_MOON_DIRS: Record<SceneryTheme, [number, number, number]> = {
  day: [38, 58, 34],
  sunset: [62, 24, 38],
  night: [30, 52, -32],
};

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds an open-air scenic Japanese exhibition valley around the domino terrace:
 * panoramic day/sunset/night sky dome, sun/moon, drifting clouds, distant mountain
 * rings with snow-capped Mt. Fuji, park meadow & valley lake, instanced pines,
 * blooming sakura trees, warm stone lanterns, and drifting sakura petals.
 */
export class SceneryBuilder {
  public readonly group = new THREE.Group();

  private readonly envGroup = new THREE.Group();
  private readonly floraGroup = new THREE.Group();
  private readonly cloudGroup = new THREE.Group();

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly dynamicDisposables: Array<{ dispose: () => void }> = [];

  private readonly skyTextures: Record<SceneryTheme, THREE.CanvasTexture>;
  private readonly meadowTexture: THREE.CanvasTexture;
  private readonly haloTexture: THREE.CanvasTexture;

  private readonly skyMat: THREE.MeshBasicMaterial;
  private readonly skyDome: THREE.Mesh;
  private readonly starMat: THREE.PointsMaterial;
  private readonly starField: THREE.Points;
  private readonly celestialCoreMat: THREE.MeshBasicMaterial;
  private readonly celestialCore: THREE.Mesh;
  private readonly celestialHaloMat: THREE.SpriteMaterial;
  private readonly celestialHalo: THREE.Sprite;
  private readonly celestialOuterHaloMat: THREE.SpriteMaterial;
  private readonly celestialOuterHalo: THREE.Sprite;

  private readonly cloudMat: THREE.MeshStandardMaterial;
  private readonly mountainBackMat: THREE.MeshStandardMaterial;
  private readonly mountainMidMat: THREE.MeshStandardMaterial;
  private readonly fujiSlopeMat: THREE.MeshStandardMaterial;
  private readonly fujiSnowMat: THREE.MeshStandardMaterial;
  private readonly lakeMat: THREE.MeshStandardMaterial;
  private readonly lakeSheenMat: THREE.MeshBasicMaterial;
  private lakeSheenMesh: THREE.Mesh | null = null;
  private readonly meadowMat: THREE.MeshStandardMaterial;
  private readonly lanternCoreMat: THREE.MeshStandardMaterial;
  private readonly petalMat: THREE.MeshBasicMaterial;

  private clouds: CloudCluster[] = [];
  private cloudMesh: THREE.InstancedMesh | null = null;
  private petals: PetalParticle[] = [];
  private petalMesh: THREE.InstancedMesh | null = null;

  private bounds: VenueBounds = { minX: -90, maxX: 90, minZ: -90, maxZ: 90 };
  private center: [number, number] = [0, 0];
  private arenaSpan = 180;
  private theme: SceneryTheme = 'day';
  private clock = 0;

  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3(1, 1, 1);
  private readonly scratchMat = new THREE.Matrix4();

  constructor() {
    this.group.name = 'ScenicEnvironment';

    this.skyTextures = {
      day: this.createSkyTexture('day'),
      sunset: this.createSkyTexture('sunset'),
      night: this.createSkyTexture('night'),
    };
    this.meadowTexture = this.createMeadowTexture();
    this.haloTexture = this.createHaloTexture();
    this.disposables.push(
      this.skyTextures.day,
      this.skyTextures.sunset,
      this.skyTextures.night,
      this.meadowTexture,
      this.haloTexture
    );

    // 1. Panoramic Sky Dome + Night Twinkling Starfield
    const skyGeo = new THREE.SphereGeometry(540, 32, 20);
    this.skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTextures.day,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.disposables.push(skyGeo, this.skyMat);
    this.group.add(this.skyDome);

    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const starRng = createSeededRng(8842);
    const starTint = new THREE.Color();
    const starTints = [0xf0f6ff, 0xc9deff, 0xfff1d6, 0xdceaff] as const;
    for (let i = 0; i < starCount; i++) {
      const u = starRng();
      const v = starRng();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.1 + v * 0.88);
      const r = 505;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      starTint.setHex(starTints[i % starTints.length]);
      const brightness = 0.6 + starRng() * 0.4;
      starCol[i * 3] = starTint.r * brightness;
      starCol[i * 3 + 1] = starTint.g * brightness;
      starCol[i * 3 + 2] = starTint.b * brightness;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 4.8,
      map: this.haloTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.starField.visible = false;
    this.disposables.push(starGeo, this.starMat);
    this.group.add(this.starField);

    // 2. Sun / Moon Disc + Radial Halo + Outer Corona
    const coreGeo = new THREE.SphereGeometry(14, 20, 16);
    this.celestialCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff8dc,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.celestialCore = new THREE.Mesh(coreGeo, this.celestialCoreMat);
    this.celestialHaloMat = new THREE.SpriteMaterial({
      map: this.haloTexture,
      color: 0xffeed0,
      transparent: true,
      opacity: 0.75,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.celestialHalo = new THREE.Sprite(this.celestialHaloMat);
    this.celestialHalo.scale.set(95, 95, 1);

    this.celestialOuterHaloMat = new THREE.SpriteMaterial({
      map: this.haloTexture,
      color: 0x6f9ce8,
      transparent: true,
      opacity: 0.3,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.celestialOuterHalo = new THREE.Sprite(this.celestialOuterHaloMat);
    this.celestialOuterHalo.scale.set(210, 210, 1);
    this.celestialOuterHalo.visible = false;

    this.disposables.push(
      coreGeo,
      this.celestialCoreMat,
      this.celestialHaloMat,
      this.celestialOuterHaloMat
    );
    this.group.add(this.celestialOuterHalo, this.celestialCore, this.celestialHalo);

    // 3. Shared theme-reactive scenic materials
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xfffbf2,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
      fog: true,
    });
    this.mountainBackMat = new THREE.MeshStandardMaterial({
      color: 0x7a92ab,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.mountainMidMat = new THREE.MeshStandardMaterial({
      color: 0x67807a,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.fujiSlopeMat = new THREE.MeshStandardMaterial({
      color: 0x526985,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.fujiSnowMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.lakeMat = new THREE.MeshStandardMaterial({
      color: 0x5f85a3,
      roughness: 0.22,
      metalness: 0.22,
    });
    this.lakeSheenMat = new THREE.MeshBasicMaterial({
      map: this.haloTexture,
      color: 0xa6cbff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.meadowMat = new THREE.MeshStandardMaterial({
      map: this.meadowTexture,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.lanternCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xffa94d,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    this.petalMat = new THREE.MeshBasicMaterial({
      color: 0xf5cdd6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
    });

    this.disposables.push(
      this.cloudMat,
      this.mountainBackMat,
      this.mountainMidMat,
      this.fujiSlopeMat,
      this.fujiSnowMat,
      this.lakeMat,
      this.lakeSheenMat,
      this.meadowMat,
      this.lanternCoreMat,
      this.petalMat
    );

    this.group.add(this.envGroup, this.floraGroup, this.cloudGroup);
    this.rebuildScenery();
    this.setTheme('day');
  }

  public fitToBounds(bounds: VenueBounds): void {
    this.bounds = { ...bounds };
    this.rebuildScenery();
    this.positionCelestialBodies();
  }

  public setTheme(theme: SceneryTheme): void {
    this.theme = theme;
    this.skyMat.map = this.skyTextures[theme];
    this.skyMat.needsUpdate = true;

    if (theme === 'day') {
      this.starField.visible = false;
      this.celestialCoreMat.color.setHex(0xfffbe6);
      this.celestialHaloMat.color.setHex(0xffe9be);
      this.celestialHaloMat.opacity = 0.72;
      this.celestialCore.scale.setScalar(1.0);
      this.celestialHalo.scale.set(95, 95, 1);
      this.celestialOuterHalo.visible = false;

      this.cloudMat.color.setHex(0xfffbf2);
      this.cloudMat.opacity = 0.74;
      this.mountainBackMat.color.setHex(0x7c95ad);
      this.mountainMidMat.color.setHex(0x69827b);
      this.fujiSlopeMat.color.setHex(0x526985);
      this.fujiSlopeMat.emissiveIntensity = 0;
      this.fujiSnowMat.color.setHex(0xf4f7fb);
      this.fujiSnowMat.emissiveIntensity = 0;
      this.fujiSnowMat.roughness = 0.72;
      this.lakeMat.color.setHex(0x5f85a3);
      this.lakeMat.roughness = 0.22;
      this.lakeMat.metalness = 0.22;
      this.lakeMat.emissiveIntensity = 0;
      if (this.lakeSheenMesh) this.lakeSheenMesh.visible = false;
      this.meadowMat.color.setHex(0xffffff);
      this.lanternCoreMat.emissiveIntensity = 0.25;
      this.petalMat.color.setHex(0xf5cdd6);
      this.petalMat.opacity = 0.86;
    } else if (theme === 'sunset') {
      this.starField.visible = false;
      this.celestialCoreMat.color.setHex(0xffdfb0);
      this.celestialHaloMat.color.setHex(0xff9b54);
      this.celestialHaloMat.opacity = 0.92;
      this.celestialCore.scale.setScalar(1.35);
      this.celestialHalo.scale.set(145, 145, 1);
      this.celestialOuterHalo.visible = true;
      this.celestialOuterHaloMat.color.setHex(0xff8a3d);
      this.celestialOuterHaloMat.opacity = 0.22;
      this.celestialOuterHalo.scale.set(240, 240, 1);

      this.cloudMat.color.setHex(0xffd4ad);
      this.cloudMat.opacity = 0.78;
      this.mountainBackMat.color.setHex(0x6e5d78);
      this.mountainMidMat.color.setHex(0x5b5868);
      this.fujiSlopeMat.color.setHex(0x4c4863);
      this.fujiSlopeMat.emissiveIntensity = 0;
      this.fujiSnowMat.color.setHex(0xf7dcd0);
      this.fujiSnowMat.emissiveIntensity = 0;
      this.fujiSnowMat.roughness = 0.72;
      this.lakeMat.color.setHex(0x886f85);
      this.lakeMat.roughness = 0.22;
      this.lakeMat.metalness = 0.22;
      this.lakeMat.emissiveIntensity = 0;
      if (this.lakeSheenMesh) this.lakeSheenMesh.visible = false;
      this.meadowMat.color.setHex(0xe8c7b0);
      this.lanternCoreMat.emissiveIntensity = 1.6;
      this.petalMat.color.setHex(0xf6c1bc);
      this.petalMat.opacity = 0.82;
    } else {
      // 'night'
      this.starField.visible = true;
      this.celestialCoreMat.color.setHex(0xf4f8ff);
      this.celestialHaloMat.color.setHex(0xb2d0ff);
      this.celestialHaloMat.opacity = 0.78;
      this.celestialCore.scale.setScalar(1.05);
      this.celestialHalo.scale.set(130, 130, 1);
      this.celestialOuterHalo.visible = true;
      this.celestialOuterHaloMat.color.setHex(0x6f9ce8);
      this.celestialOuterHaloMat.opacity = 0.34;
      this.celestialOuterHalo.scale.set(210, 210, 1);

      this.cloudMat.color.setHex(0x3a4c6b);
      this.cloudMat.opacity = 0.52;
      this.mountainBackMat.color.setHex(0x212f48);
      this.mountainMidMat.color.setHex(0x1d2b3e);
      this.fujiSlopeMat.color.setHex(0x20314d);
      this.fujiSlopeMat.emissive.setHex(0x12223b);
      this.fujiSlopeMat.emissiveIntensity = 0.26;
      this.fujiSnowMat.color.setHex(0xc8dcf7);
      this.fujiSnowMat.emissive.setHex(0x5b82bd);
      this.fujiSnowMat.emissiveIntensity = 0.42;
      this.fujiSnowMat.roughness = 0.52;
      this.lakeMat.color.setHex(0x284366);
      this.lakeMat.roughness = 0.12;
      this.lakeMat.metalness = 0.42;
      this.lakeMat.emissive.setHex(0x1b3354);
      this.lakeMat.emissiveIntensity = 0.38;
      if (this.lakeSheenMesh) this.lakeSheenMesh.visible = true;
      this.meadowMat.color.setHex(0x526470);
      this.lanternCoreMat.emissiveIntensity = 2.4;
      this.petalMat.color.setHex(0xdcb9c6);
      this.petalMat.opacity = 0.65;
    }

    this.positionCelestialBodies();
  }

  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    if (safeDt <= 0) return;
    this.clock += safeDt;

    if (this.theme === 'night') {
      this.starMat.opacity = 0.78 + Math.sin(this.clock * 1.45) * 0.14;
      this.lakeSheenMat.opacity = 0.22 + Math.sin(this.clock * 1.1) * 0.05;
    }

    const cx = this.center[0];
    const cz = this.center[1];

    // 1. Gently drift clouds (single InstancedMesh)
    const wrapHalf = 420;
    if (this.cloudMesh && this.clouds.length > 0) {
      this.scratchQuat.identity();
      for (const c of this.clouds) {
        c.x += c.speed * safeDt;
        if (c.x > cx + wrapHalf) {
          c.x = cx - wrapHalf;
        }
        const cy = c.y + Math.sin(this.clock * 0.25 + c.baseZ * 0.02) * 0.4;
        for (const p of c.puffs) {
          this.scratchPos.set(c.x + p.offsetX, cy + p.offsetY, c.baseZ + p.offsetZ);
          this.scratchScale.set(p.scaleX, p.scaleY, p.scaleZ);
          this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
          this.cloudMesh.setMatrixAt(p.instanceIndex, this.scratchMat);
        }
      }
      this.cloudMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Gently drift sakura petals outside the wooden terrace
    if (this.petalMesh && this.petals.length > 0) {
      this.scratchScale.set(1, 1, 1);
      const petalSpan = this.arenaSpan * 0.65;
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        const swayX = Math.sin(this.clock * 1.1 + p.phase) * 0.85;
        const swayZ = Math.cos(this.clock * 0.9 + p.phase) * 0.65;
        p.x += (p.vx + swayX) * safeDt;
        p.y += p.vy * safeDt;
        p.z += (p.vz + swayZ) * safeDt;
        p.rx += p.spinX * safeDt;
        p.ry += p.spinY * safeDt;

        if (p.y < 0.25) {
          p.y = 14 + (i % 10) * 1.1;
          p.x = cx + (((i * 73) % 100) / 100 - 0.5) * petalSpan * 2;
          p.z = cz + (((i * 41) % 100) / 100 - 0.5) * petalSpan * 2;
        }
        if (p.x > cx + petalSpan) p.x -= petalSpan * 2;
        if (p.x < cx - petalSpan) p.x += petalSpan * 2;
        if (p.z > cz + petalSpan) p.z -= petalSpan * 2;
        if (p.z < cz - petalSpan) p.z += petalSpan * 2;

        this.scratchPos.set(p.x, p.y, p.z);
        this.scratchEuler.set(p.rx, p.ry, p.rz);
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        this.petalMesh.setMatrixAt(i, this.scratchMat);
      }
      this.petalMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private positionCelestialBodies(): void {
    const dir = SUN_MOON_DIRS[this.theme];
    const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const dist = 445;
    const x = this.center[0] + (dir[0] / len) * dist;
    const y = (dir[1] / len) * dist;
    const z = this.center[1] + (dir[2] / len) * dist;

    this.celestialCore.position.set(x, y, z);
    this.celestialHalo.position.set(x, y, z);
    this.celestialOuterHalo.position.set(x, y, z);
  }

  private rebuildScenery(): void {
    this.clearDynamic();

    const pad = 28;
    const minX = this.bounds.minX - pad;
    const maxX = this.bounds.maxX + pad;
    const minZ = this.bounds.minZ - pad;
    const maxZ = this.bounds.maxZ + pad;

    const width = Math.max(110, maxX - minX);
    const depth = Math.max(110, maxZ - minZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    this.center = [cx, cz];
    this.arenaSpan = Math.max(width, depth);

    this.skyDome.position.set(cx, 0, cz);
    this.starField.position.set(cx, 0, cz);

    const halfW = width * 0.5;
    const halfD = depth * 0.5;
    const promHalfW = halfW + 8;
    const promHalfD = halfD + 8;

    // 1. Sculpted Meadow Terrain & Lakeside Valley
    this.buildTerrainAndLake(cx, cz, promHalfW, promHalfD);

    // 2. Distant Mountains Ring & Snow-Capped Mt. Fuji
    this.buildMountainsAndFuji(cx, cz);

    // 3. Drifting Clouds
    this.buildClouds(cx, cz);

    // 4. Instanced Pines, Sakura Trees, Stone Lanterns, & Drifting Petals (strictly outside promenade)
    this.buildFloraAndLanterns(cx, cz, promHalfW, promHalfD);
  }

  private buildTerrainAndLake(
    cx: number,
    cz: number,
    promHalfW: number,
    promHalfD: number
  ): void {
    const terrainSize = 1040;
    const segs = 56;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
    terrainGeo.rotateX(-Math.PI * 0.5);

    const pos = terrainGeo.attributes.position;
    const lakeInner = Math.max(promHalfW, promHalfD) + 52;
    const lakeOuter = lakeInner + 68;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);

      // Distance outside promenade rectangle
      const dxOut = Math.max(0, Math.abs(lx) - promHalfW);
      const dzOut = Math.max(0, Math.abs(lz) - promHalfD);
      const outRect = Math.hypot(dxOut, dzOut);
      const radial = Math.hypot(lx, lz);

      if (outRect < 2) {
        // Keep terrain neatly under the wooden terrace & stone promenade
        pos.setY(i, -0.45);
        continue;
      }

      // Gentle rolling park hills
      const hillWave =
        Math.sin(lx * 0.018) * Math.cos(lz * 0.017) * 3.8 +
        Math.sin((lx + lz) * 0.011) * 2.4;
      let y = -0.35 + Math.min(1, outRect / 35) * (1.2 + Math.max(0, hillWave));

      // Carve tranquil valley lake depression along north/east/west arc
      if (radial > lakeInner && radial < lakeOuter) {
        const t = (radial - lakeInner) / (lakeOuter - lakeInner);
        const bowl = Math.sin(t * Math.PI);
        y -= bowl * 5.2;
      }

      pos.setY(i, y);
    }
    terrainGeo.computeVertexNormals();

    this.meadowTexture.repeat.set(36, 36);
    const terrain = new THREE.Mesh(terrainGeo, this.meadowMat);
    terrain.position.set(cx, 0, cz);
    terrain.receiveShadow = true;
    this.dynamicDisposables.push(terrainGeo);
    this.envGroup.add(terrain);

    // Valley Lake Water Ring at y = -1.6
    const lakeGeo = new THREE.RingGeometry(
      Math.max(40, lakeInner - 18),
      lakeOuter + 24,
      64
    );
    lakeGeo.rotateX(-Math.PI * 0.5);
    const lake = new THREE.Mesh(lakeGeo, this.lakeMat);
    lake.position.set(cx, -1.6, cz);
    lake.receiveShadow = true;
    this.dynamicDisposables.push(lakeGeo);
    this.envGroup.add(lake);

    // Subtle moonlight sheen reflection path across the lake surface in night mode
    const moonDir = SUN_MOON_DIRS.night;
    const moonLen = Math.hypot(moonDir[0], moonDir[2]) || 1;
    const sheenMidR = (lakeInner + lakeOuter) * 0.5;
    const sheenGeo = new THREE.PlaneGeometry(58, 128);
    sheenGeo.rotateX(-Math.PI * 0.5);
    const sheen = new THREE.Mesh(sheenGeo, this.lakeSheenMat);
    sheen.position.set(
      cx + (moonDir[0] / moonLen) * sheenMidR,
      -1.56,
      cz + (moonDir[2] / moonLen) * sheenMidR
    );
    sheen.rotation.y = Math.atan2(moonDir[0], moonDir[2]);
    sheen.visible = this.theme === 'night';
    this.lakeSheenMesh = sheen;
    this.dynamicDisposables.push(sheenGeo);
    this.envGroup.add(sheen);
  }

  private buildMountainsAndFuji(cx: number, cz: number): void {
    const rng = createSeededRng(7711);

    // Outer back ring (~360..440m) and mid ring (~260..340m)
    const rings: Array<{
      count: number;
      minR: number;
      maxR: number;
      minH: number;
      maxH: number;
      mat: THREE.Material;
    }> = [
      { count: 24, minR: 350, maxR: 430, minH: 48, maxH: 92, mat: this.mountainBackMat },
      { count: 22, minR: 255, maxR: 330, minH: 26, maxH: 54, mat: this.mountainMidMat },
    ];

    const mountainGroup = new THREE.Group();
    mountainGroup.name = 'DistantMountains';

    for (const ring of rings) {
      for (let i = 0; i < ring.count; i++) {
        const theta = (i / ring.count) * Math.PI * 2 + (rng() - 0.5) * 0.14;
        const r = ring.minR + rng() * (ring.maxR - ring.minR);
        const mx = cx + Math.sin(theta) * r;
        const mz = cz + Math.cos(theta) * r;

        // Leave a clear panoramic framing corridor due North for Mt. Fuji!
        if (mz < cz - 220 && Math.abs(mx - cx) < 95) {
          continue;
        }

        const height = ring.minH + rng() * (ring.maxH - ring.minH);
        const radius = height * (1.15 + rng() * 0.45);
        const geo = new THREE.ConeGeometry(radius, height, 7);
        this.dynamicDisposables.push(geo);

        const peak = new THREE.Mesh(geo, ring.mat);
        peak.position.set(mx, height * 0.42 - 3, mz);
        peak.rotation.y = rng() * Math.PI;
        peak.scale.set(1.2 + rng() * 0.4, 1, 0.9 + rng() * 0.4);
        mountainGroup.add(peak);
      }
    }

    const mergedMountains = mergeStaticMeshesInGroup(mountainGroup);
    this.dynamicDisposables.push(...mergedMountains);
    this.envGroup.add(mountainGroup);

    // Iconic Snow-Capped Mt. Fuji on North Horizon (z ≈ cz - 350, height ≈ 85m)
    const fujiGroup = new THREE.Group();
    fujiGroup.position.set(cx, -2.5, cz - 350);

    const fujiH = 85;
    const baseSlopeGeo = new THREE.CylinderGeometry(20, 118, fujiH * 0.72, 24);
    const snowCapGeo = new THREE.CylinderGeometry(12.5, 42, fujiH * 0.34, 24);
    const craterLipGeo = new THREE.CylinderGeometry(12.5, 13.8, 3.2, 24);
    this.dynamicDisposables.push(baseSlopeGeo, snowCapGeo, craterLipGeo);

    const baseSlope = new THREE.Mesh(baseSlopeGeo, this.fujiSlopeMat);
    baseSlope.position.y = fujiH * 0.36;

    const snowCap = new THREE.Mesh(snowCapGeo, this.fujiSnowMat);
    snowCap.position.y = fujiH * 0.72 + fujiH * 0.12;

    const craterLip = new THREE.Mesh(craterLipGeo, this.fujiSnowMat);
    craterLip.position.y = fujiH * 0.99;

    fujiGroup.add(baseSlope, snowCap, craterLip);
    this.envGroup.add(fujiGroup);
  }

  private buildClouds(cx: number, cz: number): void {
    const rng = createSeededRng(2026);
    const puffGeo = new THREE.SphereGeometry(1, 10, 8);
    this.dynamicDisposables.push(puffGeo);

    this.clouds = [];
    const cloudCount = 30;
    let totalPuffs = 0;

    for (let i = 0; i < cloudCount; i++) {
      const angle = (i / cloudCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const dist = 165 + rng() * 220;
      const x = cx + Math.cos(angle) * dist;
      const z = cz + Math.sin(angle) * dist;
      const y = 66 + rng() * 48;

      const puffCount = 2 + Math.floor(rng() * 2);
      const puffs: CloudPuff[] = [];
      for (let p = 0; p < puffCount; p++) {
        const scaleX = 12 + rng() * 16;
        const scaleY = 4.2 + rng() * 3.8;
        const scaleZ = 8 + rng() * 9;
        puffs.push({
          offsetX: (p - 0.5) * 11,
          offsetY: (rng() - 0.5) * 2.2,
          offsetZ: (rng() - 0.5) * 5,
          scaleX,
          scaleY,
          scaleZ,
          instanceIndex: totalPuffs++,
        });
      }

      this.clouds.push({
        speed: 0.7 + rng() * 1.1,
        baseZ: z,
        x,
        y,
        puffs,
      });
    }

    if (totalPuffs > 0) {
      const mesh = new THREE.InstancedMesh(puffGeo, this.cloudMat, totalPuffs);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      this.scratchQuat.identity();
      for (const c of this.clouds) {
        for (const p of c.puffs) {
          this.scratchPos.set(c.x + p.offsetX, c.y + p.offsetY, c.baseZ + p.offsetZ);
          this.scratchScale.set(p.scaleX, p.scaleY, p.scaleZ);
          this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
          mesh.setMatrixAt(p.instanceIndex, this.scratchMat);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;

      this.cloudMesh = mesh;
      this.dynamicDisposables.push(mesh);
      this.cloudGroup.add(mesh);
    } else {
      this.cloudMesh = null;
    }
  }

  private buildFloraAndLanterns(
    cx: number,
    cz: number,
    promHalfW: number,
    promHalfD: number
  ): void {
    const rng = createSeededRng(9090);
    const lakeInner = Math.max(promHalfW, promHalfD) + 52;
    const lakeOuter = lakeInner + 68;

    const sampleTreeSpot = (minGap: number, maxGap: number): [number, number] | null => {
      const spanW = promHalfW + maxGap;
      const spanD = promHalfD + maxGap;
      for (let attempt = 0; attempt < 30; attempt++) {
        const x = (rng() * 2 - 1) * spanW;
        const z = (rng() * 2 - 1) * spanD;

        // Ensure strictly outside promenade bounds (+minGap buffer)
        if (Math.abs(x) < promHalfW + minGap && Math.abs(z) < promHalfD + minGap) {
          continue;
        }

        // Skip lake depression band
        const radial = Math.hypot(x, z);
        if (radial > lakeInner - 10 && radial < lakeOuter + 6) {
          continue;
        }
        return [cx + x, cz + z];
      }
      return null;
    };

    // A. ~95 Pine & Cypress Trees (InstancedMesh trunks + 2-tier foliage cones)
    const pineCount = 95;
    const pineSpots: Array<{ x: number; z: number; scale: number; yaw: number; color: number }> = [];
    const pineGreens = [0x4c6e57, 0x5b7c62, 0x3f5d49, 0x67856b];
    for (let i = 0; i < pineCount; i++) {
      const spot = sampleTreeSpot(10, 74);
      if (!spot) continue;
      pineSpots.push({
        x: spot[0],
        z: spot[1],
        scale: 0.85 + rng() * 0.75,
        yaw: rng() * Math.PI * 2,
        color: pineGreens[i % pineGreens.length],
      });
    }

    if (pineSpots.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 7);
      trunkGeo.translate(0, 1.3, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b513d, roughness: 0.9 });

      const tier1Geo = new THREE.ConeGeometry(2.1, 4.4, 8);
      tier1Geo.translate(0, 4.1, 0);
      const tier2Geo = new THREE.ConeGeometry(1.55, 3.6, 8);
      tier2Geo.translate(0, 6.2, 0);
      const foliageMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
      });

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pineSpots.length);
      const tier1Inst = new THREE.InstancedMesh(tier1Geo, foliageMat, pineSpots.length);
      const tier2Inst = new THREE.InstancedMesh(tier2Geo, foliageMat, pineSpots.length);
      trunkInst.castShadow = false;
      tier1Inst.castShadow = false;
      tier2Inst.castShadow = false;
      tier1Inst.receiveShadow = true;
      tier2Inst.receiveShadow = true;

      const col = new THREE.Color();
      for (let i = 0; i < pineSpots.length; i++) {
        const p = pineSpots[i];
        this.scratchPos.set(p.x, -0.1, p.z);
        this.scratchEuler.set(0, p.yaw, 0);
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchScale.setScalar(p.scale);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);

        trunkInst.setMatrixAt(i, this.scratchMat);
        tier1Inst.setMatrixAt(i, this.scratchMat);
        tier2Inst.setMatrixAt(i, this.scratchMat);

        col.setHex(p.color);
        tier1Inst.setColorAt(i, col);
        col.offsetHSL(0, 0, 0.04);
        tier2Inst.setColorAt(i, col);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      tier1Inst.instanceMatrix.needsUpdate = true;
      tier2Inst.instanceMatrix.needsUpdate = true;
      if (tier1Inst.instanceColor) tier1Inst.instanceColor.needsUpdate = true;
      if (tier2Inst.instanceColor) tier2Inst.instanceColor.needsUpdate = true;

      this.dynamicDisposables.push(
        trunkGeo,
        trunkMat,
        tier1Geo,
        tier2Geo,
        foliageMat,
        trunkInst,
        tier1Inst,
        tier2Inst
      );
      this.floraGroup.add(trunkInst, tier1Inst, tier2Inst);
    }

    // B. ~55 Blooming Japanese Sakura Trees (dark cedar trunks + 3-puff pink/cream canopy)
    const sakuraCount = 55;
    const sakuraSpots: Array<{ x: number; z: number; scale: number; yaw: number; color: number }> = [];
    const sakuraPinks = [0xf2c6cf, 0xf6d8de, 0xf8e6ea, 0xebb7c3];
    for (let i = 0; i < sakuraCount; i++) {
      const spot = sampleTreeSpot(6, 48);
      if (!spot) continue;
      sakuraSpots.push({
        x: spot[0],
        z: spot[1],
        scale: 0.9 + rng() * 0.55,
        yaw: rng() * Math.PI * 2,
        color: sakuraPinks[i % sakuraPinks.length],
      });
    }

    if (sakuraSpots.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 2.8, 7);
      trunkGeo.translate(0, 1.4, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x523d31, roughness: 0.9 });

      const canopyGeo = new THREE.SphereGeometry(2.15, 10, 8);
      canopyGeo.scale(1.25, 0.78, 1.15);
      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.0,
      });

      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, sakuraSpots.length);
      const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, sakuraSpots.length * 3);
      trunkInst.castShadow = true;
      canopyInst.castShadow = true;
      canopyInst.receiveShadow = true;

      const col = new THREE.Color();
      for (let i = 0; i < sakuraSpots.length; i++) {
        const s = sakuraSpots[i];
        this.scratchPos.set(s.x, -0.1, s.z);
        this.scratchEuler.set(0, s.yaw, 0);
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchScale.setScalar(s.scale);
        this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
        trunkInst.setMatrixAt(i, this.scratchMat);

        const offsets: Array<[number, number, number, number]> = [
          [0, 3.8, 0, 1.0],
          [1.2, 3.3, 0.7, 0.78],
          [-1.1, 3.4, -0.8, 0.82],
        ];
        for (let k = 0; k < 3; k++) {
          const [ox, oy, oz, cs] = offsets[k];
          const cos = Math.cos(s.yaw);
          const sin = Math.sin(s.yaw);
          const wx = s.x + (ox * cos + oz * sin) * s.scale;
          const wz = s.z + (-ox * sin + oz * cos) * s.scale;
          this.scratchPos.set(wx, oy * s.scale - 0.1, wz);
          this.scratchScale.setScalar(s.scale * cs);
          this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
          const idx = i * 3 + k;
          canopyInst.setMatrixAt(idx, this.scratchMat);
          col.setHex(s.color);
          canopyInst.setColorAt(idx, col);
        }
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      canopyInst.instanceMatrix.needsUpdate = true;
      if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;

      this.dynamicDisposables.push(
        trunkGeo,
        trunkMat,
        canopyGeo,
        canopyMat,
        trunkInst,
        canopyInst
      );
      this.floraGroup.add(trunkInst, canopyInst);
    }

    // C. ~24 Warm Stone Garden Lanterns (Toro) lining the promenade exterior
    const lanternCount = 24;
    const lanternPositions: Array<[number, number]> = [];
    const perSide = 6;
    for (let i = 0; i < perSide; i++) {
      const t = ((i + 0.5) / perSide - 0.5) * 2;
      lanternPositions.push([cx + t * (promHalfW - 4), cz - (promHalfD + 2.2)]);
      lanternPositions.push([cx + t * (promHalfW - 4), cz + (promHalfD + 2.2)]);
      lanternPositions.push([cx - (promHalfW + 2.2), cz + t * (promHalfD - 4)]);
      lanternPositions.push([cx + (promHalfW + 2.2), cz + t * (promHalfD - 4)]);
    }

    const postGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.35, 6);
    postGeo.translate(0, 0.675, 0);
    const capGeo = new THREE.ConeGeometry(0.62, 0.48, 4);
    capGeo.rotateY(Math.PI * 0.25);
    capGeo.translate(0, 1.88, 0);
    const coreGeo = new THREE.BoxGeometry(0.38, 0.38, 0.38);
    coreGeo.translate(0, 1.5, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.85 });

    const postInst = new THREE.InstancedMesh(postGeo, stoneMat, lanternCount);
    const capInst = new THREE.InstancedMesh(capGeo, stoneMat, lanternCount);
    const coreInst = new THREE.InstancedMesh(coreGeo, this.lanternCoreMat, lanternCount);
    postInst.castShadow = true;
    capInst.castShadow = true;

    this.scratchScale.set(1, 1, 1);
    this.scratchEuler.set(0, 0, 0);
    this.scratchQuat.setFromEuler(this.scratchEuler);

    for (let i = 0; i < lanternCount; i++) {
      const [lx, lz] = lanternPositions[i];
      this.scratchPos.set(lx, -0.02, lz);
      this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      postInst.setMatrixAt(i, this.scratchMat);
      capInst.setMatrixAt(i, this.scratchMat);
      coreInst.setMatrixAt(i, this.scratchMat);
    }
    postInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    coreInst.instanceMatrix.needsUpdate = true;

    this.dynamicDisposables.push(
      postGeo,
      capGeo,
      coreGeo,
      stoneMat,
      postInst,
      capInst,
      coreInst
    );
    this.floraGroup.add(postInst, capInst, coreInst);

    // D. ~150 Gentle Drifting Sakura Petals around the terrace
    const petalCount = 150;
    const petalGeo = new THREE.PlaneGeometry(0.26, 0.15);
    this.petalMesh = new THREE.InstancedMesh(petalGeo, this.petalMat, petalCount);
    this.petalMesh.frustumCulled = false;
    this.dynamicDisposables.push(petalGeo, this.petalMesh);
    this.floraGroup.add(this.petalMesh);

    this.petals = [];
    const petalSpan = this.arenaSpan * 0.65;
    for (let i = 0; i < petalCount; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = promHalfW + 2 + rng() * 36;
      const px = cx + Math.cos(angle) * Math.min(petalSpan, dist);
      const pz = cz + Math.sin(angle) * Math.min(petalSpan, dist);
      this.petals.push({
        x: px,
        y: 1.5 + rng() * 18,
        z: pz,
        vx: 1.1 + rng() * 1.4,
        vy: -(0.45 + rng() * 0.65),
        vz: 0.4 + (rng() - 0.5) * 1.2,
        rx: rng() * Math.PI * 2,
        ry: rng() * Math.PI * 2,
        rz: rng() * Math.PI * 2,
        spinX: (rng() - 0.5) * 2.4,
        spinY: (rng() - 0.5) * 2.4,
        phase: rng() * Math.PI * 2,
      });
    }
    this.scratchScale.set(1, 1, 1);
  }

  private createSkyTexture(theme: SceneryTheme): THREE.CanvasTexture {
    const w = theme === 'night' ? 1024 : 512;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (theme === 'day') {
      grad.addColorStop(0.0, '#4a86c5');
      grad.addColorStop(0.36, '#95c5ea');
      grad.addColorStop(0.55, '#e8f0f6');
      grad.addColorStop(1.0, '#dce8f4');
    } else if (theme === 'sunset') {
      grad.addColorStop(0.0, '#28305a');
      grad.addColorStop(0.34, '#c96d6d');
      grad.addColorStop(0.54, '#f3b87a');
      grad.addColorStop(1.0, '#f0c29e');
    } else {
      grad.addColorStop(0.0, '#060b18');
      grad.addColorStop(0.35, '#0f1c36');
      grad.addColorStop(0.54, '#1b2c4e');
      grad.addColorStop(1.0, '#131d33');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (theme === 'night') {
      // Subtle diagonal Milky Way glow band across upper hemisphere
      ctx.save();
      ctx.translate(w * 0.5, h * 0.24);
      ctx.rotate(-0.22);
      const bandGrad = ctx.createLinearGradient(0, -64, 0, 64);
      bandGrad.addColorStop(0.0, 'rgba(130, 170, 235, 0)');
      bandGrad.addColorStop(0.5, 'rgba(148, 184, 242, 0.08)');
      bandGrad.addColorStop(1.0, 'rgba(130, 170, 235, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(-w, -64, w * 2, 128);
      ctx.restore();

      const rng = createSeededRng(31415);
      const starColors = [
        [235, 244, 255],
        [205, 224, 255],
        [255, 242, 214],
      ] as const;
      for (let i = 0; i < 760; i++) {
        const sx = rng() * w;
        const sy = rng() * (h * 0.49);
        const r = 0.55 + rng() * 1.35;
        const alpha = 0.25 + rng() * 0.72;
        const [cr, cg, cb] = starColors[i % starColors.length];
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();

        // Soft glint halo on brightest stars
        if (i < 26) {
          const glint = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 4.5);
          glint.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.55)`);
          glint.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
          ctx.fillStyle = glint;
          ctx.beginPath();
          ctx.arc(sx, sy, r * 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createMeadowTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#86a378';
    ctx.fillRect(0, 0, size, size);

    const rng = createSeededRng(5512);
    for (let i = 0; i < 2400; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 2 + rng() * 7;
      ctx.fillStyle =
        rng() > 0.5 ? 'rgba(116, 146, 102, 0.22)' : 'rgba(154, 182, 134, 0.20)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createHaloTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.28, 'rgba(255, 245, 215, 0.45)');
    grad.addColorStop(0.65, 'rgba(255, 235, 195, 0.12)');
    grad.addColorStop(1.0, 'rgba(255, 235, 195, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private clearDynamic(): void {
    while (this.envGroup.children.length > 0) {
      this.envGroup.remove(this.envGroup.children[0]);
    }
    while (this.floraGroup.children.length > 0) {
      this.floraGroup.remove(this.floraGroup.children[0]);
    }
    while (this.cloudGroup.children.length > 0) {
      this.cloudGroup.remove(this.cloudGroup.children[0]);
    }
    this.clouds = [];
    this.cloudMesh = null;
    this.petals = [];
    this.petalMesh = null;
    this.lakeSheenMesh = null;

    for (const item of this.dynamicDisposables) {
      item.dispose();
    }
    this.dynamicDisposables.length = 0;
  }

  public dispose(): void {
    this.clearDynamic();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
