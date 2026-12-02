import type { CourseDefinition } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  hslToHex,
  paletteColor,
  studioGradientColor,
  type ColorFn,
  type PathResult,
  type Vec3,
} from '../generators/segments';
import type { MuralMatrix } from '../murals/muralData';

const MELODY_PALETTE = [0xf4efe6, 0xe6c88a, 0x7ea8c9, 0xd996a4] as const;
const AMP_PALETTE = [0xe6c88a, 0xd98a54, 0xc97b74, 0x5c728a] as const;
const SYMPHONY_PALETTE = [0x7ea8c9, 0x8db39b, 0xe6c88a, 0xd996a4] as const;
const CANON_PALETTE = [0xf4efe6, 0x806e9e, 0x64969e, 0xd4a44c] as const;

// Musical note frequencies (Hz, A4 = 440)
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.25;
const F5 = 698.46;
const G5 = 783.99;
const A5 = 880.0;
const B5 = 987.77;
const C6 = 1046.5;

const TWINKLE_A = [C5, C5, G5, G5, A5, A5, G5, G5];
const TWINKLE_B = [F5, F5, E5, E5, D5, D5, C5, C5];
const ODE_TO_JOY_A = [E5, E5, F5, G5, G5, F5, E5, D5];
const ODE_TO_JOY_B = [C5, C5, D5, E5, E5, D5, D5, C5];
const CANON_SEQUENCE = [C6, B5, A5, G5, F5, E5, F5, G5];
const ASCENDING_FINALE = [C5, D5, E5, F5, G5, A5, B5, C6];

function addXylophoneWithMelody(
  b: CourseBuilder,
  startPos: Vec3,
  prevId: number,
  gimmickId: string,
  colorFn: ColorFn,
  yaw: number,
  flagLabel: string,
  notes: number[],
): PathResult {
  const res = b.addXylophoneRunGimmick(startPos, prevId, gimmickId, colorFn, yaw, flagLabel);
  const g = b.gimmicks.find((item) => item.id === gimmickId);
  if (g) {
    g.xylophoneNotes = [...notes];
  }
  return res;
}

/**
 * Adds a 7-step scaling domino amplifier along `yaw`, matching GimmickSolver geometry:
 * - domino[0] sits at `origin` = 0.48m ahead of `triggerDominoId`
 * - cumulative offset[i+1] = offset[i] + 0.52 * scale[i]
 * - targetDominoId sits at `origin + forward * (lastOffset + 0.52 * maxScale)`
 */
