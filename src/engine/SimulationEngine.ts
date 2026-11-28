import type {
  BroadcastEvent,
  CameraCue,
  CommentaryCue,
  CourseDefinition,
  DominoInstance,
  GimmickDefinition,
  PlaybackPhase,
  ShowMode,
  ZoneDefinition,
} from '../types/domino';
import { GimmickSolver } from './GimmickSolver';

export interface SimulationStepResult {
  dirtyDominoIds: number[];
  needsFullSync: boolean;
  frontPosition: [number, number, number];
  frontYaw: number;
  fallenCount: number;
  elapsedMs: number;
  currentZone: ZoneDefinition | null;
  phase: PlaybackPhase;
}

const PROPAGATION_THRESHOLD_RAD = 0.38;
const LEAN_ANGLE_RAD = 1.3;
const TERMINAL_ANGLE_RAD = 1.54;
const MAX_SUBSTEP_SEC = 1 / 120;

/**
 * High-speed hybrid chain-reaction simulation engine for 10,000–20,000+ dominoes.
 * Updates only active falling dominoes each frame so 60fps rendering stays effortless.
 */
export class SimulationEngine {
  private readonly course: CourseDefinition;
  private readonly onEvent: (event: BroadcastEvent) => void;
  private readonly gimmickSolver: GimmickSolver;

  private readonly dominoById = new Map<number, DominoInstance>();
  private readonly idToIndex = new Map<number, number>();
  private readonly zoneById = new Map<string, ZoneDefinition>();
  private readonly gimmickById = new Map<string, GimmickDefinition>();
  private readonly cameraCuesByDomino = new Map<number, CameraCue[]>();
  private readonly commentaryCuesByDomino = new Map<number, CommentaryCue[]>();

  private readonly fallingIds = new Set<number>();
  private propagated: Uint8Array;
  private gimmickFired: Uint8Array;
  private cuesFired: Uint8Array;

  private showMode: ShowMode = 'perfect';
  private phase: PlaybackPhase = 'ready';
  private fallenCount = 0;
  private elapsedMs = 0;
  private rescueCount = 0;
  private currentZone: ZoneDefinition | null = null;
  private stalledDominoId: number | null = null;
  private scheduledHappeningIds = new Set<number>();
  private rescuedHappeningIds = new Set<number>();

  private frontPosition: [number, number, number] = [0, 0, 0];
  private frontYaw = 0;
  private needsFullSync = false;
  private idleCheckTimer = 0;

  constructor(course: CourseDefinition, onEvent: (event: BroadcastEvent) => void) {
    this.course = course;
    this.onEvent = onEvent;
    this.gimmickSolver = new GimmickSolver(course.gimmicks);

    const len = course.dominoes.length;
    this.propagated = new Uint8Array(len);
    this.gimmickFired = new Uint8Array(len);
    this.cuesFired = new Uint8Array(len);

    for (let i = 0; i < len; i++) {
      const d = course.dominoes[i];
      this.dominoById.set(d.id, d);
      this.idToIndex.set(d.id, i);
    }

    for (const z of course.zones) {
      this.zoneById.set(z.id, z);
    }

    for (const g of course.gimmicks) {
      this.gimmickById.set(g.id, g);
    }

    for (const cue of course.cameraCues) {
      const list = this.cameraCuesByDomino.get(cue.triggerDominoId);
      if (list) list.push(cue);
      else this.cameraCuesByDomino.set(cue.triggerDominoId, [cue]);
    }

    for (const cue of course.commentaryCues) {
      const list = this.commentaryCuesByDomino.get(cue.triggerDominoId);
      if (list) list.push(cue);
      else this.commentaryCuesByDomino.set(cue.triggerDominoId, [cue]);
    }

    this.reset();
  }

  public getCourse(): CourseDefinition {
    return this.course;
  }

  public getGimmickSolver(): GimmickSolver {
    return this.gimmickSolver;
  }

  public getPhase(): PlaybackPhase {
    return this.phase;
  }

  public getStalledDominoId(): number | null {
    return this.stalledDominoId;
  }

  public getActiveFallingCount(): number {
    return this.fallingIds.size;
  }

