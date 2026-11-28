import type { CollapseMechanism, CourseDefinition, MonumentShape } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  hslToHex,
  paletteColor,
  studioGradientColor,
  type Vec3,
} from '../generators/segments';
import { WORLD_JAPAN_MURAL } from '../murals/muralData';

const KYOTO_PALETTE = [0xf4efe6, 0xe5d9c5, 0xb5483d, 0x7c5c44] as const;
const PAGODA_PALETTE = [0x7c5c44, 0xf4efe6, 0x363e4a, 0xd4a44c] as const;
const CASTLE_PALETTE = [0xf4efe6, 0xd8c3a5, 0x5c728a, 0x363e4a] as const;
const PYRAMID_PALETTE = [0xe6c88a, 0xd6c19e, 0xc4a474, 0x8c7355] as const;
const ROME_PALETTE = [0xe8e0d0, 0xd6c19e, 0xc28672, 0x7c5c44] as const;
const ARC_PALETTE = [0xe8e0d0, 0xd6cbb8, 0x5c728a, 0xc98484] as const;
const EIFFEL_PALETTE = [0x4e5866, 0x687485, 0xd8c3a5, 0xf4efe6] as const;
const TOKYO_PALETTE = [0xf4efe6, 0xb84a3e, 0x5c728a, 0x363e4a] as const;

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

interface MonumentSectionConfig {
  gimmickId: string;
  shape: MonumentShape;
  collapseMechanism: CollapseMechanism;
  origin: Vec3;
  directionYaw: number;
  padSize: number;
  monumentHeight: number;
  palette: readonly number[];
  commentaryImpact: string;
  slowMo?: { scale: number; durationSec: number };
  cameraSideSign?: 1 | -1;
}

/**
 * Places a collapsible 3D domino monument centered at `origin` (y=0),
 * with an 8m clear approach terminating at `triggerDominoId = origin - forward * 9.0`,
 * a subtle dark-slate plinth pad under y=0, heroic elevated 3/4 camera cue ~40 dominoes prior,
 * `targetDominoId = origin + forward * 9.0`, and an outgoing chase camera cue.
 */
function addMonumentCollapseSection(
  b: CourseBuilder,
  cfg: MonumentSectionConfig,
  approachStartIds: number[],
  prevId: number,
): { endPos: Vec3; endYaw: number; lastId: number; targetId: number; ids: number[] } {
  const fx = Math.sin(cfg.directionYaw);
  const fz = Math.cos(cfg.directionYaw);
  const rx = Math.cos(cfg.directionYaw);
  const rz = -Math.sin(cfg.directionYaw);

  // Subtle raised floor plinth pad (bottom at y=0, top at y=0.03) to avoid coplanar Z-fighting
  b.props.push({
    id: `pad-${cfg.gimmickId}`,
    type: 'podium',
    position: [cfg.origin[0], 0.015, cfg.origin[2]],
    size: [cfg.padSize, 0.03, cfg.padSize],
    color: 0x363e4a,
  });

  // Approach from (origin - forward * 15.76) up to triggerDominoId at (origin - forward * 9.0)
  const approachStartPos: Vec3 = [cfg.origin[0] - fx * 15.76, 0, cfg.origin[2] - fz * 15.76];
  const triggerPos: Vec3 = [cfg.origin[0] - fx * 9.0, 0, cfg.origin[2] - fz * 9.0];

  const preApproach = b.addConnectorCurve(
    b.dominoes[prevId].position as Vec3,
    b.dominoes[prevId].yaw,
    approachStartPos,
    cfg.directionYaw,
    (i, n) => studioGradientColor(i / n, cfg.palette),
    prevId,
  );

  // Straight 6.24m (12 * 0.52) run ending 0.52m before triggerPos (9.0m before monument center)
  const approachRun = b.addStraight(
    preApproach.endPos,
    cfg.directionYaw,
    6.24,
    (i, n) => studioGradientColor(i / n, cfg.palette),
    preApproach.lastId,
    { includeStart: false },
  );

  const triggerId = b.addDomino(triggerPos, cfg.directionYaw, 0xd4a44c, {
    isSpecial: true,
    triggerGimmickId: cfg.gimmickId,
  });
  b.link(approachRun.lastId, triggerId);

  // Place camera cue ~38-45 dominoes before impact
  const candidatePool = [...approachStartIds, ...preApproach.ids, ...approachRun.ids];
  const cueIdx = Math.max(0, candidatePool.length - 40);
  const cueDominoId = candidatePool[cueIdx] ?? approachRun.firstId;

  const side = cfg.cameraSideSign ?? 1;
  const camBack = 15.0;
  const camSide = 16.0 * side;
  const camHeight = Math.max(9.5, Math.min(15.5, 7.5 + cfg.monumentHeight * 0.38));
  const camPos: Vec3 = [
    cfg.origin[0] - fx * camBack + rx * camSide,
    camHeight,
    cfg.origin[2] - fz * camBack + rz * camSide,
  ];
  // Frame midpoint between mechanism (origin - forward * 4.0) and monument center (origin)
  const lookTarget: Vec3 = [
    cfg.origin[0] - fx * 2.0,
    Math.max(2.0, cfg.monumentHeight * 0.28),
    cfg.origin[2] - fz * 2.0,
  ];

  b.addCameraCue({
    triggerDominoId: cueDominoId,
    mode: cfg.slowMo ? 'dramatic_slow' : 'fixed',
    position: camPos,
    lookAt: lookTarget,
    transitionSeconds: 1.5,
    ...(cfg.slowMo
      ? {
          slowMotionScale: cfg.slowMo.scale,
          slowMotionDurationSec: cfg.slowMo.durationSec,
        }
      : {}),
  });

  b.addCommentaryCue({
    triggerDominoId: cueDominoId,
    text: cfg.commentaryImpact,
    emphasis: cfg.slowMo ? 'alert' : 'highlight',
    durationMs: 4400,
  });

  // Target domino at origin + forward * 9.0 continuing along directionYaw
  const targetPos: Vec3 = [cfg.origin[0] + fx * 9.0, 0, cfg.origin[2] + fz * 9.0];
  const targetId = b.addDomino(targetPos, cfg.directionYaw, 0xd4a44c, { isSpecial: true });

  b.gimmicks.push({
    id: cfg.gimmickId,
    type: 'tower_collapse',
    triggerDominoId: triggerId,
    targetDominoId: targetId,
    origin: [...cfg.origin] as Vec3,
    directionYaw: cfg.directionYaw,
    monumentShape: cfg.shape,
    monumentScale: 1.0,
    collapseMechanism: cfg.collapseMechanism,
  });

  // Short outgoing domino run starting from targetId
  const outRun = b.addStraight(
    targetPos,
    cfg.directionYaw,
    5.5,
    (i, n) => studioGradientColor(i / n, cfg.palette),
    targetId,
    { includeStart: false },
  );

  // Smooth chase resume right after targetId
  const chaseCueId = outRun.ids[Math.min(3, outRun.ids.length - 1)] ?? targetId;
  b.addCameraCue({
    triggerDominoId: chaseCueId,
    mode: 'chase',
    offset: [-6.5, 9.0, -10.5],
    lookAtOffset: [0, 0.5, 1.5],
    transitionSeconds: 1.4,
  });

  return {
    endPos: outRun.endPos,
    endYaw: outRun.endYaw,
    lastId: outRun.lastId,
    targetId,
    ids: [...preApproach.ids, ...approachRun.ids, triggerId, targetId, ...outRun.ids],
  };
}