function addDominoAmplifierSection(
  b: CourseBuilder,
  startPos: Vec3,
  prevId: number,
  gimmickId: string,
  colorFn: ColorFn,
  yaw: number,
  steps = 7,
  maxScale = 3.6,
): PathResult {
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
  const targetOffset = span + DOMINO_STEP * maxScale;
  const targetZ = originZ + targetOffset;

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
  for (let i = 1; i <= 8; i++) {
    tailZ += DOMINO_STEP;
    const id = b.addDomino(toWorld(tailZ), yaw, colorFn(i, 8));
    b.link(tail, id);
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

function addSerpentineBlock(
  b: CourseBuilder,
  startPos: Vec3,
  startYaw: number,
  passes: number,
  legLength: number,
  turnRadius: number,
  firstTurnSign: 1 | -1,
  palette: readonly number[],
  prevId: number,
): { endPos: Vec3; endYaw: number; lastId: number; ids: number[] } {
  let curPos = startPos;
  let curYaw = startYaw;
  let tailId = prevId;
  const ids: number[] = [];

  for (let p = 0; p < passes; p++) {
    const sign = (p % 2 === 0 ? 1 : -1) * firstTurnSign;
    const c1 = paletteColor(palette, p);
    const c2 = paletteColor(palette, p + 1);
    const arc = b.addArc(
      curPos,
      curYaw,
      turnRadius,
      sign * Math.PI,
      (i, n) => studioGradientColor(i / n, [c1, c2]),
      tailId,
    );
    ids.push(...arc.ids);
    const leg = b.addStraight(
      arc.endPos,
      arc.endYaw,
      legLength,
      (i, n) => studioGradientColor(i / n, [c2, paletteColor(palette, p + 2)]),
      arc.lastId,
      { includeStart: false },
    );
    ids.push(...leg.ids);
    curPos = leg.endPos;
    curYaw = leg.endYaw;
    tailId = leg.lastId;
  }

  return { endPos: curPos, endYaw: curYaw, lastId: tailId, ids };
}

function lerpHex(c1: number, c2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return (r << 16) | (g << 8) | b;
}

function paintDisk(grid: number[][], cx: number, cy: number, radius: number, color: number): void {
  const rows = grid.length;
  const cols = grid[0].length;
  const r2 = radius * radius;
  for (let r = Math.max(0, Math.floor(cy - radius)); r <= Math.min(rows - 1, Math.ceil(cy + radius)); r++) {
    for (let c = Math.max(0, Math.floor(cx - radius)); c <= Math.min(cols - 1, Math.ceil(cx + radius)); c++) {
      if ((c - cx) * (c - cx) + (r - cy) * (r - cy) <= r2) {
        grid[r][c] = color;
      }
    }
  }
}

function paintLine(
  grid: number[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: number,
): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    paintDisk(grid, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, thickness, color);
  }
}

/**
 * 64x38 (= 2,432 dominoes) colorful musical-note concert mural.
 */
function createMusicNoteMural(): MuralMatrix {
  const cols = 64;
  const rows = 38;
  const grid: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0x1b2238));

  // Concert stage twilight gradient
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const bg =
      t < 0.55
        ? lerpHex(0x181c36, 0x2c365e, t / 0.55)
        : lerpHex(0x2c365e, 0x453b63, (t - 0.55) / 0.45);
    for (let c = 0; c < cols; c++) {
      const wave = Math.sin(c * 0.16 + r * 0.12) * 0.5 + 0.5;
      grid[r][c] = lerpHex(bg, 0x3b4d7a, wave * 0.16);
    }
  }

  // Sweeping golden musical staff lines (5 lines)
  for (let line = 0; line < 5; line++) {
    const baseRow = 11 + line * 4;
    for (let c = 3; c < cols - 3; c++) {
      const r = Math.round(baseRow + Math.sin(c * 0.11) * 1.4);
      if (r >= 2 && r < rows - 2) {
        grid[r][c] = lerpHex(0xd4a44c, 0xf4efe6, 0.35);
      }
    }
  }

  // Stylized Treble Clef on left (cols 7..16)
  const clefColor = 0xf4d06f;
  paintLine(grid, 11, 30, 11, 6, 0.85, clefColor);
  paintDisk(grid, 10, 30, 1.5, clefColor);
  paintLine(grid, 11, 6, 14, 10, 0.75, clefColor);
  paintLine(grid, 14, 10, 9, 17, 0.75, clefColor);
  paintLine(grid, 9, 17, 14.5, 22, 0.85, clefColor);
  paintLine(grid, 14.5, 22, 11, 25, 0.8, clefColor);
  paintLine(grid, 11, 25, 8.5, 21, 0.75, clefColor);

  // Colorful Beamed Eighth Notes (♫) #1: Coral & Rose
  const note1 = 0xe87a7a;
  paintDisk(grid, 22, 24, 2.3, note1);
  paintDisk(grid, 30, 21, 2.3, note1);
  paintLine(grid, 23.8, 24, 23.8, 11, 0.85, note1);
  paintLine(grid, 31.8, 21, 31.8, 8, 0.85, note1);
  paintLine(grid, 23.5, 11, 32.0, 8, 1.1, 0xf7b29c);
  paintLine(grid, 23.5, 13.5, 32.0, 10.5, 0.7, note1);

  // Single Quarter Note (♩) #2: Turquoise Sky
  const note2 = 0x6ec6d9;
  paintDisk(grid, 39, 17, 2.2, note2);
  paintLine(grid, 40.7, 17, 40.7, 6, 0.85, note2);
  paintLine(grid, 40.7, 6, 44.5, 9.5, 0.85, 0xb8eaf2);

  // Colorful Beamed Eighth Notes (♫) #3: Mint & Gold
  const note3 = 0x86cfa5;
  paintDisk(grid, 48, 26, 2.3, note3);
  paintDisk(grid, 56, 22, 2.3, 0xe8c468);
  paintLine(grid, 49.8, 26, 49.8, 13, 0.85, note3);
  paintLine(grid, 57.8, 22, 57.8, 9, 0.85, 0xe8c468);
  paintLine(grid, 49.5, 13, 58.0, 9, 1.1, 0xf4efe6);

  // Sparkle stars & floating confetti dots
  const sparkles: Array<[number, number, number]> = [
    [18, 7, 0xf4efe6],
    [27, 5, 0xe8c468],
    [36, 30, 0xf0a6ca],
    [45, 31, 0x6ec6d9],
    [55, 5, 0xf4efe6],
    [6, 12, 0xe8c468],
    [60, 15, 0xf0a6ca],
    [20, 32, 0x86cfa5],
  ];
  for (const [sx, sy, col] of sparkles) {
    grid[sy][sx] = col;
    if (sx > 1 && sx < cols - 2 && sy > 1 && sy < rows - 2) {
      grid[sy - 1][sx] = lerpHex(col, 0xffffff, 0.25);
      grid[sy + 1][sx] = lerpHex(col, 0xffffff, 0.25);
      grid[sy][sx - 1] = lerpHex(col, 0xffffff, 0.25);
      grid[sy][sx + 1] = lerpHex(col, 0xffffff, 0.25);
    }
  }

  // Rainbow perimeter frame
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        grid[r][c] = hslToHex(((c * 5 + r * 7) % 360), 0.45, 0.66);
      }
    }
  }

  return grid;
}

