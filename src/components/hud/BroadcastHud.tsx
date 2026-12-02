import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Check,
  ChevronDown,
  Grid,
  MousePointerClick,
  PenTool,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import { PIP_DESKTOP, PIP_MOBILE } from '../../types/domino';
import { formatNumber, formatShortTime } from './formatters';

export function BroadcastHud() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const courseId = useBroadcastStore((s) => s.courseId);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const elapsedMs = useBroadcastStore((s) => s.elapsedMs);
  const monumentStats = useBroadcastStore((s) => s.monumentStats);
  const isRecording = useBroadcastStore((s) => s.isRecording);
  const recordingMs = useBroadcastStore((s) => s.recordingMs);
  const pipEnabled = useBroadcastStore((s) => s.pipEnabled);
  const pipMode = useBroadcastStore((s) => s.pipMode);
  const setPipEnabled = useBroadcastStore((s) => s.setPipEnabled);
  const setPipMode = useBroadcastStore((s) => s.setPipMode);
  const touchTriggerMode = useBroadcastStore((s) => s.touchTriggerMode);
  const highlightReplayActive = useBroadcastStore(
    (s) => s.highlightReplayActive
  );
  const setMuralModalOpen = useBroadcastStore((s) => s.setMuralModalOpen);
  const setEditorModalOpen = useBroadcastStore((s) => s.setEditorModalOpen);
  const handlers = useBroadcastStore((s) => s.handlers);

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

  const pipStyle = {
    '--pip-top': `${PIP_MOBILE.top}px`,
    '--pip-right': `${PIP_MOBILE.right}px`,
    '--pip-w': `${PIP_MOBILE.width}px`,
    '--pip-h': `${PIP_MOBILE.height}px`,
    '--pip-sm-top': `${PIP_DESKTOP.top}px`,
    '--pip-sm-right': `${PIP_DESKTOP.right}px`,
    '--pip-sm-w': `${PIP_DESKTOP.width}px`,
    '--pip-sm-h': `${PIP_DESKTOP.height}px`,
  } as CSSProperties;

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:gap-3 sm:p-4">
        {/* Top-Left: Course switcher + subtle status pills */}
        <div className="flex min-w-0 flex-col items-start gap-1.5">
          <div ref={menuRef} className="pointer-events-auto relative">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-3.5 py-1.5 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-slate-950/80 sm:text-sm"
            >
              <span className="max-w-[10.5rem] truncate sm:max-w-xs">
                {courseTitle}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div className="absolute top-full left-0 z-30 mt-2 flex max-h-[75vh] w-72 flex-col overflow-hidden rounded-2xl border border-white/12 bg-slate-950/90 shadow-2xl backdrop-blur-md sm:w-80">
                <div className="overflow-y-auto p-1.5">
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
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold">
                              {preset.title}
                            </span>
                            {preset.badge && (
                              <span className="shrink-0 rounded-full border border-amber-300/30 bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                                {preset.badge}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-slate-400">
                            {preset.subtitle}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                            <span className="tabular-nums font-medium">
                              約{formatNumber(preset.approxDominoes)}枚
                            </span>
                            {preset.monumentBlocks ? (
                              <span className="tabular-nums rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                                + {formatNumber(preset.monumentBlocks)} 建造物ブロック
                              </span>
                            ) : null}
                          </div>
                        </div>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 bg-white/[0.03] p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMuralModalOpen(true);
                      setMenuOpen(false);
                    }}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/8 px-2.5 py-2 text-[11px] font-semibold text-slate-100 transition hover:border-amber-300/40 hover:bg-amber-300/15 hover:text-amber-100"
                  >
                    <Grid className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">オリジナル壁画を作る</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditorModalOpen(true);
                      setMenuOpen(false);
                    }}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/8 px-2.5 py-2 text-[11px] font-semibold text-slate-100 transition hover:border-sky-300/40 hover:bg-sky-300/15 hover:text-sky-100"
                  >
                    <PenTool className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span className="truncate">簡易コースエディタ</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {(touchTriggerMode || highlightReplayActive) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {touchTriggerMode && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-slate-950/70 px-2.5 py-1 text-[10px] font-semibold text-amber-200 shadow-md backdrop-blur-md sm:text-[11px]">
                  <MousePointerClick className="h-3 w-3 shrink-0 text-amber-300" />
                  <span>タッチ起爆 ON（ドミノをクリックで倒す）</span>
                </div>
              )}

              {highlightReplayActive && (
                <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-sky-300/35 bg-slate-950/75 py-0.5 pr-1 pl-2.5 text-[10px] font-semibold text-sky-200 shadow-md backdrop-blur-md sm:text-[11px]">
                  <Sparkles className="h-3 w-3 shrink-0 animate-pulse text-sky-300" />
                  <span>ハイライト巡回中</span>
                  <button
                    type="button"
                    onClick={() => handlers?.stopHighlightReplay?.()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white transition hover:bg-white/25"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    停止
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Recording pill + compact translucent counter + monument chip + MM:SS timer */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {isRecording && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-red-400/50 bg-red-950/80 px-2.5 py-1 text-[11px] font-bold text-red-200 shadow-lg backdrop-blur-md sm:text-xs">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
              <span className="tabular-nums">
                REC {formatShortTime(recordingMs)}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md sm:gap-2.5 sm:px-3.5 sm:text-sm">
            <span className="tabular-nums font-semibold text-white">
              {formatNumber(fallenCount)}{' '}
              <span className="text-slate-400">/ {formatNumber(totalCount)}</span>
            </span>

            {monumentStats.totalBlocks > 0 && (
              <>
                <span className="h-3 w-px bg-white/15" />
                <span className="tabular-nums rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 sm:text-xs">
                  建造物 {formatNumber(monumentStats.collapsedBlocks)}/
                  {formatNumber(monumentStats.totalBlocks)}
                </span>
              </>
            )}

            <span className="h-3 w-px bg-white/15" />
            <span className="tabular-nums font-medium text-slate-300">
              {formatShortTime(elapsedMs)}
            </span>
          </div>
        </div>
      </header>

      {/* Picture-in-Picture translucent frame overlay matching exact WebGL PiP coordinates */}
      {pipEnabled && (
        <div
          style={pipStyle}
          className="pointer-events-none fixed top-[var(--pip-top)] right-[var(--pip-right)] z-20 h-[var(--pip-h)] w-[var(--pip-w)] rounded-xl border border-white/30 shadow-[0_8px_28px_rgba(0,0,0,0.65)] ring-1 ring-slate-950/60 sm:top-[var(--pip-sm-top)] sm:right-[var(--pip-sm-right)] sm:h-[var(--pip-sm-h)] sm:w-[var(--pip-sm-w)]"
        >
          <div className="pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-between gap-1 rounded-t-[11px] border-b border-white/15 bg-slate-950/70 px-1.5 py-0.5 text-[10px] backdrop-blur-sm">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setPipMode('overview')}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-medium transition ${
                  pipMode === 'overview'
                    ? 'bg-amber-300 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                全体俯瞰
              </button>
              <button
                type="button"
                onClick={() => setPipMode('next_monument')}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-medium transition ${
                  pipMode === 'next_monument'
                    ? 'bg-amber-300 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                次の関門
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPipEnabled(false)}
              className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded text-slate-300 transition hover:bg-white/15 hover:text-white"
              aria-label="PiP小窓を閉じる"
              title="PiPを閉じる (P)"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default BroadcastHud;
