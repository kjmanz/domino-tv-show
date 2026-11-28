import type { CourseDefinition } from '../../types/domino';
import {
  CourseBuilder,
  DOMINO_STEP,
  getMuralEntryLead,
  hslToHex,
  paletteColor,
  studioGradientColor,
  type Vec3,
} from '../generators/segments';
import { FUJI_SAKURA_MURAL } from '../murals/muralData';

const ZONE1_PALETTE = [0xf4efe6, 0xe5d9c5, 0x5c728a, 0x7d9687] as const;
const STUDIO_CONNECTOR_PALETTE = [0xf4efe6, 0xe5d9c5, 0x7d9687, 0x5c728a] as const;
const ZONE3_PALETTE = [0xf4efe6, 0xcba16a, 0x475569] as const;
const ZONE4_PALETTE = [0x5e768e, 0xe3d6c0, 0x46505e] as const;
const ZONE5_SPIRAL_PALETTE = [0xf4efe6, 0xe3d6c0, 0x5c728a, 0x2e4363] as const;

export function buildFullCourse(): CourseDefinition {
  const b = new CourseBuilder(20261128);

  // =========================================================================
  // ZONE 1: Start & Long Runway (West-North sector: x in [-66, -20], z in [-50, -6])
  // =========================================================================
  b.beginZone(
    'zone-1',
    1,
    '第1関門 スタート＆ロングランウェイ',
    '真鍮の1枚目から一気に加速する王道スタジオウェーブ',
  );

  // Hero straight runway heading +Z from (-78, 0, -51)
  const heroRun = b.addStraight(
    [-78, 0, -51],
    0,
    44,
    (i, n) => studioGradientColor(i / n, ZONE1_PALETTE),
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
    text: 'さあ始まりました『THE 史上最大ドミノ倒し』！黄金の1枚目が今、倒れたーー！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  // High-density 30-pass serene wooden-studio serpentine across x: -78..-29, z: -53..-7
  let curPos = heroRun.endPos;
  let curYaw = heroRun.endYaw;
  let tailId = heroRun.lastId;

  const passes = 30;
  const turnRadius = 0.82; // 1.64 unit lane pitch
  for (let p = 0; p < passes; p++) {
    const turnSign = p % 2 === 0 ? 1 : -1;
    const cStart = paletteColor(ZONE1_PALETTE, p);
    const cEnd = paletteColor(ZONE1_PALETTE, p + 1);
    const uTurn = b.addArc(curPos, curYaw, turnRadius, turnSign * Math.PI, (i, n) =>
      studioGradientColor(i / n, [cStart, cEnd]),
    tailId);
    const straightLen = p === passes - 1 ? 20 : 46;
    const leg = b.addStraight(
      uTurn.endPos,
      uTurn.endYaw,
      straightLen,
      (i, n) => studioGradientColor(i / n, [cEnd, paletteColor(ZONE1_PALETTE, p + 2)]),
      uTurn.lastId,
      { includeStart: false },
    );
    curPos = leg.endPos;
    curYaw = leg.endYaw;
    tailId = leg.lastId;

    if (p === 1) {
      b.addCameraCue({
        triggerDominoId: uTurn.firstId,
        mode: 'chase',
        offset: [-9.5, 11.5, -12.0],
        lookAtOffset: [2.0, 0.4, 1.0],
        transitionSeconds: 1.8,
      });
      b.addCommentaryCue({
        triggerDominoId: uTurn.firstId,
        text: '美しいスタジオウェーブ！木製ドミノがスタジオ西側を猛スピードで駆け抜けていきます！',
        emphasis: 'normal',
        durationMs: 3600,
      });
    }
  }

  // Turn east (+X, +Math.PI/2 from +Z) past serpentine into clear corridor before S-slalom
  const z1TurnRight = b.addArc(
    curPos,
    curYaw,
    2.4,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, ZONE1_PALETTE),
    tailId,
  );
  const z1Slalom = b.addSlalom(
    z1TurnRight.endPos,
    z1TurnRight.endYaw,
    9,
    1.4,
    1.0,
    (i, n) => studioGradientColor(i / n, ZONE1_PALETTE),
    z1TurnRight.lastId,
  );

  const z1Exit = b.addConnectorCurve(
    z1Slalom.endPos,
    z1Slalom.endYaw,
    [-16 - DOMINO_STEP, 0, -40],
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z1Slalom.lastId,
  );
  tailId = z1Exit.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 2: Multi-lane Synchronized Branches (North-East: x in [-16, +56], z in [-48, -4])
  // =========================================================================
  b.beginZone(
    'zone-2',
    2,
    '第2関門 分岐＆シンクロレーン',
    'ハート分岐・4連ウェーブ・ダブルダイヤ・12連グランドリボン',
  );

  // Single entry domino for Zone 2 so jumpToZone('zone-2') fans cleanly into both heart lanes
  const heartSplitId = b.addDomino([-16, 0, -40], Math.PI / 2, 0xd4a44c, { isSpecial: true });
  b.link(tailId, heartSplitId);

  // 2-lane Heart Split & Rejoin (x: -16 -> +16 at z = -40): Dusty Rose & Warm Cream
  const heart = b.addMultiLaneSection(
    [-16, 0, -40],
    Math.PI / 2,
    32,
    2,
    (u, lane) => {
      const sign = lane === 0 ? 1 : -1;
      const lobe = Math.pow(Math.sin(Math.PI * u), 0.75) * (3.6 + 1.4 * Math.sin(Math.PI * u * 2));
      return sign * Math.max(0.3, Math.abs(lobe));
    },
    (lane, i, n) =>
      studioGradientColor(i / n, lane === 0 ? [0xc98484, 0xf4efe6] : [0xf4efe6, 0xc98484]),
    heartSplitId,
  );

  b.addCameraCue({
    triggerDominoId: heartSplitId,
    mode: 'overhead',
    position: [12, 24, -22],
    lookAt: [12, 0, -34],
    transitionSeconds: 1.5,
  });
  b.addCommentaryCue({
    triggerDominoId: heartSplitId,
    text: '第2関門突入！左右対称のハート分岐が見事にシンクロして進みます！',
    emphasis: 'highlight',
    durationMs: 3800,
  });

  const z2Bridge1 = b.addStraight(heart.endPos, heart.endYaw, 2.0, () => 0xc98484, heart.lastId, {
    includeStart: false,
  });

  // 4-lane Synchronized Wave (x: +18 -> +54 at z = -40): Slate, Sage, Warm Sand, Dusty Terracotta
  const wave4Palette = [0x5c728a, 0x7e9988, 0xd8c3a5, 0xc28672] as const;
  const wave4 = b.addMultiLaneSection(
    z2Bridge1.endPos,
    Math.PI / 2,
    36,
    4,
    (u, lane) => {
      const base = [-5.4, -1.8, 1.8, 5.4][lane];
      return base + 1.5 * Math.sin(u * Math.PI * 4);
    },
    (lane) => wave4Palette[lane],
    z2Bridge1.lastId,
  );

  b.addHappeningCandidate(wave4.ids[Math.floor(wave4.ids.length * 0.45)]);

  // 180° U-turn from (54, 0, -40) facing +X -> (54, 0, -24) facing -X
  const z2Turn1 = b.addArc(wave4.endPos, wave4.endYaw, 8.0, -Math.PI, (i, n) =>
    studioGradientColor(i / n, [0xc28672, 0xf3eee6]),
  wave4.lastId);

  // 4-lane Nested Diamond Cross (x: +54 -> +4 at z = -24, heading -X): Ivory / Warm Gray / Slate / Charcoal
  const diamondPalette = [0xf3eee6, 0xb8c0c8, 0x64748b, 0x3d4654] as const;
  const diamond4 = b.addMultiLaneSection(
    z2Turn1.endPos,
    z2Turn1.endYaw,
    50,
    4,
    (u, lane) => {
      const tent = 1 - Math.abs(2 * u - 1);
      const scale = [-7.0, -2.9, 2.9, 7.0][lane];
      return scale * tent;
    },
    (lane) => diamondPalette[lane],
    z2Turn1.lastId,
  );

  b.addCommentaryCue({
    triggerDominoId: diamond4.firstId,
    text: '4レーンの幾何学ダイヤモンド交差！一糸乱れぬ同時倒壊だーー！',
    emphasis: 'normal',
    durationMs: 3600,
  });

  // 180° U-turn from (4, 0, -24) facing -X -> (4, 0, -10) facing +X
  const z2Turn2 = b.addArc(diamond4.endPos, diamond4.endYaw, 7.0, Math.PI, (i, n) =>
    studioGradientColor(i / n, [0x64748b, 0xf4efe6]),
  diamond4.lastId);

  // 12-lane Grand Parallel Ribbon (x: +4 -> +54 at z = -10, heading +X): serene slate-to-ivory ombre
  const fan12 = b.addMultiLaneSection(
    z2Turn2.endPos,
    z2Turn2.endYaw,
    50,
    12,
    (u, lane) => {
      const spread = (lane - 5.5) * 1.1;
      return spread + 0.55 * Math.sin(u * Math.PI * 3);
    },
    (lane) => hslToHex(205 + lane * 2, 0.24, 0.42 + (lane / 11) * 0.42),
    z2Turn2.lastId,
  );

  b.addCameraCue({
    triggerDominoId: fan12.firstId,
    mode: 'overhead',
    position: [28, 22, 6],
    lookAt: [28, 0, -10],
    transitionSeconds: 1.4,
  });

  // Curve smoothly onto Zone 3 start at (+58, 0, -2) heading +Z (yaw = 0)
  const z2Exit = b.addConnectorCurve(
    fan12.endPos,
    fan12.endYaw,
    [58, 0, -2],
    0,
    (i, n) => studioGradientColor(i / n, [0xf4efe6, 0xcba16a]),
    fan12.lastId,
  );
  tailId = z2Exit.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 3: 3D Ascending Staircase, Sky Bridge & Ramp (x: +40..+58, z: -2..+50)
  // =========================================================================
  b.beginZone(
    'zone-3',
    3,
    '第3関門 立体階段＆スカイブリッジ',
    '地上3.5mへ駆け上がる木組階段と天空のスカイブリッジ',
  );

  const z3EntryId = tailId;
  b.addCameraCue({
    triggerDominoId: z3EntryId,
    mode: 'fixed',
    position: [44, 6.5, 16],
    lookAt: [58, 2.5, 17],
    transitionSeconds: 1.3,
  });
  b.addCommentaryCue({
    triggerDominoId: z3EntryId,
    text: 'さあ第3関門！急勾配の木組階段を一気に駆け上がっていきます！！',
    emphasis: 'highlight',
    durationMs: 4000,
  });

  const bridge = b.addStaircaseBridgeRamp(
    z2Exit.endPos,
    {
      stairSteps: 22,
      stepRise: 0.16,
      stepRun: 0.52,
      bridgeLength: 22,
      rampLength: 14,
      colorFn: (i) => paletteColor(ZONE3_PALETTE, i),
    },
    tailId,
  );
  tailId = bridge.lastId;

  b.addHappeningCandidate(bridge.ids[Math.floor(bridge.ids.length * 0.5)]);

  // Scenic serpentine return in x: +40..+54, z: +4..+48
  let z3Pos = bridge.endPos;
  let z3Yaw = bridge.endYaw;
  for (let p = 0; p < 5; p++) {
    const sign = p % 2 === 0 ? -1 : 1;
    const t = b.addArc(z3Pos, z3Yaw, 1.35, sign * Math.PI, (i, n) =>
      studioGradientColor(i / n, ZONE3_PALETTE),
    tailId);
    const leg = b.addStraight(
      t.endPos,
      t.endYaw,
      38,
      (i, n) => studioGradientColor(i / n, [ZONE3_PALETTE[p % 3], ZONE3_PALETTE[(p + 1) % 3]]),
      t.lastId,
      { includeStart: false },
    );
    z3Pos = leg.endPos;
    z3Yaw = leg.endYaw;
    tailId = leg.lastId;
  }

  const z3ToZ4 = b.addConnectorCurve(
    z3Pos,
    z3Yaw,
    [28, 0, 2],
    0,
    (i, n) => studioGradientColor(i / n, ZONE4_PALETTE),
    tailId,
  );
  tailId = z3ToZ4.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 4: Rube Goldberg Connectors (ball_run & seesaw) (x: +10..+32, z: +2..+48)
  // =========================================================================
  b.beginZone(
    'zone-4',
    4,
    '第4関門 カラクリ連動ギミック',
    '鉄球転がし＆シーソー反転！ピタゴラ的連鎖ゾーン',
  );

  b.addCameraCue({
    triggerDominoId: tailId,
    mode: 'fixed',
    position: [17, 4.8, 12],
    lookAt: [28, 1.0, 12],
    transitionSeconds: 1.2,
  });
  b.addCommentaryCue({
    triggerDominoId: tailId,
    text: '第4関門はカラクリギミック！まずは高台から鉄球が転がり落ちるーー！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  const ballRun = b.addBallRunGimmick(
    z3ToZ4.endPos,
    tailId,
    'gimmick-ball-run-1',
    (i, n) => studioGradientColor(i / Math.max(1, n), ZONE4_PALETTE),
  );

  const z4MidSlalom = b.addSlalom(
    ballRun.endPos,
    ballRun.endYaw,
    12,
    1.2,
    1.0,
    (i, n) => studioGradientColor(i / n, ZONE4_PALETTE),
    ballRun.lastId,
  );

  b.addCameraCue({
    triggerDominoId: z4MidSlalom.ids[Math.floor(z4MidSlalom.ids.length * 0.5)],
    mode: 'fixed',
    position: [19, 3.6, 35],
    lookAt: [28, 0.5, 34],
    transitionSeconds: 1.0,
  });
  b.addCommentaryCue({
    triggerDominoId: z4MidSlalom.lastId,
    text: '続いてシーソー反転トリガー！見事に次の列へバトンを渡せるか！？',
    emphasis: 'normal',
    durationMs: 3600,
  });

  const seesaw = b.addSeesawGimmick(
    z4MidSlalom.endPos,
    z4MidSlalom.lastId,
    'gimmick-seesaw-1',
    (i, n) => studioGradientColor(i / Math.max(1, n), [0xe3d6c0, 0x5e768e]),
  );

  // 6-pass run across x: +25..+11, z: +10..+48 before entering Zone 5 spiral
  let z4Pos = seesaw.endPos;
  let z4Yaw = seesaw.endYaw;
  tailId = seesaw.lastId;
  for (let p = 0; p < 6; p++) {
    const sign = p % 2 === 0 ? -1 : 1;
    const t = b.addArc(z4Pos, z4Yaw, p === 0 ? 1.65 : 1.15, sign * Math.PI, (i, n) =>
      studioGradientColor(i / n, ZONE4_PALETTE),
    tailId);
    const leg = b.addStraight(
      t.endPos,
      t.endYaw,
      32,
      (i, n) => studioGradientColor(i / n, [ZONE4_PALETTE[p % 3], ZONE4_PALETTE[(p + 1) % 3]]),
      t.lastId,
      { includeStart: false },
    );
    z4Pos = leg.endPos;
    z4Yaw = leg.endYaw;
    tailId = leg.lastId;
    if (p === 2) {
      b.addHappeningCandidate(leg.ids[Math.floor(leg.ids.length * 0.55)]);
    }
  }

  // Curve cleanly into Zone 5 spiral outer rim (+10.5, 0, +22) heading -Z (yaw = Math.PI)
  const z4ToZ5 = b.addConnectorCurve(
    z4Pos,
    z4Yaw,
    [10.5, 0, 22 + DOMINO_STEP],
    Math.PI,
    (i, n) => studioGradientColor(i / n, [0x46505e, 0xf4efe6]),
    tailId,
  );
  tailId = z4ToZ5.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 5: Giant Inward Archimedean Spiral & Tower Collapse (center: [-4, 0, +22])
  // =========================================================================
  b.beginZone(
    'zone-5',
    5,
    '第5関門 巨大スパイラル＆タワー崩壊',
    '12重の渦巻きが中央へ収束！圧巻の72ブロックタワー大崩壊',
  );

  const spiralCenter: Vec3 = [-4, 0, 22];
  b.addCameraCue({
    triggerDominoId: tailId,
    mode: 'overhead',
    position: [-4, 25, 36],
    lookAt: spiralCenter,
    transitionSeconds: 1.6,
  });
  b.addCommentaryCue({
    triggerDominoId: tailId,
    text: '第5関門！巨大な12重の渦巻きが中央のタワーへと吸い込まれていきます！！',
    emphasis: 'highlight',
    durationMs: 4200,
  });

  const spiral = b.addSpiralAndTower(
    spiralCenter,
    {
      outerRadius: 14.5,
      innerRadius: 2.5,
      turns: 12,
      startAngle: 0,
      clockwise: false,
      gimmickId: 'gimmick-tower-1',
      colorFn: (i, n) => studioGradientColor(i / n, ZONE5_SPIRAL_PALETTE),
      towerLayers: 12,
      towerRadius: 1.05,
    },
    tailId,
  );

  b.addHappeningCandidate(spiral.ids[Math.floor(spiral.ids.length * 0.35)]);

  // Dramatic slow-motion cue right before the spiral hits the central tower!
  const towerCueIdx = Math.max(0, spiral.ids.length - 16);
  const towerTriggerCueId = spiral.ids[towerCueIdx];
  b.addCameraCue({
    triggerDominoId: towerTriggerCueId,
    mode: 'dramatic_slow',
    position: [-12, 4.6, 31],
    lookAt: [-4, 1.8, 22],
    transitionSeconds: 0.7,
    slowMotionScale: 0.28,
    slowMotionDurationSec: 3.8,
  });
  b.addCommentaryCue({
    triggerDominoId: towerTriggerCueId,
    text: '決定的瞬間！タワーが崩れる！！スローモーションでご覧くださいーー！！',
    emphasis: 'alert',
    durationMs: 4200,
  });

  // Route south around the mural frame before entering Zone 6 bottom-center lead
  const muralCenter: Vec3 = [-52, 0, 16];
  const muralLead = getMuralEntryLead(muralCenter, FUJI_SAKURA_MURAL, 32);
  const z5ExitSouthTurn = b.addArc(
    spiral.endPos,
    spiral.endYaw,
    2.4,
    Math.PI / 2,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    spiral.lastId,
  );
  const z5ExitSouthLeg = b.addStraight(
    z5ExitSouthTurn.endPos,
    z5ExitSouthTurn.endYaw,
    8.5,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z5ExitSouthTurn.lastId,
    { includeStart: false },
  );
  const z5ToZ6 = b.addConnectorCurve(
    z5ExitSouthLeg.endPos,
    z5ExitSouthLeg.endYaw,
    muralLead.pos,
    muralLead.yaw,
    (i, n) => studioGradientColor(i / n, STUDIO_CONNECTOR_PALETTE),
    z5ExitSouthLeg.lastId,
  );
  tailId = z5ToZ6.lastId;
  b.endZone();

  // =========================================================================
  // ZONE 6: Finale Giant Pixel-Art Wall (Fuji & Sakura, 64x44 = 2,816 dominoes)
  // =========================================================================
  b.beginZone(
    'zone-6',
    6,
    '第6関門 フィナーレ「富士山と桜」巨大壁画',
    '2,816枚が波のように倒れ、日本の絶景が完成する感動のクライマックス',
  );

  const mural = b.addMural(muralCenter, FUJI_SAKURA_MURAL, tailId, {
    entryCol: 32,
    confettiGimmickId: 'gimmick-confetti-1',
    frameColor: 0x28313e,
  });

  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [-52, 33, 38],
    lookAt: muralCenter,
    transitionSeconds: 2.0,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: 'ついに最終関門！2,816枚の巨大壁画へ突入！何が描かれているのかーー！？',
    emphasis: 'highlight',
    durationMs: 4500,
  });

  const confettiGimmick = b.gimmicks.find((g) => g.id === 'gimmick-confetti-1');
  if (confettiGimmick) {
    b.addCommentaryCue({
      triggerDominoId: confettiGimmick.triggerDominoId,
      text: '見事！！霊峰・富士と桜の大絵巻が完成だーー！！紙吹雪が舞うグランドフィナーレ！！',
      emphasis: 'highlight',
      durationMs: 6000,
    });
  }

  b.endZone();

  return {
    id: 'full-special',
    title: '王道特番フルコース',
    subtitle: '全6ゾーン・10,000枚超の完全特番スペシャル',
    description:
      '黄金の1枚目から始まり、12連シンクロ分岐、立体スカイブリッジ、鉄球＆シーソー、12重スパイラル＆タワー崩壊、そして富士山と桜の巨大ドット絵壁画まで全6関門を完全網羅した看板コース。',
    estimatedDurationSec: 210,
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
