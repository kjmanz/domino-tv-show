import { create } from 'zustand';
import {
  DEFAULT_CAMERA_SETTINGS,
  type AudioMode,
  type CameraMode,
  type CameraSettings,
  type CommentaryCue,
  type EngineCommandHandlers,
  type PlaybackPhase,
  type SceneryTheme,
  type ShowMode,
  type ZoneDefinition,
} from '../types/domino';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface ActiveCommentary extends CommentaryCue {
  seq: number;
}

export interface TelemetryUpdate {
  fallenCount?: number;
  totalCount?: number;
  elapsedMs?: number;
  currentZone?: ZoneDefinition | null;
}

export interface CourseMetadataUpdate {
  courseId: string;
  courseTitle: string;
  zones: ZoneDefinition[];
  totalCount: number;
}

export interface BroadcastState {
  // Course & playback configuration
  courseId: string;
  courseTitle: string;
  zones: ZoneDefinition[];
  phase: PlaybackPhase;
  cameraMode: CameraMode;
  cameraSettings: CameraSettings;
  showMode: ShowMode;
  audioMode: AudioMode;
  sceneryTheme: SceneryTheme;
  playbackSpeed: number;
  hudVisible: boolean;

  // Live telemetry
  fallenCount: number;
  totalCount: number;
  elapsedMs: number;
  currentZone: ZoneDefinition | null;
  activeCommentary: ActiveCommentary | null;
  rescueCount: number;
  stalledDominoId: number | null;
  pushCharge: number;

  // Imperative engine bridge
  handlers: EngineCommandHandlers | null;
  registerHandlers: (handlers: EngineCommandHandlers | null) => void;

  // Actions
  setCameraMode: (cameraMode: CameraMode) => void;
  updateCameraSettings: (patch: Partial<CameraSettings>) => void;
  resetCameraSettings: () => void;
  setShowMode: (showMode: ShowMode) => void;
  setAudioMode: (audioMode: AudioMode) => void;
  setSceneryTheme: (sceneryTheme: SceneryTheme) => void;
  setPlaybackSpeed: (speed: number) => void;
  toggleHud: (visible?: boolean) => void;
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

export const useBroadcastStore = create<BroadcastState>((set, get) => ({
  courseId: 'domino-monuments',
  courseTitle: 'ドミノ建築・世界遺産大崩壊',
  zones: [],
  phase: 'ready',
  cameraMode: 'tv',
  cameraSettings: { ...DEFAULT_CAMERA_SETTINGS },
  showMode: 'perfect',
  audioMode: 'domino_only',
  sceneryTheme: 'day',
  playbackSpeed: 1.0,
  hudVisible: true,

  fallenCount: 0,
  totalCount: 0,
  elapsedMs: 0,
  currentZone: null,
  activeCommentary: null,
  rescueCount: 0,
  stalledDominoId: null,
  pushCharge: 0,

  handlers: null,
  registerHandlers: (handlers) => set({ handlers }),

  setCameraMode: (cameraMode) => set({ cameraMode }),
  updateCameraSettings: (patch) =>
    set((state) => {
      const next = { ...state.cameraSettings, ...patch };
      return {
        cameraSettings: {
          distance: clamp(next.distance, 0.45, 2.4),
          height: clamp(next.height, 0.35, 2.4),
          angleOffsetDeg: clamp(next.angleOffsetDeg, -180, 180),
          fov: clamp(next.fov, 32, 72),
          smoothness: clamp(next.smoothness, 0.3, 2.5),
          autoSlowMo: Boolean(next.autoSlowMo),
        },
      };
    }),
  resetCameraSettings: () =>
    set({ cameraSettings: { ...DEFAULT_CAMERA_SETTINGS } }),
  setShowMode: (showMode) => set({ showMode }),
  setAudioMode: (audioMode) => set({ audioMode }),
  setSceneryTheme: (sceneryTheme) => set({ sceneryTheme }),
  setPlaybackSpeed: (speed) =>
    set({
      playbackSpeed: Number.isFinite(speed) ? clamp(speed, 0.2, 4.0) : 1.0,
    }),
  toggleHud: (visible) =>
    set((state) => ({
      hudVisible: typeof visible === 'boolean' ? visible : !state.hudVisible,
    })),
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
    }));
    handlers?.setCourse(courseId);
  },

  setCourseMetadata: ({ courseId, courseTitle, zones, totalCount }) =>
    set({
      courseId,
      courseTitle,
      zones,
      totalCount,
      currentZone: zones[0] ?? null,
      fallenCount: 0,
      elapsedMs: 0,
      phase: 'ready',
      activeCommentary: null,
      rescueCount: 0,
      stalledDominoId: null,
      pushCharge: 0,
    }),
}));
