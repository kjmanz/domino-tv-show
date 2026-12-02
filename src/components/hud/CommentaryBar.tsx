import { useEffect, useState } from 'react';
import { AlertOctagon, Hand, Mic } from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';

export function CommentaryBar() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const phase = useBroadcastStore((s) => s.phase);
  const commentaryEnabled = useBroadcastStore((s) => s.commentaryEnabled);
  const activeCommentary = useBroadcastStore((s) => s.activeCommentary);
  const handlers = useBroadcastStore((s) => s.handlers);

  const [visibleSeq, setVisibleSeq] = useState<number | null>(null);

  useEffect(() => {
    if (!activeCommentary) {
      setVisibleSeq(null);
      return;
    }

    setVisibleSeq(activeCommentary.seq);
    const duration = Math.max(1200, activeCommentary.durationMs || 4000);
    const timer = window.setTimeout(() => {
      setVisibleSeq((current) =>
        current === activeCommentary.seq ? null : current
      );
    }, duration);

    return () => window.clearTimeout(timer);
  }, [activeCommentary]);

  if (!hudVisible) {
    return null;
  }

  const showCommentary =
    commentaryEnabled &&
    activeCommentary !== null &&
    visibleSeq === activeCommentary.seq;
  const isHappeningStopped = phase === 'happening_stopped';

  if (!showCommentary && !isHappeningStopped) {
    return null;
  }

  const emphasis = activeCommentary?.emphasis ?? 'normal';
  const telopClass =
    emphasis === 'alert'
      ? 'telop-outline-red text-amber-100'
      : emphasis === 'highlight'
        ? 'telop-outline-gold text-yellow-200'
        : 'telop-outline text-white';

  const frameClass =
    emphasis === 'alert'
      ? 'border-red-500/75 bg-gradient-to-r from-red-950/90 via-slate-950/90 to-red-950/90 shadow-[0_0_28px_rgba(220,38,38,0.45)]'
      : emphasis === 'highlight'
        ? 'border-amber-400/75 bg-gradient-to-r from-amber-950/85 via-slate-950/90 to-amber-950/85 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
        : 'border-white/20 bg-slate-950/75 shadow-[0_8px_24px_rgba(0,0,0,0.7)]';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-25 flex flex-col items-center justify-end gap-3 px-4 sm:bottom-28">
      {isHappeningStopped && (
        <div className="pointer-events-auto flex flex-col items-center gap-2.5 rounded-2xl border-2 border-red-500 bg-gradient-to-b from-red-950/95 via-slate-950/95 to-red-950/95 px-6 py-4 text-center shadow-[0_0_40px_rgba(239,68,68,0.65)] backdrop-blur-md">
          <div className="flex animate-pulse items-center gap-2 text-red-400">
            <AlertOctagon className="h-6 w-6 shrink-0 text-red-400" />
            <span className="telop-outline-red text-xl font-black tracking-wider text-yellow-300 sm:text-2xl">
              STOP! 連鎖が止まった！
            </span>
            <AlertOctagon className="h-6 w-6 shrink-0 text-red-400" />
          </div>
          <p className="text-xs font-bold text-slate-200 sm:text-sm">
            スタジオが騒然！止まったドミノを押し直して連鎖を再開させよう！
          </p>
          <button
            type="button"
            onClick={() => handlers?.rescueHappening()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border-2 border-yellow-300 bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 px-6 py-2.5 text-sm font-black tracking-wide text-white shadow-[0_0_24px_rgba(249,115,22,0.75)] transition-transform hover:scale-105 active:scale-95 sm:text-base"
          >
            <Hand className="h-5 w-5" />
            押し直して再開！
          </button>
        </div>
      )}

      {showCommentary && activeCommentary && (
        <div
          key={activeCommentary.seq}
          className={`flex max-w-3xl items-center gap-2.5 rounded-xl border px-4 py-2 backdrop-blur-md transition-all duration-300 sm:px-6 sm:py-2.5 ${frameClass}`}
        >
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-black tracking-widest ${
              emphasis === 'alert'
                ? 'bg-red-600 text-white'
                : emphasis === 'highlight'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-sky-500 text-slate-950'
            }`}
          >
            <Mic className="h-3 w-3" />
            実況
          </span>
          <p
            className={`text-center text-base font-black leading-snug tracking-wide sm:text-xl ${telopClass}`}
          >
            {activeCommentary.text}
          </p>
        </div>
      )}
    </div>
  );
}

export default CommentaryBar;
