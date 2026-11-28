import { Play } from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';

export function StartOverlay() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const phase = useBroadcastStore((s) => s.phase);
  const pushCharge = useBroadcastStore((s) => s.pushCharge);
  const handlers = useBroadcastStore((s) => s.handlers);

  if (!hudVisible || phase !== 'ready') {
    return null;
  }

  const chargePct = Math.round(Math.max(0, Math.min(1, pushCharge)) * 100);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-4 pb-36 sm:pb-36">
      {chargePct > 0 && (
        <div className="h-1.5 w-44 overflow-hidden rounded-full bg-slate-950/70 ring-1 ring-white/15 backdrop-blur-sm">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-[width] duration-75"
            style={{ width: `${chargePct}%` }}
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => handlers?.pushFirst(1)}
        className="pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/25 bg-white/95 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-[0_8px_30px_rgba(0,0,0,0.45)] transition hover:scale-105 hover:bg-white active:scale-95"
      >
        <Play className="h-4 w-4 fill-current" />
        スタート
      </button>

      <span className="text-[11px] font-medium text-slate-200/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
        画面クリック／長押しでもスタート
      </span>
    </div>
  );
}

export default StartOverlay;
