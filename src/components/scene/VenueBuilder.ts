import * as THREE from 'three';
import type { CourseProp } from '../../types/domino';

export interface VenueBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const DEFAULT_BOUNDS: VenueBounds = {
  minX: -90,
  maxX: 90,
  minZ: -90,
  maxZ: 90,
};

const PROP_DEFAULT_COLORS: Record<CourseProp['type'], number> = {
  stair_step: 0xd2b48c,
  bridge_deck: 0xdcc5a0,
  pillar: 0x64748b,
  ramp: 0xc5a276,
  ball_chute: 0x536b82,
  seesaw_base: 0x3f4a59,
  podium: 0x6b5b53,
  mural_frame: 0x28313e,
};

export class VenueBuilder {
  public readonly group = new THREE.Group();
  public readonly keyLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;

  private readonly floorGroup = new THREE.Group();
  private readonly perimeterGroup = new THREE.Group();
  private readonly trussGroup = new THREE.Group();
  private propsGroup: THREE.Group | null = null;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly propDisposables: Array<{ dispose: () => void }> = [];
  private readonly propMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

  private bounds: VenueBounds = { ...DEFAULT_BOUNDS };
  private floorMesh: THREE.Mesh | null = null;
  private courtOverlayMesh: THREE.Mesh | null = null;
  private apronMesh: THREE.Mesh | null = null;

  private woodTexture: THREE.CanvasTexture;
  private courtTexture: THREE.CanvasTexture;
  private bannerTexture: THREE.CanvasTexture;

  private readonly shadowExtent = 68; // half-width of shadow frustum (~136m total)
  private readonly shadowMapSize = 2048;

  constructor(initialBounds?: VenueBounds) {
    this.group.name = 'StudioVenue';
    if (initialBounds) {
      this.bounds = { ...initialBounds };
    }

    // 1. Studio Lighting (bright Japanese TV-special gymnasium)
    this.hemiLight = new THREE.HemisphereLight(0xfffaf0, 0xd8bea0, 1.1);
    this.hemiLight.position.set(0, 45, 0);
    this.group.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ea, 1.65);
    this.keyLight.position.set(36, 56, 32);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 160;
    this.keyLight.shadow.camera.left = -this.shadowExtent;
    this.keyLight.shadow.camera.right = this.shadowExtent;
    this.keyLight.shadow.camera.top = this.shadowExtent;
    this.keyLight.shadow.camera.bottom = -this.shadowExtent;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.02;
    this.group.add(this.keyLight);
    this.group.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight(0xdcebff, 0.58);
    this.fillLight.position.set(-42, 34, -36);
    this.group.add(this.fillLight);

    // 2. Procedural textures
    this.woodTexture = this.createWoodPlankTexture();
    this.courtTexture = this.createCourtLinesTexture();
    this.bannerTexture = this.createStudioBannerTexture();
    this.disposables.push(this.woodTexture, this.courtTexture, this.bannerTexture);

    // 3. Static sub-groups
    this.group.add(this.floorGroup);
    this.group.add(this.perimeterGroup);
    this.group.add(this.trussGroup);