  public setShowMode(mode: ShowMode): void {
    this.showMode = mode;
    if (mode === 'happening') {
      this.refreshHappeningSchedule();
    } else {
      this.scheduledHappeningIds.clear();
      if (this.phase === 'happening_stopped') {
        this.rescueHappening();
      }
    }
  }

  public setPaused(paused: boolean): void {
    if (paused && this.phase === 'running') {
      this.phase = 'paused';
    } else if (!paused && this.phase === 'paused') {
      this.phase = 'running';
    }
  }

  public reset(): void {
    this.fallingIds.clear();
    this.propagated.fill(0);
    this.gimmickFired.fill(0);
    this.cuesFired.fill(0);
    this.gimmickSolver.reset();

    for (const d of this.course.dominoes) {
      d.state = 'standing';
      d.angle = 0;
      d.angularVelocity = 0;
    }

    this.phase = 'ready';
    this.fallenCount = 0;
    this.elapsedMs = 0;
    this.rescueCount = 0;
    this.stalledDominoId = null;
    this.rescuedHappeningIds.clear();
    this.idleCheckTimer = 0;
    this.currentZone = this.course.zones[0] ?? null;

    const first = this.course.dominoes[0];
    this.frontPosition = first ? [...first.position] : [0, 0, 0];
    this.frontYaw = first ? first.yaw : 0;
    this.needsFullSync = true;

    this.refreshHappeningSchedule();
  }

  private refreshHappeningSchedule(minDominoId = 0): void {
    this.scheduledHappeningIds.clear();
    if (this.showMode !== 'happening') return;

    const candidates = this.course.happeningCandidateIds.filter((id) => {
      if (id < minDominoId || this.rescuedHappeningIds.has(id)) return false;
      const d = this.getDomino(id);
      return d !== undefined && d.state === 'standing';
    });

    if (candidates.length === 0) return;

    const remainingSlots = Math.max(0, 2 - this.rescuedHappeningIds.size);
    if (remainingSlots === 0) return;

    if (candidates.length === 1 || remainingSlots === 1) {
      this.scheduledHappeningIds.add(candidates[0]);
      return;
    }

    // Pick 2 well-spaced dramatic stops across the course
    this.scheduledHappeningIds.add(candidates[0]);
    const secondIdx = Math.min(
      candidates.length - 1,
      Math.max(1, Math.floor(candidates.length * 0.6))
    );
    this.scheduledHappeningIds.add(candidates[secondIdx]);
  }

  public pushFirst(strength = 1): void {
    if (this.phase !== 'ready') return;
    const first = this.course.dominoes[0];
    if (!first) return;

    const clampedStrength = Math.max(0.25, Math.min(2.0, strength));
    this.phase = 'running';
    this.elapsedMs = 0;
    this.idleCheckTimer = 0;

    if (this.currentZone) {
      this.onEvent({ type: 'ZONE_ENTERED', zone: this.currentZone });
    }

    this.tipDomino(first.id, 6.8 + clampedStrength * 3.8);
  }

  public rescueHappening(): void {
    if (this.phase !== 'happening_stopped' || this.stalledDominoId === null) {
      return;
    }

    const targetId = this.stalledDominoId;
    this.rescuedHappeningIds.add(targetId);
    this.scheduledHappeningIds.delete(targetId);
    this.stalledDominoId = null;
    this.rescueCount += 1;
    this.phase = 'running';
    this.idleCheckTimer = 0;

    this.tipDomino(targetId, 11.2);
  }

