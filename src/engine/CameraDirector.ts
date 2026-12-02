import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  DEFAULT_CAMERA_SETTINGS,
  type CameraCue,
  type CameraMode,
  type CameraSettings,
  type CourseDefinition,
  type PlaybackPhase,
} from '../types/domino';

export interface CameraUpdateState {
  phase: PlaybackPhase;
  frontPosition: [number, number, number];
  frontYaw: number;
  stalledPosition?: [number, number, number];
}

/**
 * Automated Japanese TV-special broadcast camera director + OrbitControls bridge.
 * Supports smooth exponential damping across TV cues, drone chase, wide overhead,
 * free user orbit, happening close-up, and grand finale sweep.
 */
export class CameraDirector {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private course: CourseDefinition;

  private mode: CameraMode = 'tv';
  private settings: CameraSettings = { ...DEFAULT_CAMERA_SETTINGS };
  private activeCue: CameraCue | null = null;
  private slowMoRemaining = 0;
  private slowMoScale = 1;
  private currentTimeScale = 1;

  private smoothedYaw = 0;
  private anchorYaw = 0;
  private targetAnchorYaw = 0;
  private anchorYawLocked = false;
  private cueMinDist = Infinity;
  private lastFrontPos: [number, number, number] = [0, 0, 0];
  private idleClock = 0;
  private readonly smoothedFront = new THREE.Vector3();
  private frontInitialized = false;
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private readonly posVelocity = new THREE.Vector3();
  private readonly lookAtVelocity = new THREE.Vector3();
  private initialized = false;

  private shakeRemaining = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  private shakePhase = 0;
  private readonly lastAppliedShake = new THREE.Vector3();

  private focusTransition: {
    elapsed: number;
    duration: number;
    startPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endPos: THREE.Vector3;
    endTarget: THREE.Vector3;
  } | null = null;

  private readonly onControlsStart = (): void => {
    this.focusTransition = null;
  };

  constructor(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    course: CourseDefinition
  ) {
    this.camera = camera;
    this.controls = controls;
    this.course = course;
    this.controls.addEventListener('start', this.onControlsStart);
    this.setCourse(course);
  }

  public setCourse(course: CourseDefinition): void {
    this.camera.position.sub(this.lastAppliedShake);
    this.lastAppliedShake.set(0, 0, 0);
    this.shakeRemaining = 0;
    this.shakeDuration = 0;
    this.shakeIntensity = 0;
    this.focusTransition = null;

    this.course = course;
    this.activeCue = null;
    this.cueMinDist = Infinity;
    this.slowMoRemaining = 0;
    this.slowMoScale = 1;
    this.currentTimeScale = 1;
    this.initialized = false;
    this.frontInitialized = false;
    this.posVelocity.set(0, 0, 0);
    this.lookAtVelocity.set(0, 0, 0);

    const first = course.dominoes[0];
    this.smoothedYaw = first ? first.yaw : 0;
    this.anchorYaw = first ? first.yaw : 0;
    this.targetAnchorYaw = this.anchorYaw;
    this.anchorYawLocked = true;

    if (first) {
      const fx = Math.sin(this.smoothedYaw);
      const fz = Math.cos(this.smoothedYaw);
      const rx = Math.cos(this.smoothedYaw);
      const rz = -Math.sin(this.smoothedYaw);

      this.desiredPos.set(
        first.position[0] - fx * 4.2 + rx * 2.5,
        first.position[1] + 2.4,
        first.position[2] - fz * 4.2 + rz * 2.5
      );
      this.desiredLookAt.set(
        first.position[0] + fx * 1.6,
        first.position[1] + 0.65,
        first.position[2] + fz * 1.6
      );
      this.applySettingsTransform();
      this.camera.position.copy(this.desiredPos);
      this.currentLookAt.copy(this.desiredLookAt);
      this.controls.target.copy(this.currentLookAt);
      this.camera.lookAt(this.currentLookAt);
      this.initialized = true;
    }
  }

  public setSettings(settings: CameraSettings): void {
    this.settings = { ...settings };
  }