    this.rebuildEnvironment();
  }

  /**
   * Adjusts venue size, perimeter barriers, trusses, and shadow focus for a course.
   */
  public fitToBounds(bounds: VenueBounds): void {
    this.bounds = { ...bounds };
    this.rebuildEnvironment();
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    this.updateShadowFocus(cx, cz);
  }

  /**
   * Moves the directional shadow frustum to follow the active camera focus
   * while snapping to shadow-map texels to prevent edge shimmering.
   */
  public updateShadowFocus(focusX: number, focusZ: number): void {
    const texelSize = (this.shadowExtent * 2) / this.shadowMapSize;
    const snappedX = Math.round(focusX / texelSize) * texelSize;
    const snappedZ = Math.round(focusZ / texelSize) * texelSize;

    this.keyLight.target.position.set(snappedX, 0, snappedZ);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position.set(snappedX + 36, 56, snappedZ + 32);
  }

  /**
   * Builds Three.js meshes for course structural props.
   */
  public buildCourseProps(props: CourseProp[]): THREE.Group {
    this.clearProps();

    const group = new THREE.Group();
    group.name = 'CourseProps';

    for (const prop of props) {
      const meshGroup = this.createPropObject(prop);
      group.add(meshGroup);
    }

    this.propsGroup = group;
    this.group.add(group);
    return group;
  }

  private createPropObject(prop: CourseProp): THREE.Object3D {
    const [sx, sy, sz] = prop.size;
    const baseColor = prop.color ?? PROP_DEFAULT_COLORS[prop.type];

    const container = new THREE.Group();
    container.name = `Prop_${prop.type}_${prop.id}`;
    container.position.set(prop.position[0], prop.position[1], prop.position[2]);
    if (prop.rotation) {
      container.rotation.set(prop.rotation[0], prop.rotation[1], prop.rotation[2]);
    }

    switch (prop.type) {
      case 'stair_step': {
        const mat = this.getPropMaterial(baseColor, 0.6, 0.05);
        const trimMat = this.getPropMaterial(0xb68d52, 0.38, 0.3);
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(geo);
        const step = new THREE.Mesh(geo, mat);
        step.castShadow = true;
        step.receiveShadow = true;
        container.add(step);

        // Subtle brushed-brass accent collar just below top face (never coplanar)
        const stripH = Math.min(0.05, sy * 0.16);
        const stripGeo = new THREE.BoxGeometry(sx * 1.01, stripH, sz * 1.01);
        this.propDisposables.push(stripGeo);
        const strip = new THREE.Mesh(stripGeo, trimMat);
        strip.position.y = sy * 0.5 - stripH * 0.5 - 0.006;
        strip.receiveShadow = true;
        container.add(strip);
        break;
      }

      case 'bridge_deck': {
        const deckMat = this.getPropMaterial(baseColor, 0.5, 0.1);
        const railMat = this.getPropMaterial(0x334155, 0.4, 0.55);

        const deckGeo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(deckGeo);
        const deck = new THREE.Mesh(deckGeo, deckMat);
        deck.castShadow = true;
        deck.receiveShadow = true;
        container.add(deck);

        // Low side curbs along the bridge length (Z or X whichever is longer)
        const railHeight = 0.16;
        const railThick = 0.08;
        if (sz >= sx) {
          const railGeo = new THREE.BoxGeometry(railThick, railHeight, sz);
          this.propDisposables.push(railGeo);
          for (const sign of [-1, 1]) {
            const rail = new THREE.Mesh(railGeo, railMat);
            rail.position.set(sign * (sx * 0.5 - railThick * 0.5), sy * 0.5 + railHeight * 0.5, 0);
            rail.castShadow = true;
            rail.receiveShadow = true;
            container.add(rail);
          }
        } else {
          const railGeo = new THREE.BoxGeometry(sx, railHeight, railThick);
          this.propDisposables.push(railGeo);
          for (const sign of [-1, 1]) {
            const rail = new THREE.Mesh(railGeo, railMat);
            rail.position.set(0, sy * 0.5 + railHeight * 0.5, sign * (sz * 0.5 - railThick * 0.5));
            rail.castShadow = true;
            rail.receiveShadow = true;
            container.add(rail);
          }
        }
        break;
      }

      case 'pillar': {
        const colMat = this.getPropMaterial(baseColor, 0.42, 0.5);
        const footMat = this.getPropMaterial(0x1e293b, 0.45, 0.6);

        const radius = Math.min(sx, sz) * 0.42;
        const colGeo = new THREE.CylinderGeometry(radius, radius * 1.08, sy, 14);
        this.propDisposables.push(colGeo);
        const col = new THREE.Mesh(colGeo, colMat);
        col.castShadow = true;
        col.receiveShadow = true;
        container.add(col);

        const capH = Math.min(0.18, sy * 0.12);
        const footGeo = new THREE.BoxGeometry(sx * 1.15, capH, sz * 1.15);
        this.propDisposables.push(footGeo);
        const foot = new THREE.Mesh(footGeo, footMat);
        foot.position.y = -sy * 0.5 + capH * 0.5;
        foot.castShadow = true;
        foot.receiveShadow = true;
        container.add(foot);
        break;
      }

      case 'ramp': {
        const rampMat = this.getPropMaterial(baseColor, 0.5, 0.12);
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(geo);
        const ramp = new THREE.Mesh(geo, rampMat);
        ramp.castShadow = true;
        ramp.receiveShadow = true;
        container.add(ramp);
        break;
      }

      case 'ball_chute': {
        const chuteMat = this.getPropMaterial(baseColor, 0.36, 0.5);
        const railMat = this.getPropMaterial(0x7d92a8, 0.32, 0.55);
        const baseGeo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(baseGeo);
        const base = new THREE.Mesh(baseGeo, chuteMat);
        base.castShadow = true;
        base.receiveShadow = true;
        container.add(base);

        // Side guide walls for the steel ball
        const wallH = Math.max(0.24, sy * 1.8);
        const wallT = Math.min(0.09, sx * 0.14);
        if (sz >= sx) {
          const wallGeo = new THREE.BoxGeometry(wallT, wallH, sz);
          this.propDisposables.push(wallGeo);
          for (const sign of [-1, 1]) {
            const wall = new THREE.Mesh(wallGeo, railMat);
            wall.position.set(sign * (sx * 0.5 - wallT * 0.5), sy * 0.5 + wallH * 0.5, 0);
            wall.castShadow = true;
            wall.receiveShadow = true;
            container.add(wall);
          }
        } else {
          const wallGeo = new THREE.BoxGeometry(sx, wallH, wallT);
          this.propDisposables.push(wallGeo);
          for (const sign of [-1, 1]) {
            const wall = new THREE.Mesh(wallGeo, railMat);
            wall.position.set(0, sy * 0.5 + wallH * 0.5, sign * (sz * 0.5 - wallT * 0.5));
            wall.castShadow = true;
            wall.receiveShadow = true;
            container.add(wall);
          }
        }
        break;
      }

      case 'seesaw_base': {
        const standMat = this.getPropMaterial(baseColor, 0.42, 0.48);
        const axleMat = this.getPropMaterial(0xc9a86a, 0.28, 0.72);

        const bodyGeo = new THREE.CylinderGeometry(sx * 0.16, sx * 0.48, sy, 4);
        bodyGeo.rotateY(Math.PI * 0.25);
        this.propDisposables.push(bodyGeo);
        const stand = new THREE.Mesh(bodyGeo, standMat);
        stand.castShadow = true;
        stand.receiveShadow = true;
        container.add(stand);

        const axleGeo = new THREE.CylinderGeometry(0.11, 0.11, Math.max(sx, sz) * 0.9, 12);
        axleGeo.rotateX(Math.PI * 0.5);
        this.propDisposables.push(axleGeo);
        const axle = new THREE.Mesh(axleGeo, axleMat);
        axle.position.y = sy * 0.45;
        axle.castShadow = true;
        container.add(axle);
        break;
      }

      case 'podium': {
        const bodyMat = this.getPropMaterial(baseColor, 0.52, 0.12);
        const goldMat = this.getPropMaterial(0xb68d52, 0.32, 0.65);

        const bodyGeo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(bodyGeo);
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.castShadow = true;
        body.receiveShadow = true;
        container.add(body);

        const trimH = Math.min(0.12, sy * 0.18);
        const trimGeo = new THREE.BoxGeometry(sx * 1.04, trimH, sz * 1.04);
        this.propDisposables.push(trimGeo);
        const trim = new THREE.Mesh(trimGeo, goldMat);
        // Offset collar slightly below body top so top faces are never coplanar
        trim.position.y = sy * 0.5 - trimH * 0.5 - 0.008;
        trim.castShadow = true;
        trim.receiveShadow = true;
        container.add(trim);
        break;
      }

      case 'mural_frame': {
        const frameMat = this.getPropMaterial(baseColor, 0.48, 0.28);
        const accentMat = this.getPropMaterial(0x8c7355, 0.48, 0.18);

        const baseGeo = new THREE.BoxGeometry(sx, sy, sz);
        this.propDisposables.push(baseGeo);
        const frame = new THREE.Mesh(baseGeo, frameMat);
        frame.receiveShadow = true;
        frame.castShadow = true;
        container.add(frame);

        // Border trim around the mural canvas plinth
        const borderH = sy + 0.04;
        const borderW = 0.28;
        const tbGeo = new THREE.BoxGeometry(sx + borderW * 2, borderH, borderW);
        const lrGeo = new THREE.BoxGeometry(borderW, borderH, sz);
        this.propDisposables.push(tbGeo, lrGeo);

        const topBar = new THREE.Mesh(tbGeo, accentMat);
        topBar.position.z = sz * 0.5 + borderW * 0.5;
        topBar.receiveShadow = true;
        const botBar = new THREE.Mesh(tbGeo, accentMat);
        botBar.position.z = -(sz * 0.5 + borderW * 0.5);
        botBar.receiveShadow = true;

        const leftBar = new THREE.Mesh(lrGeo, accentMat);
        leftBar.position.x = -(sx * 0.5 + borderW * 0.5);
        leftBar.receiveShadow = true;
        const rightBar = new THREE.Mesh(lrGeo, accentMat);
        rightBar.position.x = sx * 0.5 + borderW * 0.5;
        rightBar.receiveShadow = true;

        container.add(topBar, botBar, leftBar, rightBar);
        break;
      }
    }

    return container;
  }

  private getPropMaterial(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}`;
    let mat = this.propMaterialCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.propMaterialCache.set(key, mat);
    }
    return mat;
  }

  private rebuildEnvironment(): void {
    this.clearGroup(this.floorGroup);
    this.clearGroup(this.perimeterGroup);
    this.clearGroup(this.trussGroup);

    const pad = 28;
    const minX = this.bounds.minX - pad;
    const maxX = this.bounds.maxX + pad;
    const minZ = this.bounds.minZ - pad;
    const maxZ = this.bounds.maxZ + pad;

    const width = Math.max(110, maxX - minX);
    const depth = Math.max(110, maxZ - minZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    // Update wood plank tiling density (~8m per repeat)
    this.woodTexture.repeat.set(Math.max(8, Math.round(width / 9)), Math.max(8, Math.round(depth / 9)));

    // Main gymnasium maple floor
    const floorGeo = new THREE.PlaneGeometry(width, depth);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.woodTexture,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.disposables.push(floorGeo, floorMat);
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.position.set(cx, 0, cz);
    this.floorMesh.receiveShadow = true;
    this.floorGroup.add(this.floorMesh);

    // Court lines overlay just above wood floor
    const courtGeo = new THREE.PlaneGeometry(width * 0.94, depth * 0.94);
    courtGeo.rotateX(-Math.PI * 0.5);
    const courtMat = new THREE.MeshBasicMaterial({
      map: this.courtTexture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.disposables.push(courtGeo, courtMat);
    this.courtOverlayMesh = new THREE.Mesh(courtGeo, courtMat);
    this.courtOverlayMesh.position.set(cx, 0.005, cz);
    this.floorGroup.add(this.courtOverlayMesh);

    // Surrounding studio rubber apron outside the wood court
    const apronGeo = new THREE.PlaneGeometry(width + 180, depth + 180);
    apronGeo.rotateX(-Math.PI * 0.5);
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.disposables.push(apronGeo, apronMat);
    this.apronMesh = new THREE.Mesh(apronGeo, apronMat);
    this.apronMesh.position.set(cx, -0.04, cz);
    this.apronMesh.receiveShadow = true;
    this.floorGroup.add(this.apronMesh);

    this.buildPerimeterBarriers(cx, cz, width, depth);
    this.buildOverheadTrusses(cx, cz, width, depth);
  }

  private buildPerimeterBarriers(cx: number, cz: number, width: number, depth: number): void {
    const barrierH = 1.65;
    const barrierT = 0.45;

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.55,
      metalness: 0.35,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      map: this.bannerTexture,
      roughness: 0.45,
      metalness: 0.05,
    });
    const standMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.78,
      metalness: 0.1,
    });
    this.disposables.push(frameMat, bannerMat, standMat);

    // Four perimeter padded studio boards
    const nsGeo = new THREE.BoxGeometry(width + barrierT * 2, barrierH, barrierT);
    const ewGeo = new THREE.BoxGeometry(barrierT, barrierH, depth);
    this.disposables.push(nsGeo, ewGeo);

    const northWall = new THREE.Mesh(nsGeo, [frameMat, frameMat, frameMat, frameMat, bannerMat, frameMat]);
    northWall.position.set(cx, barrierH * 0.5, cz - depth * 0.5 - barrierT * 0.5);
    northWall.castShadow = true;
    northWall.receiveShadow = true;

    const southWall = new THREE.Mesh(nsGeo, [frameMat, frameMat, frameMat, frameMat, frameMat, bannerMat]);
    southWall.position.set(cx, barrierH * 0.5, cz + depth * 0.5 + barrierT * 0.5);
    southWall.castShadow = true;
    southWall.receiveShadow = true;

    const westWall = new THREE.Mesh(ewGeo, [bannerMat, frameMat, frameMat, frameMat, frameMat, frameMat]);
    westWall.position.set(cx - width * 0.5 - barrierT * 0.5, barrierH * 0.5, cz);
    westWall.castShadow = true;
    westWall.receiveShadow = true;

    const eastWall = new THREE.Mesh(ewGeo, [frameMat, bannerMat, frameMat, frameMat, frameMat, frameMat]);
    eastWall.position.set(cx + width * 0.5 + barrierT * 0.5, barrierH * 0.5, cz);
    eastWall.castShadow = true;
    eastWall.receiveShadow = true;

    this.perimeterGroup.add(northWall, southWall, westWall, eastWall);

    // Background tiered studio spectator / gallery risers on North & East/West edges for depth
    const riserSteps = 3;
    for (let i = 0; i < riserSteps; i++) {
      const stepH = 1.4;
      const stepD = 3.2;
      const y = stepH * (i + 0.5);
      const offsetZ = depth * 0.5 + 4.5 + i * stepD;
      const riserGeo = new THREE.BoxGeometry(width * 0.82, stepH, stepD);
      this.disposables.push(riserGeo);

      const northRiser = new THREE.Mesh(riserGeo, standMat);
      northRiser.position.set(cx, y, cz - offsetZ);
      northRiser.receiveShadow = true;
      this.perimeterGroup.add(northRiser);
    }

    // Corner studio camera/lighting towers
    const cornerH = Math.max(22, Math.min(46, Math.max(width, depth) * 0.2)) + 1;
    const towerGeo = new THREE.BoxGeometry(1.8, cornerH, 1.8);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.4,
      metalness: 0.7,
    });
    this.disposables.push(towerGeo, towerMat);

    const corners: Array<[number, number]> = [
      [cx - width * 0.5 - 2.2, cz - depth * 0.5 - 2.2],
      [cx + width * 0.5 + 2.2, cz - depth * 0.5 - 2.2],
      [cx - width * 0.5 - 2.2, cz + depth * 0.5 + 2.2],
      [cx + width * 0.5 + 2.2, cz + depth * 0.5 + 2.2],
    ];
    for (const [tx, tz] of corners) {
      const tower = new THREE.Mesh(towerGeo, towerMat);
      tower.position.set(tx, cornerH * 0.5, tz);
      this.perimeterGroup.add(tower);
    }
  }

  private buildOverheadTrusses(cx: number, cz: number, width: number, depth: number): void {
    const trussHeight = Math.max(22, Math.min(46, Math.max(width, depth) * 0.2));
    const trussMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.35,
      metalness: 0.78,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.7,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfff3c4,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    this.disposables.push(trussMat, housingMat, lampMat);

    const beamGeo = new THREE.BoxGeometry(width + 6, 0.9, 1.1);
    const housingGeo = new THREE.BoxGeometry(1.9, 0.55, 1.3);
    const lampGeo = new THREE.PlaneGeometry(1.6, 0.95);
    lampGeo.rotateX(Math.PI * 0.5);
    this.disposables.push(beamGeo, housingGeo, lampGeo);

    const beamCount = 4;
    for (let i = 0; i < beamCount; i++) {
      const t = (i + 0.5) / beamCount - 0.5;
      const z = cz + t * depth * 0.82;

      const beam = new THREE.Mesh(beamGeo, trussMat);
      beam.position.set(cx, trussHeight, z);
      this.trussGroup.add(beam);

      // Hang 5 studio LED banks per truss beam
      const lampCount = 5;
      for (let j = 0; j < lampCount; j++) {
        const lt = (j + 0.5) / lampCount - 0.5;
        const x = cx + lt * width * 0.82;

        const housing = new THREE.Mesh(housingGeo, housingMat);
        housing.position.set(x, trussHeight - 0.75, z);
        this.trussGroup.add(housing);

        const lens = new THREE.Mesh(lampGeo, lampMat);
        lens.position.set(x, trussHeight - 1.04, z);
        this.trussGroup.add(lens);
      }
    }
  }

  private createWoodPlankTexture(): THREE.CanvasTexture {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#d8a66c';
    ctx.fillRect(0, 0, size, size);

    const plankRows = 16;
    const plankH = size / plankRows;
    const plankCols = 4;
    const plankW = size / plankCols;

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let row = 0; row < plankRows; row++) {
      const rowOffset = (row % 2) * (plankW * 0.5);
      for (let col = -1; col <= plankCols; col++) {
        const x = col * plankW + rowOffset;
        const y = row * plankH;

        const hueShift = (rand() - 0.5) * 6;
        const lightShift = (rand() - 0.5) * 8;
        ctx.fillStyle = `hsl(${33 + hueShift}, 55%, ${63 + lightShift}%)`;
        ctx.fillRect(x, y, plankW, plankH);

        // Subtle maple grain streaks
        ctx.strokeStyle = `rgba(120, 72, 28, ${0.06 + rand() * 0.06})`;
        ctx.lineWidth = 1.2;
        for (let g = 0; g < 6; g++) {
          const gy = y + ((g + 0.5) / 6) * plankH + (rand() - 0.5) * 3;
          ctx.beginPath();
          ctx.moveTo(x + 2, gy);
          ctx.bezierCurveTo(
            x + plankW * 0.33,
            gy + (rand() - 0.5) * 4,
            x + plankW * 0.66,
            gy + (rand() - 0.5) * 4,
            x + plankW - 2,
            gy
          );
          ctx.stroke();
        }

        // Plank seam
        ctx.strokeStyle = 'rgba(105, 65, 30, 0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, plankW, plankH);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createCourtLinesTexture(): THREE.CanvasTexture {
    const size = 2048;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    const pad = 110;
    const w = size - pad * 2;
    const h = size - pad * 2;

    // Outer navy court border
    ctx.strokeStyle = 'rgba(30, 58, 138, 0.65)';
    ctx.lineWidth = 12;
    ctx.strokeRect(pad, pad, w, h);

    // Inner crisp white court lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 8;
    ctx.strokeRect(pad + 44, pad + 44, w - 88, h - 88);

    // Center dividing line
    ctx.beginPath();
    ctx.moveTo(pad + 44, size * 0.5);
    ctx.lineTo(size - pad - 44, size * 0.5);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, 210, 0, Math.PI * 2);
    ctx.stroke();

    // Inner muted slate court ring
    ctx.strokeStyle = 'rgba(92, 114, 138, 0.35)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, 165, 0, Math.PI * 2);
    ctx.stroke();

    // Three-point / end court arcs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(size * 0.5, pad + 44, 340, 0, Math.PI);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(size * 0.5, size - pad - 44, 340, Math.PI, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createStudioBannerTexture(): THREE.CanvasTexture {
    const w = 1024;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Minimalist dark-slate & warm-wood architectural studio surround
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#273244');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#17202e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle warm oak top molding & brushed brass lower trim
    ctx.fillStyle = '#a88356';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = '#b68d52';
    ctx.fillRect(0, 12, w, 3);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, h - 10, w, 10);

    // Clean architectural panel seams
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x, h - 10);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      target.remove(target.children[0]);
    }
  }

  private clearProps(): void {
    if (this.propsGroup) {
      this.group.remove(this.propsGroup);
      this.propsGroup = null;
    }
    for (const item of this.propDisposables) {
      item.dispose();
    }
    this.propDisposables.length = 0;
  }

  public dispose(): void {
    this.clearProps();
    this.clearGroup(this.floorGroup);
    this.clearGroup(this.perimeterGroup);
    this.clearGroup(this.trussGroup);

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;

    for (const mat of this.propMaterialCache.values()) {
      mat.dispose();
    }
    this.propMaterialCache.clear();
  }
}
