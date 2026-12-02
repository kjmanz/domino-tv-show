import type { CourseDefinition } from '../../types/domino';
import {
  CourseBuilder,
  getMuralEntryLead,
  studioGradientColor,
  type Vec3,
} from '../generators/segments';
import type { MuralMatrix } from './muralData';

export interface TextMuralOptions {
  text: string;
  width?: number;
  height?: number;
  bgTop?: string;
  bgBottom?: string;
  textColor?: string;
  accentColor?: string;
}

const RUNWAY_PALETTE = [0xf4efe6, 0xe5d9c5, 0x5c728a, 0xd4a44c] as const;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function parseColorHex(css: string | undefined, fallback: number): number {
  if (!css) return fallback;
  const cleaned = css.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return parseInt(cleaned, 16);
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return (r << 16) | (g << 8) | b;
  }
  return fallback;
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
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

function hash2D(x: number, y: number, seed = 4242): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function quantizeChannel(v: number, step = 12): number {
  return Math.max(0, Math.min(255, Math.round(v / step) * step));
}

function imageDataToMatrix(data: Uint8ClampedArray, width: number, height: number, quantStep = 8): MuralMatrix {
  const matrix: number[][] = [];
  for (let r = 0; r < height; r++) {
    const row: number[] = [];
    for (let c = 0; c < width; c++) {
      const idx = (r * width + c) * 4;
      const cr = quantStep > 1 ? quantizeChannel(data[idx], quantStep) : data[idx];
      const cg = quantStep > 1 ? quantizeChannel(data[idx + 1], quantStep) : data[idx + 1];
      const cb = quantStep > 1 ? quantizeChannel(data[idx + 2], quantStep) : data[idx + 2];
      row.push((cr << 16) | (cg << 8) | cb);
    }
    matrix.push(row);
  }
  return matrix;
}

function addSakuraSparkleAccents(
  matrix: MuralMatrix,
  bgTopHex: number,
  bgBottomHex: number,
  accentHex: number,
): void {
  const rows = matrix.length;
  const cols = matrix[0]?.length ?? 0;
  if (rows < 8 || cols < 8) return;

  const softAccent = lerpHex(accentHex, 0xf7f4ee, 0.35);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
        matrix[r][c] = (c + r) % 2 === 0 ? accentHex : lerpHex(accentHex, bgTopHex, 0.35);
        continue;
      }
      const inEdgeBand = r < 4 || r >= rows - 4 || c < 4 || c >= cols - 4;
      const h = hash2D(c, r, 7331);
      if (inEdgeBand && h > 0.91) {
        matrix[r][c] = h > 0.96 ? softAccent : accentHex;
      } else if (!inEdgeBand && h > 0.988) {
        const bgExpected = lerpHex(bgTopHex, bgBottomHex, r / Math.max(1, rows - 1));
        const cur = matrix[r][c];
        const diff =
          Math.abs(((cur >> 16) & 0xff) - ((bgExpected >> 16) & 0xff)) +
          Math.abs(((cur >> 8) & 0xff) - ((bgExpected >> 8) & 0xff)) +
          Math.abs((cur & 0xff) - (bgExpected & 0xff));
        if (diff < 36) {
          matrix[r][c] = softAccent;
        }
      }
    }
  }
}

/**
 * Renders crisp bold Japanese/ASCII text onto an offscreen 2D canvas with a vertical
 * background gradient and sakura/sparkle accents, returning a row-major `0xRRGGBB` matrix.
 */
