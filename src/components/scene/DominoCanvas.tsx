import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioEngine } from '../../audio/AudioEngine';
import { buildCourse } from '../../course';
import { buildCustomEditorCourse } from '../../course/customCourseBuilder';
import { buildCustomMuralCourse } from '../../course/murals/customMuralGenerator';
import { CameraDirector } from '../../engine/CameraDirector';
import { SimulationEngine } from '../../engine/SimulationEngine';
import { useBroadcastStore } from '../../store/useBroadcastStore';
import {
  PIP_DESKTOP,
  PIP_MOBILE,
  type BroadcastEvent,
  type CourseDefinition,
  type DominoInstance,
  type EditorBlueprint,
  type GimmickDefinition,
  type PipMode,
  type SceneryTheme,
} from '../../types/domino';
import { CanvasVideoRecorder, captureCanvasPng } from '../../utils/mediaRecorder';
import { AmplifierBuilder } from './AmplifierBuilder';
import { EffectsBuilder } from './EffectsBuilder';
import { LandmarkBuilder } from './LandmarkBuilder';
import { MechanismBuilder } from './MechanismBuilder';
import { PitagoraBuilder } from './PitagoraBuilder';
import { SceneryBuilder } from './SceneryBuilder';
import { VenueBuilder } from './VenueBuilder';

const TELEMETRY_INTERVAL_MS = 100;
const DOMINO_CHUNK_SIZE = 24;
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);

