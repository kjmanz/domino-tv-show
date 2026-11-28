import type {
  CollapseMechanism,
  GimmickDefinition,
  MonumentShape,
} from '../types/domino';

export interface MechanismRenderState {
  id: string;
  mechanism: CollapseMechanism;
  origin: [number, number, number];
  directionYaw: number;
  scale: number;
  triggerOffset: number;
  impactOffset: number;
  impactLocalPos: [number, number, number];
  phase: 'armed' | 'acting' | 'impacted';
  progress: number;
  buttonPress: number;
  postImpact: number;
  projectilePosition?: [number, number, number];
  projectileSpin?: number;
}

export interface BallRenderState {
  id: string;
  position: [number, number, number];
  radius: number;
  rotationX: number;
  rotationZ: number;
  active: boolean;
}

export interface SeesawRenderState {
  id: string;
  origin: [number, number, number];
  directionYaw: number;
  tiltAngle: number;
}

export interface TowerBlockRenderState {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
  color: number;
  active: boolean;
}

export interface ConfettiParticleRenderState {
  position: [number, number, number];
  rotation: [number, number, number];
  color: number;
  active: boolean;
}

interface BallSim {
  def: GimmickDefinition;
  radius: number;
  start: [number, number, number];
  end: [number, number, number];
  totalDist: number;
  yaw: number;
  progressDist: number;
  speed: number;
  rotationX: number;
  rotationZ: number;
  triggered: boolean;
  targetFired: boolean;
  settled: boolean;
  active: boolean;
}

interface SeesawSim {
  def: GimmickDefinition;
  directionYaw: number;
  tiltAngle: number;
  angularVelocity: number;
  triggered: boolean;
  targetFired: boolean;
  settled: boolean;
}

interface TowerBlockSim {
  position: [number, number, number];
  velocity: [number, number, number];
  quaternion: [number, number, number, number];
  angularVelocity: [number, number, number];
  scale: [number, number, number];
  color: number;
  delay: number;
  settled: boolean;
  active: boolean;
}

interface TowerSim {
  def: GimmickDefinition;
  origin: [number, number, number];
  radius: number;
  shape: MonumentShape;
  mechanism?: CollapseMechanism;
  directionYaw: number;
  scale: number;
  maxHeight: number;
  footprintRadius: number;
  triggerOffset: number;
  impactOffset: number;
  impactLocalPos: [number, number, number];
  targetPos: [number, number, number] | null;
  mechPhase: 'armed' | 'acting' | 'impacted';
  mechElapsed: number;
  impactTime: number;
  postImpactElapsed: number;
  collapseStarted: boolean;
  blocks: TowerBlockSim[];
  triggered: boolean;
  targetFired: boolean;
  elapsed: number;
  settled: boolean;
}

interface ConfettiParticleSim {
  position: [number, number, number];
  velocity: [number, number, number];
  rotation: [number, number, number];
  spin: [number, number, number];
  color: number;
  flutterPhase: number;
  flutterFreq: number;
  settled: boolean;
  active: boolean;
}

interface ConfettiSim {
  def: GimmickDefinition;
  particles: ConfettiParticleSim[];
  triggered: boolean;
  elapsed: number;
}

const TOWER_BLOCK_COUNT = 72;
const CONFETTI_PARTICLE_COUNT = 360;

const MECHANISM_IMPACT_TIMES: Record<CollapseMechanism, number> = {
  button_hammer: 0.52,
  spring_piston: 0.36,
  wrecking_ball: 0.66,
  catapult_boulder: 0.68,
  battering_ram: 0.6,
  drop_weight_pulley: 0.56,
};

const TOWER_PALETTE = [
  0xf2ece1,
  0xdec8a4,
  0xb8966e,
  0x7c9687,
  0x5c728a,
  0x475569,
];

const CONFETTI_PALETTE = [
  0xe2be72,
  0xd9928a,
  0x7aa0b8,
  0x8db39b,
  0xe8b8c4,
  0xf4efe6,
  0xc9a882,
];

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeQuaternion(q: [number, number, number, number]): void {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  q[0] /= len;
  q[1] /= len;
  q[2] /= len;
  q[3] /= len;
}

function integrateQuaternion(
  q: [number, number, number, number],
  wx: number,
  wy: number,
  wz: number,
  dt: number
): void {
  const halfDt = 0.5 * dt;
  const qx = q[0];
  const qy = q[1];
  const qz = q[2];
  const qw = q[3];

  q[0] = qx + halfDt * (wx * qw + wy * qz - wz * qy);
  q[1] = qy + halfDt * (wy * qw + wz * qx - wx * qz);
  q[2] = qz + halfDt * (wz * qw + wx * qy - wy * qx);
  q[3] = qw + halfDt * (-wx * qx - wy * qy - wz * qz);
  normalizeQuaternion(q);
}

interface MonumentBuildOutput {
  blocks: TowerBlockSim[];
  maxHeight: number;
  footprintRadius: number;
  impactLocalPos: [number, number, number];
}

/**
 * Dedicated physics solver for non-domino Rube Goldberg gimmicks:
 * rolling steel balls, seesaw flips, collapsible domino towers/monuments,
 * and finale confetti.
 */
export class GimmickSolver {
  private readonly definitions: GimmickDefinition[];
  private readonly dominoPositions?: ReadonlyMap<number, [number, number, number]>;
  private balls: BallSim[] = [];
  private seesaws: SeesawSim[] = [];
  private towers: TowerSim[] = [];
  private confettis: ConfettiSim[] = [];
  private gimmickById = new Map<string, { kind: string; index: number }>();

  constructor(
    gimmicks: GimmickDefinition[],
    dominoPositions?: ReadonlyMap<number, [number, number, number]>
  ) {
    this.definitions = gimmicks;
    this.dominoPositions = dominoPositions;
    this.reset();
  }