  public setMode(mode: CameraMode): void {
    const prevMode = this.mode;
    this.mode = mode;
    if (mode === 'tv' && prevMode !== 'tv') {
      if (
        this.activeCue &&
        this.frontInitialized &&
        this.isCueStaleForFront(this.activeCue, this.lastFrontPos, true)
      ) {
        this.activeCue = null;
        this.cueMinDist = Infinity;
        this.anchorYawLocked = false;
      } else if (!this.activeCue) {
        this.anchorYawLocked = false;
      }
    }
    if (mode === 'orbit' && prevMode !== 'orbit') {
      this.controls.enabled = true;
      this.controls.target.copy(this.currentLookAt);
      this.controls.update();
      this.posVelocity.set(0, 0, 0);
      this.lookAtVelocity.set(0, 0, 0);
    } else if (mode !== 'orbit') {
      this.focusTransition = null;
      this.controls.enabled = false;
      if (prevMode === 'orbit') {
        this.posVelocity.set(0, 0, 0);
        this.lookAtVelocity.set(0, 0, 0);
      }
    }
  }

  public triggerShake(intensity: number, durationSec = 0.45): void {
    const clampedIntensity = Math.max(0, Math.min(2.5, intensity));
    const clampedDuration = Math.max(0.05, Math.min(3.0, durationSec));
    const currentAmp =
      this.shakeDuration > 0
        ? this.shakeIntensity * (this.shakeRemaining / this.shakeDuration)
        : 0;
    if (clampedIntensity >= currentAmp) {
      this.shakeIntensity = clampedIntensity;
      this.shakeDuration = clampedDuration;
      this.shakeRemaining = clampedDuration;
    }
  }

  public focusOnFront(): void {
    const first = this.course.dominoes[0];
    const fxPos = this.frontInitialized
      ? this.smoothedFront.x
      : first
        ? first.position[0]
        : 0;
    const fyPos = this.frontInitialized
      ? this.smoothedFront.y
      : first
        ? first.position[1]
        : 0;
    const fzPos = this.frontInitialized
      ? this.smoothedFront.z
      : first
        ? first.position[2]
        : 0;
    const yaw = this.frontInitialized
      ? this.smoothedYaw
      : first
        ? first.yaw
        : 0;

    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    if (this.mode === 'orbit') {
      const startPos = this.camera.position.clone().sub(this.lastAppliedShake);
      const endTarget = new THREE.Vector3(
        fxPos + fx * 1.4,
        fyPos + 0.65,
        fzPos + fz * 1.4
      );
      const endPos = new THREE.Vector3(
        fxPos - fx * 6.5 + rx * 4.5,
        fyPos + 4.8,
        fzPos - fz * 6.5 + rz * 4.5
      );
      this.focusTransition = {
        elapsed: 0,
        duration: 0.55,
        startPos,
        startTarget: this.controls.target.clone(),
        endPos,
        endTarget,
      };
    } else if (this.mode === 'tv') {
      this.activeCue = null;
      this.cueMinDist = Infinity;
      this.anchorYawLocked = false;
    }
  }

  public onCameraCue(cue: CameraCue): void {
    this.activeCue = cue;
    this.cueMinDist = Infinity;
    if (cue.mode === 'chase') {
      this.anchorYawLocked = false;
    } else if (cue.mode === 'dramatic_slow') {
      this.slowMoScale = cue.slowMotionScale ?? 0.28;
      this.slowMoRemaining = cue.slowMotionDurationSec ?? 3.5;
    }
  }

  public getTimeScale(): number {
    return this.currentTimeScale;
  }

  public update(dt: number, state: CameraUpdateState): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    this.idleClock += safeDt;

    // Remove previous frame's transient shake offset so damping/OrbitControls stay drift-free
    this.camera.position.sub(this.lastAppliedShake);
    this.lastAppliedShake.set(0, 0, 0);

