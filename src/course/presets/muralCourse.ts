import type { CourseDefinition } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  studioGradientColor,
  type Vec3,
} from '../generators/segments';
import { CELEBRATION_MURAL, FUJI_SAKURA_MURAL } from '../murals/muralData';

const INTRO_PALETTE = [0xf4efe6, 0xe5d9c5, 0x5c728a, 0x7d9687] as const;
const BRIDGE_PALETTE = [0xf4efe6, 0xd8c3a5, 0x7d9687, 0x5c728a] as const;

export function buildMuralCourse(): CourseDefinition {
  const b = new CourseBuilder(20260909);

  // =========================================================================
  // ZONE 1: Fast Express Intro & Studio Slalom (x: -24..-18, z: +30..+46)
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 高速イントロダクション',
    '巨大壁画2連発へ向けたハイスピード助走スラローム',
  );

  const hero = b.addStraight(
    [-36, 0, 38],
    Math.PI / 2,
    12,
    (i, n) => studioGradientColor(i / n, INTRO_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-3.6, 2.8, 3.0],
    lookAtOffset: [2.2, 0.5, 0],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: '壁画特化スペシャル、スタート！今夜は豪華2大巨大壁画を連続でお届けします！！',
    emphasis: 'highlight',
    durationMs: 3800,
  });

  const slalom = b.addSlalom(
    hero.endPos,
    hero.endYaw,
    18,
    2.6,
    1.5,
    (i, n) => studioGradientColor(i / n, INTRO_PALETTE),
    hero.lastId,
  );

  b.endZone();

  // =========================================================================
  // ZONE 2: Express Heart Split & Ramp Approach
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 ハートゲート',
    '壁画エリアへの扉を開くシンクロハート分岐',
  );

  const z2EntryPos: Vec3 = [
    slalom.endPos[0] + Math.sin(slalom.endYaw) * DOMINO_STEP,
    slalom.endPos[1],
    slalom.endPos[2] + Math.cos(slalom.endYaw) * DOMINO_STEP,
  ];
  const z2EntryId = b.addDomino(z2EntryPos, slalom.endYaw, 0xd4a44c, { isSpecial: true });
  b.link(slalom.lastId, z2EntryId);

  const heart = b.addMultiLaneSection(
    z2EntryPos,
    slalom.endYaw,
    16,
    2,
    (u, lane) => (lane === 0 ? 1 : -1) * Math.max(0.3, Math.sin(Math.PI * u) * 3.2),
    (lane, i, n) =>
      studioGradientColor(i / n, lane === 0 ? [0xc98484, 0xf4efe6] : [0xf4efe6, 0xc98484]),
    z2EntryId,
  );

  b.addHappeningCandidate(heart.ids[Math.floor(heart.ids.length * 0.5)]);

  b.addCommentaryCue({
    triggerDominoId: heart.firstId,
    text: 'ハートゲートを突破！いよいよ第1壁画『富士山と桜』の巨大キャンバスへ！！',
    emphasis: 'normal',
    durationMs: 3400,
  });

  // Turn North (-Z) after heart gate so return curve stays north of slalom/heart (z < 36)
  const mural1Center: Vec3 = [-20, 0, 8];
  const mural1Lead = getMuralEntryLead(mural1Center, FUJI_SAKURA_MURAL, 32);
  const z2Turn = b.addArc(heart.endPos, heart.endYaw, 3.5, Math.PI / 2, (i, n) =>
    studioGradientColor(i / n, BRIDGE_PALETTE),
  heart.lastId);
  const toMural1 = b.addConnectorCurve(
    z2Turn.endPos,
    z2Turn.endYaw,
    mural1Lead.pos,
    mural1Lead.yaw,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    z2Turn.lastId,
  );
  b.endZone();

  // =========================================================================
  // ZONE 3: Giant Mural I — Fuji & Sakura (64x44 = 2,816 dominoes)
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 第一巨大壁画「富士山と桜」',
    '2,816枚の圧巻の波動！霊峰富士と満開の桜',
  );

  const mural1 = b.addMural(mural1Center, FUJI_SAKURA_MURAL, toMural1.lastId, {
    entryCol: 32,
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural1.firstId,
    mode: 'overhead',
    position: [-20, 32, 30],
    lookAt: mural1Center,
    transitionSeconds: 1.8,
  });
  b.addCommentaryCue({
    triggerDominoId: mural1.firstId,
    text: '第一壁画スタート！青い空と黄金の朝日、富士山と桜が鮮やかに浮かび上がるーー！！',
    emphasis: 'highlight',
    durationMs: 4500,
  });

  // Exit straight out of Mural 1 top-center moving -Z, then route through the center aisle (x=0.5)
  // between Mural 1 (x <= -4) and Mural 2 (x >= +5) to Mural 2's bottom feeder lead!
  const exitLeadPos: Vec3 = [mural1.topCenterPos[0], 0, mural1.topCenterPos[2] - 0.52];
  const exitLead = b.addDomino(exitLeadPos, Math.PI, 0xd4a44c, { isSpecial: true });
  b.link(mural1.topCenterId, exitLead);

  const exitStraight = b.addStraight(
    exitLeadPos,
    Math.PI,
    3.5,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    exitLead,
    { includeStart: false },
  );
  const exitTurnEast = b.addArc(
    exitStraight.endPos,
    Math.PI,
    2.5,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    exitStraight.lastId,
  );
  const exitNorthLeg = b.addStraight(
    exitTurnEast.endPos,
    Math.PI / 2,
    14.5,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    exitTurnEast.lastId,
    { includeStart: false },
  );
  const exitTurnSouth = b.addArc(
    exitNorthLeg.endPos,
    Math.PI / 2,
    2.5,
    -Math.PI / 2,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    exitNorthLeg.lastId,
  );
  const centerAisleRun = b.addStraight(
    exitTurnSouth.endPos,
    0,
    27,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    exitTurnSouth.lastId,
    { includeStart: false },
  );

  const mural2Center: Vec3 = [20, 0, 8];
  const mural2Lead = getMuralEntryLead(mural2Center, CELEBRATION_MURAL, 30);
  const bridgeLoop = b.addConnectorCurve(
    centerAisleRun.endPos,
    centerAisleRun.endYaw,
    mural2Lead.pos,
    mural2Lead.yaw,
    (i, n) => studioGradientColor(i / n, BRIDGE_PALETTE),
    centerAisleRun.lastId,
    0.42,
    DOMINO_STEP,
  );

  b.addHappeningCandidate(bridgeLoop.ids[Math.floor(bridgeLoop.ids.length * 0.5)]);
  b.endZone();

  // =========================================================================
  // ZONE 4: Giant Mural II — Celebration Fireworks ("祝 制覇", 60x36 = 2,160 dominoes)
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 第二巨大壁画「祝・制覇花火」',
    '2,160枚が夜空の花火と祝福の文字を描くダブルフィナーレ',
  );

  const mural2 = b.addMural(mural2Center, CELEBRATION_MURAL, bridgeLoop.lastId, {
    entryCol: 30,
    confettiGimmickId: 'mural-confetti',
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural2.firstId,
    mode: 'overhead',
    position: [20, 30, 29],
    lookAt: mural2Center,
    transitionSeconds: 1.8,
  });
  b.addCommentaryCue({
    triggerDominoId: mural2.firstId,
    text: 'さらなる感動！第二壁画へ連鎖が飛び火した！！夜空に大輪の花火が打ち上がるーー！！',
    emphasis: 'highlight',
    durationMs: 4600,
  });

  const confettiGimmick = b.gimmicks.find((g) => g.id === 'mural-confetti');
  if (confettiGimmick) {
    b.addCommentaryCue({
      triggerDominoId: confettiGimmick.triggerDominoId,
      text: '『祝・制覇』！！5,000枚超のダブル巨大壁画、完全制覇達成だーー！！',
      emphasis: 'highlight',
      durationMs: 6000,
    });
  }

  b.endZone();

  return {
    id: 'mural-showcase',
    title: 'フィナーレ壁画特化コース',
    subtitle: '約5,300枚・2大巨大ドット絵壁画スペシャル',
    description:
      '高速イントロから「富士山と桜（2,816枚）」、さらに夜空に花火が舞う「祝・制覇（2,160枚）」へと連鎖が続く、面倒し壁画鑑賞に特化したスペシャルコース。',
    estimatedDurationSec: 95,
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