  public reset(): void {
    this.balls = [];
    this.seesaws = [];
    this.towers = [];
    this.confettis = [];
    this.gimmickById.clear();

    for (const def of this.definitions) {
      switch (def.type) {
        case 'ball_run': {
          const radius = 0.34;
          const yaw = def.directionYaw ?? 0;
          const start: [number, number, number] = [
            def.origin[0],
            def.origin[1] + radius,
            def.origin[2],
          ];
          const rawEnd = def.endPosition ?? [
            def.origin[0] + Math.sin(yaw) * 8,
            Math.max(0, def.origin[1] - 1.2),
            def.origin[2] + Math.cos(yaw) * 8,
          ];
          const end: [number, number, number] = [
            rawEnd[0],
            rawEnd[1] + radius,
            rawEnd[2],
          ];
          const dx = end[0] - start[0];
          const dy = end[1] - start[1];
          const dz = end[2] - start[2];
          const totalDist = Math.max(0.5, Math.hypot(dx, dy, dz));
          const computedYaw = Math.atan2(dx, dz);

          const index = this.balls.length;
          this.balls.push({
            def,
            radius,
            start,
            end,
            totalDist,
            yaw: Number.isFinite(computedYaw) ? computedYaw : yaw,
            progressDist: 0,
            speed: 0,
            rotationX: 0,
            rotationZ: 0,
            triggered: false,
            targetFired: false,
            settled: false,
            active: true,
          });
          this.gimmickById.set(def.id, { kind: 'ball_run', index });
          break;
        }
        case 'seesaw': {
          const index = this.seesaws.length;
          this.seesaws.push({
            def,
            directionYaw: def.directionYaw ?? 0,
            tiltAngle: 0.24,
            angularVelocity: 0,
            triggered: false,
            targetFired: false,
            settled: false,
          });
          this.gimmickById.set(def.id, { kind: 'seesaw', index });
          break;
        }
        case 'tower_collapse': {
          const index = this.towers.length;
          const shape: MonumentShape = def.monumentShape ?? 'cylinder_tower';
          const scale = def.monumentScale ?? 1.0;
          const directionYaw = def.directionYaw ?? 0;
          const radius = def.towerRadius ?? 1.5;
          const mechanism = def.collapseMechanism;
          const impactTime = mechanism ? MECHANISM_IMPACT_TIMES[mechanism] : 0;

          const built =
            shape === 'cylinder_tower'
              ? this.buildTowerBlocks(def.origin, radius, directionYaw)
              : this.buildMonumentBlocks(shape, def.origin, directionYaw, scale);

          const triggerOffset =
            shape !== 'cylinder_tower' ? 8.2 * scale : 2.0;
          const impactOffset = Math.max(0.5, -built.impactLocalPos[2]);
          const rawTargetPos =
            def.targetDominoId !== undefined
              ? this.dominoPositions?.get(def.targetDominoId)
              : undefined;

          this.towers.push({
            def,
            origin: [...def.origin],
            radius,
            shape,
            mechanism,
            directionYaw,
            scale,
            maxHeight: built.maxHeight,
            footprintRadius: built.footprintRadius,
            triggerOffset,
            impactOffset,
            impactLocalPos: built.impactLocalPos,
            targetPos: rawTargetPos
              ? [rawTargetPos[0], rawTargetPos[1], rawTargetPos[2]]
              : null,
            mechPhase: 'armed',
            mechElapsed: 0,
            impactTime,
            postImpactElapsed: 0,
            collapseStarted: false,
            blocks: built.blocks,
            triggered: false,
            targetFired: false,
            elapsed: 0,
            settled: false,
          });
          this.gimmickById.set(def.id, { kind: 'tower_collapse', index });
          break;
        }
        case 'confetti': {
          const index = this.confettis.length;
          const particles = this.buildConfettiParticles(def.id, def.origin);
          this.confettis.push({
            def,
            particles,
            triggered: false,
            elapsed: 0,
          });
          this.gimmickById.set(def.id, { kind: 'confetti', index });
          break;
        }
      }
    }
  }

