import { create } from 'zustand';
import {
  DEFAULT_CAMERA_SETTINGS,
  type AudioMode,
  type CameraMode,
  type CameraSettings,
  type CommentaryCue,
  type EngineCommandHandlers,
  type MonumentStats,
  type PipMode,
  type PlaybackPhase,
  type SceneryTheme,
  type ShowMode,
  type ZoneDefinition,
  type ZoneProgressRange,
} from '../types/domino';

const PREFS_STORAGE_KEY = 'domino-tv-show:prefs:v1';

const DEFAULT_MONUMENT_STATS: MonumentStats = {
  collapsedBlocks: 0,
  totalBlocks: 0,
  collapsedMonuments: 0,
  totalMonuments: 0,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampFinite(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
}

function sanitizeCameraSettings(
  raw: unknown,
  fallback: CameraSettings = DEFAULT_CAMERA_SETTINGS
): CameraSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  return {
    distance: clampFinite(obj.distance, 0.45, 2.4, fallback.distance),
    height: clampFinite(obj.height, 0.35, 2.4, fallback.height),
    angleOffsetDeg: clampFinite(
      obj.angleOffsetDeg,
      -180,
      180,
      fallback.angleOffsetDeg
    ),
    fov: clampFinite(obj.fov, 32, 72, fallback.fov),
    smoothness: clampFinite(obj.smoothness, 0.3, 2.5, fallback.smoothness),
    autoSlowMo:
      typeof obj.autoSlowMo === 'boolean' ? obj.autoSlowMo : fallback.autoSlowMo,
  };
}

function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[]
): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

interface PersistedPrefs {
  cameraSettings: CameraSettings;
  sceneryTheme: SceneryTheme;
  audioMode: AudioMode;
  masterVolume: number;
  commentaryEnabled: boolean;
  showMode: ShowMode;
  pipEnabled: boolean;
  pipMode: PipMode;
  touchTriggerMode: boolean;
}

const DEFAULT_PREFS: PersistedPrefs = {
  cameraSettings: { ...DEFAULT_CAMERA_SETTINGS },
  sceneryTheme: 'day',
  audioMode: 'domino_only',
  masterVolume: 0.9,
  commentaryEnabled: false,
  showMode: 'perfect',
  pipEnabled: false,
  pipMode: 'overview',
  touchTriggerMode: false,
};

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function loadPersistedPrefs(): PersistedPrefs {
  const storage = getSafeStorage();
  if (!storage) {
    return {
      ...DEFAULT_PREFS,
      cameraSettings: { ...DEFAULT_PREFS.cameraSettings },
    };
  }
  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFS,
        cameraSettings: { ...DEFAULT_PREFS.cameraSettings },
      };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return {
        ...DEFAULT_PREFS,
        cameraSettings: { ...DEFAULT_PREFS.cameraSettings },
      };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      cameraSettings: sanitizeCameraSettings(obj.cameraSettings),
      sceneryTheme: isOneOf(obj.sceneryTheme, ['day', 'sunset', 'night'])
        ? obj.sceneryTheme
        : DEFAULT_PREFS.sceneryTheme,
      audioMode: isOneOf(obj.audioMode, ['full', 'domino_only', 'mute'])
        ? obj.audioMode
        : DEFAULT_PREFS.audioMode,
      masterVolume: clampFinite(
        obj.masterVolume,
        0,
        1,
        DEFAULT_PREFS.masterVolume
      ),
      commentaryEnabled:
        typeof obj.commentaryEnabled === 'boolean'
          ? obj.commentaryEnabled
          : DEFAULT_PREFS.commentaryEnabled,
      showMode: isOneOf(obj.showMode, ['perfect', 'happening'])
        ? obj.showMode
        : DEFAULT_PREFS.showMode,
      pipEnabled:
        typeof obj.pipEnabled === 'boolean'
          ? obj.pipEnabled
          : DEFAULT_PREFS.pipEnabled,
      pipMode: isOneOf(obj.pipMode, ['overview', 'next_monument'])
        ? obj.pipMode
        : DEFAULT_PREFS.pipMode,
      touchTriggerMode:
        typeof obj.touchTriggerMode === 'boolean'
          ? obj.touchTriggerMode
          : DEFAULT_PREFS.touchTriggerMode,
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      cameraSettings: { ...DEFAULT_PREFS.cameraSettings },
    };
  }
}

function savePersistedPrefs(state: PersistedPrefs): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: PersistedPrefs = {
      cameraSettings: state.cameraSettings,
      sceneryTheme: state.sceneryTheme,
      audioMode: state.audioMode,
      masterVolume: state.masterVolume,
      commentaryEnabled: state.commentaryEnabled,
      showMode: state.showMode,
      pipEnabled: state.pipEnabled,
      pipMode: state.pipMode,
      touchTriggerMode: state.touchTriggerMode,
    };
    storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or security errors
  }
}

export interface ActiveCommentary extends CommentaryCue {
  seq: number;
}

