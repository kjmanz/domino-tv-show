import * as THREE from 'three';
import type { LandmarkDefinition, SceneryTheme } from '../../types/domino';
import { mergeStaticMeshesInGroup } from './geometryMerge';

const PALETTE = {
  limestoneCream: 0xe8e0d0,
  sandstone: 0xd6c19e,
  warmCedar: 0x7c5c44,
  darkRoof: 0x363e4a,
  kyotoVermilion: 0xb5483d,
  whitePlaster: 0xf3efe8,
  canalWater: 0x5e829c,
  weatheredIron: 0x5a636e,
  mutedBrass: 0xc89e54,
  marbleIvory: 0xf6f3ed,
  stoneGray: 0x8b95a3,
  tokyoVermilion: 0xb84a3e,
  tokyoIvory: 0xf4efe6,
  shojiWarm: 0xf5e6c8,
  windowDark: 0x29323f,
  sandArena: 0xddccb2,
} as const;

const UP_AXIS = new THREE.Vector3(0, 1, 0);

interface ReactiveEmissiveEntry {
  mat: THREE.MeshStandardMaterial;
  day: number;
  sunset: number;
  night: number;
}

/**
 * Builds 19 architectural-diorama World Heritage & Japanese landmark 3D models
 * in a calm matte palette with accurate pass-through clearances for dominoes.
 */
export class LandmarkBuilder {
  public readonly group = new THREE.Group();

  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly reactiveEmissives: ReactiveEmissiveEntry[] = [];
  private readonly uplightMeshes: THREE.Mesh[] = [];
  private readonly uplightMat: THREE.MeshBasicMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private currentTheme: SceneryTheme = 'day';

