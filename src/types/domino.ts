export type DominoState = 'standing' | 'falling' | 'fallen';

export type CameraMode = 'tv' | 'drone' | 'overhead' | 'orbit' | 'fpv';

export type PipMode = 'overview' | 'next_monument';

export interface PipViewportConfig {
  width: number;
  height: number;
  top: number;
  right: number;
}

export const PIP_DESKTOP = {
  width: 256,
  height: 144,
  top: 64,
  right: 16,
} as const satisfies PipViewportConfig;

export const PIP_MOBILE = {
  width: 168,
  height: 96,
  top: 56,
  right: 12,
} as const satisfies PipViewportConfig;

export type ShowMode = 'perfect' | 'happening';

export type AudioMode = 'full' | 'domino_only' | 'mute';

export type SceneryTheme = 'day' | 'sunset' | 'night';

export type PlaybackPhase =
  | 'ready'
  | 'running'
  | 'paused'
  | 'happening_stopped'
  | 'completed';

export interface DominoInstance {
  id: number;
  zoneId: string;
  /** World coordinates (x, y, z) at the bottom-center pivot of the domino */
  position: [number, number, number];
  /** Y-axis rotation [rad] indicating the forward falling direction */
  yaw: number;
  /** RGB hex color (0xRRGGBB) */
  color: number;
  /** Current collapse state */
  state: DominoState;
  /** Current tilt angle [rad] (0 = upright, ~1.35 = leaning on next domino) */
  angle: number;
  /** Current angular velocity [rad/s] */
  angularVelocity: number;
  /** Downstream domino IDs triggered when this domino tips past threshold */
  nextIds: number[];
  /** Optional gimmick ID triggered when this domino falls */
  triggerGimmickId?: string;
  /** Marks hero/trigger dominoes such as the golden first domino */
  isSpecial?: boolean;
}

export interface CourseProp {
  id: string;
  type:
    | 'stair_step'
    | 'bridge_deck'
    | 'pillar'
    | 'ramp'
    | 'ball_chute'
    | 'seesaw_base'
    | 'podium'
    | 'mural_frame';
  position: [number, number, number];
  size: [number, number, number];
  rotation?: [number, number, number];
  color?: number;
}

export interface ZoneDefinition {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  startDominoId: number;
  endDominoId: number;
  startPosition: [number, number, number];
}

export interface CameraCue {
  triggerDominoId: number;
  mode: 'chase' | 'fixed' | 'overhead' | 'dramatic_slow';
  position?: [number, number, number];
  offset?: [number, number, number];
  lookAt?: [number, number, number];
  lookAtOffset?: [number, number, number];
  transitionSeconds: number;
  slowMotionScale?: number;
  slowMotionDurationSec?: number;
}

export interface CommentaryCue {
  triggerDominoId: number;
  text: string;
  emphasis?: 'normal' | 'highlight' | 'alert';
  durationMs: number;
}

export type MonumentShape =
  | 'cylinder_tower'
  | 'torii_monument'
  | 'pagoda_monument'
  | 'castle_monument'
  | 'pyramid_monument'
  | 'colosseum_monument'
  | 'arc_monument'
  | 'eiffel_monument'
  | 'tokyo_tower_monument';

export type CollapseMechanism =
  | 'button_hammer'
  | 'spring_piston'
  | 'wrecking_ball'
  | 'catapult_boulder'
  | 'battering_ram'
  | 'drop_weight_pulley';

export type PitagoraSoundKind =
  | 'xylophone'
  | 'pendulum_clack'
  | 'cart_launch'
  | 'flag_pop'
  | 'helix_tick'
  | 'amplifier_thump';

export interface GimmickDefinition {
  id: string;
  type:
    | 'ball_run'
    | 'seesaw'
    | 'tower_collapse'
    | 'confetti'
    | 'xylophone_run'
    | 'pendulum_relay'
    | 'rolling_cart'
    | 'marble_helix'
    | 'domino_amplifier';
  triggerDominoId: number;
  targetDominoId?: number;
  origin: [number, number, number];
  endPosition?: [number, number, number];
  directionYaw?: number;
  towerRadius?: number;
  towerLayers?: number;
  monumentShape?: MonumentShape;
  monumentScale?: number;
  collapseMechanism?: CollapseMechanism;
  flagLabel?: string;
  helixRadius?: number;
  helixTurns?: number;
  xylophoneNotes?: number[];
  amplifierSteps?: number;
  amplifierMaxScale?: number;
}

