import type {
  AudioMode,
  CollapseMechanism,
  PitagoraSoundKind,
} from '../types/domino';

const MAX_CONCURRENT_CLACKS = 14;
const CLACK_COOLDOWN_MS = 18;
const DEFAULT_MASTER_VOLUME = 0.9;
const REVERB_WET_GAIN = 0.14;
const REVERB_DURATION_SEC = 0.55;
const BGM_POLL_INTERVAL_MS = 80;
const BGM_LOOKAHEAD_SEC = 0.18;
const BGM_BASE_STEP_SEC = 0.26;

// C major / uplifting TV special progression frequencies (Hz)
const BGM_CHORDS_NORMAL = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0], // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 329.63], // G6
];

const BGM_CHORDS_FINALE = [
  [261.63, 329.63, 392.0, 523.25], // C
  [293.66, 369.99, 440.0, 587.33], // D
  [329.63, 415.3, 493.88, 659.25], // E
  [261.63, 329.63, 392.0, 523.25], // C
];

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Pure Web Audio API procedural sound engine for domino clacks, dense cascade
 * granular waves, TV-special SFX, room reverb, and lookahead synth underscore.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dominoBus: GainNode | null = null;
  private sfxBgmBus: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous granular cascade wave nodes
  private cascadeSource: AudioBufferSourceNode | null = null;
  private cascadeGain: GainNode | null = null;

  private mode: AudioMode = 'full';
  private masterVolume = DEFAULT_MASTER_VOLUME;
  private timeScale = 1.0;
  private activeVoices = 0;
  private lastClackMs = 0;
  private lastCascadeTargetGain = -1;

  private bgmPlaying = false;
  private bgmFinale = false;
  private bgmTimerId: number | null = null;
  private bgmStep = 0;
  private bgmNextNoteTime = 0;
  private disposed = false;

  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      const master = ctx.createGain();
      master.gain.value = this.mode === 'mute' ? 0 : this.masterVolume;

      const dominoBus = ctx.createGain();
      dominoBus.gain.value = 1.0;

      const sfxBgmBus = ctx.createGain();
      sfxBgmBus.gain.value = this.mode === 'full' ? 1.0 : 0.0;

      // Dry paths
      dominoBus.connect(master);
      sfxBgmBus.connect(master);

      // Lightweight procedural stereo room reverb wet send (~14%)
      if (typeof ctx.createConvolver === 'function') {
        try {
          const convolver = ctx.createConvolver();
          convolver.buffer = this.createRoomImpulseResponse(ctx, REVERB_DURATION_SEC);

          const wetGain = ctx.createGain();
          wetGain.gain.value = REVERB_WET_GAIN;

          dominoBus.connect(convolver);
          sfxBgmBus.connect(convolver);
          convolver.connect(wetGain);
          wetGain.connect(master);

          this.reverbConvolver = convolver;
          this.reverbWetGain = wetGain;
        } catch {
          this.reverbConvolver = null;
          this.reverbWetGain = null;
        }
      }

      master.connect(compressor);
      compressor.connect(ctx.destination);

      if (typeof ctx.createMediaStreamDestination === 'function') {
        try {
          const mediaDest = ctx.createMediaStreamDestination();
          compressor.connect(mediaDest);
          this.mediaDest = mediaDest;
        } catch {
          this.mediaDest = null;
        }
      }

      this.compressor = compressor;
      this.masterGain = master;
      this.dominoBus = dominoBus;
      this.sfxBgmBus = sfxBgmBus;

      this.noiseBuffer = this.createNoiseBuffer(ctx, 2.0);
      this.initCascadeLayer(ctx);
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.bgmPlaying && this.bgmTimerId === null) {
      this.startBgmLoop();
    }
  }

  public setMode(mode: AudioMode): void {
    this.mode = mode;
    if (!this.ctx || !this.masterGain || !this.sfxBgmBus) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      mode === 'mute' ? 0 : this.masterVolume,
      now,
      0.03
    );
    this.sfxBgmBus.gain.setTargetAtTime(mode === 'full' ? 1.0 : 0.0, now, 0.04);
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp(volume, 0, 1, DEFAULT_MASTER_VOLUME);
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      this.mode === 'mute' ? 0 : this.masterVolume,
      now,
      0.03
    );
  }

  public setTimeScale(scale: number): void {
    this.timeScale = clamp(scale, 0.2, 4.0, 1.0);
  }

  public getMediaStream(): MediaStream | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      this.unlock();
    }
    return this.mediaDest?.stream ?? null;
  }

  public playDominoClack(distance: number, pan: number): void {
    if (this.disposed || this.mode === 'mute') return;
    if (!this.ctx || !this.dominoBus || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (
      this.activeVoices >= MAX_CONCURRENT_CLACKS ||
      nowMs - this.lastClackMs < CLACK_COOLDOWN_MS
    ) {
      return;
    }
    this.lastClackMs = nowMs;
    this.activeVoices += 1;

    const now = this.ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.16; // ±8% pitch variation
    const distAtten = Math.max(
      0.05,
      Math.min(1, 1 / (1 + Math.max(0, distance) * 0.042))
    );
    const level = distAtten * 0.28;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1, 0);
    panner.connect(this.dominoBus);

    // 1) Woody resonant body tap
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(410 * pitch, now + 0.032);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(level * 0.8, now + 0.002);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

    osc.connect(oscGain);
    oscGain.connect(panner);

    // 2) Crisp woody bandpass noise transient
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2150 * pitch;
    filter.Q.value = 3.2;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(level * 1.15, now + 0.0015);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(panner);

    const stopTime = now + 0.055;
    osc.start(now);
    osc.stop(stopTime);
    noise.start(now, Math.random() * 1.4, 0.04);

    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      oscGain.disconnect();
      noise.disconnect();
      filter.disconnect();
      noiseGain.disconnect();
      panner.disconnect();
    };
  }

  public updateCascadeDensity(activeFallingCount: number): void {
    if (this.disposed || !this.ctx || !this.cascadeGain) return;
    let targetGain = 0;
    if (this.mode !== 'mute') {
      // Smooth granular "ザザザーッ" wave layer during dense sections & murals
      const normalized = Math.max(0, Math.min(1, (activeFallingCount - 8) / 110));
      targetGain = normalized * normalized * 0.16;
    }

    if (Math.abs(targetGain - this.lastCascadeTargetGain) < 0.001) {
      return;
    }
    this.lastCascadeTargetGain = targetGain;
    this.cascadeGain.gain.setTargetAtTime(
      targetGain,
      this.ctx.currentTime,
      targetGain === 0 ? 0.06 : 0.08
    );
  }

  public playPush(): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.sfxBgmBus!);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playZoneChime(): void {
    if (!this.canPlaySfx()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.scheduleTone(freq, i * 0.065, 0.28, 'triangle', 0.11);
    });
  }

  public playBallClank(): void {
    if (!this.canPlaySfx()) return;
    const partials = [1120, 1690, 2480];
    partials.forEach((freq, i) => {
      this.scheduleTone(freq, 0, 0.24 - i * 0.04, 'sine', 0.1 / (i + 1));
    });
  }

  public playPitagoraSound(
    kind: PitagoraSoundKind,
    noteIndex = 0,
    freqHz?: number,
    distance = 8,
    pan = 0
  ): void {
    if (
      this.disposed ||
      this.mode === 'mute' ||
      !this.ctx ||
      !this.dominoBus ||
      !this.noiseBuffer ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const spatial = this.createSpatialBus(this.dominoBus, distance, pan, 0.03, 0.08);
    let lastStopTime = now;
    let cleanupNode: AudioScheduledSourceNode | null = null;

    const triggerBusTone = (
      freq: number,
      delaySec: number,
      durSec: number,
      type: OscillatorType,
      vol: number,
      endFreq?: number
    ): void => {
      const start = now + delaySec;
      const stop = start + durSec + 0.02;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          start + durSec
        );
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(vol, start + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + durSec);
      osc.connect(gain);
      gain.connect(spatial.input);
      osc.start(start);
      osc.stop(stop);

      if (stop >= lastStopTime) {
        lastStopTime = stop;
        cleanupNode = osc;
      }
    };

    switch (kind) {
      case 'xylophone': {
        const scale = [
          523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 880.0, 1046.5,
        ];
        const freq =
          typeof freqHz === 'number' && Number.isFinite(freqHz) && freqHz > 20
            ? freqHz
            : scale[Math.abs(noteIndex) % scale.length];
        triggerBusTone(freq, 0, 0.34, 'sine', 0.18);
        triggerBusTone(freq * 2, 0, 0.14, 'triangle', 0.06);
        // Subtle wooden mallet tap
        triggerBusTone(freq * 3.1, 0, 0.025, 'sine', 0.04);
        break;
      }
      case 'pendulum_clack': {
        triggerBusTone(1940 + (noteIndex % 3) * 65, 0, 0.11, 'sine', 0.13);
        triggerBusTone(3180, 0, 0.075, 'sine', 0.07);
        break;
      }
      case 'cart_launch': {
        // Woody release click + miniature brass bell
        triggerBusTone(740, 0, 0.04, 'triangle', 0.12);
        triggerBusTone(1318.5, 0.02, 0.28, 'sine', 0.14);
        triggerBusTone(2637.0, 0.02, 0.18, 'sine', 0.05);
        break;
      }
      case 'flag_pop': {
        // Woody flip + cheerful 2-note Pitagora pip
        triggerBusTone(620, 0, 0.035, 'triangle', 0.1);
        triggerBusTone(880.0, 0.015, 0.11, 'triangle', 0.14);
        triggerBusTone(1318.5, 0.095, 0.22, 'triangle', 0.16);
        break;
      }
      case 'helix_tick': {
        triggerBusTone(960 + (noteIndex % 4) * 55, 0, 0.032, 'triangle', 0.08);
        break;
      }
      case 'amplifier_thump': {
        // Deep resonant wooden thud whose pitch drops as noteIndex increases (0..7)
        const step = Math.max(0, Math.min(7, Math.floor(noteIndex)));
        const pitchDrop = Math.pow(0.84, step);
        const bodyDur = 0.15 + step * 0.026;
        const bodyVol = 0.2 + step * 0.025;

        // Heavy low-end body thump
        triggerBusTone(
          195 * pitchDrop,
          0,
          bodyDur,
          'sine',
          bodyVol,
          66 * pitchDrop
        );
        // Resonant woody knock harmonic
        triggerBusTone(
          420 * pitchDrop,
          0,
          0.06 + step * 0.008,
          'triangle',
          0.14,
          155 * pitchDrop
        );

        // Filtered wooden transient slap
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = Math.max(240, 1350 * pitchDrop);
        filter.Q.value = 2.4;

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.12 + step * 0.015, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(spatial.input);
        noise.start(now, Math.random() * 1.2, 0.05);
        break;
      }
    }

    if (cleanupNode) {
      (cleanupNode as AudioScheduledSourceNode).onended = () => {
        spatial.dispose();
      };
    } else {
      spatial.dispose();
    }
  }

  public playMechanismTrigger(
    mechanism?: CollapseMechanism,
    distance = 10,
    pan = 0
  ): void {
    if (
      this.disposed ||
      this.mode === 'mute' ||
      !this.ctx ||
      !this.dominoBus ||
      !this.noiseBuffer ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const spatial = this.createSpatialBus(this.dominoBus, distance, pan, 0.03, 0.08);

    // Crisp mechanical button click / latch pop
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(1120, now);
    clickOsc.frequency.exponentialRampToValueAtTime(380, now + 0.035);
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.18, now + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    clickOsc.connect(clickGain);
    clickGain.connect(spatial.input);
    clickOsc.start(now);
    clickOsc.stop(now + 0.05);

    const tick = ctx.createBufferSource();
    tick.buffer = this.noiseBuffer;
    const tickFilter = ctx.createBiquadFilter();
    tickFilter.type = 'bandpass';
    tickFilter.frequency.value = 2400;
    tickFilter.Q.value = 3.0;
    const tickGain = ctx.createGain();
    tickGain.gain.setValueAtTime(0.001, now);
    tickGain.gain.linearRampToValueAtTime(0.15, now + 0.002);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    tick.connect(tickFilter);
    tickFilter.connect(tickGain);
    tickGain.connect(spatial.input);
    tick.start(now, 0.1, 0.04);

    // Distinct mechanical actuation accent per mechanism
    const accent = ctx.createOscillator();
    const accentGain = ctx.createGain();
    const t0 = now + 0.04;

    switch (mechanism) {
      case 'spring_piston': {
        accent.type = 'triangle';
        accent.frequency.setValueAtTime(320, t0);
        accent.frequency.exponentialRampToValueAtTime(620, t0 + 0.08);
        accent.frequency.exponentialRampToValueAtTime(280, t0 + 0.24);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.14, t0 + 0.01);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
        break;
      }
      case 'wrecking_ball': {
        accent.type = 'sine';
        accent.frequency.setValueAtTime(1420, t0);
        accent.frequency.exponentialRampToValueAtTime(980, t0 + 0.18);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.1, t0 + 0.005);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
        break;
      }
      case 'catapult_boulder': {
        accent.type = 'sawtooth';
        accent.frequency.setValueAtTime(175, t0);
        accent.frequency.exponentialRampToValueAtTime(290, t0 + 0.14);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.07, t0 + 0.015);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        break;
      }
      case 'battering_ram': {
        accent.type = 'triangle';
        accent.frequency.setValueAtTime(145, t0);
        accent.frequency.exponentialRampToValueAtTime(88, t0 + 0.24);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.13, t0 + 0.01);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.26);
        break;
      }
      case 'drop_weight_pulley': {
        accent.type = 'sine';
        accent.frequency.setValueAtTime(880, t0);
        accent.frequency.exponentialRampToValueAtTime(1280, t0 + 0.16);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.09, t0 + 0.008);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        break;
      }
      case 'button_hammer':
      default: {
        accent.type = 'triangle';
        accent.frequency.setValueAtTime(230, t0);
        accent.frequency.exponentialRampToValueAtTime(125, t0 + 0.2);
        accentGain.gain.setValueAtTime(0.001, t0);
        accentGain.gain.linearRampToValueAtTime(0.12, t0 + 0.012);
        accentGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        break;
      }
    }

    accent.connect(accentGain);
    accentGain.connect(spatial.input);
    accent.start(t0);
    accent.stop(t0 + 0.28);

    accent.onended = () => {
      spatial.dispose();
    };
  }

  public playTowerCrash(
    distance = 12,
    pan = 0,
    timeScale = this.timeScale
  ): void {
    if (
      this.disposed ||
      this.mode === 'mute' ||
      !this.ctx ||
      !this.dominoBus ||
      !this.noiseBuffer ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const spatial = this.createSpatialBus(this.dominoBus, distance, pan, 0.025, 0.1);

    const safeScale = clamp(timeScale, 0.2, 4.0, 1.0);
    const isSlowMo = safeScale < 0.85;
    const rawPitchScale =
      safeScale < 1.0
        ? 0.45 + 0.55 * safeScale
        : 1.0 + (safeScale - 1.0) * 0.05;
    const pitchScale = clamp(rawPitchScale, 0.55, 1.15, 1.0);
    const durScale = 1 / pitchScale;
    const subBoost = isSlowMo ? 1.45 : 1.0;

    // Warm low wooden impact thump (boosted & deepened in slow-motion)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(115 * pitchScale, now);
    sub.frequency.exponentialRampToValueAtTime(
      Math.max(24, (isSlowMo ? 34 : 42) * pitchScale),
      now + 0.42 * durScale
    );
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.24 * subBoost, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45 * durScale);
    sub.connect(subGain);
    subGain.connect(spatial.input);
    sub.start(now);
    sub.stop(now + 0.47 * durScale);

    // Cascading wooden domino avalanche (20 staggered bandpass-filtered clacks)
    const clackCount = 20;
    let lastStop = now + 0.47 * durScale;
    let lastOsc: OscillatorNode = sub;

    for (let i = 0; i < clackCount; i++) {
      const progress = i / (clackCount - 1);
      const delay =
        (progress * progress * 0.65 + progress * 0.6 + Math.random() * 0.03) *
        durScale;
      const start = now + delay;
      const pitch = (0.8 + Math.random() * 0.42) * pitchScale;
      const amp = (1 - progress * 0.55) * (0.12 + Math.random() * 0.07);

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(840 * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(
        340 * pitch,
        start + 0.042 * durScale
      );

      oscGain.gain.setValueAtTime(0.0001, start);
      oscGain.gain.linearRampToValueAtTime(amp * 0.65, start + 0.002);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055 * durScale);
      osc.connect(oscGain);
      oscGain.connect(spatial.input);
      osc.start(start);
      const stopTime = start + 0.06 * durScale;
      osc.stop(stopTime);

      if (stopTime >= lastStop) {
        lastStop = stopTime;
        lastOsc = osc;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850 * pitch;
      filter.Q.value = 2.6;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, start);
      nGain.gain.linearRampToValueAtTime(amp, start + 0.002);
      nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.045 * durScale);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(spatial.input);
      noise.start(start, Math.random() * 1.4, Math.min(0.45, 0.05 * durScale));
    }

    lastOsc.onended = () => {
      spatial.dispose();
    };
  }

  public playFireworkBurst(distance = 25, pan = 0): void {
    if (
      this.disposed ||
      this.mode === 'mute' ||
      !this.ctx ||
      !this.dominoBus ||
      !this.noiseBuffer ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const modeScale = this.mode === 'full' ? 1.0 : 0.45;
    const spatial = this.createSpatialBus(
      this.dominoBus,
      distance,
      pan,
      0.022,
      0.12,
      modeScale
    );

    // 1) Crisp aerial shell pop + warm air burst
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(245, now);
    popOsc.frequency.exponentialRampToValueAtTime(54, now + 0.13);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.24, now + 0.006);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    popOsc.connect(popGain);
    popGain.connect(spatial.input);
    popOsc.start(now);
    popOsc.stop(now + 0.18);

    const blast = ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const blastFilter = ctx.createBiquadFilter();
    blastFilter.type = 'bandpass';
    blastFilter.frequency.setValueAtTime(1450, now);
    blastFilter.frequency.exponentialRampToValueAtTime(480, now + 0.22);
    blastFilter.Q.value = 1.1;
    const blastGain = ctx.createGain();
    blastGain.gain.setValueAtTime(0.001, now);
    blastGain.gain.linearRampToValueAtTime(0.22, now + 0.008);
    blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    blast.connect(blastFilter);
    blastFilter.connect(blastGain);
    blastGain.connect(spatial.input);
    blast.start(now, Math.random() * 1.1, 0.27);

    // 2) Sparkling high-frequency crackle burst
    const crackleCount = 10;
    let lastStop = now + 0.27;
    let lastNode: AudioScheduledSourceNode = blast;

    for (let i = 0; i < crackleCount; i++) {
      const t = now + 0.05 + (i / crackleCount) * 0.42 + Math.random() * 0.08;
      const dur = 0.02 + Math.random() * 0.028;

      const crackle = ctx.createBufferSource();
      crackle.buffer = this.noiseBuffer;
      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.frequency.value = 2800 + Math.random() * 3400;
      cFilter.Q.value = 4.2;

      const cGain = ctx.createGain();
      const level = (0.11 + Math.random() * 0.08) * (1 - (i / crackleCount) * 0.45);
      cGain.gain.setValueAtTime(0.0001, t);
      cGain.gain.linearRampToValueAtTime(level, t + 0.002);
      cGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      crackle.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(spatial.input);
      crackle.start(t, Math.random() * 1.4, dur + 0.01);

      const stopTime = t + dur + 0.01;
      if (stopTime >= lastStop) {
        lastStop = stopTime;
        lastNode = crackle;
      }
    }

    lastNode.onended = () => {
      spatial.dispose();
    };
  }

  public playHappeningAlarm(): void {
    if (!this.canPlaySfx()) return;
    const pattern = [880, 659.25, 880, 659.25];
    pattern.forEach((freq, i) => {
      this.scheduleTone(freq, i * 0.11, 0.095, 'sawtooth', 0.08);
    });
  }

  public playFanfare(): void {
    if (!this.canPlaySfx()) return;
    const fanfare = [
      { freq: 392.0, delay: 0.0, dur: 0.14 },
      { freq: 523.25, delay: 0.12, dur: 0.14 },
      { freq: 659.25, delay: 0.24, dur: 0.14 },
      { freq: 783.99, delay: 0.38, dur: 0.45 },
      { freq: 659.25, delay: 0.56, dur: 0.16 },
      { freq: 1046.5, delay: 0.72, dur: 0.95 },
    ];

    for (const note of fanfare) {
      this.scheduleTone(note.freq, note.delay, note.dur, 'triangle', 0.14);
      this.scheduleTone(note.freq * 0.5, note.delay, note.dur, 'sine', 0.08);
    }
  }

  public setBgmPlaying(playing: boolean, finale = false): void {
    this.bgmPlaying = playing;
    this.bgmFinale = finale;

    if (!playing) {
      if (this.bgmTimerId !== null) {
        window.clearInterval(this.bgmTimerId);
        this.bgmTimerId = null;
      }
      this.bgmNextNoteTime = 0;
      return;
    }

    if (this.ctx && this.bgmTimerId === null) {
      this.startBgmLoop();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.setBgmPlaying(false);

    if (this.cascadeSource) {
      try {
        this.cascadeSource.stop();
      } catch {
        // Ignore already stopped source
      }
      this.cascadeSource.disconnect();
      this.cascadeSource = null;
    }

    this.cascadeGain?.disconnect();
    this.dominoBus?.disconnect();
    this.sfxBgmBus?.disconnect();
    this.reverbConvolver?.disconnect();
    this.reverbWetGain?.disconnect();
    this.masterGain?.disconnect();
    this.compressor?.disconnect();
    this.mediaDest?.disconnect();

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }

    this.compressor = null;
    this.masterGain = null;
    this.dominoBus = null;
    this.sfxBgmBus = null;
    this.reverbConvolver = null;
    this.reverbWetGain = null;
    this.mediaDest = null;
    this.cascadeGain = null;
    this.noiseBuffer = null;
    this.lastCascadeTargetGain = -1;
  }

  private canPlaySfx(): boolean {
    return (
      !this.disposed &&
      this.mode === 'full' &&
      this.ctx !== null &&
      this.sfxBgmBus !== null &&
      this.ctx.state === 'running'
    );
  }

  private scheduleTone(
    freq: number,
    delaySec: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx) return;
    this.scheduleToneAt(
      freq,
      this.ctx.currentTime + delaySec,
      durationSec,
      type,
      volume
    );
  }

  private scheduleToneAt(
    freq: number,
    startTime: number,
    durationSec: number,
    type: OscillatorType,
    volume: number
  ): void {
    if (!this.ctx || !this.sfxBgmBus) return;
    const start = Math.max(this.ctx.currentTime, startTime);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(this.sfxBgmBus);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  private getBgmTempoMultiplier(): number {
    // Slightly slower in slow-motion (<0.85), brisker up to 1.4x when sped up
    const raw =
      this.timeScale < 1.0
        ? 0.65 + 0.35 * this.timeScale
        : 1.0 + (this.timeScale - 1.0) * (0.4 / 3.0);
    return clamp(raw, 0.65, 1.4, 1.0);
  }

  private startBgmLoop(): void {
    if (this.bgmTimerId !== null || !this.ctx) return;

    this.bgmNextNoteTime = this.ctx.currentTime + 0.02;
    this.bgmTimerId = window.setInterval(() => {
      this.pumpBgmScheduler();
    }, BGM_POLL_INTERVAL_MS);
    this.pumpBgmScheduler();
  }

  private pumpBgmScheduler(): void {
    if (!this.bgmPlaying || this.disposed || !this.ctx) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (this.bgmNextNoteTime < now - 0.1) {
      // Recover cleanly after tab suspension without firing a burst of catch-up notes
      this.bgmNextNoteTime = now + 0.02;
    }

    const scheduleUntil = now + BGM_LOOKAHEAD_SEC;
    while (this.bgmNextNoteTime < scheduleUntil) {
      const tempoMult = this.getBgmTempoMultiplier();
      const stepSec = BGM_BASE_STEP_SEC / tempoMult;

      if (this.canPlaySfx()) {
        const chords = this.bgmFinale ? BGM_CHORDS_FINALE : BGM_CHORDS_NORMAL;
        const chordIndex = Math.floor(this.bgmStep / 4) % chords.length;
        const chord = chords[chordIndex];
        const beatInBar = this.bgmStep % 4;

        // Subtle warm pad on bar downbeat
        if (beatInBar === 0) {
          const padDur = 1.0 / tempoMult;
          for (let i = 0; i < 3; i++) {
            this.scheduleToneAt(
              chord[i],
              this.bgmNextNoteTime,
              padDur,
              'sine',
              0.018
            );
          }
        }

        // Gentle rhythmic marimba-like arpeggio underscore
        const arpNote =
          chord[(beatInBar + (this.bgmFinale ? 1 : 0)) % chord.length];
        this.scheduleToneAt(
          arpNote * (this.bgmFinale ? 2 : 1),
          this.bgmNextNoteTime,
          0.22 / tempoMult,
          'triangle',
          0.022
        );
      }

      this.bgmStep = (this.bgmStep + 1) % 64;
      this.bgmNextNoteTime += stepSec;
    }
  }

  private createSpatialBus(
    dest: AudioNode,
    distance: number,
    pan: number,
    rolloff: number,
    minAtten: number,
    gainScale = 1
  ): { input: GainNode; dispose: () => void } {
    const ctx = this.ctx!;
    const atten = clamp(
      1 / (1 + Math.max(0, distance) * rolloff),
      minAtten,
      1,
      1
    );
    const input = ctx.createGain();
    input.gain.value = atten * gainScale;

    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1, 0);

    input.connect(panner);
    panner.connect(dest);

    let disposed = false;
    return {
      input,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        input.disconnect();
        panner.disconnect();
      },
    };
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createRoomImpulseResponse(
    ctx: AudioContext,
    seconds: number
  ): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const fadeStart = Math.floor(length * 0.9);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const progress = i / length;
        const env = Math.exp(-progress * 6.5);
        const tailFade =
          i > fadeStart ? (length - i) / Math.max(1, length - fadeStart) : 1;
        const white = Math.random() * 2 - 1;
        // One-pole low-pass for warm room reflections
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * env * tailFade;
      }
    }

    return buffer;
  }

  private initCascadeLayer(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.dominoBus) return;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    const band1 = ctx.createBiquadFilter();
    band1.type = 'bandpass';
    band1.frequency.value = 1450;
    band1.Q.value = 1.1;

    const band2 = ctx.createBiquadFilter();
    band2.type = 'bandpass';
    band2.frequency.value = 2850;
    band2.Q.value = 1.5;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    source.connect(band1);
    source.connect(band2);
    band1.connect(gain);
    band2.connect(gain);
    gain.connect(this.dominoBus);

    source.start();
    this.cascadeSource = source;
    this.cascadeGain = gain;
    this.lastCascadeTargetGain = -1;
  }
}
