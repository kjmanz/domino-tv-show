import { useEffect, useState } from 'react';
import { Camera, RotateCcw, Sparkles } from 'lucide-react';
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

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-950/80 p-6 text-center shadow-2xl backdrop-blur-md">
        <div className="mx-auto mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-amber-300/15 text-amber-300">
          <Sparkles className="h-5 w-5" />
        </div>

        <h2 className="text-2xl font-bold tracking-wide text-white">完走！</h2>
        <p className="mt-1 text-xs font-medium text-slate-400">{courseTitle}</p>

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5">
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

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => handlers?.resetCourse()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            もう一度
          </button>

          <button
            type="button"
            onClick={() => {
              setCameraMode('orbit');
              setDismissed(true);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
          >
            <Camera className="h-3.5 w-3.5" />
            自由カメラで眺める
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5 border-t border-white/10 pt-4">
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
  );
}

export default ResultModal;