export type LandmarkType =
  | 'torii_gate'
  | 'machiya_house'
  | 'pagoda_5'
  | 'japanese_castle'
  | 'euro_townhouse'
  | 'clock_tower'
  | 'canal_water'
  | 'arch_bridge'
  | 'colosseum'
  | 'aqueduct'
  | 'parthenon'
  | 'arc_de_triomphe'
  | 'eiffel_tower'
  | 'pyramid'
  | 'obelisk'
  | 'taj_mahal'
  | 'great_wall_tower'
  | 'tokyo_tower'
  | 'tokyo_building';

export interface LandmarkDefinition {
  id: string;
  type: LandmarkType;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  size?: [number, number, number];
  color?: number;
}

export interface CourseDefinition {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  estimatedDurationSec: number;
  totalDominoes: number;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  zones: ZoneDefinition[];
  dominoes: DominoInstance[];
  props: CourseProp[];
  landmarks?: LandmarkDefinition[];
  cameraCues: CameraCue[];
  commentaryCues: CommentaryCue[];
  gimmicks: GimmickDefinition[];
  happeningCandidateIds: number[];
}

export interface CoursePresetMeta {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  approxDominoes: number;
  estimatedDurationSec: number;
  badge: string;
  monumentBlocks?: number;
}

export interface ZoneProgressRange {
  zoneId: string;
  index: number;
  name: string;
  startRatio: number;
  endRatio: number;
}

export interface MonumentStats {
  collapsedBlocks: number;
  totalBlocks: number;
  collapsedMonuments: number;
  totalMonuments: number;
}

export type EditorStampType =
  | 'branch'
  | 'stair'
  | 'xylophone'
  | 'ball_run'
  | 'domino_amplifier'
  | 'monument'
  | 'mural';

export interface EditorPathStroke {
  id: string;
  points: Array<[number, number]>;
  colorHex?: number;
}

export interface EditorStamp {
  id: string;
  type: EditorStampType;
  x: number;
  z: number;
  yaw?: number;
  label?: string;
  monumentShape?: MonumentShape;
}

export interface EditorBlueprint {
  version: 1;
  title: string;
  strokes: EditorPathStroke[];
  stamps: EditorStamp[];
}

export type BroadcastEvent =
  | {
      type: 'DOMINO_FALLEN';
      dominoId: number;
      count: number;
      total: number;
      position: [number, number, number];
      zoneId: string;
    }
  | {
      type: 'ZONE_ENTERED';
      zone: ZoneDefinition;
    }
  | {
      type: 'CAMERA_CUE';
      cue: CameraCue;
    }
  | {
      type: 'COMMENTARY';
      cue: CommentaryCue;
    }
  | {
      type: 'HAPPENING_STOPPED';
      dominoId: number;
      position: [number, number, number];
    }
  | {
      type: 'GIMMICK_TRIGGERED';
      gimmick: GimmickDefinition;
    }
  | {
      type: 'GIMMICK_IMPACT';
      gimmick: GimmickDefinition;
    }
  | {
      type: 'PITAGORA_SOUND';
      kind: PitagoraSoundKind;
      noteIndex?: number;
      freqHz?: number;
      position?: [number, number, number];
    }
  | {
      type: 'COURSE_COMPLETED';
      elapsedMs: number;
      rescueCount: number;
      totalCount: number;
    };

export interface EngineCommandHandlers {
  pushFirst: (strength?: number) => void;
  rescueHappening: () => void;
  jumpToZone: (zoneId: string) => void;
  seekToProgress: (ratio: number, options?: { pause?: boolean }) => void;
  resetCourse: () => void;
  setCourse: (courseId: string) => void;
  tipDominoAt?: (dominoId: number, strength?: number) => void;
  focusFront?: () => void;
  captureScreenshot?: () => void;
  toggleRecording?: () => void;
  startHighlightReplay?: () => void;
  stopHighlightReplay?: () => void;
  loadCustomCourse?: (course: CourseDefinition) => void;
  loadCustomMural?: (matrix: number[][], title: string) => void;
  loadEditorBlueprint?: (blueprint: EditorBlueprint) => void;
}

export interface CameraSettings {
  /** Distance multiplier from active front/target (0.45..2.4, default 1.0) */
  distance: number;
  /** Height multiplier (0.35..2.4, default 1.0) */
  height: number;
  /** Horizontal orbit angle offset around front in degrees (-180..180, default 0) */
  angleOffsetDeg: number;
  /** Perspective camera FOV in degrees (32..72, default 48) */
  fov: number;
  /** Camera follow responsiveness multiplier (0.3..2.5, default 1.0) */
  smoothness: number;
  /** Whether dramatic slow-motion triggers automatically at highlights */
  autoSlowMo: boolean;
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  distance: 1.0,
  height: 1.0,
  angleOffsetDeg: 0,
  fov: 48,
  smoothness: 1.0,
  autoSlowMo: true,
};