function addChaseResumeCue(b: CourseBuilder, triggerDominoId: number): void {
  b.addCameraCue({
    triggerDominoId,
    mode: 'chase',
    offset: [-6.5, 9.0, -10.5],
    lookAtOffset: [0, 0.5, 1.5],
    transitionSeconds: 1.3,
  });
}

export function buildDominoMonumentsCourse(): CourseDefinition {
  const b = new CourseBuilder(20261208);

  // =========================================================================
  // ZONE 1: Kyoto Great Torii Collapse (Sector 1: x in [-94, -52], z in [-70, -4])
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 京都・大鳥居 大崩壊',
    '真鍮の1枚目から朱塗りの巨大ドミノ鳥居が豪快に崩れ落ちる！',
  );

  const z1Hero = b.addStraight(
    [-90, 0, -68],
    0,
    8,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-5.5, 6.5, -8.5],
    lookAtOffset: [0, 0.5, 2.0],
    transitionSeconds: 1.4,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: '開幕『ドミノ建築・世界遺産大崩壊』！全ての巨大建造物が木製ドミノで組まれています！！',
    emphasis: 'highlight',
    durationMs: 4400,
  });

  // Pitagora Switch 1: Musical Xylophone Marble Run right on the opening Kyoto runway
  const z1Xylophone = b.addXylophoneRunGimmick(
    z1Hero.endPos,
    z1Hero.lastId,
    'pitagora-z1-xylophone',
    (i, n) => studioGradientColor(i / Math.max(1, n), KYOTO_PALETTE),
    0,
    'ドレミ♪',
  );
  b.addCameraCue({
    triggerDominoId: z1Hero.lastId,
    mode: 'fixed',
    position: [-97.5, 5.2, -50],
    lookAt: [-90, 1.0, -50.5],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: z1Hero.lastId,
    text: 'ピタゴラ木琴ラン発動！鉄球が音階を奏でながら駆け下りて旗が上がるーー！！',
    emphasis: 'highlight',
    durationMs: 3600,
  });
  addChaseResumeCue(b, z1Xylophone.lastId);

  // 3D Twin-Crest Wave Hill after Xylophone Run
  const z1WaveHill = b.addWaveHill(
    z1Xylophone.endPos,
    z1Xylophone.endYaw,
    {
      length: 12,
      peakHeight: 1.9,
      cycles: 2,
      colorFn: (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    },
    z1Xylophone.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z1Xylophone.lastId,
    mode: 'fixed',
    position: [-97.5, 5.0, -35],
    lookAt: [-90, 1.1, -35],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z1WaveHill.lastId);

  const z1Turn = b.addArc(
    z1WaveHill.endPos,
    z1WaveHill.endYaw,
    1.5,
    Math.PI,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1WaveHill.lastId,
  );
  const z1Leg2 = b.addStraight(
    z1Turn.endPos,
    z1Turn.endYaw,
    37,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1Turn.lastId,
    { includeStart: false },
  );
  const z1Serp = addSerpentineBlock(
    b,
    z1Leg2.endPos,
    z1Leg2.endYaw,
    6,
    22,
    0.78,
    -1,
    KYOTO_PALETTE,
    z1Leg2.lastId,
  );
  const z1TurnEast = b.addArc(
    z1Serp.endPos,
    z1Serp.endYaw,
    1.8,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1Serp.lastId,
  );
  const z1EastStraight = b.addStraight(
    z1TurnEast.endPos,
    z1TurnEast.endYaw,
    2.0,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1TurnEast.lastId,
    { includeStart: false },
  );
  const z1TurnSouth = b.addArc(
    z1EastStraight.endPos,
    z1EastStraight.endYaw,
    1.84,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, KYOTO_PALETTE),
    z1EastStraight.lastId,
  );

  // Seesaw launch before Kyoto Great Torii
  const z1Seesaw = b.addSeesawGimmick(
    z1TurnSouth.endPos,
    z1TurnSouth.lastId,
    'monuments-z1-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), KYOTO_PALETTE),
    0,
  );
  b.addCameraCue({
    triggerDominoId: z1TurnSouth.lastId,
    mode: 'fixed',
    position: [-78.5, 3.6, -61],
    lookAt: [-72, 0.5, -62.5],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z1Seesaw.lastId);

  const z1Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-torii',
      shape: 'torii_monument',
      collapseMechanism: 'button_hammer',
      origin: [-72, 0, -24],
      directionYaw: 0,
      padSize: 11,
      monumentHeight: 8.5,
      palette: KYOTO_PALETTE,
      commentaryImpact: '第1の標的・京都の大鳥居！足元を打ち抜かれ、朱色の柱が崩壊するーー！！',
    },
    z1Seesaw.ids,
    z1Seesaw.lastId,
  );

  const z1ToZ2 = b.addConnectorCurve(
    z1Monument.endPos,
    z1Monument.endYaw,
    [-46, 0, -36 + DOMINO_STEP],
    Math.PI,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z1Monument.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 2: Kyoto 5-Story Pagoda Collapse (Sector 2: x in [-46, -2], z in [-70, -4])
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 京都・五重塔 大崩壊',
    '4連参道が収束し、高さ12.5mの五重塔が下層から雪崩を打って崩れる！',
  );

  const z2EntryId = b.addDomino([-46, 0, -36], Math.PI, 0xd4a44c, { isSpecial: true });
  b.link(z1ToZ2.lastId, z2EntryId);

  // North courtyard 3D Figure-8 Crossover Bridge (lower x=-44..-29, z=-58; bridge crosses south over z=-58)
  const z2LeadNorthRun = b.addStraight(
    [-46, 0, -36],
    Math.PI,
    20,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2EntryId,
    { includeStart: false },
  );
  const z2LeadTurnEast = b.addArc(
    z2LeadNorthRun.endPos,
    z2LeadNorthRun.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2LeadNorthRun.lastId,
  );
  const z2Crossover = b.addCrossoverBridge(
    z2LeadTurnEast.endPos,
    z2LeadTurnEast.endYaw,
    {
      bridgeHeight: 2.0,
      side: 1,
      colorFn: (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    },
    z2LeadTurnEast.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z2LeadTurnEast.lastId,
    mode: 'fixed',
    position: [-47, 8.5, -51],
    lookAt: [-36.5, 1.4, -58],
    transitionSeconds: 1.3,
  });
  b.addCommentaryCue({
    triggerDominoId: z2LeadTurnEast.lastId,
    text: '立体8の字オーバーパス！下の列をくぐり抜け、高架橋の上から交差します！',
    emphasis: 'normal',
    durationMs: 3600,
  });
  addChaseResumeCue(b, z2Crossover.lastId);

  // Route around west to (-42.5, 0, -36) facing +X into Pagoda approach
  const z2XoverTurnWest = b.addArc(
    z2Crossover.endPos,
    z2Crossover.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2Crossover.lastId,
  );
  const z2XoverWestRun = b.addStraight(
    z2XoverTurnWest.endPos,
    z2XoverTurnWest.endYaw,
    4.0,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2XoverTurnWest.lastId,
    { includeStart: false },
  );
  const z2XoverTurnSouth = b.addArc(
    z2XoverWestRun.endPos,
    z2XoverWestRun.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2XoverWestRun.lastId,
  );
  const z2XoverSouthRun = b.addStraight(
    z2XoverTurnSouth.endPos,
    z2XoverTurnSouth.endYaw,
    5.5,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2XoverTurnSouth.lastId,
    { includeStart: false },
  );
  const z2Wrap = b.addArc(
    z2XoverSouthRun.endPos,
    z2XoverSouthRun.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2XoverSouthRun.lastId,
  );

  const z2Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-pagoda',
      shape: 'pagoda_monument',
      collapseMechanism: 'spring_piston',
      origin: [-24, 0, -36],
      directionYaw: Math.PI / 2,
      padSize: 11,
      monumentHeight: 12.5,
      palette: PAGODA_PALETTE,
      commentaryImpact: '第2の標的・五重塔！300枚超の木組み五重塔が根元から崩落するーー！！',
      cameraSideSign: -1,
    },
    [...z2Crossover.ids, ...z2Wrap.ids],
    z2Wrap.lastId,
  );

  b.addHappeningCandidate(z2Crossover.ids[Math.floor(z2Crossover.ids.length * 0.65)]);

  // South courtyard 6-lane 3D Terraced La Ola Speedwall at z=-12
  const z2SouthReturn = b.addConnectorCurve(
    z2Monument.endPos,
    z2Monument.endYaw,
    [-45, 0, -22],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2Monument.lastId,
  );
  const z2SouthDrop = b.addArc(
    z2SouthReturn.endPos,
    z2SouthReturn.endYaw,
    2.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2SouthReturn.lastId,
  );
  const z2SouthLead = b.addConnectorCurve(
    z2SouthDrop.endPos,
    z2SouthDrop.endYaw,
    [-42, 0, -12],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PAGODA_PALETTE),
    z2SouthDrop.lastId,
  );
  // Pitagora Switch 2: 5-Sphere Newton's Cradle Pendulum Relay into SpeedWaveWall
  const z2Pendulum = b.addPendulumRelayGimmick(
    z2SouthLead.endPos,
    z2SouthLead.lastId,
    'pitagora-z2-pendulum',
    (i, n) => studioGradientColor(i / Math.max(1, n), PAGODA_PALETTE),
    Math.PI / 2,
    'ピタ！',
  );
  b.addCameraCue({
    triggerDominoId: z2SouthLead.lastId,
    mode: 'fixed',
    position: [-38, 4.4, -5.5],
    lookAt: [-39.9, 1.3, -12],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: z2SouthLead.lastId,
    text: '5連ニュートン振り子リレー！鋼球の衝撃が一瞬で次の列へ伝わります！',
    emphasis: 'normal',
    durationMs: 3200,
  });
  addChaseResumeCue(b, z2Pendulum.lastId);

  const z2SpeedWall = b.addSpeedWaveWall(
    z2Pendulum.endPos,
    Math.PI / 2,
    {
      length: 28,
      lanes: 6,
      terraceStep: 0.3,
      colorFn: (lane) => PAGODA_PALETTE[lane % PAGODA_PALETTE.length],
    },
    z2Pendulum.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z2Pendulum.lastId,
    mode: 'fixed',
    position: [-21, 8.0, -2],
    lookAt: [-20, 0.8, -12],
    transitionSeconds: 1.2,
  });
  addChaseResumeCue(b, z2SpeedWall.lastId);

  const z2ToZ3 = b.addConnectorCurve(
    z2SpeedWall.endPos,
    z2SpeedWall.endYaw,
    [2, 0, -36 + DOMINO_STEP],
    Math.PI,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z2SpeedWall.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 3: Himeji Castle Keep Collapse (Sector 3: x in [+2, +46], z in [-70, -4])
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 姫路城・大天守 大崩壊',
    '400枚の白鷺城大天守を直撃！石垣から白壁の天守が劇的に崩れ落ちる！',
  );

  const z3EntryId = b.addDomino([2, 0, -36], Math.PI, 0xd4a44c, { isSpecial: true });
  b.link(z2ToZ3.lastId, z3EntryId);

  // North Himeji 3D Ascending Staircase & Sky Bridge heading +X along z=-67
  const z3NorthLeadRun = b.addStraight(
    [2, 0, -36],
    Math.PI,
    29,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3EntryId,
    { includeStart: false },
  );
  const z3NorthTurnEast = b.addArc(
    z3NorthLeadRun.endPos,
    z3NorthLeadRun.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3NorthLeadRun.lastId,
  );
  const z3SkyBridge = b.addStaircaseBridgeRamp(
    z3NorthTurnEast.endPos,
    {
      stairSteps: 14,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 16,
      rampLength: 10,
      yaw: Math.PI / 2,
      colorFn: (i, n) => studioGradientColor(i / Math.max(1, n), CASTLE_PALETTE),
    },
    z3NorthTurnEast.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z3NorthTurnEast.lastId,
    mode: 'fixed',
    position: [13, 7.2, -53],
    lookAt: [21, 2.0, -67],
    transitionSeconds: 1.2,
  });
  addChaseResumeCue(b, z3SkyBridge.lastId);

  const z3BridgeUTurn = b.addArc(
    z3SkyBridge.endPos,
    z3SkyBridge.endYaw,
    2.5,
    -Math.PI,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3SkyBridge.lastId,
  );
  const z3ReturnWest = b.addStraight(
    z3BridgeUTurn.endPos,
    z3BridgeUTurn.endYaw,
    13.24,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3BridgeUTurn.lastId,
    { includeStart: false },
  );
  // Pitagora Switch 3: 4-Wheeled Wooden Rolling Cart with Semaphore Gate heading -X along z=-62
  const z3Cart = b.addRollingCartGimmick(
    z3ReturnWest.endPos,
    z3ReturnWest.lastId,
    'pitagora-z3-cart',
    (i, n) => studioGradientColor(i / Math.max(1, n), CASTLE_PALETTE),
    -Math.PI / 2,
    'GO!',
  );
  b.addCameraCue({
    triggerDominoId: z3ReturnWest.lastId,
    mode: 'fixed',
    position: [16, 4.4, -54],
    lookAt: [16.5, 0.8, -62],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: z3ReturnWest.lastId,
    text: '木製トロッコ発車！踏切の旗を跳ね上げて白鷺城へ向かいます！',
    emphasis: 'normal',
    durationMs: 3200,
  });
  addChaseResumeCue(b, z3Cart.lastId);
  const z3WrapTurnSouth = b.addArc(
    z3Cart.endPos,
    z3Cart.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3Cart.lastId,
  );
  const z3WrapSouthRun = b.addStraight(
    z3WrapTurnSouth.endPos,
    z3WrapTurnSouth.endYaw,
    21.5,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3WrapTurnSouth.lastId,
    { includeStart: false },
  );
  const z3ApproachCurve = b.addArc(
    z3WrapSouthRun.endPos,
    z3WrapSouthRun.endYaw,
    2.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3WrapSouthRun.lastId,
  );

  const z3Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-castle',
      shape: 'castle_monument',
      collapseMechanism: 'wrecking_ball',
      origin: [24, 0, -36],
      directionYaw: Math.PI / 2,
      padSize: 12,
      monumentHeight: 13.5,
      palette: CASTLE_PALETTE,
      commentaryImpact: '第3の標的・白鷺城！400枚積みの姫路城大天守が一気に崩壊だーー！！',
      cameraSideSign: -1,
    },
    z3ApproachCurve.ids,
    z3ApproachCurve.lastId,
  );

  // South Himeji Wave Hill -> 4-lane Diamond Plaza
  const z3SouthLead = b.addConnectorCurve(
    z3Monument.endPos,
    z3Monument.endYaw,
    [6, 0, -16],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3Monument.lastId,
  );
  const z3WaveHill = b.addWaveHill(
    z3SouthLead.endPos,
    Math.PI / 2,
    {
      length: 12,
      peakHeight: 1.75,
      cycles: 1,
      colorFn: (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    },
    z3SouthLead.lastId,
  );
  const z3Diamond = b.addMultiLaneSection(
    z3WaveHill.endPos,
    Math.PI / 2,
    24,
    4,
    (u, lane) => (1 - Math.abs(2 * u - 1)) * [-4.8, -1.9, 1.9, 4.8][lane],
    (lane) => CASTLE_PALETTE[lane],
    z3WaveHill.lastId,
  );

  b.addHappeningCandidate(z3Diamond.ids[Math.floor(z3Diamond.ids.length * 0.5)]);

  // Route east of z3NorthSerp along x=+46 before turning east into Zone 4
  const z3ToZ4Leg = b.addStraight(
    z3Diamond.endPos,
    z3Diamond.endYaw,
    2.0,
    (i, n) => studioGradientColor(i / n, CASTLE_PALETTE),
    z3Diamond.lastId,
    { includeStart: false },
  );
  const z3ToZ4Turn = b.addArc(
    z3ToZ4Leg.endPos,
    z3ToZ4Leg.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z3ToZ4Leg.lastId,
  );
  const z3ToZ4North = b.addStraight(
    z3ToZ4Turn.endPos,
    z3ToZ4Turn.endYaw,
    40,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z3ToZ4Turn.lastId,
    { includeStart: false },
  );
  const z3ToZ4 = b.addConnectorCurve(
    z3ToZ4North.endPos,
    z3ToZ4North.endYaw,
    [50 - DOMINO_STEP, 0, -64],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z3ToZ4North.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 4: Great Pyramid of Giza Collapse (Sector 4: x in [+50, +94], z in [-70, +4])
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 ギザの大ピラミッド 大崩壊',
    '14段積みの巨大砂岩ピラミッドが黄金の頂点もろとも砂漠へ崩落！',
  );

  const z4EntryId = b.addDomino([50, 0, -64], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z3ToZ4.lastId, z4EntryId);

  // North Giza 3D Marble Helix Spiral Coaster heading +X -> compact desert serpentine (x: +72..+88, z: -64..-54.64)
  const z4Helix = b.addMarbleHelixGimmick(
    [50, 0, -64],
    z4EntryId,
    'pitagora-z4-helix',
    (i, n) => studioGradientColor(i / Math.max(1, n), PYRAMID_PALETTE),
    Math.PI / 2,
    'くるっ♪',
  );
  b.addCameraCue({
    triggerDominoId: z4EntryId,
    mode: 'fixed',
    position: [70, 6.4, -52],
    lookAt: [63.5, 2.2, -63],
    transitionSeconds: 1.2,
  });
  b.addCommentaryCue({
    triggerDominoId: z4EntryId,
    text: 'ピタゴラ螺旋コースター！地上4.4mから2回転ループで一気に駆け下りるーー！！',
    emphasis: 'highlight',
    durationMs: 3800,
  });
  addChaseResumeCue(b, z4Helix.lastId);

  const z4Leg1 = b.addStraight(
    z4Helix.endPos,
    z4Helix.endYaw,
    17.44,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4Helix.lastId,
    { includeStart: false },
  );
  const z4NorthSerp = addSerpentineBlock(
    b,
    z4Leg1.endPos,
    z4Leg1.endYaw,
    6,
    16,
    0.78,
    -1,
    PYRAMID_PALETTE,
    z4Leg1.lastId,
  );

  // Turn south (-Math.PI/2 from +X) along x=+90 past serpentine, run west to x=+72, then turn south (+Math.PI/2 from -X) into Pyramid approach
  const z4TurnSouth = b.addArc(
    z4NorthSerp.endPos,
    z4NorthSerp.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4NorthSerp.lastId,
  );
  const z4EastClear = b.addStraight(
    z4TurnSouth.endPos,
    z4TurnSouth.endYaw,
    2.0,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4TurnSouth.lastId,
    { includeStart: false },
  );
  const z4TurnWest = b.addArc(
    z4EastClear.endPos,
    z4EastClear.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4EastClear.lastId,
  );
  const z4WestRun = b.addStraight(
    z4TurnWest.endPos,
    z4TurnWest.endYaw,
    14.0,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4TurnWest.lastId,
    { includeStart: false },
  );
  const z4TurnIntoMonument = b.addArc(
    z4WestRun.endPos,
    z4WestRun.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4WestRun.lastId,
  );

  const z4Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-pyramid',
      shape: 'pyramid_monument',
      collapseMechanism: 'catapult_boulder',
      origin: [72, 0, -30],
      directionYaw: 0,
      padSize: 15,
      monumentHeight: 11.0,
      palette: PYRAMID_PALETTE,
      commentaryImpact: '第4の標的・ギザの大ピラミッド！14段の巨大ピラミッドが崩れ落ちるーー！！',
    },
    z4TurnIntoMonument.ids,
    z4TurnIntoMonument.lastId,
  );

  // Route west & south cleanly before South desert serpentine (x: +54..+88, z: -5..+4.36, 6 passes)
  const z4OutTurnWest = b.addArc(
    z4Monument.endPos,
    z4Monument.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4Monument.lastId,
  );
  const z4OutWestRun = b.addStraight(
    z4OutTurnWest.endPos,
    z4OutTurnWest.endYaw,
    16.0,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4OutTurnWest.lastId,
    { includeStart: false },
  );
  const z4OutTurnSouth = b.addArc(
    z4OutWestRun.endPos,
    z4OutWestRun.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4OutWestRun.lastId,
  );
  const z4OutDrop = b.addStraight(
    z4OutTurnSouth.endPos,
    z4OutTurnSouth.endYaw,
    4.5,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4OutTurnSouth.lastId,
    { includeStart: false },
  );
  const z4SouthLead = b.addArc(
    z4OutDrop.endPos,
    z4OutDrop.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4OutDrop.lastId,
  );
  // South Giza Seesaw -> Wave Hill -> compact serpentine
  const z4Seesaw = b.addSeesawGimmick(
    z4SouthLead.endPos,
    z4SouthLead.lastId,
    'monuments-z4-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), PYRAMID_PALETTE),
    Math.PI / 2,
  );
  const z4WaveHill = b.addWaveHill(
    z4Seesaw.endPos,
    z4Seesaw.endYaw,
    {
      length: 12,
      peakHeight: 1.85,
      cycles: 1,
      colorFn: (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    },
    z4Seesaw.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z4SouthLead.lastId,
    mode: 'fixed',
    position: [63, 5.2, 5],
    lookAt: [65, 1.0, -5],
    transitionSeconds: 1.1,
  });
  addChaseResumeCue(b, z4WaveHill.lastId);
  const z4SouthLeg = b.addStraight(
    z4WaveHill.endPos,
    z4WaveHill.endYaw,
    13.65,
    (i, n) => studioGradientColor(i / n, PYRAMID_PALETTE),
    z4WaveHill.lastId,
    { includeStart: false },
  );
  const z4SouthSerp = addSerpentineBlock(
    b,
    z4SouthLeg.endPos,
    z4SouthLeg.endYaw,
    4,
    34,
    0.78,
    -1,
    PYRAMID_PALETTE,
    z4SouthLeg.lastId,
  );

  const z4ToZ5Turn = b.addArc(
    z4SouthSerp.endPos,
    z4SouthSerp.endYaw,
    1.5,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4SouthSerp.lastId,
  );
  const z4ToZ5 = b.addConnectorCurve(
    z4ToZ5Turn.endPos,
    z4ToZ5Turn.endYaw,
    [88, 0, 10 - DOMINO_STEP],
    0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z4ToZ5Turn.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 5: Roman Colosseum Collapse (Sector 5: x in [+50, +94], z in [+8, +78])
  // =========================================================================
  b.beginZone(
    'zone-5',
    5,
    '第5関門 ローマ・コロッセオ 大崩壊',
    '3層円形闘技場が内側から外へと瓦解するローマ最大のスペクタクル！',
  );

  const z5EntryId = b.addDomino([88, 0, 10], 0, 0xd4a44c, { isSpecial: true });
  b.link(z4ToZ5.lastId, z5EntryId);

  // North Rome 6-lane 3D SpeedWaveWall (x: +88 -> +54, z = 12) -> compact serpentine (z: +21..+27.24)
  const z5NorthLead = b.addConnectorCurve(
    [88, 0, 10],
    0,
    [88, 0, 12],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5EntryId,
  );
  const z5SpeedWall = b.addSpeedWaveWall(
    z5NorthLead.endPos,
    -Math.PI / 2,
    {
      length: 34,
      lanes: 6,
      terraceStep: 0.28,
      colorFn: (lane) => ROME_PALETTE[lane % ROME_PALETTE.length],
    },
    z5NorthLead.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z5NorthLead.lastId,
    mode: 'fixed',
    position: [72, 7.8, 22],
    lookAt: [71, 0.8, 12],
    transitionSeconds: 1.2,
  });
  addChaseResumeCue(b, z5SpeedWall.lastId);
  const z5NorthTurnSouth = b.addArc(
    z5SpeedWall.endPos,
    z5SpeedWall.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5SpeedWall.lastId,
  );
  const z5NorthDrop = b.addStraight(
    z5NorthTurnSouth.endPos,
    z5NorthTurnSouth.endYaw,
    5.0,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5NorthTurnSouth.lastId,
    { includeStart: false },
  );
  const z5NorthTurnEast = b.addArc(
    z5NorthDrop.endPos,
    z5NorthDrop.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5NorthDrop.lastId,
  );
  const z5NorthLeg = b.addStraight(
    z5NorthTurnEast.endPos,
    z5NorthTurnEast.endYaw,
    34,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5NorthTurnEast.lastId,
    { includeStart: false },
  );
  const z5NorthSerp = addSerpentineBlock(
    b,
    z5NorthLeg.endPos,
    z5NorthLeg.endYaw,
    4,
    34,
    0.78,
    -1,
    ROME_PALETTE,
    z5NorthLeg.lastId,
  );

  const z5Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-colosseum',
      shape: 'colosseum_monument',
      collapseMechanism: 'battering_ram',
      origin: [72, 0, 44],
      directionYaw: -Math.PI / 2,
      padSize: 16,
      monumentHeight: 7.5,
      palette: ROME_PALETTE,
      commentaryImpact: '第5の標的・ローマのコロッセオ！3層のアーチ闘技場が壮絶に崩れ落ちる！！',
      cameraSideSign: 1,
    },
    z5NorthSerp.ids,
    z5NorthSerp.lastId,
  );

  b.addHappeningCandidate(z5SpeedWall.ids[Math.floor(z5SpeedWall.ids.length * 0.5)]);

  // South Rome 3D Staircase & Sky Bridge heading +X along z=62 -> return west to Zone 6
  const z5SouthLead = b.addConnectorCurve(
    z5Monument.endPos,
    z5Monument.endYaw,
    [56, 0, 62],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5Monument.lastId,
  );
  const z5SkyBridge = b.addStaircaseBridgeRamp(
    z5SouthLead.endPos,
    {
      stairSteps: 12,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 14,
      rampLength: 9,
      yaw: Math.PI / 2,
      colorFn: (i, n) => studioGradientColor(i / Math.max(1, n), ROME_PALETTE),
    },
    z5SouthLead.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z5SouthLead.lastId,
    mode: 'fixed',
    position: [68, 6.8, 75],
    lookAt: [71, 1.8, 62],
    transitionSeconds: 1.2,
  });
  addChaseResumeCue(b, z5SkyBridge.lastId);
  const z5BridgeUTurn = b.addArc(
    z5SkyBridge.endPos,
    z5SkyBridge.endYaw,
    3.0,
    -Math.PI,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5SkyBridge.lastId,
  );
  const z5ReturnWest = b.addStraight(
    z5BridgeUTurn.endPos,
    z5BridgeUTurn.endYaw,
    29.5,
    (i, n) => studioGradientColor(i / n, ROME_PALETTE),
    z5BridgeUTurn.lastId,
    { includeStart: false },
  );

  const z5ToZ6 = b.addConnectorCurve(
    z5ReturnWest.endPos,
    z5ReturnWest.endYaw,
    [46 + DOMINO_STEP, 0, 62],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z5ReturnWest.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 6: Paris Arc de Triomphe Collapse (Sector 6: x in [+2, +46], z in [+8, +78])
  // =========================================================================
  b.beginZone(
    'zone-6',
    6,
    '第6関門 パリ・凱旋門 大崩壊',
    '8連シャンゼリゼが合流し、高さ10.5mのドミノ凱旋門を打ち砕く！',
  );

  const z6EntryId = b.addDomino([46, 0, 62], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z5ToZ6.lastId, z6EntryId);

  // Route cleanly inside Zone 6 up to Champs-Élysées start [44, 0, 20]
  const z6NorthTurn = b.addArc(
    [46, 0, 62],
    -Math.PI / 2,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z6EntryId,
  );
  const z6NorthRun = b.addStraight(
    z6NorthTurn.endPos,
    Math.PI,
    38,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z6NorthTurn.lastId,
    { includeStart: false },
  );
  const z6ChampsLead = b.addArc(
    z6NorthRun.endPos,
    Math.PI,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z6NorthRun.lastId,
  );

  // North Paris Wooden Rolling Cart -> 8-lane Champs-Élysées ribbon (x: +42 -> +3.74, z = 20)
  const z6Cart = b.addRollingCartGimmick(
    z6ChampsLead.endPos,
    z6ChampsLead.lastId,
    'pitagora-z6-cart',
    (i, n) => studioGradientColor(i / Math.max(1, n), ARC_PALETTE),
    -Math.PI / 2,
    'ピタ！',
  );
  b.addCameraCue({
    triggerDominoId: z6ChampsLead.lastId,
    mode: 'fixed',
    position: [34, 4.8, 29],
    lookAt: [33, 0.8, 20],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z6Cart.lastId);
  const champs8 = b.addMultiLaneSection(
    z6Cart.endPos,
    -Math.PI / 2,
    21,
    8,
    (u, lane) => (lane - 3.5) * 1.15 + 0.3 * Math.sin(u * Math.PI * 2),
    (lane) => hslToHex(205 + lane * 3, 0.24, 0.48 + (lane / 7) * 0.35),
    z6Cart.lastId,
  );

  const z6Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-arc',
      shape: 'arc_monument',
      collapseMechanism: 'drop_weight_pulley',
      origin: [24, 0, 44],
      directionYaw: -Math.PI / 2,
      padSize: 12,
      monumentHeight: 10.5,
      palette: ARC_PALETTE,
      commentaryImpact: '第6の標的・パリ凱旋門！荘厳な石造りアーチが目の前で崩壊するーー！！',
      cameraSideSign: 1,
    },
    champs8.ids,
    champs8.lastId,
  );

  // South Paris Twin-Crest Wave Hill -> compact serpentine (x: +6..+42, z: +60..+67.8, 5 passes)
  const z6SouthLead = b.addConnectorCurve(
    z6Monument.endPos,
    z6Monument.endYaw,
    [6, 0, 60],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z6Monument.lastId,
  );
  const z6WaveHill = b.addWaveHill(
    z6SouthLead.endPos,
    Math.PI / 2,
    {
      length: 14,
      peakHeight: 1.9,
      cycles: 2,
      colorFn: (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    },
    z6SouthLead.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z6SouthLead.lastId,
    mode: 'fixed',
    position: [13, 5.4, 71],
    lookAt: [13, 1.1, 60],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z6WaveHill.lastId);
  const z6SouthLeg = b.addStraight(
    z6WaveHill.endPos,
    z6WaveHill.endYaw,
    22,
    (i, n) => studioGradientColor(i / n, ARC_PALETTE),
    z6WaveHill.lastId,
    { includeStart: false },
  );
  const z6SouthSerp = addSerpentineBlock(
    b,
    z6SouthLeg.endPos,
    z6SouthLeg.endYaw,
    5,
    36,
    0.78,
    -1,
    ARC_PALETTE,
    z6SouthLeg.lastId,
  );

  b.addHappeningCandidate(z6SouthSerp.ids[Math.floor(z6SouthSerp.ids.length * 0.5)]);

  const z6ToZ7 = b.addConnectorCurve(
    z6SouthSerp.endPos,
    z6SouthSerp.endYaw,
    [0 + DOMINO_STEP, 0, 68],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z6SouthSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 7: Paris Eiffel Tower Collapse (Sector 7: x in [-46, -2], z in [+8, +78])
  // =========================================================================
  b.beginZone(
    'zone-7',
    7,
    '第7関門 パリ・エッフェル塔 大崩壊',
    '高さ17.5mの鉄骨トラス塔がスローモーションでダイナミックに崩落！！',
  );

  const z7EntryId = b.addDomino([0, 0, 68], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z6ToZ7.lastId, z7EntryId);

  // Route north along x=-2 (clear of Zone 7 serpentines) to [-4, 0, 18]
  const z7TurnNorth = b.addArc(
    [0, 0, 68],
    -Math.PI / 2,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7EntryId,
  );
  const z7EastNorthRun = b.addStraight(
    z7TurnNorth.endPos,
    Math.PI,
    46,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7TurnNorth.lastId,
    { includeStart: false },
  );
  const z7TurnWest = b.addArc(
    z7EastNorthRun.endPos,
    Math.PI,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7EastNorthRun.lastId,
  );

  // North Eiffel 3D Staircase & Sky Bridge heading -X along z=18 -> compact promenade return
  const z7SkyBridge = b.addStaircaseBridgeRamp(
    z7TurnWest.endPos,
    {
      stairSteps: 14,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 16,
      rampLength: 10,
      yaw: -Math.PI / 2,
      colorFn: (i, n) => studioGradientColor(i / Math.max(1, n), EIFFEL_PALETTE),
    },
    z7TurnWest.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z7TurnWest.lastId,
    mode: 'fixed',
    position: [-12, 7.4, 30],
    lookAt: [-21, 2.0, 18],
    transitionSeconds: 1.2,
  });
  addChaseResumeCue(b, z7SkyBridge.lastId);
  const z7BridgeUTurn = b.addArc(
    z7SkyBridge.endPos,
    z7SkyBridge.endYaw,
    2.5,
    Math.PI,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7SkyBridge.lastId,
  );
  const z7NorthLeg = b.addStraight(
    z7BridgeUTurn.endPos,
    z7BridgeUTurn.endYaw,
    30.5,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7BridgeUTurn.lastId,
    { includeStart: false },
  );
  const z7NorthSerp = addSerpentineBlock(
    b,
    z7NorthLeg.endPos,
    z7NorthLeg.endYaw,
    4,
    30.5,
    0.78,
    -1,
    EIFFEL_PALETTE,
    z7NorthLeg.lastId,
  );
  const z7WrapTurnSouth = b.addArc(
    z7NorthSerp.endPos,
    z7NorthSerp.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7NorthSerp.lastId,
  );
  const z7WrapSouthRun = b.addStraight(
    z7WrapTurnSouth.endPos,
    z7WrapTurnSouth.endYaw,
    10.76,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7WrapTurnSouth.lastId,
    { includeStart: false },
  );
  const z7WrapTurnWest = b.addArc(
    z7WrapSouthRun.endPos,
    z7WrapSouthRun.endYaw,
    2.0,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7WrapSouthRun.lastId,
  );

  const z7Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-eiffel',
      shape: 'eiffel_monument',
      collapseMechanism: 'wrecking_ball',
      origin: [-24, 0, 44],
      directionYaw: -Math.PI / 2,
      padSize: 12,
      monumentHeight: 17.5,
      palette: EIFFEL_PALETTE,
      commentaryImpact: '第7の標的・エッフェル塔！17.5mの巨大鉄塔がスローモーションで大崩壊だーー！！',
      slowMo: { scale: 0.42, durationSec: 2.6 },
      cameraSideSign: 1,
    },
    [...z7NorthSerp.ids, ...z7WrapSouthRun.ids],
    z7WrapTurnWest.lastId,
  );

  // South Eiffel Seesaw -> compact garden serpentine (x: -42..-6, z: +60..+67.8, 5 passes)
  const z7SouthLead = b.addConnectorCurve(
    z7Monument.endPos,
    z7Monument.endYaw,
    [-42, 0, 60],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7Monument.lastId,
  );
  const z7Seesaw = b.addSeesawGimmick(
    z7SouthLead.endPos,
    z7SouthLead.lastId,
    'monuments-z7-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), EIFFEL_PALETTE),
    Math.PI / 2,
  );
  b.addCameraCue({
    triggerDominoId: z7SouthLead.lastId,
    mode: 'fixed',
    position: [-38, 4.0, 68],
    lookAt: [-38, 0.5, 60],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z7Seesaw.lastId);
  const z7SouthLeg = b.addStraight(
    z7Seesaw.endPos,
    z7Seesaw.endYaw,
    27.65,
    (i, n) => studioGradientColor(i / n, EIFFEL_PALETTE),
    z7Seesaw.lastId,
    { includeStart: false },
  );
  const z7SouthSerp = addSerpentineBlock(
    b,
    z7SouthLeg.endPos,
    z7SouthLeg.endYaw,
    5,
    36,
    0.78,
    -1,
    EIFFEL_PALETTE,
    z7SouthLeg.lastId,
  );

  b.addHappeningCandidate(z7SouthSerp.ids[Math.floor(z7SouthSerp.ids.length * 0.5)]);

  const z7ToZ8 = b.addConnectorCurve(
    z7SouthSerp.endPos,
    z7SouthSerp.endYaw,
    [-52 + DOMINO_STEP, 0, 84],
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    z7SouthSerp.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 8: Tokyo Tower Collapse & 4,200-Domino World-Japan Mural
  //         (Sector 8: x in [-96, -52], z in [+8, +86])
  // =========================================================================
  b.beginZone(
    'zone-8',
    8,
    '第8関門 東京タワー大崩壊＆巨大富士壁画',
    '18.5mの東京タワー大崩壊から、4,200枚の富士山＆世界パノラマ壁画フィナーレ！！',
  );

  const z8EntryId = b.addDomino([-52, 0, 84], -Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(z7ToZ8.lastId, z8EntryId);

  // Celebratory Pendulum Relay -> Tokyo Twin-Crest Wave Hill -> approach onto Tokyo avenue (-74, 0, 83.5)
  const z8Pendulum = b.addPendulumRelayGimmick(
    [-52, 0, 84],
    z8EntryId,
    'pitagora-z8-pendulum',
    (i, n) => studioGradientColor(i / Math.max(1, n), TOKYO_PALETTE),
    -Math.PI / 2,
    '大成功！',
  );
  b.addCameraCue({
    triggerDominoId: z8EntryId,
    mode: 'fixed',
    position: [-56, 4.4, 90],
    lookAt: [-54.1, 1.3, 84],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z8Pendulum.lastId);

  const z8WaveHill = b.addWaveHill(
    z8Pendulum.endPos,
    z8Pendulum.endYaw,
    {
      length: 12,
      peakHeight: 1.85,
      cycles: 2,
      colorFn: (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    },
    z8Pendulum.lastId,
  );
  b.addCameraCue({
    triggerDominoId: z8Pendulum.lastId,
    mode: 'fixed',
    position: [-66, 5.2, 93],
    lookAt: [-65.8, 1.1, 84],
    transitionSeconds: 1.0,
  });
  addChaseResumeCue(b, z8WaveHill.lastId);
  const tokyoApproach = b.addConnectorCurve(
    z8WaveHill.endPos,
    z8WaveHill.endYaw,
    [-74, 0, 83.5],
    Math.PI,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    z8WaveHill.lastId,
  );

  const z8Monument = addMonumentCollapseSection(
    b,
    {
      gimmickId: 'monument-tokyo-tower',
      shape: 'tokyo_tower_monument',
      collapseMechanism: 'button_hammer',
      origin: [-74, 0, 64],
      directionYaw: Math.PI,
      padSize: 12,
      monumentHeight: 18.5,
      palette: TOKYO_PALETTE,
      commentaryImpact: '最終決戦・東京タワー！！紅白18.5mのシンボルがスローで崩壊し壁画へ突入だーー！！',
      slowMo: { scale: 0.42, durationSec: 2.8 },
      cameraSideSign: -1,
    },
    tokyoApproach.ids,
    tokyoApproach.lastId,
  );

  const muralCenter: Vec3 = [-74, 0, 26];
  const muralLead = getMuralEntryLead(muralCenter, WORLD_JAPAN_MURAL, 42);
  const toMural = b.addConnectorCurve(
    z8Monument.endPos,
    z8Monument.endYaw,
    muralLead.pos,
    muralLead.yaw,
    (i, n) => studioGradientColor(i / n, TOKYO_PALETTE),
    z8Monument.lastId,
  );

  const mural = b.addMural(muralCenter, WORLD_JAPAN_MURAL, toMural.lastId, {
    entryCol: 42,
    confettiGimmickId: 'monuments-confetti-finale',
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [-74, 42, 54],
    lookAt: muralCenter,
    transitionSeconds: 2.2,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: 'フィナーレ突入！！4,200枚のパノラマ富士＆世界遺産壁画が一気に開くーー！！',
    emphasis: 'highlight',
    durationMs: 5000,
  });

  const confetti = b.gimmicks.find((g) => g.id === 'monuments-confetti-finale');
  if (confetti) {
    b.addCommentaryCue({
      triggerDominoId: confetti.triggerDominoId,
      text: '全8大建造物、完全崩壊＆巨大壁画制覇！！『ドミノ建築・世界遺産大崩壊』フィナーレ！！',
      emphasis: 'highlight',
      durationMs: 6500,
    });
  }

  b.endZone();

  return {
    id: 'domino-monuments',
    title: 'ドミノ建築・世界遺産大崩壊',
    subtitle: '全8関門・約1.7万枚＋8大ドミノ建造物連続崩壊スペシャル',
    description:
      '京都の大鳥居・五重塔、姫路城、ピラミッド、コロッセオ、凱旋門、エッフェル塔、そして東京タワーまで、計約2,700本の木製ドミノブロックで組み上げた8つの巨大建築を連鎖で次々と打ち倒し、最後は4,200枚の富士山パノラマ壁画で締めくくる新感覚コース。',
    estimatedDurationSec: 320,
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
