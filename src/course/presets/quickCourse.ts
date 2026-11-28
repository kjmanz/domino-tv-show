import type { CourseDefinition } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  paletteColor,
  studioGradientColor,
  type Vec3,
} from '../generators/segments';
import { MINI_FUJI_MURAL } from '../murals/muralData';

const ZONE1_PALETTE = [0xf4efe6, 0xe5d9c5, 0x5c728a, 0x7d9687] as const;
const STUDIO_CONNECTOR_PALETTE = [0xf4efe6, 0xe5d9c5, 0x7d9687, 0x5c728a] as const;
const ZONE3_PALETTE = [0xf4efe6, 0xcba16a, 0x475569] as const;
const ZONE4_PALETTE = [0x5e768e, 0xe3d6c0, 0x46505e] as const;
const ZONE5_SPIRAL_PALETTE = [0xf4efe6, 0xe3d6c0, 0x5c728a, 0x2e4363] as const;

export function buildQuickCourse(): CourseDefinition {
  const b = new CourseBuilder(20260601);

  // =========================================================================
  // ZONE 1: Compact Hero Start & Studio Slalom (x: -38..-16, z: -26..-4)
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 スタート＆スラローム',
    'テンポ良く駆け抜ける木製スタジオコース',
  );

  const hero = b.addStraight(
    [-38, 0, -26],
    0,
    20,
    (i, n) => studioGradientColor(i / n, ZONE1_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-2.8, 2.4, -3.8],
    lookAtOffset: [0, 0.5, 2.0],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: 'サクッと見どころコース、スタート！軽快なテンポで連鎖が始まりました！',
    emphasis: 'highlight',
    durationMs: 3400,
  });

  let pos = hero.endPos;
  let yaw = hero.endYaw;
  let tailId = hero.lastId;

  for (let p = 0; p < 11; p++) {
    const sign = p % 2 === 0 ? 1 : -1;
    const cStart = paletteColor(ZONE1_PALETTE, p);
    const cEnd = paletteColor(ZONE1_PALETTE, p + 1);
    const t = b.addArc(pos, yaw, 0.85, sign * Math.PI, (i, n) =>
      studioGradientColor(i / n, [cStart, cEnd]),
    tailId);
    const leg = b.addStraight(
      t.endPos,
      t.endYaw,
      20,
      (i, n) => studioGradientColor(i / n, [cEnd, paletteColor(ZONE1_PALETTE, p + 2)]),
      t.lastId,
      { includeStart: false },
    );
    pos = leg.endPos;
    yaw = leg.endYaw;
    tailId = leg.lastId;
  }

  const z1TurnOut = b.addArc(pos, yaw, 1.8, -Math.PI / 2, (i, n) =>
    studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
  tailId);
  const z1Exit = b.addConnectorCurve(
    z1TurnOut.endPos,
    z1TurnOut.endYaw,
    [-12 - DOMINO_STEP, 0, -22],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z1TurnOut.lastId,
  );
  tailId = z1Exit.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 2: Heart, 4-Lane Wave & 4-Lane Diamond (x: -12..+32, z: -28..-8)
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 ハート＆4連シンクロ',
    '左右対称ハート分岐・4連ウェーブ・ダイヤ交差',
  );

  // Single entry domino for Zone 2 so jumpToZone('zone-2') fans cleanly into both heart lanes
  const z2EntryId = b.addDomino([-12, 0, -22], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(tailId, z2EntryId);

  b.addCameraCue({
    triggerDominoId: z2EntryId,
    mode: 'overhead',
    position: [10, 19, -4],
    lookAt: [10, 0, -18],
    transitionSeconds: 1.2,
  });
  b.addCommentaryCue({
    triggerDominoId: z2EntryId,
    text: '第2関門はハート分岐から4連シンクロウェーブへの華麗な展開！',
    emphasis: 'normal',
    durationMs: 3200,
  });

  const heart = b.addMultiLaneSection(
    [-12, 0, -22],
    Math.PI / 2,
    18,
    2,
    (u, lane) => (lane === 0 ? 1 : -1) * Math.max(0.3, Math.sin(Math.PI * u) * 3.0),
    (lane, i, n) =>
      studioGradientColor(i / n, lane === 0 ? [0xc98484, 0xf4efe6] : [0xf4efe6, 0xc98484]),
    z2EntryId,
  );

  const wavePalette = [0x5c728a, 0x7e9988, 0xd8c3a5, 0xc28672] as const;
  const wave = b.addMultiLaneSection(
    heart.endPos,
    heart.endYaw,
    26,
    4,
    (u, lane) => [-3.9, -1.3, 1.3, 3.9][lane] + 1.0 * Math.sin(u * Math.PI * 3),
    (lane) => wavePalette[lane],
    heart.lastId,
  );

  const z2Turn = b.addArc(wave.endPos, wave.endYaw, 7.0, -Math.PI, (i, n) =>
    studioGradientColor(i / n, [0xc28672, 0xf3eee6]),
  wave.lastId);

  const diamondPalette = [0xf3eee6, 0xb8c0c8, 0x64748b, 0x3d4654] as const;
  const diamond = b.addMultiLaneSection(
    z2Turn.endPos,
    z2Turn.endYaw,
    28,
    4,
    (u, lane) => (1 - Math.abs(2 * u - 1)) * [-4.5, -1.8, 1.8, 4.5][lane],
    (lane) => diamondPalette[lane],
    z2Turn.lastId,
  );

  b.addHappeningCandidate(wave.ids[Math.floor(wave.ids.length * 0.5)]);

  const z2TurnOut = b.addArc(diamond.endPos, diamond.endYaw, 3.5, Math.PI / 2, (i, n) =>
    studioGradientColor(i / n, [0x64748b, 0xf4efe6]),
  diamond.lastId);
  const z2SouthClear = b.addStraight(
    z2TurnOut.endPos,
    z2TurnOut.endYaw,
    5.0,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z2TurnOut.lastId,
    { includeStart: false },
  );
  const z2TurnEast = b.addArc(
    z2SouthClear.endPos,
    z2SouthClear.endYaw,
    2.5,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z2SouthClear.lastId,
  );
  const z2Exit = b.addConnectorCurve(
    z2TurnEast.endPos,
    z2TurnEast.endYaw,
    [36, 0, 6],
    0,
    (i, n) => studioGradientColor(i / n, ZONE3_PALETTE),
    z2TurnEast.lastId,
  );
  tailId = z2Exit.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 3: 3D Staircase & Sky Bridge (x = +31..+36, z: +6..+40)
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 立体スカイブリッジ',
    '階段を駆け上がり一気にスロープを下る立体コース',
  );

  b.addCameraCue({
    triggerDominoId: tailId,
    mode: 'fixed',
    position: [24, 5.5, 18],
    lookAt: [36, 1.8, 20],
    transitionSeconds: 1.1,
  });
  b.addCommentaryCue({
    triggerDominoId: tailId,
    text: '立体階段を登り、スカイブリッジを渡り切れるか！？',
    emphasis: 'highlight',
    durationMs: 3200,
  });

  const bridge = b.addStaircaseBridgeRamp(
    z2Exit.endPos,
    {
      stairSteps: 14,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 14,
      rampLength: 10,
      colorFn: (i) => paletteColor(ZONE3_PALETTE, i),
    },
    tailId,
  );
  tailId = bridge.lastId;

  b.addHappeningCandidate(bridge.ids[Math.floor(bridge.ids.length * 0.5)]);

  const z3Turn = b.addArc(bridge.endPos, bridge.endYaw, 2.2, -Math.PI, (i, n) =>
    studioGradientColor(i / n, ZONE3_PALETTE),
  tailId);
  const z3Return = b.addStraight(
    z3Turn.endPos,
    z3Turn.endYaw,
    24,
    (i, n) => studioGradientColor(i / n, [0xcba16a, 0x5e768e]),
    z3Turn.lastId,
    { includeStart: false },
  );

  const z3ToZ4 = b.addConnectorCurve(
    z3Return.endPos,
    z3Return.endYaw,
    [22, 0, 8],
    0,
    (i, n) => studioGradientColor(i / n, ZONE4_PALETTE),
    z3Return.lastId,
  );
  tailId = z3ToZ4.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 4: Rube Goldberg Ball Run & Seesaw (x = +18..+22, z: +8..+36)
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 カラクリ鉄球＆シーソー',
    '鉄球シュートからシーソー反転への連続ギミック',
  );

  b.addCameraCue({
    triggerDominoId: tailId,
    mode: 'fixed',
    position: [15, 4.5, 17],
    lookAt: [22, 0.8, 17],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: tailId,
    text: '鉄球転がし＆シーソー連動ギミック！ピタゴラ連鎖が炸裂します！',
    emphasis: 'normal',
    durationMs: 3400,
  });

  const ball = b.addBallRunGimmick(
    z3ToZ4.endPos,
    tailId,
    'quick-ball-run',
    (i, n) => studioGradientColor(i / Math.max(1, n), ZONE4_PALETTE),
  );
  const seesaw = b.addSeesawGimmick(
    ball.endPos,
    ball.lastId,
    'quick-seesaw',
    (i, n) => studioGradientColor(i / Math.max(1, n), [0xe3d6c0, 0x5e768e]),
  );

  const z4Turn = b.addArc(seesaw.endPos, seesaw.endYaw, 1.8, -Math.PI, (i, n) =>
    studioGradientColor(i / n, ZONE4_PALETTE),
  seesaw.lastId);
  const z4Leg = b.addStraight(
    z4Turn.endPos,
    z4Turn.endYaw,
    18,
    (i, n) => studioGradientColor(i / n, [0xe3d6c0, 0x46505e]),
    z4Turn.lastId,
    { includeStart: false },
  );

  const z4ToZ5 = b.addConnectorCurve(
    z4Leg.endPos,
    z4Leg.endYaw,
    [13.5, 0, 16 + DOMINO_STEP],
    Math.PI,
    (i, n) => studioGradientColor(i / n, [0x46505e, 0xf4efe6]),
    z4Leg.lastId,
  );
  tailId = z4ToZ5.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 5: Compact Spiral & Tower Collapse (center: [+4, 0, 16])
  // =========================================================================
  b.beginZone(
    'zone-5',
    5,
    '第5関門 スパイラル＆タワー崩壊',
    '7重渦巻きからの豪快なタワー崩壊',
  );

  const spiralCenter: Vec3 = [4, 0, 16];
  b.addCameraCue({
    triggerDominoId: tailId,
    mode: 'overhead',
    position: [4, 18, 28],
    lookAt: spiralCenter,
    transitionSeconds: 1.3,
  });

  const spiral = b.addSpiralAndTower(
    spiralCenter,
    {
      outerRadius: 9.5,
      innerRadius: 2.5,
      turns: 7,
      startAngle: 0,
      clockwise: false,
      gimmickId: 'quick-tower',
      colorFn: (i, n) => studioGradientColor(i / n, ZONE5_SPIRAL_PALETTE),
      towerLayers: 12,
      towerRadius: 1.0,
    },
    tailId,
  );

  b.addHappeningCandidate(spiral.ids[Math.floor(spiral.ids.length * 0.45)]);

  const slowTriggerId = spiral.ids[Math.max(0, spiral.ids.length - 14)];
  b.addCameraCue({
    triggerDominoId: slowTriggerId,
    mode: 'dramatic_slow',
    position: [-3, 4.0, 24],
    lookAt: [4, 1.5, 16],
    transitionSeconds: 0.6,
    slowMotionScale: 0.3,
    slowMotionDurationSec: 3.2,
  });
  b.addCommentaryCue({
    triggerDominoId: slowTriggerId,
    text: '中央タワーが大崩壊ーー！！そのまま最終壁画へ突入だ！！',
    emphasis: 'alert',
    durationMs: 3600,
  });

  const muralCenter: Vec3 = [-30, 0, 16];
  const muralLead = getMuralEntryLead(muralCenter, MINI_FUJI_MURAL, 15);
  const z5TurnSouth = b.addArc(
    spiral.endPos,
    spiral.endYaw,
    2.0,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    spiral.lastId,
  );
  const z5SouthLeg = b.addStraight(
    z5TurnSouth.endPos,
    z5TurnSouth.endYaw,
    6.5,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z5TurnSouth.lastId,
    { includeStart: false },
  );
  const z5ToZ6 = b.addConnectorCurve(
    z5SouthLeg.endPos,
    z5SouthLeg.endYaw,
    muralLead.pos,
    muralLead.yaw,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z5SouthLeg.lastId,
  );
  tailId = z5ToZ6.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 6: Finale Mini Fuji Mural (30x20 = 600 dominoes)
  // =========================================================================
  b.beginZone(
    'zone-6',
    6,
    '第6関門 フィナーレ「ミニ富士」壁画',
    '600枚が一気に倒れるコンパクト富士＆桜フィナーレ',
  );

  const mural = b.addMural(muralCenter, MINI_FUJI_MURAL, tailId, {
    entryCol: 15,
    confettiGimmickId: 'quick-confetti',
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [-30, 20, 28],
    lookAt: muralCenter,
    transitionSeconds: 1.5,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: 'フィナーレ壁画が一気に開く！コンパクト富士と桜が見事完成ーー！！',
    emphasis: 'highlight',
    durationMs: 4800,
  });

  b.endZone();

  return {
    id: 'quick-highlights',
    title: 'サクッと見どころコース',
    subtitle: '約2,500枚・全ギミック凝縮ダイジェスト',
    description:
      'スタートのスラローム、ハート＆4連シンクロ、立体ブリッジ、鉄球＆シーソー、スパイラルタワー崩壊、ミニ富士壁画まで、特番の美味しい見どころを約1分で駆け抜ける入門コース。',
    estimatedDurationSec: 70,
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
