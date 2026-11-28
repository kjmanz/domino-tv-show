import { create } from 'zustand';
import type {
  AudioMode,
  CameraMode,
  CommentaryCue,
  EngineCommandHandlers,
  PlaybackPhase,
  ShowMode,
  ZoneDefinition,
} from '../types/domino';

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
  showMode: ShowMode;
  audioMode: AudioMode;
  playbackSpeed: 0.25 | 1 | 2;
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
  setShowMode: (showMode: ShowMode) => void;
  setAudioMode: (audioMode: AudioMode) => void;
  setPlaybackSpeed: (speed: 0.25 | 1 | 2) => void;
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
  courseId: 'full-special',
  courseTitle: '王道特番フルコース',
  zones: [],
  phase: 'ready',
  cameraMode: 'tv',
  showMode: 'perfect',
  audioMode: 'full',
  playbackSpeed: 1,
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
  setShowMode: (showMode) => set({ showMode }),
  setAudioMode: (audioMode) => set({ audioMode }),
  setPlaybackSpeed: (playbackSpeed) => set({ playbackSpeed }),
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