export interface TelemetryUpdate {
  fallenCount?: number;
  totalCount?: number;
  elapsedMs?: number;
  currentZone?: ZoneDefinition | null;
  monumentStats?: MonumentStats;
}

export interface CourseMetadataUpdate {
  courseId: string;
  courseTitle: string;
  zones: ZoneDefinition[];
  totalCount: number;
  zoneProgressRanges?: ZoneProgressRange[];
  monumentStats?: MonumentStats;
}

export interface BroadcastState {
  // Course & playback configuration
  courseId: string;
  courseTitle: string;
  zones: ZoneDefinition[];
  zoneProgressRanges: ZoneProgressRange[];
  phase: PlaybackPhase;
  cameraMode: CameraMode;
  cameraSettings: CameraSettings;
  showMode: ShowMode;
  audioMode: AudioMode;
  masterVolume: number;
  commentaryEnabled: boolean;
  sceneryTheme: SceneryTheme;
  playbackSpeed: number;
  hudVisible: boolean;
  pipEnabled: boolean;
  pipMode: PipMode;
  touchTriggerMode: boolean;
  isRecording: boolean;
  recordingMs: number;
  highlightReplayActive: boolean;
  muralModalOpen: boolean;
  editorModalOpen: boolean;

  // Live telemetry
  fallenCount: number;
  totalCount: number;
  elapsedMs: number;
  currentZone: ZoneDefinition | null;
  activeCommentary: ActiveCommentary | null;
  rescueCount: number;
  stalledDominoId: number | null;
  pushCharge: number;
  monumentStats: MonumentStats;

  // Imperative engine bridge
  handlers: EngineCommandHandlers | null;
  registerHandlers: (handlers: EngineCommandHandlers | null) => void;

  // Actions
  setCameraMode: (cameraMode: CameraMode) => void;
  updateCameraSettings: (patch: Partial<CameraSettings>) => void;
  resetCameraSettings: () => void;
  setShowMode: (showMode: ShowMode) => void;
  setAudioMode: (audioMode: AudioMode) => void;
  setMasterVolume: (volume: number) => void;
  setCommentaryEnabled: (enabled: boolean) => void;
  setSceneryTheme: (sceneryTheme: SceneryTheme) => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleHud: (visible?: boolean) => void;
  setPipEnabled: (enabled: boolean) => void;
  setPipMode: (mode: PipMode) => void;
  setTouchTriggerMode: (enabled: boolean) => void;
  setRecordingState: (isRecording: boolean, recordingMs?: number) => void;
  setHighlightReplayActive: (active: boolean) => void;
  setMuralModalOpen: (open: boolean) => void;
  setEditorModalOpen: (open: boolean) => void;
  setPhase: (phase: PlaybackPhase) => void;
  setPushCharge: (charge: number) => void;
  updateTelemetry: (payload: TelemetryUpdate) => void;
  setCommentary: (cue: CommentaryCue | null) => void;
  triggerHappening: (dominoId: number) => void;
  clearHappening: () => void;
  setCompleted: (elapsedMs?: number) => void;
  resetTelemetry: () => void;
  selectCourse: (courseId: string) => void;
  setCourseMetadata: (meta: CourseMetadataUpdate) => void;
}

let commentarySeq = 0;
const initialPrefs = loadPersistedPrefs();

