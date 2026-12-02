import type {
  CourseDefinition,
  EditorBlueprint,
  EditorPathStroke,
  EditorStamp,
  EditorStampType,
  MonumentShape,
} from '../types/domino';
import {
  computeYaw,
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  paletteColor,
  studioGradientColor,
  type ColorFn,
  type Vec3,
} from './generators/segments';
import { MINI_FUJI_MURAL } from './murals/muralData';

const DEFAULT_PALETTE = [0xf4efe6, 0xe5d9c5, 0x5c728a, 0x7d9687] as const;
const STAMP_PALETTE = [0xf4efe6, 0xe6c88a, 0x7ea8c9, 0xc98484] as const;
const DEFAULT_XYLOPHONE_NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5];

const VALID_STAMP_TYPES = new Set<EditorStampType>([
  'branch',
  'stair',
  'xylophone',
  'ball_run',
  'domino_amplifier',
  'monument',
  'mural',
]);

const VALID_MONUMENT_SHAPES = new Set<MonumentShape>([
  'cylinder_tower',
  'torii_monument',
  'pagoda_monument',
  'castle_monument',
  'pyramid_monument',
  'colosseum_monument',
  'arc_monument',
  'eiffel_monument',
  'tokyo_tower_monument',
]);

function clampCoord(v: number, limit = 85): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-limit, Math.min(limit, v));
}

export function serializeBlueprint(bp: EditorBlueprint): string {
  return JSON.stringify(bp, null, 2);
}

export function parseBlueprint(json: string): EditorBlueprint | null {
  try {
    const raw: unknown = JSON.parse(json);
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    if (obj.version !== 1) return null;
    if (typeof obj.title !== 'string') return null;
    if (!Array.isArray(obj.strokes) || !Array.isArray(obj.stamps)) return null;

    const strokes: EditorPathStroke[] = [];
    for (const s of obj.strokes) {
      if (!s || typeof s !== 'object') return null;
      const st = s as Record<string, unknown>;
      if (typeof st.id !== 'string' || !Array.isArray(st.points)) return null;
      const points: Array<[number, number]> = [];
      for (const pt of st.points) {
        if (
          !Array.isArray(pt) ||
          pt.length < 2 ||
          typeof pt[0] !== 'number' ||
          typeof pt[1] !== 'number' ||
          !Number.isFinite(pt[0]) ||
          !Number.isFinite(pt[1])
        ) {
          return null;
        }
        points.push([clampCoord(pt[0]), clampCoord(pt[1])]);
      }
      const colorHex =
        typeof st.colorHex === 'number' && Number.isFinite(st.colorHex)
          ? Math.round(st.colorHex) & 0xffffff
          : undefined;
      strokes.push({
        id: st.id,
        points,
        ...(colorHex !== undefined ? { colorHex } : {}),
      });
    }

    const stamps: EditorStamp[] = [];
    for (const sp of obj.stamps) {
      if (!sp || typeof sp !== 'object') return null;
      const st = sp as Record<string, unknown>;
      if (
        typeof st.id !== 'string' ||
        typeof st.type !== 'string' ||
        !VALID_STAMP_TYPES.has(st.type as EditorStampType) ||
        typeof st.x !== 'number' ||
        typeof st.z !== 'number' ||
        !Number.isFinite(st.x) ||
        !Number.isFinite(st.z)
      ) {
        return null;
      }
      const yaw =
        typeof st.yaw === 'number' && Number.isFinite(st.yaw) ? st.yaw : undefined;
      const label = typeof st.label === 'string' ? st.label : undefined;
      const monumentShape =
        typeof st.monumentShape === 'string' &&
        VALID_MONUMENT_SHAPES.has(st.monumentShape as MonumentShape)
          ? (st.monumentShape as MonumentShape)
          : undefined;
      stamps.push({
        id: st.id,
        type: st.type as EditorStampType,
        x: clampCoord(st.x),
        z: clampCoord(st.z),
        ...(yaw !== undefined ? { yaw } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(monumentShape !== undefined ? { monumentShape } : {}),
      });
    }

    return {
      version: 1,
      title: obj.title.trim() || 'カスタムコース',
      strokes,
      stamps,
    };
  } catch {
    return null;
  }
}

function dedupeAndSmoothStroke(rawPts: Array<[number, number]>): Vec3[] {
  const deduped: Array<[number, number]> = [];
  for (const [rx, rz] of rawPts) {
    const x = clampCoord(rx);
    const z = clampCoord(rz);
    if (deduped.length === 0) {
      deduped.push([x, z]);
    } else {
      const prev = deduped[deduped.length - 1];
      if (Math.hypot(x - prev[0], z - prev[1]) >= 0.35) {
        deduped.push([x, z]);
      }
    }
  }

  if (deduped.length === 0) return [];
  if (deduped.length === 1) {
    const [x, z] = deduped[0];
    return [
      [x, 0, z],
      [x, 0, z + 2.6],
    ];
  }

  // Ensure total length is at least 1.5m so resampling never collapses
  let totalLen = 0;
  for (let i = 1; i < deduped.length; i++) {
    totalLen += Math.hypot(deduped[i][0] - deduped[i - 1][0], deduped[i][1] - deduped[i - 1][1]);
  }
  if (totalLen < 1.5) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    const dx = last[0] - first[0];
    const dz = last[1] - first[1];
    const len = Math.hypot(dx, dz) || 1;
    deduped[deduped.length - 1] = [first[0] + (dx / len) * 2.0, first[1] + (dz / len) * 2.0];
  }

  // Two passes of Chaikin corner smoothing while preserving endpoints
  let pts = deduped;
  for (let pass = 0; pass < 2; pass++) {
    if (pts.length <= 2) break;
    const next: Array<[number, number]> = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (i > 0) {
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      }
      if (i < pts.length - 2) {
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }

  return pts.map(([x, z]) => [x, 0, z] as Vec3);
}

function connectPositionsSafely(
  b: CourseBuilder,
  startPos: Vec3,
  startYaw: number,
  endPos: Vec3,
  endYaw: number,
  colorFn: ColorFn,
  prevId: number,
): { endPos: Vec3; endYaw: number; lastId: number; ids: number[] } {
  const dist = Math.hypot(endPos[0] - startPos[0], endPos[2] - startPos[2]);
  if (dist < DOMINO_STEP * 0.6) {
    return { endPos: startPos, endYaw, lastId: prevId, ids: [] };
  }
  if (dist < DOMINO_STEP * 2.8) {
    const steps = Math.max(1, Math.round(dist / DOMINO_STEP));
    const ids: number[] = [];
    let tail = prevId;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const p: Vec3 = [
        startPos[0] + (endPos[0] - startPos[0]) * u,
        startPos[1] + (endPos[1] - startPos[1]) * u,
        startPos[2] + (endPos[2] - startPos[2]) * u,
      ];
      const yaw = i === steps ? endYaw : computeYaw(endPos[0] - startPos[0], endPos[2] - startPos[2]);
      const id = b.addDomino(p, yaw, colorFn(i, steps));
      b.link(tail, id);
      tail = id;
      ids.push(id);
    }
    return { endPos, endYaw, lastId: tail, ids };
  }

  return b.addConnectorCurve(startPos, startYaw, endPos, endYaw, colorFn, prevId);
}

