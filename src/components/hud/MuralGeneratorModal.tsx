import { useEffect, useRef, useState } from 'react';
import { Grid, Image as ImageIcon, Sparkles, Type, Upload, X } from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';

type MuralTab = 'text' | 'image';
type GridSizeKey = '64x36' | '80x44';
type ThemeId = 'fuji' | 'sakura' | 'neon' | 'gold';

interface GridDimensions {
  cols: number;
  rows: number;
  label: string;
}

const GRID_SIZES: Record<GridSizeKey, GridDimensions> = {
  '64x36': { cols: 64, rows: 36, label: '64 × 36 (2,304枚)' },
  '80x44': { cols: 80, rows: 44, label: '80 × 44 (3,520枚)' },
};

interface MuralThemePreset {
  id: ThemeId;
  label: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  textColor: string;
  strokeColor: string;
  swatch: string;
}

const MURAL_THEMES: MuralThemePreset[] = [
  {
    id: 'fuji',
    label: '富士山サンライズ',
    bgTop: '#0f172a',
    bgBottom: '#ea580c',
    accent: '#fbbf24',
    textColor: '#ffffff',
    strokeColor: '#7c2d12',
    swatch: 'from-slate-900 via-rose-500 to-amber-400',
  },
  {
    id: 'sakura',
    label: '桜ピンク',
    bgTop: '#4c0519',
    bgBottom: '#f472b6',
    accent: '#fdf2f8',
    textColor: '#fff1f2',
    strokeColor: '#831843',
    swatch: 'from-rose-950 via-pink-500 to-pink-200',
  },
  {
    id: 'neon',
    label: 'ナイトネオン',
    bgTop: '#020617',
    bgBottom: '#1e1b4b',
    accent: '#22d3ee',
    textColor: '#38bdf8',
    strokeColor: '#c026d3',
    swatch: 'from-slate-950 via-indigo-900 to-cyan-400',
  },
  {
    id: 'gold',
    label: 'ゴールド',
    bgTop: '#1c1917',
    bgBottom: '#78350f',
    accent: '#fde047',
    textColor: '#fef08a',
    strokeColor: '#451a03',
    swatch: 'from-stone-900 via-amber-700 to-yellow-300',
  },
];

function quantizeChannel(val: number, step = 16): number {
  return Math.min(255, Math.max(0, Math.round(val / step) * step));
}

function rgbToHexInt(r: number, g: number, b: number): number {
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

function imageDataToMatrix(
  data: Uint8ClampedArray,
  cols: number,
  rows: number,
  quantize: boolean
): number[][] {
  const matrix: number[][] = [];
  for (let row = 0; row < rows; row++) {
    const rowArr: number[] = [];
    for (let col = 0; col < cols; col++) {
      const idx = (row * cols + col) * 4;
      const alpha = data[idx + 3] / 255;
      const rawR = Math.round(data[idx] * alpha + 15 * (1 - alpha));
      const rawG = Math.round(data[idx + 1] * alpha + 23 * (1 - alpha));
      const rawB = Math.round(data[idx + 2] * alpha + 42 * (1 - alpha));
      const r = quantize ? quantizeChannel(rawR, 24) : rawR;
      const g = quantize ? quantizeChannel(rawG, 24) : rawG;
      const b = quantize ? quantizeChannel(rawB, 24) : rawB;
      rowArr.push(rgbToHexInt(r, g, b));
    }
    matrix.push(rowArr);
  }
  return matrix;
}

function generateTextMuralMatrix(
  rawText: string,
  dims: GridDimensions,
  theme: MuralThemePreset
): number[][] {
  const { cols, rows } = dims;
  const offscreen = document.createElement('canvas');
  offscreen.width = cols;
  offscreen.height = rows;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return [];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, rows);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cols, rows);

  // Decorative accent dots (deterministic pattern)
  ctx.fillStyle = theme.accent;
  for (let i = 0; i < 18; i++) {
    const x = Math.round(((i * 37 + 11) % (cols - 4)) + 2);
    const y = Math.round(((i * 19 + 5) % (rows - 4)) + 2);
    if (y < Math.floor(rows * 0.28) || y > Math.floor(rows * 0.78)) {
      ctx.globalAlpha = 0.7;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;

  // Border frame accent
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, cols - 1, rows - 1);

  // Text rendering
  const display = rawText.trim() || 'DOMINO';
  const lines = display.split(/\n/).filter(Boolean);
  const lineCount = Math.max(1, lines.length);
  const maxWidth = cols - 8;
  let fontSize = Math.floor((rows * 0.62) / lineCount);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  while (fontSize > 7) {
    ctx.font = `900 ${fontSize}px "Noto Sans JP", sans-serif`;
    const widest = Math.max(
      ...lines.map((line) => ctx.measureText(line).width)
    );
    if (widest <= maxWidth) break;
    fontSize -= 1;
  }

  ctx.font = `900 ${fontSize}px "Noto Sans JP", sans-serif`;
  const lineHeight = fontSize * 1.15;
  const startY = rows / 2 - ((lineCount - 1) * lineHeight) / 2;

  lines.forEach((line, i) => {
    const y = startY + i * lineHeight;
    ctx.lineWidth = Math.max(1.5, fontSize * 0.14);
    ctx.strokeStyle = theme.strokeColor;
    ctx.strokeText(line, cols / 2, y);
    ctx.fillStyle = theme.textColor;
    ctx.fillText(line, cols / 2, y);
  });

  const imgData = ctx.getImageData(0, 0, cols, rows).data;
  return imageDataToMatrix(imgData, cols, rows, false);
}

