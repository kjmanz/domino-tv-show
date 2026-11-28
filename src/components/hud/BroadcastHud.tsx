import { Radio, Sparkles, AlertTriangle, Clock } from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { formatElapsedTime, formatNumber, formatProgressPercent } from './formatters';

export function BroadcastHud() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const currentZone = useBroadcastStore((s) => s.currentZone);
  const zones = useBroadcastStore((s) => s.zones);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const elapsedMs = useBroadcastStore((s) => s.elapsedMs);
  const showMode = useBroadcastStore((s) => s.showMode);
  const rescueCount = useBroadcastStore((s) => s.rescueCount);

  if (!hudVisible) {
    return null;
  }

  const activeZone = currentZone ?? zones[0] ?? null;
  const progressPct = formatProgressPercent(fallenCount, totalCount);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-3 sm:p-5">
      {/* Top-Left: LIVE badge, TV-special logo & Zone banner */}
      <div className="flex max-w-[min(92vw,34rem)] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-400/40 bg-gradient-to-r from-slate-950/90 via-red-950/85 to-slate-950/85 px-3.5 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-md">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-black tracking-widest text-white shadow-[0_0_14px_rgba(220,38,38,0.8)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-80" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
            </span>
            <Radio className="h-3 w-3" />
            LIVE
          </span>

          <div className="flex flex-col leading-tight">
            <h1 className="telop-outline-gold bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-500 bg-clip-text text-base font-black tracking-wider text-transparent sm:text-xl">
              THE 史上最大ドミノ倒し
            </h1>
            <span className="text-[10px] font-bold tracking-widest text-amber-200/80 sm:text-xs">
              {courseTitle}
            </span>
          </div>
        </div>

        {activeZone && (
          <div
            key={activeZone.id}
            className="inline-flex items-center gap-2.5 self-start rounded-lg border-l-4 border-amber-400 bg-slate-950/80 px-3 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.6)] backdrop-blur-md transition-all duration-300"
          >
            <span className="rounded bg-amber-400/20 px-2 py-0.5 text-xs font-black tracking-wide text-amber-300">
              第{activeZone.index}関門
            </span>
            <div className="flex flex-col leading-tight">
              <span className="telop-outline text-sm font-black tracking-wide text-white sm:text-base">
                {activeZone.name}
              </span>
              <span className="text-[11px] font-medium text-slate-300">
                {activeZone.subtitle}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Top-Right: High-contrast digital scoreboard */}
      <div className="flex flex-col items-end gap-1.5 rounded-xl border border-amber-400/35 bg-slate-950/85 px-4 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.65)] backdrop-blur-md">
        <div className="flex flex-wrap items-baseline justify-end gap-2">
          <span className="text-xs font-bold tracking-wider text-amber-300/90">
            倒壊数
          </span>
          <div className="font-digital tabular-nums flex items-baseline gap-1 text-lg font-black text-white sm:text-2xl">
            <span className="text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.45)]">
              {formatNumber(fallenCount)}
            </span>
            <span className="text-xs font-bold text-slate-400 sm:text-sm">
              / {formatNumber(totalCount)}
            </span>
            <span className="ml-0.5 font-sans text-xs font-bold text-slate-300">
              枚
            </span>
          </div>
          <span className="font-digital tabular-nums rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300">
            {progressPct}%
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <div className="flex items-center gap-1.5 text-slate-200">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[11px] font-bold tracking-widest text-slate-400">
              TIME
            </span>
            <span className="font-digital tabular-nums text-sm font-bold tracking-wider text-white sm:text-base">
              {formatElapsedTime(elapsedMs)}
            </span>
          </div>

          <div className="h-3.5 w-px bg-white/15" />

          {showMode === 'perfect' ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              <Sparkles className="h-3 w-3" />
              パーフェクト
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/50 bg-orange-500/20 px-2.5 py-0.5 text-[11px] font-bold text-orange-200">
              <AlertTriangle className="h-3 w-3 text-orange-400" />
              ハプニング特番
              {rescueCount > 0 && (
                <span className="rounded bg-red-600/80 px-1.5 py-0 text-[10px] font-black text-white">
                  救済 {rescueCount}
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

export default BroadcastHud;