export const useBroadcastStore = create<BroadcastState>((set, get) => ({
  courseId: 'domino-monuments',
  courseTitle: 'ドミノ建築・世界遺産大崩壊',
  zones: [],
  zoneProgressRanges: [],
  phase: 'ready',
  cameraMode: 'tv',
  cameraSettings: initialPrefs.cameraSettings,
  showMode: initialPrefs.showMode,
  audioMode: initialPrefs.audioMode,
  masterVolume: initialPrefs.masterVolume,
  commentaryEnabled: initialPrefs.commentaryEnabled,
  sceneryTheme: initialPrefs.sceneryTheme,
  playbackSpeed: 1.0,
  hudVisible: true,
  pipEnabled: initialPrefs.pipEnabled,
  pipMode: initialPrefs.pipMode,
  touchTriggerMode: initialPrefs.touchTriggerMode,
  isRecording: false,
  recordingMs: 0,
  highlightReplayActive: false,
  muralModalOpen: false,
  editorModalOpen: false,

  fallenCount: 0,
  totalCount: 0,
  elapsedMs: 0,
  currentZone: null,
  activeCommentary: null,
  rescueCount: 0,
  stalledDominoId: null,
  pushCharge: 0,
  monumentStats: { ...DEFAULT_MONUMENT_STATS },

  handlers: null,
  registerHandlers: (handlers) => set({ handlers }),

  setCameraMode: (cameraMode) => set({ cameraMode }),
  updateCameraSettings: (patch) => {
    set((state) => ({
      cameraSettings: sanitizeCameraSettings(
        { ...state.cameraSettings, ...patch },
        state.cameraSettings
      ),
    }));
    savePersistedPrefs(get());
  },
  resetCameraSettings: () => {
    set({ cameraSettings: { ...DEFAULT_CAMERA_SETTINGS } });
    savePersistedPrefs(get());
  },
  setShowMode: (showMode) => {
    set({ showMode });
    savePersistedPrefs(get());
  },
  setAudioMode: (audioMode) => {
    set({ audioMode });
    savePersistedPrefs(get());
  },
  setMasterVolume: (volume) => {
    set((state) => ({
      masterVolume: clampFinite(volume, 0, 1, state.masterVolume),
    }));
    savePersistedPrefs(get());
  },
  setCommentaryEnabled: (commentaryEnabled) => {
    set({ commentaryEnabled });
    savePersistedPrefs(get());
  },
  setSceneryTheme: (sceneryTheme) => {
    set({ sceneryTheme });
    savePersistedPrefs(get());
  },
  setPlaybackSpeed: (speed) =>
    set({
      playbackSpeed: Number.isFinite(speed) ? clamp(speed, 0.2, 4.0) : 1.0,
    }),
  toggleHud: (visible) =>
    set((state) => ({
      hudVisible: typeof visible === 'boolean' ? visible : !state.hudVisible,
    })),
  setPipEnabled: (pipEnabled) => {
    set({ pipEnabled });
    savePersistedPrefs(get());
  },
  setPipMode: (pipMode) => {
    set({ pipMode });
    savePersistedPrefs(get());
  },
  setTouchTriggerMode: (touchTriggerMode) => {
    set({ touchTriggerMode });
    savePersistedPrefs(get());
  },
  setRecordingState: (isRecording, recordingMs) =>
    set((state) => ({
      isRecording,
      recordingMs:
        recordingMs !== undefined && Number.isFinite(recordingMs)
          ? Math.max(0, recordingMs)
          : state.recordingMs,
    })),
  setHighlightReplayActive: (highlightReplayActive) =>
    set({ highlightReplayActive }),
  setMuralModalOpen: (muralModalOpen) => set({ muralModalOpen }),
  setEditorModalOpen: (editorModalOpen) => set({ editorModalOpen }),
  setPhase: (phase) => set({ phase }),
  setPushCharge: (charge) =>
    set({ pushCharge: Math.max(0, Math.min(1, charge)) }),

  updateTelemetry: (payload) =>
    set((state) => ({
      fallenCount: payload.fallenCount ?? state.fallenCount,
      totalCount: payload.totalCount ?? state.totalCount,
      elapsedMs: payload.elapsedMs ?? state.elapsedMs,
      currentZone:
        payload.currentZone !== undefined
          ? payload.currentZone
          : state.currentZone,
      monumentStats: payload.monumentStats ?? state.monumentStats,
    })),

  setCommentary: (cue) => {
    if (!cue) {
      set({ activeCommentary: null });
      return;
    }
    commentarySeq += 1;
    set({
      activeCommentary: {
        ...cue,
        seq: commentarySeq,
      },
    });
  },

  triggerHappening: (dominoId) =>
    set({
      phase: 'happening_stopped',
      stalledDominoId: dominoId,
    }),

  clearHappening: () =>
    set((state) => ({
      phase: 'running',
      stalledDominoId: null,
      rescueCount: state.rescueCount + 1,
    })),

  setCompleted: (elapsedMs) =>
    set((state) => ({
      phase: 'completed',
      stalledDominoId: null,
      elapsedMs: elapsedMs ?? state.elapsedMs,
    })),

  resetTelemetry: () =>
    set((state) => ({
      phase: 'ready',
      fallenCount: 0,
      elapsedMs: 0,
      currentZone: state.zones[0] ?? null,
      activeCommentary: null,
      rescueCount: 0,
      stalledDominoId: null,
      pushCharge: 0,
      highlightReplayActive: false,
      monumentStats: {
        ...state.monumentStats,
        collapsedBlocks: 0,
        collapsedMonuments: 0,
      },
    })),

  selectCourse: (courseId) => {
    const { handlers } = get();
    set((state) => ({
      courseId,
      phase: 'ready',
      fallenCount: 0,
      elapsedMs: 0,
      currentZone: state.zones[0] ?? null,
      activeCommentary: null,
      rescueCount: 0,
      stalledDominoId: null,
      pushCharge: 0,
      highlightReplayActive: false,
      monumentStats: {
        ...state.monumentStats,
        collapsedBlocks: 0,
        collapsedMonuments: 0,
      },
    }));
    handlers?.setCourse(courseId);
  },

  setCourseMetadata: ({
    courseId,
    courseTitle,
    zones,
    totalCount,
    zoneProgressRanges,
    monumentStats,
  }) =>
    set({
      courseId,
      courseTitle,
      zones,
      zoneProgressRanges: zoneProgressRanges ?? [],
      totalCount,
      currentZone: zones[0] ?? null,
      fallenCount: 0,
      elapsedMs: 0,
      phase: 'ready',
      activeCommentary: null,
      rescueCount: 0,
      stalledDominoId: null,
      pushCharge: 0,
      highlightReplayActive: false,
      monumentStats: monumentStats ?? { ...DEFAULT_MONUMENT_STATS },
    }),
}));