function addDominoAmplifierStamp(
  b: CourseBuilder,
  startPos: Vec3,
  prevId: number,
  gimmickId: string,
  colorFn: ColorFn,
  yaw: number,
  steps = 7,
  maxScale = 3.6,
): { endPos: Vec3; endYaw: number; lastId: number; ids: number[] } {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const toWorld = (localZ: number): Vec3 => [
    startPos[0] + fx * localZ,
    startPos[1],
    startPos[2] + fz * localZ,
  ];

  const ids: number[] = [];
  const leadId = b.addDomino(toWorld(DOMINO_STEP), yaw, colorFn(0, 10));
  b.link(prevId, leadId);
  ids.push(leadId);

  const triggerZ = DOMINO_STEP * 2;
  const triggerId = b.addDomino(toWorld(triggerZ), yaw, 0xd4a44c, {
    isSpecial: true,
    triggerGimmickId: gimmickId,
  });
  b.link(leadId, triggerId);
  ids.push(triggerId);

  const originZ = triggerZ + 0.48;
  let span = 0;
  for (let i = 0; i < steps - 1; i++) {
    const scale = 0.65 + (maxScale - 0.65) * (i / Math.max(1, steps - 1));
    span += DOMINO_STEP * scale;
  }
  const targetZ = originZ + span + DOMINO_STEP * maxScale;
  const origin = toWorld(originZ);
  const endPosition = toWorld(targetZ);

  const targetId = b.addDomino(endPosition, yaw, 0xd4a44c, { isSpecial: true });
  ids.push(targetId);

  b.gimmicks.push({
    id: gimmickId,
    type: 'domino_amplifier',
    triggerDominoId: triggerId,
    targetDominoId: targetId,
    origin,
    endPosition,
    directionYaw: yaw,
    amplifierSteps: steps,
    amplifierMaxScale: maxScale,
  });

  let tail = targetId;
  let tailZ = targetZ;
  for (let i = 1; i <= 6; i++) {
    tailZ += DOMINO_STEP;
    const id = b.addDomino(toWorld(tailZ), yaw, colorFn(i, 6));
    b.link(tail, id);
    tail = id;
    ids.push(id);
  }

  return {
    endPos: toWorld(tailZ),
    endYaw: yaw,
    lastId: tail,
    ids,
  };
}