  public jumpToZone(zoneId: string): void {
    const targetZone = this.zoneById.get(zoneId);
    if (!targetZone) return;

    this.fallingIds.clear();
    this.propagated.fill(0);
    this.gimmickFired.fill(0);
    this.cuesFired.fill(0);
    this.gimmickSolver.reset();

    let fallen = 0;
    for (let i = 0; i < this.course.dominoes.length; i++) {
      const d = this.course.dominoes[i];
      const dz = this.zoneById.get(d.zoneId);
      const isPrior =
        d.id < targetZone.startDominoId &&
        (dz ? dz.index < targetZone.index : true);

      if (isPrior) {
        d.state = 'fallen';
        d.angle = d.nextIds.length > 0 ? LEAN_ANGLE_RAD : TERMINAL_ANGLE_RAD;
        d.angularVelocity = 0;
        this.propagated[i] = 1;
        this.gimmickFired[i] = 1;
        this.cuesFired[i] = 1;
        fallen += 1;
      } else {
        d.state = 'standing';
        d.angle = 0;
        d.angularVelocity = 0;
      }
    }

    this.gimmickSolver.markGimmicksBeforeDomino(targetZone.startDominoId);

    this.fallenCount = fallen;
    this.stalledDominoId = null;
    this.idleCheckTimer = 0;
    this.currentZone = targetZone;
    this.phase = 'running';
    this.needsFullSync = true;

    this.refreshHappeningSchedule(targetZone.startDominoId + 1);
    this.onEvent({ type: 'ZONE_ENTERED', zone: targetZone });

    const startDomino = this.getDomino(targetZone.startDominoId);
    if (startDomino) {
      this.frontPosition = [...startDomino.position];
      this.frontYaw = startDomino.yaw;
      this.tipDomino(startDomino.id, 9.6);
    }
  }