    if (this.shakeRemaining > 0 && this.shakeDuration > 0) {
      this.shakePhase += safeDt * 58;
      const norm = this.shakeRemaining / this.shakeDuration;
      const amp = this.shakeIntensity * norm * norm;
      this.lastAppliedShake.set(
        (Math.sin(this.shakePhase * 1.13) + 0.5 * Math.cos(this.shakePhase * 2.71)) *
          0.67 *
          amp,
        (Math.cos(this.shakePhase * 1.47) + 0.5 * Math.sin(this.shakePhase * 3.19)) *
          0.55 *
          amp,
        (Math.sin(this.shakePhase * 1.89 + 1.2) +
          0.5 * Math.cos(this.shakePhase * 2.41)) *
          0.67 *
          amp
      );
      this.shakeRemaining = Math.max(0, this.shakeRemaining - safeDt);
      if (this.shakeRemaining === 0) {
        this.shakeIntensity = 0;
      }
    }

    if (this.slowMoRemaining > 0) {
      this.slowMoRemaining = Math.max(0, this.slowMoRemaining - safeDt);
      if (this.slowMoRemaining === 0) {
        this.slowMoScale = 1;
      }
    }

    const targetTimeScale =
      this.settings.autoSlowMo && this.slowMoRemaining > 0
        ? this.slowMoScale
        : 1;
    this.currentTimeScale +=
      (targetTimeScale - this.currentTimeScale) * (1 - Math.exp(-7.0 * safeDt));

    const fovAlpha = 1 - Math.exp(-6 * safeDt);
    if (Math.abs(this.camera.fov - this.settings.fov) > 0.01) {
      this.camera.fov += (this.settings.fov - this.camera.fov) * fovAlpha;
      this.camera.updateProjectionMatrix();
    }

    // Free user Orbit mode: never fight OrbitControls
    if (this.mode === 'orbit') {
      if (this.focusTransition) {
        this.focusTransition.elapsed += safeDt;
        const t = Math.min(
          1,
          this.focusTransition.elapsed / Math.max(0.01, this.focusTransition.duration)
        );
        const ease = 1 - Math.pow(1 - t, 3);
        this.camera.position.lerpVectors(
          this.focusTransition.startPos,
          this.focusTransition.endPos,
          ease
        );
        this.controls.target.lerpVectors(
          this.focusTransition.startTarget,
          this.focusTransition.endTarget,
          ease
        );
        if (t >= 1) {
          this.focusTransition = null;
        }
      }
      this.controls.enabled = true;
      this.controls.update();
      this.currentLookAt.copy(this.controls.target);
      if (this.lastAppliedShake.lengthSq() > 0) {
        this.camera.position.add(this.lastAppliedShake);
        this.camera.lookAt(this.controls.target);
      }
      return;
    }

    this.controls.enabled = false;

    const distToFront = Math.hypot(
      state.frontPosition[0] - this.smoothedFront.x,
      state.frontPosition[1] - this.smoothedFront.y,
      state.frontPosition[2] - this.smoothedFront.z
    );
    if (!this.frontInitialized || distToFront > 45) {
      this.smoothedFront.set(
        state.frontPosition[0],
        state.frontPosition[1],
        state.frontPosition[2]
      );
      this.frontInitialized = true;
    } else {
      const frontAlpha = 1 - Math.exp(-4.2 * this.settings.smoothness * safeDt);
      this.smoothedFront.x +=
        (state.frontPosition[0] - this.smoothedFront.x) * frontAlpha;
      this.smoothedFront.y +=
        (state.frontPosition[1] - this.smoothedFront.y) * frontAlpha;
      this.smoothedFront.z +=
        (state.frontPosition[2] - this.smoothedFront.z) * frontAlpha;
    }

    const trackedFront: [number, number, number] = [
      this.smoothedFront.x,
      this.smoothedFront.y,
      this.smoothedFront.z,
    ];
    this.lastFrontPos = trackedFront;

    if (!this.anchorYawLocked) {
      this.targetAnchorYaw = state.frontYaw;
      this.anchorYawLocked = true;
    }
    const anchorDiff = Math.atan2(
      Math.sin(this.targetAnchorYaw - this.anchorYaw),
      Math.cos(this.targetAnchorYaw - this.anchorYaw)
    );
    this.anchorYaw +=
      anchorDiff * (1 - Math.exp(-2.6 * this.settings.smoothness * safeDt));

    const yawDiff = Math.atan2(
      Math.sin(state.frontYaw - this.smoothedYaw),
      Math.cos(state.frontYaw - this.smoothedYaw)
    );
    this.smoothedYaw +=
      yawDiff * (1 - Math.exp(-2.4 * this.settings.smoothness * safeDt));