function createBeveledDominoGeometry(
  width = 0.42,
  height = 1.0,
  thickness = 0.14
): THREE.BufferGeometry {
  const bevel = 0.015;
  const hw = Math.max(0.025, (width - bevel * 2) * 0.5);
  const hh = Math.max(0.025, (height - bevel * 2) * 0.5);
  const innerD = Math.max(0.02, thickness - bevel * 2);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 1,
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

interface DominoChunk {
  mesh: THREE.InstancedMesh;
  courseIndices: number[];
  touched: boolean;
  minDirtyLocal: number;
  maxDirtyLocal: number;
}

interface GimmickVisuals {
  group: THREE.Group;
  ballMeshes: THREE.Group[];
  seesawGroups: THREE.Group[];
  towerMeshes: THREE.InstancedMesh[];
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

  // 3. Per-tower InstancedMeshes (frustum-culled individually)
  const towerCount = solver.getTowerCount();
  const towerMeshes: THREE.InstancedMesh[] = [];
  if (towerCount > 0) {
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.04,
      bumpMap: woodBumpMap,
      bumpScale: 0.008,
    });
    disposables.push(blockGeo, blockMat);

    const col = new THREE.Color();
    for (let t = 0; t < towerCount; t++) {
      const chunk = solver.getTowerRenderChunk(t);
      const count = chunk.blocks.length;
      const mesh = new THREE.InstancedMesh(blockGeo, blockMat, Math.max(1, count));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;

      const boundRadius =
        Math.max(chunk.footprintRadius, chunk.maxHeight) * 2.4 + 8;
      mesh.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(
          chunk.origin[0],
          chunk.origin[1] + chunk.maxHeight * 0.4,
          chunk.origin[2]
        ),
        boundRadius
      );

      for (let i = 0; i < count; i++) {
        col.setHex(chunk.blocks[i].color);
        mesh.setColorAt(i, col);
      }
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }

      disposables.push(mesh);
      group.add(mesh);
      towerMeshes.push(mesh);
    }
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
    disposables.push(confettiMesh);
    group.add(confettiMesh);
  }

  scene.add(group);
  return {
    group,
    ballMeshes,
    seesawGroups,
    towerMeshes,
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
    let maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let currentDpr = maxDpr;
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height);
    renderer.autoClear = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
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
    const pipCamera = new THREE.PerspectiveCamera(45, 16 / 9, 0.3, 1200);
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

    const amplifierBuilder = new AmplifierBuilder();
    scene.add(amplifierBuilder.group);

    const effectsBuilder = new EffectsBuilder();
    scene.add(effectsBuilder.group);

    let shadowDirty = true;

    const applySceneryTheme = (theme: SceneryTheme) => {
      venue.setSceneryTheme(theme);
      scenery.setTheme(theme);
      landmarkBuilder.setSceneryTheme(theme);
      shadowDirty = true;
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
    audioEngine.setMasterVolume(initialStore.masterVolume);

    const videoRecorder = new CanvasVideoRecorder();
    let screenshotPending = false;
    let isDisposed = false;

    let activeCourse: CourseDefinition = buildCourse(initialStore.courseId);
    let monumentGimmicks: GimmickDefinition[] = [];
    let dominoIdToCourseIdx = new Map<number, number>();
    let dominoChunks: DominoChunk[] = [];
    let courseIdxToChunk = new Int32Array(0);
    let courseIdxToLocal = new Int32Array(0);
    const touchedChunksBuffer: DominoChunk[] = [];
    const dominoGroup = new THREE.Group();
    dominoGroup.name = 'DominoChunks';
    scene.add(dominoGroup);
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
    const renderSize = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const writeDominoMatrix = (mesh: THREE.InstancedMesh, idx: number, d: DominoInstance) => {
      scratchPos.set(d.position[0], d.position[1], d.position[2]);
      scratchEuler.set(d.angle, d.yaw, 0, 'YXZ');
      scratchQuat.setFromEuler(scratchEuler);
      scratchMat.compose(scratchPos, scratchQuat, UNIT_SCALE);
      mesh.setMatrixAt(idx, scratchMat);
    };

    const syncAllDominoes = () => {
      const list = activeCourse.dominoes;
      for (let c = 0; c < dominoChunks.length; c++) {
        const chunk = dominoChunks[c];
        const indices = chunk.courseIndices;
        for (let localIdx = 0; localIdx < indices.length; localIdx++) {
          writeDominoMatrix(chunk.mesh, localIdx, list[indices[localIdx]]);
        }
        chunk.mesh.instanceMatrix.clearUpdateRanges();
        chunk.mesh.instanceMatrix.needsUpdate = true;
        chunk.touched = false;
      }
    };

    const disposeDominoChunks = () => {
      for (let i = 0; i < dominoChunks.length; i++) {
        const mesh = dominoChunks[i].mesh;
        dominoGroup.remove(mesh);
        mesh.dispose();
      }
      dominoChunks = [];
    };

    const rebuildDominoMesh = (course: CourseDefinition) => {
      disposeDominoChunks();
      dominoIdToCourseIdx = new Map<number, number>();

      const count = course.dominoes.length;
      courseIdxToChunk = new Int32Array(count);
      courseIdxToLocal = new Int32Array(count);

      const cellMap = new Map<string, number[]>();
      for (let i = 0; i < count; i++) {
        const d = course.dominoes[i];
        dominoIdToCourseIdx.set(d.id, i);
        const gx = Math.floor(d.position[0] / DOMINO_CHUNK_SIZE);
        const gz = Math.floor(d.position[2] / DOMINO_CHUNK_SIZE);
        const key = `${gx},${gz}`;
        let list = cellMap.get(key);
        if (!list) {
          list = [];
          cellMap.set(key, list);
        }
        list.push(i);
      }

      for (const courseIndices of cellMap.values()) {
        const chunkIdx = dominoChunks.length;
        const mesh = new THREE.InstancedMesh(dominoGeo, dominoMat, courseIndices.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;

        let minX = Infinity;
        let minY = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let maxZ = -Infinity;

        for (let localIdx = 0; localIdx < courseIndices.length; localIdx++) {
          const courseIdx = courseIndices[localIdx];
          const d = course.dominoes[courseIdx];
          courseIdxToChunk[courseIdx] = chunkIdx;
          courseIdxToLocal[courseIdx] = localIdx;

          writeDominoMatrix(mesh, localIdx, d);
          scratchColor.setHex(d.color);
          mesh.setColorAt(localIdx, scratchColor);

          const [px, py, pz] = d.position;
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (pz < minZ) minZ = pz;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
          if (pz > maxZ) maxZ = pz;
        }

        mesh.boundingBox = new THREE.Box3(
          new THREE.Vector3(minX - 1.2, minY - 0.2, minZ - 1.2),
          new THREE.Vector3(maxX + 1.2, maxY + 1.3, maxZ + 1.2)
        );
        mesh.boundingSphere = new THREE.Sphere();
        mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);

        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.needsUpdate = true;
        }

        dominoGroup.add(mesh);
        dominoChunks.push({
          mesh,
          courseIndices,
          touched: false,
          minDirtyLocal: 0,
          maxDirtyLocal: 0,
        });
      }
    };

    const isFinaleZone = (zoneIndex?: number): boolean => {
      const totalZones = activeCourse.zones.length;
      return totalZones > 0 && zoneIndex !== undefined && zoneIndex >= totalZones;
    };

    const computeSpatial = (
      pos: [number, number, number]
    ): { dist: number; pan: number } => {
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      if (camRight.lengthSq() > 0) {
        camRight.normalize();
      }
      offsetVec.set(
        pos[0] - camera.position.x,
        pos[1] - camera.position.y,
        pos[2] - camera.position.z
      );
      const dist = offsetVec.length();
      const pan = dist > 0.001 ? offsetVec.divideScalar(dist).dot(camRight) : 0;
      return { dist, pan };
    };

    const handleBroadcastEvent = (event: BroadcastEvent) => {
      const store = useBroadcastStore.getState();

      switch (event.type) {
        case 'DOMINO_FALLEN': {
          const { dist, pan } = computeSpatial(event.position);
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
          if (store.commentaryEnabled) {
            store.setCommentary(event.cue);
          }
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
          const { dist, pan } = computeSpatial(event.gimmick.origin);
          if (event.gimmick.type === 'ball_run' || event.gimmick.type === 'seesaw') {
            audioEngine.playBallClank();
          } else if (event.gimmick.type === 'tower_collapse') {
            if (event.gimmick.collapseMechanism) {
              audioEngine.playMechanismTrigger(
                event.gimmick.collapseMechanism,
                dist,
                pan
              );
            } else {
              const monumentScale = event.gimmick.monumentScale ?? 1;
              cameraDirector.triggerShake(
                Math.min(1.6, 0.55 + monumentScale * 0.45),
                0.55
              );
              effectsBuilder.spawnImpactDust(event.gimmick.origin, monumentScale);
              const timeScale = store.playbackSpeed * cameraDirector.getTimeScale();
              audioEngine.playTowerCrash(dist, pan, timeScale);
            }
          } else if (event.gimmick.type === 'confetti') {
            audioEngine.playFanfare();
          }
          break;
        }
        case 'GIMMICK_IMPACT': {
          const { dist, pan } = computeSpatial(event.gimmick.origin);
          const monumentScale = event.gimmick.monumentScale ?? 1;
          cameraDirector.triggerShake(
            Math.min(1.6, 0.55 + monumentScale * 0.45),
            0.55
          );
          effectsBuilder.spawnImpactDust(event.gimmick.origin, monumentScale);
          const timeScale = store.playbackSpeed * cameraDirector.getTimeScale();
          audioEngine.playTowerCrash(dist, pan, timeScale);
          break;
        }
        case 'PITAGORA_SOUND': {
          const { dist, pan } = event.position
            ? computeSpatial(event.position)
            : { dist: 8, pan: 0 };
          audioEngine.playPitagoraSound(
            event.kind,
            event.noteIndex,
            event.freqHz,
            dist,
            pan
          );
          break;
        }
        case 'COURSE_COMPLETED': {
          store.updateTelemetry({
            fallenCount: event.totalCount,
            elapsedMs: event.elapsedMs,
            monumentStats: engine.getMonumentStats(),
          });
          store.setCompleted(event.elapsedMs);
          audioEngine.playFanfare();
          audioEngine.updateCascadeDensity(0);
          audioEngine.setBgmPlaying(true, true);

          const lastDomino = activeCourse.dominoes[activeCourse.dominoes.length - 1];
          const center: [number, number, number] = lastDomino
            ? [...lastDomino.position]
            : [
                (activeCourse.bounds.minX + activeCourse.bounds.maxX) * 0.5,
                0,
                (activeCourse.bounds.minZ + activeCourse.bounds.maxZ) * 0.5,
              ];
          const isNight = store.sceneryTheme === 'night';
          effectsBuilder.launchFireworks(
            center,
            isNight ? 12 : 6,
            isNight,
            (pos) => {
              const s = computeSpatial(pos);
              audioEngine.playFireworkBurst(s.dist, s.pan);
            }
          );
          break;
        }
      }
    };

    let engine = new SimulationEngine(activeCourse, handleBroadcastEvent);
    const cameraDirector = new CameraDirector(camera, controls, activeCourse);
    let towerDirty: boolean[] = [];
    let towerWasMoving: boolean[] = [];
    let confettiDirty = true;
    let wasConfettiMoving = false;
    let wasBallSeesawMoving = false;
    let wasMechMoving = false;
    let wasPitagoraMoving = false;
    let wasAmplifierMoving = false;
    let gimmicksForceSync = true;
    let lastReportedFallen = -1;
    let lastReportedTenthSec = -1;
    let lastReportedZoneId: string | null = null;
    let lastReportedCollapsedBlocks = -1;
    let lastReportedCollapsedMonuments = -1;
    let lastReportedRecTenth = -1;
    let wasFirstDominoTilted = false;

    let highlightTimerId: number | null = null;
    let highlightActive = false;
    let isInternalHighlightSeek = false;

    const stopHighlightReplay = () => {
      if (highlightTimerId !== null) {
        window.clearTimeout(highlightTimerId);
        highlightTimerId = null;
      }
      highlightActive = false;
      const store = useBroadcastStore.getState();
      if (store.highlightReplayActive) {
        store.setHighlightReplayActive(false);
      }
    };

    const markAllVisualsDirty = () => {
      gimmicksForceSync = true;
      confettiDirty = true;
      towerDirty.fill(true);
      shadowDirty = true;
    };

    const mountCourse = (course: CourseDefinition) => {
      stopHighlightReplay();
      activeCourse = course;
      monumentGimmicks = course.gimmicks.filter(
        (g) => g.type === 'tower_collapse' || g.type === 'domino_amplifier'
      );
      venue.fitToBounds(course.bounds);
      venue.buildCourseProps(course.props);
      scenery.fitToBounds(course.bounds);
      landmarkBuilder.buildLandmarks(course.landmarks ?? []);
      rebuildDominoMesh(course);

      disposeGimmickVisuals(scene, gimmickVisuals);
      engine = new SimulationEngine(course, handleBroadcastEvent);
      engine.setShowMode(useBroadcastStore.getState().showMode);
      gimmickVisuals = buildGimmickVisuals(scene, engine, woodBumpMap);
      const solver = engine.getGimmickSolver();
      mechanismBuilder.build(solver.getMechanismStates());
      pitagoraBuilder.build(solver);
      amplifierBuilder.build(solver.getAmplifierStates());
      effectsBuilder.clear();

      const tCount = solver.getTowerCount();
      towerDirty = new Array<boolean>(tCount).fill(true);
      towerWasMoving = new Array<boolean>(tCount).fill(false);
      wasConfettiMoving = false;
      wasBallSeesawMoving = false;
      wasMechMoving = false;
      wasPitagoraMoving = false;
      wasAmplifierMoving = false;
      wasFirstDominoTilted = false;
      markAllVisualsDirty();
      lastReportedFallen = -1;
      lastReportedTenthSec = -1;
      lastReportedZoneId = null;
      lastReportedCollapsedBlocks = -1;
      lastReportedCollapsedMonuments = -1;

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
        zoneProgressRanges: engine.getZoneProgressRanges(),
        monumentStats: engine.getMonumentStats(),
      });
    };

    mountCourse(activeCourse);

    // 5. Register imperative engine command handlers
    const triggerPushFirst = (strength = 1) => {
      stopHighlightReplay();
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

    const tipDominoAt = (dominoId: number, strength = 1.15) => {
      const wasReady = engine.getPhase() === 'ready';
      if (!engine.tipDominoAt(dominoId, strength)) return;
      audioEngine.unlock();
      audioEngine.playPush();
      const store = useBroadcastStore.getState();
      store.setPushCharge(0);
      if (wasReady) {
        store.setPhase('running');
        const dIdx = dominoIdToCourseIdx.get(dominoId);
        const domino = dIdx !== undefined ? activeCourse.dominoes[dIdx] : undefined;
        const zone = domino
          ? activeCourse.zones.find((z) => z.id === domino.zoneId)
          : undefined;
        audioEngine.setBgmPlaying(true, isFinaleZone(zone?.index));
      }
    };

    const seekToProgress = (ratio: number, options?: { pause?: boolean }) => {
      if (!isInternalHighlightSeek) {
        stopHighlightReplay();
      }
      if (!options?.pause) {
        audioEngine.unlock();
      }
      if (ratio <= 0.001) {
        effectsBuilder.clear();
      }
      engine.seekToProgress(ratio, options);
      syncAllDominoes();
      markAllVisualsDirty();
      const step = engine.step(0);
      const mStats = engine.getMonumentStats();
      const store = useBroadcastStore.getState();
      store.setPhase(step.phase);
      store.updateTelemetry({
        fallenCount: step.fallenCount,
        elapsedMs: step.elapsedMs,
        currentZone: step.currentZone,
        monumentStats: mStats,
      });
      lastReportedFallen = step.fallenCount;
      lastReportedTenthSec = Math.floor(step.elapsedMs / 100);
      lastReportedZoneId = step.currentZone?.id ?? null;
      lastReportedCollapsedBlocks = mStats.collapsedBlocks;
      lastReportedCollapsedMonuments = mStats.collapsedMonuments;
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
    };

    const startHighlightReplay = () => {
      stopHighlightReplay();
      const rawStops = engine.getHighlightStops();
      const ratios =
        rawStops.length > 0
          ? rawStops.map((s) => s.ratio)
          : [0.1, 0.36, 0.62, 0.86];
      if (ratios.length === 0) return;

      const store = useBroadcastStore.getState();
      if (store.cameraMode === 'orbit') {
        store.setCameraMode('tv');
      }
      highlightActive = true;
      store.setHighlightReplayActive(true);

      let index = 0;
      const runNextStop = () => {
        if (isDisposed || !highlightActive) return;
        if (index >= ratios.length) {
          stopHighlightReplay();
          return;
        }
        const ratio = ratios[index];
        index += 1;
        isInternalHighlightSeek = true;
        try {
          seekToProgress(ratio, { pause: false });
        } finally {
          isInternalHighlightSeek = false;
        }
        highlightTimerId = window.setTimeout(runNextStop, 6500);
      };

      runNextStop();
    };

    const toggleRecording = () => {
      const store = useBroadcastStore.getState();
      if (videoRecorder.isRecording()) {
        const elapsed = videoRecorder.getElapsedMs();
        store.setRecordingState(false, elapsed);
        lastReportedRecTenth = -1;
        void videoRecorder.stop().finally(() => {
          if (!isDisposed) {
            useBroadcastStore.getState().setRecordingState(false, 0);
          }
        });
        return;
      }

      audioEngine.unlock();
      const started = videoRecorder.start(
        renderer.domElement,
        audioEngine.getMediaStream()
      );
      lastReportedRecTenth = -1;
      if (started) {
        store.setRecordingState(true, 0);
      } else {
        store.setRecordingState(false, 0);
      }
    };

    useBroadcastStore.getState().registerHandlers({
      pushFirst: triggerPushFirst,
      rescueHappening: triggerRescue,
      jumpToZone: (zoneId: string) => {
        stopHighlightReplay();
        audioEngine.unlock();
        cameraDirector.onCameraCue({
          triggerDominoId: 0,
          mode: 'chase',
          transitionSeconds: 0.7,
        });
        engine.jumpToZone(zoneId);
        syncAllDominoes();
        markAllVisualsDirty();
        const zone = activeCourse.zones.find((z) => z.id === zoneId) ?? null;
        const mStats = engine.getMonumentStats();
        useBroadcastStore.getState().setPhase('running');
        useBroadcastStore.getState().updateTelemetry({
          currentZone: zone,
          monumentStats: mStats,
        });
        lastReportedCollapsedBlocks = mStats.collapsedBlocks;
        lastReportedCollapsedMonuments = mStats.collapsedMonuments;
        audioEngine.setBgmPlaying(true, isFinaleZone(zone?.index));
      },
      seekToProgress,
      resetCourse: () => {
        stopHighlightReplay();
        effectsBuilder.clear();
        engine.reset();
        syncAllDominoes();
        markAllVisualsDirty();
        wasFirstDominoTilted = false;
        lastReportedFallen = -1;
        lastReportedTenthSec = -1;
        lastReportedZoneId = null;
        lastReportedCollapsedBlocks = -1;
        lastReportedCollapsedMonuments = -1;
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
      tipDominoAt,
      focusFront: () => {
        cameraDirector.focusOnFront();
      },
      captureScreenshot: () => {
        screenshotPending = true;
      },
      toggleRecording,
      startHighlightReplay,
      stopHighlightReplay,
      loadCustomCourse: (course: CourseDefinition) => {
        mountCourse(course);
      },
      loadCustomMural: (matrix: number[][], title: string) => {
        const course = buildCustomMuralCourse(matrix, title);
        mountCourse(course);
      },
      loadEditorBlueprint: (blueprint: EditorBlueprint) => {
        const course = buildCustomEditorCourse(blueprint);
        mountCourse(course);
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
      if (state.masterVolume !== prevState.masterVolume) {
        audioEngine.setMasterVolume(state.masterVolume);
      }
      if (!state.commentaryEnabled && prevState.commentaryEnabled) {
        state.setCommentary(null);
      }
      if (state.sceneryTheme !== prevState.sceneryTheme) {
        applySceneryTheme(state.sceneryTheme);
      }
      if (state.phase !== prevState.phase) {
        if (state.phase === 'paused') {
          stopHighlightReplay();
        }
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

    // 7. Pointer interaction (Push #0 in ready, Touch-trigger topple, Rescue in happening_stopped)
    let isChargingPush = false;
    let pointerDownOnCanvas = false;
    let chargeStartMs = 0;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let pointerMovedDist = 0;
    let currentCharge = 0;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      audioEngine.unlock();

      pointerDownOnCanvas = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      pointerMovedDist = 0;

      const store = useBroadcastStore.getState();
      if (
        store.phase === 'ready' &&
        store.cameraMode !== 'orbit' &&
        !store.touchTriggerMode
      ) {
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
      const wasDownOnCanvas = pointerDownOnCanvas;
      pointerDownOnCanvas = false;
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
      }

      if (!wasDownOnCanvas) return;

      if (
        pointerMovedDist < 8 &&
        store.touchTriggerMode &&
        store.phase !== 'happening_stopped'
      ) {
        const rect = domElem.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNdc, camera);
          const ray = raycaster.ray;
          const ox = ray.origin.x;
          const oy = ray.origin.y;
          const oz = ray.origin.z;
          const dx = ray.direction.x;
          const dy = ray.direction.y;
          const dz = ray.direction.z;
          const maxDistSq = 1.35 * 1.35;

          let bestDomino: DominoInstance | null = null;
          let bestDistSq = maxDistSq;
          let bestRayT = Infinity;

          const dominoes = activeCourse.dominoes;
          for (let i = 0; i < dominoes.length; i++) {
            const d = dominoes[i];
            if (d.state !== 'standing') continue;
            const px = d.position[0];
            const py = d.position[1] + 0.5;
            const pz = d.position[2];
            const rayT = (px - ox) * dx + (py - oy) * dy + (pz - oz) * dz;
            if (rayT <= 0) continue;
            scratchPos.set(px, py, pz);
            const distSq = ray.distanceSqToPoint(scratchPos);
            if (distSq <= maxDistSq) {
              const nearTie = Math.abs(distSq - bestDistSq) < 0.08;
              if (
                bestDomino === null ||
                (nearTie ? rayT < bestRayT : distSq < bestDistSq)
              ) {
                bestDomino = d;
                bestDistSq = distSq;
                bestRayT = rayT;
              }
            }
          }

          if (bestDomino) {
            tipDominoAt(bestDomino.id, 1.15);
            return;
          }
        }
      }

      if (
        store.phase === 'ready' &&
        store.cameraMode === 'orbit' &&
        !store.touchTriggerMode &&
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
      pointerDownOnCanvas = false;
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
      maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      currentDpr = Math.min(currentDpr, maxDpr);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(currentDpr);
      renderer.setSize(w, h);
      shadowDirty = true;
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // 9. Helper to sync gimmick Three.js visuals each frame (only active gimmicks)
    const syncGimmickVisuals = (): boolean => {
      if (!gimmickVisuals) return false;
      const solver = engine.getGimmickSolver();
      let anyMoved = false;

      // Rolling balls & seesaw planks
      const ballSeesawMoving = solver.hasActiveBallOrSeesawMotion();
      if (gimmicksForceSync || ballSeesawMoving || wasBallSeesawMoving) {
        const balls = solver.getBallStates();
        for (let i = 0; i < balls.length && i < gimmickVisuals.ballMeshes.length; i++) {
          const b = balls[i];
          const m = gimmickVisuals.ballMeshes[i];
          m.visible = b.active;
          m.position.set(b.position[0], b.position[1], b.position[2]);
          m.rotation.set(b.rotationX, 0, b.rotationZ);
        }

        const seesaws = solver.getSeesawStates();
        for (let i = 0; i < seesaws.length && i < gimmickVisuals.seesawGroups.length; i++) {
          const s = seesaws[i];
          const g = gimmickVisuals.seesawGroups[i];
          g.rotation.y = s.directionYaw;
          g.rotation.x = s.tiltAngle;
        }
        if (ballSeesawMoving) anyMoved = true;
      }
      wasBallSeesawMoving = ballSeesawMoving;

      // Collapse mechanisms
      const mechMoving = solver.hasActiveMechanismMotion();
      if (gimmicksForceSync || mechMoving || wasMechMoving) {
        mechanismBuilder.sync(solver.getMechanismStates());
        if (mechMoving) anyMoved = true;
      }
      wasMechMoving = mechMoving;

      // Pitagora Switch contraptions
      const pitagoraMoving = solver.hasActivePitagoraMotion();
      if (gimmicksForceSync || pitagoraMoving || wasPitagoraMoving) {
        pitagoraBuilder.sync(solver);
        if (pitagoraMoving) anyMoved = true;
      }
      wasPitagoraMoving = pitagoraMoving;

      // Domino Amplifiers
      const amplifierMoving = solver.hasActiveAmplifierMotion();
      if (gimmicksForceSync || amplifierMoving || wasAmplifierMoving) {
        amplifierBuilder.sync(solver.getAmplifierStates());
        if (amplifierMoving) anyMoved = true;
      }
      wasAmplifierMoving = amplifierMoving;

      // Per-tower collapse blocks (only re-upload matrices for dirty or moving towers)
      const towerMeshes = gimmickVisuals.towerMeshes;
      for (let t = 0; t < towerMeshes.length; t++) {
        const chunk = solver.getTowerRenderChunk(t);
        const needUpload = towerDirty[t] || chunk.moving || towerWasMoving[t];
        if (needUpload) {
          const mesh = towerMeshes[t];
          const blocks = chunk.blocks;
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
            mesh.setMatrixAt(i, scratchMat);
          }
          mesh.instanceMatrix.needsUpdate = true;
          towerDirty[t] = false;
          if (chunk.moving) anyMoved = true;
        }
        towerWasMoving[t] = chunk.moving;
      }

      // Confetti ribbons (zero-allocation, skipped until finale)
      const confettiMesh = gimmickVisuals.confettiMesh;
      if (confettiMesh) {
        const confettiMoving = solver.hasActiveConfettiMotion();
        if (confettiDirty || confettiMoving || wasConfettiMoving) {
          solver.forEachConfettiParticle((i, p) => {
            scratchPos.set(p.position[0], p.position[1], p.position[2]);
            scratchEuler.set(p.rotation[0], p.rotation[1], p.rotation[2], 'XYZ');
            scratchQuat.setFromEuler(scratchEuler);
            if (p.active) {
              scratchScale.set(1, 1, 1);
            } else {
              scratchScale.set(0, 0, 0);
            }
            scratchMat.compose(scratchPos, scratchQuat, scratchScale);
            confettiMesh.setMatrixAt(i, scratchMat);
          });
          confettiMesh.instanceMatrix.needsUpdate = true;
          confettiDirty = false;
          if (confettiMoving) anyMoved = true;
        }
        wasConfettiMoving = confettiMoving;
      }

      gimmicksForceSync = false;
      return anyMoved;
    };

    // 10. Main 60fps animation loop
    let rafId = 0;
    let prevTimeMs = 0;
    let lastTelemetryMs = 0;
    let lastLoggedPhase = initialStore.phase;
    let avgFrameMs = 16.6;
    let slowAccumMs = 0;
    let fastAccumMs = 0;

    const animate = (nowMs: number) => {
      rafId = window.requestAnimationFrame(animate);

      const frameMs = prevTimeMs === 0 ? 16.67 : nowMs - prevTimeMs;
      const rawDt =
        prevTimeMs === 0
          ? 1 / 60
          : Math.min(0.05, Math.max(0, frameMs / 1000));
      prevTimeMs = nowMs;

      // Smooth adaptive DPR scaling (ignore >100ms tab-switch stalls)
      if (frameMs > 0 && frameMs < 100) {
        avgFrameMs = avgFrameMs * 0.9 + frameMs * 0.1;
        if (avgFrameMs > 23) {
          slowAccumMs += frameMs;
          fastAccumMs = 0;
          if (slowAccumMs > 1000 && currentDpr > 1.0) {
            currentDpr = Math.max(1.0, Number((currentDpr - 0.25).toFixed(2)));
            renderer.setPixelRatio(currentDpr);
            slowAccumMs = 0;
          }
        } else if (avgFrameMs < 13.5) {
          fastAccumMs += frameMs;
          slowAccumMs = 0;
          if (fastAccumMs > 2500 && currentDpr < maxDpr) {
            currentDpr = Math.min(maxDpr, Number((currentDpr + 0.25).toFixed(2)));
            renderer.setPixelRatio(currentDpr);
            fastAccumMs = 0;
          }
        } else {
          slowAccumMs = 0;
          fastAccumMs = 0;
        }
      }

      const store = useBroadcastStore.getState();

      // Smoothly ramp charge while holding pointer in ready phase
      if (isChargingPush && store.phase === 'ready') {
        const holdBoost = Math.min(0.75, (nowMs - chargeStartMs) / 950);
        const dragBoost = Math.min(0.65, pointerMovedDist / 160);
        currentCharge = Math.min(1, 0.25 + Math.max(holdBoost, dragBoost));
        store.setPushCharge(currentCharge);
      }

      const updatePipCamera = (
        cam: THREE.PerspectiveCamera,
        mode: PipMode,
        aspect: number
      ) => {
        if (Math.abs(cam.aspect - aspect) > 0.001) {
          cam.aspect = aspect;
          cam.updateProjectionMatrix();
        }

        if (mode === 'overview') {
          const { minX, maxX, minZ, maxZ } = activeCourse.bounds;
          const cx = (minX + maxX) * 0.5;
          const cz = (minZ + maxZ) * 0.5;
          const spanX = Math.max(12, maxX - minX);
          const spanZ = Math.max(12, maxZ - minZ);
          const fovRad = THREE.MathUtils.degToRad(cam.fov);
          const halfTanY = Math.tan(fovRad * 0.5);
          const halfTanX = halfTanY * Math.max(0.5, aspect);
          const camHeight = Math.max(
            26,
            (spanZ * 0.58) / halfTanY,
            (spanX * 0.58) / halfTanX
          );
          cam.position.set(cx, camHeight, cz + camHeight * 0.2);
          cam.lookAt(cx, 0, cz);
          return;
        }

        let nextGimmick: GimmickDefinition | null = null;
        for (let i = 0; i < monumentGimmicks.length; i++) {
          const g = monumentGimmicks[i];
          const trigIdx = dominoIdToCourseIdx.get(g.triggerDominoId);
          const trigDomino =
            trigIdx !== undefined ? activeCourse.dominoes[trigIdx] : undefined;
          if (trigDomino && trigDomino.state === 'standing') {
            nextGimmick = g;
            break;
          }
        }

        if (nextGimmick) {
          const [tx, ty, tz] = nextGimmick.origin;
          const scale =
            nextGimmick.monumentScale ??
            (nextGimmick.amplifierMaxScale
              ? nextGimmick.amplifierMaxScale * 0.5
              : 1.0);
          const dist = 12 + scale * 5.5;
          const yaw = nextGimmick.directionYaw ?? 0;
          const angle = yaw + Math.PI * 0.72;
          cam.position.set(
            tx + Math.sin(angle) * dist,
            ty + 7.5 + scale * 3.5,
            tz + Math.cos(angle) * dist
          );
          cam.lookAt(tx, ty + 2.0 + scale * 1.4, tz);
        } else {
          const finaleZone = activeCourse.zones[activeCourse.zones.length - 1];
          const lastDomino =
            activeCourse.dominoes[activeCourse.dominoes.length - 1];
          const target =
            finaleZone?.startPosition ?? lastDomino?.position ?? [0, 0, 0];
          cam.position.set(target[0] + 14, target[1] + 15, target[2] + 16);
          cam.lookAt(target[0], target[1] + 1.5, target[2]);
        }
      };

      const effectiveTimeScale = store.playbackSpeed * cameraDirector.getTimeScale();
      audioEngine.setTimeScale(effectiveTimeScale);
      const simDt = rawDt * effectiveTimeScale;
      const step = engine.step(simDt);

      // Update spatially chunked InstancedMesh dominoes (only dirty chunks + partial range upload)
      if (dominoChunks.length > 0) {
        if (step.needsFullSync) {
          syncAllDominoes();
        } else if (step.dirtyDominoIds.length > 0) {
          const dominoes = activeCourse.dominoes;
          touchedChunksBuffer.length = 0;

          for (let i = 0; i < step.dirtyDominoIds.length; i++) {
            const id = step.dirtyDominoIds[i];
            const courseIdx = dominoIdToCourseIdx.get(id);
            if (courseIdx === undefined) continue;
            const cIdx = courseIdxToChunk[courseIdx];
            const localIdx = courseIdxToLocal[courseIdx];
            const chunk = dominoChunks[cIdx];
            if (!chunk) continue;

            writeDominoMatrix(chunk.mesh, localIdx, dominoes[courseIdx]);
            if (!chunk.touched) {
              chunk.touched = true;
              chunk.minDirtyLocal = localIdx;
              chunk.maxDirtyLocal = localIdx;
              touchedChunksBuffer.push(chunk);
            } else {
              if (localIdx < chunk.minDirtyLocal) chunk.minDirtyLocal = localIdx;
              if (localIdx > chunk.maxDirtyLocal) chunk.maxDirtyLocal = localIdx;
            }
          }

          for (let i = 0; i < touchedChunksBuffer.length; i++) {
            const chunk = touchedChunksBuffer[i];
            const attr = chunk.mesh.instanceMatrix;
            attr.clearUpdateRanges();
            attr.addUpdateRange(
              chunk.minDirtyLocal * 16,
              (chunk.maxDirtyLocal - chunk.minDirtyLocal + 1) * 16
            );
            attr.needsUpdate = true;
            chunk.touched = false;
          }
        }
      }

      const gimmickMoved = syncGimmickVisuals();

      // Update first domino push-charge tilt & beacon highlights
      const firstDomino = activeCourse.dominoes[0];
      if (step.phase === 'ready' && firstDomino && dominoChunks.length > 0) {
        const cIdx = courseIdxToChunk[0];
        const localIdx = courseIdxToLocal[0];
        const chunk = dominoChunks[cIdx];
        if (chunk) {
          if (store.pushCharge > 0) {
            scratchPos.set(
              firstDomino.position[0],
              firstDomino.position[1],
              firstDomino.position[2]
            );
            scratchEuler.set(store.pushCharge * 0.28, firstDomino.yaw, 0, 'YXZ');
            scratchQuat.setFromEuler(scratchEuler);
            scratchMat.compose(scratchPos, scratchQuat, UNIT_SCALE);
            chunk.mesh.setMatrixAt(localIdx, scratchMat);
            const attr = chunk.mesh.instanceMatrix;
            attr.clearUpdateRanges();
            attr.addUpdateRange(localIdx * 16, 16);
            attr.needsUpdate = true;
            wasFirstDominoTilted = true;
          } else if (wasFirstDominoTilted) {
            writeDominoMatrix(chunk.mesh, localIdx, firstDomino);
            const attr = chunk.mesh.instanceMatrix;
            attr.clearUpdateRanges();
            attr.addUpdateRange(localIdx * 16, 16);
            attr.needsUpdate = true;
            wasFirstDominoTilted = false;
          }
        }
      } else if (wasFirstDominoTilted) {
        if (firstDomino && dominoChunks.length > 0) {
          const cIdx = courseIdxToChunk[0];
          const localIdx = courseIdxToLocal[0];
          const chunk = dominoChunks[cIdx];
          if (chunk) {
            writeDominoMatrix(chunk.mesh, localIdx, firstDomino);
            const attr = chunk.mesh.instanceMatrix;
            attr.clearUpdateRanges();
            attr.addUpdateRange(localIdx * 16, 16);
            attr.needsUpdate = true;
          }
        }
        wasFirstDominoTilted = false;
      }

      if (step.phase === 'ready' && firstDomino) {
        startBeacon.visible = true;
        const bob = Math.sin(nowMs * 0.0045) * 0.12;
        startBeacon.position.set(
          firstDomino.position[0],
          firstDomino.position[1] + 1.48 + bob,
          firstDomino.position[2]
        );
        startBeacon.rotation.z = nowMs * 0.002;
        const pulse = 1 + Math.sin(nowMs * 0.006) * 0.08 + store.pushCharge * 0.35;
        startBeacon.scale.set(pulse, pulse, pulse);
        startRingMat.emissiveIntensity = 0.65 + store.pushCharge * 1.4;
      } else {
        startBeacon.visible = false;
        startRingMat.emissiveIntensity = 0.65;
      }

      const stalledId = engine.getStalledDominoId();
      let stalledPosition: [number, number, number] | undefined;
      if (step.phase === 'happening_stopped' && stalledId !== null) {
        const idx = dominoIdToCourseIdx.get(stalledId);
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

      // Scenery (drifting clouds & sakura petals) & particle effects
      scenery.update(rawDt);
      effectsBuilder.update(rawDt);

      // Camera & smart shadow focus
      cameraDirector.update(rawDt, {
        phase: step.phase,
        frontPosition: step.frontPosition,
        frontYaw: step.frontYaw,
        stalledPosition,
      });
      const shadowMoved = venue.updateShadowFocus(
        controls.target.x,
        controls.target.z
      );
      if (
        shadowDirty ||
        shadowMoved ||
        step.needsFullSync ||
        step.dirtyDominoIds.length > 0 ||
        gimmickMoved
      ) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
      }

      // Recording timer update
      if (videoRecorder.isRecording()) {
        const elapsedRecMs = videoRecorder.getElapsedMs();
        const recTenth = Math.floor(elapsedRecMs / 100);
        if (recTenth !== lastReportedRecTenth) {
          lastReportedRecTenth = recTenth;
          store.setRecordingState(true, elapsedRecMs);
        }
      }

      // Throttled & deduplicated telemetry updates (~100ms)
      if (
        nowMs - lastTelemetryMs >= TELEMETRY_INTERVAL_MS ||
        step.phase !== lastLoggedPhase
      ) {
        const tenthSec = Math.floor(step.elapsedMs / 100);
        const zoneId = step.currentZone?.id ?? null;
        const mStats = engine.getMonumentStats();
        if (
          step.fallenCount !== lastReportedFallen ||
          tenthSec !== lastReportedTenthSec ||
          zoneId !== lastReportedZoneId ||
          step.phase !== lastLoggedPhase ||
          mStats.collapsedBlocks !== lastReportedCollapsedBlocks ||
          mStats.collapsedMonuments !== lastReportedCollapsedMonuments
        ) {
          lastTelemetryMs = nowMs;
          lastLoggedPhase = step.phase;
          lastReportedFallen = step.fallenCount;
          lastReportedTenthSec = tenthSec;
          lastReportedZoneId = zoneId;
          lastReportedCollapsedBlocks = mStats.collapsedBlocks;
          lastReportedCollapsedMonuments = mStats.collapsedMonuments;
          store.updateTelemetry({
            fallenCount: step.fallenCount,
            totalCount: activeCourse.totalDominoes,
            elapsedMs: step.elapsedMs,
            currentZone: step.currentZone,
            monumentStats: mStats,
          });
        } else {
          lastTelemetryMs = nowMs;
        }
      }

      // Multi-pass rendering (main view -> clean PNG screenshot -> optional PiP inset)
      renderer.getSize(renderSize);
      const w = renderSize.x;
      const h = renderSize.y;
      renderer.setViewport(0, 0, w, h);
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.render(scene, camera);

      if (screenshotPending) {
        screenshotPending = false;
        captureCanvasPng(renderer.domElement);
      }

      if (store.pipEnabled && store.hudVisible && w > 0 && h > 0) {
        const pipCfg = w >= 640 ? PIP_DESKTOP : PIP_MOBILE;
        const pw = Math.min(pipCfg.width, Math.max(64, w - 24));
        const ph = Math.min(pipCfg.height, Math.max(48, h - 24));
        const px = Math.max(0, w - pipCfg.right - pw);
        const py = Math.max(0, h - pipCfg.top - ph);

        updatePipCamera(pipCamera, store.pipMode, pw / ph);

        renderer.setScissorTest(true);
        renderer.setScissor(px, py, pw, ph);
        renderer.setViewport(px, py, pw, ph);
        renderer.clearDepth();
        renderer.render(scene, pipCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, w, h);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    // 11. Full cleanup on unmount
    return () => {
      isDisposed = true;
      stopHighlightReplay();
      if (videoRecorder.isRecording()) {
        void videoRecorder.stop();
      }
      useBroadcastStore.getState().setRecordingState(false, 0);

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
      amplifierBuilder.dispose();
      effectsBuilder.dispose();
      scenery.dispose();
      venue.dispose();
      disposeGimmickVisuals(scene, gimmickVisuals);

      disposeDominoChunks();
      scene.remove(dominoGroup);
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
