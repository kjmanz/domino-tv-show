import { useEffect, useState } from 'react';
import {
  Camera,
  Film,
  Grid,
  PenTool,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { formatElapsedTime, formatNumber } from './formatters';

function getHappeningRank(rescueCount: number): {
  rank: 'S' | 'A' | 'B';
  badgeClass: string;
} {
  if (rescueCount === 0) {
    return {
      rank: 'S',
      badgeClass: 'border-amber-300/60 bg-amber-300/20 text-amber-200',
    };
  }
  if (rescueCount === 1) {
    return {
      rank: 'A',
      badgeClass: 'border-sky-300/60 bg-sky-300/20 text-sky-200',
    };
  }
  return {
    rank: 'B',
    badgeClass: 'border-emerald-300/60 bg-emerald-300/20 text-emerald-200',
  };
}

export function ResultModal() {
  const phase = useBroadcastStore((s) => s.phase);
  const courseId = useBroadcastStore((s) => s.courseId);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const elapsedMs = useBroadcastStore((s) => s.elapsedMs);
  const monumentStats = useBroadcastStore((s) => s.monumentStats);
  const showMode = useBroadcastStore((s) => s.showMode);
  const rescueCount = useBroadcastStore((s) => s.rescueCount);
  const handlers = useBroadcastStore((s) => s.handlers);
  const setCameraMode = useBroadcastStore((s) => s.setCameraMode);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);
  const setMuralModalOpen = useBroadcastStore((s) => s.setMuralModalOpen);
  const setEditorModalOpen = useBroadcastStore((s) => s.setEditorModalOpen);

  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (phase !== 'completed') {
      setDismissed(false);
    }
  }, [phase]);

  if (phase !== 'completed') {
    return null;
  }

  if (dismissed) {
    return (
      <div className="pointer-events-none fixed top-14 right-4 z-30">
        <button
          type="button"
          onClick={() => setDismissed(false)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/70 px-3.5 py-1.5 text-xs font-medium text-slate-100 shadow-lg backdrop-blur-md transition hover:bg-slate-900"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          リザルト
        </button>
      </div>
    );
  }

  const showHappeningStats = showMode === 'happening' || rescueCount > 0;
  const happeningRank = getHappeningRank(rescueCount);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-slate-950/85 p-5 text-center shadow-2xl backdrop-blur-md sm:p-6">
        <div className="mx-auto mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-amber-300/15 text-amber-300">
          <Sparkles className="h-5 w-5" />
        </div>

        <h2 className="text-2xl font-bold tracking-wide text-white">完走！</h2>
        <p className="mt-1 text-xs font-medium text-slate-400">{courseTitle}</p>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <div>
            <div className="text-[11px] text-slate-400">倒壊数</div>
            <div className="tabular-nums mt-0.5 text-xl font-bold text-white">
              {formatNumber(fallenCount || totalCount)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">タイム</div>
            <div className="tabular-nums mt-0.5 text-xl font-bold text-amber-300">
              {formatElapsedTime(elapsedMs)}
            </div>
          </div>
        </div>

        {monumentStats.totalBlocks > 0 && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl border border-sky-400/20 bg-sky-500/10 px-3.5 py-2 text-xs">
            <span className="font-medium text-sky-200">建造物ブロック崩壊</span>
            <span className="tabular-nums font-bold text-white">
              {formatNumber(monumentStats.collapsedMonuments)}/
              {formatNumber(monumentStats.totalMonuments)} 基・
              {formatNumber(monumentStats.collapsedBlocks)} ブロック崩壊
            </span>
          </div>
        )}

        {showHappeningStats && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-300">
                ハプニング救出回数
              </span>
              <span className="tabular-nums font-bold text-white">
                {rescueCount}回
              </span>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-black tracking-wider ${happeningRank.badgeClass}`}
            >
              特番ランク {happeningRank.rank}
            </span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => handlers?.resetCourse()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            もう一度
          </button>

          <button
            type="button"
            onClick={() => {
              handlers?.startHighlightReplay?.();
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-300/15 px-4 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-300/25"
          >
            <Film className="h-3.5 w-3.5" />
            崩壊ハイライト巡回
          </button>

          <button
            type="button"
            onClick={() => {
              setCameraMode('orbit');
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <Camera className="h-3.5 w-3.5" />
            自由カメラで眺める
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-3.5">
          <button
            type="button"
            onClick={() => {
              setMuralModalOpen(true);
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-amber-300/40 hover:bg-amber-300/15"
          >
            <Grid className="h-3.5 w-3.5 text-amber-300" />
            オリジナル壁画
          </button>
          <button
            type="button"
            onClick={() => {
              setEditorModalOpen(true);
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-sky-300/40 hover:bg-sky-300/15"
          >
            <PenTool className="h-3.5 w-3.5 text-sky-300" />
            コースエディタ
          </button>
        </div>

        <div className="mt-4 max-h-36 overflow-y-auto border-t border-white/10 pt-3.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {COURSE_PRESETS.map((preset) => {
              const isCurrent = preset.id === courseId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectCourse(preset.id)}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    isCurrent
                      ? 'border-amber-300/60 bg-amber-300/15 text-amber-200'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {preset.title}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ResultModal;
