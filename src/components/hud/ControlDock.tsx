import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  Hand,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Tv,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { COURSE_PRESETS } from '../../course';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import type { AudioMode, CameraMode } from '../../types/domino';
import {
  formatNumber,
  formatProgressPercent,
  formatZoneTitle,
} from './formatters';

const CAMERA_OPTIONS: Array<{
  mode: CameraMode;
  label: string;
  keyHint: string;
}> = [
  { mode: 'tv', label: 'TV中継', keyHint: '1' },
  { mode: 'drone', label: '追従', keyHint: '2' },
  { mode: 'overhead', label: '俯瞰', keyHint: '3' },
  { mode: 'orbit', label: '自由', keyHint: '4' },
];

const SPEED_OPTIONS: Array<0.25 | 1 | 2> = [0.25, 1, 2];

const AUDIO_CYCLE: Record<
  AudioMode,
  { next: AudioMode; label: string }
> = {
  full: { next: 'domino_only', label: 'フル音声' },
  domino_only: { next: 'mute', label: 'ドミノ音のみ' },
  mute: { next: 'full', label: 'ミュート' },
};

export function ControlDock() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const toggleHud = useBroadcastStore((s) => s.toggleHud);
  const phase = useBroadcastStore((s) => s.phase);
  const setPhase = useBroadcastStore((s) => s.setPhase);
  const cameraMode = useBroadcastStore((s) => s.cameraMode);
  const setCameraMode = useBroadcastStore((s) => s.setCameraMode);
  const showMode = useBroadcastStore((s) => s.showMode);
  const setShowMode = useBroadcastStore((s) => s.setShowMode);
  const audioMode = useBroadcastStore((s) => s.audioMode);
  const setAudioMode = useBroadcastStore((s) => s.setAudioMode);
  const playbackSpeed = useBroadcastStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = useBroadcastStore((s) => s.setPlaybackSpeed);
  const courseId = useBroadcastStore((s) => s.courseId);
  const courseTitle = useBroadcastStore((s) => s.courseTitle);
  const selectCourse = useBroadcastStore((s) => s.selectCourse);
  const zones = useBroadcastStore((s) => s.zones);
  const currentZone = useBroadcastStore((s) => s.currentZone);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const handlers = useBroadcastStore((s) => s.handlers);

  const [courseMenuOpen, setCourseMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!courseMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setCourseMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCourseMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [courseMenuOpen]);

  if (!hudVisible) {
    return (
      <div className="pointer-events-none fixed right-4 bottom-4 z-30">
        <button
          type="button"
          onClick={() => toggleHud(true)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-slate-200 opacity-20 shadow-lg backdrop-blur-md transition-opacity duration-200 hover:opacity-100 focus:opacity-100"
          title="HUDを表示 (H)"
        >
          <Eye className="h-3.5 w-3.5 text-amber-300" />
          HUDを表示 (H)
        </button>
      </div>
    );
  }

  const progressPct = formatProgressPercent(fallenCount, totalCount);
  const currentAudioMeta = AUDIO_CYCLE[audioMode];

  const handlePlayPause = () => {
    if (phase === 'running') {
      setPhase('paused');
    } else if (phase === 'paused') {
      setPhase('running');
    } else if (phase === 'ready') {
      handlers?.pushFirst(1);
    } else if (phase === 'happening_stopped') {
      handlers?.rescueHappening();
    } else if (phase === 'completed') {
      handlers?.resetCourse();
    }
  };

  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-2 pb-2 sm:px-4 sm:pb-3">
      <div className="pointer-events-auto mx-auto flex max-w-6xl flex-col gap-2 rounded-2xl border border-white/15 bg-slate-950/85 px-3 py-2.5 shadow-[0_10px_40px_rgba(0,0,0,0.8)] backdrop-blur-md sm:px-4">
        {/* Interactive Progress Bar + Zone 1-6 Chapter Markers */}
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-[11px] font-bold tracking-wider text-slate-400">
            進行
          </span>
          <div className="relative flex h-5 flex-1 items-center">
            {/* Track */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-400 to-yellow-300 transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Chapter Markers */}
            {zones.map((zone, idx) => {
              const ratio =
                totalCount > 0
                  ? Math.min(0.96, Math.max(0.02, zone.startDominoId / totalCount))
                  : zones.length > 1
                    ? (idx / zones.length) * 0.92 + 0.02
                    : 0.02;
              const isActive = currentZone?.id === zone.id;
              const isCleared =
                phase === 'completed' || fallenCount >= zone.endDominoId;

              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => handlers?.jumpToZone(zone.id)}
                  style={{ left: `${ratio * 100}%` }}
                  className={`group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border px-1.5 py-0.5 text-[10px] font-black leading-none transition-transform hover:z-20 hover:scale-110 ${
                    isActive
                      ? 'z-10 border-yellow-200 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                      : isCleared
                        ? 'border-emerald-300/70 bg-emerald-500 text-slate-950'
                        : 'border-slate-500 bg-slate-900 text-slate-200 hover:border-amber-300'
                  }`}
                >
                  Z{zone.index}
                  {/* Hover Tooltip */}
                  <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-amber-400/40 bg-slate-950/95 px-2.5 py-1 text-left text-[11px] font-bold text-white shadow-xl group-hover:block">
                    <span className="text-amber-300">第{zone.index}関門:</span>{' '}
                    {formatZoneTitle(zone.name)}
                    <span className="block text-[10px] font-normal text-slate-400">
                      クリックでジャンプ
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <span className="font-digital tabular-nums w-10 shrink-0 text-right text-xs font-bold text-amber-300">
            {progressPct}%
          </span>
        </div>

        {/* Main Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Play/Pause, Reset, Speed */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handlePlayPause}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black transition ${
                phase === 'running'
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : phase === 'happening_stopped'
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {phase === 'running' ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  一時停止
                </>
              ) : phase === 'happening_stopped' ? (
                <>
                  <Hand className="h-3.5 w-3.5" />
                  押し直す
                </>
              ) : phase === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  再開
                </>
              ) : phase === 'completed' ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  再スタート
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  スタート
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handlers?.resetCourse()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-white/30 hover:bg-slate-800"
              title="最初からリセット"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">リセット</span>
            </button>

            <div className="flex items-center rounded-lg border border-white/10 bg-slate-900/80 p-0.5">
              {SPEED_OPTIONS.map((speed) => {
                const active = playbackSpeed === speed;
                return (
                  <button
                    key={speed}
                    type="button"
                    onClick={() => setPlaybackSpeed(speed)}
                    className={`font-digital cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold transition ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {speed}x
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center: Camera Modes */}
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900/80 p-0.5">
            <Camera className="ml-1.5 hidden h-3.5 w-3.5 text-sky-400 md:block" />
            {CAMERA_OPTIONS.map((opt) => {
              const active = cameraMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => setCameraMode(opt.mode)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`rounded px-1 text-[9px] font-black ${
                      active
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {opt.keyHint}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right: Show Mode, Audio Mode, Course Selector, HUD Hide */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Show Mode Toggle */}
            <button
              type="button"
              onClick={() =>
                setShowMode(showMode === 'perfect' ? 'happening' : 'perfect')
              }
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                showMode === 'perfect'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-orange-400/50 bg-orange-500/20 text-orange-200 hover:bg-orange-500/30'
              }`}
              title="番組モード切替"
            >
              {showMode === 'perfect' ? (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  パーフェクト
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5 text-orange-400" />
                  ハプニング
                </>
              )}
            </button>

            {/* Audio Mode Cycler */}
            <button
              type="button"
              onClick={() => setAudioMode(currentAudioMeta.next)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:border-white/30 hover:bg-slate-800"
              title="音声モード切替"
            >
              {audioMode === 'full' ? (
                <Volume2 className="h-3.5 w-3.5 text-sky-400" />
              ) : audioMode === 'domino_only' ? (
                <Music className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span className="hidden md:inline">{currentAudioMeta.label}</span>
            </button>

            {/* Course Preset Selector Popover */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setCourseMenuOpen((open) => !open)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/20"
              >
                <Tv className="h-3.5 w-3.5 text-amber-400" />
                <span className="max-w-[9rem] truncate">{courseTitle}</span>
                <ChevronUp
                  className={`h-3.5 w-3.5 transition-transform ${
                    courseMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {courseMenuOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 w-72 rounded-xl border border-amber-400/40 bg-slate-950/95 p-2 shadow-2xl backdrop-blur-md">
                  <div className="mb-1.5 flex items-center gap-1.5 px-2 py-1 text-[11px] font-black tracking-wider text-amber-300">
                    <Flag className="h-3.5 w-3.5" />
                    放送コースを選択
                  </div>
                  <div className="flex flex-col gap-1">
                    {COURSE_PRESETS.map((preset) => {
                      const selected = preset.id === courseId;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            selectCourse(preset.id);
                            setCourseMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition ${
                            selected
                              ? 'border-amber-400 bg-amber-400/15'
                              : 'border-white/5 bg-slate-900/70 hover:border-white/20 hover:bg-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-white">
                              {preset.title}
                            </span>
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              {preset.badge}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-300">
                            {preset.subtitle}
                          </span>
                          <span className="font-digital text-[10px] text-slate-400">
                            約 {formatNumber(preset.approxDominoes)} 枚 / 約{' '}
                            {Math.round(preset.estimatedDurationSec / 60 * 10) / 10}分
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Hide HUD Button */}
            <button
              type="button"
              onClick={() => toggleHud(false)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 transition hover:border-white/30 hover:text-white"
              title="HUDを非表示 (H)"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">HUD非表示 (H)</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default ControlDock;