function getStampEntry(stamp: EditorStamp): { pos: Vec3; yaw: number } {
  const yaw = stamp.yaw ?? 0;
  const x = clampCoord(stamp.x);
  const z = clampCoord(stamp.z);
  if (stamp.type === 'monument') {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    return {
      pos: [x - fx * 11.6, 0, z - fz * 11.6],
      yaw,
    };
  }
  if (stamp.type === 'mural') {
    return getMuralEntryLead([x, 0, z], MINI_FUJI_MURAL, 15);
  }
  return { pos: [x, 0, z], yaw };
}

function buildStampSegment(
  b: CourseBuilder,
  stamp: EditorStamp,
  index: number,
  prevId: number,
): { endPos: Vec3; endYaw: number; lastId: number; ids: number[]; hasConfetti?: boolean } {
  const yaw = stamp.yaw ?? 0;
  const pos: Vec3 = [clampCoord(stamp.x), 0, clampCoord(stamp.z)];
  const gId = `editor-stamp-${index}-${stamp.id || stamp.type}`;
  const colorFn: ColorFn = (i, n) => studioGradientColor(i / Math.max(1, n), STAMP_PALETTE);

  switch (stamp.type) {
    case 'branch': {
      const res = b.addMultiLaneSection(
        pos,
        yaw,
        14,
        4,
        (u, lane) => [-3.2, -1.0, 1.0, 3.2][lane] + 0.5 * Math.sin(u * Math.PI * 2),
        (lane) => paletteColor(STAMP_PALETTE, lane),
        prevId,
      );
      return { endPos: res.endPos, endYaw: res.endYaw, lastId: res.lastId, ids: res.ids };
    }
    case 'stair': {
      const res = b.addStaircaseBridgeRamp(
        pos,
        {
          stairSteps: 10,
          stepRise: 0.16,
          stepRun: 0.52,
          bridgeLength: 8,
          rampLength: 7,
          yaw,
          colorFn,
        },
        prevId,
      );
      return { endPos: res.endPos, endYaw: res.endYaw, lastId: res.lastId, ids: res.ids };
    }
    case 'xylophone': {
      const res = b.addXylophoneRunGimmick(
        pos,
        prevId,
        gId,
        colorFn,
        yaw,
        stamp.label || 'ドレミ♪',
      );
      const g = b.gimmicks.find((item) => item.id === gId);
      if (g) {
        g.xylophoneNotes = [...DEFAULT_XYLOPHONE_NOTES];
      }
      return { endPos: res.endPos, endYaw: res.endYaw, lastId: res.lastId, ids: res.ids };
    }
    case 'ball_run': {
      const res = b.addBallRunGimmick(pos, prevId, gId, colorFn, yaw);
      return { endPos: res.endPos, endYaw: res.endYaw, lastId: res.lastId, ids: res.ids };
    }
    case 'domino_amplifier': {
      return addDominoAmplifierStamp(b, pos, prevId, gId, colorFn, yaw, 7, 3.6);
    }
    case 'monument': {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const entry = getStampEntry(stamp);
      b.props.push({
        id: `editor-pad-${index}`,
        type: 'podium',
        position: [pos[0], 0.015, pos[2]],
        size: [10.5, 0.03, 10.5],
        color: 0x363e4a,
      });
      const approach = b.addStraight(
        entry.pos,
        yaw,
        2.08,
        colorFn,
        prevId,
        { includeStart: false },
      );
      const triggerPos: Vec3 = [pos[0] - fx * 9.0, 0, pos[2] - fz * 9.0];
      const triggerId = b.addDomino(triggerPos, yaw, 0xd4a44c, {
        isSpecial: true,
        triggerGimmickId: gId,
      });
      b.link(approach.lastId, triggerId);

      const targetPos: Vec3 = [pos[0] + fx * 9.0, 0, pos[2] + fz * 9.0];
      const targetId = b.addDomino(targetPos, yaw, 0xd4a44c, { isSpecial: true });

      b.gimmicks.push({
        id: gId,
        type: 'tower_collapse',
        triggerDominoId: triggerId,
        targetDominoId: targetId,
        origin: pos,
        directionYaw: yaw,
        monumentShape: stamp.monumentShape ?? 'torii_monument',
        monumentScale: 1.0,
        collapseMechanism: 'button_hammer',
      });

      const outRun = b.addStraight(targetPos, yaw, 4.16, colorFn, targetId, { includeStart: false });
      return {
        endPos: outRun.endPos,
        endYaw: outRun.endYaw,
        lastId: outRun.lastId,
        ids: [...approach.ids, triggerId, targetId, ...outRun.ids],
      };
    }
    case 'mural': {
      const confettiId = `${gId}-confetti`;
      const mural = b.addMural(pos, MINI_FUJI_MURAL, prevId, {
        entryCol: 15,
        confettiGimmickId: confettiId,
        frameColor: 0x28313e,
      });
      const exitPos: Vec3 = [mural.topCenterPos[0], 0, mural.topCenterPos[2] - DOMINO_STEP];
      const exitId = b.addDomino(exitPos, Math.PI, 0xd4a44c, { isSpecial: true });
      b.link(mural.topCenterId, exitId);
      return {
        endPos: exitPos,
        endYaw: Math.PI,
        lastId: exitId,
        ids: [...mural.ids, exitId],
        hasConfetti: true,
      };
    }
  }
}

