import * as THREE from 'three';
import type { CourseProp, SceneryTheme } from '../../types/domino';
import { mergeStaticMeshesInGroup } from './geometryMerge';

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
  private readonly perimeterGlowGroup = new THREE.Group();
  private readonly trussGroup = new THREE.Group();
  private propsGroup: THREE.Group | null = null;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly propDisposables: Array<{ dispose: () => void }> = [];
  private readonly propMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

  private readonly terraceAccentMat: THREE.MeshStandardMaterial;
  private readonly terraceGlowMat: THREE.MeshBasicMaterial;
  private readonly muralUplightMat: THREE.MeshStandardMaterial;
  private theme: SceneryTheme = 'day';

  private bounds: VenueBounds = { ...DEFAULT_BOUNDS };
  private floorMesh: THREE.Mesh | null = null;
  private courtOverlayMesh: THREE.Mesh | null = null;

  private woodTexture: THREE.CanvasTexture;
  private courtTexture: THREE.CanvasTexture;

  private activeLightOffset: [number, number, number] = [38, 58, 34];
  private readonly shadowExtent = 68; // half-width of shadow frustum (~136m total)
  private readonly shadowMapSize = 2048;
  private lastShadowSnappedX = Number.NaN;
  private lastShadowSnappedZ = Number.NaN;

  constructor(initialBounds?: VenueBounds) {
    this.group.name = 'StudioVenue';
    if (initialBounds) {
      this.bounds = { ...initialBounds };
    }

    // 1. Open-air sunlit exhibition lighting
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0xcab59c, 1.05);
    this.hemiLight.position.set(0, 45, 0);
    this.group.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7e8, 1.7);
    this.keyLight.position.set(38, 58, 34);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 190;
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

    // 2. Procedural textures & shared night-reactive accent materials
    this.woodTexture = this.createWoodPlankTexture();
    this.courtTexture = this.createCourtLinesTexture();
    this.terraceAccentMat = new THREE.MeshStandardMaterial({
      color: 0xd9b37c,
      emissive: 0xffb347,
      emissiveIntensity: 0,
      roughness: 0.34,
      metalness: 0.22,
    });
    this.terraceGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffc670,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.muralUplightMat = new THREE.MeshStandardMaterial({
      color: 0xf6deb3,
      emissive: 0xffc466,
      emissiveIntensity: 0,
      roughness: 0.32,
      metalness: 0.18,
    });
    this.disposables.push(
      this.woodTexture,
      this.courtTexture,
      this.terraceAccentMat,
      this.terraceGlowMat,
      this.muralUplightMat
    );

    // 3. Static sub-groups
    this.group.add(this.floorGroup);
    this.group.add(this.perimeterGroup);
    this.perimeterGlowGroup.visible = false;
    this.group.add(this.perimeterGlowGroup);
    this.group.add(this.trussGroup);

    this.rebuildEnvironment();
  }

  public setSceneryTheme(theme: SceneryTheme): void {
    this.theme = theme;

    if (theme === 'day') {
      this.keyLight.color.setHex(0xfff7e8);
      this.keyLight.intensity = 1.7;
      this.activeLightOffset = [38, 58, 34];
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(0xcab59c);
      this.hemiLight.intensity = 1.05;
      this.fillLight.color.setHex(0xdcebff);
      this.fillLight.intensity = 0.58;

      this.terraceAccentMat.emissiveIntensity = 0;
      this.muralUplightMat.emissiveIntensity = 0;
      this.terraceGlowMat.opacity = 0;
      this.perimeterGlowGroup.visible = false;
    } else if (theme === 'sunset') {
      this.keyLight.color.setHex(0xffb574);
      this.keyLight.intensity = 1.85;
      this.activeLightOffset = [62, 24, 38];
      this.hemiLight.color.setHex(0xffd6b3);
      this.hemiLight.groundColor.setHex(0x6b5b7a);
      this.hemiLight.intensity = 0.95;
      this.fillLight.color.setHex(0x93a8d4);
      this.fillLight.intensity = 0.55;

      this.terraceAccentMat.emissiveIntensity = 0.55;
      this.muralUplightMat.emissiveIntensity = 0.5;
      this.terraceGlowMat.opacity = 0.08;
      this.perimeterGlowGroup.visible = true;
    } else {
      // 'night'
      this.keyLight.color.setHex(0xbfd8ff);
      this.keyLight.intensity = 1.05;
      this.activeLightOffset = [30, 52, -32];
      this.hemiLight.color.setHex(0x3b537a);
      this.hemiLight.groundColor.setHex(0x283244);
      this.hemiLight.intensity = 0.78;
      this.fillLight.color.setHex(0xffcb8c);
      this.fillLight.intensity = 0.45;

      this.terraceAccentMat.emissiveIntensity = 1.55;
      this.muralUplightMat.emissiveIntensity = 1.65;
      this.terraceGlowMat.opacity = 0.22;
      this.perimeterGlowGroup.visible = true;
    }

    this.lastShadowSnappedX = Number.NaN;
    this.lastShadowSnappedZ = Number.NaN;
    const tx = this.keyLight.target.position.x;
    const tz = this.keyLight.target.position.z;
    this.keyLight.position.set(
      tx + this.activeLightOffset[0],
      this.activeLightOffset[1],
      tz + this.activeLightOffset[2]
    );
  }

  /**
   * Adjusts venue size, perimeter curbs, and shadow focus for a course.
   */
  public fitToBounds(bounds: VenueBounds): void {
    this.bounds = { ...bounds };
    this.rebuildEnvironment();
    this.lastShadowSnappedX = Number.NaN;
    this.lastShadowSnappedZ = Number.NaN;
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    this.updateShadowFocus(cx, cz);
  }

  /**
   * Moves the directional shadow frustum to follow the active camera focus
   * while snapping to shadow-map texels to prevent edge shimmering.
   * Returns true if the snapped shadow frustum moved and needs a re-render.
   */
  public updateShadowFocus(focusX: number, focusZ: number): boolean {
    const texelSize = (this.shadowExtent * 2) / this.shadowMapSize;
    const snappedX = Math.round(focusX / texelSize) * texelSize;
    const snappedZ = Math.round(focusZ / texelSize) * texelSize;

    if (
      snappedX === this.lastShadowSnappedX &&
      snappedZ === this.lastShadowSnappedZ
    ) {
      return false;
    }

    this.lastShadowSnappedX = snappedX;
    this.lastShadowSnappedZ = snappedZ;

    this.keyLight.target.position.set(snappedX, 0, snappedZ);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position.set(
      snappedX + this.activeLightOffset[0],
      this.activeLightOffset[1],
      snappedZ + this.activeLightOffset[2]
    );
    return true;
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

    const merged = mergeStaticMeshesInGroup(group);
    this.propDisposables.push(...merged);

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
      container.rotation.order = 'YXZ';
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

        // Warm night uplight accent strips along the mural border trim (zero extra lights)
        const lightH = 0.032;
        const lightW = 0.09;
        const lightY = sy * 0.5 + 0.024;
        const tbLightGeo = new THREE.BoxGeometry(sx + borderW * 0.6, lightH, lightW);
        const lrLightGeo = new THREE.BoxGeometry(lightW, lightH, sz + borderW * 0.6);
        this.propDisposables.push(tbLightGeo, lrLightGeo);

        const topLight = new THREE.Mesh(tbLightGeo, this.muralUplightMat);
        topLight.position.set(0, lightY, sz * 0.5 + borderW * 0.45);
        const botLight = new THREE.Mesh(tbLightGeo, this.muralUplightMat);
        botLight.position.set(0, lightY, -(sz * 0.5 + borderW * 0.45));
        const leftLight = new THREE.Mesh(lrLightGeo, this.muralUplightMat);
        leftLight.position.set(-(sx * 0.5 + borderW * 0.45), lightY, 0);
        const rightLight = new THREE.Mesh(lrLightGeo, this.muralUplightMat);
        rightLight.position.set(sx * 0.5 + borderW * 0.45, lightY, 0);

        container.add(topLight, botLight, leftLight, rightLight);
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
    this.clearGroup(this.perimeterGlowGroup);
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

    // Warm sunlit maple wooden exhibition terrace (top exactly at y = 0)
    const floorGeo = new THREE.BoxGeometry(width, 0.04, depth);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.woodTexture,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.disposables.push(floorGeo, floorMat);
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.position.set(cx, -0.02, cz);
    this.floorMesh.receiveShadow = true;
    this.floorGroup.add(this.floorMesh);

    // Subtle court markings just above wood terrace
    const courtGeo = new THREE.PlaneGeometry(width * 0.94, depth * 0.94);
    courtGeo.rotateX(-Math.PI * 0.5);
    const courtMat = new THREE.MeshBasicMaterial({
      map: this.courtTexture,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.disposables.push(courtGeo, courtMat);
    this.courtOverlayMesh = new THREE.Mesh(courtGeo, courtMat);
    this.courtOverlayMesh.position.set(cx, 0.004, cz);
    this.floorGroup.add(this.courtOverlayMesh);

    // Clean natural limestone promenade border (+8m wide around wood terrace)
    const promW = width + 16;
    const promD = depth + 16;
    const promGeo = new THREE.BoxGeometry(promW, 0.24, promD);
    const promMat = new THREE.MeshStandardMaterial({
      color: 0xdcd6c9,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.disposables.push(promGeo, promMat);
    const promenade = new THREE.Mesh(promGeo, promMat);
    promenade.position.set(cx, -0.145, cz);
    promenade.receiveShadow = true;
    this.floorGroup.add(promenade);

    this.buildPerimeterCurbs(cx, cz, promW, promD);
    this.perimeterGlowGroup.visible = this.theme !== 'day';
  }

  private buildPerimeterCurbs(cx: number, cz: number, promW: number, promD: number): void {
    const baseH = 0.34;
    const railH = 0.18;
    const curbT = 0.42;

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xd5cec0,
      roughness: 0.86,
      metalness: 0.02,
    });
    const cedarMat = new THREE.MeshStandardMaterial({
      color: 0x7c5c44,
      roughness: 0.72,
      metalness: 0.04,
    });
    this.disposables.push(stoneMat, cedarMat);

    const nsStoneGeo = new THREE.BoxGeometry(promW + curbT * 2, baseH, curbT);
    const ewStoneGeo = new THREE.BoxGeometry(curbT, baseH, promD);
    const nsRailGeo = new THREE.BoxGeometry(promW + curbT * 2.1, railH, curbT * 1.15);
    const ewRailGeo = new THREE.BoxGeometry(curbT * 1.15, railH, promD);
    this.disposables.push(nsStoneGeo, ewStoneGeo, nsRailGeo, ewRailGeo);

    const halfW = promW * 0.5 + curbT * 0.5;
    const halfD = promD * 0.5 + curbT * 0.5;
    const baseY = -0.02 + baseH * 0.5;
    const railY = -0.02 + baseH + railH * 0.5;

    for (const sign of [-1, 1]) {
      const nsBase = new THREE.Mesh(nsStoneGeo, stoneMat);
      nsBase.position.set(cx, baseY, cz + sign * halfD);
      nsBase.castShadow = true;
      nsBase.receiveShadow = true;

      const nsRail = new THREE.Mesh(nsRailGeo, cedarMat);
      nsRail.position.set(cx, railY, cz + sign * halfD);
      nsRail.castShadow = true;
      nsRail.receiveShadow = true;

      const ewBase = new THREE.Mesh(ewStoneGeo, stoneMat);
      ewBase.position.set(cx + sign * halfW, baseY, cz);
      ewBase.castShadow = true;
      ewBase.receiveShadow = true;

      const ewRail = new THREE.Mesh(ewRailGeo, cedarMat);
      ewRail.position.set(cx + sign * halfW, railY, cz);
      ewRail.castShadow = true;
      ewRail.receiveShadow = true;

      this.perimeterGroup.add(nsBase, nsRail, ewBase, ewRail);
    }

    // Subtle warm perimeter LED strips tucked under the inner curb rail + promenade glow strips
    const stripH = 0.045;
    const stripT = 0.06;
    const stripY = -0.02 + baseH - 0.03;
    const innerHalfW = halfW - curbT * 0.5 - stripT * 0.5;
    const innerHalfD = halfD - curbT * 0.5 - stripT * 0.5;

    const nsStripGeo = new THREE.BoxGeometry(promW, stripH, stripT);
    const ewStripGeo = new THREE.BoxGeometry(stripT, stripH, promD);
    const nsGlowGeo = new THREE.PlaneGeometry(promW, 1.35);
    nsGlowGeo.rotateX(-Math.PI * 0.5);
    const ewGlowGeo = new THREE.PlaneGeometry(1.35, promD);
    ewGlowGeo.rotateX(-Math.PI * 0.5);
    this.disposables.push(nsStripGeo, ewStripGeo, nsGlowGeo, ewGlowGeo);

    for (const sign of [-1, 1]) {
      const nsStrip = new THREE.Mesh(nsStripGeo, this.terraceAccentMat);
      nsStrip.position.set(cx, stripY, cz + sign * innerHalfD);
      const ewStrip = new THREE.Mesh(ewStripGeo, this.terraceAccentMat);
      ewStrip.position.set(cx + sign * innerHalfW, stripY, cz);
      this.perimeterGroup.add(nsStrip, ewStrip);

      const nsGlow = new THREE.Mesh(nsGlowGeo, this.terraceGlowMat);
      nsGlow.position.set(cx, -0.018, cz + sign * (innerHalfD - 0.65));
      const ewGlow = new THREE.Mesh(ewGlowGeo, this.terraceGlowMat);
      ewGlow.position.set(cx + sign * (innerHalfW - 0.65), -0.018, cz);
      this.perimeterGlowGroup.add(nsGlow, ewGlow);
    }

    // Terrace-border accent bollards along the stone promenade seam (+3.5m outside wood terrace)
    const terraceHalfW = (promW - 16) * 0.5 + 1.2;
    const terraceHalfD = (promD - 16) * 0.5 + 1.2;
    const bollardGeo = new THREE.BoxGeometry(0.45, 0.06, 0.14);
    const bollardSideGeo = new THREE.BoxGeometry(0.14, 0.06, 0.45);
    this.disposables.push(bollardGeo, bollardSideGeo);

    const perSide = 6;
    for (let i = 0; i < perSide; i++) {
      const t = ((i + 0.5) / perSide - 0.5) * 2;
      for (const sign of [-1, 1]) {
        const nsMarker = new THREE.Mesh(bollardGeo, this.terraceAccentMat);
        nsMarker.position.set(cx + t * (terraceHalfW - 2), 0.005, cz + sign * terraceHalfD);
        const ewMarker = new THREE.Mesh(bollardSideGeo, this.terraceAccentMat);
        ewMarker.position.set(cx + sign * terraceHalfW, 0.005, cz + t * (terraceHalfD - 2));
        this.perimeterGroup.add(nsMarker, ewMarker);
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
    this.clearGroup(this.perimeterGlowGroup);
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
