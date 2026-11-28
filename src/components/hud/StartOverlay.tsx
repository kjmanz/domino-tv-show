import { AlertTriangle, Hand, Play, Sparkles } from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { formatNumber } from './formatters';

export function StartOverlay() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const phase = useBroadcastStore((s) => s.phase);
  const pushCharge = useBroadcastStore((s) => s.pushCharge);
  const courseId = useBroadcastStore((s) => s.courseId);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);
  const showMode = useBroadcastStore((s) => s.showMode);
  const setShowMode = useBroadcastStore((s) => s.setShowMode);
  const handlers = useBroadcastStore((s) => s.handlers);

  if (!hudVisible || phase !== 'ready') {
    return null;
  }

  const chargePct = Math.round(Math.max(0, Math.min(1, pushCharge)) * 100);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-4 pt-28 pb-28 sm:pt-32 sm:pb-32">
      {/* Top Broadcast Intro Cue (center viewport stays completely clear) */}
      <div className="mx-auto flex flex-col items-center gap-1.5 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/60 bg-slate-950/80 px-5 py-1.5 shadow-[0_0_30px_rgba(251,191,36,0.35)] backdrop-blur-md">
          <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
          <span className="font-digital telop-outline-gold text-base font-black tracking-[0.2em] text-yellow-300 sm:text-xl">
            READY... PUSH!
          </span>
        </div>
        <p className="telop-outline rounded-full bg-slate-950/60 px-4 py-1 text-xs font-bold tracking-wide text-slate-100 backdrop-blur-sm sm:text-sm">
          画面をクリック／長押しドラッグ、または下のボタンで最初の1枚を押す
        </p>
      </div>

      {/* Bottom Launch CTA & Quick Selectors */}
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-2.5">
        {/* Live Push Charge Gauge */}
        {chargePct > 0 && (
          <div className="pointer-events-none w-full max-w-xs rounded-xl border border-amber-400/50 bg-slate-950/85 px-3 py-2 shadow-lg backdrop-blur-md">
            <div className="mb-1 flex items-center justify-between text-[11px] font-black tracking-wider">
              <span className="text-amber-300">PUSH POWER</span>
              <span className="font-digital tabular-nums text-white">
                {chargePct}%
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-red-500 transition-[width] duration-75"
                style={{ width: `${chargePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Prominent Push Button */}
        <button
          type="button"
          onClick={() => handlers?.pushFirst(1)}
          className="pointer-events-auto group inline-flex cursor-pointer items-center gap-2.5 rounded-full border-2 border-yellow-200 bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 px-7 py-3 text-base font-black tracking-wider text-white shadow-[0_0_32px_rgba(245,158,11,0.7)] transition-all hover:scale-105 hover:shadow-[0_0_44px_rgba(251,191,36,0.9)] active:scale-95 sm:text-lg"
        >
          <Hand className="h-5 w-5 transition-transform group-hover:-rotate-12" />
          最初の1枚を押す！
          <Play className="h-4 w-4 fill-current" />
        </button>

        {/* Quick Course & Show Mode Pills */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-slate-950/80 px-3 py-2 shadow-xl backdrop-blur-md">
          {COURSE_PRESETS.map((preset) => {
            const active = preset.id === courseId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => selectCourse(preset.id)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-sm'
                    : 'border-white/15 bg-slate-900/80 text-slate-200 hover:border-amber-400/50 hover:text-white'
                }`}
              >
                {preset.title}
                <span
                  className={`ml-1.5 text-[10px] ${
                    active ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  ({formatNumber(preset.approxDominoes)}枚)
                </span>
              </button>
            );
          })}

          <div className="mx-1 hidden h-4 w-px bg-white/15 sm:block" />

          <button
            type="button"
            onClick={() => setShowMode('perfect')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              showMode === 'perfect'
                ? 'border-emerald-300 bg-emerald-500 text-slate-950'
                : 'border-white/15 bg-slate-900/80 text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            パーフェクト
          </button>

          <button
            type="button"
            onClick={() => setShowMode('happening')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              showMode === 'happening'
                ? 'border-orange-300 bg-orange-500 text-slate-950'
                : 'border-white/15 bg-slate-900/80 text-slate-300 hover:text-white'
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            ハプニング特番
          </button>
        </div>
      </div>
    </div>
  );
}

export default StartOverlay;