/**
 * Converts a 2D `EditorBlueprint` (strokes + stamps) into a fully connected, playable
 * 3D `CourseDefinition`. Never produces an empty or disconnected course.
 */
export function buildCustomEditorCourse(bp: EditorBlueprint): CourseDefinition {
  const title = (bp.title ?? '').trim() || 'マイ・オリジナルコース';
  const b = new CourseBuilder(20261224);

  const cleanedStrokes = (bp.strokes ?? [])
    .map((s) => ({
      points: dedupeAndSmoothStroke(s.points),
      colorHex: s.colorHex,
    }))
    .filter((s) => s.points.length >= 2);

  // Place non-mural stamps before mural stamps so murals serve as natural finales
  const allStamps = [...(bp.stamps ?? [])];
  const orderedStamps = [
    ...allStamps.filter((s) => s.type !== 'mural'),
    ...allStamps.filter((s) => s.type === 'mural'),
  ];

  b.beginZone(
    'zone-1',
    1,
    'カスタム・レイアウト',
    'エディタで描いたオリジナルライン＆ギミックコース',
  );

  let curEndPos: Vec3 = [0, 0, 0];
  let curEndYaw = 0;
  let tailId: number | undefined;
  let hasConfetti = false;

  if (cleanedStrokes.length === 0 && orderedStamps.length === 0) {
    // Neat default loop so an empty blueprint still yields an enjoyable playable course
    const lead = b.addStraight(
      [-12, 0, -10],
      0,
      10,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      undefined,
      { firstSpecial: true },
    );
    const arc1 = b.addArc(
      lead.endPos,
      lead.endYaw,
      6.0,
      Math.PI,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      lead.lastId,
    );
    const slalom = b.addSlalom(
      arc1.endPos,
      arc1.endYaw,
      14,
      2.2,
      1.5,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      arc1.lastId,
    );
    const arc2 = b.addArc(
      slalom.endPos,
      slalom.endYaw,
      5.0,
      Math.PI / 2,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      slalom.lastId,
    );
    const finish = b.addStraight(
      arc2.endPos,
      arc2.endYaw,
      10,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      arc2.lastId,
      { includeStart: false },
    );
    curEndPos = finish.endPos;
    curEndYaw = finish.endYaw;
    tailId = finish.lastId;
  } else if (cleanedStrokes.length === 0 && orderedStamps.length > 0) {
    const firstEntry = getStampEntry(orderedStamps[0]);
    const fx = Math.sin(firstEntry.yaw);
    const fz = Math.cos(firstEntry.yaw);
    const leadLen = 4.16;
    const leadStart: Vec3 = [firstEntry.pos[0] - fx * leadLen, 0, firstEntry.pos[2] - fz * leadLen];
    const lead = b.addStraight(
      leadStart,
      firstEntry.yaw,
      leadLen,
      (i, n) => studioGradientColor(i / n, DEFAULT_PALETTE),
      undefined,
      { firstSpecial: true },
    );
    curEndPos = lead.endPos;
    curEndYaw = lead.endYaw;
    tailId = lead.lastId;
  } else {
    for (let sIdx = 0; sIdx < cleanedStrokes.length; sIdx++) {
      const stroke = cleanedStrokes[sIdx];
      const pts = stroke.points;
      const startYaw = computeYaw(pts[1][0] - pts[0][0], pts[1][2] - pts[0][2]);
      const baseColor = stroke.colorHex;
      const colorFn: ColorFn =
        baseColor !== undefined
          ? () => baseColor
          : (i, n) => studioGradientColor(i / Math.max(1, n), DEFAULT_PALETTE);

      let prevForStroke = tailId;
      if (sIdx > 0 && tailId !== undefined) {
        const conn = connectPositionsSafely(
          b,
          curEndPos,
          curEndYaw,
          pts[0],
          startYaw,
          (i, n) => studioGradientColor(i / Math.max(1, n), DEFAULT_PALETTE),
          tailId,
        );
        prevForStroke = conn.lastId;
      }

      const pathRes = b.addSampledPath(pts, colorFn, prevForStroke, {
        step: DOMINO_STEP,
        skipFirst: sIdx > 0 && prevForStroke !== undefined,
      });
      if (sIdx === 0 && b.dominoes[0]) {
        b.dominoes[0].isSpecial = true;
        b.dominoes[0].color = 0xd4a44c;
      }
      curEndPos = pathRes.endPos;
      curEndYaw = pathRes.endYaw;
      tailId = pathRes.lastId;
    }
  }

  // Append all placed stamps in sequence using smooth connectors
  if (orderedStamps.length > 0 && tailId !== undefined) {
    b.endZone();
    b.beginZone(
      'zone-2',
      2,
      'ギミック＆フィナーレエリア',
      '配置されたギミックスタンプの連続連鎖',
    );

    for (let i = 0; i < orderedStamps.length; i++) {
      const stamp = orderedStamps[i];
      const entry = getStampEntry(stamp);
      const conn = connectPositionsSafely(
        b,
        curEndPos,
        curEndYaw,
        entry.pos,
        entry.yaw,
        (idx, total) => studioGradientColor(idx / Math.max(1, total), STAMP_PALETTE),
        tailId,
      );
      const built = buildStampSegment(b, stamp, i, conn.lastId);
      curEndPos = built.endPos;
      curEndYaw = built.endYaw;
      tailId = built.lastId;
      if (built.hasConfetti) hasConfetti = true;
    }
  }

  // Ensure a celebratory confetti finale if no mural stamp already triggered confetti
  if (!hasConfetti && tailId !== undefined && b.dominoes.length > 2) {
    const confettiIdx = Math.max(1, b.dominoes.length - 3);
    const confettiDomino = b.dominoes[confettiIdx];
    const confettiId = 'editor-finale-confetti';
    confettiDomino.triggerGimmickId = confettiId;
    b.gimmicks.push({
      id: confettiId,
      type: 'confetti',
      triggerDominoId: confettiDomino.id,
      origin: [confettiDomino.position[0], 6.5, confettiDomino.position[2]],
    });
  }

  if (b.dominoes.length > 12) {
    b.addHappeningCandidate(b.dominoes[Math.floor(b.dominoes.length * 0.5)].id);
  }

  const first = b.dominoes[0];
  if (first) {
    const fx = Math.sin(first.yaw);
    const fz = Math.cos(first.yaw);
    b.addCameraCue({
      triggerDominoId: 0,
      mode: 'chase',
      offset: [-fx * 5.2 - fz * 3.2, 4.6, -fz * 5.2 + fx * 3.2],
      lookAtOffset: [fx * 2.5, 0.5, fz * 2.5],
      transitionSeconds: 0.9,
    });
    b.addCommentaryCue({
      triggerDominoId: 0,
      text: `オリジナルコース『${title}』スタート！描いたレイアウトで連鎖が走り出しました！！`,
      emphasis: 'highlight',
      durationMs: 4000,
    });
  }

  b.endZone();

  return {
    id: 'custom-editor',
    title,
    subtitle: `${b.dominoes.length.toLocaleString()}枚・エディタ作成コース`,
    description: `2Dコースエディタで設計された「${title}」（ストローク${cleanedStrokes.length}本・スタンプ${orderedStamps.length}個）のカスタムコース。`,
    estimatedDurationSec: Math.max(20, Math.round(b.dominoes.length / 45)),
    totalDominoes: b.dominoes.length,
    bounds: b.computeBounds(),
    zones: b.zones,
    dominoes: b.dominoes,
    props: b.props,
    cameraCues: b.cameraCues,
    commentaryCues: b.commentaryCues,
    gimmicks: b.gimmicks,
    happeningCandidateIds: b.happeningCandidateIds,
  };
}
