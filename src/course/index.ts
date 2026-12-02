import type { CourseDefinition, CoursePresetMeta } from '../types/domino';
import { buildDominoMonumentsCourse } from './presets/dominoMonumentsCourse';
import { buildFullCourse } from './presets/fullCourse';
import { buildMuralCourse } from './presets/muralCourse';
import { buildMusicDominoCourse } from './presets/musicDominoCourse';
import { buildQuickCourse } from './presets/quickCourse';
import { buildWorldHeritageCourse } from './presets/worldHeritageCourse';

export const COURSE_PRESETS: CoursePresetMeta[] = [
  {
    id: 'domino-monuments',
    title: 'ドミノ建築・世界遺産大崩壊',
    subtitle: '全8関門・8大ドミノ建造物連続崩壊＋4,200枚壁画',
    description:
      'ドミノ積み木で組み上げた鳥居・五重塔・姫路城・ピラミッド・コロッセオ・凱旋門・エッフェル塔・東京タワーを次々と崩落させ、富士山パノラマ壁画へ至る新特番コース。',
    approxDominoes: 10084,
    estimatedDurationSec: 320,
    badge: '建造物崩壊',
    monumentBlocks: 2739,
  },
  {
    id: 'music-melody',
    title: 'ミュージック・ドミノ＆巨大化連鎖',
    subtitle: '全5関門・6種の木琴メロディ＆3連巨大化連鎖＋音符壁画',
    description:
      'きらきら星・歓喜の歌・カノンなど6基の木琴メロディランと、最大3.6mへ増幅する3基のドミノアンプリファイアが連動し、2,432枚の音符パノラマ壁画で締めくくる音楽特番コース。',
    approxDominoes: 4880,
    estimatedDurationSec: 175,
    badge: '新・音楽＆巨大化',
    monumentBlocks: 0,
  },
  {
    id: 'world-heritage',
    title: '世界遺産＆日本名所ツアー',
    subtitle: '全8関門・約1.9万枚のグランドワールドツアー',
    description:
      '京都・姫路城・欧州運河・コロッセオ・凱旋門＆エッフェル塔・ピラミッド・タージマハル・東京タワーと4,200枚の富士山パノラマ壁画を巡る超大作。',
    approxDominoes: 19202,
    estimatedDurationSec: 360,
    badge: '超大作・1.9万枚',
    monumentBlocks: 72,
  },
  {
    id: 'full-special',
    title: '王道特番フルコース',
    subtitle: '全6関門・10,000枚超の完全特番',
    description:
      '12連シンクロ分岐、立体スカイブリッジ、鉄球＆シーソー、12重スパイラル＆タワー崩壊、富士山と桜の巨大壁画まで完全収録。',
    approxDominoes: 10052,
    estimatedDurationSec: 210,
    badge: '看板・1万枚超',
    monumentBlocks: 72,
  },
  {
    id: 'quick-highlights',
    title: 'サクッと見どころコース',
    subtitle: '約2,600枚・全ギミック凝縮版',
    description:
      '各ゾーンのハイライトとコンパクト富士壁画を約1分でテンポ良く楽しめる入門コース。',
    approxDominoes: 2615,
    estimatedDurationSec: 70,
    badge: '入門・高速',
    monumentBlocks: 72,
  },
  {
    id: 'mural-showcase',
    title: 'フィナーレ壁画特化コース',
    subtitle: '約5,500枚・W巨大ドット絵壁画',
    description:
      '短い導入から「富士山と桜」＆「祝・制覇花火」の2大巨大壁画を一気に味わう壁画スペシャル。',
    approxDominoes: 5492,
    estimatedDurationSec: 95,
    badge: 'W壁画特化',
    monumentBlocks: 0,
  },
];

export function buildCourse(courseId: string): CourseDefinition {
  switch (courseId) {
    case 'music-melody':
      return buildMusicDominoCourse();
    case 'world-heritage':
      return buildWorldHeritageCourse();
    case 'full-special':
      return buildFullCourse();
    case 'quick-highlights':
      return buildQuickCourse();
    case 'mural-showcase':
      return buildMuralCourse();
    case 'domino-monuments':
    default:
      return buildDominoMonumentsCourse();
  }
}

export {
  buildDominoMonumentsCourse,
  buildMusicDominoCourse,
  buildWorldHeritageCourse,
  buildFullCourse,
  buildQuickCourse,
  buildMuralCourse,
};