  constructor() {
    this.group.name = 'CourseLandmarks';
    this.uplightMat = new THREE.MeshBasicMaterial({
      color: 0xffcb77,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
  }

  public buildLandmarks(landmarks: LandmarkDefinition[]): void {
    this.clear();

    for (const def of landmarks) {
      const excludeSet = new Set<THREE.Object3D>();
      const obj = this.createLandmark(def, excludeSet);
      const merged = mergeStaticMeshesInGroup(obj, excludeSet);
      this.disposables.push(...merged);
      obj.name = `Landmark_${def.type}_${def.id}`;
      obj.position.set(def.position[0], def.position[1], def.position[2]);
      obj.rotation.y = def.rotationY ?? 0;
      const scale = def.scale ?? 1;
      obj.scale.set(scale, scale, scale);
      this.group.add(obj);
    }

    this.setSceneryTheme(this.currentTheme);
  }

  public setSceneryTheme(theme: SceneryTheme): void {
    this.currentTheme = theme;
    for (let i = 0; i < this.reactiveEmissives.length; i++) {
      const entry = this.reactiveEmissives[i];
      entry.mat.emissiveIntensity =
        theme === 'night'
          ? entry.night
          : theme === 'sunset'
            ? entry.sunset
            : entry.day;
    }

    this.uplightMat.opacity =
      theme === 'night' ? 0.36 : theme === 'sunset' ? 0.14 : 0;
    const showUplights = theme !== 'day';
    for (let i = 0; i < this.uplightMeshes.length; i++) {
      this.uplightMeshes[i].visible = showUplights;
    }
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.uplightMeshes.length = 0;
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.uplightMat.dispose();
    this.reactiveEmissives.length = 0;
    for (const mat of this.materialCache.values()) {
      mat.dispose();
    }
    this.materialCache.clear();
  }

  private getMat(
    color: number,
    roughness = 0.65,
    metalness = 0.08,
    emissive = 0x000000,
    emissiveIntensity = 0
  ): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}`;
    let mat = this.materialCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive,
        emissiveIntensity,
      });
      this.materialCache.set(key, mat);
    }
    return mat;
  }

  private getReactiveMat(
    tag: string,
    color: number,
    emissive: number,
    intensities: { day: number; sunset: number; night: number },
    roughness = 0.45,
    metalness = 0.1
  ): THREE.MeshStandardMaterial {
    const key = `reactive_${tag}_${color}_${emissive}`;
    let mat = this.materialCache.get(key);
    if (!mat) {
      const initial =
        this.currentTheme === 'night'
          ? intensities.night
          : this.currentTheme === 'sunset'
            ? intensities.sunset
            : intensities.day;
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive,
        emissiveIntensity: initial,
      });
      this.materialCache.set(key, mat);
      this.reactiveEmissives.push({ mat, ...intensities });
    }
    return mat;
  }

  private addHeroUplightRing(
    parent: THREE.Object3D,
    innerR: number,
    outerR: number,
    excludeSet: Set<THREE.Object3D>,
    y = 0.035
  ): void {
    const geo = this.trackGeo(new THREE.RingGeometry(innerR, outerR, 36));
    geo.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, this.uplightMat);
    mesh.position.set(0, y, 0);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = this.currentTheme !== 'day';
    parent.add(mesh);
    this.uplightMeshes.push(mesh);
    excludeSet.add(mesh);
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
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  private addCylinder(
    parent: THREE.Object3D,
    rTop: number,
    rBot: number,
    h: number,
    segments: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rotY = 0,
    castShadow = true,
    receiveShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, segments)),
      mat
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  private addStrut(
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    rTop: number,
    rBot: number,
    mat: THREE.Material,
    segments = 6
  ): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const mesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(rTop, rBot, len, segments)),
      mat
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    if (len > 0.0001) {
      mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private addGableRoof(
    parent: THREE.Object3D,
    width: number,
    height: number,
    depth: number,
    baseY: number,
    mat: THREE.Material,
    axis: 'z' | 'x' = 'z'
  ): void {
    const shape = new THREE.Shape();
    const hw = width * 0.5;
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(0, height);
    shape.closePath();

    const geo = this.trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
      })
    );
    geo.translate(0, 0, -depth * 0.5);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = baseY;
    if (axis === 'x') {
      mesh.rotation.y = Math.PI * 0.5;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  private createLandmark(
    def: LandmarkDefinition,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const root = new THREE.Group();
    switch (def.type) {
      case 'torii_gate':
        return this.buildToriiGate(root, excludeSet);
      case 'machiya_house':
        return this.buildMachiyaHouse(root, def);
      case 'pagoda_5':
        return this.buildPagoda5(root, excludeSet);
      case 'japanese_castle':
        return this.buildJapaneseCastle(root, excludeSet);
      case 'euro_townhouse':
        return this.buildEuroTownhouse(root, def);
      case 'clock_tower':
        return this.buildClockTower(root, excludeSet);
      case 'canal_water':
        return this.buildCanalWater(root, def);
      case 'arch_bridge':
        return this.buildArchBridge(root, def);
      case 'colosseum':
        return this.buildColosseum(root, excludeSet);
      case 'aqueduct':
        return this.buildAqueduct(root, def);
      case 'parthenon':
        return this.buildParthenon(root, excludeSet);
      case 'arc_de_triomphe':
        return this.buildArcDeTriomphe(root, excludeSet);
      case 'eiffel_tower':
        return this.buildEiffelTower(root, excludeSet);
      case 'pyramid':
        return this.buildPyramid(root, excludeSet);
      case 'obelisk':
        return this.buildObelisk(root, excludeSet);
      case 'taj_mahal':
        return this.buildTajMahal(root, excludeSet);
      case 'great_wall_tower':
        return this.buildGreatWallTower(root);
      case 'tokyo_tower':
        return this.buildTokyoTower(root, excludeSet);
      case 'tokyo_building':
        return this.buildTokyoBuilding(root, def);
    }
  }

  /**
   * 1. Torii Gate: twin pillars at x = ±1.9 (clearWidth >= 3.4, clearHeight >= 3.6) along Z.
   */
  private buildToriiGate(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const vermilion = this.getMat(PALETTE.kyotoVermilion, 0.52, 0.06);
    const roof = this.getMat(PALETTE.darkRoof, 0.58, 0.15);
    const brass = this.getMat(PALETTE.mutedBrass, 0.35, 0.65);
    const lanternGlow = this.getReactiveMat(
      'torii_uplight',
      PALETTE.shojiWarm,
      0xffb347,
      { day: 0, sunset: 0.45, night: 1.35 },
      0.4,
      0.05
    );

    for (const sign of [-1, 1]) {
      const px = sign * 1.9;
      this.addCylinder(root, 0.22, 0.25, 0.52, 12, px, 0.26, 0, roof);
      this.addCylinder(root, 0.16, 0.18, 4.15, 14, px, 2.35, 0, vermilion);
      // Small pillar base collar glow
      this.addCylinder(root, 0.29, 0.31, 0.06, 12, px, 0.53, 0, lanternGlow, 0, false, false);
    }

    // Nuki tie beam (bottom at y = 3.64 >= 3.6)
    this.addBox(root, 4.7, 0.2, 0.22, 0, 3.74, 0, vermilion);
    // Kasagi & Shim木 upper crossbeams
    this.addBox(root, 5.2, 0.2, 0.32, 0, 4.34, 0, vermilion);
    this.addBox(root, 5.65, 0.16, 0.42, 0, 4.5, 0, roof);
    // Center tablet
    this.addBox(root, 0.44, 0.54, 0.18, 0, 4.02, 0, roof);
    this.addBox(root, 0.5, 0.6, 0.12, 0, 4.02, 0, brass);
    this.addHeroUplightRing(root, 2.1, 3.0, excludeSet);
    return root;
  }

  /**
   * 2. Machiya House: Kyoto wooden townhouse.
   */
  private buildMachiyaHouse(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, d] = def.size ?? [4.5, 4.0, 5.5];
    const cedar = this.getMat(def.color ?? PALETTE.warmCedar, 0.72, 0.04);
    const roof = this.getMat(PALETTE.darkRoof, 0.62, 0.12);
    const stone = this.getMat(PALETTE.stoneGray, 0.78, 0.05);
    const shoji = this.getReactiveMat(
      'machiya_shoji',
      PALETTE.shojiWarm,
      0xffe0a3,
      { day: 0.22, sunset: 0.72, night: 1.55 },
      0.5,
      0.02
    );

    this.addBox(root, w * 1.04, 0.24, d * 1.04, 0, 0.12, 0, stone);
    const wallH = h * 0.68;
    this.addBox(root, w, wallH, d, 0, 0.24 + wallH * 0.5, 0, cedar);

    // Subtle warm shoji window strips front/back & lattice beams
    this.addBox(root, w * 0.72, wallH * 0.3, d + 0.05, 0, 0.24 + wallH * 0.32, 0, shoji, false, false);
    this.addBox(root, w + 0.06, 0.12, d + 0.06, 0, 0.24 + wallH * 0.54, 0, roof);

    // Overhanging gabled roof
    this.addGableRoof(root, w + 0.9, h * 0.36, d + 0.85, 0.24 + wallH, roof, 'z');
    return root;
  }

  /**
   * 3. Pagoda (5-story): ~14m tall at scale 1.
   */
  private buildPagoda5(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const stone = this.getMat(PALETTE.stoneGray, 0.76, 0.05);
    const vermilion = this.getMat(PALETTE.kyotoVermilion, 0.56, 0.06);
    const cedar = this.getMat(PALETTE.warmCedar, 0.68, 0.05);
    const roof = this.getMat(PALETTE.darkRoof, 0.6, 0.15);
    const brass = this.getMat(PALETTE.mutedBrass, 0.32, 0.72);
    const lanternMat = this.getReactiveMat(
      'pagoda_lantern',
      0xffdfa8,
      0xffae42,
      { day: 0.05, sunset: 0.7, night: 1.65 },
      0.42,
      0.04
    );

    this.addBox(root, 5.4, 0.7, 5.4, 0, 0.35, 0, stone);
    this.addBox(root, 4.5, 0.35, 4.5, 0, 0.88, 0, stone);

    let y = 1.05;
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const coreW = 3.2 - t * 1.35;
      const storyH = 1.75 - t * 0.32;
      const roofSpan = coreW + 1.85 - t * 0.35;

      this.addBox(root, coreW, storyH, coreW, 0, y + storyH * 0.5, 0, vermilion);
      this.addBox(root, coreW + 0.12, 0.16, coreW + 0.12, 0, y + 0.12, 0, cedar);
      // Warm eave lantern collar under each story roof
      this.addBox(
        root,
        coreW + 0.18,
        0.12,
        coreW + 0.18,
        0,
        y + storyH - 0.04,
        0,
        lanternMat,
        false,
        false
      );
      this.addCylinder(
        root,
        coreW * 0.54,
        roofSpan * 0.72,
        0.68,
        4,
        0,
        y + storyH + 0.24,
        0,
        roof,
        Math.PI * 0.25
      );
      y += storyH + 0.34;
    }

    // Top roof & Sorin spire (~14m total)
    this.addCylinder(root, 0.24, 1.35, 0.9, 4, 0, y + 0.35, 0, roof, Math.PI * 0.25);
    this.addCylinder(root, 0.06, 0.14, 2.7, 10, 0, y + 2.0, 0, brass);
    this.addHeroUplightRing(root, 3.8, 5.0, excludeSet);
    return root;
  }

  /**
   * 4. Japanese Castle (Himeji-inspired): ~16m tall at scale 1.
   */
  private buildJapaneseCastle(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const stone = this.getMat(PALETTE.stoneGray, 0.8, 0.05);
    const plaster = this.getMat(PALETTE.whitePlaster, 0.62, 0.03);
    const roof = this.getMat(PALETTE.darkRoof, 0.58, 0.14);
    const brass = this.getMat(PALETTE.mutedBrass, 0.35, 0.7);
    const eaveGlow = this.getReactiveMat(
      'castle_eave',
      0xffe0a8,
      0xffc466,
      { day: 0, sunset: 0.45, night: 1.2 },
      0.45,
      0.05
    );

    // Ishigaki battered stone foundation
    this.addCylinder(root, 5.2, 6.5, 3.4, 4, 0, 1.7, 0, stone, Math.PI * 0.25);

    // 4-tier main keep
    let y = 3.4;
    const tiers = [
      { w: 6.4, d: 5.4, h: 2.8, rw: 8.6, rd: 7.4 },
      { w: 5.2, d: 4.4, h: 2.3, rw: 7.2, rd: 6.2 },
      { w: 4.0, d: 3.4, h: 1.9, rw: 5.8, rd: 5.0 },
      { w: 2.9, d: 2.5, h: 1.7, rw: 4.5, rd: 4.0 },
    ];
    for (const tier of tiers) {
      this.addBox(root, tier.w, tier.h, tier.d, 0, y + tier.h * 0.5, 0, plaster);
      this.addBox(
        root,
        tier.w + 0.18,
        0.12,
        tier.d + 0.18,
        0,
        y + tier.h - 0.06,
        0,
        eaveGlow,
        false,
        false
      );
      this.addBox(root, tier.rw, 0.36, tier.rd, 0, y + tier.h + 0.12, 0, roof);
      y += tier.h + 0.28;
    }

    // Top pitched roof + brass shachihoko finials
    this.addGableRoof(root, 4.4, 1.75, 4.0, y, roof, 'z');
    this.addBox(root, 0.4, 0.45, 4.1, 0, y + 1.78, 0, roof);
    this.addBox(root, 0.22, 0.48, 0.22, 0, y + 2.15, 1.75, brass);
    this.addBox(root, 0.22, 0.48, 0.22, 0, y + 2.15, -1.75, brass);

    // Flanking corner watch turrets
    for (const sign of [-1, 1]) {
      const tx = sign * 5.2;
      this.addBox(root, 2.3, 2.2, 2.3, tx, 2.3, 2.8, plaster);
      this.addCylinder(root, 0.3, 2.1, 1.1, 4, tx, 3.9, 2.8, roof, Math.PI * 0.25);
    }
    this.addHeroUplightRing(root, 6.0, 7.6, excludeSet);
    return root;
  }

  /**
   * 5. European Townhouse: pastel/ochre/terracotta/sage stucco + pitched roof.
   */
  private buildEuroTownhouse(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, d] = def.size ?? [4.2, 5.8, 4.8];
    const stucco = this.getMat(def.color ?? PALETTE.limestoneCream, 0.68, 0.03);
    const roof = this.getMat(PALETTE.darkRoof, 0.62, 0.12);
    const plinth = this.getMat(PALETTE.stoneGray, 0.75, 0.05);
    const win = this.getReactiveMat(
      'euro_window',
      PALETTE.windowDark,
      0xffc770,
      { day: 0, sunset: 0.55, night: 1.35 },
      0.4,
      0.2
    );

    this.addBox(root, w * 1.03, 0.45, d * 1.03, 0, 0.225, 0, plinth);
    const wallH = h * 0.68;
    this.addBox(root, w, wallH, d, 0, 0.45 + wallH * 0.5, 0, stucco);

    // Recessed window bays on front/back
    for (const wy of [0.45 + wallH * 0.35, 0.45 + wallH * 0.72]) {
      for (const wx of [-w * 0.25, w * 0.25]) {
        this.addBox(root, w * 0.18, wallH * 0.2, d + 0.06, wx, wy, 0, win, false, false);
      }
    }

    this.addGableRoof(root, w + 0.4, h * 0.28, d + 0.35, 0.45 + wallH, roof, 'z');
    return root;
  }

  /**
   * 6. Clock Tower: ~15m tall with 4-sided clock dials and spire.
   */
  private buildClockTower(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const stone = this.getMat(PALETTE.sandstone, 0.7, 0.05);
    const trim = this.getMat(PALETTE.limestoneCream, 0.65, 0.04);
    const roof = this.getMat(PALETTE.darkRoof, 0.58, 0.16);
    const dial = this.getReactiveMat(
      'clock_dial',
      PALETTE.whitePlaster,
      0xffe4b0,
      { day: 0, sunset: 0.35, night: 1.1 },
      0.45,
      0.04
    );
    const dark = this.getMat(PALETTE.windowDark, 0.4, 0.3);
    const brass = this.getMat(PALETTE.mutedBrass, 0.3, 0.75);

    this.addBox(root, 3.6, 1.0, 3.6, 0, 0.5, 0, stone);
    this.addBox(root, 2.8, 8.8, 2.8, 0, 5.4, 0, stone);
    this.addBox(root, 3.15, 0.45, 3.15, 0, 9.9, 0, trim);

    // Clock faces on all 4 sides
    const dialY = 8.4;
    const faceOffsets: Array<[number, number, number]> = [
      [0, 1.43, 0],
      [0, -1.43, 0],
      [1.43, 0, Math.PI * 0.5],
      [-1.43, 0, Math.PI * 0.5],
    ];
    for (const [fx, fz, ry] of faceOffsets) {
      const faceGeo = this.trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 20));
      faceGeo.rotateX(Math.PI * 0.5);
      const face = new THREE.Mesh(faceGeo, dial);
      face.position.set(fx, dialY, fz);
      face.rotation.y = ry;
      root.add(face);

      const hand = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.08, 0.48, 0.12)),
        dark
      );
      hand.position.set(fx, dialY + 0.1, fz);
      hand.rotation.y = ry;
      root.add(hand);
    }

    // Pointed slate spire + brass finial (~15m total)
    this.addCylinder(root, 0.08, 2.05, 4.4, 4, 0, 12.3, 0, roof, Math.PI * 0.25);
    this.addCylinder(root, 0.04, 0.08, 1.1, 8, 0, 14.9, 0, brass);
    this.addHeroUplightRing(root, 2.5, 3.6, excludeSet);
    return root;
  }

  /**
   * 7. Canal Water: calm slate-blue canal ribbon running along Z with stone embankments.
   */
  private buildCanalWater(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, len] = def.size ?? [6.0, 0.14, 48.0];
    const water = this.getMat(PALETTE.canalWater, 0.22, 0.15);
    const curb = this.getMat(PALETTE.stoneGray, 0.74, 0.05);

    this.addBox(root, w, h, len, 0, h * 0.5, 0, water, false, true);
    for (const sign of [-1, 1]) {
      this.addBox(root, 0.44, 0.34, len, sign * (w * 0.5 + 0.22), 0.17, 0, curb);
    }
    return root;
  }

  /**
   * 8. Arch Bridge: gentle stone footbridge spanning along Z with low side parapets.
   */
  private buildArchBridge(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, len] = def.size ?? [4.2, 1.1, 8.0];
    const stone = this.getMat(PALETTE.limestoneCream, 0.66, 0.05);
    const trim = this.getMat(PALETTE.sandstone, 0.7, 0.05);

    const segments = 12;
    const segLen = len / segments;
    for (let i = 0; i < segments; i++) {
      const t = (i + 0.5) / segments - 0.5; // -0.5..+0.5
      const archFactor = Math.cos(t * Math.PI); // 0 at ends, 1 at center
      const deckY = 0.08 + archFactor * (h - 0.18);
      const z = t * len;

      // Solid deck slab down to subtle arch soffit
      this.addBox(root, w, 0.28, segLen + 0.08, 0, deckY - 0.06, z, stone);
      // Low side parapets leaving inner ~3.5m clear for dominoes
      for (const sign of [-1, 1]) {
        this.addBox(
          root,
          0.28,
          0.42,
          segLen + 0.06,
          sign * (w * 0.5 - 0.14),
          deckY + 0.26,
          z,
          trim
        );
      }
    }
    return root;
  }

  /**
   * 9. Colosseum: circular Roman amphitheater with 4 wide open portals at ±X and ±Z (clearWidth >= 5.0).
   */
  private buildColosseum(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const travertine = this.getMat(PALETTE.limestoneCream, 0.7, 0.05);
    const sandstone = this.getMat(PALETTE.sandstone, 0.74, 0.05);
    const arena = this.getMat(PALETTE.sandArena, 0.88, 0.02);
    const archGlow = this.getReactiveMat(
      'colosseum_arch',
      0xffd699,
      0xffaa44,
      { day: 0, sunset: 0.4, night: 1.2 },
      0.55,
      0.04
    );

    this.addCylinder(root, 8.5, 8.5, 0.08, 32, 0, 0.04, 0, arena, 0, false, true);

    const bays = 24;
    const outerR = 12.6;
    const innerR = 9.8;
    const stepAngle = (Math.PI * 2) / bays;

    for (let i = 0; i < bays; i++) {
      const theta = i * stepAngle;
      // Leave 2 bays centered on each cardinal axis (±X, ±Z) completely open (clearWidth ~ 5.4m)
      const isCardinalPortal =
        Math.abs(Math.sin(theta)) < 0.28 || Math.abs(Math.cos(theta)) < 0.28;
      if (isCardinalPortal) continue;

      const midR = (outerR + innerR) * 0.5;
      const bayGroup = new THREE.Group();
      bayGroup.rotation.y = theta;

      // Stepped inner seating tier
      this.addBox(bayGroup, 2.2, 2.2, 2.2, midR - 1.2, 1.1, 0, sandstone);

      // 3 stacked travertine façade tiers (outer ring) + warm inner arch uplights
      for (let tier = 0; tier < 3; tier++) {
        const ty = tier * 2.7;
        const pierH = 2.15;
        this.addBox(bayGroup, 1.25, pierH, 0.95, outerR, ty + pierH * 0.5, -1.15, travertine);
        this.addBox(bayGroup, 1.25, pierH, 0.95, outerR, ty + pierH * 0.5, 1.15, travertine);
        this.addBox(bayGroup, 1.35, 0.58, 3.25, outerR, ty + pierH + 0.29, 0, travertine);
        this.addBox(
          bayGroup,
          0.35,
          0.22,
          1.25,
          outerR - 0.35,
          ty + 0.14,
          0,
          archGlow,
          false,
          false
        );
      }

      root.add(bayGroup);
    }

    // Upper continuous attic cornice bridging over the 4 ground portals
    for (let k = 0; k < 4; k++) {
      const portalGroup = new THREE.Group();
      portalGroup.rotation.y = k * (Math.PI * 0.5);
      this.addBox(portalGroup, 1.4, 2.2, 5.8, outerR, 7.3, 0, travertine);
      root.add(portalGroup);
    }
    this.addHeroUplightRing(root, 12.8, 14.5, excludeSet);
    return root;
  }

  /**
   * 10. Aqueduct: multi-span Roman stone aqueduct running along Z.
   */
  private buildAqueduct(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, len] = def.size ?? [2.8, 8.5, 38.0];
    const stone = this.getMat(PALETTE.sandstone, 0.72, 0.05);
    const trim = this.getMat(PALETTE.limestoneCream, 0.68, 0.05);
    const water = this.getMat(PALETTE.canalWater, 0.22, 0.15);

    const spanCount = Math.max(3, Math.round(len / 5.4));
    const spanLen = len / spanCount;
    const pierH = h - 1.3;

    for (let i = 0; i <= spanCount; i++) {
      const z = -len * 0.5 + i * spanLen;
      this.addBox(root, w * 0.92, pierH, 1.35, 0, pierH * 0.5, z, stone);
    }

    // Mid-level & upper arch lintels + water channel
    this.addBox(root, w * 0.8, 0.55, len, 0, pierH * 0.52, 0, trim);
    this.addBox(root, w, 1.1, len, 0, pierH + 0.55, 0, trim);
    this.addBox(root, w * 0.55, 0.18, len - 0.4, 0, pierH + 1.05, 0, water, false, true);
    return root;
  }

  /**
   * 11. Parthenon: Greek marble temple (~11x7x16m).
   */
  private buildParthenon(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const marble = this.getMat(PALETTE.marbleIvory, 0.58, 0.06);
    const cream = this.getMat(PALETTE.limestoneCream, 0.64, 0.05);
    const cellaGlow = this.getReactiveMat(
      'parthenon_uplight',
      0xffe6ba,
      0xffc875,
      { day: 0, sunset: 0.35, night: 1.05 },
      0.5,
      0.04
    );

    // 3-stepped stylobate
    this.addBox(root, 11.4, 0.32, 16.4, 0, 0.16, 0, marble);
    this.addBox(root, 10.9, 0.32, 15.9, 0, 0.48, 0, marble);
    this.addBox(root, 10.4, 0.32, 15.4, 0, 0.8, 0, marble);

    const baseY = 0.96;
    const colH = 4.4;
    this.addBox(root, 6.2, colH - 0.15, 10.6, 0, baseY + colH * 0.5, 0, cream);
    this.addBox(root, 6.4, 0.14, 10.8, 0, baseY + 0.07, 0, cellaGlow, false, false);

    // Perimeter Doric columns (6 front/back, 8 sides)
    const xCols = 6;
    const zCols = 8;
    for (let ix = 0; ix < xCols; ix++) {
      const x = -4.5 + (ix / (xCols - 1)) * 9.0;
      for (const z of [-7.0, 7.0]) {
        this.addCylinder(root, 0.27, 0.34, colH, 12, x, baseY + colH * 0.5, z, marble);
      }
    }
    for (let iz = 1; iz < zCols - 1; iz++) {
      const z = -7.0 + (iz / (zCols - 1)) * 14.0;
      for (const x of [-4.5, 4.5]) {
        this.addCylinder(root, 0.27, 0.34, colH, 12, x, baseY + colH * 0.5, z, marble);
      }
    }

    // Entablature & triangular pediment roof
    this.addBox(root, 10.2, 0.72, 15.2, 0, baseY + colH + 0.36, 0, marble);
    this.addGableRoof(root, 10.4, 1.55, 15.4, baseY + colH + 0.72, cream, 'z');
    this.addHeroUplightRing(root, 8.2, 9.8, excludeSet);
    return root;
  }

  /**
   * 12. Arc de Triomphe: ~14.5m x 13m x 6.5m with open central vault along Z (clearWidth >= 8.0, clearHeight >= 8.0).
   */
  private buildArcDeTriomphe(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const limestone = this.getMat(PALETTE.limestoneCream, 0.65, 0.05);
    const relief = this.getMat(PALETTE.sandstone, 0.7, 0.05);
    const arcAccent = this.getReactiveMat(
      'arc_accent',
      0xffe2b0,
      0xffc978,
      { day: 0, sunset: 0.4, night: 1.25 },
      0.45,
      0.05
    );

    // Twin massive piers at x = ±5.65 (width 3.2 -> inner edges at ±4.05 => clearWidth 8.1)
    for (const sign of [-1, 1]) {
      const px = sign * 5.65;
      this.addBox(root, 3.2, 9.2, 6.5, px, 4.6, 0, limestone);
      this.addBox(root, 3.45, 0.7, 6.75, px, 0.35, 0, relief);
      this.addBox(root, 2.2, 2.8, 6.7, px, 5.2, 0, relief);
      // Warm inner vault pier uplight strip
      this.addBox(root, 0.16, 0.18, 5.6, px - sign * 1.64, 0.78, 0, arcAccent, false, false);
    }

    // Upper arch lintel & attic (bottom at y = 8.4 >= 8.0 clearHeight)
    this.addBox(root, 14.5, 1.6, 6.5, 0, 9.2, 0, limestone);
    this.addBox(root, 8.0, 0.14, 5.8, 0, 8.38, 0, arcAccent, false, false);
    this.addBox(root, 15.0, 0.45, 6.95, 0, 10.2, 0, relief);
    this.addBox(root, 14.5, 2.35, 6.5, 0, 11.6, 0, limestone);
    this.addBox(root, 15.1, 0.45, 7.05, 0, 12.95, 0, relief);
    this.addHeroUplightRing(root, 7.4, 9.0, excludeSet);
    return root;
  }

  /**
   * 13. Eiffel Tower: ~26m tall wrought-iron lattice tower with open 4-leg span >= 9.0 along X & Z.
   */
  private buildEiffelTower(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const iron = this.getMat(PALETTE.weatheredIron, 0.46, 0.62);
    const deckMat = this.getMat(PALETTE.darkRoof, 0.5, 0.55);
    const eiffelLights = this.getReactiveMat(
      'eiffel_lights',
      0xfff0c2,
      0xffd166,
      { day: 0, sunset: 0.55, night: 1.8 },
      0.32,
      0.2
    );

    const baseOffset = 5.1; // inner clearance >= 9.4m along both X and Z
    const d1Offset = 2.75;
    const d2Offset = 1.45;
    const d3Offset = 0.62;

    const signs: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];

    for (const [sx, sz] of signs) {
      const p0 = new THREE.Vector3(sx * baseOffset, 0, sz * baseOffset);
      const p1 = new THREE.Vector3(sx * d1Offset, 7.2, sz * d1Offset);
      const p2 = new THREE.Vector3(sx * d2Offset, 13.8, sz * d2Offset);
      const p3 = new THREE.Vector3(sx * d3Offset, 21.5, sz * d3Offset);
      const pTop = new THREE.Vector3(0, 24.4, 0);

      this.addStrut(root, p0, p1, 0.36, 0.52, iron, 6);
      this.addStrut(root, p1, p2, 0.24, 0.34, iron, 6);
      this.addStrut(root, p2, p3, 0.14, 0.22, iron, 6);
      this.addStrut(root, p3, pTop, 0.08, 0.14, iron, 6);

      // Stone foot pads
      this.addBox(root, 1.1, 0.5, 1.1, p0.x, 0.25, p0.z, deckMat);
    }

    // Horizontal cross-girders above clearHeight 4.8m + 1st & 2nd decks
    for (const y of [5.1, 7.2]) {
      const span = y === 5.1 ? 7.6 : 6.4;
      this.addBox(root, span, 0.45, span, 0, y, 0, deckMat);
    }
    this.addBox(root, 6.55, 0.16, 6.55, 0, 7.36, 0, eiffelLights, false, false);
    this.addBox(root, 3.8, 0.62, 3.8, 0, 13.8, 0, deckMat);
    this.addBox(root, 3.95, 0.16, 3.95, 0, 14.0, 0, eiffelLights, false, false);
    this.addBox(root, 1.85, 0.55, 1.85, 0, 21.5, 0, deckMat);
    this.addBox(root, 2.0, 0.16, 2.0, 0, 21.68, 0, eiffelLights, false, false);
    // Broadcast antenna (~26.6m total) + summit beacon
    this.addCylinder(root, 0.03, 0.09, 2.4, 8, 0, 25.5, 0, iron);
    this.addCylinder(root, 0.14, 0.14, 0.26, 10, 0, 26.75, 0, eiffelLights, 0, false, false);
    this.addHeroUplightRing(root, 6.6, 8.2, excludeSet);
    return root;
  }

  /**
   * 14. Giza Pyramid: stepped sandstone plinth + limestone pyramid + cap.
   */
  private buildPyramid(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const limestone = this.getMat(PALETTE.sandstone, 0.78, 0.03);
    const cap = this.getMat(PALETTE.limestoneCream, 0.55, 0.08);
    const plinth = this.getMat(PALETTE.sandArena, 0.84, 0.02);

    this.addBox(root, 16.4, 0.55, 16.4, 0, 0.275, 0, plinth);
    this.addCylinder(root, 0.01, 11.0, 12.5, 4, 0, 0.55 + 6.25, 0, limestone, Math.PI * 0.25);
    this.addCylinder(root, 0.01, 1.85, 2.1, 4, 0, 0.55 + 11.46, 0, cap, Math.PI * 0.25);
    this.addHeroUplightRing(root, 11.2, 13.0, excludeSet);
    return root;
  }

  /**
   * 15. Obelisk: ~12m tall sandstone/granite shaft with brushed-brass pyramidion.
   */
  private buildObelisk(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const stone = this.getMat(PALETTE.sandstone, 0.68, 0.06);
    const plinth = this.getMat(PALETTE.stoneGray, 0.75, 0.06);
    const brass = this.getMat(PALETTE.mutedBrass, 0.3, 0.78);

    this.addBox(root, 2.4, 1.5, 2.4, 0, 0.75, 0, plinth);
    this.addCylinder(root, 0.44, 0.84, 9.2, 4, 0, 1.5 + 4.6, 0, stone, Math.PI * 0.25);
    this.addCylinder(root, 0.01, 0.44, 1.3, 4, 0, 1.5 + 9.2 + 0.65, 0, brass, Math.PI * 0.25);
    this.addHeroUplightRing(root, 1.8, 2.8, excludeSet);
    return root;
  }

  /**
   * 16. Taj Mahal: white marble plinth, grand onion dome, 4 chhatri domes, 4 corner minarets.
   */
  private buildTajMahal(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const marble = this.getMat(PALETTE.marbleIvory, 0.52, 0.08);
    const niche = this.getMat(PALETTE.darkRoof, 0.62, 0.12);
    const brass = this.getMat(PALETTE.mutedBrass, 0.3, 0.78);
    const pool = this.getMat(PALETTE.canalWater, 0.2, 0.16);
    const tajGlow = this.getReactiveMat(
      'taj_uplight',
      0xffe9c7,
      0xffd089,
      { day: 0, sunset: 0.35, night: 1.05 },
      0.48,
      0.04
    );

    // Raised marble plinth
    this.addBox(root, 15.0, 1.1, 15.0, 0, 0.55, 0, marble);
    // Reflecting pool accent strip in front
    this.addBox(root, 2.6, 0.12, 5.2, 0, 1.12, 5.0, pool, false, true);

    // Central mausoleum body + recessed dark arched iwan niches
    this.addBox(root, 7.4, 5.0, 7.4, 0, 3.6, 0, marble);
    this.addBox(root, 2.6, 3.6, 7.52, 0, 3.1, 0, niche, false, false);
    this.addBox(root, 7.52, 3.6, 2.6, 0, 3.1, 0, niche, false, false);
    this.addBox(root, 7.6, 0.14, 7.6, 0, 1.18, 0, tajGlow, false, false);

    // Drum + Grand Onion Dome
    this.addCylinder(root, 2.35, 2.45, 1.5, 20, 0, 6.85, 0, marble);
    const domeGeo = this.trackGeo(new THREE.SphereGeometry(2.35, 22, 16));
    const dome = new THREE.Mesh(domeGeo, marble);
    dome.position.set(0, 8.2, 0);
    dome.scale.set(1, 1.18, 1);
    dome.castShadow = true;
    dome.receiveShadow = true;
    root.add(dome);
    this.addCylinder(root, 0.03, 0.12, 1.5, 8, 0, 11.4, 0, brass);

    // 4 flanking chhatri domes
    const chhatriGeo = this.trackGeo(new THREE.SphereGeometry(0.72, 14, 12));
    for (const [cx, cz] of [
      [-2.4, -2.4],
      [2.4, -2.4],
      [-2.4, 2.4],
      [2.4, 2.4],
    ]) {
      this.addCylinder(root, 0.68, 0.68, 0.9, 8, cx, 6.55, cz, marble);
      const cDome = new THREE.Mesh(chhatriGeo, marble);
      cDome.position.set(cx, 7.15, cz);
      cDome.castShadow = true;
      root.add(cDome);
    }

    // 4 slender corner minarets
    const capGeo = this.trackGeo(new THREE.SphereGeometry(0.42, 12, 10));
    for (const [mx, mz] of [
      [-6.3, -6.3],
      [6.3, -6.3],
      [-6.3, 6.3],
      [6.3, 6.3],
    ]) {
      this.addCylinder(root, 0.34, 0.48, 7.4, 12, mx, 4.8, mz, marble);
      const mCap = new THREE.Mesh(capGeo, marble);
      mCap.position.set(mx, 8.7, mz);
      mCap.castShadow = true;
      root.add(mCap);
    }
    this.addHeroUplightRing(root, 10.2, 12.0, excludeSet);
    return root;
  }

  /**
   * 17. Great Wall Watchtower: open arched gate along Z (clearWidth >= 3.4, clearHeight >= 3.6).
   */
  private buildGreatWallTower(root: THREE.Group): THREE.Group {
    const stone = this.getMat(PALETTE.stoneGray, 0.78, 0.05);
    const cream = this.getMat(PALETTE.limestoneCream, 0.72, 0.04);
    const roof = this.getMat(PALETTE.darkRoof, 0.6, 0.14);

    // Twin gate piers at x = ±2.65 (width 1.8 -> inner clearance 3.5 >= 3.4)
    for (const sign of [-1, 1]) {
      this.addBox(root, 1.8, 4.0, 6.4, sign * 2.65, 2.0, 0, stone);
    }

    // Gate lintel (bottom at y = 3.8 >= 3.6) + upper deck + battlements
    this.addBox(root, 7.1, 1.5, 6.4, 0, 4.55, 0, stone);
    this.addBox(root, 7.3, 0.3, 6.6, 0, 5.4, 0, cream);

    // Battlement merlons
    for (const x of [-3.0, -1.5, 0, 1.5, 3.0]) {
      for (const z of [-3.0, 3.0]) {
        this.addBox(root, 0.75, 0.65, 0.4, x, 5.85, z, stone);
      }
    }

    // Watch pavilion on top
    this.addBox(root, 4.0, 1.5, 3.6, 0, 6.25, 0, cream);
    this.addCylinder(root, 0.25, 3.2, 1.25, 4, 0, 7.6, 0, roof, Math.PI * 0.25);
    return root;
  }

  /**
   * 18. Tokyo Tower: ~27m tall muted vermilion & ivory lattice tower with open 4-leg base >= 7.0 along X & Z.
   */
  private buildTokyoTower(
    root: THREE.Group,
    excludeSet: Set<THREE.Object3D>
  ): THREE.Group {
    const red = this.getMat(PALETTE.tokyoVermilion, 0.48, 0.35);
    const white = this.getMat(PALETTE.tokyoIvory, 0.52, 0.22);
    const deckMat = this.getMat(PALETTE.darkRoof, 0.5, 0.45);
    const tokyoAccent = this.getReactiveMat(
      'tokyo_tower_accent',
      0xffdfb8,
      0xff7a3d,
      { day: 0, sunset: 0.6, night: 1.75 },
      0.34,
      0.15
    );

    const levels = [
      { y: 0, off: 4.15, mat: red },
      { y: 5.0, off: 2.85, mat: white },
      { y: 10.5, off: 1.75, mat: red },
      { y: 15.6, off: 1.1, mat: white },
      { y: 20.5, off: 0.65, mat: red },
      { y: 23.6, off: 0.26, mat: white },
    ];

    const signs: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];

    for (let i = 0; i < levels.length - 1; i++) {
      const a = levels[i];
      const b = levels[i + 1];
      for (const [sx, sz] of signs) {
        const pA = new THREE.Vector3(sx * a.off, a.y, sz * a.off);
        const pB = new THREE.Vector3(sx * b.off, b.y, sz * b.off);
        const rBot = 0.34 - i * 0.045;
        const rTop = 0.28 - i * 0.04;
        this.addStrut(root, pA, pB, rTop, rBot, a.mat, 6);
      }
      if (i === 0) {
        for (const [sx, sz] of signs) {
          this.addBox(root, 0.9, 0.45, 0.9, sx * a.off, 0.225, sz * a.off, deckMat);
        }
      }
    }

    // Main observation deck (y = 11.0) & Top deck (y = 20.5) + warm illuminated bands
    this.addBox(root, 4.4, 1.15, 4.4, 0, 11.0, 0, white);
    this.addBox(root, 4.6, 0.32, 4.6, 0, 11.0, 0, deckMat);
    this.addBox(root, 4.58, 0.22, 4.58, 0, 11.35, 0, tokyoAccent, false, false);
    this.addBox(root, 2.0, 0.85, 2.0, 0, 20.5, 0, white);
    this.addBox(root, 2.16, 0.22, 2.16, 0, 20.75, 0, tokyoAccent, false, false);

    // Broadcast spire (~27m total) + summit beacon
    this.addCylinder(root, 0.1, 0.22, 1.8, 8, 0, 24.5, 0, red);
    this.addCylinder(root, 0.04, 0.1, 1.8, 8, 0, 26.3, 0, white);
    this.addCylinder(root, 0.15, 0.15, 0.28, 10, 0, 27.3, 0, tokyoAccent, 0, false, false);
    this.addHeroUplightRing(root, 5.4, 7.0, excludeSet);
    return root;
  }

  /**
   * 19. Tokyo Building: minimalist modern skyscraper.
   */
  private buildTokyoBuilding(root: THREE.Group, def: LandmarkDefinition): THREE.Group {
    const [w, h, d] = def.size ?? [7.5, 22.0, 7.5];
    const facade = this.getMat(def.color ?? PALETTE.weatheredIron, 0.44, 0.38);
    const band = this.getMat(PALETTE.marbleIvory, 0.52, 0.12);
    const lobby = this.getMat(PALETTE.darkRoof, 0.5, 0.3);
    const winBand = this.getReactiveMat(
      'skyline_win',
      PALETTE.windowDark,
      0xffcf7a,
      { day: 0, sunset: 0.45, night: 1.3 },
      0.38,
      0.22
    );

    this.addBox(root, w * 1.06, 2.0, d * 1.06, 0, 1.0, 0, lobby);
    this.addBox(root, w, h - 2.0, d, 0, 2.0 + (h - 2.0) * 0.5, 0, facade);

    // Subtle horizontal architectural bands + warm lit window strips
    const bands = Math.max(3, Math.floor(h / 4.2));
    for (let i = 1; i <= bands; i++) {
      const by = 2.0 + (i / (bands + 1)) * (h - 2.5);
      this.addBox(root, w + 0.12, 0.16, d + 0.12, 0, by, 0, band, false, false);
      this.addBox(root, w + 0.06, 0.48, d + 0.06, 0, by + 0.72, 0, winBand, false, false);
    }

    // Stepped rooftop crown
    this.addBox(root, w * 0.72, 1.2, d * 0.72, 0, h + 0.6, 0, lobby);
    return root;
  }
}