function renderMatrixPreview(canvas: HTMLCanvasElement, matrix: number[][]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || matrix.length === 0 || matrix[0].length === 0) return;

  const rows = matrix.length;
  const cols = matrix[0].length;
  const cellSize = 6;
  canvas.width = cols * cellSize;
  canvas.height = rows * cellSize;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hex = matrix[r][c];
      const red = (hex >> 16) & 0xff;
      const green = (hex >> 8) & 0xff;
      const blue = hex & 0xff;
      ctx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      ctx.fillRect(
        c * cellSize + 0.5,
        r * cellSize + 0.5,
        cellSize - 1,
        cellSize - 1
      );
    }
  }
}

export function MuralGeneratorModal() {
  const muralModalOpen = useBroadcastStore((s) => s.muralModalOpen);
  const setMuralModalOpen = useBroadcastStore((s) => s.setMuralModalOpen);
  const handlers = useBroadcastStore((s) => s.handlers);

  const [tab, setTab] = useState<MuralTab>('text');
  const [textInput, setTextInput] = useState('祝！完全制覇');
  const [gridSize, setGridSize] = useState<GridSizeKey>('64x36');
  const [themeId, setThemeId] = useState<ThemeId>('fuji');
  const [imageName, setImageName] = useState('');
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [matrix, setMatrix] = useState<number[][]>([]);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!muralModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMuralModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [muralModalOpen, setMuralModalOpen]);

  useEffect(() => {
    if (!muralModalOpen) return;
    const dims = GRID_SIZES[gridSize];

    if (tab === 'text') {
      const theme =
        MURAL_THEMES.find((t) => t.id === themeId) ?? MURAL_THEMES[0];
      const next = generateTextMuralMatrix(textInput, dims, theme);
      setMatrix(next);
      return;
    }

    if (!loadedImage) {
      setMatrix([]);
      return;
    }

    const offscreen = document.createElement('canvas');
    offscreen.width = dims.cols;
    offscreen.height = dims.rows;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, dims.cols, dims.rows);

    // Cover-fit image into grid
    const scale = Math.max(
      dims.cols / loadedImage.width,
      dims.rows / loadedImage.height
    );
    const drawW = loadedImage.width * scale;
    const drawH = loadedImage.height * scale;
    const drawX = (dims.cols - drawW) / 2;
    const drawY = (dims.rows - drawH) / 2;
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);

    const imgData = ctx.getImageData(0, 0, dims.cols, dims.rows).data;
    setMatrix(imageDataToMatrix(imgData, dims.cols, dims.rows, true));
  }, [muralModalOpen, tab, textInput, gridSize, themeId, loadedImage]);

  useEffect(() => {
    if (!muralModalOpen || !previewCanvasRef.current || matrix.length === 0) {
      return;
    }
    renderMatrixPreview(previewCanvasRef.current, matrix);
  }, [muralModalOpen, matrix]);

  if (!muralModalOpen) {
    return null;
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageName(file.name);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setLoadedImage(img);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleSubmit = () => {
    if (matrix.length === 0) return;
    const title =
      tab === 'text'
        ? `オリジナル壁画「${textInput.trim() || 'DOMINO'}」`
        : `画像壁画「${imageName || 'カスタム'}」`;
    handlers?.loadCustomMural?.(matrix, title);
    setMuralModalOpen(false);
  };

  const dims = GRID_SIZES[gridSize];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setMuralModalOpen(false);
        }
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/95 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Grid className="h-4 w-4 text-amber-300" />
            <h2 className="text-sm font-bold text-white sm:text-base">
              オリジナル壁画ジェネレーター
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setMuralModalOpen(false)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
          {/* Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1">
            <button
              type="button"
              onClick={() => setTab('text')}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'text'
                  ? 'bg-amber-300 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              テキスト壁画
            </button>
            <button
              type="button"
              onClick={() => setTab('image')}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === 'image'
                  ? 'bg-amber-300 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              画像から生成
            </button>
          </div>

          {/* Controls */}
          {tab === 'text' ? (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-300">
                  表示テキスト（改行で2段表示可）
                </span>
                <textarea
                  rows={2}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="祝！完全制覇"
                  className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-sm font-bold text-white outline-none transition focus:border-amber-300"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-slate-300">
                  テーマカラー
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {MURAL_THEMES.map((theme) => {
                    const active = theme.id === themeId;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => setThemeId(theme.id)}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                          active
                            ? 'border-amber-300 bg-amber-300/15 text-white'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className={`h-4 w-4 shrink-0 rounded-full bg-gradient-to-br ${theme.swatch} ring-1 ring-white/25`}
                        />
                        <span className="truncate">{theme.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/25 bg-white/5 px-4 py-5 text-center transition hover:border-amber-300/60 hover:bg-white/10"
              >
                <Upload className="h-5 w-5 text-amber-300" />
                <div className="text-xs font-semibold text-white">
                  {imageName
                    ? `選択中: ${imageName}（クリックで変更）`
                    : '画像ファイルを選択（PNG / JPG / WebP）'}
                </div>
                <div className="text-[11px] text-slate-400">
                  自動でドット絵カラー配列に変換します
                </div>
              </button>
            </div>
          )}

          {/* Grid Size */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-300">
              グリッド解像度
            </span>
            <div className="flex items-center gap-1.5">
              {(Object.keys(GRID_SIZES) as GridSizeKey[]).map((key) => {
                const active = gridSize === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setGridSize(key)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'border-amber-300 bg-amber-300 text-slate-950'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    {GRID_SIZES[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Pixel Preview */}
          <div className="flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-slate-900/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>ライブ・ドミノプレビュー</span>
              <span className="tabular-nums text-amber-300">
                {dims.cols} × {dims.rows} ={' '}
                {(dims.cols * dims.rows).toLocaleString('en-US')}枚
              </span>
            </div>
            {matrix.length > 0 ? (
              <div className="flex items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-slate-950 p-2">
                <canvas
                  ref={previewCanvasRef}
                  className="h-auto max-h-56 w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex h-36 items-center justify-center rounded-xl border border-white/5 bg-slate-950/60 text-xs text-slate-500">
                画像を選択するとプレビューが表示されます
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3.5">
          <button
            type="button"
            onClick={() => setMuralModalOpen(false)}
            className="cursor-pointer rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={matrix.length === 0}
            onClick={handleSubmit}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-300 px-5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            この壁画でドミノを並べる！
          </button>
        </div>
      </div>
    </div>
  );
}

export default MuralGeneratorModal;