    let dampingLambda = 4.2;

    if (state.phase === 'happening_stopped') {
      const target = state.stalledPosition ?? trackedFront;
      const fx = Math.sin(this.smoothedYaw);
      const fz = Math.cos(this.smoothedYaw);
      const rx = Math.cos(this.smoothedYaw);
      const rz = -Math.sin(this.smoothedYaw);

      this.desiredPos.set(
        target[0] + fx * 3.1 + rx * 2.2,
        target[1] + 2.3,
        target[2] + fz * 3.1 + rz * 2.2
      );
      this.desiredLookAt.set(target[0], target[1] + 0.55, target[2]);
      dampingLambda = 6.5;
    } else if (this.mode === 'overhead') {
      const { minX, maxX, minZ, maxZ } = this.course.bounds;
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const span = Math.max(maxX - minX, maxZ - minZ, 26);
      const height = Math.max(26, Math.min(155, span * 0.85));

      this.desiredPos.set(cx, height, cz + span * 0.22);
      this.desiredLookAt.set(cx, 0, cz);
      this.applySettingsTransform();
      dampingLambda = 3.2;
    } else if (state.phase === 'completed') {
      const bounds = this.course.bounds;
      const lastZone = this.course.zones[this.course.zones.length - 1];
      const focusX = lastZone
        ? lastZone.startPosition[0]
        : (bounds.minX + bounds.maxX) * 0.5;
      const focusZ = lastZone
        ? lastZone.startPosition[2]
        : (bounds.minZ + bounds.maxZ) * 0.5;
      const sweepAngle = this.idleClock * 0.06;
      const span = Math.max(
        22,
        Math.min(72, Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.42)
      );

      this.desiredPos.set(
        focusX + Math.cos(sweepAngle) * span * 0.65,
        span * 0.72,
        focusZ + Math.sin(sweepAngle) * span * 0.65
      );
      this.desiredLookAt.set(focusX, 0.5, focusZ);
      this.applySettingsTransform();
      dampingLambda = 2.0;
    } else if (state.phase === 'ready') {
      const first = this.course.dominoes[0];
      const p = first ? first.position : trackedFront;
      const yaw = first ? first.yaw : this.smoothedYaw;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      const sway = Math.sin(this.idleClock * 0.45) * 0.08;

      this.desiredPos.set(
        p[0] - fx * 4.2 + rx * (2.4 + sway),
        p[1] + 2.35,
        p[2] - fz * 4.2 + rz * (2.4 + sway)
      );
      this.desiredLookAt.set(p[0] + fx * 1.6, p[1] + 0.65, p[2] + fz * 1.6);
      this.applySettingsTransform();
      dampingLambda = 4.0;
    } else if (this.mode === 'drone') {
      this.computeChasePose(
        trackedFront,
        [3.5, 6.8, -10.5],
        [0, 0.5, 1.8],
        this.smoothedYaw
      );
      this.applySettingsTransform();
      dampingLambda = 2.6;
    } else if (this.mode === 'fpv') {
      const fx = Math.sin(this.smoothedYaw);
      const fz = Math.cos(this.smoothedYaw);
      this.desiredPos.set(
        trackedFront[0] - fx * 2.4,
        trackedFront[1] + 1.15,
        trackedFront[2] - fz * 2.4
      );
      this.desiredLookAt.set(
        trackedFront[0] + fx * 5.8,
        trackedFront[1] + 0.55,
        trackedFront[2] + fz * 5.8
      );
      this.applySettingsTransform();
      dampingLambda = 4.6;
    } else {
      // 'tv' mode
      dampingLambda = this.computeTvCuePose(trackedFront);
      this.applySettingsTransform();
    }

    const effectiveLambda = dampingLambda * this.settings.smoothness;
    if (!this.initialized) {
      this.camera.position.copy(this.desiredPos);
      this.currentLookAt.copy(this.desiredLookAt);
      this.posVelocity.set(0, 0, 0);
      this.lookAtVelocity.set(0, 0, 0);
      this.initialized = true;
    } else {
      this.smoothDampVec3(
        this.camera.position,
        this.desiredPos,
        this.posVelocity,
        effectiveLambda * 1.45,
        safeDt
      );
      this.smoothDampVec3(
        this.currentLookAt,
        this.desiredLookAt,
        this.lookAtVelocity,
        effectiveLambda * 1.85,
        safeDt
      );
    }

