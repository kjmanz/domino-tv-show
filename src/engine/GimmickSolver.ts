import type { GimmickDefinition } from '../types/domino';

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

const TOWER_PALETTE = [
  0xfacc15, // gold
  0xef4444, // crimson
  0x3b82f6, // royal blue
  0x10b981, // emerald
  0xf97316, // orange
  0xf8fafc, // ivory white
];

const CONFETTI_PALETTE = [
  0xfacc15,
  0xef4444,
  0x3b82f6,
  0x10b981,
  0xec4899,
  0xa855f7,
  0xf97316,
  0x22d3ee,
  0xffffff,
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

/**
 * Dedicated physics solver for non-domino Rube Goldberg gimmicks:
 * rolling steel balls, seesaw flips, 72-block tower collapses, and finale confetti.
 */
export class GimmickSolver {
  private readonly definitions: GimmickDefinition[];
  private balls: BallSim[] = [];
  private seesaws: SeesawSim[] = [];
  private towers: TowerSim[] = [];
  private confettis: ConfettiSim[] = [];
  private gimmickById = new Map<string, { kind: string; index: number }>();

  constructor(gimmicks: GimmickDefinition[]) {
    this.definitions = gimmicks;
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
            tiltAngle: 0.24, // incoming -Z end starts raised; +Z target end starts low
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
          const radius = def.towerRadius ?? 1.5;
          const blocks = this.buildTowerBlocks(def.origin, radius);
          this.towers.push({
            def,
            origin: [...def.origin],
            radius,
            blocks,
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

  private buildTowerBlocks(
    origin: [number, number, number],
    radius: number
  ): TowerBlockSim[] {
    const blocks: TowerBlockSim[] = [];
    const layers = 12;
    const perLayer = 6; // 12 * 6 = 72 blocks
    const blockH = 0.36;
    const blockD = 0.4;

    for (let layer = 0; layer < layers; layer++) {
      const layerRadius = radius * (1 - layer * 0.022);
      const blockW = Math.max(0.48, layerRadius * 0.88);
      const y = origin[1] + blockH * 0.5 + layer * blockH;
      const angleOffset = (layer % 2) * (Math.PI / perLayer);
      const color = TOWER_PALETTE[layer % TOWER_PALETTE.length];

      for (let i = 0; i < perLayer; i++) {
        if (blocks.length >= TOWER_BLOCK_COUNT) break;
        const theta = (i / perLayer) * Math.PI * 2 + angleOffset;
        const x = origin[0] + Math.cos(theta) * layerRadius;
        const z = origin[2] + Math.sin(theta) * layerRadius;

        // Align block long axis tangent to circle (Y rotation = -theta)
        const halfY = -theta * 0.5;
        const q: [number, number, number, number] = [
          0,
          Math.sin(halfY),
          0,
          Math.cos(halfY),
        ];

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

    return blocks;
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
        const rng = createSeededRng(hashString(tower.def.id) ^ 0x517cc1b7);
        const podiumRadius = tower.radius * 1.12;

        for (const b of tower.blocks) {
          const angle = rng() * Math.PI * 2;
          const dist = tower.radius * (1.35 + rng() * 2.4);
          const x = tower.origin[0] + Math.cos(angle) * dist;
          const z = tower.origin[2] + Math.sin(angle) * dist;
          const supportY = dist < podiumRadius ? tower.origin[1] : 0;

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
      const rng = createSeededRng(hashString(tower.def.id) ^ 0x9e3779b9);

      for (const block of tower.blocks) {
        const dx = block.position[0] - tower.origin[0];
        const dz = block.position[2] - tower.origin[2];
        const dist = Math.max(0.2, Math.hypot(dx, dz));
        const nx = dx / dist;
        const nz = dz / dist;
        const heightFactor = 0.7 + ((block.position[1] - tower.origin[1]) / 4.5) * 0.6;
        const radialSpeed = (3.4 + rng() * 3.8) * heightFactor;
        const tangentSpeed = (rng() - 0.5) * 2.8;

        block.velocity[0] = nx * radialSpeed - nz * tangentSpeed;
        block.velocity[1] = 2.0 + rng() * 4.2;
        block.velocity[2] = nz * radialSpeed + nx * tangentSpeed;
        block.angularVelocity[0] = (rng() - 0.5) * 10.5;
        block.angularVelocity[1] = (rng() - 0.5) * 8.5;
        block.angularVelocity[2] = (rng() - 0.5) * 10.5;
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

  public update(
    dt: number,
    onTargetTriggered: (targetDominoId: number) => void,
    onGimmickEvent?: (gimmick: GimmickDefinition) => void
  ): void {
    if (dt <= 0) return;
    const clampedDt = Math.min(dt, 0.05);

    this.updateBalls(clampedDt, onTargetTriggered, onGimmickEvent);
    this.updateSeesaws(clampedDt, onTargetTriggered, onGimmickEvent);
    this.updateTowers(clampedDt, onTargetTriggered, onGimmickEvent);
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
    onGimmickEvent?: (gimmick: GimmickDefinition) => void
  ): void {
    for (const tower of this.towers) {
      if (!tower.triggered || tower.settled) continue;

      tower.elapsed += dt;
      if (!tower.targetFired && tower.elapsed >= 0.65) {
        tower.targetFired = true;
        if (tower.def.targetDominoId !== undefined) {
          onTargetTriggered(tower.def.targetDominoId);
        }
        onGimmickEvent?.(tower.def);
      }

      let allBlocksSettled = true;
      const gravity = 20.0;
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
        const supportY = distFromCenter < podiumRadius ? tower.origin[1] : 0;
        const floorY = supportY + block.scale[1] * 0.5;

        if (block.position[1] <= floorY) {
          block.position[1] = floorY;
          if (Math.abs(block.velocity[1]) > 1.2) {
            block.velocity[1] = -block.velocity[1] * 0.36;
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