const MUSIC_NOTE_MURAL: MuralMatrix = createMusicNoteMural();

function addChaseResumeCue(b: CourseBuilder, triggerDominoId: number): void {
  b.addCameraCue({
    triggerDominoId,
    mode: 'chase',
    offset: [-5.5, 7.2, -9.0],
    lookAtOffset: [0, 0.5, 1.5],
    transitionSeconds: 1.2,
  });
}

export function buildMusicDominoCourse(): CourseDefinition {
  const b = new CourseBuilder(20261215);

  // =========================================================================
  // ZONE 1: Twinkle Star & Xylophone Harmony (x: -54..-18, z: -52..-14)
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 きらきら星＆木琴ハーモニー',
    '鉄球が木琴ランで「きらきら星」を奏でる音楽ドミノの幕開け',
  );

  const hero = b.addStraight(
    [-50, 0, -48],
    0,
    10,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-4.5, 4.8, -6.8],
    lookAtOffset: [0, 0.5, 2.2],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: '新特番『ミュージック・ドミノ＆巨大化連鎖』スタート！音と迫力のシンフォニーが始まります！！',
    emphasis: 'highlight',
    durationMs: 4000,
  });

  const xylo1 = addXylophoneWithMelody(
    b,
    hero.endPos,
    hero.lastId,
    'music-xylo-twinkle-1',
    (i, n) => studioGradientColor(i / Math.max(1, n), MELODY_PALETTE),
    0,
    'きらきら星♪',
    TWINKLE_A,
  );
  b.addCameraCue({
    triggerDominoId: hero.lastId,
    mode: 'fixed',
    position: [-57, 4.6, -29],
    lookAt: [-50, 1.0, -29],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: hero.lastId,
    text: '第1木琴ラン発動！「きらきら星」のメロディが木琴の上で弾みます！！',
    emphasis: 'highlight',
    durationMs: 3600,
  });
  addChaseResumeCue(b, xylo1.lastId);

  // 11-pass musical wave serpentine advancing east (x: -46..-28, z: -47..-19)
  const z1TurnE = b.addArc(
    xylo1.endPos,
    xylo1.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    xylo1.lastId,
  );
  const z1TurnN = b.addArc(
    z1TurnE.endPos,
    z1TurnE.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    z1TurnE.lastId,
  );
  const z1FirstLeg = b.addStraight(
    z1TurnN.endPos,
    z1TurnN.endYaw,
    28,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    z1TurnN.lastId,
    { includeStart: false },
  );
  const z1Serp = addSerpentineBlock(
    b,
    z1FirstLeg.endPos,
    z1FirstLeg.endYaw,
    11,
    28,
    0.82,
    -1,
    MELODY_PALETTE,
    z1FirstLeg.lastId,
  );

  // Turn onto second Twinkle Xylophone heading -Z along x=-24
  const z1ArcE = b.addArc(
    z1Serp.endPos,
    z1Serp.endYaw,
    1.98,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    z1Serp.lastId,
  );
  const z1ArcS = b.addArc(
    z1ArcE.endPos,
    z1ArcE.endYaw,
    1.98,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    z1ArcE.lastId,
  );

  const xylo2 = addXylophoneWithMelody(
    b,
    z1ArcS.endPos,
    z1ArcS.lastId,
    'music-xylo-twinkle-2',
    (i, n) => studioGradientColor(i / Math.max(1, n), MELODY_PALETTE),
    Math.PI,
    'ハーモニー♪',
    TWINKLE_B,
  );
  b.addCameraCue({
    triggerDominoId: z1ArcS.lastId,
    mode: 'fixed',
    position: [-17, 4.6, -28],
    lookAt: [-24, 1.0, -28],
    transitionSeconds: 0.9,
  });
  addChaseResumeCue(b, xylo2.lastId);

  const z1ToZ2 = b.addConnectorCurve(
    xylo2.endPos,
    xylo2.endYaw,
    [-14 - DOMINO_STEP, 0, -48],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, AMP_PALETTE),
    xylo2.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 2: Domino Amplifier I & Synchronized Beat (x: -14..+32, z: -54..-18)
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 巨大化連鎖 I ＆ ビート8連',
    '小から特大3.6mへ増幅する巨大化ドミノと8連シンクロウェーブ',
  );

  const z2EntryId = b.addDomino([-14, 0, -48], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z1ToZ2.lastId, z2EntryId);

  b.addCameraCue({
    triggerDominoId: z2EntryId,
    mode: 'fixed',
    position: [-7, 4.5, -39],
    lookAt: [-7, 1.4, -48],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: z2EntryId,
    text: '第1の巨大化連鎖（ドミノ・アンプリファイア）！小さなドミノが3.6mの巨人へと増幅して轟く！！',
    emphasis: 'alert',
    durationMs: 4200,
  });

  const amp1 = addDominoAmplifierSection(
    b,
    [-14, 0, -48],
    z2EntryId,
    'music-amp-1',
    (i, n) => studioGradientColor(i / Math.max(1, n), AMP_PALETTE),
    Math.PI / 2,
    7,
    3.6,
  );

  b.addCameraCue({
    triggerDominoId: amp1.lastId,
    mode: 'overhead',
    position: [15, 22, -24],
    lookAt: [15, 0, -41],
    transitionSeconds: 1.4,
  });

  // 4-lane synchronized beat section heading +X
  const beat4 = b.addMultiLaneSection(
    amp1.endPos,
    amp1.endYaw,
    26,
    4,
    (u, lane) => [-3.6, -1.2, 1.2, 3.6][lane] + 0.85 * Math.sin(u * Math.PI * 4),
    (lane) => MELODY_PALETTE[lane],
    amp1.lastId,
  );
  b.addHappeningCandidate(beat4.ids[Math.floor(beat4.ids.length * 0.5)]);

  // U-turn south (z = -48 -> -35, heading -X)
  const z2UTurn = b.addArc(
    beat4.endPos,
    beat4.endYaw,
    6.5,
    -Math.PI,
    (i, n) => studioGradientColor(i / n, AMP_PALETTE),
    beat4.lastId,
  );

  // 8-lane grand chord ribbon heading -X along z = -35
  const chord8 = b.addMultiLaneSection(
    z2UTurn.endPos,
    z2UTurn.endYaw,
    26,
    8,
    (u, lane) => (lane - 3.5) * 1.1 + 0.35 * Math.sin(u * Math.PI * 2),
    (lane) => hslToHex(25 + lane * 28, 0.42, 0.58),
    z2UTurn.lastId,
  );

  // U-turn south (z = -35 -> -23, heading +X)
  const z2TurnEast = b.addArc(
    chord8.endPos,
    chord8.endYaw,
    6.0,
    Math.PI,
    (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    chord8.lastId,
  );
  const z2ToZ3 = b.addConnectorCurve(
    z2TurnEast.endPos,
    z2TurnEast.endYaw,
    [36, 0, -24 - DOMINO_STEP],
    0,
    (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    z2TurnEast.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 3: Ode to Joy & Elevated Symphony (x: +32..+58, z: -24..+38)
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 歓喜の歌・立体シンフォニー',
    '木琴「歓喜の歌」・ウェーブヒル・スカイブリッジ・鉄球＆シーソーの競演',
  );

  const z3EntryId = b.addDomino([36, 0, -24], 0, 0xd4a44c, { isSpecial: true });
  b.link(z2ToZ3.lastId, z3EntryId);

  const xylo3 = addXylophoneWithMelody(
    b,
    [36, 0, -24],
    z3EntryId,
    'music-xylo-joy-1',
    (i, n) => studioGradientColor(i / Math.max(1, n), SYMPHONY_PALETTE),
    0,
    '歓喜の歌♪',
    ODE_TO_JOY_A,
  );
  b.addCameraCue({
    triggerDominoId: z3EntryId,
    mode: 'fixed',
    position: [28, 4.8, -14],
    lookAt: [36, 1.0, -14],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: z3EntryId,
    text: '第3関門はベートーヴェン「歓喜の歌」！立体ブリッジを越えてシンフォニーが高まります！',
    emphasis: 'highlight',
    durationMs: 3800,
  });
  addChaseResumeCue(b, xylo3.lastId);

  const z3Hill = b.addWaveHill(
    xylo3.endPos,
    xylo3.endYaw,
    {
      length: 14,
      peakHeight: 2.0,
      cycles: 2,
      colorFn: (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    },
    xylo3.lastId,
  );

  const z3Bridge = b.addStaircaseBridgeRamp(
    z3Hill.endPos,
    {
      stairSteps: 12,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 10,
      rampLength: 8,
      colorFn: (i, n) => studioGradientColor(i / Math.max(1, n), SYMPHONY_PALETTE),
    },
    z3Hill.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z3Hill.lastId,
    mode: 'fixed',
    position: [26, 6.2, 22],
    lookAt: [36, 1.8, 22],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z3Bridge.lastId);

  // U-turn East to x = 44, heading -Z
  const z3UTurn = b.addArc(
    z3Bridge.endPos,
    z3Bridge.endYaw,
    4.0,
    Math.PI,
    (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    z3Bridge.lastId,
  );

  const xylo4 = addXylophoneWithMelody(
    b,
    z3UTurn.endPos,
    z3UTurn.lastId,
    'music-xylo-joy-2',
    (i, n) => studioGradientColor(i / Math.max(1, n), SYMPHONY_PALETTE),
    Math.PI,
    'クライマックス♪',
    ODE_TO_JOY_B,
  );

  const z3Ball = b.addBallRunGimmick(
    xylo4.endPos,
    xylo4.lastId,
    'music-ball-run',
    (i, n) => studioGradientColor(i / Math.max(1, n), SYMPHONY_PALETTE),
    Math.PI,
  );
  const z3Seesaw = b.addSeesawGimmick(
    z3Ball.endPos,
    z3Ball.lastId,
    'music-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), SYMPHONY_PALETTE),
    Math.PI,
  );
  b.addCameraCue({
    triggerDominoId: z3Ball.firstId,
    mode: 'fixed',
    position: [52, 4.8, 4],
    lookAt: [44, 0.8, 6],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z3Seesaw.lastId);

  // Serpentine on far east side (x: 47..58, z: -22..+6)
  const z3EastArc = b.addArc(
    z3Seesaw.endPos,
    z3Seesaw.endYaw,
    1.8,
    -Math.PI,
    (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    z3Seesaw.lastId,
  );
  const z3SerpLeg = b.addStraight(
    z3EastArc.endPos,
    z3EastArc.endYaw,
    24,
    (i, n) => studioGradientColor(i / n, SYMPHONY_PALETTE),
    z3EastArc.lastId,
    { includeStart: false },
  );
  const z3Serp = addSerpentineBlock(
    b,
    z3SerpLeg.endPos,
    z3SerpLeg.endYaw,
    7,
    24,
    0.82,
    1,
    SYMPHONY_PALETTE,
    z3SerpLeg.lastId,
  );
  b.addHappeningCandidate(z3Serp.ids[Math.floor(z3Serp.ids.length * 0.5)]);

  const z3ToZ4 = b.addConnectorCurve(
    z3Serp.endPos,
    z3Serp.endYaw,
    [46 + DOMINO_STEP, 0, 44],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, CANON_PALETTE),
    z3Serp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 4: Canon Helix & Double Domino Amplifier (x: -44..+46, z: +34..+56)
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 カノン螺旋＆ダブル巨大化連鎖',
    '2連続ドミノアンプリファイア＆マーブル螺旋＆昇り音階フィナーレ助走',
  );

  const z4EntryId = b.addDomino([46, 0, 44], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z3ToZ4.lastId, z4EntryId);

  // Amplifier #2 heading -X along z=44
  b.addCameraCue({
    triggerDominoId: z4EntryId,
    mode: 'fixed',
    position: [39, 4.8, 53],
    lookAt: [39, 1.4, 44],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: z4EntryId,
    text: '第4関門は第2の巨大化連鎖からカノン木琴＆マーブル螺旋コースターへ！！',
    emphasis: 'highlight',
    durationMs: 3800,
  });

  const amp2 = addDominoAmplifierSection(
    b,
    [46, 0, 44],
    z4EntryId,
    'music-amp-2',
    (i, n) => studioGradientColor(i / Math.max(1, n), AMP_PALETTE),
    -Math.PI / 2,
    7,
    3.6,
  );

  // Xylophone #5 (Canon sequence)
  const xylo5 = addXylophoneWithMelody(
    b,
    amp2.endPos,
    amp2.lastId,
    'music-xylo-canon',
    (i, n) => studioGradientColor(i / Math.max(1, n), CANON_PALETTE),
    -Math.PI / 2,
    'カノン♪',
    CANON_SEQUENCE,
  );
  addChaseResumeCue(b, xylo5.lastId);

  // Marble Helix
  const z4Helix = b.addMarbleHelixGimmick(
    xylo5.endPos,
    xylo5.lastId,
    'music-helix',
    (i, n) => studioGradientColor(i / Math.max(1, n), CANON_PALETTE),
    -Math.PI / 2,
    'くるっ♪',
  );
  b.addCameraCue({
    triggerDominoId: xylo5.lastId,
    mode: 'fixed',
    position: [2, 6.8, 56],
    lookAt: [0, 2.2, 44],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z4Helix.lastId);

  // Xylophone #6 (Ascending C5..C6 Grand Scale)
  const xylo6 = addXylophoneWithMelody(
    b,
    z4Helix.endPos,
    z4Helix.lastId,
    'music-xylo-scale',
    (i, n) => studioGradientColor(i / Math.max(1, n), CANON_PALETTE),
    -Math.PI / 2,
    'フィナーレ♪',
    ASCENDING_FINALE,
  );
  b.addCommentaryCue({
    triggerDominoId: z4Helix.lastId,
    text: 'ドレミファソラシド！昇り音階を抜けて第3の巨大化連鎖が壁画への扉を開くーー！！',
    emphasis: 'alert',
    durationMs: 4200,
  });

  // Amplifier #3 heading -X with dramatic slow-mo right before Finale Mural
  b.addCameraCue({
    triggerDominoId: xylo6.lastId,
    mode: 'dramatic_slow',
    position: [-33, 5.2, 54],
    lookAt: [-33, 1.5, 44],
    transitionSeconds: 0.8,
    slowMotionScale: 0.48,
    slowMotionDurationSec: 2.2,
  });

  const amp3 = addDominoAmplifierSection(
    b,
    xylo6.endPos,
    xylo6.lastId,
    'music-amp-3',
    (i, n) => studioGradientColor(i / Math.max(1, n), AMP_PALETTE),
    -Math.PI / 2,
    7,
    3.6,
  );
  b.addHappeningCandidate(amp3.ids[amp3.ids.length - 1]);

  const muralCenter: Vec3 = [-34, 0, 12];
  const muralLead = getMuralEntryLead(muralCenter, MUSIC_NOTE_MURAL, 32);
  const toMural = b.addConnectorCurve(
    amp3.endPos,
    amp3.endYaw,
    muralLead.pos,
    muralLead.yaw,
    (i, n) => studioGradientColor(i / n, MELODY_PALETTE),
    amp3.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 5: Finale Musical-Note Pixel-Art Mural (64x38 = 2,432 dominoes)
  // =========================================================================
  b.beginZone(
    'zone-5',
    5,
    '第5関門 フィナーレ♪音符パノラマ壁画',
    '2,432枚のカラフル音符壁画が一斉に開花するグランドフィナーレ',
  );

  const mural = b.addMural(muralCenter, MUSIC_NOTE_MURAL, toMural.lastId, {
    entryCol: 32,
    confettiGimmickId: 'music-confetti-finale',
    frameColor: 0x222940,
  });

  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [-34, 30, 32],
    lookAt: muralCenter,
    transitionSeconds: 1.8,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: 'フィナーレ突入！！2,432枚のカラフル音符アート壁画が一気に咲き誇ります！！',
    emphasis: 'highlight',
    durationMs: 4800,
  });

  const confetti = b.gimmicks.find((g) => g.id === 'music-confetti-finale');
  if (confetti) {
    b.addCommentaryCue({
      triggerDominoId: confetti.triggerDominoId,
      text: '紙吹雪＆花火が舞うグランドフィナーレ！音楽と巨大化連鎖の大演奏、完全制覇ーー！！',
      emphasis: 'highlight',
      durationMs: 6000,
    });
  }

  b.endZone();

  return {
    id: 'music-melody',
    title: 'ミュージック・ドミノ＆巨大化連鎖',
    subtitle: '全5関門・6種の木琴メロディ＆3連ドミノアンプリファイア＋音符壁画',
    description:
      'きらきら星・歓喜の歌・カノンなど6基の木琴メロディランと、0.65倍から3.6mの巨像へ増幅する3基のドミノアンプリファイアが連動し、最後は2,432枚の音符パノラマ壁画で締めくくる音楽特番コース。',
    estimatedDurationSec: 175,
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
