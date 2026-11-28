import type { CourseDefinition, CoursePresetMeta } from '../types/domino';
import { buildDominoMonumentsCourse } from './presets/dominoMonumentsCourse';
import { buildFullCourse } from './presets/fullCourse';
import { buildMuralCourse } from './presets/muralCourse';
import { buildQuickCourse } from './presets/quickCourse';
import { buildWorldHeritageCourse } from './presets/worldHeritageCourse';

export const COURSE_PRESETS: CoursePresetMeta[] = [
  {
    id: 'domino-monuments',
    title: 'ドミノ建築・世界遺産大崩壊',
    subtitle: '全8関門・8大ドミノ建造物連続崩壊＋4,200枚壁画',
    description:
      'ドミノ積み木で組み上げた鳥居・五重塔・姫路城・ピラミッド・コロッセオ・凱旋門・エッフェル塔・東京タワーを次々と崩落させ、富士山パノラマ壁画へ至る新特番コース。',
    approxDominoes: 16500,
    estimatedDurationSec: 320,
    badge: '新・建造物崩壊',
  },
  {
    id: 'world-heritage',
    title: '世界遺産＆日本名所ツアー',
    subtitle: '全8関門・約2.2万枚のグランドワールドツアー',
    description:
      '京都・姫路城・欧州運河・コロッセオ・凱旋門＆エッフェル塔・ピラミッド・タージマハル・東京タワーと4,200枚の富士山パノラマ壁画を巡る超大作。',
    approxDominoes: 21760,
    estimatedDurationSec: 360,
    badge: '超大作・2.2万枚',
  },
  {
    id: 'full-special',
    title: '王道特番フルコース',
    subtitle: '全6関門・10,000枚超の完全特番',
    description:
      '12連シンクロ分岐、立体スカイブリッジ、鉄球＆シーソー、12重スパイラル＆タワー崩壊、富士山と桜の巨大壁画まで完全収録。',
    approxDominoes: 10200,
    estimatedDurationSec: 210,
    badge: '看板・1万枚超',
  },
  {
    id: 'quick-highlights',
    title: 'サクッと見どころコース',
    subtitle: '約2,600枚・全ギミック凝縮版',
    description:
      '各ゾーンのハイライトとコンパクト富士壁画を約1分でテンポ良く楽しめる入門コース。',
    approxDominoes: 2640,
    estimatedDurationSec: 70,
    badge: '入門・高速',
  },
  {
    id: 'mural-showcase',
    title: 'フィナーレ壁画特化コース',
    subtitle: '約5,300枚・W巨大ドット絵壁画',
    description:
      '短い導入から「富士山と桜」＆「祝・制覇花火」の2大巨大壁画を一気に味わう壁画スペシャル。',
    approxDominoes: 5340,
    estimatedDurationSec: 95,
    badge: 'W壁画特化',
  },
];

export function buildCourse(courseId: string): CourseDefinition {
  switch (courseId) {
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
  buildWorldHeritageCourse,
  buildFullCourse,
  buildQuickCourse,
  buildMuralCourse,
};