  private selectImpactLocalPos(
    entries: Array<{
      lx: number;
      ly: number;
      lz: number;
      w: number;
      h: number;
      d: number;
      localYaw: number;
    }>,
    scale: number
  ): [number, number, number] {
    let best: (typeof entries)[number] | null = null;
    let bestScore = -Infinity;

    for (const e of entries) {
      if (e.ly < 0.6 || e.ly > 1.85) continue;
      // Prefer striker-facing (-Z) blocks near center when available, at ~1.15m height
      const score =
        -e.lz -
        Math.abs(e.lx) * 0.35 -
        Math.abs(e.ly - 1.15) * 0.25 +
        (e.lx <= 0 ? 0.02 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (!best && entries.length > 0) {
      best = entries[0];
    }
    if (!best) {
      return [0, 1.0 * scale, -1.0 * scale];
    }

    const absCos = Math.abs(Math.cos(best.localYaw));
    const absSin = Math.abs(Math.sin(best.localYaw));
    const extentZ = 0.5 * (best.w * absSin + best.d * absCos);
    const faceOffset = Math.min(0.26, extentZ * 0.65);

    return [
      best.lx * scale,
      best.ly * scale,
      (best.lz - faceOffset) * scale,
    ];
  }

  private buildTowerBlocks(
    origin: [number, number, number],
    radius: number,
    directionYaw: number
  ): MonumentBuildOutput {
    const blocks: TowerBlockSim[] = [];
    const localEntries: Array<{
      lx: number;
      ly: number;
      lz: number;
      w: number;
      h: number;
      d: number;
      localYaw: number;
    }> = [];
    const layers = 12;
    const perLayer = 6; // 12 * 6 = 72 blocks
    const blockH = 0.36;
    const blockD = 0.4;
    const cosY = Math.cos(directionYaw);
    const sinY = Math.sin(directionYaw);

    for (let layer = 0; layer < layers; layer++) {
      const layerRadius = radius * (1 - layer * 0.022);
      const blockW = Math.max(0.48, layerRadius * 0.88);
      const ly = blockH * 0.5 + layer * blockH;
      const y = origin[1] + ly;
      const angleOffset = (layer % 2) * (Math.PI / perLayer);
      const color = TOWER_PALETTE[layer % TOWER_PALETTE.length];

      for (let i = 0; i < perLayer; i++) {
        if (blocks.length >= TOWER_BLOCK_COUNT) break;
        const theta = (i / perLayer) * Math.PI * 2 + angleOffset;
        const x = origin[0] + Math.cos(theta) * layerRadius;
        const z = origin[2] + Math.sin(theta) * layerRadius;

        const dx = x - origin[0];
        const dz = z - origin[2];
        const lx = dx * cosY - dz * sinY;
        const lz = dx * sinY + dz * cosY;

        const halfY = -theta * 0.5;
        const q: [number, number, number, number] = [
          0,
          Math.sin(halfY),
          0,
          Math.cos(halfY),
        ];

        localEntries.push({
          lx,
          ly,
          lz,
          w: blockW,
          h: blockH,
          d: blockD,
          localYaw: -theta - directionYaw,
        });

        blocks.push({
          position: [x, y, z],
          velocity: [0, 0, 0],
          quaternion: q,
          angularVelocity: [0, 0, 0],
          scale: [blockW, blockH, blockD],
          color,
          delay: layer * 0.022,
          settled: false,
          active: true,
        });
      }
    }

    return {
      blocks,
      maxHeight: layers * blockH,
      footprintRadius: radius,
      impactLocalPos: this.selectImpactLocalPos(localEntries, 1.0),
    };
  }

  private buildMonumentBlocks(
    shape: MonumentShape,
    origin: [number, number, number],
    directionYaw: number,
    scale: number
  ): MonumentBuildOutput {
    const blocks: TowerBlockSim[] = [];
    const localEntries: Array<{
      lx: number;
      ly: number;
      lz: number;
      w: number;
      h: number;
      d: number;
      localYaw: number;
    }> = [];
    const cosY = Math.cos(directionYaw);
    const sinY = Math.sin(directionYaw);
    let maxHeight = 4.0;
    let footprintRadius = 5.0 * scale;

    const pushBlock = (
      lx: number,
      ly: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      localYaw: number,
      color: number
    ): void => {
      const wx = origin[0] + (lx * cosY + lz * sinY) * scale;
      const wy = origin[1] + ly * scale;
      const wz = origin[2] + (-lx * sinY + lz * cosY) * scale;
      const totalYaw = directionYaw + localYaw;
      const half = totalYaw * 0.5;

      localEntries.push({ lx, ly, lz, w, h, d, localYaw });

      blocks.push({
        position: [wx, wy, wz],
        velocity: [0, 0, 0],
        quaternion: [0, Math.sin(half), 0, Math.cos(half)],
        angularVelocity: [0, 0, 0],
        scale: [w * scale, h * scale, d * scale],
        color,
        delay: 0,
        settled: false,
        active: true,
      });

      const topY = (ly + h * 0.5) * scale;
      if (topY > maxHeight) maxHeight = topY;
    };

    const addBoxRingCourse = (
      cx: number,
      cy: number,
      cz: number,
      halfX: number,
      halfZ: number,
      courseH: number,
      wallT: number,
      segTarget: number,
      color: number,
      staggerOffset = 0
    ): void => {
      const nx = Math.max(1, Math.round((halfX * 2) / segTarget));
      const nz = Math.max(1, Math.round((halfZ * 2) / segTarget));
      const stepX = (halfX * 2) / nx;
      const stepZ = (halfZ * 2) / nz;
      const shift = staggerOffset * 0.25;

      for (let i = 0; i < nx; i++) {
        const px = cx - halfX + (i + 0.5) * stepX;
        pushBlock(
          px + shift * 0.15,
          cy,
          cz + halfZ,
          stepX * 0.94,
          courseH,
          wallT,
          0,
          color
        );
        pushBlock(
          px - shift * 0.15,
          cy,
          cz - halfZ,
          stepX * 0.94,
          courseH,
          wallT,
          0,
          color
        );
      }
      for (let j = 0; j < nz; j++) {
        const pz = cz - halfZ + (j + 0.5) * stepZ;
        pushBlock(
          cx + halfX,
          cy,
          pz - shift * 0.15,
          wallT,
          courseH,
          stepZ * 0.94,
          0,
          color
        );
        pushBlock(
          cx - halfX,
          cy,
          pz + shift * 0.15,
          wallT,
          courseH,
          stepZ * 0.94,
          0,
          color
        );
      }
    };

    switch (shape) {
      case 'torii_monument': {
        footprintRadius = 4.8 * scale;
        const charcoal = 0x363e4a;
        const vermilion = 0xb5483d;
        const brass = 0xd4a44c;

        // Twin stepped charcoal plinths + 14-course vermilion pillars
        for (const side of [-1, 1]) {
          const px = side * 2.6;
          for (let c = 0; c < 3; c++) {
            const w = 1.15 - c * 0.12;
            const y = 0.22 + c * 0.42;
            addBoxRingCourse(px, y, 0, w * 0.5, w * 0.5, 0.4, 0.42, 0.75, charcoal);
          }
          for (let layer = 0; layer < 14; layer++) {
            const y = 1.46 + layer * 0.42;
            const col = layer === 13 ? charcoal : vermilion;
            addBoxRingCourse(
              px,
              y,
              0,
              0.38,
              0.38,
              0.4,
              0.34,
              0.68,
              col,
              layer % 2 === 0 ? 1 : -1
            );
          }
        }

        // Lower tie beam (nuki) at y ~ 5.35..5.95
        for (let row = 0; row < 2; row++) {
          const y = 5.36 + row * 0.36;
          for (let i = -5; i <= 5; i++) {
            pushBlock(i * 0.72, y, 0, 0.68, 0.34, 0.56, 0, vermilion);
          }
        }

        // Center brass plaque (gakuzuka)
        for (let r = 0; r < 3; r++) {
          pushBlock(0, 6.08 + r * 0.38, 0.12, 0.88, 0.34, 0.36, 0, brass);
          pushBlock(0, 6.08 + r * 0.38, -0.12, 0.88, 0.34, 0.36, 0, vermilion);
        }

        // Curved overhanging kasagi upper lintel
        for (let layer = 0; layer < 3; layer++) {
          const span = 12 + layer;
          const baseY = 7.28 + layer * 0.38;
          const col = layer === 2 ? charcoal : layer === 1 ? vermilion : brass;
          for (let i = -span; i <= span; i += 2) {
            const lx = i * 0.36;
            const t = Math.abs(lx) / 4.6;
            const curveY = baseY + t * t * 0.55;
            pushBlock(lx, curveY, 0.24, 0.68, 0.36, 0.44, 0, col);
            pushBlock(lx, curveY, -0.24, 0.68, 0.36, 0.44, 0, col);
          }
        }
        break;
      }

      case 'pagoda_monument': {
        footprintRadius = 4.5 * scale;
        const slate = 0x363e4a;
        const cedar = 0x7c5c44;
        const ivory = 0xf4efe6;
        const brass = 0xd4a44c;

        // Plinth
        for (let c = 0; c < 2; c++) {
          addBoxRingCourse(0, 0.22 + c * 0.4, 0, 3.2 - c * 0.25, 3.2 - c * 0.25, 0.38, 0.52, 1.35, slate);
        }

        // 5 tapering tiers
        let cursorY = 1.02;
        for (let tier = 0; tier < 5; tier++) {
          const wallHalf = 2.45 - tier * 0.32;
          const roofHalf = wallHalf + 0.95 - tier * 0.08;

          for (let c = 0; c < 3; c++) {
            const col = c % 2 === 0 ? ivory : cedar;
            addBoxRingCourse(
              0,
              cursorY + c * 0.42,
              0,
              wallHalf,
              wallHalf,
              0.4,
              0.4,
              1.18,
              col,
              c % 2
            );
          }
          cursorY += 1.26;

          addBoxRingCourse(0, cursorY, 0, roofHalf, roofHalf, 0.34, 0.56, 1.28, slate);
          cursorY += 0.34;
          addBoxRingCourse(
            0,
            cursorY,
            0,
            roofHalf - 0.35,
            roofHalf - 0.35,
            0.32,
            0.48,
            1.22,
            slate
          );
          cursorY += 0.34;
        }

        // Brass spire (sorin)
        for (let s = 0; s < 6; s++) {
          const w = Math.max(0.28, 0.68 - s * 0.07);
          pushBlock(0, cursorY + s * 0.38, 0, w, 0.36, w, 0, brass);
        }
        break;
      }

      case 'castle_monument': {
        footprintRadius = 5.5 * scale;
        const stone = 0x3f4754;
        const plaster = 0xf4efe6;
        const roof = 0x363e4a;
        const brass = 0xd4a44c;

        // Battered stone ishigaki base (5 courses)
        let cursorY = 0.24;
        for (let c = 0; c < 5; c++) {
          const half = 4.6 - c * 0.2;
          addBoxRingCourse(0, cursorY, 0, half, half * 0.92, 0.44, 0.56, 1.45, stone, c % 2);
          cursorY += 0.46;
        }

        // 4 white-plaster keep tiers with wide dark-slate roofs
        for (let tier = 0; tier < 4; tier++) {
          const wallW = 3.35 - tier * 0.52;
          const wallD = 3.0 - tier * 0.46;
          for (let c = 0; c < 4; c++) {
            const col = c === 3 && tier < 3 ? stone : plaster;
            addBoxRingCourse(0, cursorY, 0, wallW, wallD, 0.42, 0.44, 1.35, col, c % 2);
            cursorY += 0.44;
          }

          const eaveW = wallW + 0.85 - tier * 0.08;
          const eaveD = wallD + 0.78 - tier * 0.08;
          addBoxRingCourse(0, cursorY, 0, eaveW, eaveD, 0.34, 0.58, 1.42, roof);
          cursorY += 0.34;
          addBoxRingCourse(0, cursorY, 0, eaveW - 0.35, eaveD - 0.32, 0.32, 0.48, 1.32, roof);
          cursorY += 0.34;
        }

        // Top ridge & brass shachihoko finials
        for (let i = -2; i <= 2; i++) {
          pushBlock(i * 0.48, cursorY + 0.15, 0, 0.44, 0.36, 0.48, 0, roof);
        }
        pushBlock(-1.15, cursorY + 0.55, 0, 0.42, 0.48, 0.42, 0, brass);
        pushBlock(1.15, cursorY + 0.55, 0, 0.42, 0.48, 0.42, 0, brass);
        break;
      }

      case 'pyramid_monument': {
        footprintRadius = 6.2 * scale;
        const sand = 0xd6c19e;
        const ivory = 0xf0e6d2;
        const ochre = 0xc4a474;
        const brass = 0xd4a44c;

        const layers = 14;
        const layerH = 0.72;
        for (let l = 0; l < layers; l++) {
          const half = 5.15 - l * 0.35;
          const y = layerH * 0.5 + l * layerH;
          const col = l % 3 === 0 ? sand : l % 3 === 1 ? ivory : ochre;
          const seg = Math.max(0.72, half * 0.28);
          addBoxRingCourse(0, y, 0, half, half, layerH * 0.94, 0.68, seg, col, l % 2);
        }

        // Brass pyramidion capstone
        const capY = layers * layerH + 0.34;
        addBoxRingCourse(0, capY, 0, 0.42, 0.42, 0.58, 0.42, 0.85, brass);
        pushBlock(0, capY + 0.52, 0, 0.52, 0.48, 0.52, 0, brass);
        break;
      }

      case 'colosseum_monument': {
        footprintRadius = 7.5 * scale;
        const travertine = 0xe8e0d0;
        const sandstone = 0xd6c19e;
        const slate = 0x5c6674;

        const radius = 6.7;
        const pillarCount = 32;
        for (let tier = 0; tier < 3; tier++) {
          const baseY = tier * 2.35;
          // Arched pillars
          for (let i = 0; i < pillarCount; i++) {
            const theta = (i / pillarCount) * Math.PI * 2;
            const lx = Math.cos(theta) * radius;
            const lz = Math.sin(theta) * radius;
            // Keep open entry/exit portals along local ±Z for incoming/outgoing line
            if (tier < 2 && Math.abs(lx) < 1.55) continue;

            for (let p = 0; p < 3; p++) {
              pushBlock(
                lx,
                baseY + 0.34 + p * 0.62,
                lz,
                0.56,
                0.58,
                0.78,
                -theta + Math.PI * 0.5,
                p % 2 === 0 ? travertine : sandstone
              );
            }
          }
          // Horizontal entablature ring course
          const ringY = baseY + 2.08;
          for (let i = 0; i < pillarCount; i++) {
            const theta = ((i + 0.5) / pillarCount) * Math.PI * 2;
            const lx = Math.cos(theta) * radius;
            const lz = Math.sin(theta) * radius;
            if (tier === 0 && Math.abs(lx) < 1.45) continue;
            pushBlock(
              lx,
              ringY,
              lz,
              1.26,
              0.42,
              0.86,
              -theta + Math.PI * 0.5,
              tier === 2 ? slate : travertine
            );
          }
        }
        break;
      }

      case 'arc_monument': {
        footprintRadius = 5.5 * scale;
        const cream = 0xe8e0d0;
        const stone = 0xd6cbb8;
        const trim = 0xbeb29d;

        // Twin massive piers leaving open vault along local ±Z
        for (const side of [-1, 1]) {
          const px = side * 3.1;
          for (let layer = 0; layer < 12; layer++) {
            const y = 0.26 + layer * 0.52;
            const col = layer % 3 === 0 ? stone : cream;
            addBoxRingCourse(
              px,
              y,
              0,
              1.25,
              1.65,
              0.48,
              0.52,
              1.48,
              col,
              layer % 2
            );
          }
        }

        // Upper arched attic spanning across both piers
        for (let layer = 0; layer < 7; layer++) {
          const y = 6.5 + layer * 0.54;
          const col = layer === 0 || layer === 6 ? trim : layer % 2 === 0 ? cream : stone;
          addBoxRingCourse(0, y, 0, 4.55, 1.72, 0.5, 0.62, 1.48, col, layer % 2);
          if (layer >= 1 && layer <= 4) {
            for (let x = -1; x <= 1; x++) {
              pushBlock(x * 1.15, y, 0, 1.02, 0.48, 1.1, 0, col);
            }
          }
        }
        break;
      }

      case 'eiffel_monument': {
        footprintRadius = 5.5 * scale;
        const ironDark = 0x4e5866;
        const ironLight = 0x687485;
        const brass = 0xd4a44c;

        // 4 curved lattice legs up to y = 12.6
        const legSteps = 24;
        const legMaxY = 12.6;
        for (let s = 0; s < legSteps; s++) {
          const t = s / (legSteps - 1);
          const y = 0.28 + t * legMaxY;
          const spread = 4.2 * Math.pow(1 - t, 1.25) + 0.62;
          const bw = 0.78 - t * 0.34;
          const bh = 0.56;
          const col = s % 2 === 0 ? ironDark : ironLight;

          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              pushBlock(sx * spread, y, sz * spread, bw, bh, bw, 0, col);
              if (s % 2 === 0 && t < 0.85) {
                pushBlock(
                  sx * (spread - 0.32),
                  y + 0.2,
                  sz * (spread - 0.32),
                  bw * 0.85,
                  bh * 0.82,
                  bw * 0.85,
                  Math.PI * 0.25,
                  ironLight
                );
              }
            }
          }

          // Cross-lattice arch rings on lower half
          if (s % 4 === 2 && t < 0.65) {
            addBoxRingCourse(0, y, 0, spread * 0.92, spread * 0.92, 0.32, 0.34, 1.35, ironLight);
          }
        }

        // 3 observation decks
        const decks = [
          { y: 4.1, half: 2.9 },
          { y: 8.3, half: 1.85 },
          { y: 12.5, half: 1.05 },
        ];
        for (const deck of decks) {
          addBoxRingCourse(0, deck.y, 0, deck.half, deck.half, 0.38, 0.46, 0.85, ironDark);
          addBoxRingCourse(
            0,
            deck.y + 0.38,
            0,
            deck.half * 0.92,
            deck.half * 0.92,
            0.34,
            0.4,
            0.8,
            ironLight
          );
        }

        // Slender upper spire (y = 13.0..17.6)
        for (let k = 0; k < 9; k++) {
          const w = Math.max(0.32, 0.72 - k * 0.045);
          pushBlock(
            0,
            13.2 + k * 0.5,
            0,
            w,
            0.46,
            w,
            0,
            k >= 7 ? brass : k % 2 === 0 ? ironDark : ironLight
          );
        }
        break;
      }

      case 'tokyo_tower_monument':
      default: {
        footprintRadius = 5.5 * scale;
        const vermilion = 0xb84a3e;
        const ivory = 0xf4efe6;
        const slate = 0x363e4a;

        const legSteps = 26;
        const legMaxY = 13.8;
        for (let s = 0; s < legSteps; s++) {
          const t = s / (legSteps - 1);
          const y = 0.28 + t * legMaxY;
          const spread = 4.2 * Math.pow(1 - t, 1.32) + 0.56;
          const bw = 0.78 - t * 0.34;
          const band = Math.floor(y / 2.4) % 2;
          const col = band === 0 ? vermilion : ivory;

          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              pushBlock(sx * spread, y, sz * spread, bw, 0.56, bw, 0, col);
              if (s % 2 === 0 && t < 0.85) {
                pushBlock(
                  sx * (spread - 0.3),
                  y + 0.2,
                  sz * (spread - 0.3),
                  bw * 0.82,
                  0.48,
                  bw * 0.82,
                  Math.PI * 0.25,
                  col
                );
              }
            }
          }

          if (s % 4 === 2 && t < 0.75) {
            addBoxRingCourse(0, y, 0, spread * 0.9, spread * 0.9, 0.32, 0.34, 1.2, col);
          }
        }

        // Main & top observation decks
        const decks = [
          { y: 7.8, half: 1.95 },
          { y: 13.4, half: 1.05 },
        ];
        for (const deck of decks) {
          addBoxRingCourse(0, deck.y, 0, deck.half, deck.half, 0.42, 0.48, 0.82, slate);
          addBoxRingCourse(
            0,
            deck.y + 0.42,
            0,
            deck.half * 0.94,
            deck.half * 0.94,
            0.38,
            0.42,
            0.8,
            ivory
          );
        }

        // Red-and-white antenna spire (y = 14.1..18.5)
        for (let k = 0; k < 10; k++) {
          const w = Math.max(0.28, 0.62 - k * 0.036);
          pushBlock(
            0,
            14.3 + k * 0.44,
            0,
            w,
            0.42,
            w,
            0,
            k % 2 === 0 ? vermilion : ivory
          );
        }
        break;
      }
    }

    const impactLocalPos = this.selectImpactLocalPos(localEntries, scale);
    return { blocks, maxHeight, footprintRadius, impactLocalPos };
  }

  private buildConfettiParticles(
    gimmickId: string,
    origin: [number, number, number]
  ): ConfettiParticleSim[] {
    const rng = createSeededRng(hashString(gimmickId));
    const particles: ConfettiParticleSim[] = [];

    for (let i = 0; i < CONFETTI_PARTICLE_COUNT; i++) {
      const angle = rng() * Math.PI * 2;
      const horizSpeed = 2.5 + rng() * 11.5;
      const vy = 9.0 + rng() * 13.0;
      const spreadX = (rng() - 0.5) * 4.5;
      const spreadZ = (rng() - 0.5) * 4.5;

      particles.push({
        position: [origin[0] + spreadX, origin[1] + 0.5 + rng() * 1.5, origin[2] + spreadZ],
        velocity: [Math.cos(angle) * horizSpeed, vy, Math.sin(angle) * horizSpeed],
        rotation: [rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2],
        spin: [
          (rng() - 0.5) * 9.0,
          (rng() - 0.5) * 9.0,
          (rng() - 0.5) * 9.0,
        ],
        color: CONFETTI_PALETTE[i % CONFETTI_PALETTE.length],
        flutterPhase: rng() * Math.PI * 2,
        flutterFreq: 3.5 + rng() * 4.5,
        settled: false,
        active: false,
      });
    }

    return particles;
  }

  /**
   * Marks gimmicks triggered before `dominoId` as already completed
   * (used when jumping directly to a later zone).
   */
  public markGimmicksBeforeDomino(dominoId: number): void {
    const completed = new Set<string>();
    for (const def of this.definitions) {
      if (def.triggerDominoId < dominoId) {
        completed.add(def.id);
      }
    }
    this.markGimmicksCompleted(completed);
  }

  /**
   * Resets all gimmicks and marks the specified gimmick IDs as already
   * triggered and settled/completed (used for timeline scrubbing).
   */
  public markGimmicksCompleted(completedGimmickIds: Set<string>): void {
    this.reset();

    for (const ball of this.balls) {
      if (completedGimmickIds.has(ball.def.id)) {
        ball.triggered = true;
        ball.targetFired = true;
        ball.settled = true;
        ball.progressDist = ball.totalDist;
        ball.speed = 0;
        ball.active = false;
      }
    }

    for (const seesaw of this.seesaws) {
      if (completedGimmickIds.has(seesaw.def.id)) {
        seesaw.triggered = true;
        seesaw.targetFired = true;
        seesaw.settled = true;
        seesaw.tiltAngle = -0.24;
        seesaw.angularVelocity = 0;
      }
    }

    for (const tower of this.towers) {
      if (completedGimmickIds.has(tower.def.id)) {
        tower.triggered = true;
        tower.targetFired = true;
        tower.settled = true;
        tower.elapsed = 3.0;
        tower.mechPhase = 'impacted';
        tower.mechElapsed = tower.impactTime;
        tower.postImpactElapsed = 2.0;
        tower.collapseStarted = true;
        const rng = createSeededRng(hashString(tower.def.id) ^ 0x517cc1b7);
        const podiumRadius = tower.radius * 1.12;

        for (const b of tower.blocks) {
          const angle = rng() * Math.PI * 2;
          const dist =
            tower.shape === 'cylinder_tower'
              ? tower.radius * (1.35 + rng() * 2.4)
              : tower.footprintRadius * (0.4 + rng() * 1.6);
          const x = tower.origin[0] + Math.cos(angle) * dist;
          const z = tower.origin[2] + Math.sin(angle) * dist;
          const supportY =
            tower.shape === 'cylinder_tower' && dist < podiumRadius
              ? tower.origin[1]
              : 0;

          b.position[0] = x;
          b.position[1] = supportY + b.scale[1] * 0.5;
          b.position[2] = z;
          b.velocity[0] = 0;
          b.velocity[1] = 0;
          b.velocity[2] = 0;
          b.angularVelocity[0] = 0;
          b.angularVelocity[1] = 0;
          b.angularVelocity[2] = 0;

          const halfYaw = (rng() - 0.5) * Math.PI;
          b.quaternion[0] = 0;
          b.quaternion[1] = Math.sin(halfYaw);
          b.quaternion[2] = 0;
          b.quaternion[3] = Math.cos(halfYaw);
          b.settled = true;
        }
      }
    }

    for (const confetti of this.confettis) {
      if (completedGimmickIds.has(confetti.def.id)) {
        confetti.triggered = true;
        confetti.elapsed = 12.0;
        for (const p of confetti.particles) {
          p.settled = true;
          p.active = false;
        }
      }
    }
  }

  public trigger(gimmickId: string): void {
    const entry = this.gimmickById.get(gimmickId);
    if (!entry) return;

    if (entry.kind === 'ball_run') {
      const ball = this.balls[entry.index];
      if (!ball || ball.triggered) return;
      ball.triggered = true;
      ball.active = true;
      ball.speed = 3.2;
    } else if (entry.kind === 'seesaw') {
      const seesaw = this.seesaws[entry.index];
      if (!seesaw || seesaw.triggered) return;
      seesaw.triggered = true;
      seesaw.angularVelocity = -5.6;
    } else if (entry.kind === 'tower_collapse') {
      const tower = this.towers[entry.index];
      if (!tower || tower.triggered) return;
      tower.triggered = true;
      tower.elapsed = 0;
      tower.mechElapsed = 0;
      tower.postImpactElapsed = 0;

      if (tower.mechanism) {
        // Two-phase sync: mechanism acts first; blocks remain standing until impact
        tower.mechPhase = 'acting';
        tower.collapseStarted = false;
      } else {
        tower.mechPhase = 'impacted';
        tower.collapseStarted = true;
        this.initTowerCollapseVelocities(tower);
      }
    } else if (entry.kind === 'confetti') {
      const confetti = this.confettis[entry.index];
      if (!confetti || confetti.triggered) return;
      confetti.triggered = true;
      confetti.elapsed = 0;
      for (const p of confetti.particles) {
        p.active = true;
      }
    }
  }

  private initTowerCollapseVelocities(tower: TowerSim): void {
    const rng = createSeededRng(hashString(tower.def.id) ^ 0x9e3779b9);

    if (tower.shape === 'cylinder_tower') {
      for (const block of tower.blocks) {
        const dx = block.position[0] - tower.origin[0];
        const dz = block.position[2] - tower.origin[2];
        const dist = Math.max(0.2, Math.hypot(dx, dz));
        const nx = dx / dist;
        const nz = dz / dist;
        const heightFactor =
          0.7 + ((block.position[1] - tower.origin[1]) / 4.5) * 0.6;
        const radialSpeed = (3.4 + rng() * 3.8) * heightFactor;
        const tangentSpeed = (rng() - 0.5) * 2.8;

        block.velocity[0] = nx * radialSpeed - nz * tangentSpeed;
        block.velocity[1] = 2.0 + rng() * 4.2;
        block.velocity[2] = nz * radialSpeed + nx * tangentSpeed;
        block.angularVelocity[0] = (rng() - 0.5) * 10.5;
        block.angularVelocity[1] = (rng() - 0.5) * 8.5;
        block.angularVelocity[2] = (rng() - 0.5) * 10.5;
      }
      return;
    }

    const fx = Math.sin(tower.directionYaw);
    const fz = Math.cos(tower.directionYaw);
    const cosY = Math.cos(tower.directionYaw);
    const sinY = Math.sin(tower.directionYaw);
    const [ixLocal, , izLocal] = tower.impactLocalPos;
    const impactX = tower.origin[0] + (ixLocal * cosY + izLocal * sinY);
    const impactZ = tower.origin[2] + (-ixLocal * sinY + izLocal * cosY);
    const invMaxH = 1 / Math.max(1, tower.maxHeight);
    const invSpan = 1 / Math.max(1, tower.footprintRadius * 2.1);

    for (const block of tower.blocks) {
      const ix = block.position[0] - impactX;
      const iz = block.position[2] - impactZ;
      const impactDist = Math.hypot(ix, iz);
      const normDist = Math.min(1, impactDist * invSpan);
      const dirX = ix / Math.max(0.3, impactDist);
      const dirZ = iz / Math.max(0.3, impactDist);
      const heightRatio = Math.max(
        0,
        Math.min(1, (block.position[1] - tower.origin[1]) * invMaxH)
      );

      // Struck front kicks out first; upper and far tiers buckle & avalanche
      block.delay = Math.max(
        0,
        normDist * 0.24 + heightRatio * 0.22 + rng() * 0.06
      );

      const forwardSpeed = 2.4 + rng() * 3.2;
      const outwardSpeed = 1.6 + rng() * 2.6;

      block.velocity[0] = fx * forwardSpeed + dirX * outwardSpeed;
      block.velocity[1] = 0.35 + rng() * 1.15;
      block.velocity[2] = fz * forwardSpeed + dirZ * outwardSpeed;
      block.angularVelocity[0] = (rng() - 0.5) * 9.5;
      block.angularVelocity[1] = (rng() - 0.5) * 7.5;
      block.angularVelocity[2] = (rng() - 0.5) * 9.5;
    }

    if (tower.targetPos !== null && tower.blocks.length > 0) {
      const [tx, ty, tz] = tower.targetPos;
      const isMonument = true;
      const gravity = isMonument ? 22.0 : 20.0;
      const rx = Math.cos(tower.directionYaw);
      const rz = -Math.sin(tower.directionYaw);
      const [ox, oy, oz] = tower.origin;

      const candidates: Array<{ block: TowerBlockSim; score: number }> = [];
      for (const block of tower.blocks) {
        const [bx, by, bz] = block.position;
        if (by < ty + 0.55) continue;
        const fwd = (bx - ox) * fx + (bz - oz) * fz;
        const lat = Math.abs((bx - ox) * rx + (bz - oz) * rz);
        const h = by - oy;
        const heightScore = isMonument
          ? -Math.abs(h - Math.min(5.5, tower.maxHeight * 0.55)) * 0.65
          : h * 0.8;
        const score = fwd * 1.4 - lat * 0.85 + heightScore;
        candidates.push({ block, score });
      }
      candidates.sort((a, b) => b.score - a.score);

      if (candidates.length > 0) {
        const primary = candidates[0].block;
        const [px, , pz] = primary.position;
        const horizDist = Math.hypot(tx - px, tz - pz);
        const baseT = Math.max(0.68, Math.min(1.22, 0.55 + horizDist * 0.062));

        const aimBlock = (
          b: TowerBlockSim,
          ax: number,
          ay: number,
          az: number,
          delay: number,
          flightT: number
        ) => {
          const [bx, by, bz] = b.position;
          b.delay = delay;
          b.velocity[0] = (ax - bx) / flightT;
          b.velocity[1] = (ay - by + 0.5 * gravity * flightT * flightT) / flightT;
          b.velocity[2] = (az - bz) / flightT;
          b.angularVelocity[0] = (rng() > 0.5 ? 1 : -1) * (5.5 + rng() * 4.5);
          b.angularVelocity[1] = (rng() - 0.5) * 6.5;
          b.angularVelocity[2] = (rng() > 0.5 ? 1 : -1) * (5.5 + rng() * 4.5);
        };

        aimBlock(primary, tx, ty + 0.52, tz, isMonument ? 0.14 : 0.08, baseT);

        if (candidates.length > 1) {
          aimBlock(
            candidates[1].block,
            tx - fx * 0.25 + rx * 0.22,
            ty + 0.48,
            tz - fz * 0.25 + rz * 0.22,
            isMonument ? 0.2 : 0.12,
            baseT + 0.09
          );
        }

        if (candidates.length > 2) {
          const lat2 = 1.1 + rng() * 0.6;
          const long2 = 0.4 + rng() * 0.7;
          aimBlock(
            candidates[2].block,
            tx - fx * long2 + rx * lat2,
            ty + 0.48,
            tz - fz * long2 + rz * lat2,
            (isMonument ? 0.16 : 0.1) + rng() * 0.06,
            baseT + 0.06 + rng() * 0.12
          );
        }

        if (candidates.length > 3) {
          const lat3 = -(1.1 + rng() * 0.6);
          const long3 = 0.4 + rng() * 0.7;
          aimBlock(
            candidates[3].block,
            tx - fx * long3 + rx * lat3,
            ty + 0.48,
            tz - fz * long3 + rz * lat3,
            (isMonument ? 0.18 : 0.11) + rng() * 0.06,
            baseT + 0.08 + rng() * 0.1
          );
        }
      }
    }
  }

  public update(
    dt: number,
    onTargetTriggered: (targetDominoId: number) => void,
    onGimmickEvent?: (gimmick: GimmickDefinition) => void,
    onMechanismImpact?: (gimmick: GimmickDefinition) => void
  ): void {
    if (dt <= 0) return;
    const clampedDt = Math.min(dt, 0.05);

    this.updateBalls(clampedDt, onTargetTriggered, onGimmickEvent);
    this.updateSeesaws(clampedDt, onTargetTriggered, onGimmickEvent);
    this.updateTowers(
      clampedDt,
      onTargetTriggered,
      onGimmickEvent,
      onMechanismImpact
    );
    this.updateConfetti(clampedDt);
  }

  private updateBalls(
    dt: number,
    onTargetTriggered: (targetDominoId: number) => void,
    onGimmickEvent?: (gimmick: GimmickDefinition) => void
  ): void {
    for (const ball of this.balls) {
      if (!ball.triggered || ball.settled) continue;

      const heightDrop = Math.max(0, ball.start[1] - ball.end[1]);
      const slopeAccel = (9.81 * heightDrop) / ball.totalDist;
      const accel = Math.max(4.5, slopeAccel + 3.2);

      ball.speed = Math.min(18.0, ball.speed + accel * dt);
      const stepDist = ball.speed * dt;
      ball.progressDist += stepDist;

      const rollAngle = stepDist / ball.radius;
      ball.rotationX += rollAngle * Math.cos(ball.yaw);
      ball.rotationZ -= rollAngle * Math.sin(ball.yaw);

      if (!ball.targetFired && ball.progressDist >= ball.totalDist * 0.94) {
        ball.targetFired = true;
        if (ball.def.targetDominoId !== undefined) {
          onTargetTriggered(ball.def.targetDominoId);
        }
        onGimmickEvent?.(ball.def);
      }

      if (ball.progressDist >= ball.totalDist) {
        ball.progressDist = ball.totalDist;
        ball.speed = 0;
        ball.settled = true;
      }
    }
  }

  private updateSeesaws(
    dt: number,
    onTargetTriggered: (targetDominoId: number) => void,
    onGimmickEvent?: (gimmick: GimmickDefinition) => void
  ): void {
    for (const seesaw of this.seesaws) {
      if (!seesaw.triggered || seesaw.settled) continue;

      const targetAngle = -0.24;
      const stiffness = 36.0;
      const damping = 7.5;
      const accel =
        (targetAngle - seesaw.tiltAngle) * stiffness -
        seesaw.angularVelocity * damping;

      seesaw.angularVelocity += accel * dt;
      seesaw.tiltAngle += seesaw.angularVelocity * dt;

      if (!seesaw.targetFired && seesaw.tiltAngle <= -0.14) {
        seesaw.targetFired = true;
        if (seesaw.def.targetDominoId !== undefined) {
          onTargetTriggered(seesaw.def.targetDominoId);
        }
        onGimmickEvent?.(seesaw.def);
      }

      if (
        seesaw.targetFired &&
        Math.abs(seesaw.tiltAngle - targetAngle) < 0.004 &&
        Math.abs(seesaw.angularVelocity) < 0.04
      ) {
        seesaw.tiltAngle = targetAngle;
        seesaw.angularVelocity = 0;
        seesaw.settled = true;
      }
    }
  }

  private updateTowers(
    dt: number,
    onTargetTriggered: (targetDominoId: number) => void,
    onGimmickEvent?: (gimmick: GimmickDefinition) => void,
    onMechanismImpact?: (gimmick: GimmickDefinition) => void
  ): void {
    for (const tower of this.towers) {
      if (!tower.triggered) continue;

      if (!tower.collapseStarted) {
        tower.mechElapsed += dt;
        if (tower.mechElapsed >= tower.impactTime) {
          tower.mechPhase = 'impacted';
          tower.collapseStarted = true;
          tower.elapsed = 0;
          tower.postImpactElapsed = 0;
          this.initTowerCollapseVelocities(tower);
          onMechanismImpact?.(tower.def);
        } else {
          continue;
        }
      }

      tower.postImpactElapsed += dt;
      if (tower.settled) continue;

      const isMonument = tower.shape !== 'cylinder_tower';
      tower.elapsed += dt;

      let allBlocksSettled = true;
      const gravity = isMonument ? 22.0 : 20.0;
      const restitution = isMonument ? 0.24 : 0.36;
      const podiumRadius = tower.radius * 1.12;

      for (const block of tower.blocks) {
        if (block.settled) continue;
        if (tower.elapsed < block.delay) {
          allBlocksSettled = false;
          continue;
        }

        allBlocksSettled = false;
        block.velocity[1] -= gravity * dt;
        block.position[0] += block.velocity[0] * dt;
        block.position[1] += block.velocity[1] * dt;
        block.position[2] += block.velocity[2] * dt;

        if (!tower.targetFired && tower.targetPos !== null) {
          const [tx, ty, tz] = tower.targetPos;
          const blockHalfXZ = Math.max(block.scale[0], block.scale[2]) * 0.5;
          const blockHalfY = block.scale[1] * 0.5;
          const hitRadius = blockHalfXZ + 0.26;
          const dx = block.position[0] - tx;
          const dz = block.position[2] - tz;
          const inY =
            block.position[1] - blockHalfY <= ty + 1.02 &&
            block.position[1] + blockHalfY >= ty - 0.08;
          if (dx * dx + dz * dz <= hitRadius * hitRadius && inY) {
            tower.targetFired = true;
            block.velocity[0] *= 0.45;
            block.velocity[2] *= 0.45;
            block.velocity[1] = Math.max(block.velocity[1] * 0.3, 1.4);
            if (tower.def.targetDominoId !== undefined) {
              onTargetTriggered(tower.def.targetDominoId);
            }
            onGimmickEvent?.(tower.def);
          }
        }

        integrateQuaternion(
          block.quaternion,
          block.angularVelocity[0],
          block.angularVelocity[1],
          block.angularVelocity[2],
          dt
        );

        const distFromCenter = Math.hypot(
          block.position[0] - tower.origin[0],
          block.position[2] - tower.origin[2]
        );
        const supportY =
          !isMonument && distFromCenter < podiumRadius ? tower.origin[1] : 0;
        const floorY = supportY + block.scale[1] * 0.5;

        if (block.position[1] <= floorY) {
          block.position[1] = floorY;
          if (Math.abs(block.velocity[1]) > 1.2) {
            block.velocity[1] = -block.velocity[1] * restitution;
            block.velocity[0] *= 0.78;
            block.velocity[2] *= 0.78;
            block.angularVelocity[0] *= 0.7;
            block.angularVelocity[1] *= 0.7;
            block.angularVelocity[2] *= 0.7;
          } else {
            block.velocity[1] = 0;
            const drag = Math.exp(-6.5 * dt);
            block.velocity[0] *= drag;
            block.velocity[2] *= drag;
            block.angularVelocity[0] *= drag;
            block.angularVelocity[1] *= drag;
            block.angularVelocity[2] *= drag;

            const speedSq =
              block.velocity[0] * block.velocity[0] +
              block.velocity[2] * block.velocity[2];
            if (speedSq < 0.01 && tower.elapsed > 1.2) {
              block.velocity[0] = 0;
              block.velocity[2] = 0;
              block.angularVelocity[0] = 0;
              block.angularVelocity[1] = 0;
              block.angularVelocity[2] = 0;
              block.settled = true;
            }
          }
        }
      }

      if (
        !tower.targetFired &&
        (tower.targetPos === null || allBlocksSettled || tower.elapsed >= 3.5)
      ) {
        tower.targetFired = true;
        if (tower.def.targetDominoId !== undefined) {
          onTargetTriggered(tower.def.targetDominoId);
        }
        onGimmickEvent?.(tower.def);
      }

      if (allBlocksSettled && tower.targetFired) {
        tower.settled = true;
      }
    }
  }

  private updateConfetti(dt: number): void {
    for (const confetti of this.confettis) {
      if (!confetti.triggered) continue;
      confetti.elapsed += dt;

      for (const p of confetti.particles) {
        if (!p.active || p.settled) continue;

        p.velocity[1] -= 5.8 * dt;
        const airDrag = Math.exp(-1.15 * dt);
        p.velocity[0] *= airDrag;
        p.velocity[2] *= airDrag;
        if (p.velocity[1] < -3.2) {
          p.velocity[1] = -3.2;
        }

        const flutter =
          Math.sin(confetti.elapsed * p.flutterFreq + p.flutterPhase) * 1.4;
        p.position[0] += (p.velocity[0] + flutter) * dt;
        p.position[1] += p.velocity[1] * dt;
        p.position[2] +=
          (p.velocity[2] +
            Math.cos(confetti.elapsed * p.flutterFreq * 0.8 + p.flutterPhase) *
              1.1) *
          dt;

        p.rotation[0] += p.spin[0] * dt;
        p.rotation[1] += p.spin[1] * dt;
        p.rotation[2] += p.spin[2] * dt;

        if (p.position[1] <= 0.04) {
          p.position[1] = 0.04;
          p.rotation[0] = Math.PI * 0.5;
          p.settled = true;
        }
      }
    }
  }

  /**
   * Returns true iff any tower/monument or collapse mechanism is currently active.
   */
  public hasActiveTowerMotion(): boolean {
    for (const tower of this.towers) {
      if (
        tower.triggered &&
        (!tower.settled || tower.postImpactElapsed < 1.2)
      ) {
        return true;
      }
    }
    return false;
  }

  public getMechanismStates(): MechanismRenderState[] {
    const states: MechanismRenderState[] = [];

    for (const tower of this.towers) {
      if (!tower.mechanism) continue;

      const progress =
        tower.mechPhase === 'armed'
          ? 0
          : tower.mechPhase === 'acting'
            ? Math.min(1, tower.mechElapsed / Math.max(0.01, tower.impactTime))
            : 1;

      const totalActed =
        tower.mechPhase === 'armed'
          ? 0
          : tower.mechPhase === 'acting'
            ? tower.mechElapsed
            : tower.impactTime + tower.postImpactElapsed;
      const buttonPress = Math.min(1, totalActed / 0.14);
      const postImpact =
        tower.mechPhase === 'impacted' ? tower.postImpactElapsed : 0;

      let projectilePosition: [number, number, number] | undefined;
      let projectileSpin: number | undefined;

      if (tower.mechanism === 'catapult_boulder') {
        const fx = Math.sin(tower.directionYaw);
        const fz = Math.cos(tower.directionYaw);
        const cosY = Math.cos(tower.directionYaw);
        const sinY = Math.sin(tower.directionYaw);
        const s = tower.scale;
        const launchDist = tower.triggerOffset - 1.4 * s;
        const startX = tower.origin[0] - fx * launchDist;
        const startY = tower.origin[1] + 1.45 * s;
        const startZ = tower.origin[2] - fz * launchDist;

        const [ixLocal, iyLocal, izLocal] = tower.impactLocalPos;
        const impactX = tower.origin[0] + (ixLocal * cosY + izLocal * sinY);
        const impactY = tower.origin[1] + iyLocal;
        const impactZ = tower.origin[2] + (-ixLocal * sinY + izLocal * cosY);

        if (tower.mechPhase === 'armed') {
          projectilePosition = [
            startX - fx * 0.65 * s,
            tower.origin[1] + 1.05 * s,
            startZ - fz * 0.65 * s,
          ];
          projectileSpin = 0;
        } else if (tower.mechPhase === 'acting') {
          if (progress < 0.08) {
            const k = progress / 0.08;
            projectilePosition = [
              startX - fx * 0.65 * s * (1 - k),
              tower.origin[1] + (1.05 + 0.4 * k) * s,
              startZ - fz * 0.65 * s * (1 - k),
            ];
            projectileSpin = k * 0.5;
          } else {
            const u = Math.min(1, (progress - 0.08) / 0.92);
            const arc = 4.0 * (3.6 * s) * u * (1 - u);
            projectilePosition = [
              startX + (impactX - startX) * u,
              startY + (impactY - startY) * u + arc,
              startZ + (impactZ - startZ) * u,
            ];
            projectileSpin = 0.5 + u * 8.5;
          }
        } else {
          // Post-impact: boulder drops & rolls onto floor cleanly
          const t = Math.min(1.6, postImpact);
          const settleY = tower.origin[1] + 0.52 * s;
          const dropU = Math.min(1, t / 0.42);
          let py = impactY + (settleY - impactY) * dropU * dropU;
          if (t > 0.42 && t < 0.85) {
            const bu = (t - 0.42) / 0.43;
            py = settleY + Math.sin(bu * Math.PI) * 0.55 * s;
          } else if (t >= 0.85) {
            py = settleY;
          }
          const rollFwd = Math.min(2.2 * s, t * 1.45 * s);
          projectilePosition = [
            impactX + fx * rollFwd,
            py,
            impactZ + fz * rollFwd,
          ];
          projectileSpin = 9.0 + t * 3.2;
        }
      }

      states.push({
        id: tower.def.id,
        mechanism: tower.mechanism,
        origin: [...tower.origin],
        directionYaw: tower.directionYaw,
        scale: tower.scale,
        triggerOffset: tower.triggerOffset,
        impactOffset: tower.impactOffset,
        impactLocalPos: [...tower.impactLocalPos],
        phase: tower.mechPhase,
        progress,
        buttonPress,
        postImpact,
        projectilePosition,
        projectileSpin,
      });
    }

    return states;
  }

  /**
   * Returns true while any chain-connecting gimmick (`ball_run`, `seesaw`, or
   * `tower_collapse` with a `targetDominoId`) has been triggered and has not yet
   * fired its target domino.
   */
  public hasPendingChainGimmicks(): boolean {
    for (const b of this.balls) {
      if (b.triggered && !b.targetFired) return true;
    }
    for (const s of this.seesaws) {
      if (s.triggered && !s.targetFired) return true;
    }
    for (const t of this.towers) {
      if (t.triggered && !t.targetFired) return true;
    }
    return false;
  }

  /**
   * If a ball_run is actively rolling right now, returns its current world position
   * so cameras can follow the ball across gaps cleanly.
   */
  public getActiveBallFront(): {
    position: [number, number, number];
    yaw: number;
  } | null {
    for (const ball of this.balls) {
      if (ball.triggered && !ball.settled) {
        const t = ball.progressDist / ball.totalDist;
        return {
          position: [
            ball.start[0] + (ball.end[0] - ball.start[0]) * t,
            ball.start[1] + (ball.end[1] - ball.start[1]) * t,
            ball.start[2] + (ball.end[2] - ball.start[2]) * t,
          ],
          yaw: ball.yaw,
        };
      }
    }
    return null;
  }

  public getBallStates(): BallRenderState[] {
    return this.balls.map((ball) => {
      const t = ball.totalDist > 0 ? ball.progressDist / ball.totalDist : 0;
      return {
        id: ball.def.id,
        position: [
          ball.start[0] + (ball.end[0] - ball.start[0]) * t,
          ball.start[1] + (ball.end[1] - ball.start[1]) * t,
          ball.start[2] + (ball.end[2] - ball.start[2]) * t,
        ],
        radius: ball.radius,
        rotationX: ball.rotationX,
        rotationZ: ball.rotationZ,
        active: ball.active,
      };
    });
  }

  public getSeesawStates(): SeesawRenderState[] {
    return this.seesaws.map((seesaw) => ({
      id: seesaw.def.id,
      origin: [...seesaw.def.origin],
      directionYaw: seesaw.directionYaw,
      tiltAngle: seesaw.tiltAngle,
    }));
  }

  public getTowerBlocks(): TowerBlockRenderState[] {
    const result: TowerBlockRenderState[] = [];
    for (const tower of this.towers) {
      for (const b of tower.blocks) {
        result.push({
          position: [b.position[0], b.position[1], b.position[2]],
          quaternion: [
            b.quaternion[0],
            b.quaternion[1],
            b.quaternion[2],
            b.quaternion[3],
          ],
          scale: [b.scale[0], b.scale[1], b.scale[2]],
          color: b.color,
          active: b.active,
        });
      }
    }
    return result;
  }

  public getConfettiParticles(): ConfettiParticleRenderState[] {
    const result: ConfettiParticleRenderState[] = [];
    for (const confetti of this.confettis) {
      for (const p of confetti.particles) {
        result.push({
          position: [p.position[0], p.position[1], p.position[2]],
          rotation: [p.rotation[0], p.rotation[1], p.rotation[2]],
          color: p.color,
          active: p.active,
        });
      }
    }
    return result;
  }
}
