import type { CourseDefinition, LandmarkDefinition } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  hslToHex,
  paletteColor,
  studioGradientColor,
  type ColorFn,
  type Vec3,
} from '../generators/segments';
import { WORLD_JAPAN_MURAL } from '../murals/muralData';

const KYOTO_PALETTE = [0xf4efe6, 0xe5d9c5, 0xb5483d, 0x7c5c44] as const;
const HIMEJI_PALETTE = [0xf4efe6, 0xd8c3a5, 0x5c728a, 0x7d9687] as const;
const EURO_PALETTE = [0xf3eee6, 0xd6c19e, 0x7ea8c9, 0x64748b] as const;
const ROME_PALETTE = [0xe8e0d0, 0xd6c19e, 0xc28672, 0x7c5c44] as const;
const PARIS_PALETTE = [0xf4efe6, 0xe8e0d0, 0x5c728a, 0xc98484] as const;
const GIZA_PALETTE = [0xe6c88a, 0xd6c19e, 0xc5a276, 0x8c7355] as const;
const TAJ_SPIRAL_PALETTE = [0xf6f3ed, 0xd8c3a5, 0x5c728a, 0x2e4363] as const;
const TOKYO_PALETTE = [0xf4efe6, 0xb5483d, 0x5c728a, 0x363e4a] as const;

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

function addArchedBridgePath(
  b: CourseBuilder,
  startPos: Vec3,
  endZ: number,
  peakHeight: number,
  colorFn: ColorFn,
  prevId: number,
): { endPos: Vec3; endYaw: number; lastId: number; ids: number[] } {
  const x = startPos[0];
  const z0 = startPos[2];
  const raw: Vec3[] = [];
  const samples = 48;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    raw.push([x, Math.sin(Math.PI * u) * peakHeight, z0 + (endZ - z0) * u]);
  }
  const res = b.addSampledPath(raw, colorFn, prevId, {
    step: DOMINO_STEP,
    skipFirst: true,
    finalYaw: endZ >= z0 ? 0 : Math.PI,
  });
  return { endPos: res.endPos, endYaw: res.endYaw, lastId: res.lastId, ids: res.ids };
}

