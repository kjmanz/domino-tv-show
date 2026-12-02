import type {
  BroadcastEvent,
  CameraCue,
  CommentaryCue,
  CourseDefinition,
  DominoInstance,
  GimmickDefinition,
  MonumentShape,
  MonumentStats,
  PlaybackPhase,
  ShowMode,
  ZoneDefinition,
  ZoneProgressRange,
} from '../types/domino';
import { GimmickSolver } from './GimmickSolver';

const MONUMENT_LABELS: Record<MonumentShape, string> = {
  cylinder_tower: 'ドミノタワー',
  torii_monument: '巨大鳥居',
  pagoda_monument: '五重塔',
  castle_monument: '天守閣',
  pyramid_monument: 'ピラミッド',
  colosseum_monument: 'コロッセオ',
  arc_monument: '凱旋門',
  eiffel_monument: 'エッフェル塔',
  tokyo_tower_monument: '東京タワー',
};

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
  private readonly activeListBuffer: number[] = [];
  private readonly dirtyIdsBuffer: number[] = [];
  private readonly dirtyStamp: Uint32Array;
  private frameStamp = 0;
  private readonly causalOrder: number[];
  private readonly causalRank: Int32Array;
  private readonly restAngles: Float32Array;
  private bounceCount: Uint8Array;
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
  private pendingResumeFrontier: number[] = [];
  private pendingResumeGimmicks: string[] = [];

  private frontPosition: [number, number, number] = [0, 0, 0];
  private frontYaw = 0;
  private needsFullSync = false;
  private idleCheckTimer = 0;

  constructor(course: CourseDefinition, onEvent: (event: BroadcastEvent) => void) {
    this.course = course;
    this.onEvent = onEvent;
    const dominoPositions = new Map<number, [number, number, number]>();
    for (const d of course.dominoes) {
      dominoPositions.set(d.id, [d.position[0], d.position[1], d.position[2]]);
    }
    this.gimmickSolver = new GimmickSolver(course.gimmicks, dominoPositions);

    const len = course.dominoes.length;
    this.dirtyStamp = new Uint32Array(len);
    this.restAngles = new Float32Array(len);
    this.bounceCount = new Uint8Array(len);
    this.propagated = new Uint8Array(len);
    this.gimmickFired = new Uint8Array(len);
    this.cuesFired = new Uint8Array(len);

    for (let i = 0; i < len; i++) {
      const d = course.dominoes[i];
      this.dominoById.set(d.id, d);
      this.idToIndex.set(d.id, i);
    }

    for (let i = 0; i < len; i++) {
      const d = course.dominoes[i];
      if (d.nextIds.length === 0) {
        this.restAngles[i] = 1.5;
      } else {
        let minDist = Infinity;
        for (let n = 0; n < d.nextIds.length; n++) {
          const next = this.dominoById.get(d.nextIds[n]);
          if (!next) continue;
          const dist = Math.hypot(
            next.position[0] - d.position[0],
            next.position[2] - d.position[2]
          );
          if (dist < minDist) minDist = dist;
        }
        this.restAngles[i] = Number.isFinite(minDist)
          ? Math.max(1.14, Math.min(1.36, 1.06 + (minDist - 0.36) * 0.62))
          : 1.24;
      }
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

    this.causalOrder = this.computeCausalOrder();
    this.causalRank = new Int32Array(len);
    for (let rank = 0; rank < this.causalOrder.length; rank++) {
      this.causalRank[this.causalOrder[rank]] = rank;
    }

    this.reset();
  }

  private computeCausalOrder(): number[] {
    const len = this.course.dominoes.length;
    if (len === 0) return [];

    const depth = new Float64Array(len);
    depth.fill(Infinity);
    depth[0] = 0;

    // Min-heap of [depth, index] for exact Dijkstra wave-depth ordering
    const heapDepth: number[] = [0];
    const heapIndex: number[] = [0];

    const pushHeap = (d: number, idx: number): void => {
      heapDepth.push(d);
      heapIndex.push(idx);
      let i = heapDepth.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heapDepth[parent] <= heapDepth[i]) break;
        const td = heapDepth[parent];
        const ti = heapIndex[parent];
        heapDepth[parent] = heapDepth[i];
        heapIndex[parent] = heapIndex[i];
        heapDepth[i] = td;
        heapIndex[i] = ti;
        i = parent;
      }
    };

    while (heapDepth.length > 0) {
      const d = heapDepth[0];
      const u = heapIndex[0];
      const lastD = heapDepth.pop()!;
      const lastI = heapIndex.pop()!;
      if (heapDepth.length > 0) {
        heapDepth[0] = lastD;
        heapIndex[0] = lastI;
        let i = 0;
        const n = heapDepth.length;
        while (true) {
          let smallest = i;
          const left = i * 2 + 1;
          const right = left + 1;
          if (left < n && heapDepth[left] < heapDepth[smallest]) smallest = left;
          if (right < n && heapDepth[right] < heapDepth[smallest]) smallest = right;
          if (smallest === i) break;
          const td = heapDepth[i];
          const ti = heapIndex[i];
          heapDepth[i] = heapDepth[smallest];
          heapIndex[i] = heapIndex[smallest];
          heapDepth[smallest] = td;
          heapIndex[smallest] = ti;
          i = smallest;
        }
      }

      if (d > depth[u]) continue;

      const domino = this.course.dominoes[u];
      for (let i = 0; i < domino.nextIds.length; i++) {
        const v = this.idToIndex.get(domino.nextIds[i]);
        if (v !== undefined && d + 1 < depth[v]) {
          depth[v] = d + 1;
          pushHeap(d + 1, v);
        }
      }

      if (domino.triggerGimmickId) {
        const g = this.gimmickById.get(domino.triggerGimmickId);
        if (g && g.targetDominoId !== undefined) {
          const v = this.idToIndex.get(g.targetDominoId);
          if (v !== undefined && d + 12 < depth[v]) {
            depth[v] = d + 12;
            pushHeap(d + 12, v);
          }
        }
      }
    }

    const order = Array.from({ length: len }, (_, i) => i);
    order.sort((a, b) => {
      const da = depth[a];
      const db = depth[b];
      if (da !== db) return da - db;
      return this.course.dominoes[a].id - this.course.dominoes[b].id;
    });
    return order;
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

  public getMonumentStats(): MonumentStats {
    return this.gimmickSolver.getMonumentStats();
  }

  public getZoneProgressRanges(): ZoneProgressRange[] {
    const zones = [...this.course.zones].sort((a, b) => a.index - b.index);
    if (zones.length === 0) return [];

    const len = this.course.dominoes.length;
    if (len === 0) {
      return zones.map((z) => ({
        zoneId: z.id,
        index: z.index,
        name: z.name,
        startRatio: 0,
        endRatio: 0,
      }));
    }

    const minRankByZone = new Map<string, number>();
    const maxRankByZone = new Map<string, number>();
    for (let i = 0; i < len; i++) {
      const zId = this.course.dominoes[i].zoneId;
      const rank = this.causalRank[i];
      const curMin = minRankByZone.get(zId);
      if (curMin === undefined || rank < curMin) minRankByZone.set(zId, rank);
      const curMax = maxRankByZone.get(zId);
      if (curMax === undefined || rank > curMax) maxRankByZone.set(zId, rank);
    }

    const ranges: ZoneProgressRange[] = [];
    let prevStart = 0;
    let prevEnd = 0;

    for (const z of zones) {
      const minRank = minRankByZone.get(z.id);
      const maxRank = maxRankByZone.get(z.id);
      let startRatio: number;
      let endRatio: number;

      if (minRank !== undefined && maxRank !== undefined) {
        startRatio = Math.max(prevStart, Math.min(1, minRank / len));
        endRatio = Math.max(startRatio, Math.min(1, (maxRank + 1) / len));
      } else {
        startRatio = Math.max(prevStart, prevEnd);
        endRatio = startRatio;
      }

      prevStart = startRatio;
      prevEnd = endRatio;
      ranges.push({
        zoneId: z.id,
        index: z.index,
        name: z.name,
        startRatio,
        endRatio,
      });
    }

    return ranges;
  }

  public getHighlightStops(): Array<{ gimmickId: string; ratio: number; label: string }> {
    const len = this.course.dominoes.length;
    if (len === 0) return [];

    const stops: Array<{ gimmickId: string; ratio: number; label: string }> = [];
    for (const g of this.course.gimmicks) {
      if (g.type !== 'tower_collapse') continue;
      const idx = this.idToIndex.get(g.triggerDominoId);
      if (idx === undefined) continue;

      const rank = this.causalRank[idx];
      const leadRank = Math.max(0, rank - 30);
      const ratio = Math.max(0, Math.min(0.98, leadRank / len));
      const shape = g.monumentShape ?? 'cylinder_tower';
      const label = g.flagLabel ?? MONUMENT_LABELS[shape] ?? 'モニュメント';
      stops.push({
        gimmickId: g.id,
        ratio,
        label,
      });
    }

    stops.sort((a, b) => a.ratio - b.ratio);
    return stops;
  }

  public tipDominoAt(dominoId: number, strength = 1.15): boolean {
    if (this.phase !== 'ready' && this.phase !== 'running') return false;
    const domino = this.getDomino(dominoId);
    if (!domino || domino.state !== 'standing') return false;

    const clampedStrength = Math.max(0.25, Math.min(2.0, strength));
    if (this.phase === 'ready') {
      this.pendingResumeFrontier = [];
      this.pendingResumeGimmicks = [];
      this.phase = 'running';
      this.elapsedMs = 0;
      this.idleCheckTimer = 0;

      const zone = this.zoneById.get(domino.zoneId);
      if (zone) {
        this.currentZone = zone;
        this.onEvent({ type: 'ZONE_ENTERED', zone });
      } else if (this.currentZone) {
        this.onEvent({ type: 'ZONE_ENTERED', zone: this.currentZone });
      }
    }

    this.tipDomino(dominoId, 6.8 + clampedStrength * 3.8, true);
    return true;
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
      if (
        this.fallingIds.size === 0 &&
        (this.pendingResumeFrontier.length > 0 ||
          this.pendingResumeGimmicks.length > 0)
      ) {
        for (const id of this.pendingResumeFrontier) {
          this.tipDomino(id, 10.0);
        }
        for (const gId of this.pendingResumeGimmicks) {
          this.gimmickSolver.trigger(gId);
        }
        this.pendingResumeFrontier = [];
        this.pendingResumeGimmicks = [];
      }
    }
  }

  public reset(): void {
    this.fallingIds.clear();
    this.bounceCount.fill(0);
    this.propagated.fill(0);
    this.gimmickFired.fill(0);
    this.cuesFired.fill(0);
    this.pendingResumeFrontier = [];
    this.pendingResumeGimmicks = [];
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
    if (first) {
      this.frontPosition[0] = first.position[0];
      this.frontPosition[1] = first.position[1];
      this.frontPosition[2] = first.position[2];
      this.frontYaw = first.yaw;
    } else {
      this.frontPosition[0] = 0;
      this.frontPosition[1] = 0;
      this.frontPosition[2] = 0;
      this.frontYaw = 0;
    }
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
    this.pendingResumeFrontier = [];
    this.pendingResumeGimmicks = [];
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
    this.bounceCount.fill(0);
    this.propagated.fill(0);
    this.gimmickFired.fill(0);
    this.cuesFired.fill(0);
    this.pendingResumeFrontier = [];
    this.pendingResumeGimmicks = [];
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
        d.angle = this.restAngles[i];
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
      this.frontPosition[0] = startDomino.position[0];
      this.frontPosition[1] = startDomino.position[1];
      this.frontPosition[2] = startDomino.position[2];
      this.frontYaw = startDomino.yaw;
      this.tipDomino(startDomino.id, 9.6);
    }
  }

  public seekToProgress(
    ratio: number,
    options?: { pause?: boolean }
  ): void {
    const r = Math.max(0, Math.min(1, ratio));
    const len = this.course.dominoes.length;
    if (len === 0) return;

    if (r <= 0.001) {
      this.pendingResumeFrontier = [];
      this.pendingResumeGimmicks = [];
      this.reset();
      return;
    }

    if (r >= 0.999) {
      this.fallingIds.clear();
      this.bounceCount.fill(0);
      this.pendingResumeFrontier = [];
      this.pendingResumeGimmicks = [];
      this.stalledDominoId = null;
      this.idleCheckTimer = 0;

      for (let i = 0; i < len; i++) {
        const d = this.course.dominoes[i];
        d.state = 'fallen';
        d.angle = this.restAngles[i];
        d.angularVelocity = 0;
        this.propagated[i] = 1;
        this.gimmickFired[i] = 1;
        this.cuesFired[i] = 1;
      }

      const completedGimmicks = new Set<string>();
      const confettiGimmicks: string[] = [];
      for (const g of this.course.gimmicks) {
        if (g.type === 'confetti' && !options?.pause) {
          confettiGimmicks.push(g.id);
        } else {
          completedGimmicks.add(g.id);
        }
      }
      this.gimmickSolver.markGimmicksCompleted(completedGimmicks);
      for (const id of confettiGimmicks) {
        this.gimmickSolver.trigger(id);
      }

      const lastZone = this.course.zones[this.course.zones.length - 1] ?? null;
      const lastDomino =
        this.course.dominoes[this.causalOrder[len - 1]] ??
        this.course.dominoes[len - 1];

      this.fallenCount = len;
      this.currentZone = lastZone;
      this.elapsedMs = this.course.estimatedDurationSec * 1000;
      const targetPos = lastZone ? lastZone.startPosition : lastDomino.position;
      this.frontPosition[0] = targetPos[0];
      this.frontPosition[1] = targetPos[1];
      this.frontPosition[2] = targetPos[2];
      this.frontYaw = lastDomino.yaw;
      this.needsFullSync = true;
      this.phase = options?.pause ? 'paused' : 'completed';

      if (!options?.pause) {
        this.completeCourse();
      }
      return;
    }

    const cutCount = Math.max(1, Math.min(len - 1, Math.floor(r * len)));
    this.fallingIds.clear();
    this.bounceCount.fill(0);
    this.propagated.fill(0);
    this.gimmickFired.fill(0);
    this.cuesFired.fill(0);
    this.pendingResumeFrontier = [];
    this.pendingResumeGimmicks = [];
    this.stalledDominoId = null;
    this.idleCheckTimer = 0;

    const fallenMask = new Uint8Array(len);
    for (let k = 0; k < cutCount; k++) {
      fallenMask[this.causalOrder[k]] = 1;
    }

    for (let i = 0; i < len; i++) {
      const d = this.course.dominoes[i];
      if (fallenMask[i] === 1) {
        d.state = 'fallen';
        d.angle = this.restAngles[i];
        d.angularVelocity = 0;
        this.propagated[i] = 1;
        this.gimmickFired[i] = 1;
        this.cuesFired[i] = 1;
      } else {
        d.state = 'standing';
        d.angle = 0;
        d.angularVelocity = 0;
      }
    }

    const frontierSet = new Set<number>();
    for (let i = 0; i < len; i++) {
      if (fallenMask[i] !== 1) continue;
      const d = this.course.dominoes[i];
      for (let n = 0; n < d.nextIds.length; n++) {
        const nextId = d.nextIds[n];
        const nextIdx = this.idToIndex.get(nextId);
        if (nextIdx !== undefined && fallenMask[nextIdx] === 0) {
          frontierSet.add(nextId);
        }
      }
    }

    const completedGimmicks = new Set<string>();
    const activeBoundaryGimmicks: string[] = [];
    for (const g of this.course.gimmicks) {
      const trigIdx = this.idToIndex.get(g.triggerDominoId);
      const targIdx =
        g.targetDominoId !== undefined
          ? this.idToIndex.get(g.targetDominoId)
          : undefined;
      if (trigIdx !== undefined && fallenMask[trigIdx] === 1) {
        if (targIdx !== undefined && fallenMask[targIdx] === 0) {
          activeBoundaryGimmicks.push(g.id);
        } else {
          completedGimmicks.add(g.id);
        }
      }
    }
    this.gimmickSolver.markGimmicksCompleted(completedGimmicks);

    const cutNextDomino = this.course.dominoes[this.causalOrder[cutCount]];
    if (frontierSet.size === 0 && activeBoundaryGimmicks.length === 0) {
      frontierSet.add(cutNextDomino.id);
    }

    if (frontierSet.size > 0) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let sinSum = 0;
      let cosSum = 0;
      let count = 0;
      for (const id of frontierSet) {
        const fd = this.getDomino(id);
        if (!fd) continue;
        sx += fd.position[0];
        sy += fd.position[1];
        sz += fd.position[2];
        sinSum += Math.sin(fd.yaw);
        cosSum += Math.cos(fd.yaw);
        count += 1;
      }
      if (count > 0) {
        this.frontPosition[0] = sx / count;
        this.frontPosition[1] = sy / count;
        this.frontPosition[2] = sz / count;
        this.frontYaw = Math.atan2(sinSum, cosSum);
      } else {
        this.frontPosition[0] = cutNextDomino.position[0];
        this.frontPosition[1] = cutNextDomino.position[1];
        this.frontPosition[2] = cutNextDomino.position[2];
        this.frontYaw = cutNextDomino.yaw;
      }
    } else {
      this.frontPosition[0] = cutNextDomino.position[0];
      this.frontPosition[1] = cutNextDomino.position[1];
      this.frontPosition[2] = cutNextDomino.position[2];
      this.frontYaw = cutNextDomino.yaw;
    }

    this.fallenCount = cutCount;
    this.currentZone =
      this.zoneById.get(cutNextDomino.zoneId) ?? this.currentZone;
    this.elapsedMs = r * this.course.estimatedDurationSec * 1000;
    this.needsFullSync = true;
    this.refreshHappeningSchedule(cutNextDomino.id);

    let bestCue: CameraCue | null = null;
    let bestCueRank = -1;
    for (const cue of this.course.cameraCues) {
      if (cue.mode === 'dramatic_slow') continue;
      const cueIdx = this.idToIndex.get(cue.triggerDominoId);
      if (cueIdx !== undefined && fallenMask[cueIdx] === 1) {
        const rank = this.causalRank[cueIdx];
        if (rank >= bestCueRank) {
          bestCueRank = rank;
          bestCue = cue;
        }
      }
    }
    let cueUsable = false;
    if (bestCue) {
      if (bestCue.mode === 'chase') {
        cueUsable = true;
      } else if (bestCue.mode === 'fixed') {
        if (!bestCue.lookAt && !bestCue.position) {
          cueUsable = true;
        } else {
          const target = bestCue.lookAt ?? bestCue.position!;
          const dist = Math.hypot(
            this.frontPosition[0] - target[0],
            this.frontPosition[2] - target[2]
          );
          cueUsable = dist <= 20;
        }
      } else if (bestCue.mode === 'overhead') {
        if (!bestCue.lookAt && !bestCue.position) {
          cueUsable = true;
        } else {
          const target = bestCue.lookAt ?? bestCue.position!;
          const dist = Math.hypot(
            this.frontPosition[0] - target[0],
            this.frontPosition[2] - target[2]
          );
          cueUsable = dist <= 32;
        }
      }
    }

    if (bestCue && cueUsable) {
      this.onEvent({ type: 'CAMERA_CUE', cue: bestCue });
    } else {
      this.onEvent({
        type: 'CAMERA_CUE',
        cue: {
          triggerDominoId: cutNextDomino.id,
          mode: 'chase',
          offset: [-6.5, 9.0, -10.5],
          lookAtOffset: [0, 0.5, 1.5],
          transitionSeconds: 0.6,
        },
      });
    }

    if (this.currentZone) {
      this.onEvent({ type: 'ZONE_ENTERED', zone: this.currentZone });
    }

    if (options?.pause) {
      this.pendingResumeFrontier = Array.from(frontierSet);
      this.pendingResumeGimmicks = activeBoundaryGimmicks;
      this.phase = 'paused';
    } else {
      this.phase = 'running';
      for (const id of frontierSet) {
        this.tipDomino(id, 10.0);
      }
      for (const gId of activeBoundaryGimmicks) {
        this.gimmickSolver.trigger(gId);
      }
    }
  }

  private markDirty(dominoId: number): void {
    const idx = this.idToIndex.get(dominoId);
    if (idx === undefined) return;
    if (this.dirtyStamp[idx] !== this.frameStamp) {
      this.dirtyStamp[idx] = this.frameStamp;
      this.dirtyIdsBuffer.push(dominoId);
    }
  }

  public step(dt: number): SimulationStepResult {
    const fullSync = this.needsFullSync;
    this.needsFullSync = false;

    // Even while paused or completed, let active confetti/tower dust settle gently if not paused
    if (this.phase === 'completed') {
      this.gimmickSolver.update(Math.min(dt, 0.05), () => {});
    }

    if (this.phase !== 'running' || dt <= 0) {
      this.dirtyIdsBuffer.length = 0;
      return {
        dirtyDominoIds: this.dirtyIdsBuffer,
        needsFullSync: fullSync,
        frontPosition: [...this.frontPosition],
        frontYaw: this.frontYaw,
        fallenCount: this.fallenCount,
        elapsedMs: this.elapsedMs,
        currentZone: this.currentZone,
        phase: this.phase,
      };
    }

    if (this.frameStamp >= 0xfffffffe) {
      this.dirtyStamp.fill(0);
      this.frameStamp = 1;
    } else {
      this.frameStamp += 1;
    }
    this.dirtyIdsBuffer.length = 0;

    const clampedDt = Math.min(dt, 0.25);
    this.elapsedMs += clampedDt * 1000;

    const subSteps = Math.min(32, Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_SEC)));
    const subDt = clampedDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      if (this.phase !== 'running') break;
      this.stepPhysicsSubstep(subDt);
    }

    if (this.phase === 'running') {
      const activeBall = this.gimmickSolver.getActiveBallFront();
      if (activeBall && this.fallingIds.size < 4) {
        this.frontPosition[0] = activeBall.position[0];
        this.frontPosition[1] = activeBall.position[1];
        this.frontPosition[2] = activeBall.position[2];
        this.frontYaw = activeBall.yaw;
      } else if (this.fallingIds.size > 0) {
        let sumW = 0;
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        let sumSin = 0;
        let sumCos = 0;

        for (const id of this.fallingIds) {
          const domino = this.getDomino(id);
          if (!domino || domino.state !== 'falling') continue;
          const idx = this.idToIndex.get(id) ?? id;
          const maxAng = Math.max(0.1, this.restAngles[idx]);
          const t = Math.max(0, Math.min(1, domino.angle / maxAng));
          const inv = 1 - t;
          const w = inv * inv + 0.04;

          sumW += w;
          sumX += domino.position[0] * w;
          sumY += domino.position[1] * w;
          sumZ += domino.position[2] * w;
          sumSin += Math.sin(domino.yaw) * w;
          sumCos += Math.cos(domino.yaw) * w;
        }

        if (sumW > 0) {
          const invW = 1 / sumW;
          this.frontPosition[0] = sumX * invW;
          this.frontPosition[1] = sumY * invW;
          this.frontPosition[2] = sumZ * invW;
          this.frontYaw = Math.atan2(sumSin, sumCos);
        }
      }
    }

    this.checkCompletion(clampedDt);

    return {
      dirtyDominoIds: this.dirtyIdsBuffer,
      needsFullSync: fullSync,
      frontPosition: [...this.frontPosition],
      frontYaw: this.frontYaw,
      fallenCount: this.fallenCount,
      elapsedMs: this.elapsedMs,
      currentZone: this.currentZone,
      phase: this.phase,
    };
  }

  private stepPhysicsSubstep(dt: number): void {
    const activeList = this.activeListBuffer;
    activeList.length = 0;
    for (const id of this.fallingIds) {
      activeList.push(id);
    }

    for (let k = 0; k < activeList.length; k++) {
      if (this.phase !== 'running') break;

      const id = activeList[k];
      const domino = this.getDomino(id);
      if (!domino || domino.state !== 'falling') {
        this.fallingIds.delete(id);
        continue;
      }

      const idx = this.idToIndex.get(id) ?? id;
      const maxAngle = this.restAngles[idx];

      // 1-DOF gravity + impact angular integration
      const gravityTorque = 32.0 * Math.sin(domino.angle + 0.16);
      domino.angularVelocity += gravityTorque * dt;
      domino.angle += domino.angularVelocity * dt;
      this.markDirty(id);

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
          position: domino.position,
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
              this.frontPosition[0] = stalled.position[0];
              this.frontPosition[1] = stalled.position[1];
              this.frontPosition[2] = stalled.position[2];
              this.frontYaw = stalled.yaw;
              this.onEvent({
                type: 'HAPPENING_STOPPED',
                dominoId: nextId,
                position: [...stalled.position],
              });
              return;
            }
          }

          this.tipDomino(nextId, 9.0, true);
        }
      }

      if (domino.angle >= maxAngle) {
        if (this.bounceCount[idx] === 0 && domino.angularVelocity > 1.8) {
          domino.angle = maxAngle;
          domino.angularVelocity = -domino.angularVelocity * 0.14;
          this.bounceCount[idx] = 1;
        } else {
          domino.angle = maxAngle;
          domino.angularVelocity = 0;
          domino.state = 'fallen';
          this.fallingIds.delete(id);
        }
      }
    }

    if (this.phase === 'running') {
      this.gimmickSolver.update(
        dt,
        (targetDominoId) => {
          this.tipDomino(targetDominoId, 9.6, true);
        },
        (gimmick) => {
          // Optional completion/impact notification from gimmick arrival
          if (gimmick.type === 'ball_run' || gimmick.type === 'seesaw') {
            // Target domino tipped above
          }
        },
        (gimmick) => {
          this.onEvent({ type: 'GIMMICK_IMPACT', gimmick });
        },
        (kind, noteIndex, freqHz, position) => {
          this.onEvent({
            type: 'PITAGORA_SOUND',
            kind,
            noteIndex,
            freqHz,
            position,
          });
        }
      );
    }
  }

  private tipDomino(
    dominoId: number,
    initialAngularVelocity: number,
    markDirty = false
  ): void {
    const domino = this.getDomino(dominoId);
    if (!domino || domino.state !== 'standing') return;

    domino.state = 'falling';
    domino.angularVelocity = initialAngularVelocity;
    this.fallingIds.add(dominoId);
    this.fallenCount += 1;
    this.idleCheckTimer = 0;
    if (markDirty) {
      this.markDirty(dominoId);
    }

    this.frontPosition[0] = domino.position[0];
    this.frontPosition[1] = domino.position[1];
    this.frontPosition[2] = domino.position[2];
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
