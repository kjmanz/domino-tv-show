import { useEffect, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { formatElapsedTime, formatNumber } from './formatters';

export function ResultModal() {
  const phase = useBroadcastStore((s) => s.phase);
  const courseId = useBroadcastStore((s) => s.courseId);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const elapsedMs = useBroadcastStore((s) => s.elapsedMs);
  const showMode = useBroadcastStore((s) => s.showMode);
  const rescueCount = useBroadcastStore((s) => s.rescueCount);
  const zones = useBroadcastStore((s) => s.zones);
  const handlers = useBroadcastStore((s) => s.handlers);
  const setCameraMode = useBroadcastStore((s) => s.setCameraMode);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);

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
      <div className="pointer-events-none fixed top-24 right-4 z-30">
        <button
          type="button"
          onClick={() => setDismissed(false)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber-400/60 bg-slate-950/85 px-4 py-2 text-xs font-black text-amber-300 shadow-xl backdrop-blur-md transition hover:scale-105"
        >
          <Trophy className="h-4 w-4 text-amber-400" />
          リザルトを表示
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl border-2 border-amber-400/70 bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-red-950/90 p-5 shadow-[0_0_60px_rgba(251,191,36,0.35)] sm:p-7">
        {/* Decorative Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-300/60 bg-amber-400/20 px-4 py-1 text-xs font-black tracking-[0.2em] text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            GRAND FINALE
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
          </div>

          <h2 className="telop-outline-gold flex items-center gap-2 bg-gradient-to-b from-yellow-100 via-amber-300 to-orange-500 bg-clip-text text-3xl font-black tracking-wider text-transparent sm:text-5xl">
            <Trophy className="h-8 w-8 shrink-0 text-amber-300 sm:h-10 sm:w-10" />
            完全制覇！！
          </h2>
          <p className="mt-1.5 text-sm font-bold text-slate-200 sm:text-base">
            {courseTitle}
          </p>
        </div>

        {/* Scoreboard Summary */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-400">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              総倒壊数
            </div>
            <div className="font-digital tabular-nums mt-1 text-xl font-black text-amber-300 sm:text-2xl">
              {formatNumber(fallenCount || totalCount)}
              <span className="ml-1 font-sans text-xs font-bold text-slate-300">
                枚
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-400">
              <Clock className="h-3.5 w-3.5 text-sky-400" />
              完走タイム
            </div>
            <div className="font-digital tabular-nums mt-1 text-xl font-black text-white sm:text-2xl">
              {formatElapsedTime(elapsedMs)}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3 text-center">
            <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-400">
              <Award className="h-3.5 w-3.5 text-emerald-400" />
              番組モード / 救済
            </div>
            <div className="mt-1 text-sm font-black text-white sm:text-base">
              {showMode === 'perfect' ? 'パーフェクト' : 'ハプニング特番'}
            </div>
            <div className="text-xs font-bold text-slate-300">
              救済タッチ: {rescueCount} 回
            </div>
          </div>
        </div>

        {/* Zone 1-6 Clear Badges */}
        {zones.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-center text-[11px] font-bold tracking-wider text-amber-300/90">
              全関門クリア達成
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {zones.map((zone) => (
                <div
                  key={zone.id}
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1.5"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <div className="min-w-0 leading-tight">
                    <div className="text-[10px] font-black text-emerald-300">
                      第{zone.index}関門 CLEAR
                    </div>
                    <div className="truncate text-[11px] font-bold text-white">
                      {zone.name}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => handlers?.resetCourse()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-red-500 px-6 py-2.5 text-sm font-black text-white shadow-lg transition hover:scale-105 active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            もう一度最初から
          </button>

          <button
            type="button"
            onClick={() => {
              setCameraMode('orbit');
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-sky-400/60 bg-sky-500/20 px-6 py-2.5 text-sm font-black text-sky-200 transition hover:scale-105 hover:bg-sky-500/30 active:scale-95"
          >
            <Camera className="h-4 w-4" />
            自由カメラで壁画を鑑賞
          </button>
        </div>

        {/* Course Switcher */}
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="mb-2 text-center text-[11px] font-bold tracking-wider text-slate-400">
            別の特番コースに挑戦する
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {COURSE_PRESETS.map((preset) => {
              const isCurrent = preset.id === courseId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectCourse(preset.id)}
                  className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    isCurrent
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
                      : 'border-white/15 bg-slate-900/80 text-slate-200 hover:border-amber-400/50 hover:text-white'
                  }`}
                >
                  {preset.title}
                  <span className="ml-1.5 text-[10px] text-slate-400">
                    ({preset.badge})
                  </span>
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