export function buildWorldHeritageCourse(): CourseDefinition {
  const b = new CourseBuilder(20261201);
  const landmarks: LandmarkDefinition[] = [];

  // =========================================================================
  // ZONE 1: Kyoto Senbon Torii & Gion (x: -112..-58, z: -82..-6)
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 京都・千本鳥居＆祇園',
    '16基の朱塗り千本鳥居をくぐり抜け、五重塔の周囲を巡る雅の序章',
  );

  // Straight runway along x=-108 from z=-80 to z=-14 passing through 16 torii_gates
  const toriiRun = b.addStraight(
    [-108, 0, -80],
    0,
    66,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  for (let t = 0; t < 16; t++) {
    landmarks.push({
      id: `kyoto-torii-${t + 1}`,
      type: 'torii_gate',
      position: [-108, 0, -72 + t * 3.5],
      scale: 0.9,
    });
  }
  for (let m = 0; m < 5; m++) {
    const mz = -68 + m * 12;
    landmarks.push(
      {
        id: `kyoto-machiya-w-${m + 1}`,
        type: 'machiya_house',
        position: [-114.2, 0, mz],
        rotationY: Math.PI / 2,
        size: [4.5, 4.0, 5.5],
      },
      {
        id: `kyoto-machiya-e-${m + 1}`,
        type: 'machiya_house',
        position: [-101.8, 0, mz + 3],
        rotationY: -Math.PI / 2,
        size: [4.5, 4.0, 5.5],
      },
    );
  }
  landmarks.push({
    id: 'kyoto-pagoda-5',
    type: 'pagoda_5',
    position: [-76, 0, -44],
    scale: 1.0,
  });

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-5.5, 6.2, -9.5],
    lookAtOffset: [0, 1.2, 4.0],
    transitionSeconds: 1.4,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: '世界遺産＆日本名所ツアー開幕！黄金の1枚目が京都・千本鳥居へと駆け抜けます！！',
    emphasis: 'highlight',
    durationMs: 4400,
  });

  // Curve east & north into West Gion serpentine (x: -96..-82, z: -78..-12), keeping x=-102 clear for machiya_house
  const z1TurnEast = b.addArc(
    toriiRun.endPos,
    toriiRun.endYaw,
    6.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    toriiRun.lastId,
  );
  const z1TurnNorth = b.addArc(
    z1TurnEast.endPos,
    z1TurnEast.endYaw,
    6.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1TurnEast.lastId,
  );
  const z1WestFirstLeg = b.addStraight(
    z1TurnNorth.endPos,
    z1TurnNorth.endYaw,
    60,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1TurnNorth.lastId,
    { includeStart: false },
  );

  b.addCameraCue({
    triggerDominoId: z1WestFirstLeg.firstId,
    mode: 'chase',
    offset: [-10.0, 14.0, -14.0],
    lookAtOffset: [6.0, 1.5, 0],
    transitionSeconds: 1.8,
  });

  const z1WestSerp = addSerpentineBlock(
    b,
    z1WestFirstLeg.endPos,
    z1WestFirstLeg.endYaw,
    9,
    60,
    0.78,
    -1,
    KYOTO_PALETTE,
    z1WestFirstLeg.lastId,
  );

  // Curve cleanly south of pagoda_5 (-76, 0, -44) into East Gion serpentine (x: -69..-58)
  const z1PagodaApproach = b.addConnectorCurve(
    z1WestSerp.endPos,
    z1WestSerp.endYaw,
    [-69, 0, -14],
    0,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1WestSerp.lastId,
  );
  const z1EastTurn = b.addArc(
    z1PagodaApproach.endPos,
    z1PagodaApproach.endYaw,
    1.2,
    Math.PI,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1PagodaApproach.lastId,
  );

  b.addCommentaryCue({
    triggerDominoId: z1PagodaApproach.firstId,
    text: '五重塔と祇園の町並みを縫うように、圧巻のドミノウェーブが広がります！',
    emphasis: 'normal',
    durationMs: 3800,
  });

  const z1EastFirstLeg = b.addStraight(
    z1EastTurn.endPos,
    z1EastTurn.endYaw,
    60,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1EastTurn.lastId,
    { includeStart: false },
  );
  const z1EastSerp = addSerpentineBlock(
    b,
    z1EastFirstLeg.endPos,
    z1EastFirstLeg.endYaw,
    9,
    60,
    0.76,
    -1,
    KYOTO_PALETTE,
    z1EastFirstLeg.lastId,
  );

  const z1ToZ2 = b.addConnectorCurve(
    z1EastSerp.endPos,
    z1EastSerp.endYaw,
    [-54 - DOMINO_STEP, 0, -44],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z1EastSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 2: Himeji Castle & Castle Town (x: -54..+4, z: -82..-6)
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 姫路城＆城下町',
    '白鷺城を左右に抱くシンクロ分岐と城下町スカイブリッジ',
  );

  const z2EntryId = b.addDomino([-54, 0, -44], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z1ToZ2.lastId, z2EntryId);

  landmarks.push(
    {
      id: 'himeji-castle',
      type: 'japanese_castle',
      position: [-20, 0, -44],
      scale: 1.0,
    },
    {
      id: 'himeji-machiya-1',
      type: 'machiya_house',
      position: [-44, 0, -54],
      size: [4.5, 4.0, 5.5],
    },
    {
      id: 'himeji-machiya-2',
      type: 'machiya_house',
      position: [-44, 0, -34],
      rotationY: Math.PI,
      size: [4.5, 4.0, 5.5],
    },
  );

  b.addCameraCue({
    triggerDominoId: z2EntryId,
    mode: 'overhead',
    position: [-28, 28, -12],
    lookAt: [-24, 2.5, -44],
    transitionSeconds: 1.8,
  });
  b.addCommentaryCue({
    triggerDominoId: z2EntryId,
    text: '第2関門・姫路城！4連大手門アベニューから白鷺城を囲む大分岐へ！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  // 4-lane synchronized avenue approaching Himeji Castle
  const himejiAve = b.addMultiLaneSection(
    [-54, 0, -44],
    Math.PI / 2,
    14,
    4,
    (u, lane) => [-4.2, -1.4, 1.4, 4.2][lane] + 0.6 * Math.sin(u * Math.PI * 2),
    (lane) => HIMEJI_PALETTE[lane],
    z2EntryId,
  );

  // 2-lane grand split curving north & south around Himeji Castle (-20, 0, -44)
  const castleSplit = b.addMultiLaneSection(
    himejiAve.endPos,
    himejiAve.endYaw,
    36,
    2,
    (u, lane) => (lane === 0 ? 1 : -1) * Math.max(0.4, Math.pow(Math.sin(Math.PI * u), 0.35) * 14.8),
    (lane, i, n) =>
      studioGradientColor(i / n, lane === 0 ? [0xf4efe6, 0x5c728a] : [0x5c728a, 0xf4efe6]),
    himejiAve.lastId,
  );

  b.addHappeningCandidate(castleSplit.ids[Math.floor(castleSplit.ids.length * 0.5)]);

  // North Castle-Town Serpentine (x: -50..-8, z: -79..-60, 11 horizontal passes)
  // Turn cleanly north on the east side of Himeji Castle so we never loop back through it
  const z2TurnNorth = b.addArc(
    castleSplit.endPos,
    castleSplit.endYaw,
    3.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    castleSplit.lastId,
  );
  const z2NorthLead = b.addConnectorCurve(
    z2TurnNorth.endPos,
    z2TurnNorth.endYaw,
    [-8, 0, -61],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2TurnNorth.lastId,
  );
  const z2NorthLeg = b.addStraight(
    z2NorthLead.endPos,
    z2NorthLead.endYaw,
    40,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2NorthLead.lastId,
    { includeStart: false },
  );
  const z2NorthSerp = addSerpentineBlock(
    b,
    z2NorthLeg.endPos,
    z2NorthLeg.endYaw,
    11,
    40,
    0.78,
    -1,
    HIMEJI_PALETTE,
    z2NorthLeg.lastId,
  );

  // Connect to Sky Bridge overlook at (+2, 0, -78) heading +Z (yaw = 0)
  const z2ToBridge = b.addConnectorCurve(
    z2NorthSerp.endPos,
    z2NorthSerp.endYaw,
    [2, 0, -78],
    0,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2NorthSerp.lastId,
  );

  b.addCameraCue({
    triggerDominoId: z2ToBridge.lastId,
    mode: 'fixed',
    position: [-10, 7.5, -50],
    lookAt: [2, 2.5, -48],
    transitionSeconds: 1.5,
  });
  b.addCommentaryCue({
    triggerDominoId: z2ToBridge.lastId,
    text: '姫路城を望む高架スカイブリッジへ！一気に駆け上がります！！',
    emphasis: 'normal',
    durationMs: 3600,
  });

  const z2Bridge = b.addStaircaseBridgeRamp(
    z2ToBridge.endPos,
    {
      stairSteps: 20,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 22,
      rampLength: 14,
      colorFn: (i) => paletteColor([0xf4efe6, 0xcba16a, 0x475569], i),
    },
    z2ToBridge.lastId,
  );

  // South Castle-Town Serpentine (x: -50..-8, z: -26..-8, 10 horizontal passes)
  const z2SouthLead = b.addConnectorCurve(
    z2Bridge.endPos,
    z2Bridge.endYaw,
    [-8, 0, -25],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2Bridge.lastId,
  );
  const z2SouthLeg = b.addStraight(
    z2SouthLead.endPos,
    z2SouthLead.endYaw,
    40,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2SouthLead.lastId,
    { includeStart: false },
  );
  const z2SouthSerp = addSerpentineBlock(
    b,
    z2SouthLeg.endPos,
    z2SouthLeg.endYaw,
    9,
    40,
    0.78,
    1,
    HIMEJI_PALETTE,
    z2SouthLeg.lastId,
  );

  // Route east of Himeji Castle along x=+3 -> Zone 3 entry (+8, -64)
  const z2ExitTurn = b.addArc(
    z2SouthSerp.endPos,
    z2SouthSerp.endYaw,
    3.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2SouthSerp.lastId,
  );
  const z2ExitRun = b.addStraight(
    z2ExitTurn.endPos,
    z2ExitTurn.endYaw,
    46,
    (i, n) => studioGradientColor(i / n, HIMEJI_PALETTE),
    z2ExitTurn.lastId,
    { includeStart: false },
  );
  const z2ToZ3 = b.addConnectorCurve(
    z2ExitRun.endPos,
    z2ExitRun.endYaw,
    [8 - DOMINO_STEP, 0, -64],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z2ExitRun.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 3: European Old Town & Canal (x: +8..+58, z: -82..-6)
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 欧州旧市街＆運河',
    '時計塔の旧市街から運河の太鼓橋を越え、ダイヤモンド広場へ',
  );

  const z3EntryId = b.addDomino([8, 0, -64], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z2ToZ3.lastId, z3EntryId);

  landmarks.push(
    { id: 'euro-clock-tower', type: 'clock_tower', position: [17, 0, -64], scale: 1.0 },
    { id: 'euro-house-1', type: 'euro_townhouse', position: [13, 0, -53], color: 0xe6d5b8 },
    { id: 'euro-house-2', type: 'euro_townhouse', position: [22, 0, -53], color: 0xc98484 },
    { id: 'euro-house-3', type: 'euro_townhouse', position: [30, 0, -53], color: 0x99b0a1 },
    { id: 'euro-house-4', type: 'euro_townhouse', position: [49, 0, -53], color: 0xd8c3a5 },
    {
      id: 'euro-canal',
      type: 'canal_water',
      position: [34, 0, -42],
      rotationY: Math.PI / 2,
      size: [6.0, 0.14, 42.0],
    },
    {
      id: 'euro-arch-bridge',
      type: 'arch_bridge',
      position: [34, 0, -42],
      rotationY: 0,
      size: [4.2, 1.1, 8.6],
    },
  );

  b.addCameraCue({
    triggerDominoId: z3EntryId,
    mode: 'chase',
    offset: [-8.0, 12.0, -10.0],
    lookAtOffset: [6.0, 1.5, 2.0],
    transitionSeconds: 1.6,
  });
  b.addCommentaryCue({
    triggerDominoId: z3EntryId,
    text: '第3関門・欧州旧市街！時計塔の街並みを抜け、運河のアーチ橋へ！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  // North Old Town serpentine (x: +34..+54, z: -79..-51, stepping South)
  // Route along x=+10 north of clock_tower (17, -64) so it stays clear of the tower
  const z3ArcNorth = b.addArc(
    [8, 0, -64],
    Math.PI / 2,
    2.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3EntryId,
  );
  const z3NorthLead = b.addConnectorCurve(
    z3ArcNorth.endPos,
    z3ArcNorth.endYaw,
    [35, 0, -78],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3ArcNorth.lastId,
  );
  const z3NorthLeg = b.addStraight(
    z3NorthLead.endPos,
    z3NorthLead.endYaw,
    18,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3NorthLead.lastId,
    { includeStart: false },
  );
  const z3NorthSerp = addSerpentineBlock(
    b,
    z3NorthLeg.endPos,
    z3NorthLeg.endYaw,
    12,
    18,
    0.78,
    -1,
    EURO_PALETTE,
    z3NorthLeg.lastId,
  );

  // Align onto arch_bridge north entrance (34, 0, -47.0) heading +Z (yaw = 0)
  const z3BridgeLead = b.addConnectorCurve(
    z3NorthSerp.endPos,
    z3NorthSerp.endYaw,
    [34, 0, -47.0],
    0,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3NorthSerp.lastId,
  );

  b.addCameraCue({
    triggerDominoId: z3BridgeLead.lastId,
    mode: 'fixed',
    position: [22, 5.5, -33],
    lookAt: [34, 1.0, -42],
    transitionSeconds: 1.2,
  });

  // Walk smoothly over the arch_bridge spanning the canal (-47 -> -37)
  const bridgeCross = addArchedBridgePath(
    b,
    z3BridgeLead.endPos,
    -37.0,
    1.12,
    (i, n) => studioGradientColor(i / n, [0xf3eee6, 0x7ea8c9, 0xf3eee6]),
    z3BridgeLead.lastId,
  );

  // South Canal Plaza: 4-lane Diamond Cross (x: +14..+52, z = -31) + Cobblestone serpentine (z: -24..-8)
  const z3ToDiamond = b.addConnectorCurve(
    bridgeCross.endPos,
    bridgeCross.endYaw,
    [52, 0, -31],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    bridgeCross.lastId,
  );

  const z3Diamond = b.addMultiLaneSection(
    z3ToDiamond.endPos,
    z3ToDiamond.endYaw,
    38,
    4,
    (u, lane) => (1 - Math.abs(2 * u - 1)) * [-4.8, -2.0, 2.0, 4.8][lane],
    (lane) => [0xf3eee6, 0xb8c0c8, 0x64748b, 0x3d4654][lane],
    z3ToDiamond.lastId,
  );

  b.addHappeningCandidate(z3Diamond.ids[Math.floor(z3Diamond.ids.length * 0.5)]);

  // Dense South European serpentine stepping South (x: +14..+52, z: -24..-8, 10 passes of 38m)
  const z3SouthLead = b.addConnectorCurve(
    z3Diamond.endPos,
    z3Diamond.endYaw,
    [14, 0, -24],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3Diamond.lastId,
  );
  const z3SouthLeg = b.addStraight(
    z3SouthLead.endPos,
    z3SouthLead.endYaw,
    38,
    (i, n) => studioGradientColor(i / n, EURO_PALETTE),
    z3SouthLead.lastId,
    { includeStart: false },
  );
  const z3SouthSerp = addSerpentineBlock(
    b,
    z3SouthLeg.endPos,
    z3SouthLeg.endYaw,
    10,
    38,
    0.78,
    -1,
    EURO_PALETTE,
    z3SouthLeg.lastId,
  );

  // Exit south of canal toward Zone 4 entry (+62, -34)
  const z3ToZ4 = b.addConnectorCurve(
    z3SouthSerp.endPos,
    z3SouthSerp.endYaw,
    [62 - DOMINO_STEP, 0, -34],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z3SouthSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 4: Rome Colosseum, Aqueduct & Parthenon (x: +62..+114, z: -82..+6)
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 ローマ・コロッセオ＆水道橋',
    '巨大水道橋の鉄球カラクリからコロッセオ闘技場の大連鎖へ',
  );

  const z4EntryId = b.addDomino([62, 0, -34], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z3ToZ4.lastId, z4EntryId);

  landmarks.push(
    {
      id: 'rome-aqueduct',
      type: 'aqueduct',
      position: [64.5, 0, -58],
      size: [2.8, 8.5, 38.0],
    },
    {
      id: 'rome-colosseum',
      type: 'colosseum',
      position: [92, 0, -34],
      scale: 1.0,
    },
    {
      id: 'greek-parthenon',
      type: 'parthenon',
      position: [103, 0, -68],
      scale: 0.9,
    },
  );

  // North-East Parthenon courtyard serpentine (x: +74..+93, z: -80..-52, 11 passes)
  const z4NorthLead = b.addConnectorCurve(
    [62, 0, -34],
    Math.PI / 2,
    [74, 0, -79],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4EntryId,
  );
  const z4NorthLeg = b.addStraight(
    z4NorthLead.endPos,
    z4NorthLead.endYaw,
    18,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4NorthLead.lastId,
    { includeStart: false },
  );
  const z4NorthSerp = addSerpentineBlock(
    b,
    z4NorthLeg.endPos,
    z4NorthLeg.endYaw,
    15,
    18,
    0.78,
    -1,
    ROME_PALETTE,
    z4NorthLeg.lastId,
  );

  // Align alongside Aqueduct at (69.5, 0, -54) heading +Z (yaw = 0) for Ball Run gimmick
  const z4BallLead = b.addConnectorCurve(
    z4NorthSerp.endPos,
    z4NorthSerp.endYaw,
    [69.5, 0, -54],
    0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4NorthSerp.lastId,
  );

  b.addCameraCue({
    triggerDominoId: z4BallLead.lastId,
    mode: 'fixed',
    position: [78, 6.8, -42],
    lookAt: [69.5, 1.4, -44],
    transitionSeconds: 1.3,
  });
  b.addCommentaryCue({
    triggerDominoId: z4BallLead.lastId,
    text: 'ローマ水道橋の麓で鉄球カラクリ発動！そのまま巨大コロッセオの門へ飛び込むぞ！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  const ballRun = b.addBallRunGimmick(
    z4BallLead.endPos,
    z4BallLead.lastId,
    'wh-ball-run',
    (i, n) => studioGradientColor(i / Math.max(1, n), ROME_PALETTE),
  );

  // Route north of Colosseum outer wall (z <= -51) then enter cleanly via -Z portal (92, 0, -50 -> -41)
  const colosseumU = b.addArc(
    ballRun.endPos,
    ballRun.endYaw,
    2.2,
    Math.PI,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    ballRun.lastId,
  );
  const colosseumNorthRun = b.addStraight(
    colosseumU.endPos,
    colosseumU.endYaw,
    15,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    colosseumU.lastId,
    { includeStart: false },
  );
  const colosseumEnter = b.addConnectorCurve(
    colosseumNorthRun.endPos,
    colosseumNorthRun.endYaw,
    [92, 0, -50],
    0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    colosseumNorthRun.lastId,
  );
  const colosseumEntryRun = b.addStraight(
    colosseumEnter.endPos,
    colosseumEnter.endYaw,
    9.0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    colosseumEnter.lastId,
    { includeStart: false },
  );

  b.addCameraCue({
    triggerDominoId: colosseumEntryRun.firstId,
    mode: 'overhead',
    position: [92, 26, -16],
    lookAt: [92, 1.5, -34],
    transitionSeconds: 1.4,
  });

  // 4 concentric arena arcs sweeping cleanly inside Colosseum innerRadius=8.5
  const arenaRing = b.addMultiLaneSection(
    colosseumEntryRun.endPos,
    0,
    14,
    4,
    (u, lane) => {
      const arc = Math.sin(Math.PI * u);
      const r = [-6.4, -3.6, 3.6, 6.4][lane];
      return r * arc;
    },
    (lane) => ROME_PALETTE[lane],
    colosseumEntryRun.lastId,
  );

  // Exit straight out of +Z portal well past outerRadius=13.5 (to z=-16) before turning west
  const colosseumExitRun = b.addStraight(
    arenaRing.endPos,
    0,
    11.0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    arenaRing.lastId,
    { includeStart: false },
  );

  // South Rome plaza serpentine (x: +68..+110, z: -14..+5, 11 horizontal passes)
  const z4SouthLead = b.addConnectorCurve(
    colosseumExitRun.endPos,
    colosseumExitRun.endYaw,
    [70, 0, -14],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    colosseumExitRun.lastId,
  );
  const z4SouthTurn = b.addArc(
    z4SouthLead.endPos,
    z4SouthLead.endYaw,
    1.2,
    Math.PI,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4SouthLead.lastId,
  );
  const z4SouthLeg = b.addStraight(
    z4SouthTurn.endPos,
    z4SouthTurn.endYaw,
    38,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4SouthTurn.lastId,
    { includeStart: false },
  );
  const z4SouthSerp = addSerpentineBlock(
    b,
    z4SouthLeg.endPos,
    z4SouthLeg.endYaw,
    11,
    38,
    0.78,
    -1,
    ROME_PALETTE,
    z4SouthLeg.lastId,
  );

  const z4ToZ5 = b.addConnectorCurve(
    z4SouthSerp.endPos,
    z4SouthSerp.endYaw,
    [108, 0, 10 - DOMINO_STEP],
    0,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z4SouthSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 5: Paris Arc de Triomphe & Eiffel Tower (x: +56..+114, z: +10..+90)
  // =========================================================================
  b.beginZone(
    'zone-5',
    5,
    '第5関門 パリ・凱旋門＆エッフェル塔',
    '8連シャンゼリゼ通りが凱旋門を貫通し、エッフェル塔直下を疾走',
  );

  const z5EntryId = b.addDomino([108, 0, 10], 0, 0xd4a44c, { isSpecial: true });
  b.link(z4ToZ5.lastId, z5EntryId);

  landmarks.push(
    {
      id: 'paris-arc',
      type: 'arc_de_triomphe',
      position: [84, 0, 32],
      scale: 1.05,
    },
    {
      id: 'paris-eiffel',
      type: 'eiffel_tower',
      position: [84, 0, 61],
      scale: 1.0,
    },
    { id: 'paris-house-w1', type: 'euro_townhouse', position: [74, 0, 22], color: 0xf1ebe0 },
    { id: 'paris-house-w2', type: 'euro_townhouse', position: [74, 0, 44], color: 0xe8e0d0 },
    { id: 'paris-house-e1', type: 'euro_townhouse', position: [94, 0, 22], color: 0xe8e0d0 },
    { id: 'paris-house-e2', type: 'euro_townhouse', position: [94, 0, 44], color: 0xf1ebe0 },
  );

  // East Parisian Promenade Serpentine (x: +99..+112, z: +12..+84, 8 passes)
  const z5EastLeg = b.addStraight(
    [108, 0, 10],
    0,
    70,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z5EntryId,
    { includeStart: false },
  );
  const z5EastSerp = addSerpentineBlock(
    b,
    z5EastLeg.endPos,
    z5EastLeg.endYaw,
    7,
    70,
    0.78,
    -1,
    PARIS_PALETTE,
    z5EastLeg.lastId,
  );

  // Align onto Champs-Élysées avenue at (84, 0, 14) heading +Z (yaw = 0)
  const champsLead = b.addConnectorCurve(
    z5EastSerp.endPos,
    z5EastSerp.endYaw,
    [84, 0, 14],
    0,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z5EastSerp.lastId,
  );

  b.addCameraCue({
    triggerDominoId: champsLead.lastId,
    mode: 'fixed',
    position: [72, 12.5, 16],
    lookAt: [84, 3.5, 42],
    transitionSeconds: 1.5,
  });
  b.addCommentaryCue({
    triggerDominoId: champsLead.lastId,
    text: '第5関門・パリ！8連シャンゼリゼが凱旋門を貫き、エッフェル塔直下へ突入します！！',
    emphasis: 'highlight',
    durationMs: 4400,
  });

  // 8-lane Champs-Élysées ribbon passing cleanly inside Arc de Triomphe (clearWidth = 8.4)
  const champs8 = b.addMultiLaneSection(
    champsLead.endPos,
    0,
    36,
    8,
    (u, lane) => (lane - 3.5) * 0.85 + 0.2 * Math.sin(u * Math.PI * 2),
    (lane) => hslToHex(210 + lane * 4, 0.22, 0.48 + (lane / 7) * 0.36),
    champsLead.lastId,
  );

  // 4-lane Eiffel Crossing passing cleanly between Eiffel's 4 legs (clearWidth >= 9.0)
  const eiffel4 = b.addMultiLaneSection(
    champs8.endPos,
    0,
    22,
    4,
    (u, lane) => (lane - 1.5) * 1.9 + 0.25 * Math.sin(u * Math.PI * 2),
    (lane) => PARIS_PALETTE[lane],
    champs8.lastId,
  );

  b.addHappeningCandidate(eiffel4.ids[Math.floor(eiffel4.ids.length * 0.5)]);

  // Seesaw gimmick right past Eiffel Tower (84, 0, 72 -> 82)
  const z5Seesaw = b.addSeesawGimmick(
    eiffel4.endPos,
    eiffel4.lastId,
    'wh-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), PARIS_PALETTE),
  );

  // West Parisian Garden Serpentine (x: +58..+70, z: +14..+84, 8 passes)
  const z5WestLead = b.addConnectorCurve(
    z5Seesaw.endPos,
    z5Seesaw.endYaw,
    [68, 0, 84],
    Math.PI,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z5Seesaw.lastId,
  );
  const z5WestLeg = b.addStraight(
    z5WestLead.endPos,
    z5WestLead.endYaw,
    68,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z5WestLead.lastId,
    { includeStart: false },
  );
  const z5WestSerp = addSerpentineBlock(
    b,
    z5WestLeg.endPos,
    z5WestLeg.endYaw,
    7,
    68,
    0.78,
    1,
    PARIS_PALETTE,
    z5WestLeg.lastId,
  );

  const z5ExitArc = b.addArc(
    z5WestSerp.endPos,
    z5WestSerp.endYaw,
    1.8,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PARIS_PALETTE),
    z5WestSerp.lastId,
  );
  const z5ToZ6 = b.addConnectorCurve(
    z5ExitArc.endPos,
    z5ExitArc.endYaw,
    [52 + DOMINO_STEP, 0, 74],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z5ExitArc.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 6: Giza Pyramids & Twin Obelisks (x: +6..+52, z: +10..+90)
  // =========================================================================
  b.beginZone(
    'zone-6',
    6,
    '第6関門 ギザのピラミッド＆参道',
    '双子のオベリスクを抜け、三大ピラミッドを囲む砂漠の大幾何学列',
  );

  const z6EntryId = b.addDomino([52, 0, 74], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z5ToZ6.lastId, z6EntryId);

  landmarks.push(
    { id: 'giza-pyramid-great', type: 'pyramid', position: [29, 0, 33], scale: 1.05 },
    { id: 'giza-pyramid-mid', type: 'pyramid', position: [17, 0, 56], scale: 0.82 },
    { id: 'giza-pyramid-small', type: 'pyramid', position: [42, 0, 53], scale: 0.65 },
    { id: 'giza-obelisk-1', type: 'obelisk', position: [46, 0, 68], scale: 1.0 },
    { id: 'giza-obelisk-2', type: 'obelisk', position: [46, 0, 80], scale: 1.0 },
  );

  b.addCameraCue({
    triggerDominoId: z6EntryId,
    mode: 'overhead',
    position: [29, 32, 92],
    lookAt: [29, 2.0, 52],
    transitionSeconds: 1.6,
  });
  b.addCommentaryCue({
    triggerDominoId: z6EntryId,
    text: '第6関門・ギザのピラミッド！双子のオベリスクの間を幾何学ウェーブが駆け抜けます！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  // 4-lane Diamond/Chevron Ceremonial Avenue between the Obelisks (x: +52 -> +8, z = 74)
  const obeliskDiamond = b.addMultiLaneSection(
    [52, 0, 74],
    -Math.PI / 2,
    42,
    4,
    (u, lane) => (1 - Math.abs(2 * u - 1)) * [-4.5, -1.8, 1.8, 4.5][lane],
    (lane) => GIZA_PALETTE[lane],
    z6EntryId,
  );

  // South Desert Serpentine (x: +10..+48, z: +81..+89, 5 passes of 38m)
  const z6SouthLead = b.addConnectorCurve(
    obeliskDiamond.endPos,
    obeliskDiamond.endYaw,
    [10, 0, 82],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    obeliskDiamond.lastId,
  );
  const z6SouthLeg = b.addStraight(
    z6SouthLead.endPos,
    z6SouthLead.endYaw,
    38,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6SouthLead.lastId,
    { includeStart: false },
  );
  const z6SouthSerp = addSerpentineBlock(
    b,
    z6SouthLeg.endPos,
    z6SouthLeg.endYaw,
    4,
    38,
    0.78,
    -1,
    GIZA_PALETTE,
    z6SouthLeg.lastId,
  );

  // East desert avenue along x = +50.5 past Small Pyramid -> North desert serpentine (z: +11..+18)
  const z6EastTurn = b.addArc(
    z6SouthSerp.endPos,
    z6SouthSerp.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6SouthSerp.lastId,
  );
  const z6EastRun = b.addStraight(
    z6EastTurn.endPos,
    z6EastTurn.endYaw,
    60,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6EastTurn.lastId,
    { includeStart: false },
  );
  const z6NorthLead = b.addConnectorCurve(
    z6EastRun.endPos,
    z6EastRun.endYaw,
    [49, 0, 19],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6EastRun.lastId,
  );
  const z6NorthLeg = b.addStraight(
    z6NorthLead.endPos,
    z6NorthLead.endYaw,
    42,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6NorthLead.lastId,
    { includeStart: false },
  );
  const z6NorthSerp = addSerpentineBlock(
    b,
    z6NorthLeg.endPos,
    z6NorthLeg.endYaw,
    5,
    42,
    0.78,
    -1,
    GIZA_PALETTE,
    z6NorthLeg.lastId,
  );

  // West Pyramids Serpentine (x: +2.2..+8.5, z: +20..+44, 4 passes of 24m)
  const z6WestLead = b.addConnectorCurve(
    z6NorthSerp.endPos,
    z6NorthSerp.endYaw,
    [8.5, 0, 21],
    0,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6NorthSerp.lastId,
  );
  const z6WestLeg = b.addStraight(
    z6WestLead.endPos,
    z6WestLead.endYaw,
    24,
    (i, n) => studioGradientColor(i / n, GIZA_PALETTE),
    z6WestLead.lastId,
    { includeStart: false },
  );
  const z6WestSerp = addSerpentineBlock(
    b,
    z6WestLeg.endPos,
    z6WestLeg.endYaw,
    4,
    24,
    0.78,
    -1,
    GIZA_PALETTE,
    z6WestLeg.lastId,
  );

  b.addHappeningCandidate(z6WestSerp.ids[Math.floor(z6WestSerp.ids.length * 0.5)]);

  const z6ToZ7 = b.addConnectorCurve(
    z6WestSerp.endPos,
    z6WestSerp.endYaw,
    [2 + DOMINO_STEP, 0, 36],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    z6WestSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 7: Taj Mahal, Great Wall Gate & 14-Turn Grand Spiral (x: -52..+2, z: +10..+90)
  // =========================================================================
  b.beginZone(
    'zone-7',
    7,
    '第7関門 タージマハル＆世界大渦巻',
    '白亜の霊廟と万里の長城門から、圧巻の14重グランドスパイラル＆タワー崩壊へ',
  );

  const z7EntryId = b.addDomino([2, 0, 36], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z6ToZ7.lastId, z7EntryId);

  landmarks.push(
    { id: 'india-taj-mahal', type: 'taj_mahal', position: [-26, 0, 22], scale: 0.95 },
    { id: 'china-great-wall', type: 'great_wall_tower', position: [-7, 0, 47], scale: 1.0 },
  );

  b.addCameraCue({
    triggerDominoId: z7EntryId,
    mode: 'overhead',
    position: [-25, 28, 56],
    lookAt: [-25, 2.0, 26],
    transitionSeconds: 1.6,
  });
  b.addCommentaryCue({
    triggerDominoId: z7EntryId,
    text: '第7関門・タージマハル！美しい対称レーンから万里の長城門を抜け、巨大渦巻きへ！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  // Symmetrical 4-lane reflecting-pool ribbon in front of Taj Mahal (x: +2 -> -46, z = 36)
  const tajPool = b.addMultiLaneSection(
    [2, 0, 36],
    -Math.PI / 2,
    46,
    4,
    (u, lane) => [-3.6, -1.2, 1.2, 3.6][lane] + 0.5 * Math.sin(u * Math.PI * 3),
    (lane) => TAJ_SPIRAL_PALETTE[lane],
    z7EntryId,
  );

  // North Taj wing serpentine (x: -50..-37, z: +11..+30, 7 passes ending at north-west corner)
  const z7NorthLead = b.addConnectorCurve(
    tajPool.endPos,
    tajPool.endYaw,
    [-49, 0, 30],
    Math.PI,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    tajPool.lastId,
  );
  const z7NorthLeg = b.addStraight(
    z7NorthLead.endPos,
    z7NorthLead.endYaw,
    18,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    z7NorthLead.lastId,
    { includeStart: false },
  );
  const z7NorthSerp = addSerpentineBlock(
    b,
    z7NorthLeg.endPos,
    z7NorthLeg.endYaw,
    6,
    18,
    0.78,
    -1,
    TAJ_SPIRAL_PALETTE,
    z7NorthLeg.lastId,
  );

  // Route cleanly north of Taj Mahal (-26, 22) along z=11 to East wing (-10.5, 11) -> straight down x=-7 into Great Wall gate
  const tajNorthRun = b.addConnectorCurve(
    z7NorthSerp.endPos,
    z7NorthSerp.endYaw,
    [-10.5, 0, 11],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    z7NorthSerp.lastId,
  );
  const tajEastDescent = b.addArc(
    tajNorthRun.endPos,
    tajNorthRun.endYaw,
    3.5,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    tajNorthRun.lastId,
  );
  const wallLead = b.addStraight(
    tajEastDescent.endPos,
    0,
    26.5,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    tajEastDescent.lastId,
    { includeStart: false },
  );
  const wallPass = b.addStraight(
    wallLead.endPos,
    0,
    12,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    wallLead.lastId,
    { includeStart: false },
  );

  // Connect cleanly into 14-turn Grand Spiral centered at (-26, 0, 68), outer rim at (-9, 0, 68)
  const spiralCenter: Vec3 = [-26, 0, 68];
  const spiralLead = b.addConnectorCurve(
    wallPass.endPos,
    wallPass.endYaw,
    [-9, 0, 68 + DOMINO_STEP],
    Math.PI,
    (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
    wallPass.lastId,
  );

  b.addCameraCue({
    triggerDominoId: spiralLead.lastId,
    mode: 'overhead',
    position: [-26, 30, 84],
    lookAt: spiralCenter,
    transitionSeconds: 1.6,
  });

  const grandSpiral = b.addSpiralAndTower(
    spiralCenter,
    {
      outerRadius: 17.0,
      innerRadius: 2.5,
      turns: 14,
      startAngle: 0,
      clockwise: false,
      gimmickId: 'wh-tower-collapse',
      colorFn: (i, n) => studioGradientColor(i / n, TAJ_SPIRAL_PALETTE),
      towerLayers: 12,
      towerRadius: 1.05,
    },
    spiralLead.lastId,
  );

  b.addHappeningCandidate(grandSpiral.ids[Math.floor(grandSpiral.ids.length * 0.4)]);

  const slowTriggerId = grandSpiral.ids[Math.max(0, grandSpiral.ids.length - 16)];
  b.addCameraCue({
    triggerDominoId: slowTriggerId,
    mode: 'dramatic_slow',
    position: [-35, 5.2, 78],
    lookAt: [-26, 1.8, 68],
    transitionSeconds: 0.7,
    slowMotionScale: 0.28,
    slowMotionDurationSec: 3.8,
  });
  b.addCommentaryCue({
    triggerDominoId: slowTriggerId,
    text: '14重の大渦巻きが中央タワーに激突！！72ブロック大崩壊をスローモーションで！！',
    emphasis: 'alert',
    durationMs: 4200,
  });

  const z7ToZ8 = b.addConnectorCurve(
    grandSpiral.endPos,
    grandSpiral.endYaw,
    [-56 + DOMINO_STEP, 0, 82],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    grandSpiral.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 8: Tokyo Tower Skyline & 4,200-Domino World-Japan Mural (x: -114..-56, z: +10..+92)
  // =========================================================================
  b.beginZone(
    'zone-8',
    8,
    '第8関門 東京＆富士山グランド壁画',
    '東京タワー直下の12連大通りから、4,200枚の世界＆日本パノラマ壁画へ',
  );

  const z8EntryId = b.addDomino([-56, 0, 82], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z7ToZ8.lastId, z8EntryId);

  landmarks.push(
    { id: 'tokyo-tower', type: 'tokyo_tower', position: [-84, 0, 64], scale: 1.05 },
    { id: 'tokyo-bldg-w1', type: 'tokyo_building', position: [-102, 0, 58], size: [7.5, 22, 7.5], color: 0x475569 },
    { id: 'tokyo-bldg-w2', type: 'tokyo_building', position: [-104, 0, 74], size: [7.0, 17, 7.0], color: 0x64748b },
    { id: 'tokyo-bldg-e1', type: 'tokyo_building', position: [-66, 0, 58], size: [7.5, 20, 7.5], color: 0x526071 },
    { id: 'tokyo-bldg-e2', type: 'tokyo_building', position: [-64, 0, 74], size: [7.0, 15, 7.0], color: 0x738294 },
  );

  // Align onto 12-lane Tokyo celebratory boulevard at (-84, 0, 86) heading -Z (Math.PI)
  const tokyoLead = b.addConnectorCurve(
    [-56, 0, 82],
    -Math.PI / 2,
    [-84, 0, 86],
    Math.PI,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    z8EntryId,
  );

  b.addCameraCue({
    triggerDominoId: tokyoLead.lastId,
    mode: 'fixed',
    position: [-71, 14, 91],
    lookAt: [-84, 5.5, 62],
    transitionSeconds: 1.5,
  });
  b.addCommentaryCue({
    triggerDominoId: tokyoLead.lastId,
    text: 'ついに最終第8関門・東京！東京タワー直下の12連大通りから4,200枚のグランド壁画へ！！',
    emphasis: 'highlight',
    durationMs: 4600,
  });

  // 12-lane boulevard passing cleanly under Tokyo Tower (clearWidth >= 7.35, 12 lanes fit inside ±2.75!)
  const tokyo12 = b.addMultiLaneSection(
    tokyoLead.endPos,
    Math.PI,
    42,
    12,
    (u, lane) => (lane - 5.5) * 0.48 + 0.12 * Math.sin(u * Math.PI * 2),
    (lane) => hslToHex(205 + lane * 2, 0.26, 0.44 + (lane / 11) * 0.4),
    tokyoLead.lastId,
  );

  const muralCenter: Vec3 = [-84, 0, 26];
  const muralLead = getMuralEntryLead(muralCenter, WORLD_JAPAN_MURAL, 42);
  const toMural = b.addConnectorCurve(
    tokyo12.endPos,
    tokyo12.endYaw,
    muralLead.pos,
    muralLead.yaw,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    tokyo12.lastId,
  );

  const mural = b.addMural(muralCenter, WORLD_JAPAN_MURAL, toMural.lastId, {
    entryCol: 42,
    confettiGimmickId: 'wh-confetti-finale',
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [-84, 42, 54],
    lookAt: muralCenter,
    transitionSeconds: 2.2,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: '4,200枚のパノラマ壁画が波打つ！！富士山と世界の名所が今、ひとつに完成するーー！！',
    emphasis: 'highlight',
    durationMs: 5000,
  });

  const confetti = b.gimmicks.find((g) => g.id === 'wh-confetti-finale');
  if (confetti) {
    b.addCommentaryCue({
      triggerDominoId: confetti.triggerDominoId,
      text: '完全制覇！！2万枚超『世界遺産＆日本名所ツアー』グランドフィナーレだーー！！',
      emphasis: 'highlight',
      durationMs: 6500,
    });
  }

  b.endZone();

  return {
    id: 'world-heritage',
    title: '世界遺産＆日本名所ツアー',
    subtitle: '全8関門・24,000枚規模の世界一周グランドスペシャル',
    description:
      '京都の千本鳥居と五重塔、姫路城、欧州の運河＆時計塔、ローマのコロッセオ＆水道橋、パリの凱旋門＆エッフェル塔、ギザのピラミッド、タージマハル＆14重渦巻き、そして東京タワーから4,200枚の富士山パノラマ壁画へ至る超大作コース。',
    estimatedDurationSec: 360,
    totalDominoes: b.dominoes.length,
    bounds: b.computeBounds(),
    zones: b.zones,
    dominoes: b.dominoes,
    props: b.props,
    landmarks,
    cameraCues: b.cameraCues,
    commentaryCues: b.commentaryCues,
    gimmicks: b.gimmicks,
    happeningCandidateIds: b.happeningCandidateIds,
  };
}