    this.controls.target.copy(this.currentLookAt);
    if (this.lastAppliedShake.lengthSq() > 0) {
      this.camera.position.add(this.lastAppliedShake);
    }
    this.camera.lookAt(this.currentLookAt);
  }

  public dispose(): void {
    this.controls.removeEventListener('start', this.onControlsStart);
  }

  private smoothDampVec3(
    current: THREE.Vector3,
    target: THREE.Vector3,
    velocity: THREE.Vector3,
    omega: number,
    dt: number
  ): void {
    if (dt <= 0) return;
    const w = Math.max(0.1, omega);
    const exp = Math.exp(-w * dt);

    const cx = current.x - target.x;
    const cy = current.y - target.y;
    const cz = current.z - target.z;

    const tx = (velocity.x + w * cx) * dt;
    const ty = (velocity.y + w * cy) * dt;
    const tz = (velocity.z + w * cz) * dt;

    velocity.x = (velocity.x - w * tx) * exp;
    velocity.y = (velocity.y - w * ty) * exp;
    velocity.z = (velocity.z - w * tz) * exp;

    current.x = target.x + (cx + tx) * exp;
    current.y = target.y + (cy + ty) * exp;
    current.z = target.z + (cz + tz) * exp;
  }

  private applySettingsTransform(): void {
    let relX = this.desiredPos.x - this.desiredLookAt.x;
    let relY = this.desiredPos.y - this.desiredLookAt.y;
    let relZ = this.desiredPos.z - this.desiredLookAt.z;

    relX *= this.settings.distance;
    relZ *= this.settings.distance;
    relY *= this.settings.height;

    const rad = (this.settings.angleOffsetDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rx = relX * cos + relZ * sin;
    const rz = -relX * sin + relZ * cos;

    const minY = Math.max(0.85, this.desiredLookAt.y + 0.35);
    this.desiredPos.set(
      this.desiredLookAt.x + rx,
      Math.max(minY, this.desiredLookAt.y + relY),
      this.desiredLookAt.z + rz
    );
  }

  private computeChasePose(
    front: [number, number, number],
    localOffset: [number, number, number],
    localLookOffset: [number, number, number],
    headingYaw: number = this.smoothedYaw
  ): void {
    const fx = Math.sin(headingYaw);
    const fz = Math.cos(headingYaw);
    const rx = Math.cos(headingYaw);
    const rz = -Math.sin(headingYaw);

    this.desiredPos.set(
      front[0] + rx * localOffset[0] + fx * localOffset[2],
      front[1] + localOffset[1],
      front[2] + rz * localOffset[0] + fz * localOffset[2]
    );
    this.desiredLookAt.set(
      front[0] + rx * localLookOffset[0] + fx * localLookOffset[2],
      front[1] + localLookOffset[1],
      front[2] + rz * localLookOffset[0] + fz * localLookOffset[2]
    );
  }

  private isCueStaleForFront(
    cue: CameraCue,
    front: [number, number, number],
    modeSwitch = false
  ): boolean {
    if (cue.mode === 'chase') {
      return false;
    }
    if (cue.mode === 'fixed' || cue.mode === 'dramatic_slow') {
      if (!cue.position && !cue.lookAt) {
        return false;
      }
      const look = cue.lookAt ?? cue.position!;
      const dist = Math.hypot(front[0] - look[0], front[2] - look[2]);
      if (modeSwitch) {
        return dist > 20;
      }
      return dist > 28 || (this.cueMinDist < 12 && dist > 18);
    }
    if (cue.mode === 'overhead') {
      if (!cue.position && !cue.lookAt) {
        return false;
      }
      const look = cue.lookAt ?? cue.position!;
      const dist = Math.hypot(front[0] - look[0], front[2] - look[2]);
      if (modeSwitch) {
        return dist > 34;
      }
      return dist > 40 || (this.cueMinDist < 24 && dist > 34);
    }
    return false;
  }

  private computeTvCuePose(front: [number, number, number]): number {
    const cue = this.activeCue;
    if (!cue) {
      this.computeChasePose(front, [-6.5, 9.0, -10.5], [0, 0.5, 1.5], this.anchorYaw);
      return 2.4;
    }

    let cueDist = Infinity;
    if (
      (cue.mode === 'fixed' || cue.mode === 'dramatic_slow' || cue.mode === 'overhead') &&
      (cue.lookAt || cue.position)
    ) {
      const look = cue.lookAt ?? cue.position!;
      cueDist = Math.hypot(front[0] - look[0], front[2] - look[2]);
      this.cueMinDist = Math.min(this.cueMinDist, cueDist);
      if (this.isCueStaleForFront(cue, front, false)) {
        this.activeCue = null;
        this.cueMinDist = Infinity;
        this.anchorYawLocked = false;
        this.computeChasePose(front, [-6.5, 9.0, -10.5], [0, 0.5, 1.5], this.anchorYaw);
        return 2.4;
      }
    }

    const lambda = Math.min(
      2.6,
      Math.max(1.1, 2.4 / Math.max(0.4, cue.transitionSeconds))
    );

    if (cue.mode === 'fixed') {
      if (cue.position) {
        this.desiredPos.set(cue.position[0], cue.position[1], cue.position[2]);
      } else {
        const off = cue.offset ?? [6, 5.5, 6];
        this.desiredPos.set(front[0] + off[0], front[1] + off[1], front[2] + off[2]);
      }

      if (cue.lookAt) {
        const u = Math.max(0, Math.min(1, (26 - cueDist) / 12));
        const blend = u * u * (3 - 2 * u) * 0.22;
        this.desiredLookAt.set(
          cue.lookAt[0] * (1 - blend) + front[0] * blend,
          cue.lookAt[1] * (1 - blend) + (front[1] + 0.5) * blend,
          cue.lookAt[2] * (1 - blend) + front[2] * blend
        );
      } else {
        const lo = cue.lookAtOffset ?? [0, 0.5, 0];
        this.desiredLookAt.set(front[0] + lo[0], front[1] + lo[1], front[2] + lo[2]);
      }
      return lambda;
    }

    if (cue.mode === 'overhead') {
      const look = cue.lookAt ?? front;
      if (cue.position) {
        this.desiredPos.set(cue.position[0], cue.position[1], cue.position[2]);
      } else {
        const off = cue.offset ?? [0, 28, 12];
        this.desiredPos.set(look[0] + off[0], look[1] + off[1], look[2] + off[2]);
      }
      const lo = cue.lookAtOffset ?? [0, 0, 0];
      this.desiredLookAt.set(look[0] + lo[0], look[1] + lo[1], look[2] + lo[2]);
      return lambda;
    }

    if (cue.mode === 'dramatic_slow') {
      if (cue.position) {
        this.desiredPos.set(cue.position[0], cue.position[1], cue.position[2]);
      } else {
        const off = cue.offset ?? [4.2, 3.6, 5.2];
        this.desiredPos.set(front[0] + off[0], front[1] + off[1], front[2] + off[2]);
      }
      if (cue.lookAt) {
        this.desiredLookAt.set(cue.lookAt[0], cue.lookAt[1], cue.lookAt[2]);
      } else {
        const lo = cue.lookAtOffset ?? [0, 0.75, 0];
        this.desiredLookAt.set(front[0] + lo[0], front[1] + lo[1], front[2] + lo[2]);
      }
      return Math.min(2.8, Math.max(1.8, lambda));
    }

    // 'chase'
    if (cue.position) {
      this.desiredPos.set(cue.position[0], cue.position[1], cue.position[2]);
      const look = cue.lookAt ?? front;
      this.desiredLookAt.set(look[0], look[1], look[2]);
    } else {
      const off = cue.offset ?? [-6.5, 9.0, -10.5];
      const lo = cue.lookAtOffset ?? [0, 0.5, 1.5];
      this.computeChasePose(front, off, lo, this.anchorYaw);
    }
    return lambda;
  }
}
