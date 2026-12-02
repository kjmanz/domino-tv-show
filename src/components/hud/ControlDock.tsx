import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Crosshair,
  Eye,
  EyeOff,
  Music,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import type {
  AudioMode,
  CameraMode,
  CameraSettings,
  SceneryTheme,
} from '../../types/domino';
import {
  formatNumber,
  formatProgressPercent,
  formatZoneTitle,
} from './formatters';

const CAMERA_OPTIONS: Array<{ mode: CameraMode; label: string }> = [
  { mode: 'tv', label: 'おまかせ' },
  { mode: 'drone', label: '追従' },
  { mode: 'overhead', label: '俯瞰' },
  { mode: 'orbit', label: '自由' },
  { mode: 'fpv', label: 'FPV' },
];

const SCENERY_OPTIONS: Array<{ theme: SceneryTheme; label: string }> = [
  { theme: 'day', label: '昼' },
  { theme: 'sunset', label: '夕暮れ' },
  { theme: 'night', label: '夜' },
];

const SPEED_PRESETS = [0.5, 1, 2, 4] as const;

const AUDIO_CYCLE: Record<
  AudioMode,
  { next: AudioMode; label: string }
> = {
  domino_only: { next: 'full', label: 'ドミノ音' },
  full: { next: 'mute', label: 'BGM+音' },
  mute: { next: 'domino_only', label: '消音' },
};

const ANGLE_PRESETS: Array<{
  label: string;
  patch: Partial<CameraSettings>;
}> = [
  {
    label: '標準',
    patch: {
      distance: 1.0,
      height: 1.0,
      angleOffsetDeg: 0,
      fov: 48,
      smoothness: 1.0,
    },
  },
  {
    label: 'ローアングル',
    patch: {
      distance: 0.6,
      height: 0.45,
      angleOffsetDeg: 18,
      fov: 60,
      smoothness: 1.2,
    },
  },
  {
    label: '正面',
    patch: {
      distance: 0.85,
      height: 0.7,
      angleOffsetDeg: 175,
      fov: 54,
      smoothness: 1.1,
    },
  },
  {
    label: '横追跡',
    patch: {
      distance: 0.95,
      height: 0.85,
      angleOffsetDeg: 90,
      fov: 50,
      smoothness: 1.0,
    },
  },
  {
    label: 'ワイド',
    patch: {
      distance: 1.8,
      height: 1.85,
      angleOffsetDeg: -25,
      fov: 54,
      smoothness: 0.8,
    },
  },
];

type NumericCameraKey =
  | 'distance'
  | 'height'
  | 'angleOffsetDeg'
  | 'fov'
  | 'smoothness';

const CAMERA_SLIDERS: Array<{
  key: NumericCameraKey;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}> = [
  {
    key: 'distance',
    label: '距離',
    min: 0.45,
    max: 2.4,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}x`,
  },
  {
    key: 'height',
    label: '高さ',
    min: 0.35,
    max: 2.4,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}x`,
  },
  {
    key: 'angleOffsetDeg',
    label: '角度',
    min: -180,
    max: 180,
    step: 5,
    format: (v) => `${Math.round(v)}°`,
  },
  {
    key: 'fov',
    label: '画角 (FOV)',
    min: 32,
    max: 72,
    step: 1,
    format: (v) => `${Math.round(v)}°`,
  },
  {
    key: 'smoothness',
    label: '追従スピード',
    min: 0.3,
    max: 2.5,
    step: 0.1,
    format: (v) => `${v.toFixed(1)}x`,
  },
];

