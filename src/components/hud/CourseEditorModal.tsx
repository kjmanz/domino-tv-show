import { useEffect, useRef, useState } from 'react';
import {
  Download,
  PenTool,
  Play,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import type {
  EditorBlueprint,
  EditorPathStroke,
  EditorStamp,
  EditorStampType,
  MonumentShape,
} from '../../types/domino';

const WORLD_HALF = 50; // -50m .. +50m
const CANVAS_SIZE = 560;

type EditorTool = 'stroke' | EditorStampType;

const STROKE_COLORS: Array<{ label: string; hex: number; css: string }> = [
  { label: 'ゴールド', hex: 0xfbbf24, css: '#fbbf24' },
  { label: 'ルビー', hex: 0xef4444, css: '#ef4444' },
  { label: 'スカイ', hex: 0x38bdf8, css: '#38bdf8' },
  { label: 'エメラルド', hex: 0x34d399, css: '#34d399' },
  { label: 'サクラ', hex: 0xf472b6, css: '#f472b6' },
  { label: 'バイオレット', hex: 0xa78bfa, css: '#a78bfa' },
  { label: 'スノー', hex: 0xf8fafc, css: '#f8fafc' },
  { label: 'サンセット', hex: 0xf97316, css: '#f97316' },
];

const STAMP_META: Record<
  EditorStampType,
  { label: string; short: string; color: string }
> = {
  branch: { label: '分岐', short: '分岐', color: '#38bdf8' },
  stair: { label: '階段', short: '階段', color: '#a78bfa' },
  xylophone: { label: '木琴', short: '木琴', color: '#fbbf24' },
  ball_run: { label: '鉄球', short: '鉄球', color: '#f97316' },
  domino_amplifier: { label: '巨大化', short: '巨大', color: '#34d399' },
  monument: { label: '建造物', short: '建造', color: '#f43f5e' },
  mural: { label: '壁画', short: '壁画', color: '#ec4899' },
};

const MONUMENT_SHAPES: Array<{ shape: MonumentShape; label: string }> = [
  { shape: 'torii_monument', label: '鳥居' },
  { shape: 'pagoda_monument', label: '五重塔' },
  { shape: 'castle_monument', label: '城' },
  { shape: 'pyramid_monument', label: 'ピラミッド' },
  { shape: 'colosseum_monument', label: 'コロッセオ' },
  { shape: 'arc_monument', label: '凱旋門' },
  { shape: 'eiffel_monument', label: 'エッフェル塔' },
  { shape: 'tokyo_tower_monument', label: '東京タワー' },
  { shape: 'cylinder_tower', label: '円柱タワー' },
];

interface EditorSnapshot {
  strokes: EditorPathStroke[];
  stamps: EditorStamp[];
}

function createSampleBlueprint(): EditorBlueprint {
  return {
    version: 1,
    title: 'サンプル・ギミックコース',
    strokes: [
      {
        id: 'sample-stroke-1',
        colorHex: 0xfbbf24,
        points: [
          [-34, 24],
          [-26, 20],
          [-18, 12],
          [-12, 2],
          [-4, -6],
          [8, -10],
          [20, -4],
          [28, 8],
          [34, 22],
        ],
      },
      {
        id: 'sample-stroke-2',
        colorHex: 0x38bdf8,
        points: [
          [-12, 2],
          [-16, -14],
          [-6, -24],
          [10, -26],
          [24, -20],
        ],
      },
    ],
    stamps: [
      { id: 'sample-stamp-1', type: 'branch', x: -12, z: 2, label: '分岐' },
      { id: 'sample-stamp-2', type: 'stair', x: -4, z: -6, label: '階段' },
      {
        id: 'sample-stamp-3',
        type: 'xylophone',
        x: 12,
        z: -9,
        label: '木琴',
      },
      { id: 'sample-stamp-4', type: 'ball_run', x: 24, z: 0, label: '鉄球' },
      {
        id: 'sample-stamp-5',
        type: 'monument',
        x: 34,
        z: 22,
        monumentShape: 'torii_monument',
        label: '鳥居',
      },
      { id: 'sample-stamp-6', type: 'mural', x: 24, z: -20, label: '壁画' },
    ],
  };
}

function worldToCanvas(x: number, z: number): [number, number] {
  const cx = ((x + WORLD_HALF) / (WORLD_HALF * 2)) * CANVAS_SIZE;
  const cy = ((z + WORLD_HALF) / (WORLD_HALF * 2)) * CANVAS_SIZE;
  return [cx, cy];
}

function clampWorld(val: number): number {
  return Math.max(-WORLD_HALF, Math.min(WORLD_HALF, val));
}

function hexIntToCss(hex?: number): string {
  if (typeof hex !== 'number') return '#fbbf24';
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function isValidBlueprint(data: unknown): data is EditorBlueprint {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.version !== 1 || typeof obj.title !== 'string') return false;
  if (!Array.isArray(obj.strokes) || !Array.isArray(obj.stamps)) return false;
  return true;
}

export function CourseEditorModal() {
  const editorModalOpen = useBroadcastStore((s) => s.editorModalOpen);
  const setEditorModalOpen = useBroadcastStore((s) => s.setEditorModalOpen);
  const handlers = useBroadcastStore((s) => s.handlers);

  const [title, setTitle] = useState('マイ・オリジナルコース');
  const [tool, setTool] = useState<EditorTool>('stroke');
  const [strokeColor, setStrokeColor] = useState<number>(STROKE_COLORS[0].hex);
  const [monumentShape, setMonumentShape] =
    useState<MonumentShape>('torii_monument');
  const [strokes, setStrokes] = useState<EditorPathStroke[]>([]);
  const [stamps, setStamps] = useState<EditorStamp[]>([]);
  const [history, setHistory] = useState<EditorSnapshot[]>([]);
  const [activeStroke, setActiveStroke] = useState<EditorPathStroke | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editorModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditorModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editorModalOpen, setEditorModalOpen]);

  useEffect(() => {
    if (!editorModalOpen || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Background
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Grid lines every 5m (minor) and 10m (major)
    for (let m = -WORLD_HALF; m <= WORLD_HALF; m += 5) {
      const [pos] = worldToCanvas(m, m);
      const isMajor = m % 10 === 0;
      const isAxis = m === 0;
      ctx.strokeStyle = isAxis
        ? 'rgba(251, 191, 36, 0.35)'
        : isMajor
          ? 'rgba(148, 163, 184, 0.2)'
          : 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = isAxis ? 1.5 : 1;

      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, CANVAS_SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(CANVAS_SIZE, pos);
      ctx.stroke();
    }

    // Coordinate labels
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '10px sans-serif';
    ctx.fillText('-50m', 6, 14);
    ctx.fillText('+50m', CANVAS_SIZE - 32, 14);
    ctx.fillText('+50m', 6, CANVAS_SIZE - 6);
    ctx.fillText('(0,0)', CANVAS_SIZE / 2 + 4, CANVAS_SIZE / 2 - 4);

    // Draw all strokes + active stroke
    const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;
    allStrokes.forEach((stroke, sIdx) => {
      if (stroke.points.length === 0) return;
      const color = hexIntToCss(stroke.colorHex);
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      stroke.points.forEach(([wx, wz], pIdx) => {
        const [cx, cy] = worldToCanvas(wx, wz);
        if (pIdx === 0) {
          ctx.moveTo(cx, cy);
        } else {
          ctx.lineTo(cx, cy);
        }
      });
      ctx.stroke();

      // Start marker on first point of very first stroke
      if (sIdx === 0) {
        const [sx, sy] = worldToCanvas(stroke.points[0][0], stroke.points[0][1]);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('S', sx, sy + 0.5);
      }

      // Direction arrow at end of stroke
      if (stroke.points.length >= 2) {
        const pPrev = stroke.points[stroke.points.length - 2];
        const pLast = stroke.points[stroke.points.length - 1];
        const [x1, y1] = worldToCanvas(pPrev[0], pPrev[1]);
        const [x2, y2] = worldToCanvas(pLast[0], pLast[1]);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - 8 * Math.cos(ang - 0.5),
          y2 - 8 * Math.sin(ang - 0.5)
        );
        ctx.lineTo(
          x2 - 8 * Math.cos(ang + 0.5),
          y2 - 8 * Math.sin(ang + 0.5)
        );
        ctx.closePath();
        ctx.fill();
      }
    });

    // Draw placed stamps
    stamps.forEach((stamp) => {
      const [cx, cy] = worldToCanvas(stamp.x, stamp.z);
      const meta = STAMP_META[stamp.type];
      ctx.fillStyle = meta.color;
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.short, cx, cy + 0.5);
    });
  }, [editorModalOpen, strokes, stamps, activeStroke]);

  if (!editorModalOpen) {
    return null;
  }

  const pushHistory = () => {
    setHistory((prev) => [
      ...prev.slice(-29),
      { strokes: [...strokes], stamps: [...stamps] },
    ]);
  };

  const clientToWorld = (clientX: number, clientY: number): [number, number] => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return [0, 0];
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const wx = Number(clampWorld((nx * 2 - 1) * WORLD_HALF).toFixed(1));
    const wz = Number(clampWorld((ny * 2 - 1) * WORLD_HALF).toFixed(1));
    return [wx, wz];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    setErrorMsg(null);
    const [wx, wz] = clientToWorld(e.clientX, e.clientY);

    if (tool === 'stroke') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveStroke({
        id: makeId('stroke'),
        points: [[wx, wz]],
        colorHex: strokeColor,
      });
      return;
    }

    // Place stamp
    pushHistory();
    const meta = STAMP_META[tool];
    const newStamp: EditorStamp = {
      id: makeId('stamp'),
      type: tool,
      x: wx,
      z: wz,
      label:
        tool === 'monument'
          ? (MONUMENT_SHAPES.find((m) => m.shape === monumentShape)?.label ??
            meta.label)
          : meta.label,
      ...(tool === 'monument' ? { monumentShape } : {}),
    };
    setStamps((prev) => [...prev, newStamp]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tool !== 'stroke' || !activeStroke) return;
    const [wx, wz] = clientToWorld(e.clientX, e.clientY);
    const last = activeStroke.points[activeStroke.points.length - 1];
    const dist = Math.hypot(wx - last[0], wz - last[1]);
    if (dist < 1.2) return;
    setActiveStroke({
      ...activeStroke,
      points: [...activeStroke.points, [wx, wz]],
    });
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStroke) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (activeStroke.points.length >= 2) {
      pushHistory();
      setStrokes((prev) => [...prev, activeStroke]);
    }
    setActiveStroke(null);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setStrokes(prev.strokes);
    setStamps(prev.stamps);
  };

  const handleClear = () => {
    if (strokes.length === 0 && stamps.length === 0) return;
    pushHistory();
    setStrokes([]);
    setStamps([]);
  };

  const handleLoadSample = () => {
    pushHistory();
    const sample = createSampleBlueprint();
    setTitle(sample.title);
    setStrokes(sample.strokes);
    setStamps(sample.stamps);
    setErrorMsg(null);
  };

  const buildBlueprint = (): EditorBlueprint => ({
    version: 1,
    title: title.trim() || 'マイ・オリジナルコース',
    strokes,
    stamps,
  });

  const handleExportJson = () => {
    const bp = buildBlueprint();
    const blob = new Blob([JSON.stringify(bp, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'domino-course-blueprint.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidBlueprint(parsed)) {
        setErrorMsg('有効な設計図JSON (version: 1) ではありません。');
        return;
      }
      pushHistory();
      setTitle(parsed.title);
      setStrokes(parsed.strokes);
      setStamps(parsed.stamps);
      setErrorMsg(null);
    } catch {
      setErrorMsg('JSONファイルの読み込みに失敗しました。');
    }
  };

  const handleRunIn3D = () => {
    if (strokes.length === 0 && stamps.length === 0) return;
    handlers?.loadEditorBlueprint?.(buildBlueprint());
    setEditorModalOpen(false);
  };

  const hasContent = strokes.length > 0 || stamps.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-2.5 backdrop-blur-sm sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setEditorModalOpen(false);
        }
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/95 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <PenTool className="h-4 w-4 text-sky-300" />
            <h2 className="text-sm font-bold text-white sm:text-base">
              簡易コースエディタ（2D俯瞰マップ -50m〜+50m）
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditorModalOpen(false)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main Content */}
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5 sm:flex-row sm:gap-4 sm:p-4">
          {/* Left: 2D Grid Canvas */}
          <div className="flex flex-1 flex-col items-center gap-2">
            <div className="flex w-full items-center justify-between text-[11px] text-slate-400">
              <span>
                {tool === 'stroke'
                  ? 'ドラッグでドミノのラインを描画'
                  : `クリックで「${STAMP_META[tool].label}」を配置`}
              </span>
              <span className="tabular-nums">
                線 {strokes.length}本 / ギミック {stamps.length}個
              </span>
            </div>

            <div className="w-full max-w-[500px] overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-inner">
              <canvas
                ref={canvasRef}
                width={CANVAS_SIZE}
                height={CANVAS_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                className="aspect-square w-full cursor-crosshair touch-none block"
              />
            </div>

            {errorMsg && (
              <div className="w-full max-w-[500px] rounded-xl border border-red-400/40 bg-red-950/60 px-3 py-1.5 text-[11px] text-red-200">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right: Toolbox */}
          <div className="flex w-full shrink-0 flex-col gap-3 sm:w-68">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-slate-300">
                コース名
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-sky-300"
              />
            </label>

            {/* Draw Tool + Color Palette */}
            <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
              <button
                type="button"
                onClick={() => setTool('stroke')}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  tool === 'stroke'
                    ? 'border-amber-300 bg-amber-300/20 text-amber-100'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <span>ドミノ線を描く</span>
                <PenTool className="h-3.5 w-3.5" />
              </button>

              <div className="flex flex-wrap items-center gap-1.5 px-1">
                {STROKE_COLORS.map((c) => {
                  const selected = strokeColor === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        setStrokeColor(c.hex);
                        setTool('stroke');
                      }}
                      className={`h-5 w-5 cursor-pointer rounded-full transition ${
                        selected
                          ? 'scale-115 ring-2 ring-white ring-offset-2 ring-offset-slate-950'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.css }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Stamp Tools */}
            <div className="flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
              <span className="text-[11px] font-medium text-slate-300">
                スタンプ配置（クリックで設置）
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(STAMP_META) as EditorStampType[]).map((type) => {
                  const meta = STAMP_META[type];
                  const active = tool === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setTool(type)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                        active
                          ? 'border-sky-300 bg-sky-300/20 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>

              {tool === 'monument' && (
                <label className="mt-1 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400">
                    建造物の種類
                  </span>
                  <select
                    value={monumentShape}
                    onChange={(e) =>
                      setMonumentShape(e.target.value as MonumentShape)
                    }
                    className="rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white outline-none"
                  >
                    {MONUMENT_SHAPES.map((m) => (
                      <option key={m.shape} value={m.shape}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Edit & File Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={history.length === 0}
                onClick={handleUndo}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" />
                戻す
              </button>
              <button
                type="button"
                disabled={!hasContent}
                onClick={handleClear}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-red-500/20 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                クリア
              </button>
              <button
                type="button"
                onClick={handleLoadSample}
                className="col-span-2 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-300/20"
              >
                <Sparkles className="h-3.5 w-3.5" />
                サンプル設計図を読み込む
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                JSON書出
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-white/10"
              >
                <Upload className="h-3.5 w-3.5" />
                JSON読込
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3 sm:px-5">
          <span className="text-[11px] text-slate-400">
            {hasContent
              ? '準備完了！3Dステージに自動変換して走行できます'
              : 'マップにドミノ線を描くかスタンプを配置してください'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditorModalOpen(false)}
              className="cursor-pointer rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              キャンセル
            </button>
            <button
              type="button"
              disabled={!hasContent}
              onClick={handleRunIn3D}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-sky-400 px-5 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              3Dで走らせる！
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CourseEditorModal;