export function generateTextMural(options: TextMuralOptions): MuralMatrix {
  const width = clampInt(options.width ?? 64, 16, 120);
  const height = clampInt(options.height ?? 36, 12, 80);
  const bgTopHex = parseColorHex(options.bgTop, 0x1e2c4a);
  const bgBottomHex = parseColorHex(options.bgBottom, 0x3b4d7a);
  const textHex = parseColorHex(options.textColor, 0xf7f4ee);
  const accentHex = parseColorHex(options.accentColor, 0xe8b4be);
  const label = (options.text ?? '').trim() || 'DOMINO';

  if (typeof document === 'undefined') {
    const fallback: MuralMatrix = Array.from({ length: height }, (_, r) =>
      Array.from({ length: width }, () => lerpHex(bgTopHex, bgBottomHex, r / Math.max(1, height - 1))),
    );
    addSakuraSparkleAccents(fallback, bgTopHex, bgBottomHex, accentHex);
    return fallback;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Array.from({ length: height }, (_, r) =>
      Array.from({ length: width }, () => lerpHex(bgTopHex, bgBottomHex, r / Math.max(1, height - 1))),
    );
  }

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, hexToCss(bgTopHex));
  grad.addColorStop(1, hexToCss(bgBottomHex));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Fit bold text inside padded area
  const maxTextW = Math.max(8, width - 8);
  const maxTextH = Math.max(8, height - 10);
  let fontSize = Math.floor(maxTextH * 0.78);
  const fontFamily = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';

  while (fontSize > 8) {
    ctx.font = `900 ${fontSize}px ${fontFamily}`;
    const measured = ctx.measureText(label);
    if (measured.width <= maxTextW) break;
    fontSize -= 1;
  }

  ctx.font = `900 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2) + 0.5;

  // Crisp subtle dark drop shadow for readability at pixel scale
  ctx.fillStyle = hexToCss(lerpHex(bgTopHex, 0x090d16, 0.7));
  ctx.fillText(label, cx + 1, cy + 1);

  ctx.fillStyle = hexToCss(textHex);
  ctx.fillText(label, cx, cy);

  const imgData = ctx.getImageData(0, 0, width, height).data;
  const matrix = imageDataToMatrix(imgData, width, height, 4);
  addSakuraSparkleAccents(matrix, bgTopHex, bgBottomHex, accentHex);
  return matrix;
}

/**
 * Scales an HTMLImageElement or HTMLCanvasElement onto a target grid and quantizes
 * pixel colors into a crisp `0xRRGGBB` matrix.
 */
export function generateImageMural(
  source: HTMLImageElement | HTMLCanvasElement,
  width = 64,
  height = 36,
): MuralMatrix {
  const w = clampInt(width, 16, 120);
  const h = clampInt(height, 12, 80);

  if (typeof document === 'undefined') {
    return Array.from({ length: h }, () => new Array<number>(w).fill(0x28313e));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Array.from({ length: h }, () => new Array<number>(w).fill(0x28313e));
  }

  ctx.fillStyle = '#1b2436';
  ctx.fillRect(0, 0, w, h);

  const srcW =
    source instanceof HTMLCanvasElement ? source.width : source.naturalWidth || source.width || w;
  const srcH =
    source instanceof HTMLCanvasElement ? source.height : source.naturalHeight || source.height || h;

  const scale = Math.min(w / Math.max(1, srcW), h / Math.max(1, srcH));
  const drawW = Math.max(1, srcW * scale);
  const drawH = Math.max(1, srcH * scale);
  const offsetX = (w - drawW) / 2;
  const offsetY = (h - drawH) / 2;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);

  const imgData = ctx.getImageData(0, 0, w, h).data;
  return imageDataToMatrix(imgData, w, h, 12);
}

function sanitizeMuralMatrix(raw: number[][]): MuralMatrix {
  if (!Array.isArray(raw) || raw.length === 0) {
    return generateTextMural({ text: '祝' });
  }
  const maxCols = raw.reduce((m, r) => (Array.isArray(r) ? Math.max(m, r.length) : m), 0);
  if (maxCols === 0) {
    return generateTextMural({ text: '祝' });
  }
  return raw.map((row) => {
    const out: number[] = [];
    for (let c = 0; c < maxCols; c++) {
      const val = Array.isArray(row) ? row[c] : undefined;
      out.push(typeof val === 'number' && Number.isFinite(val) ? (Math.round(val) & 0xffffff) : 0x1e293b);
    }
    return out;
  });
}

/**
 * Wraps any `number[][]` pixel-art matrix into a complete, reliable playable `CourseDefinition`
 * with a short golden-domino runway, V-feeder, confetti, and overhead/dramatic camera cues.
 */
export function buildCustomMuralCourse(matrix: number[][], title: string): CourseDefinition {
  const cleanMatrix = sanitizeMuralMatrix(matrix);
  const rows = cleanMatrix.length;
  const cols = cleanMatrix[0].length;
  const cleanTitle = title.trim() || 'オリジナル壁画コース';

  const b = new CourseBuilder(20261220);

  const muralCenter: Vec3 = [0, 0, -2];
  const entryCol = Math.floor(cols / 2);
  const muralLead = getMuralEntryLead(muralCenter, cleanMatrix, entryCol);

  // Zone 1: Short reliable golden runway feeding straight into the mural V-feeder
  b.beginZone(
    'zone-1',
    1,
    '第1関門 スタートランウェイ',
    '真鍮の1枚目からオリジナル壁画へ一直線！',
  );

  const runwayLen = 8.32; // 16 * 0.52m
  const runwayStart: Vec3 = [muralLead.pos[0], 0, muralLead.pos[2] + runwayLen];
  const runway = b.addStraight(
    runwayStart,
    Math.PI,
    runwayLen,
    (i, n) => studioGradientColor(i / n, RUNWAY_PALETTE),
    undefined,
    { firstSpecial: true },
  );

  b.addCameraCue({
    triggerDominoId: 0,
    mode: 'chase',
    offset: [-3.8, 3.4, 5.2],
    lookAtOffset: [0, 0.5, -2.5],
    transitionSeconds: 0.9,
  });
  b.addCommentaryCue({
    triggerDominoId: 0,
    text: `オリジナル壁画『${cleanTitle}』スタート！あなたの描いたアートが一気に倒れます！！`,
    emphasis: 'highlight',
    durationMs: 4000,
  });
  b.endZone();

  // Zone 2: Custom Mural Finale
  b.beginZone(
    'zone-2',
    2,
    `第2関門 「${cleanTitle}」壁画`,
    `${(rows * cols).toLocaleString()}枚のオリジナルドット絵壁画フィナーレ`,
  );

  const mural = b.addMural(muralCenter, cleanMatrix, runway.lastId, {
    entryCol,
    confettiGimmickId: 'custom-mural-confetti',
    frameColor: 0x242e3d,
  });

  const camHeight = Math.max(18, Math.max(cols * 0.48, rows * 0.82));
  b.addCameraCue({
    triggerDominoId: mural.firstId,
    mode: 'overhead',
    position: [muralCenter[0], camHeight, muralCenter[2] + Math.max(12, rows * 0.45)],
    lookAt: muralCenter,
    transitionSeconds: 1.6,
  });
  b.addCommentaryCue({
    triggerDominoId: mural.firstId,
    text: `V字フィーダー全開！『${cleanTitle}』の壁画が鮮やかに浮かび上がるーー！！`,
    emphasis: 'highlight',
    durationMs: 4800,
  });

  const confetti = b.gimmicks.find((g) => g.id === 'custom-mural-confetti');
  if (confetti) {
    b.addCameraCue({
      triggerDominoId: confetti.triggerDominoId,
      mode: 'dramatic_slow',
      position: [muralCenter[0] + cols * 0.22, camHeight * 0.72, muralCenter[2] + rows * 0.52],
      lookAt: muralCenter,
      transitionSeconds: 1.2,
      slowMotionScale: 0.55,
      slowMotionDurationSec: 2.2,
    });
    b.addCommentaryCue({
      triggerDominoId: confetti.triggerDominoId,
      text: `オリジナル壁画『${cleanTitle}』完全制覇！！おめでとうございます！！`,
      emphasis: 'highlight',
      durationMs: 5500,
    });
  }

  b.endZone();

  return {
    id: 'custom-mural',
    title: cleanTitle,
    subtitle: `${cols}×${rows}（${(cols * rows).toLocaleString()}枚）オリジナル壁画`,
    description: `ユーザーが作成した「${cleanTitle}」のピクセル壁画（${cols}列×${rows}行）をドミノ連鎖で一斉展開するカスタムコース。`,
    estimatedDurationSec: Math.max(25, Math.round(18 + rows * 0.45)),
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