interface ToggleSwitchRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleSwitchRow({ label, checked, onToggle }: ToggleSwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-medium text-slate-200">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
          checked ? 'bg-amber-400' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-slate-950 transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function ControlDock() {
  const hudVisible = useBroadcastStore((s) => s.hudVisible);
  const toggleHud = useBroadcastStore((s) => s.toggleHud);
  const phase = useBroadcastStore((s) => s.phase);
  const setPhase = useBroadcastStore((s) => s.setPhase);
  const cameraMode = useBroadcastStore((s) => s.cameraMode);
  const setCameraMode = useBroadcastStore((s) => s.setCameraMode);
  const cameraSettings = useBroadcastStore((s) => s.cameraSettings);
  const updateCameraSettings = useBroadcastStore((s) => s.updateCameraSettings);
  const resetCameraSettings = useBroadcastStore((s) => s.resetCameraSettings);
  const audioMode = useBroadcastStore((s) => s.audioMode);
  const setAudioMode = useBroadcastStore((s) => s.setAudioMode);
  const masterVolume = useBroadcastStore((s) => s.masterVolume);
  const setMasterVolume = useBroadcastStore((s) => s.setMasterVolume);
  const commentaryEnabled = useBroadcastStore((s) => s.commentaryEnabled);
  const setCommentaryEnabled = useBroadcastStore((s) => s.setCommentaryEnabled);
  const showMode = useBroadcastStore((s) => s.showMode);
  const setShowMode = useBroadcastStore((s) => s.setShowMode);
  const pipEnabled = useBroadcastStore((s) => s.pipEnabled);
  const setPipEnabled = useBroadcastStore((s) => s.setPipEnabled);
  const touchTriggerMode = useBroadcastStore((s) => s.touchTriggerMode);
  const setTouchTriggerMode = useBroadcastStore((s) => s.setTouchTriggerMode);
  const isRecording = useBroadcastStore((s) => s.isRecording);
  const sceneryTheme = useBroadcastStore((s) => s.sceneryTheme);
  const setSceneryTheme = useBroadcastStore((s) => s.setSceneryTheme);
  const playbackSpeed = useBroadcastStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = useBroadcastStore((s) => s.setPlaybackSpeed);
  const zones = useBroadcastStore((s) => s.zones);
  const zoneProgressRanges = useBroadcastStore((s) => s.zoneProgressRanges);
  const currentZone = useBroadcastStore((s) => s.currentZone);
  const fallenCount = useBroadcastStore((s) => s.fallenCount);
  const totalCount = useBroadcastStore((s) => s.totalCount);
  const handlers = useBroadcastStore((s) => s.handlers);

  const [tuningOpen, setTuningOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [hoveringZoneDot, setHoveringZoneDot] = useState(false);
  const wasPausedRef = useRef(false);
  const rafSeekRef = useRef<number | null>(null);
  const pendingRatioRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafSeekRef.current !== null) {
        cancelAnimationFrame(rafSeekRef.current);
      }
    };
  }, []);

  const hideDock = () => {
    setTuningOpen(false);
    toggleHud(false);
  };

  if (!hudVisible) {
    return (
      <div className="pointer-events-none fixed right-3 bottom-3 z-30">
        <button
          type="button"
          onClick={() => toggleHud(true)}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-slate-200 opacity-45 shadow-lg backdrop-blur-md transition-opacity duration-200 hover:opacity-100 focus:opacity-100"
          title="操作バーを表示 (H)"
        >
          <Eye className="h-3.5 w-3.5" />
          操作バーを表示 (H)
        </button>
      </div>
    );
  }

  const progressPct = formatProgressPercent(fallenCount, totalCount);
  const exactProgressPct =
    totalCount > 0
      ? Math.min(100, Math.max(0, (fallenCount / totalCount) * 100))
      : progressPct;
  const displayPct =
    isScrubbing && scrubRatio !== null ? scrubRatio * 100 : exactProgressPct;
  const previewRatio =
    isScrubbing && scrubRatio !== null ? scrubRatio : hoverRatio;
  const audioMeta = AUDIO_CYCLE[audioMode];

  const hasProgressRanges = zoneProgressRanges.length > 0;
  const findRangeForZone = (zoneId: string, idx: number) => {
    if (!hasProgressRanges) return undefined;
    return (
      zoneProgressRanges.find((r) => r.zoneId === zoneId) ??
      (zoneProgressRanges.length === zones.length
        ? zoneProgressRanges[idx]
        : undefined)
    );
  };

  const computeRatio = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = computeRatio(e.clientX);
    wasPausedRef.current = phase === 'paused';
    setIsScrubbing(true);
    setScrubRatio(ratio);
    setHoverRatio(ratio);
    pendingRatioRef.current = ratio;
    handlers?.seekToProgress(ratio, { pause: true });
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = computeRatio(e.clientX);
    setHoverRatio(ratio);
    if (!isScrubbing) return;
    setScrubRatio(ratio);
    pendingRatioRef.current = ratio;
    if (rafSeekRef.current === null) {
      rafSeekRef.current = requestAnimationFrame(() => {
        rafSeekRef.current = null;
        if (pendingRatioRef.current !== null) {
          handlers?.seekToProgress(pendingRatioRef.current, { pause: true });
        }
      });
    }
  };

  const finishScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (rafSeekRef.current !== null) {
      cancelAnimationFrame(rafSeekRef.current);
      rafSeekRef.current = null;
    }
    const finalRatio =
      e.type === 'pointercancel'
        ? (pendingRatioRef.current ?? scrubRatio ?? 0)
        : computeRatio(e.clientX);
    pendingRatioRef.current = null;
    setIsScrubbing(false);
    setScrubRatio(null);
    handlers?.seekToProgress(finalRatio, { pause: wasPausedRef.current });
  };

  const findMatchingZone = (ratio: number) => {
    if (zones.length === 0) return null;
    if (hasProgressRanges) {
      const exactRange = zoneProgressRanges.find(
        (r) => ratio >= r.startRatio && ratio <= r.endRatio
      );
      if (exactRange) {
        const matched = zones.find((z) => z.id === exactRange.zoneId);
        if (matched) return matched;
      }
      let fallbackRange = zoneProgressRanges[0];
      for (const r of zoneProgressRanges) {
        if (r.startRatio <= ratio) fallbackRange = r;
      }
      const matched = zones.find((z) => z.id === fallbackRange.zoneId);
      if (matched) return matched;
    }

    const estDomino = Math.round(ratio * totalCount);
    const exact = zones.find(
      (z) => estDomino >= z.startDominoId && estDomino <= z.endDominoId
    );
    if (exact) return exact;
    let fallback = zones[0];
    for (const z of zones) {
      if (z.startDominoId <= estDomino) fallback = z;
    }
    return fallback;
  };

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
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-2 pb-2 sm:px-4 sm:pb-3.5">
      <div className="relative mx-auto max-w-5xl">
        {/* Settings & Camera Tuning Floating Panel (anchored bottom-right above dock) */}
        {tuningOpen && (
          <div className="pointer-events-auto absolute right-0 bottom-full mb-2.5 max-h-[68vh] w-72 overflow-y-auto rounded-2xl border border-white/12 bg-slate-950/88 p-3.5 shadow-2xl backdrop-blur-md sm:w-80">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                設定・カメラ調整
              </span>
              <button
                type="button"
                onClick={resetCameraSettings}
                className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                カメラリセット
              </button>
            </div>

            {/* One-click angle presets */}
            <div className="mb-3 flex flex-wrap gap-1">
              {ANGLE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => updateCameraSettings(preset.patch)}
                  className="cursor-pointer rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/15 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Live camera sliders */}
            <div className="flex flex-col gap-2">
              {CAMERA_SLIDERS.map((slider) => {
                const value = cameraSettings[slider.key];
                return (
                  <label key={slider.key} className="flex flex-col gap-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">{slider.label}</span>
                      <span className="tabular-nums font-medium text-white">
                        {slider.format(value)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      step={slider.step}
                      value={value}
                      onChange={(e) =>
                        updateCameraSettings({
                          [slider.key]: Number(e.target.value),
                        })
                      }
                      className="h-1.5 w-full cursor-pointer accent-amber-300"
                    />
                  </label>
                );
              })}
            </div>

            {/* Master Volume Slider */}
            <div className="mt-3 border-t border-white/10 pt-2.5">
              <label className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-200">マスター音量</span>
                  <span className="tabular-nums font-medium text-white">
                    {Math.round(masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(masterVolume * 100)}
                  onChange={(e) =>
                    setMasterVolume(Number(e.target.value) / 100)
                  }
                  className="h-1.5 w-full cursor-pointer accent-amber-300"
                />
              </label>
            </div>

            {/* Scenery Theme 3-pill selector */}
            <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2.5">
              <span className="text-[11px] font-medium text-slate-200">
                風景
              </span>
              <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-white/5 p-0.5">
                {SCENERY_OPTIONS.map((opt) => {
                  const active = sceneryTheme === opt.theme;
                  return (
                    <button
                      key={opt.theme}
                      type="button"
                      onClick={() => setSceneryTheme(opt.theme)}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                        active
                          ? 'bg-amber-300 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feature Toggles */}
            <div className="mt-2.5 flex flex-col gap-2 border-t border-white/10 pt-2.5">
              <ToggleSwitchRow
                label="自動スロー"
                checked={cameraSettings.autoSlowMo}
                onToggle={() =>
                  updateCameraSettings({
                    autoSlowMo: !cameraSettings.autoSlowMo,
                  })
                }
              />
              <ToggleSwitchRow
                label="実況テロップ"
                checked={commentaryEnabled}
                onToggle={() => setCommentaryEnabled(!commentaryEnabled)}
              />
              <ToggleSwitchRow
                label="ハプニング特番"
                checked={showMode === 'happening'}
                onToggle={() =>
                  setShowMode(
                    showMode === 'happening' ? 'perfect' : 'happening'
                  )
                }
              />
              <ToggleSwitchRow
                label="PiP小窓"
                checked={pipEnabled}
                onToggle={() => setPipEnabled(!pipEnabled)}
              />
              <ToggleSwitchRow
                label="タッチ起爆"
                checked={touchTriggerMode}
                onToggle={() => setTouchTriggerMode(!touchTriggerMode)}
              />
            </div>
          </div>
        )}

        {/* Centered Collapse Tab above dock lip */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={hideDock}
            className="pointer-events-auto inline-flex cursor-pointer items-center justify-center rounded-t-lg border border-b-0 border-white/12 bg-slate-950/70 px-3 py-0.5 text-slate-300 opacity-75 backdrop-blur-md transition hover:text-white hover:opacity-100"
            aria-label="操作バーを隠す"
            title="隠す (H)"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Main Floating Dock */}
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-2xl border border-white/12 bg-slate-950/75 px-2.5 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md sm:gap-2 sm:px-4 sm:py-2.5">
          {/* Interactive Scrubbable Seek Bar + Zone dots */}
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={finishScrub}
            onPointerCancel={finishScrub}
            onPointerLeave={() => {
              if (!isScrubbing) setHoverRatio(null);
            }}
            className="group/seek relative flex h-5 cursor-pointer touch-none select-none items-center sm:h-6"
          >
            {/* Visual Track */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15 transition-all group-hover/seek:h-2">
              <div
                className={`h-full rounded-full bg-amber-300/95 ${
                  isScrubbing
                    ? 'transition-none'
                    : 'transition-[width] duration-100 ease-linear'
                }`}
                style={{ width: `${displayPct}%` }}
              />
            </div>

            {/* Draggable Thumb Circle */}
            <div
              style={{ left: `${displayPct}%` }}
              className={`pointer-events-none absolute top-1/2 z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.9)] transition-opacity ${
                isScrubbing
                  ? 'scale-110 opacity-100'
                  : 'opacity-0 group-hover/seek:opacity-100'
              }`}
            />

            {/* Floating Hover / Scrub Preview Tooltip */}
            {previewRatio !== null &&
              (!hoveringZoneDot || isScrubbing) &&
              (() => {
                const estDomino = Math.round(previewRatio * totalCount);
                const matchingZone = findMatchingZone(previewRatio);
                const clampedLeft = Math.min(
                  92,
                  Math.max(8, previewRatio * 100)
                );
                return (
                  <div
                    style={{ left: `${clampedLeft}%` }}
                    className="pointer-events-none absolute bottom-full z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/15 bg-slate-950/90 px-2.5 py-1 text-center text-[11px] shadow-xl backdrop-blur-md"
                  >
                    <div className="flex items-center justify-center gap-1.5 font-semibold text-white">
                      <span className="tabular-nums text-amber-300">
                        {Math.round(previewRatio * 100)}%
                      </span>
                      <span className="text-white/30">|</span>
                      <span className="tabular-nums">
                        {formatNumber(estDomino)}枚
                      </span>
                    </div>
                    {matchingZone && (
                      <div className="text-[10px] text-slate-300">
                        {formatZoneTitle(matchingZone.name)}
                      </div>
                    )}
                  </div>
                );
              })()}

            {zones.map((zone, idx) => {
              const range = findRangeForZone(zone.id, idx);
              const rawRatio = range
                ? range.startRatio
                : totalCount > 0
                  ? zone.startDominoId / totalCount
                  : zones.length > 1
                    ? idx / zones.length
                    : 0.02;
              const ratio = Math.min(0.96, Math.max(0.02, rawRatio));
              const progressRatio =
                totalCount > 0 ? fallenCount / totalCount : 0;
              const isActive = currentZone?.id === zone.id;
              const isCleared = range
                ? phase === 'completed' ||
                  progressRatio >= range.endRatio - 0.0001
                : phase === 'completed' || fallenCount >= zone.endDominoId;

              return (
                <button
                  key={zone.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerEnter={() => setHoveringZoneDot(true)}
                  onPointerLeave={() => setHoveringZoneDot(false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    handlers?.jumpToZone(zone.id);
                  }}
                  style={{ left: `${ratio * 100}%` }}
                  className={`group absolute top-1/2 flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-[9px] font-bold transition-transform hover:z-25 hover:scale-125 ${
                    isActive
                      ? 'z-10 bg-amber-300 text-slate-950 shadow-[0_0_8px_rgba(252,211,77,0.8)]'
                      : isCleared
                        ? 'bg-emerald-400 text-slate-950'
                        : 'border border-white/30 bg-slate-900 text-slate-200 hover:border-white/70'
                  }`}
                >
                  {zone.index}
                  <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/15 bg-slate-950/90 px-2 py-1 text-[11px] font-medium text-white shadow-lg group-hover:block">
                    {formatZoneTitle(zone.name)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Main Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            {/* a. Playback */}
            <div className="order-1 flex items-center gap-1">
              <button
                type="button"
                onClick={handlePlayPause}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white text-slate-950 transition hover:bg-amber-200 sm:h-8 sm:w-8"
                title={phase === 'running' ? '一時停止' : '再生'}
              >
                {phase === 'running' ? (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handlers?.resetCourse()}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/15 hover:text-white sm:h-8 sm:w-8"
                title="最初からリセット (R)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* b. Speed adjustment (secondary on mobile, inline on sm+) */}
            <div className="order-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 sm:order-2 sm:gap-2 sm:px-2.5 sm:py-1">
              <span className="tabular-nums w-7 text-[10px] font-semibold text-amber-300 sm:w-8 sm:text-[11px]">
                {playbackSpeed.toFixed(1)}x
              </span>
              <input
                type="range"
                min={0.2}
                max={4.0}
                step={0.1}
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                className="h-1 w-12 cursor-pointer accent-amber-300 sm:w-20"
                aria-label="再生速度"
              />
              <div className="hidden items-center gap-0.5 md:flex">
                {SPEED_PRESETS.map((speed) => {
                  const active = Math.abs(playbackSpeed - speed) < 0.05;
                  return (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => setPlaybackSpeed(speed)}
                      className={`tabular-nums cursor-pointer rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
                        active
                          ? 'bg-amber-300 text-slate-950'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {speed}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* c. Camera mode pills + orbit Focus Front */}
            <div className="order-2 flex items-center gap-1 sm:order-3">
              <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-white/5 p-0.5">
                {CAMERA_OPTIONS.map((opt) => {
                  const active = cameraMode === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => setCameraMode(opt.mode)}
                      className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-medium transition sm:px-2.5 sm:py-1 sm:text-[11px] ${
                        active
                          ? 'bg-white text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {cameraMode === 'orbit' && (
                <button
                  type="button"
                  onClick={() => handlers?.focusFront?.()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-300/35 bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-300/25 sm:px-2.5 sm:py-1 sm:text-[11px]"
                  title="先頭ドミノへ移動 (F)"
                >
                  <Crosshair className="h-3 w-3" />
                  <span>先頭へ</span>
                </button>
              )}
            </div>

            {/* d & e. Media buttons + Settings + Audio + UI Hide */}
            <div className="order-4 flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => handlers?.captureScreenshot?.()}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/15 hover:text-white sm:h-auto sm:w-auto sm:gap-1 sm:px-2 sm:py-1"
                title="スクリーンショット (C)"
                aria-label="スクリーンショット"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handlers?.toggleRecording?.()}
                className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition sm:h-auto sm:w-auto sm:gap-1 sm:px-2 sm:py-1 ${
                  isRecording
                    ? 'border-red-400/60 bg-red-500/25 text-red-200 hover:bg-red-500/35'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white'
                }`}
                title={isRecording ? '録画を停止' : '録画を開始'}
                aria-label={isRecording ? '録画を停止' : '録画を開始'}
              >
                {isRecording ? (
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)]" />
                ) : (
                  <Video className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setTuningOpen((open) => !open)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium transition sm:gap-1.5 sm:px-2.5 sm:text-[11px] ${
                  tuningOpen
                    ? 'border-amber-300/70 bg-amber-300/20 text-amber-200'
                    : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white'
                }`}
                title="設定・カメラ調整"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>設定</span>
              </button>

              <button
                type="button"
                onClick={() => setAudioMode(audioMeta.next)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/15 hover:text-white sm:px-2.5"
                title={`音声: ${audioMeta.label}`}
              >
                {audioMode === 'full' ? (
                  <Volume2 className="h-3.5 w-3.5 text-sky-300" />
                ) : audioMode === 'domino_only' ? (
                  <Music className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="hidden md:inline">{audioMeta.label}</span>
              </button>

              <button
                type="button"
                onClick={hideDock}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-medium text-slate-200 transition hover:bg-white/15 hover:text-white sm:px-2.5 sm:text-[11px]"
                title="操作バーとUIを隠す (H)"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>隠す</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default ControlDock;
