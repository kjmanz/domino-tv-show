import type {
  CameraCue,
  CommentaryCue,
  CourseProp,
  DominoInstance,
  GimmickDefinition,
  ZoneDefinition,
} from '../../types/domino';
import type { MuralMatrix } from '../murals/muralData';

/**
 * Standard spacing between consecutive dominoes along a path.
 * Domino dimensions are width=0.42, height=1.0, thickness=0.14.
 * Spacing ~0.52 ensures reliable toppling without overlap or stalling.
 */
export const DOMINO_STEP = 0.52;

/**
 * Yaw convention:
 *   yaw = Math.atan2(dx, dz)
 * Local +Z forward direction in world space is (Math.sin(yaw), 0, Math.cos(yaw)).
 * Tilting forward rotates around local X so the domino's top moves along (sin(yaw), 0, cos(yaw)).
 */
export function computeYaw(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

export function forwardFromYaw(yaw: number): [number, number, number] {
  return [Math.sin(yaw), 0, Math.cos(yaw)];
}

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hslToHex(h: number, s: number, l: number): number {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const ri = Math.round((r + m) * 255);
  const gi = Math.round((g + m) * 255);
  const bi = Math.round((b + m) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

export function rainbowColor(t: number, offsetDeg = 0): number {
  return hslToHex(offsetDeg + t * 360, 0.28, 0.68);
}

export function studioGradientColor(t: number, palette: readonly number[]): number {
  if (palette.length === 0) return 0xf4efe6;
  if (palette.length === 1) return palette[0];
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (palette.length - 1);
  const idx = Math.min(palette.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c1 = palette[idx];
  const c2 = palette[idx + 1];
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(r1 + (r2 - r1) * frac);
  const g = Math.round(g1 + (g2 - g1) * frac);
  const b = Math.round(b1 + (b2 - b1) * frac);
  return (r << 16) | (g << 8) | b;
}

export function paletteColor(palette: readonly number[], index: number): number {
  return palette[((index % palette.length) + palette.length) % palette.length];
}

export type Vec3 = [number, number, number];
export type ColorFn = (index: number, total: number) => number;

export interface PathResult {
  firstId: number;
  lastId: number;
  endPos: Vec3;
  endYaw: number;
  ids: number[];
}

export class CourseBuilder {
  readonly rng: () => number;
  readonly dominoes: DominoInstance[] = [];
  readonly props: CourseProp[] = [];
  readonly zones: ZoneDefinition[] = [];
  readonly cameraCues: CameraCue[] = [];
  readonly commentaryCues: CommentaryCue[] = [];
  readonly gimmicks: GimmickDefinition[] = [];
  readonly happeningCandidateIds: number[] = [];

  private currentZoneId = 'zone-1';
  private activeZoneMeta: {
    id: string;
    index: number;
    name: string;
    subtitle: string;
    startDominoId: number;
    startPosition: Vec3;
  } | null = null;
  private propSeq = 0;

  constructor(seed = 20261128) {
    this.rng = createRng(seed);
  }

  private nextPropId(prefix: string): string {
    this.propSeq += 1;
    return `${prefix}-${this.propSeq}`;
  }

  beginZone(id: string, index: number, name: string, subtitle: string): void {
    this.currentZoneId = id;
    this.activeZoneMeta = {
      id,
      index,
      name,
      subtitle,
      startDominoId: this.dominoes.length,
      startPosition: [0, 0, 0],
    };
  }

  endZone(): ZoneDefinition | null {
    if (!this.activeZoneMeta) return null;
    const startId = this.activeZoneMeta.startDominoId;
    const endId = Math.max(startId, this.dominoes.length - 1);
    const startPos = this.dominoes[startId]?.position ?? [0, 0, 0];
    const zone: ZoneDefinition = {
      id: this.activeZoneMeta.id,
      index: this.activeZoneMeta.index,
      name: this.activeZoneMeta.name,
      subtitle: this.activeZoneMeta.subtitle,
      startDominoId: startId,
      endDominoId: endId,
      startPosition: [...startPos] as Vec3,
    };
    this.zones.push(zone);
    this.activeZoneMeta = null;
    return zone;
  }

  addDomino(
    position: Vec3,
    yaw: number,
    color: number,
    options?: { isSpecial?: boolean; zoneId?: string; triggerGimmickId?: string },
  ): number {
    const id = this.dominoes.length;
    this.dominoes.push({
      id,
      zoneId: options?.zoneId ?? this.currentZoneId,
      position: [position[0], position[1], position[2]],
      yaw,
      color,
      state: 'standing',
      angle: 0,
      angularVelocity: 0,
      nextIds: [],
      ...(options?.isSpecial ? { isSpecial: true } : {}),
      ...(options?.triggerGimmickId ? { triggerGimmickId: options.triggerGimmickId } : {}),
    });
    return id;
  }

  link(fromId: number | undefined, toId: number): void {
    if (fromId === undefined || fromId < 0 || fromId >= this.dominoes.length) return;
    if (toId < 0 || toId >= this.dominoes.length || fromId === toId) return;
    const nextIds = this.dominoes[fromId].nextIds;
    if (!nextIds.includes(toId)) {
      nextIds.push(toId);
    }
  }

  addCameraCue(cue: CameraCue): void {
    this.cameraCues.push(cue);
  }

  addCommentaryCue(cue: CommentaryCue): void {
    this.commentaryCues.push(cue);
  }

  addHappeningCandidate(dominoId: number): void {
    if (dominoId > 0 && dominoId < this.dominoes.length && !this.happeningCandidateIds.includes(dominoId)) {
      this.happeningCandidateIds.push(dominoId);
    }
  }

  /**
   * Builds a straight line of dominoes starting `step` units ahead of `prevId` (if `advanceFirst` is true)
   * or directly at `startPos`.
   */
  addStraight(
    startPos: Vec3,
    yaw: number,
    length: number,
    colorFn: ColorFn,
    prevId?: number,
    options?: { step?: number; firstSpecial?: boolean; includeStart?: boolean },
  ): PathResult {
    const step = options?.step ?? DOMINO_STEP;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const count = Math.max(2, Math.round(length / step) + 1);
    const ids: number[] = [];
    const startIdx = options?.includeStart === false ? 1 : 0;

    for (let i = startIdx; i < count; i++) {
      const dist = i * step;
      const pos: Vec3 = [startPos[0] + fx * dist, startPos[1], startPos[2] + fz * dist];
      const isSpecial = options?.firstSpecial && i === startIdx;
      const id = this.addDomino(pos, yaw, isSpecial ? 0xd4a44c : colorFn(i, count), {
        isSpecial,
      });
      if (ids.length === 0) {
        this.link(prevId, id);
      } else {
        this.link(ids[ids.length - 1], id);
      }
      ids.push(id);
    }

    const lastDomino = this.dominoes[ids[ids.length - 1]];
    return {
      firstId: ids[0],
      lastId: ids[ids.length - 1],
      endPos: [...lastDomino.position] as Vec3,
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Builds a smooth circular arc starting one `step` forward from `startPos` (if `prevId` is given)
   * or at `startPos`.
   * Positive `sweepAngle` turns toward +yaw (left when facing +Z); negative turns right.
   */
  addArc(
    startPos: Vec3,
    startYaw: number,
    radius: number,
    sweepAngle: number,
    colorFn: ColorFn,
    prevId?: number,
    step = DOMINO_STEP,
  ): PathResult {
    const arcLen = Math.abs(sweepAngle) * radius;
    const steps = Math.max(2, Math.round(arcLen / step));
    const sign = sweepAngle >= 0 ? 1 : -1;

    // dF/dyaw = (cos(yaw), 0, -sin(yaw))
    const cx = startPos[0] + sign * radius * Math.cos(startYaw);
    const cz = startPos[2] - sign * radius * Math.sin(startYaw);

    const ids: number[] = [];
    const startIdx = prevId !== undefined ? 1 : 0;

    for (let i = startIdx; i <= steps; i++) {
      const t = i / steps;
      const yaw = startYaw + sweepAngle * t;
      const px = cx - sign * radius * Math.cos(yaw);
      const pz = cz + sign * radius * Math.sin(yaw);
      const id = this.addDomino([px, startPos[1], pz], yaw, colorFn(i, steps + 1));
      if (ids.length === 0) {
        this.link(prevId, id);
      } else {
        this.link(ids[ids.length - 1], id);
      }
      ids.push(id);
    }

    const last = this.dominoes[ids[ids.length - 1]];
    return {
      firstId: ids[0],
      lastId: ids[ids.length - 1],
      endPos: [...last.position] as Vec3,
      endYaw: last.yaw,
      ids,
    };
  }

  /**
   * Resamples a polyline of 3D points at uniform arc-length spacing `step`
   * and places properly aligned dominoes along the entire path.
   */
  addSampledPath(
    rawPoints: Vec3[],
    colorFn: ColorFn,
    prevId?: number,
    options?: { step?: number; skipFirst?: boolean; finalYaw?: number },
  ): PathResult {
    const step = options?.step ?? DOMINO_STEP;
    const sampled = resamplePolyline(rawPoints, step);
    const ids: number[] = [];
    const startIdx = options?.skipFirst ? 1 : 0;

    for (let i = startIdx; i < sampled.length; i++) {
      const curr = sampled[i];
      let yaw: number;
      if (i < sampled.length - 1) {
        const next = sampled[i + 1];
        yaw = computeYaw(next[0] - curr[0], next[2] - curr[2]);
      } else if (options?.finalYaw !== undefined) {
        yaw = options.finalYaw;
      } else {
        const prev = sampled[Math.max(0, i - 1)];
        yaw = computeYaw(curr[0] - prev[0], curr[2] - prev[2]);
      }

      const id = this.addDomino(curr, yaw, colorFn(i, sampled.length));
      if (ids.length === 0) {
        this.link(prevId, id);
      } else {
        this.link(ids[ids.length - 1], id);
      }
      ids.push(id);
    }

    const last = this.dominoes[ids[ids.length - 1]];
    return {
      firstId: ids[0],
      lastId: ids[ids.length - 1],
      endPos: [...last.position] as Vec3,
      endYaw: last.yaw,
      ids,
    };
  }

  /**
   * Builds a smooth S-slalom advancing along `baseYaw` with lateral sinusoidal waves.
   */
  addSlalom(
    startPos: Vec3,
    baseYaw: number,
    length: number,
    amplitude: number,
    cycles: number,
    colorFn: ColorFn,
    prevId?: number,
    step = DOMINO_STEP,
  ): PathResult {
    const fx = Math.sin(baseYaw);
    const fz = Math.cos(baseYaw);
    const lx = Math.cos(baseYaw);
    const lz = -Math.sin(baseYaw);

    const fineCount = Math.max(40, Math.ceil((length * 3) / step));
    const raw: Vec3[] = [];
    for (let i = 0; i <= fineCount; i++) {
      const u = i / fineCount;
      const envelope = Math.sin(Math.PI * u);
      const lat = amplitude * Math.sin(u * Math.PI * 2 * cycles) * Math.min(1, envelope * 2.4);
      const dist = u * length;
      raw.push([
        startPos[0] + fx * dist + lx * lat,
        startPos[1],
        startPos[2] + fz * dist + lz * lat,
      ]);
    }

    return this.addSampledPath(raw, colorFn, prevId, {
      step,
      skipFirst: prevId !== undefined,
      finalYaw: baseYaw,
    });
  }

  /**
   * Zone 2: Multi-lane synchronized branch & merge section.
   * Uses a physically authentic recursive binary Y-split tree (1 -> 2 -> 4 -> ...)
   * with >= 0.58m lateral separation at every split/merge tip so dominoes never
   * overlap or cross ambiguously, followed by sorted parallel lanes and a
   * mirrored binary Y-merge tree into a single merge domino.
   */
  addMultiLaneSection(
    startPos: Vec3,
    yaw: number,
    length: number,
    laneCount: number,
    laneOffsetFn: (u: number, laneIdx: number) => number,
    colorFn: (laneIdx: number, index: number, total: number) => number,
    prevId: number,
    step = DOMINO_STEP,
  ): PathResult {
    if (laneCount <= 1) {
      return this.addStraight(startPos, yaw, length, (i, n) => colorFn(0, i, n), prevId, {
        step,
        includeStart: false,
      });
    }

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const toWorld = (s: number, off: number): Vec3 => [
      startPos[0] + fx * s + lx * off,
      startPos[1],
      startPos[2] + fz * s + lz * off,
    ];

    const allIds: number[] = [];

    // Order lane indices monotonically by their midpoint lateral offset so adjacent
    // lanes maintain consistent left-to-right ordering without crossing.
    const sortedOrder = Array.from({ length: laneCount }, (_, i) => i).sort(
      (a, b) => laneOffsetFn(0.5, a) - laneOffsetFn(0.5, b),
    );

    const depth = Math.ceil(Math.log2(laneCount));
    const levelLen = Math.max(1.6, Math.min(2.3, (length * 0.58) / (2 * depth)));
    const splitLen = depth * levelLen;
    const mergeLen = depth * levelLen;
    const bodyLen = Math.max(step * 4, length - splitLen - mergeLen);

    const minGap = 0.64;
    const enforceSpacing = (offsets: number[]): number[] => {
      const n = offsets.length;
      if (n <= 1) return [...offsets];
      const mean = offsets.reduce((a, b) => a + b, 0) / n;
      const out = [...offsets];
      for (let i = 1; i < n; i++) {
        if (out[i] - out[i - 1] < minGap) {
          out[i] = out[i - 1] + minGap;
        }
      }
      const newMean = out.reduce((a, b) => a + b, 0) / n;
      const shift = mean - newMean;
      for (let i = 0; i < n; i++) out[i] += shift;
      return out;
    };

    const rawStartOffsets = sortedOrder.map((origIdx) => laneOffsetFn(0.06, origIdx));
    const rawEndOffsets = sortedOrder.map((origIdx) => laneOffsetFn(0.94, origIdx));
    const startOffsets = enforceSpacing(rawStartOffsets);
    const endOffsets = enforceSpacing(rawEndOffsets);

    const buildSmoothCurve = (
      fromId: number,
      s0: number,
      o0: number,
      s1: number,
      o1: number,
      laneForColor: number,
      includeTip: boolean,
      skipTip: boolean,
    ): number => {
      const fine = Math.max(12, Math.ceil(((s1 - s0) * 3) / step));
      const raw: Vec3[] = [];
      for (let i = 0; i <= fine; i++) {
        const t = i / fine;
        const smooth = t * t * (3 - 2 * t);
        raw.push(toWorld(s0 + (s1 - s0) * t, o0 + (o1 - o0) * smooth));
      }
      const sampled = resamplePolyline(raw, step);
      let last = fromId;
      const startI = skipTip ? 1 : 0;
      const endI = includeTip ? sampled.length : sampled.length - 1;
      for (let i = startI; i < endI; i++) {
        const curr = sampled[i];
        const next = i < sampled.length - 1 ? sampled[i + 1] : toWorld(s1 + step, o1);
        const dyaw = computeYaw(next[0] - curr[0], next[2] - curr[2]);
        const id = this.addDomino(curr, dyaw, colorFn(laneForColor, i, sampled.length));
        this.link(last, id);
        last = id;
        allIds.push(id);
      }
      return last;
    };

    // 1. Recursive Binary Y-Split Tree (1 -> 2 -> 4 -> ... -> laneCount)
    const leafStarts: Array<{ lastId: number; s: number; offset: number; sortedPos: number }> = [];
    const buildSplitTree = (
      parentId: number,
      s0: number,
      o0: number,
      group: number[],
    ): void => {
      if (group.length === 1) {
        leafStarts.push({ lastId: parentId, s: s0, offset: o0, sortedPos: group[0] });
        return;
      }
      const mid = Math.ceil(group.length / 2);
      const leftGrp = group.slice(0, mid);
      const rightGrp = group.slice(mid);

      const leftTarget = leftGrp.reduce((acc, idx) => acc + startOffsets[idx], 0) / leftGrp.length;
      const rightTarget = rightGrp.reduce((acc, idx) => acc + startOffsets[idx], 0) / rightGrp.length;
      const clampedLeft = Math.min(leftTarget, o0 - 0.34);
      const clampedRight = Math.max(rightTarget, o0 + 0.34);

      const tipS = s0 + 0.5;
      const leftTipOff = o0 - 0.29;
      const rightTipOff = o0 + 0.29;
      const sNext = Math.min(splitLen, s0 + levelLen);

      const leftColorLane = sortedOrder[leftGrp[0]];
      const rightColorLane = sortedOrder[rightGrp[0]];

      const leftEnd = buildSmoothCurve(
        parentId,
        tipS,
        leftTipOff,
        sNext,
        clampedLeft,
        leftColorLane,
        true,
        false,
      );
      const rightEnd = buildSmoothCurve(
        parentId,
        tipS,
        rightTipOff,
        sNext,
        clampedRight,
        rightColorLane,
        true,
        false,
      );

      buildSplitTree(leftEnd, sNext, clampedLeft, leftGrp);
      buildSplitTree(rightEnd, sNext, clampedRight, rightGrp);
    };

    const allSortedIndices = Array.from({ length: laneCount }, (_, i) => i);
    buildSplitTree(prevId, 0, 0, allSortedIndices);

    // 2. Parallel synchronized body across [splitLen .. splitLen + bodyLen]
    const bodySamples = Math.max(16, Math.ceil((bodyLen * 3) / step));
    const bodyCurves: Vec3[][] = Array.from({ length: laneCount }, () => []);
    for (let i = 0; i <= bodySamples; i++) {
      const u = i / bodySamples;
      const rawAtU = sortedOrder.map((origIdx) => laneOffsetFn(0.06 + u * 0.88, origIdx));
      const spaced = enforceSpacing(rawAtU);
      const s = splitLen + u * bodyLen;
      for (let k = 0; k < laneCount; k++) {
        bodyCurves[k].push(toWorld(s, spaced[k]));
      }
    }

    const bodyEnds: number[] = new Array<number>(laneCount);
    for (const leaf of leafStarts) {
      const k = leaf.sortedPos;
      const origLane = sortedOrder[k];
      const sampled = resamplePolyline(bodyCurves[k], step);
      let last = leaf.lastId;
      for (let i = 1; i < sampled.length; i++) {
        const curr = sampled[i];
        const next = i < sampled.length - 1 ? sampled[i + 1] : toWorld(splitLen + bodyLen + step, endOffsets[k]);
        const dyaw = computeYaw(next[0] - curr[0], next[2] - curr[2]);
        const id = this.addDomino(curr, dyaw, colorFn(origLane, i, sampled.length));
        this.link(last, id);
        last = id;
        allIds.push(id);
      }
      bodyEnds[k] = last;
    }

    // 3. Mirrored Recursive Binary Y-Merge Tree (laneCount -> ... -> 2 -> 1)
    const bodyEndS = splitLen + bodyLen;
    const buildMergeTree = (
      sTarget: number,
      targetOff: number,
      group: number[],
    ): { nodeId: number; s: number; offset: number } => {
      if (group.length === 1) {
        const k = group[0];
        return { nodeId: bodyEnds[k], s: bodyEndS, offset: endOffsets[k] };
      }
      const mid = Math.ceil(group.length / 2);
      const leftGrp = group.slice(0, mid);
      const rightGrp = group.slice(mid);

      const leftTarget = Math.min(
        targetOff - 0.34,
        leftGrp.reduce((acc, idx) => acc + endOffsets[idx], 0) / leftGrp.length,
      );
      const rightTarget = Math.max(
        targetOff + 0.34,
        rightGrp.reduce((acc, idx) => acc + endOffsets[idx], 0) / rightGrp.length,
      );
      const childS = Math.max(bodyEndS, sTarget - levelLen);

      const leftBranch = buildMergeTree(childS, leftTarget, leftGrp);
      const rightBranch = buildMergeTree(childS, rightTarget, rightGrp);

      const tipS = sTarget - 0.5;
      const leftTipOff = targetOff - 0.29;
      const rightTipOff = targetOff + 0.29;

      const leftTipId = buildSmoothCurve(
        leftBranch.nodeId,
        leftBranch.s,
        leftBranch.offset,
        tipS,
        leftTipOff,
        sortedOrder[leftGrp[0]],
        true,
        true,
      );
      const rightTipId = buildSmoothCurve(
        rightBranch.nodeId,
        rightBranch.s,
        rightBranch.offset,
        tipS,
        rightTipOff,
        sortedOrder[rightGrp[0]],
        true,
        true,
      );

      const mergePos = toWorld(sTarget, targetOff);
      const mergeNodeId = this.addDomino(mergePos, yaw, colorFn(sortedOrder[group[0]], 0, 1));
      this.link(leftTipId, mergeNodeId);
      this.link(rightTipId, mergeNodeId);
      allIds.push(mergeNodeId);

      return { nodeId: mergeNodeId, s: sTarget, offset: targetOff };
    };

    const totalEndS = bodyEndS + mergeLen;
    const rootMerge = buildMergeTree(totalEndS, 0, allSortedIndices);
    const mergePos = toWorld(totalEndS, 0);

    return {
      firstId: allIds[0],
      lastId: rootMerge.nodeId,
      endPos: mergePos,
      endYaw: yaw,
      ids: allIds,
    };
  }

  /**
   * Zone 3: 3D Ascending Staircase -> Elevated Sky Bridge -> Smooth Descending Ramp.
   * Supports arbitrary heading `yaw` (default 0 along +Z) using YXZ Euler prop rotations.
   */
  addStaircaseBridgeRamp(
    startPos: Vec3,
    options: {
      stairSteps: number;
      stepRise?: number;
      stepRun?: number;
      bridgeLength: number;
      rampLength: number;
      colorFn: ColorFn;
      yaw?: number;
    },
    prevId: number,
  ): PathResult {
    const yaw = options.yaw ?? 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY: number): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    const stepRise = options.stepRise ?? 0.16;
    const stepRun = options.stepRun ?? 0.52;
    const ids: number[] = [];
    let lastId = prevId;
    let curLocalZ = 0;

    // 1. Ascending Staircase
    for (let s = 1; s <= options.stairSteps; s++) {
      curLocalZ += stepRun;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('stair'),
        type: 'stair_step',
        position: toWorld(curLocalZ, topY / 2),
        size: [1.7, topY, stepRun],
        rotation: [0, yaw, 0],
        color: s % 2 === 0 ? 0xd2b48c : 0xc5a276,
      });

      const id = this.addDomino(toWorld(curLocalZ, topY), yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const deckTopY = options.stairSteps * stepRise;
    const bridgeStartZ = curLocalZ + stepRun * 0.5;
    const bridgeEndZ = bridgeStartZ + options.bridgeLength;
    const deckThickness = 0.26;

    // 2. Elevated Sky Bridge Deck & Support Pillars
    this.props.push({
      id: this.nextPropId('bridge'),
      type: 'bridge_deck',
      position: toWorld((bridgeStartZ + bridgeEndZ) / 2, deckTopY - deckThickness / 2),
      size: [2.0, deckThickness, options.bridgeLength],
      rotation: [0, yaw, 0],
      color: 0xdcc5a0,
    });

    const pillarHeight = Math.max(0.2, deckTopY - deckThickness);
    const pillarCount = Math.max(2, Math.round(options.bridgeLength / 5) + 1);
    for (let p = 0; p < pillarCount; p++) {
      const pz = bridgeStartZ + 0.5 + ((options.bridgeLength - 1.0) * p) / Math.max(1, pillarCount - 1);
      this.props.push({
        id: this.nextPropId('pillar'),
        type: 'pillar',
        position: toWorld(pz, pillarHeight / 2),
        size: [0.55, pillarHeight, 0.55],
        rotation: [0, yaw, 0],
        color: 0x64748b,
      });
    }

    const bridgeSteps = Math.max(2, Math.floor(options.bridgeLength / DOMINO_STEP));
    for (let i = 1; i <= bridgeSteps; i++) {
      const z = bridgeStartZ + (options.bridgeLength * i) / (bridgeSteps + 0.3);
      const id = this.addDomino(toWorld(z, deckTopY), yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // 3. Smooth Descending Ramp back to floor y=startPos[1]
    const rampStartZ = bridgeEndZ;
    const rampEndZ = rampStartZ + options.rampLength;
    const rampThickness = 0.24;
    const slopeLen = Math.hypot(options.rampLength, deckTopY);
    const rx = Math.atan2(deckTopY, options.rampLength); // positive X-rotation tilts +Z downward

    this.props.push({
      id: this.nextPropId('ramp'),
      type: 'ramp',
      position: toWorld(
        (rampStartZ + rampEndZ) / 2 - (rampThickness / 2) * Math.sin(rx),
        deckTopY / 2 - (rampThickness / 2) * Math.cos(rx),
      ),
      size: [1.8, rampThickness, slopeLen],
      rotation: [rx, yaw, 0],
      color: 0xc5a276,
    });

    const rampCount = Math.max(4, Math.floor(slopeLen / DOMINO_STEP));
    for (let i = 1; i <= rampCount; i++) {
      const u = i / rampCount;
      const ry = deckTopY * (1 - u);
      const rz = rampStartZ + options.rampLength * u;
      const id = this.addDomino(toWorld(rz, ry), yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const endPos = toWorld(rampEndZ, 0);
    return {
      firstId: ids[0],
      lastId,
      endPos,
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Zone 4: Rube Goldberg Ball Run along arbitrary `yaw` (default 0 along +Z).
   * Climbs a short stair pedestal to y=1.6, tips a ball down an inclined chute,
   * and triggers `targetDominoId` on the floor below.
   */
  addBallRunGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY: number): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    let curLocalZ = 0;
    const stepRise = 0.16;
    const steps = 10;
    const ids: number[] = [];
    let lastId = prevId;

    // Approach stair up to y=1.60
    for (let s = 1; s <= steps; s++) {
      curLocalZ += DOMINO_STEP;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('ball-stair'),
        type: 'stair_step',
        position: toWorld(curLocalZ, topY / 2),
        size: [1.5, topY, DOMINO_STEP],
        rotation: [0, yaw, 0],
        color: 0x536b82,
      });
      const id = this.addDomino(toWorld(curLocalZ, topY), yaw, colorFn(ids.length, 20));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const platformTopY = steps * stepRise; // 1.60
    const triggerZ = curLocalZ + DOMINO_STEP;
    this.props.push({
      id: this.nextPropId('ball-plat'),
      type: 'stair_step',
      position: toWorld(triggerZ + 0.15, platformTopY / 2),
      size: [1.6, platformTopY, 1.0],
      rotation: [0, yaw, 0],
      color: 0x46505e,
    });

    const triggerId = this.addDomino(toWorld(triggerZ, platformTopY), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(lastId, triggerId);
    ids.push(triggerId);
    // Note: triggerId does NOT link via nextIds; the BallRun gimmick triggers targetId!

    const chuteStartZ = triggerZ + 0.55;
    const chuteHorizLen = 7.6;
    const chuteEndZ = chuteStartZ + chuteHorizLen;
    const chuteSlopeLen = Math.hypot(chuteHorizLen, platformTopY);
    const chuteRx = Math.atan2(platformTopY, chuteHorizLen);
    const chuteThick = 0.22;

    this.props.push({
      id: this.nextPropId('ball-chute'),
      type: 'ball_chute',
      position: toWorld(
        (chuteStartZ + chuteEndZ) / 2 - (chuteThick / 2) * Math.sin(chuteRx),
        platformTopY / 2 - (chuteThick / 2) * Math.cos(chuteRx),
      ),
      size: [1.0, chuteThick, chuteSlopeLen],
      rotation: [chuteRx, yaw, 0],
      color: 0x536b82,
    });

    const targetZ = chuteEndZ + 0.38;
    const targetId = this.addDomino(toWorld(targetZ, 0), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'ball_run',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: toWorld(chuteStartZ, platformTopY + 0.28),
      endPosition: toWorld(chuteEndZ, 0.28),
      directionYaw: yaw,
    });

    // Lead-out run of 8 dominoes after targetId
    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ, 0), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Zone 4: Rube Goldberg Seesaw Gimmick along arbitrary `yaw` (default 0 along +Z).
   */
  addSeesawGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY: number): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];
    const ids: number[] = [];

    // 2 small lead-in steps up to y=0.30 so trigger domino hits the raised plank cleanly
    const s1 = this.addDomino(toWorld(DOMINO_STEP, 0.15), yaw, colorFn(0, 10));
    this.props.push({
      id: this.nextPropId('seesaw-step1'),
      type: 'stair_step',
      position: toWorld(DOMINO_STEP, 0.075),
      size: [1.2, 0.15, DOMINO_STEP],
      rotation: [0, yaw, 0],
      color: 0xc5a276,
    });
    this.link(prevId, s1);
    ids.push(s1);

    const triggerZ = DOMINO_STEP * 2;
    this.props.push({
      id: this.nextPropId('seesaw-step2'),
      type: 'stair_step',
      position: toWorld(triggerZ, 0.15),
      size: [1.2, 0.3, DOMINO_STEP],
      rotation: [0, yaw, 0],
      color: 0xd2b48c,
    });
    const triggerId = this.addDomino(toWorld(triggerZ, 0.3), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(s1, triggerId);
    ids.push(triggerId);

    const pivotZ = triggerZ + 1.5;
    this.props.push({
      id: this.nextPropId('seesaw-base'),
      type: 'seesaw_base',
      position: toWorld(pivotZ, 0.22),
      size: [0.7, 0.44, 0.7],
      rotation: [0, yaw, 0],
      color: 0x3f4a59,
    });

    const targetZ = pivotZ + 1.65;
    const targetId = this.addDomino(toWorld(targetZ, 0), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'seesaw',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: toWorld(pivotZ, 0.46),
      directionYaw: yaw,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ, 0), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * 3D Mini-Highlight A: Smooth undulating Wave Hill with elevated timber crest(s) & support piers.
   */
  addWaveHill(
    startPos: Vec3,
    yaw: number,
    options: {
      length?: number;
      peakHeight?: number;
      cycles?: number;
      width?: number;
      colorFn: ColorFn;
    },
    prevId: number,
  ): PathResult {
    const length = options.length ?? 14;
    const peakHeight = options.peakHeight ?? 1.9;
    const cycles = Math.max(1, Math.round(options.cycles ?? 1));
    const width = options.width ?? 1.7;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY: number): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    const heightAt = (u: number): number => {
      if (cycles === 1) {
        return peakHeight * Math.pow(Math.sin(Math.PI * u), 2);
      }
      const env = Math.min(1, Math.sin(Math.PI * u) * 3.0);
      const wave = 0.36 * Math.sin(Math.PI * u) + 0.64 * Math.pow(Math.sin(Math.PI * u * cycles), 2);
      return peakHeight * env * wave;
    };

    const segCount = Math.max(10, Math.round(length / 1.1));
    const rampThick = 0.22;
    for (let i = 0; i < segCount; i++) {
      const u0 = i / segCount;
      const u1 = (i + 1) / segCount;
      const z0 = u0 * length;
      const z1 = u1 * length;
      const y0 = heightAt(u0);
      const y1 = heightAt(u1);
      const dz = z1 - z0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dz, dy) + 0.08;
      // Positive X-rotation tilts +Z downward; rising slopes use negative pitchX
      const pitchX = -Math.atan2(dy, dz);
      const midZ = (z0 + z1) / 2;
      const midY = (y0 + y1) / 2;
      this.props.push({
        id: this.nextPropId('hill-deck'),
        type: 'ramp',
        position: toWorld(
          midZ + (rampThick / 2) * Math.sin(pitchX),
          midY - (rampThick / 2) * Math.cos(pitchX),
        ),
        size: [width, rampThick, segLen],
        rotation: [pitchX, yaw, 0],
        color: i % 2 === 0 ? 0xdcc5a0 : 0xc5a276,
      });

      if (midY > 0.55 && i % 2 === 1) {
        const pillarH = Math.max(0.2, midY - rampThick);
        this.props.push({
          id: this.nextPropId('hill-pillar'),
          type: 'pillar',
          position: toWorld(midZ, pillarH / 2),
          size: [0.46, pillarH, 0.46],
          rotation: [0, yaw, 0],
          color: 0x64748b,
        });
      }
    }

    const fineCount = Math.max(40, Math.ceil((length * 4) / DOMINO_STEP));
    const raw: Vec3[] = [];
    for (let i = 0; i <= fineCount; i++) {
      const u = i / fineCount;
      raw.push(toWorld(u * length, heightAt(u)));
    }
    const sampled = resamplePolyline(raw, DOMINO_STEP);
    const ids: number[] = [];
    let lastId = prevId;
    for (let i = 1; i < sampled.length; i++) {
      const id = this.addDomino(sampled[i], yaw, options.colorFn(i, sampled.length));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId,
      endPos: toWorld(length, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * 3D Mini-Highlight B: 3D Figure-8 Overpass where the lower track passes on the floor (y=0)
   * and loops cleanly onto an elevated bridge crossing >= 1.6m vertically overhead on solid piers.
   */
  addCrossoverBridge(
    startPos: Vec3,
    yaw: number,
    options: {
      bridgeHeight?: number;
      side?: 1 | -1;
      colorFn: ColorFn;
    },
    prevId: number,
  ): PathResult {
    const bridgeHeight = Math.max(1.85, options.bridgeHeight ?? 2.0);
    const side: 1 | -1 = options.side ?? 1;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const toWorld = (localX: number, localZ: number, localY = 0): Vec3 => [
      startPos[0] + fx * localZ + lx * localX,
      startPos[1] + localY,
      startPos[2] + fz * localZ + lz * localX,
    ];
    const toWorldYaw = (localYaw: number): number => yaw + localYaw;

    const lowerLen = 15.0;
    const crossZ = lowerLen / 2; // 7.5
    const ids: number[] = [];

    // 1. Lower floor pass (localX=0, localZ: 0 -> 15) passing directly under the overpass at (0, 7.5)
    const lowerStraight = this.addStraight(
      startPos,
      yaw,
      lowerLen,
      (i, n) => options.colorFn(i, n * 3),
      prevId,
      { includeStart: false },
    );
    ids.push(...lowerStraight.ids);

    // 2. Smooth 90-deg turn out to the side, straight extension, and 180-deg loop back toward (side * 10.5, crossZ)
    const turnOut = this.addArc(
      lowerStraight.endPos,
      lowerStraight.endYaw,
      4.0,
      side * (Math.PI / 2),
      (i, n) => options.colorFn(i, n * 3),
      lowerStraight.lastId,
    );
    ids.push(...turnOut.ids);

    const extStraight = this.addStraight(
      turnOut.endPos,
      turnOut.endYaw,
      6.5,
      (i, n) => options.colorFn(i, n * 3),
      turnOut.lastId,
      { includeStart: false },
    );
    ids.push(...extStraight.ids);

    const uTurn = this.addArc(
      extStraight.endPos,
      extStraight.endYaw,
      5.75,
      side * Math.PI,
      (i, n) => options.colorFn(i, n * 3),
      extStraight.lastId,
    );
    ids.push(...uTurn.ids);

    // Bridge crosses from +side * 10.5 to -side * 10.5 along crossZ
    const bridgeYaw = toWorldYaw(-side * (Math.PI / 2));
    const rampLen = 6.5;
    const deckLen = 8.0;
    const rampThick = 0.24;
    const deckThick = 0.26;
    const slopeLen = Math.hypot(rampLen, bridgeHeight);
    const slopeAngle = Math.atan2(bridgeHeight, rampLen);
    const bFx = Math.sin(bridgeYaw);
    const bFz = Math.cos(bridgeYaw);
    const rampStartWorld = uTurn.endPos;
    const toBridgeWorld = (s: number, y: number): Vec3 => [
      rampStartWorld[0] + bFx * s,
      rampStartWorld[1] + y,
      rampStartWorld[2] + bFz * s,
    ];

    // 3. Ascending Ramp (s: 0 -> 6.5, y: 0 -> bridgeHeight)
    this.props.push({
      id: this.nextPropId('xover-up'),
      type: 'ramp',
      position: toBridgeWorld(
        rampLen / 2 + (rampThick / 2) * Math.sin(-slopeAngle),
        bridgeHeight / 2 - (rampThick / 2) * Math.cos(-slopeAngle),
      ),
      size: [1.75, rampThick, slopeLen],
      rotation: [-slopeAngle, bridgeYaw, 0],
      color: 0xc5a276,
    });

    let lastId = uTurn.lastId;
    const upCount = Math.max(4, Math.floor(slopeLen / DOMINO_STEP));
    for (let i = 1; i <= upCount; i++) {
      const u = i / upCount;
      const id = this.addDomino(
        toBridgeWorld(rampLen * u, bridgeHeight * u),
        bridgeYaw,
        options.colorFn(ids.length, 80),
      );
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // 4. Elevated Overpass Deck spanning cleanly over lower track (s: 6.5 -> 14.5, centered over localX=0)
    const deckStartS = rampLen;
    const deckEndS = deckStartS + deckLen;
    this.props.push({
      id: this.nextPropId('xover-deck'),
      type: 'bridge_deck',
      position: toBridgeWorld((deckStartS + deckEndS) / 2, bridgeHeight - deckThick / 2),
      size: [1.95, deckThick, deckLen],
      rotation: [0, bridgeYaw, 0],
      color: 0xdcc5a0,
    });

    // Support piers placed cleanly outside lower floor track (at ±3.2m from crossing center)
    const pillarH = Math.max(0.2, bridgeHeight - deckThick);
    for (const px of [-3.2, 3.2]) {
      this.props.push({
        id: this.nextPropId('xover-pillar'),
        type: 'pillar',
        position: toWorld(px, crossZ, pillarH / 2),
        size: [0.55, pillarH, 0.55],
        rotation: [0, yaw, 0],
        color: 0x64748b,
      });
    }

    const deckSteps = Math.max(4, Math.floor(deckLen / DOMINO_STEP));
    for (let i = 1; i <= deckSteps; i++) {
      const s = deckStartS + (deckLen * i) / (deckSteps + 0.2);
      const id = this.addDomino(
        toBridgeWorld(s, bridgeHeight),
        bridgeYaw,
        options.colorFn(ids.length, 80),
      );
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // 5. Descending Ramp back to floor y=startPos[1] (s: 14.5 -> 21.0)
    const downStartS = deckEndS;
    const downEndS = downStartS + rampLen;
    this.props.push({
      id: this.nextPropId('xover-down'),
      type: 'ramp',
      position: toBridgeWorld(
        (downStartS + downEndS) / 2 - (rampThick / 2) * Math.sin(slopeAngle),
        bridgeHeight / 2 - (rampThick / 2) * Math.cos(slopeAngle),
      ),
      size: [1.75, rampThick, slopeLen],
      rotation: [slopeAngle, bridgeYaw, 0],
      color: 0xc5a276,
    });

    const downCount = Math.max(4, Math.floor(slopeLen / DOMINO_STEP));
    for (let i = 1; i <= downCount; i++) {
      const u = i / downCount;
      const id = this.addDomino(
        toBridgeWorld(downStartS + rampLen * u, bridgeHeight * (1 - u)),
        bridgeYaw,
        options.colorFn(ids.length, 80),
      );
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId,
      endPos: toBridgeWorld(downEndS, 0),
      endYaw: bridgeYaw,
      ids,
    };
  }

  /**
   * 3D Mini-Highlight C: Mini La Ola / Speedwall terraced wave array (binary Y-split -> stepped
   * stadium terraces -> binary Y-merge back into 1 line with zero overlaps or crossings).
   */
  addSpeedWaveWall(
    startPos: Vec3,
    yaw: number,
    options: {
      length?: number;
      lanes?: number;
      terraceStep?: number;
      colorFn: (laneIdx: number, index: number, total: number) => number;
    },
    prevId: number,
  ): PathResult {
    const length = options.length ?? 20;
    const lanes = Math.max(4, options.lanes ?? 6);
    const terraceStep = options.terraceStep ?? 0.3;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    const toWorld = (s: number, off: number, y = 0): Vec3 => [
      startPos[0] + fx * s + lx * off,
      startPos[1] + y,
      startPos[2] + fz * s + lz * off,
    ];

    const centerIdx = (lanes - 1) / 2;
    const laneSpacing = 0.72;

    // Add stepped wooden amphitheater terrace ledges along the elevated lanes in the flat body
    const depth = Math.ceil(Math.log2(lanes));
    const levelLen = Math.max(1.6, Math.min(2.3, (length * 0.58) / (2 * depth)));
    const splitLen = depth * levelLen;
    const bodyLen = Math.max(DOMINO_STEP * 4, length - splitLen * 2);

    const railLen = Math.max(2.0, bodyLen - 4.4);
    for (let k = 0; k < lanes; k++) {
      const tier = Math.max(0, Math.round(Math.abs(k - centerIdx) - 0.4));
      const h = tier * terraceStep;
      if (h > 0.05 && railLen > 1.2) {
        const off = (k - centerIdx) * laneSpacing;
        this.props.push({
          id: this.nextPropId('speedwall-rail'),
          type: 'bridge_deck',
          position: toWorld(splitLen + bodyLen / 2, off, h / 2),
          size: [0.56, h, railLen],
          rotation: [0, yaw, 0],
          color: tier % 2 === 1 ? 0xd8c3a5 : 0xc5a276,
        });
      }
    }

    // Build clean binary Y-split & merge geometry via addMultiLaneSection, then gently terrace-lift
    // elevated lane dominoes over the middle terrace span so climb/descent ramps remain smooth
    const baseResult = this.addMultiLaneSection(
      startPos,
      yaw,
      length,
      lanes,
      (u, lane) => (lane - centerIdx) * laneSpacing + 0.25 * Math.sin(u * Math.PI * 2 + lane * 0.45),
      options.colorFn,
      prevId,
    );

    // Apply smooth 3D terrace profile to body dominoes based on lateral distance from centerline
    for (const id of baseResult.ids) {
      const d = this.dominoes[id];
      const dx = d.position[0] - startPos[0];
      const dz = d.position[2] - startPos[2];
      const s = dx * fx + dz * fz;
      if (s > splitLen + 0.2 && s < splitLen + bodyLen - 0.2) {
        const lat = Math.abs(dx * lx + dz * lz);
        const tier = Math.max(0, Math.min(3, Math.floor(lat / (laneSpacing * 0.95))));
        const maxH = tier * terraceStep;
        if (maxH > 0.05) {
          const uBody = (s - splitLen) / bodyLen;
          const rampFrac = 2.2 / Math.max(4.5, bodyLen);
          let elev = maxH;
          if (uBody < rampFrac) {
            elev = maxH * (uBody / rampFrac);
          } else if (uBody > 1 - rampFrac) {
            elev = maxH * ((1 - uBody) / rampFrac);
          }
          d.position[1] = startPos[1] + elev;
        }
      }
    }

    return baseResult;
  }

  /**
   * Pitagora Switch 1: Musical Xylophone Marble Run along arbitrary `yaw`.
   * Marble rolls down an inclined 8-bar wooden xylophone (`origin -> endPosition`)
   * and triggers `targetDominoId` at `endPosition + forward * 0.45`.
   */
  addXylophoneRunGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
    flagLabel = 'ドレミ♪',
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY: number): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    const stepRise = 0.16;
    const steps = 10;
    const ids: number[] = [];
    let lastId = prevId;
    let curLocalZ = 0;

    for (let s = 1; s <= steps; s++) {
      curLocalZ += DOMINO_STEP;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('xylo-stair'),
        type: 'stair_step',
        position: toWorld(curLocalZ, topY / 2),
        size: [1.45, topY, DOMINO_STEP],
        rotation: [0, yaw, 0],
        color: s % 2 === 0 ? 0xd2b48c : 0xc5a276,
      });
      const id = this.addDomino(toWorld(curLocalZ, topY), yaw, colorFn(ids.length, 20));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const topY = steps * stepRise; // 1.60m
    const triggerZ = curLocalZ + DOMINO_STEP;
    this.props.push({
      id: this.nextPropId('xylo-plat'),
      type: 'stair_step',
      position: toWorld(triggerZ + 0.08, topY / 2),
      size: [1.5, topY, 0.9],
      rotation: [0, yaw, 0],
      color: 0x5c728a,
    });

    const triggerId = this.addDomino(toWorld(triggerZ, topY), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(lastId, triggerId);
    ids.push(triggerId);

    const originZ = triggerZ + 0.45;
    const endZ = originZ + 8.4;
    const targetZ = endZ + 0.45;

    const targetId = this.addDomino(toWorld(targetZ, 0), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'xylophone_run',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: toWorld(originZ, topY),
      endPosition: toWorld(endZ, 0),
      directionYaw: yaw,
      flagLabel,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ, 0), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Pitagora Switch 2: 5-Sphere Newton's Cradle Pendulum Relay along arbitrary `yaw`.
   * Incoming trigger sits at `origin - forward * 1.56` and strikes outgoing `targetDominoId`
   * at `origin + forward * 1.56`.
   */
  addPendulumRelayGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
    flagLabel = 'ピタ！',
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY = 0): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    const ids: number[] = [];
    const leadId = this.addDomino(toWorld(DOMINO_STEP), yaw, colorFn(0, 10));
    this.link(prevId, leadId);
    ids.push(leadId);

    const triggerZ = DOMINO_STEP * 2;
    const triggerId = this.addDomino(toWorld(triggerZ), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(leadId, triggerId);
    ids.push(triggerId);

    const originZ = triggerZ + 1.56;
    const targetZ = originZ + 1.56;
    const targetId = this.addDomino(toWorld(targetZ), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'pendulum_relay',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: toWorld(originZ, 0),
      directionYaw: yaw,
      flagLabel,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Pitagora Switch 3: 4-Wheeled Wooden Rolling Cart with Semaphore Gate along arbitrary `yaw`.
   * Climbs a 4-step launch pad (`y = 0.64m`), launches railcar (`origin -> endPosition`),
   * and trips `targetDominoId` at `endPosition + forward * 0.50`.
   */
  addRollingCartGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
    flagLabel = 'GO!',
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const toWorld = (localZ: number, localY = 0): Vec3 => [
      startPos[0] + fx * localZ,
      startPos[1] + localY,
      startPos[2] + fz * localZ,
    ];

    const stepRise = 0.16;
    const steps = 4;
    const ids: number[] = [];
    let lastId = prevId;
    let curLocalZ = 0;

    for (let s = 1; s <= steps; s++) {
      curLocalZ += DOMINO_STEP;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('cart-stair'),
        type: 'stair_step',
        position: toWorld(curLocalZ, topY / 2),
        size: [1.35, topY, DOMINO_STEP],
        rotation: [0, yaw, 0],
        color: s % 2 === 0 ? 0xd2b48c : 0xc5a276,
      });
      const id = this.addDomino(toWorld(curLocalZ, topY), yaw, colorFn(ids.length, 10));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const topY = steps * stepRise; // 0.64m
    const triggerZ = curLocalZ + DOMINO_STEP;
    this.props.push({
      id: this.nextPropId('cart-plat'),
      type: 'stair_step',
      position: toWorld(triggerZ, topY / 2),
      size: [1.4, topY, 0.72],
      rotation: [0, yaw, 0],
      color: 0x46505e,
    });

    const triggerId = this.addDomino(toWorld(triggerZ, topY), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(lastId, triggerId);
    ids.push(triggerId);

    const originZ = triggerZ + 0.5;
    const endZ = originZ + 9.5;
    const targetZ = endZ + 0.5;

    const targetId = this.addDomino(toWorld(targetZ, 0), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'rolling_cart',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: toWorld(originZ, topY),
      endPosition: toWorld(endZ, 0),
      directionYaw: yaw,
      flagLabel,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ, 0), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Pitagora Switch 4: 3D Marble Helix Spiral Coaster around a central wooden mast (`helixTurns = 2.0`,
   * `helixRadius = 1.85`, `topY = y0 + 4.4`, `bottomY = y0 + 0.38`).
   * Climbs cleanly up an approach staircase + open-underneath cantilever ramp so the spiral
   * loops freely without clipping, then shoots straight along `yaw` onto `targetDominoId`.
   */
  addMarbleHelixGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
    yaw = 0,
    flagLabel = 'くるっ♪',
  ): PathResult {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const toWorld = (localZ: number, localY = 0, localX = 0): Vec3 => [
      startPos[0] + fx * localZ + rx * localX,
      startPos[1] + localY,
      startPos[2] + fz * localZ + rz * localX,
    ];

    const helixRadius = 1.85;
    const helixTurns = 2.0;
    const triggerHeight = 4.02; // topY (4.4) - ballRadius (0.26) - chuteOffset (0.12)
    const totalSteps = 24;
    const stepRise = triggerHeight / totalSteps; // 0.1675m
    const solidSteps = 20;
    const ids: number[] = [];
    let lastId = prevId;

    // 1. Solid stair steps up to localZ = 10.40 (clear before spiral outer rim)
    for (let s = 1; s <= solidSteps; s++) {
      const lz = s * DOMINO_STEP;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('helix-stair'),
        type: 'stair_step',
        position: toWorld(lz, topY / 2),
        size: [1.05, topY, DOMINO_STEP],
        rotation: [0, yaw, 0],
        color: s % 2 === 0 ? 0xd2b48c : 0xc5a276,
      });
      const id = this.addDomino(toWorld(lz, topY), yaw, colorFn(ids.length, 32));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // 2. Open-underneath cantilever ramp from localZ = 10.40 (y=3.35) to triggerZ = 13.00 (y=4.02)
    const rampStartZ = solidSteps * DOMINO_STEP;
    const rampStartY = solidSteps * stepRise;
    const rampEndZ = (totalSteps + 1) * DOMINO_STEP; // 13.00m
    const rampHorizLen = rampEndZ - rampStartZ;
    const rampRise = triggerHeight - rampStartY;
    const rampSlopeLen = Math.hypot(rampHorizLen, rampRise) + 0.18;
    const rampPitchX = -Math.atan2(rampRise, rampHorizLen);
    const rampThick = 0.18;

    this.props.push({
      id: this.nextPropId('helix-cantilever'),
      type: 'ramp',
      position: toWorld(
        (rampStartZ + rampEndZ) / 2 + (rampThick / 2) * Math.sin(rampPitchX),
        (rampStartY + triggerHeight) / 2 - (rampThick / 2) * Math.cos(rampPitchX),
      ),
      size: [0.95, rampThick, rampSlopeLen],
      rotation: [rampPitchX, yaw, 0],
      color: 0x5c728a,
    });

    for (let s = solidSteps + 1; s <= totalSteps; s++) {
      const lz = s * DOMINO_STEP;
      const topY = s * stepRise;
      const id = this.addDomino(toWorld(lz, topY), yaw, colorFn(ids.length, 32));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const triggerZ = rampEndZ; // 25 * 0.52 = 13.00
    const triggerId = this.addDomino(toWorld(triggerZ, triggerHeight), yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(lastId, triggerId);
    ids.push(triggerId);

    // Helix origin sits at (entryPos - right * helixRadius) so 2.0 full turns enter & exit along localX=0
    const entryZ = triggerZ + 0.55; // 13.55
    const origin = toWorld(entryZ, 0, -helixRadius);
    const endZ = entryZ + 2.4; // 15.95
    const endPosition = toWorld(endZ, 0, 0);
    const targetZ = endZ + 0.45; // 16.40

    const targetId = this.addDomino(toWorld(targetZ, 0), yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'marble_helix',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin,
      endPosition,
      directionYaw: yaw,
      helixRadius,
      helixTurns,
      flagLabel,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino(toWorld(tailZ, 0), yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: toWorld(tailZ, 0),
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Zone 5: Giant inward Archimedean spiral leading up onto a central raised podium
   * and triggering a 72-block tower collapse gimmick, then exiting along -X.
   */
  addSpiralAndTower(
    center: Vec3,
    options: {
      outerRadius: number;
      innerRadius: number;
      turns: number;
      startAngle?: number;
      clockwise?: boolean;
      gimmickId: string;
      colorFn: ColorFn;
      towerLayers?: number;
      towerRadius?: number;
    },
    prevId: number,
  ): PathResult {
    const {
      outerRadius,
      innerRadius,
      turns,
      startAngle = 0,
      clockwise = false,
      gimmickId,
      colorFn,
      towerLayers = 12,
      towerRadius = 1.05,
    } = options;

    const totalTheta = turns * Math.PI * 2;
    const dirSign = clockwise ? 1 : -1;
    const drDtheta = -(outerRadius - innerRadius) / totalTheta;

    const spiralPoints: Vec3[] = [];
    let theta = 0;
    while (theta <= totalTheta) {
      const r = outerRadius + drDtheta * theta;
      const ang = startAngle + dirSign * theta;
      spiralPoints.push([center[0] + r * Math.cos(ang), 0, center[2] + r * Math.sin(ang)]);
      const ds = 0.25;
      const dTheta = ds / Math.max(0.5, Math.hypot(r, drDtheta));
      theta += dTheta;
    }

    const sampled = resamplePolyline(spiralPoints, DOMINO_STEP);
    const ids: number[] = [];
    let lastId = prevId;

    for (let i = 0; i < sampled.length - 1; i++) {
      const curr = sampled[i];
      const next = sampled[i + 1];
      const yaw = computeYaw(next[0] - curr[0], next[2] - curr[2]);
      const id = this.addDomino(curr, yaw, colorFn(i, sampled.length));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // Raised podium in the spiral center
    const podiumHeight = 0.8;
    const podiumSize = 3.8;
    this.props.push({
      id: this.nextPropId('podium'),
      type: 'podium',
      position: [center[0], podiumHeight / 2, center[2]],
      size: [podiumSize, podiumHeight, podiumSize],
      color: 0x6b5b53,
    });

    // Climb inward from the last spiral domino toward the podium edge (+X side -> center)
    const lastSpiral = this.dominoes[lastId].position;
    const inwardDx = center[0] - lastSpiral[0];
    const inwardDz = center[2] - lastSpiral[2];
    const inwardDist = Math.hypot(inwardDx, inwardDz);
    const ux = inwardDx / Math.max(0.001, inwardDist);
    const uz = inwardDz / Math.max(0.001, inwardDist);
    const inwardYaw = computeYaw(ux, uz);

    // 3 short steps climbing onto podium (stopping ~1.3 units from center to strike tower)
    const climbSteps = Math.max(2, Math.floor((inwardDist - 1.35) / DOMINO_STEP));
    for (let s = 1; s <= climbSteps; s++) {
      const u = s / climbSteps;
      const dist = s * DOMINO_STEP;
      const px = lastSpiral[0] + ux * dist;
      const pz = lastSpiral[2] + uz * dist;
      const py = podiumHeight * u;
      if (u < 0.85) {
        this.props.push({
          id: this.nextPropId('podium-step'),
          type: 'stair_step',
          position: [px, py / 2, pz],
          size: [1.1, Math.max(0.16, py), DOMINO_STEP],
          rotation: [0, inwardYaw, 0],
          color: 0x8d7a70,
        });
      }
      const isTrigger = s === climbSteps;
      const id = this.addDomino(
        [px, py, pz],
        inwardYaw,
        isTrigger ? 0xd4a44c : 0xcba16a,
        isTrigger ? { isSpecial: true, triggerGimmickId: gimmickId } : undefined,
      );
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const triggerId = lastId;

    // Elevated exit domino at y=1.65m above the spiral rings, crossing cleanly on a timber overpass bridge
    const exitYaw = -Math.PI / 2; // -X
    const exitHeight = 1.65;
    const deckThickness = 0.26;
    const targetX = center[0] - podiumSize / 2 - 0.35; // -2.25m, inside innerRadius >= 2.5m
    const targetPos: Vec3 = [targetX, exitHeight, center[2]];
    const targetId = this.addDomino(targetPos, exitYaw, 0xd4a44c, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'tower_collapse',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: [center[0], podiumHeight, center[2]],
      directionYaw: inwardYaw,
      towerRadius,
      towerLayers,
      collapseMechanism: 'button_hammer',
    });

    const bridgeEndX = center[0] - outerRadius - 1.6;
    const bridgeLen = targetX - bridgeEndX;
    this.props.push({
      id: this.nextPropId('spiral-bridge'),
      type: 'bridge_deck',
      position: [(targetX + bridgeEndX) / 2, exitHeight - deckThickness / 2, center[2]],
      size: [bridgeLen, deckThickness, 1.5],
      color: 0xdcc5a0,
    });

    // Support pillars placed safely outside the spiral rings (one at podium rim, one outside outerRadius)
    const pillarHeight = exitHeight - deckThickness;
    for (const px of [center[0] - podiumSize / 2 - 0.15, bridgeEndX + 0.3]) {
      this.props.push({
        id: this.nextPropId('spiral-pillar'),
        type: 'pillar',
        position: [px, pillarHeight / 2, center[2]],
        size: [0.46, pillarHeight, 0.46],
        color: 0x64748b,
      });
    }

    let tail = targetId;
    const bridgeSteps = Math.max(4, Math.floor(bridgeLen / DOMINO_STEP));
    for (let i = 1; i <= bridgeSteps; i++) {
      const bx = targetX - (bridgeLen * i) / bridgeSteps;
      const id = this.addDomino([bx, exitHeight, center[2]], exitYaw, i % 2 === 0 ? 0xf4efe6 : 0xe5d9c5);
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    // Smooth descending ramp back to y=0 outside the spiral
    const rampHorizLen = 7.2;
    const rampEndX = bridgeEndX - rampHorizLen;
    const rampThickness = 0.24;
    const slopeLen = Math.hypot(rampHorizLen, exitHeight);
    const rz = Math.atan2(exitHeight, rampHorizLen); // positive Z-rotation tilts -X downward
    this.props.push({
      id: this.nextPropId('spiral-ramp'),
      type: 'ramp',
      position: [
        (bridgeEndX + rampEndX) / 2 + (rampThickness / 2) * Math.sin(rz),
        exitHeight / 2 - (rampThickness / 2) * Math.cos(rz),
        center[2],
      ],
      size: [slopeLen, rampThickness, 1.5],
      rotation: [0, 0, rz],
      color: 0xc5a276,
    });

    const rampSteps = Math.max(4, Math.floor(slopeLen / DOMINO_STEP));
    for (let i = 1; i <= rampSteps; i++) {
      const u = i / rampSteps;
      const rxPos = bridgeEndX - rampHorizLen * u;
      const ryPos = exitHeight * (1 - u);
      const id = this.addDomino([rxPos, ryPos, center[2]], exitYaw, i % 2 === 0 ? 0xe5d9c5 : 0x5c728a);
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: [rampEndX, 0, center[2]],
      endYaw: exitYaw,
      ids,
    };
  }

  /**
   * Zone 6: 2D Pixel-Art Mural Wall.
   * Row 0 is placed toward -Z (top of image), Row (rows-1) toward +Z (bottom).
   * Col 0 is toward -X (left), Col (cols-1) toward +X (right).
   * Uses a physically authentic diagonal V-Feeder Bar behind row (rows-1)
   * fanning outward left and right, firing strictly forward along each column.
   */
  addMural(
    center: Vec3,
    matrix: MuralMatrix,
    prevId: number,
    options?: {
      entryCol?: number;
      confettiGimmickId?: string;
      frameColor?: number;
      linkEntryFromPrev?: boolean;
    },
  ): {
    firstId: number;
    topCenterId: number;
    entryPosition: Vec3;
    topCenterPos: Vec3;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    ids: number[];
  } {
    const rows = matrix.length;
    const cols = matrix[0].length;
    const colStep = 0.5;
    const rowStep = 0.52;
    const entryCol = Math.max(0, Math.min(cols - 1, options?.entryCol ?? Math.floor(cols / 2)));
    const yaw = Math.PI; // -Z forward (bottom -> top)

    const width = cols * colStep;
    const depth = rows * rowStep;
    const frameW = width + 1.6;
    const frameD = depth + 3.0;

    this.props.push({
      id: this.nextPropId('mural-frame'),
      type: 'mural_frame',
      position: [center[0], 0.03, center[2] + 0.65],
      size: [frameW, 0.06, frameD],
      color: options?.frameColor ?? 0x28313e,
    });

    const gridIds: number[][] = Array.from({ length: rows }, () => new Array<number>(cols));
    const allIds: number[] = [];

    const entryRowZ = center[2] + (rows - 1 - (rows - 1) / 2) * rowStep;
    const entryColX = center[0] + (entryCol - (cols - 1) / 2) * colStep;
    const entryPos: Vec3 = [entryColX, 0, entryRowZ];
    const feederZ = entryRowZ + 0.58;

    let lead1: number | undefined;
    let lead2: number | undefined;
    if (options?.linkEntryFromPrev !== false) {
      // Create lead-in dominoes BEFORE grid cells so zone.startDominoId is the mural entry
      const lead1Pos: Vec3 = [entryColX, 0, feederZ + 1.06];
      const lead2Pos: Vec3 = [entryColX, 0, feederZ + 0.54];
      lead1 = this.addDomino(lead1Pos, yaw, 0xd4a44c, { isSpecial: true });
      lead2 = this.addDomino(lead2Pos, yaw, 0xe5d9c5);
      this.link(prevId, lead1);
      this.link(lead1, lead2);
      allIds.push(lead1, lead2);
    }

    // Build diagonal V-Feeder Bar along feederZ (left branch -X, right branch +X)
    const leftFeederIds: number[] = [];
    const leftYaw = -Math.PI * 0.62;
    let prevLeft = lead2 ?? prevId;
    for (let c = entryCol; c >= 0; c--) {
      const fx = entryColX - 0.29 - (entryCol - c) * colStep;
      const fid = this.addDomino([fx, 0, feederZ], leftYaw, c === entryCol ? 0xd4a44c : 0xe5d9c5);
      this.link(prevLeft, fid);
      prevLeft = fid;
      leftFeederIds.push(fid);
      allIds.push(fid);
    }

    const rightFeederIds: number[] = [];
    const rightYaw = Math.PI * 0.62;
    let prevRight = lead2 ?? prevId;
    for (let c = entryCol + 1; c < cols; c++) {
      const fx = entryColX + 0.29 + (c - (entryCol + 1)) * colStep;
      const fid = this.addDomino([fx, 0, feederZ], rightYaw, c === entryCol + 1 ? 0xd4a44c : 0xe5d9c5);
      this.link(prevRight, fid);
      prevRight = fid;
      rightFeederIds.push(fid);
      allIds.push(fid);
    }

    for (let r = 0; r < rows; r++) {
      const z = center[2] + (r - (rows - 1) / 2) * rowStep;
      for (let c = 0; c < cols; c++) {
        const x = center[0] + (c - (cols - 1) / 2) * colStep;
        const id = this.addDomino([x, 0, z], yaw, matrix[r][c]);
        gridIds[r][c] = id;
        allIds.push(id);
      }
    }

    // Link V-Feeder Bar diagonally into bottom mural row (rows - 1)
    for (let k = 0; k < leftFeederIds.length; k++) {
      const colIdx = entryCol - k;
      this.link(leftFeederIds[k], gridIds[rows - 1][colIdx]);
    }
    for (let k = 0; k < rightFeederIds.length; k++) {
      const colIdx = entryCol + 1 + k;
      this.link(rightFeederIds[k], gridIds[rows - 1][colIdx]);
    }

    // Inside the mural grid, link strictly forward along each column
    for (let r = rows - 1; r >= 1; r--) {
      for (let c = 0; c < cols; c++) {
        this.link(gridIds[r][c], gridIds[r - 1][c]);
      }
    }

    if (options?.confettiGimmickId) {
      const confettiRow = Math.max(1, Math.floor(rows * 0.25));
      const confettiTriggerId = gridIds[confettiRow][entryCol];
      this.dominoes[confettiTriggerId].triggerGimmickId = options.confettiGimmickId;
      this.gimmicks.push({
        id: options.confettiGimmickId,
        type: 'confetti',
        triggerDominoId: confettiTriggerId,
        origin: [center[0], 7.0, center[2]],
      });
    }

    const topCenterId = gridIds[0][entryCol];
    const topCenterPos = [...this.dominoes[topCenterId].position] as Vec3;

    return {
      firstId: lead1 ?? leftFeederIds[0],
      topCenterId,
      entryPosition: entryPos,
      topCenterPos,
      bounds: {
        minX: center[0] - frameW / 2,
        maxX: center[0] + frameW / 2,
        minZ: center[2] + 0.65 - frameD / 2,
        maxZ: center[2] + 0.65 + frameD / 2,
      },
      ids: allIds,
    };
  }

  /**
   * Connects two arbitrary 2D floor positions cleanly using a smooth Hermite/cubic curve
   * tangent to `startYaw` and `endYaw`, resampled at `DOMINO_STEP`.
   */
  addConnectorCurve(
    startPos: Vec3,
    startYaw: number,
    endPos: Vec3,
    endYaw: number,
    colorFn: ColorFn,
    prevId: number,
    tangentScale = 0.42,
    step = DOMINO_STEP,
  ): PathResult {
    const dist = Math.hypot(endPos[0] - startPos[0], endPos[2] - startPos[2]);
    const handle = Math.min(dist * 0.44, Math.max(0.4, dist * tangentScale));
    const p0 = startPos;
    const p1: Vec3 = [
      startPos[0] + Math.sin(startYaw) * handle,
      startPos[1] + (endPos[1] - startPos[1]) * 0.33,
      startPos[2] + Math.cos(startYaw) * handle,
    ];
    const p2: Vec3 = [
      endPos[0] - Math.sin(endYaw) * handle,
      startPos[1] + (endPos[1] - startPos[1]) * 0.67,
      endPos[2] - Math.cos(endYaw) * handle,
    ];
    const p3 = endPos;

    const fineCount = Math.max(32, Math.ceil((dist * 4) / step));
    const raw: Vec3[] = [];
    for (let i = 0; i <= fineCount; i++) {
      const t = i / fineCount;
      const omt = 1 - t;
      const b0 = omt * omt * omt;
      const b1 = 3 * omt * omt * t;
      const b2 = 3 * omt * t * t;
      const b3 = t * t * t;
      raw.push([
        b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
        b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
        b0 * p0[2] + b1 * p1[2] + b2 * p2[2] + b3 * p3[2],
      ]);
    }

    return this.addSampledPath(raw, colorFn, prevId, {
      step,
      skipFirst: true,
      finalYaw: endYaw,
    });
  }

  computeBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const d of this.dominoes) {
      if (d.position[0] < minX) minX = d.position[0];
      if (d.position[0] > maxX) maxX = d.position[0];
      if (d.position[2] < minZ) minZ = d.position[2];
      if (d.position[2] > maxZ) maxZ = d.position[2];
    }
    for (const p of this.props) {
      const hx = p.size[0] / 2;
      const hz = p.size[2] / 2;
      if (p.position[0] - hx < minX) minX = p.position[0] - hx;
      if (p.position[0] + hx > maxX) maxX = p.position[0] + hx;
      if (p.position[2] - hz < minZ) minZ = p.position[2] - hz;
      if (p.position[2] + hz > maxZ) maxZ = p.position[2] + hz;
    }

    const margin = 6;
    return {
      minX: Math.floor(minX - margin),
      maxX: Math.ceil(maxX + margin),
      minZ: Math.floor(minZ - margin),
      maxZ: Math.ceil(maxZ + margin),
    };
  }
}

export function getMuralEntryLead(
  center: Vec3,
  matrix: MuralMatrix,
  entryCol?: number,
): { pos: Vec3; yaw: number } {
  const rows = matrix.length;
  const cols = matrix[0].length;
  const colStep = 0.5;
  const rowStep = 0.52;
  const col = Math.max(0, Math.min(cols - 1, entryCol ?? Math.floor(cols / 2)));
  const x = center[0] + (col - (cols - 1) / 2) * colStep;
  const entryZ = center[2] + (rows - 1 - (rows - 1) / 2) * rowStep;
  return {
    pos: [x, 0, entryZ + 0.58 + 1.58],
    yaw: Math.PI,
  };
}

export function resamplePolyline(points: Vec3[], step: number): Vec3[] {
  if (points.length <= 1) return points.map((p) => [...p] as Vec3);

  const cumLen: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const seg = Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1],
      points[i][2] - points[i - 1][2],
    );
    cumLen.push(cumLen[i - 1] + seg);
  }

  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1e-5) return [[...points[0]] as Vec3];

  const count = Math.max(2, Math.round(totalLen / step) + 1);
  const out: Vec3[] = [];
  let segIdx = 0;

  for (let k = 0; k < count; k++) {
    const target = (totalLen * k) / (count - 1);
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < target) {
      segIdx += 1;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segSpan = segEnd - segStart;
    const t = segSpan > 1e-6 ? (target - segStart) / segSpan : 0;
    const a = points[segIdx];
    const b = points[segIdx + 1];
    out.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ]);
  }

  return out;
}
