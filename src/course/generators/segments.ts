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
   * All lanes split cleanly from `prevId`, follow `laneOffsetFn(u, laneIdx)`,
   * and converge onto a single merge domino at `startPos + forward * length`.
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
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);

    const branchEnds: number[] = [];
    const allIds: number[] = [];
    const fineCount = Math.max(40, Math.ceil((length * 3) / step));

    for (let lane = 0; lane < laneCount; lane++) {
      const raw: Vec3[] = [];
      for (let i = 0; i <= fineCount; i++) {
        const u = i / fineCount;
        // Taper neatly at both ends so lanes fan out cleanly from prevId and merge into mergeId
        const taper = Math.sin(Math.PI * u);
        const offset = laneOffsetFn(u, lane) * Math.min(1, taper * 4.5);
        const dist = u * length;
        raw.push([
          startPos[0] + fx * dist + lx * offset,
          startPos[1],
          startPos[2] + fz * dist + lz * offset,
        ]);
      }

      const sampled = resamplePolyline(raw, step);
      // Exclude u=0 (prevId) and u=1 (mergeId) so the branches sit cleanly in between
      const laneIds: number[] = [];
      for (let i = 1; i < sampled.length - 1; i++) {
        const curr = sampled[i];
        const next = sampled[i + 1];
        const dyaw = computeYaw(next[0] - curr[0], next[2] - curr[2]);
        const id = this.addDomino(curr, dyaw, colorFn(lane, i, sampled.length));
        if (laneIds.length === 0) {
          this.link(prevId, id);
        } else {
          this.link(laneIds[laneIds.length - 1], id);
        }
        laneIds.push(id);
        allIds.push(id);
      }

      if (laneIds.length > 0) {
        branchEnds.push(laneIds[laneIds.length - 1]);
      }
    }

    const mergePos: Vec3 = [
      startPos[0] + fx * length,
      startPos[1],
      startPos[2] + fz * length,
    ];
    const mergeId = this.addDomino(mergePos, yaw, colorFn(0, 0, 1));
    for (const tailId of branchEnds) {
      this.link(tailId, mergeId);
    }
    allIds.push(mergeId);

    return {
      firstId: allIds[0],
      lastId: mergeId,
      endPos: mergePos,
      endYaw: yaw,
      ids: allIds,
    };
  }

  /**
   * Zone 3: 3D Ascending Staircase -> Elevated Sky Bridge -> Smooth Descending Ramp.
   * Aligned along +Z (yaw = 0) so prop pitch rotations are exact in XYZ Euler order.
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
    },
    prevId: number,
  ): PathResult {
    const yaw = 0; // +Z direction
    const stepRise = options.stepRise ?? 0.16;
    const stepRun = options.stepRun ?? 0.52;
    const ids: number[] = [];
    let lastId = prevId;
    let curZ = startPos[2];
    const x = startPos[0];

    // 1. Ascending Staircase
    for (let s = 1; s <= options.stairSteps; s++) {
      curZ += stepRun;
      const topY = startPos[1] + s * stepRise;
      this.props.push({
        id: this.nextPropId('stair'),
        type: 'stair_step',
        position: [x, topY / 2, curZ],
        size: [1.7, topY, stepRun],
        color: s % 2 === 0 ? 0xd2b48c : 0xc5a276,
      });

      const id = this.addDomino([x, topY, curZ], yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const deckTopY = startPos[1] + options.stairSteps * stepRise;
    const bridgeStartZ = curZ + stepRun * 0.5;
    const bridgeEndZ = bridgeStartZ + options.bridgeLength;
    const deckThickness = 0.26;

    // 2. Elevated Sky Bridge Deck & Support Pillars
    this.props.push({
      id: this.nextPropId('bridge'),
      type: 'bridge_deck',
      position: [x, deckTopY - deckThickness / 2, (bridgeStartZ + bridgeEndZ) / 2],
      size: [2.0, deckThickness, options.bridgeLength],
      color: 0xdcc5a0,
    });

    const pillarHeight = Math.max(0.2, deckTopY - deckThickness);
    const pillarCount = Math.max(2, Math.round(options.bridgeLength / 5) + 1);
    for (let p = 0; p < pillarCount; p++) {
      const pz = bridgeStartZ + 0.5 + ((options.bridgeLength - 1.0) * p) / Math.max(1, pillarCount - 1);
      this.props.push({
        id: this.nextPropId('pillar'),
        type: 'pillar',
        position: [x, pillarHeight / 2, pz],
        size: [0.55, pillarHeight, 0.55],
        color: 0x64748b,
      });
    }

    const bridgeSteps = Math.max(2, Math.floor(options.bridgeLength / DOMINO_STEP));
    for (let i = 1; i <= bridgeSteps; i++) {
      const z = bridgeStartZ + (options.bridgeLength * i) / (bridgeSteps + 0.3);
      const id = this.addDomino([x, deckTopY, z], yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    // 3. Smooth Descending Ramp back to floor y=0
    const rampStartZ = bridgeEndZ;
    const rampEndZ = rampStartZ + options.rampLength;
    const rampThickness = 0.24;
    const slopeLen = Math.hypot(options.rampLength, deckTopY);
    const rx = Math.atan2(deckTopY, options.rampLength); // positive X-rotation tilts +Z downward

    this.props.push({
      id: this.nextPropId('ramp'),
      type: 'ramp',
      position: [
        x,
        deckTopY / 2 - (rampThickness / 2) * Math.cos(rx),
        (rampStartZ + rampEndZ) / 2 - (rampThickness / 2) * Math.sin(rx),
      ],
      size: [1.8, rampThickness, slopeLen],
      rotation: [rx, 0, 0],
      color: 0xc5a276,
    });

    const rampCount = Math.max(4, Math.floor(slopeLen / DOMINO_STEP));
    for (let i = 1; i <= rampCount; i++) {
      const u = i / rampCount;
      const ry = deckTopY * (1 - u);
      const rz = rampStartZ + options.rampLength * u;
      const id = this.addDomino([x, ry, rz], yaw, options.colorFn(ids.length, 100));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const endPos: Vec3 = [x, 0, rampEndZ];
    return {
      firstId: ids[0],
      lastId,
      endPos,
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Zone 4: Rube Goldberg Ball Run (along +Z, yaw = 0).
   * Climbs a short stair pedestal to y=1.6, tips a ball down an inclined chute,
   * and triggers `targetDominoId` on the floor below.
   */
  addBallRunGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
  ): PathResult {
    const yaw = 0;
    const x = startPos[0];
    let curZ = startPos[2];
    const stepRise = 0.16;
    const steps = 10;
    const ids: number[] = [];
    let lastId = prevId;

    // Approach stair up to y=1.60
    for (let s = 1; s <= steps; s++) {
      curZ += DOMINO_STEP;
      const topY = s * stepRise;
      this.props.push({
        id: this.nextPropId('ball-stair'),
        type: 'stair_step',
        position: [x, topY / 2, curZ],
        size: [1.5, topY, DOMINO_STEP],
        color: 0x536b82,
      });
      const id = this.addDomino([x, topY, curZ], yaw, colorFn(ids.length, 20));
      this.link(lastId, id);
      lastId = id;
      ids.push(id);
    }

    const platformTopY = steps * stepRise; // 1.60
    const triggerZ = curZ + DOMINO_STEP;
    this.props.push({
      id: this.nextPropId('ball-plat'),
      type: 'stair_step',
      position: [x, platformTopY / 2, triggerZ + 0.15],
      size: [1.6, platformTopY, 1.0],
      color: 0x46505e,
    });

    const triggerId = this.addDomino([x, platformTopY, triggerZ], yaw, 0xd4a44c, {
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
      position: [
        x,
        platformTopY / 2 - (chuteThick / 2) * Math.cos(chuteRx),
        (chuteStartZ + chuteEndZ) / 2 - (chuteThick / 2) * Math.sin(chuteRx),
      ],
      size: [1.0, chuteThick, chuteSlopeLen],
      rotation: [chuteRx, 0, 0],
      color: 0x536b82,
    });

    const targetZ = chuteEndZ + 0.38;
    const targetId = this.addDomino([x, 0, targetZ], yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'ball_run',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: [x, platformTopY + 0.28, chuteStartZ],
      endPosition: [x, 0.28, chuteEndZ],
      directionYaw: yaw,
    });

    // Lead-out run of 8 dominoes after targetId
    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino([x, 0, tailZ], yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: [x, 0, tailZ],
      endYaw: yaw,
      ids,
    };
  }

  /**
   * Zone 4: Rube Goldberg Seesaw Gimmick (along +Z, yaw = 0).
   */
  addSeesawGimmick(
    startPos: Vec3,
    prevId: number,
    gimmickId: string,
    colorFn: ColorFn,
  ): PathResult {
    const yaw = 0;
    const x = startPos[0];
    const z0 = startPos[2];
    const ids: number[] = [];

    // 2 small lead-in steps up to y=0.30 so trigger domino hits the raised plank cleanly
    const s1 = this.addDomino([x, 0.15, z0 + DOMINO_STEP], yaw, colorFn(0, 10));
    this.props.push({
      id: this.nextPropId('seesaw-step1'),
      type: 'stair_step',
      position: [x, 0.075, z0 + DOMINO_STEP],
      size: [1.2, 0.15, DOMINO_STEP],
      color: 0xc5a276,
    });
    this.link(prevId, s1);
    ids.push(s1);

    const triggerZ = z0 + DOMINO_STEP * 2;
    this.props.push({
      id: this.nextPropId('seesaw-step2'),
      type: 'stair_step',
      position: [x, 0.15, triggerZ],
      size: [1.2, 0.3, DOMINO_STEP],
      color: 0xd2b48c,
    });
    const triggerId = this.addDomino([x, 0.3, triggerZ], yaw, 0xd4a44c, {
      isSpecial: true,
      triggerGimmickId: gimmickId,
    });
    this.link(s1, triggerId);
    ids.push(triggerId);

    const pivotZ = triggerZ + 1.5;
    this.props.push({
      id: this.nextPropId('seesaw-base'),
      type: 'seesaw_base',
      position: [x, 0.22, pivotZ],
      size: [0.7, 0.44, 0.7],
      rotation: [0, yaw, 0],
      color: 0x3f4a59,
    });

    const targetZ = pivotZ + 1.65;
    const targetId = this.addDomino([x, 0, targetZ], yaw, 0xc28672, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'seesaw',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: [x, 0.46, pivotZ],
      directionYaw: yaw,
    });

    let tail = targetId;
    let tailZ = targetZ;
    for (let i = 1; i <= 8; i++) {
      tailZ += DOMINO_STEP;
      const id = this.addDomino([x, 0, tailZ], yaw, colorFn(i, 8));
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: [x, 0, tailZ],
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

    // Exit domino just outside the -X edge of the podium, hit by collapsing tower blocks
    const exitYaw = -Math.PI / 2; // -X
    const targetPos: Vec3 = [center[0] - podiumSize / 2 - 0.55, 0, center[2]];
    const targetId = this.addDomino(targetPos, exitYaw, 0xd4a44c, { isSpecial: true });
    ids.push(targetId);

    this.gimmicks.push({
      id: gimmickId,
      type: 'tower_collapse',
      triggerDominoId: triggerId,
      targetDominoId: targetId,
      origin: [center[0], podiumHeight, center[2]],
      towerRadius,
      towerLayers,
    });

    // Short exit bridge run out of Zone 5 toward -X
    let tail = targetId;
    let tailX = targetPos[0];
    for (let i = 1; i <= 6; i++) {
      tailX -= DOMINO_STEP;
      const id = this.addDomino([tailX, 0, center[2]], exitYaw, i % 2 === 0 ? 0xf4efe6 : 0xe5d9c5);
      this.link(tail, id);
      tail = id;
      ids.push(id);
    }

    return {
      firstId: ids[0],
      lastId: tail,
      endPos: [tailX, 0, center[2]],
      endYaw: exitYaw,
      ids,
    };
  }

  /**
   * Zone 6: 2D Pixel-Art Mural Wall.
   * Row 0 is placed toward -Z (top of image), Row (rows-1) toward +Z (bottom).
   * Col 0 is toward -X (left), Col (cols-1) toward +X (right).
   * Dominoes face -Z (yaw = Math.PI) so the wave sweeps upward from bottom row to top row.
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
    const rowStep = 0.54;
    const entryCol = Math.max(0, Math.min(cols - 1, options?.entryCol ?? Math.floor(cols / 2)));
    const yaw = Math.PI; // -Z forward (bottom -> top)

    const width = cols * colStep;
    const depth = rows * rowStep;
    const frameW = width + 1.4;
    const frameD = depth + 1.4;

    this.props.push({
      id: this.nextPropId('mural-frame'),
      type: 'mural_frame',
      position: [center[0], 0.03, center[2]],
      size: [frameW, 0.06, frameD],
      color: options?.frameColor ?? 0x28313e,
    });

    const gridIds: number[][] = Array.from({ length: rows }, () => new Array<number>(cols));
    const allIds: number[] = [];

    const entryRowZ = center[2] + (rows - 1 - (rows - 1) / 2) * rowStep;
    const entryColX = center[0] + (entryCol - (cols - 1) / 2) * colStep;
    const entryPos: Vec3 = [entryColX, 0, entryRowZ];

    let lead1: number | undefined;
    let lead2: number | undefined;
    if (options?.linkEntryFromPrev !== false) {
      // Create lead-in dominoes BEFORE grid cells so zone.startDominoId is the mural entry,
      // ensuring jumpToZone() to a mural zone sweeps the entire artwork.
      const lead1Pos: Vec3 = [entryPos[0], 0, entryPos[2] + rowStep * 2];
      const lead2Pos: Vec3 = [entryPos[0], 0, entryPos[2] + rowStep];
      lead1 = this.addDomino(lead1Pos, yaw, 0xd4a44c, { isSpecial: true });
      lead2 = this.addDomino(lead2Pos, yaw, 0xe5d9c5);
      this.link(prevId, lead1);
      this.link(lead1, lead2);
      allIds.push(lead1, lead2);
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

    // Build strict DAG wave propagation from (rows - 1, entryCol) upward & outward
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = 0; c < cols; c++) {
        const currId = gridIds[r][c];
        if (r === rows - 1) {
          if (c <= entryCol && c > 0) {
            this.link(currId, gridIds[r][c - 1]);
          }
          if (c >= entryCol && c < cols - 1) {
            this.link(currId, gridIds[r][c + 1]);
          }
        }
        if (r > 0) {
          this.link(currId, gridIds[r - 1][c]);
          if (c <= entryCol && c > 0) {
            this.link(currId, gridIds[r - 1][c - 1]);
          }
          if (c >= entryCol && c < cols - 1) {
            this.link(currId, gridIds[r - 1][c + 1]);
          }
        }
      }
    }

    const entryId = gridIds[rows - 1][entryCol];
    if (lead2 !== undefined) {
      this.link(lead2, entryId);
    } else {
      this.link(prevId, entryId);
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
      firstId: lead1 ?? entryId,
      topCenterId,
      entryPosition: entryPos,
      topCenterPos,
      bounds: {
        minX: center[0] - frameW / 2,
        maxX: center[0] + frameW / 2,
        minZ: center[2] - frameD / 2,
        maxZ: center[2] + frameD / 2,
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
    const handle = Math.max(2.0, dist * tangentScale);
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
  const rowStep = 0.54;
  const col = Math.max(0, Math.min(cols - 1, entryCol ?? Math.floor(cols / 2)));
  const x = center[0] + (col - (cols - 1) / 2) * colStep;
  const entryZ = center[2] + (rows - 1 - (rows - 1) / 2) * rowStep;
  return {
    pos: [x, 0, entryZ + rowStep * 3],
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
