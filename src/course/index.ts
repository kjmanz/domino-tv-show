import type { CourseDefinition, CoursePresetMeta } from '../types/domino';
import { buildFullCourse } from './presets/fullCourse';
import { buildMuralCourse } from './presets/muralCourse';
import { buildQuickCourse } from './presets/quickCourse';

export const COURSE_PRESETS: CoursePresetMeta[] = [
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
    subtitle: '約2,500枚・全ギミック凝縮版',
    description:
      '各ゾーンのハイライトとコンパクト富士壁画を約1分でテンポ良く楽しめる入門コース。',
    approxDominoes: 2500,
    estimatedDurationSec: 70,
    badge: '入門・高速',
  },
  {
    id: 'mural-showcase',
    title: 'フィナーレ壁画特化コース',
    subtitle: '約5,300枚・W巨大ドット絵壁画',
    description:
      '短い導入から「富士山と桜」＆「祝・制覇花火」の2大巨大壁画を一気に味わう壁画スペシャル。',
    approxDominoes: 5300,
    estimatedDurationSec: 95,
    badge: 'W壁画特化',
  },
];

export function buildCourse(courseId: string): CourseDefinition {
  switch (courseId) {
    case 'quick-highlights':
      return buildQuickCourse();
    case 'mural-showcase':
      return buildMuralCourse();
    case 'full-special':
    default:
      return buildFullCourse();
  }
}

export { buildFullCourse, buildQuickCourse, buildMuralCourse };
