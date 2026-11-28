import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioEngine } from '../../audio/AudioEngine';
import { buildCourse } from '../../course';
import { CameraDirector } from '../../engine/CameraDirector';
import { SimulationEngine } from '../../engine/SimulationEngine';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import type {
  BroadcastEvent,
  CourseDefinition,
  DominoInstance,
  SceneryTheme,
} from '../../types/domino';
import { LandmarkBuilder } from './LandmarkBuilder';
import { MechanismBuilder } from './MechanismBuilder';
import { PitagoraBuilder } from './PitagoraBuilder';
import { SceneryBuilder } from './SceneryBuilder';
import { VenueBuilder } from './VenueBuilder';

const TELEMETRY_INTERVAL_MS = 80;
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);

function createBeveledDominoGeometry(
  width = 0.42,
  height = 1.0,
  thickness = 0.14
): THREE.BufferGeometry {
  const bevel = 0.016;
  const innerW = Math.max(0.05, width - bevel * 2);
  const innerH = Math.max(0.05, height - bevel * 2);
  const innerD = Math.max(0.02, thickness - bevel * 2);
  const hw = innerW * 0.5;
  const hh = innerH * 0.5;
  const r = Math.min(0.014, hw * 0.25, hh * 0.25);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  });

  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) * 0.5;
    const cz = (geo.boundingBox.min.z + geo.boundingBox.max.z) * 0.5;
    geo.translate(-cx, -geo.boundingBox.min.y, -cz);
  }
  return geo;
}

function createWoodGrainBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle vertical beechwood grain streaks
  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const shade = Math.floor(110 + rand() * 38);
    ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.18 + rand() * 0.22})`;
    ctx.lineWidth = 0.8 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(
      x + (rand() - 0.5) * 4,
      size * 0.33,
      x + (rand() - 0.5) * 4,
      size * 0.66,
      x + (rand() - 0.5) * 2,
      size
    );
    ctx.stroke();
  }

  // Fine short wood pores
  for (let i = 0; i < 180; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const len = 4 + rand() * 14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(95,95,95,0.22)' : 'rgba(155,155,155,0.18)';
    ctx.fillRect(px, py, 1, len);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  return tex;
}

interface GimmickVisuals {
  group: THREE.Group;
  ballMeshes: THREE.Group[];
  seesawGroups: THREE.Group[];
  towerMesh: THREE.InstancedMesh | null;
  confettiMesh: THREE.InstancedMesh | null;
  disposables: Array<{ dispose: () => void }>;
}

function disposeGimmickVisuals(
  scene: THREE.Scene,
  visuals: GimmickVisuals | null
): void {
  if (!visuals) return;
  scene.remove(visuals.group);
  for (const item of visuals.disposables) {
    item.dispose();
  }
  visuals.disposables.length = 0;
}

function buildGimmickVisuals(
  scene: THREE.Scene,
  engine: SimulationEngine,
  woodBumpMap: THREE.Texture
): GimmickVisuals {
  const solver = engine.getGimmickSolver();
  const group = new THREE.Group();
  group.name = 'GimmickVisuals';
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Metallic rolling spheres (with dark equatorial band so spin is clearly visible)
  const ballStates = solver.getBallStates();
  const ballMeshes: THREE.Group[] = [];
  if (ballStates.length > 0) {
    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.14,
    });
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.5,
      roughness: 0.35,
    });
    disposables.push(sphereMat, bandMat);

    for (const ball of ballStates) {
      const holder = new THREE.Group();
      const sphereGeo = new THREE.SphereGeometry(ball.radius, 24, 24);
      const bandGeo = new THREE.TorusGeometry(ball.radius * 0.99, 0.028, 8, 24);
      disposables.push(sphereGeo, bandGeo);

      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.castShadow = true;
      sphere.receiveShadow = true;

      const band = new THREE.Mesh(bandGeo, bandMat);
      band.rotation.y = Math.PI * 0.5;

      holder.add(sphere, band);
      holder.position.set(ball.position[0], ball.position[1], ball.position[2]);
      holder.visible = ball.active;
      group.add(holder);
      ballMeshes.push(holder);
    }
  }

  // 2. Wooden seesaw planks
  const seesawStates = solver.getSeesawStates();
  const seesawGroups: THREE.Group[] = [];
  if (seesawStates.length > 0) {
    const plankGeo = new THREE.BoxGeometry(0.72, 0.12, 3.05);
    const tipGeo = new THREE.BoxGeometry(0.74, 0.14, 0.24);
    const plankMat = new THREE.MeshStandardMaterial({
      color: 0xbd8f5a,
      roughness: 0.58,
      metalness: 0.05,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: 0xa85a50,
      roughness: 0.52,
      metalness: 0.08,
    });
    disposables.push(plankGeo, tipGeo, plankMat, tipMat);

    for (const s of seesawStates) {
      const plankHolder = new THREE.Group();
      plankHolder.rotation.order = 'YXZ';
      plankHolder.position.set(s.origin[0], s.origin[1], s.origin[2]);
      plankHolder.rotation.y = s.directionYaw;
      plankHolder.rotation.x = s.tiltAngle;

      const plank = new THREE.Mesh(plankGeo, plankMat);
      plank.castShadow = true;
      plank.receiveShadow = true;

      const frontTip = new THREE.Mesh(tipGeo, tipMat);
      frontTip.position.z = 1.42;
      frontTip.castShadow = true;

      const backTip = new THREE.Mesh(tipGeo, tipMat);
      backTip.position.z = -1.42;
      backTip.castShadow = true;

      plankHolder.add(plank, frontTip, backTip);
      group.add(plankHolder);
      seesawGroups.push(plankHolder);
    }
  }

  // 3. InstancedMesh for 72-block tower collapse(s)
  const towerBlocks = solver.getTowerBlocks();
  let towerMesh: THREE.InstancedMesh | null = null;
  if (towerBlocks.length > 0) {
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.04,
      bumpMap: woodBumpMap,
      bumpScale: 0.008,
    });
    disposables.push(blockGeo, blockMat);

    towerMesh = new THREE.InstancedMesh(blockGeo, blockMat, towerBlocks.length);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    towerMesh.frustumCulled = false;

    const col = new THREE.Color();
    for (let i = 0; i < towerBlocks.length; i++) {
      col.setHex(towerBlocks[i].color);
      towerMesh.setColorAt(i, col);
    }
    if (towerMesh.instanceColor) {
      towerMesh.instanceColor.needsUpdate = true;
    }
    group.add(towerMesh);
  }

  // 4. InstancedMesh for 360-ribbon finale confetti
  const confettiParticles = solver.getConfettiParticles();
  let confettiMesh: THREE.InstancedMesh | null = null;
  if (confettiParticles.length > 0) {
    const ribbonGeo = new THREE.PlaneGeometry(0.28, 0.13);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    disposables.push(ribbonGeo, ribbonMat);

    confettiMesh = new THREE.InstancedMesh(
      ribbonGeo,
      ribbonMat,
      confettiParticles.length
    );
    confettiMesh.frustumCulled = false;

    const col = new THREE.Color();
    for (let i = 0; i < confettiParticles.length; i++) {
      col.setHex(confettiParticles[i].color);
      confettiMesh.setColorAt(i, col);
    }
    if (confettiMesh.instanceColor) {
      confettiMesh.instanceColor.needsUpdate = true;
    }
    group.add(confettiMesh);
  }

  scene.add(group);
  return {
    group,
    ballMeshes,
    seesawGroups,
    towerMesh,
    confettiMesh,
    disposables,
  };
}

export function DominoCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialStore = useBroadcastStore.getState();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    // 1. Renderer, Scene, Camera, OrbitControls
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdce8f4);
    scene.fog = new THREE.FogExp2(0xdce8f4, 0.00105);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 1200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 2.5;
    controls.maxDistance = 380;
    controls.enabled = initialStore.cameraMode === 'orbit';

    // 2. Shared Beveled Domino Geometry & Tactile Wood Material (bottom-center pivot at (0,0,0))
    const woodBumpMap = createWoodGrainBumpTexture();
    const dominoGeo = createBeveledDominoGeometry(0.42, 1.0, 0.14);
    const dominoMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.03,
      bumpMap: woodBumpMap,
      bumpScale: 0.008,
    });

    // 3. Beacon Rings (Domino #0 warm brass ring + Stalled pulsing red/amber ring)
    const startRingGeo = new THREE.TorusGeometry(0.55, 0.06, 14, 36);
    startRingGeo.rotateX(Math.PI * 0.5);
    const startRingMat = new THREE.MeshStandardMaterial({
      color: 0xd4a44c,
      emissive: 0xb48232,
      emissiveIntensity: 0.65,
      metalness: 0.72,
      roughness: 0.28,
    });
    const startBeacon = new THREE.Mesh(startRingGeo, startRingMat);
    scene.add(startBeacon);

    const stallRingGeo = new THREE.TorusGeometry(0.65, 0.08, 14, 36);
    stallRingGeo.rotateX(Math.PI * 0.5);
    const stallRingMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xf97316,
      emissiveIntensity: 1.8,
      metalness: 0.45,
      roughness: 0.25,
    });
    const stallBeacon = new THREE.Mesh(stallRingGeo, stallRingMat);
    stallBeacon.visible = false;
    scene.add(stallBeacon);

    // 4. Venue, Scenery, Landmarks, Audio, Course & Engine state
    const venue = new VenueBuilder();
    scene.add(venue.group);

    const scenery = new SceneryBuilder();
    scene.add(scenery.group);

    const landmarkBuilder = new LandmarkBuilder();
    scene.add(landmarkBuilder.group);

    const mechanismBuilder = new MechanismBuilder();
    scene.add(mechanismBuilder.group);

    const pitagoraBuilder = new PitagoraBuilder();
    scene.add(pitagoraBuilder.group);

    const applySceneryTheme = (theme: SceneryTheme) => {
      venue.setSceneryTheme(theme);
      scenery.setTheme(theme);
      if (theme === 'day') {
        scene.background = new THREE.Color(0xdce8f4);
        scene.fog = new THREE.FogExp2(0xdce8f4, 0.00105);
        renderer.toneMappingExposure = 1.05;
      } else if (theme === 'sunset') {
        scene.background = new THREE.Color(0xf0c29e);
        scene.fog = new THREE.FogExp2(0xf0c29e, 0.00115);
        renderer.toneMappingExposure = 1.08;
      } else {
        scene.background = new THREE.Color(0x162033);
        scene.fog = new THREE.FogExp2(0x162033, 0.0011);
        renderer.toneMappingExposure = 0.98;
      }
    };
    applySceneryTheme(initialStore.sceneryTheme);

    const audioEngine = new AudioEngine();
    audioEngine.setMode(initialStore.audioMode);

    let activeCourse: CourseDefinition = buildCourse(initialStore.courseId);
    let dominoIdToInstanceIdx = new Map<number, number>();
    let dominoMesh: THREE.InstancedMesh | null = null;
    let gimmickVisuals: GimmickVisuals | null = null;

    // Reusable math scratch objects (zero per-frame allocations)
    const scratchPos = new THREE.Vector3();
    const scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const scratchQuat = new THREE.Quaternion();
    const scratchScale = new THREE.Vector3();
    const scratchMat = new THREE.Matrix4();
    const scratchColor = new THREE.Color();
    const camRight = new THREE.Vector3();
    const offsetVec = new THREE.Vector3();

    const writeDominoMatrix = (mesh: THREE.InstancedMesh, idx: number, d: DominoInstance) => {
      scratchPos.set(d.position[0], d.position[1], d.position[2]);
      scratchEuler.set(d.angle, d.yaw, 0, 'YXZ');
      scratchQuat.setFromEuler(scratchEuler);
      scratchMat.compose(scratchPos, scratchQuat, UNIT_SCALE);
      mesh.setMatrixAt(idx, scratchMat);
    };

    const syncAllDominoes = () => {
      if (!dominoMesh) return;
      const list = activeCourse.dominoes;
      for (let i = 0; i < list.length; i++) {
        writeDominoMatrix(dominoMesh, i, list[i]);
      }
      dominoMesh.instanceMatrix.needsUpdate = true;
    };

    const rebuildDominoMesh = (course: CourseDefinition) => {
      if (dominoMesh) {
        scene.remove(dominoMesh);
        dominoMesh.dispose();
        dominoMesh = null;
      }
      dominoIdToInstanceIdx = new Map<number, number>();

      const count = course.dominoes.length;
      const mesh = new THREE.InstancedMesh(dominoGeo, dominoMat, Math.max(1, count));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      for (let i = 0; i < count; i++) {
        const d = course.dominoes[i];
        dominoIdToInstanceIdx.set(d.id, i);
        writeDominoMatrix(mesh, i, d);
        scratchColor.setHex(d.color);
        mesh.setColorAt(i, scratchColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }

      dominoMesh = mesh;
      scene.add(mesh);
    };

    const isFinaleZone = (zoneIndex?: number): boolean => {
      const totalZones = activeCourse.zones.length;
      return totalZones > 0 && zoneIndex !== undefined && zoneIndex >= totalZones;
    };

    const handleBroadcastEvent = (event: BroadcastEvent) => {
      const store = useBroadcastStore.getState();

      switch (event.type) {
        case 'DOMINO_FALLEN': {
          camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
          offsetVec.set(
            event.position[0] - camera.position.x,
            event.position[1] - camera.position.y,
            event.position[2] - camera.position.z
          );
          const dist = offsetVec.length();
          const pan = dist > 0.001 ? offsetVec.divideScalar(dist).dot(camRight) : 0;
          audioEngine.playDominoClack(dist, pan);
          break;
        }
        case 'ZONE_ENTERED': {
          store.updateTelemetry({ currentZone: event.zone });
          if (event.zone.index > 1) {
            audioEngine.playZoneChime();
          }
          if (engine.getPhase() === 'running') {
            audioEngine.setBgmPlaying(true, isFinaleZone(event.zone.index));
          }
          break;
        }
        case 'CAMERA_CUE': {
          cameraDirector.onCameraCue(event.cue);
          break;
        }
        case 'COMMENTARY': {
          break;
        }
        case 'HAPPENING_STOPPED': {
          store.triggerHappening(event.dominoId);
          audioEngine.playHappeningAlarm();
          audioEngine.setBgmPlaying(false);
          audioEngine.updateCascadeDensity(0);
          break;
        }
        case 'GIMMICK_TRIGGERED': {
          if (event.gimmick.type === 'ball_run' || event.gimmick.type === 'seesaw') {
            audioEngine.playBallClank();
          } else if (event.gimmick.type === 'tower_collapse') {
            if (event.gimmick.collapseMechanism) {
              audioEngine.playMechanismTrigger(event.gimmick.collapseMechanism);
            } else {
              audioEngine.playTowerCrash();
            }
          } else if (event.gimmick.type === 'confetti') {
            audioEngine.playFanfare();
          }
          break;
        }
        case 'GIMMICK_IMPACT': {
          audioEngine.playTowerCrash();
          break;
        }
        case 'PITAGORA_SOUND': {
          audioEngine.playPitagoraSound(event.kind, event.noteIndex);
          break;
        }
        case 'COURSE_COMPLETED': {
          store.updateTelemetry({
            fallenCount: event.totalCount,
            elapsedMs: event.elapsedMs,
          });
          store.setCompleted(event.elapsedMs);
          audioEngine.playFanfare();
          audioEngine.updateCascadeDensity(0);
          audioEngine.setBgmPlaying(true, true);
          break;
        }
      }
    };

    let engine = new SimulationEngine(activeCourse, handleBroadcastEvent);
    const cameraDirector = new CameraDirector(camera, controls, activeCourse);
    let towerVisualsDirty = true;
    let wasTowerMotionActive = false;

    const mountCourse = (course: CourseDefinition) => {
      activeCourse = course;
      venue.fitToBounds(course.bounds);
      venue.buildCourseProps(course.props);
      scenery.fitToBounds(course.bounds);
      landmarkBuilder.buildLandmarks(course.landmarks ?? []);
      rebuildDominoMesh(course);

      disposeGimmickVisuals(scene, gimmickVisuals);
      engine = new SimulationEngine(course, handleBroadcastEvent);
      engine.setShowMode(useBroadcastStore.getState().showMode);
      gimmickVisuals = buildGimmickVisuals(scene, engine, woodBumpMap);
      mechanismBuilder.build(engine.getGimmickSolver().getMechanismStates());
      pitagoraBuilder.build(engine.getGimmickSolver());
      towerVisualsDirty = true;
      wasTowerMotionActive = false;

      const currentStore = useBroadcastStore.getState();
      cameraDirector.setCourse(course);
      cameraDirector.setMode(currentStore.cameraMode);
      cameraDirector.setSettings(currentStore.cameraSettings);

      audioEngine.setBgmPlaying(false);
      audioEngine.updateCascadeDensity(0);

      currentStore.setCourseMetadata({
        courseId: course.id,
        courseTitle: course.title,
        zones: course.zones,
        totalCount: course.totalDominoes,
      });
    };

    mountCourse(activeCourse);

    // 5. Register imperative engine command handlers
    const triggerPushFirst = (strength = 1) => {
      audioEngine.unlock();
      audioEngine.playPush();
      audioEngine.setBgmPlaying(true, false);
      useBroadcastStore.getState().setPushCharge(0);
      useBroadcastStore.getState().setPhase('running');
      engine.pushFirst(strength);
    };

    const triggerRescue = () => {
      audioEngine.unlock();
      audioEngine.playPush();
      const zoneIdx = useBroadcastStore.getState().currentZone?.index;
      useBroadcastStore.getState().clearHappening();
      engine.rescueHappening();
      audioEngine.setBgmPlaying(true, isFinaleZone(zoneIdx));
    };

    useBroadcastStore.getState().registerHandlers({
      pushFirst: triggerPushFirst,
      rescueHappening: triggerRescue,
      jumpToZone: (zoneId: string) => {
        audioEngine.unlock();
        cameraDirector.onCameraCue({
          triggerDominoId: 0,
          mode: 'chase',
          transitionSeconds: 0.7,
        });
        engine.jumpToZone(zoneId);
        syncAllDominoes();
        towerVisualsDirty = true;
        wasTowerMotionActive = false;
        const zone = activeCourse.zones.find((z) => z.id === zoneId) ?? null;
        useBroadcastStore.getState().setPhase('running');
        useBroadcastStore.getState().updateTelemetry({
          currentZone: zone,
        });
        audioEngine.setBgmPlaying(true, isFinaleZone(zone?.index));
      },
      seekToProgress: (ratio: number, options?: { pause?: boolean }) => {
        if (!options?.pause) {
          audioEngine.unlock();
        }
        engine.seekToProgress(ratio, options);
        syncAllDominoes();
        towerVisualsDirty = true;
        wasTowerMotionActive = false;
        const step = engine.step(0);
        const store = useBroadcastStore.getState();
        store.setPhase(step.phase);
        store.updateTelemetry({
          fallenCount: step.fallenCount,
          elapsedMs: step.elapsedMs,
          currentZone: step.currentZone,
        });
        if (ratio <= 0.001) {
          cameraDirector.setCourse(activeCourse);
          cameraDirector.setMode(store.cameraMode);
          cameraDirector.setSettings(store.cameraSettings);
          audioEngine.setBgmPlaying(false);
          audioEngine.updateCascadeDensity(0);
        } else if (options?.pause) {
          audioEngine.setBgmPlaying(false);
          audioEngine.updateCascadeDensity(0);
        } else if (step.phase === 'running') {
          audioEngine.setBgmPlaying(true, isFinaleZone(step.currentZone?.index));
        } else if (step.phase === 'completed') {
          audioEngine.setBgmPlaying(true, true);
          audioEngine.updateCascadeDensity(0);
        }
      },
      resetCourse: () => {
        engine.reset();
        syncAllDominoes();
        towerVisualsDirty = true;
        wasTowerMotionActive = false;
        cameraDirector.setCourse(activeCourse);
        cameraDirector.setMode(useBroadcastStore.getState().cameraMode);
        useBroadcastStore.getState().resetTelemetry();
        audioEngine.setBgmPlaying(false);
        audioEngine.updateCascadeDensity(0);
      },
      setCourse: (nextCourseId: string) => {
        const nextCourse = buildCourse(nextCourseId);
        mountCourse(nextCourse);
      },
    });

    // 6. Subscribe to store configuration & play/pause transitions
    const unsubscribeStore = useBroadcastStore.subscribe((state, prevState) => {
      if (state.cameraMode !== prevState.cameraMode) {
        cameraDirector.setMode(state.cameraMode);
      }
      if (state.cameraSettings !== prevState.cameraSettings) {
        cameraDirector.setSettings(state.cameraSettings);
      }
      if (state.showMode !== prevState.showMode) {
        engine.setShowMode(state.showMode);
      }
      if (state.audioMode !== prevState.audioMode) {
        audioEngine.setMode(state.audioMode);
      }
      if (state.sceneryTheme !== prevState.sceneryTheme) {
        applySceneryTheme(state.sceneryTheme);
      }
      if (state.phase !== prevState.phase) {
        const enginePhase = engine.getPhase();
        if (state.phase === 'paused' && enginePhase === 'running') {
          engine.setPaused(true);
          audioEngine.setBgmPlaying(false);
          audioEngine.updateCascadeDensity(0);
        } else if (state.phase === 'running' && enginePhase === 'paused') {
          audioEngine.unlock();
          engine.setPaused(false);
          audioEngine.setBgmPlaying(true, isFinaleZone(state.currentZone?.index));
        }
      }
    });

    // 7. Pointer interaction (Push #0 in ready, Rescue in happening_stopped)
    let isChargingPush = false;
    let chargeStartMs = 0;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerMovedDist = 0;
    let currentCharge = 0;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      audioEngine.unlock();

      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      pointerMovedDist = 0;

      const store = useBroadcastStore.getState();
      if (store.phase === 'ready' && store.cameraMode !== 'orbit') {
        isChargingPush = true;
        chargeStartMs = performance.now();
        currentCharge = 0.25;
        store.setPushCharge(currentCharge);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      pointerMovedDist = Math.max(pointerMovedDist, Math.hypot(dx, dy));

      if (isChargingPush) {
        const dragBoost = Math.min(0.65, pointerMovedDist / 160);
        const holdBoost = Math.min(0.75, (performance.now() - chargeStartMs) / 950);
        currentCharge = Math.min(1, 0.25 + Math.max(dragBoost, holdBoost));
        useBroadcastStore.getState().setPushCharge(currentCharge);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const store = useBroadcastStore.getState();

      if (isChargingPush) {
        isChargingPush = false;
        if (store.phase === 'ready') {
          const elapsed = performance.now() - chargeStartMs;
          const isQuickTap = elapsed < 180 && pointerMovedDist < 8;
          const strength = isQuickTap ? 1.0 : 0.45 + currentCharge * 1.35;
          triggerPushFirst(strength);
          return;
        }
        store.setPushCharge(0);
      } else if (
        store.phase === 'ready' &&
        store.cameraMode === 'orbit' &&
        pointerMovedDist < 6
      ) {
        triggerPushFirst(1.0);
        return;
      }

      if (store.phase === 'happening_stopped' && pointerMovedDist < 10) {
        triggerRescue();
      }
    };

    const handlePointerCancel = () => {
      if (isChargingPush) {
        isChargingPush = false;
        useBroadcastStore.getState().setPushCharge(0);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const store = useBroadcastStore.getState();
      if (store.cameraMode !== 'orbit') {
        e.preventDefault();
        const currentDist = store.cameraSettings.distance;
        const nextDist = Math.max(
          0.45,
          Math.min(2.4, currentDist * (1 + e.deltaY * 0.001))
        );
        store.updateCameraSettings({ distance: Number(nextDist.toFixed(2)) });
      }
    };

    const domElem = renderer.domElement;
    domElem.addEventListener('pointerdown', handlePointerDown);
    domElem.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    // 8. Resize observer
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // 9. Helper to sync gimmick Three.js visuals each frame
    const syncGimmickVisuals = () => {
      if (!gimmickVisuals) return;
      const solver = engine.getGimmickSolver();

      // Rolling balls
      const balls = solver.getBallStates();
      for (let i = 0; i < balls.length && i < gimmickVisuals.ballMeshes.length; i++) {
        const b = balls[i];
        const m = gimmickVisuals.ballMeshes[i];
        m.visible = b.active;
        m.position.set(b.position[0], b.position[1], b.position[2]);
        m.rotation.set(b.rotationX, 0, b.rotationZ);
      }

      // Seesaw planks
      const seesaws = solver.getSeesawStates();
      for (let i = 0; i < seesaws.length && i < gimmickVisuals.seesawGroups.length; i++) {
        const s = seesaws[i];
        const g = gimmickVisuals.seesawGroups[i];
        g.rotation.y = s.directionYaw;
        g.rotation.x = s.tiltAngle;
      }

      // Collapse mechanisms & Pitagora Switch contraptions
      mechanismBuilder.sync(solver.getMechanismStates());
      pitagoraBuilder.sync(solver);

      // Tower collapse blocks (only re-upload matrices when dirty or in motion)
      if (gimmickVisuals.towerMesh) {
        const motionActive = solver.hasActiveTowerMotion();
        if (motionActive || wasTowerMotionActive) {
          towerVisualsDirty = true;
        }
        wasTowerMotionActive = motionActive;
        if (towerVisualsDirty) {
          const blocks = solver.getTowerBlocks();
          for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            scratchPos.set(b.position[0], b.position[1], b.position[2]);
            scratchQuat.set(
              b.quaternion[0],
              b.quaternion[1],
              b.quaternion[2],
              b.quaternion[3]
            );
            if (b.active) {
              scratchScale.set(b.scale[0], b.scale[1], b.scale[2]);
            } else {
              scratchScale.set(0, 0, 0);
            }
            scratchMat.compose(scratchPos, scratchQuat, scratchScale);
            gimmickVisuals.towerMesh.setMatrixAt(i, scratchMat);
          }
          gimmickVisuals.towerMesh.instanceMatrix.needsUpdate = true;
          towerVisualsDirty = false;
        }
      }

      // Confetti ribbons
      if (gimmickVisuals.confettiMesh) {
        const particles = solver.getConfettiParticles();
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          scratchPos.set(p.position[0], p.position[1], p.position[2]);
          scratchEuler.set(p.rotation[0], p.rotation[1], p.rotation[2], 'XYZ');
          scratchQuat.setFromEuler(scratchEuler);
          if (p.active) {
            scratchScale.set(1, 1, 1);
          } else {
            scratchScale.set(0, 0, 0);
          }
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          gimmickVisuals.confettiMesh.setMatrixAt(i, scratchMat);
        }
        gimmickVisuals.confettiMesh.instanceMatrix.needsUpdate = true;
      }
    };

    // 10. Main 60fps animation loop
    let rafId = 0;
    let prevTimeMs = performance.now();
    let lastTelemetryMs = 0;
    let lastLoggedPhase = initialStore.phase;

    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);

      const rawDt = Math.min(0.05, Math.max(0, (nowMs - prevTimeMs) / 1000));
      prevTimeMs = nowMs;

      const store = useBroadcastStore.getState();

      // Smoothly ramp charge while holding pointer in ready phase
      if (isChargingPush && store.phase === 'ready') {
        const holdBoost = Math.min(0.75, (nowMs - chargeStartMs) / 950);
        const dragBoost = Math.min(0.65, pointerMovedDist / 160);
        currentCharge = Math.min(1, 0.25 + Math.max(holdBoost, dragBoost));
        store.setPushCharge(currentCharge);
      }

      const simDt = rawDt * store.playbackSpeed * cameraDirector.getTimeScale();
      const step = engine.step(simDt);

      // Update InstancedMesh dominoes (only dirty dominoes, or full sync on reset/jump)
      if (dominoMesh) {
        if (step.needsFullSync) {
          syncAllDominoes();
        } else if (step.dirtyDominoIds.length > 0) {
          const dominoes = activeCourse.dominoes;
          for (let i = 0; i < step.dirtyDominoIds.length; i++) {
            const id = step.dirtyDominoIds[i];
            const idx = dominoIdToInstanceIdx.get(id);
            if (idx !== undefined) {
              writeDominoMatrix(dominoMesh, idx, dominoes[idx]);
            }
          }
          dominoMesh.instanceMatrix.needsUpdate = true;
        }
      }

      syncGimmickVisuals();

      // Update beacon highlights
      const firstDomino = activeCourse.dominoes[0];
      if (step.phase === 'ready' && firstDomino) {
        startBeacon.visible = true;
        const bob = Math.sin(nowMs * 0.0045) * 0.12;
        startBeacon.position.set(
          firstDomino.position[0],
          firstDomino.position[1] + 1.48 + bob,
          firstDomino.position[2]
        );
        startBeacon.rotation.z = nowMs * 0.002;
        const pulse = 1 + Math.sin(nowMs * 0.006) * 0.08;
        startBeacon.scale.set(pulse, pulse, pulse);
      } else {
        startBeacon.visible = false;
      }

      const stalledId = engine.getStalledDominoId();
      let stalledPosition: [number, number, number] | undefined;
      if (step.phase === 'happening_stopped' && stalledId !== null) {
        const idx = dominoIdToInstanceIdx.get(stalledId);
        const stalled = idx !== undefined ? activeCourse.dominoes[idx] : undefined;
        if (stalled) {
          stalledPosition = stalled.position;
          stallBeacon.visible = true;
          const pulse = 1.0 + Math.sin(nowMs * 0.012) * 0.22;
          stallBeacon.position.set(
            stalled.position[0],
            stalled.position[1] + 1.45 + Math.sin(nowMs * 0.008) * 0.1,
            stalled.position[2]
          );
          stallBeacon.scale.set(pulse, pulse, pulse);
          stallRingMat.emissiveIntensity = 1.5 + Math.sin(nowMs * 0.014) * 0.8;
        } else {
          stallBeacon.visible = false;
        }
      } else {
        stallBeacon.visible = false;
      }

      // Audio cascade density
      audioEngine.updateCascadeDensity(
        step.phase === 'running' ? engine.getActiveFallingCount() : 0
      );

      // Scenery (drifting clouds & sakura petals)
      scenery.update(rawDt);

      // Camera & crisp shadow focus
      cameraDirector.update(rawDt, {
        phase: step.phase,
        frontPosition: step.frontPosition,
        frontYaw: step.frontYaw,
        stalledPosition,
      });
      venue.updateShadowFocus(controls.target.x, controls.target.z);

      // Throttled telemetry updates (~80ms) for 60fps UI performance
      if (nowMs - lastTelemetryMs >= TELEMETRY_INTERVAL_MS || step.phase !== lastLoggedPhase) {
        lastTelemetryMs = nowMs;
        lastLoggedPhase = step.phase;
        store.updateTelemetry({
          fallenCount: step.fallenCount,
          totalCount: activeCourse.totalDominoes,
          elapsedMs: step.elapsedMs,
          currentZone: step.currentZone,
        });
      }

      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    // 11. Full cleanup on unmount
    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribeStore();
      useBroadcastStore.getState().registerHandlers(null);

      resizeObserver.disconnect();
      domElem.removeEventListener('pointerdown', handlePointerDown);
      domElem.removeEventListener('wheel', handleWheel);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);

      controls.dispose();
      audioEngine.dispose();
      landmarkBuilder.dispose();
      mechanismBuilder.dispose();
      pitagoraBuilder.dispose();
      scenery.dispose();
      venue.dispose();
      disposeGimmickVisuals(scene, gimmickVisuals);

      if (dominoMesh) {
        scene.remove(dominoMesh);
        dominoMesh.dispose();
      }
      dominoGeo.dispose();
      dominoMat.dispose();
      woodBumpMap.dispose();

      scene.remove(startBeacon, stallBeacon);
      startRingGeo.dispose();
      startRingMat.dispose();
      stallRingGeo.dispose();
      stallRingMat.dispose();

      renderer.dispose();
      if (domElem.parentNode === container) {
        container.removeChild(domElem);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none"
    />
  );
}
