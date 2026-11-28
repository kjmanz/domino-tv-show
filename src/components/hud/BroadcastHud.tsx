import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { formatNumber, formatShortTime } from './formatters';

export function BroadcastHud() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const courseId = useBroadcastStore((s) => s.courseId);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const elapsedMs = useBroadcastStore((s) => s.elapsedMs);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  if (!hudVisible) {
    return null;
  }

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-4">
      {/* Top-Left: Sleek compact course switcher pill */}
      <div ref={menuRef} className="pointer-events-auto relative">
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-3.5 py-1.5 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-slate-950/80 sm:text-sm"
        >
          <span className="max-w-[13rem] truncate sm:max-w-xs">
            {courseTitle}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <div className="absolute top-full left-0 z-30 mt-2 w-64 rounded-2xl border border-white/12 bg-slate-950/85 p-1.5 shadow-2xl backdrop-blur-md">
            {COURSE_PRESETS.map((preset) => {
              const selected = preset.id === courseId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    selectCourse(preset.id);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition ${
                    selected
                      ? 'bg-white/15 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">
                      {preset.title}
                    </div>
                    <div className="tabular-nums text-[11px] text-slate-400">
                      {formatNumber(preset.approxDominoes)}
                    </div>
                  </div>
                  {selected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Top-Right: Compact translucent counter + MM:SS timer pill */}
      <div className="flex items-center gap-3 rounded-full border border-white/10 bg-slate-950/60 px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md sm:text-sm">
        <span className="tabular-nums font-semibold text-white">
          {formatNumber(fallenCount)}{' '}
          <span className="text-slate-400">/ {formatNumber(totalCount)}</span>
        </span>
        <span className="h-3 w-px bg-white/15" />
        <span className="tabular-nums font-medium text-slate-300">
          {formatShortTime(elapsedMs)}
        </span>
      </div>
    </header>
  );
}

export default BroadcastHud;