  public step(dt: number): SimulationStepResult {
    const dirtySet = new Set<number>();
    const fullSync = this.needsFullSync;
    this.needsFullSync = false;

    // Even while paused or completed, let active confetti/tower dust settle gently if not paused
    if (this.phase === 'completed') {
      this.gimmickSolver.update(Math.min(dt, 0.05), () => {});
    }

    if (this.phase !== 'running' || dt <= 0) {
      return {
        dirtyDominoIds: [],
        needsFullSync: fullSync,
        frontPosition: [...this.frontPosition],
        frontYaw: this.frontYaw,
        fallenCount: this.fallenCount,
        elapsedMs: this.elapsedMs,
        currentZone: this.currentZone,
        phase: this.phase,
      };
    }

    const clampedDt = Math.min(dt, 0.25);
    this.elapsedMs += clampedDt * 1000;

    const subSteps = Math.min(32, Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_SEC)));
    const subDt = clampedDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      if (this.phase !== 'running') break;
      this.stepPhysicsSubstep(subDt, dirtySet);
    }

    const activeBall = this.gimmickSolver.getActiveBallFront();
    if (activeBall && this.fallingIds.size < 4) {
      this.frontPosition = activeBall.position;
      this.frontYaw = activeBall.yaw;
    }

    this.checkCompletion(clampedDt);

    return {
      dirtyDominoIds: Array.from(dirtySet),
      needsFullSync: fullSync,
      frontPosition: [...this.frontPosition],
      frontYaw: this.frontYaw,
      fallenCount: this.fallenCount,
      elapsedMs: this.elapsedMs,
      currentZone: this.currentZone,
      phase: this.phase,
    };
  }

  private stepPhysicsSubstep(dt: number, dirtySet: Set<number>): void {
    const activeList = Array.from(this.fallingIds);

    for (let k = 0; k < activeList.length; k++) {
      if (this.phase !== 'running') break;

      const id = activeList[k];
      const domino = this.getDomino(id);
      if (!domino || domino.state !== 'falling') {
        this.fallingIds.delete(id);
        continue;
      }

      const idx = this.idToIndex.get(id) ?? id;
      const maxAngle =
        domino.nextIds.length > 0 ? LEAN_ANGLE_RAD : TERMINAL_ANGLE_RAD;

      // 1-DOF gravity + impact angular integration
      const gravityTorque = 32.0 * Math.sin(domino.angle + 0.16);
      domino.angularVelocity += gravityTorque * dt;
      domino.angle += domino.angularVelocity * dt;
      dirtySet.add(id);

      // Propagate impulse once when domino crosses tip threshold
      if (
        this.propagated[idx] === 0 &&
        domino.angle >= PROPAGATION_THRESHOLD_RAD
      ) {
        this.propagated[idx] = 1;

        this.onEvent({
          type: 'DOMINO_FALLEN',
          dominoId: id,
          count: this.fallenCount,
          total: this.course.totalDominoes,
          position: [...domino.position],
          zoneId: domino.zoneId,
        });

        // Trigger associated gimmick once
        if (domino.triggerGimmickId && this.gimmickFired[idx] === 0) {
          this.gimmickFired[idx] = 1;
          this.gimmickSolver.trigger(domino.triggerGimmickId);
          const g = this.gimmickById.get(domino.triggerGimmickId);
          if (g) {
            this.onEvent({ type: 'GIMMICK_TRIGGERED', gimmick: g });
          }
        }

        // Propagate to downstream dominoes (checking for scheduled happening stops)
        for (let n = 0; n < domino.nextIds.length; n++) {
          const nextId = domino.nextIds[n];

          if (
            this.showMode === 'happening' &&
            this.scheduledHappeningIds.has(nextId)
          ) {
            const stalled = this.getDomino(nextId);
            if (stalled && stalled.state === 'standing') {
              this.stalledDominoId = nextId;
              this.phase = 'happening_stopped';
              this.frontPosition = [...stalled.position];
              this.frontYaw = stalled.yaw;
              this.onEvent({
                type: 'HAPPENING_STOPPED',
                dominoId: nextId,
                position: [...stalled.position],
              });
              return;
            }
          }

          this.tipDomino(nextId, 9.0, dirtySet);
        }
      }

      if (domino.angle >= maxAngle) {
        domino.angle = maxAngle;
        domino.angularVelocity = 0;
        domino.state = 'fallen';
        this.fallingIds.delete(id);
      }
    }

    if (this.phase === 'running') {
      this.gimmickSolver.update(
        dt,
        (targetDominoId) => {
          this.tipDomino(targetDominoId, 9.6, dirtySet);
        },
        (gimmick) => {
          // Optional completion/impact notification from gimmick arrival
          if (gimmick.type === 'ball_run' || gimmick.type === 'seesaw') {
            // Target domino tipped above
          }
        }
      );
    }
  }

  private tipDomino(
    dominoId: number,
    initialAngularVelocity: number,
    dirtySet?: Set<number>
  ): void {
    const domino = this.getDomino(dominoId);
    if (!domino || domino.state !== 'standing') return;

    domino.state = 'falling';
    domino.angularVelocity = initialAngularVelocity;
    this.fallingIds.add(dominoId);
    this.fallenCount += 1;
    this.idleCheckTimer = 0;
    dirtySet?.add(dominoId);

    this.frontPosition = [...domino.position];
    this.frontYaw = domino.yaw;

    const idx = this.idToIndex.get(dominoId) ?? dominoId;
    if (this.cuesFired[idx] === 0) {
      this.cuesFired[idx] = 1;

      const zone = this.zoneById.get(domino.zoneId);
      if (zone && (!this.currentZone || zone.index > this.currentZone.index)) {
        this.currentZone = zone;
        this.onEvent({ type: 'ZONE_ENTERED', zone });
      }

      const camCues = this.cameraCuesByDomino.get(dominoId);
      if (camCues) {
        for (const cue of camCues) {
          this.onEvent({ type: 'CAMERA_CUE', cue });
        }
      }

      const commCues = this.commentaryCuesByDomino.get(dominoId);
      if (commCues) {
        for (const cue of commCues) {
          this.onEvent({ type: 'COMMENTARY', cue });
        }
      }
    }
  }

  private checkCompletion(dt: number): void {
    if (this.phase !== 'running') return;
    if (this.fallingIds.size > 0 || this.gimmickSolver.hasPendingChainGimmicks()) {
      this.idleCheckTimer = 0;
      return;
    }

    const threshold = Math.floor(this.course.totalDominoes * 0.995);
    if (this.fallenCount >= threshold && this.fallenCount > 0) {
      this.completeCourse();
      return;
    }

    // Safety fallback if the final domino finished and nothing else is active
    if (this.fallenCount > 0) {
      this.idleCheckTimer += dt;
      if (this.idleCheckTimer >= 1.25) {
        this.completeCourse();
      }
    }
  }

  private completeCourse(): void {
    this.phase = 'completed';
    this.onEvent({
      type: 'COURSE_COMPLETED',
      elapsedMs: this.elapsedMs,
      rescueCount: this.rescueCount,
      totalCount: this.fallenCount,
    });
  }

  private getDomino(id: number): DominoInstance | undefined {
    const direct = this.course.dominoes[id];
    if (direct && direct.id === id) return direct;
    return this.dominoById.get(id);
  }
}
