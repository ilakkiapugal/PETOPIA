import type { SceneId } from './types';

interface TrackSpec {
  root: number;
  scale: number[];
  stepMs: number;
  wave: OscillatorType;
  octave: number;
  decay: number;
  pattern: number[];
  bass: number[];
  pad: number[];
  chimeChance: number;
  drums?: boolean;
  shift: number[];
}

const TRACKS: Record<SceneId, TrackSpec> = {
  home: {
    root: 62,
    scale: [0, 2, 4, 6, 7, 9, 11],
    stepMs: 520,
    wave: 'sine',
    octave: 1,
    decay: 1.6,
    pattern: [0, 2, 4, -1, 5, 4, 2, -1, 0, 2, 4, 7, 6, 4, 2, -1],
    bass: [0, -1, -1, -1, 4, -1, -1, -1],
    pad: [0, 4, 7, 11],
    chimeChance: 0.3,
    shift: [0, 0, 2, -1],
  },
  boba: {
    root: 57,
    scale: [0, 2, 3, 7, 8],
    stepMs: 620,
    wave: 'triangle',
    octave: 1,
    decay: 1.0,
    pattern: [0, -1, 2, -1, 4, -1, 3, 2, 0, -1, -1, 1, 2, -1, -1, -1],
    bass: [0, -1, -1, -1, -1, -1, 3, -1],
    pad: [0, 7],
    chimeChance: 0.08,
    shift: [0, 0, -1, 0],
  },
  taetae: {
    root: 50,
    scale: [0, 2, 3, 5, 7, 9, 10],
    stepMs: 215,
    wave: 'triangle',
    octave: 1,
    decay: 0.5,
    pattern: [0, -1, 0, 2, -1, 3, -1, 2, 4, -1, 3, -1, 2, -1, 0, -1],
    bass: [0, -1, 0, -1, 0, -1, 4, -1],
    pad: [0, 7],
    chimeChance: 0.05,
    drums: true,
    shift: [0, 0, 3, 2],
  },
  luna: {
    root: 55,
    scale: [0, 2, 4, 7, 9, 11],
    stepMs: 1000,
    wave: 'sine',
    octave: 2,
    decay: 3.6,
    pattern: [4, -1, -1, 2, -1, -1, 5, -1, -1, 3, -1, -1, 0, -1, -1, -1],
    bass: [-1, -1, -1, -1, -1, -1, -1, -1],
    pad: [0, 5, 7, 12],
    chimeChance: 0.55,
    shift: [0, 2, -1, 1],
  },
  sugar: {
    root: 65,
    scale: [0, 2, 4, 5, 7, 9, 11],
    stepMs: 260,
    wave: 'sine',
    octave: 2,
    decay: 0.7,
    pattern: [4, 2, 4, 7, -1, 7, 6, 4, 2, 4, 2, 0, -1, 2, 4, -1],
    bass: [0, -1, 4, -1, 0, -1, 4, -1],
    pad: [0, 4, 7],
    chimeChance: 0.2,
    shift: [0, 0, -2, 1],
  },
};

interface ActiveTrack {
  scene: SceneId;
  gain: GainNode;
  timer: number;
}

export class PetopiaAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private delay: DelayNode | null = null;
  private active: ActiveTrack | null = null;
  private enabled = true;
  private pendingScene: SceneId = 'home';

  public isEnabled(): boolean {
    return this.enabled;
  }

  public init(initialScene: SceneId): void {
    this.pendingScene = initialScene;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);

      this.delay = this.ctx.createDelay(1);
      this.delay.delayTime.value = 0.42;

      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.42;

      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 2500;

      this.delay.connect(lowpass);
      lowpass.connect(feedback);
      feedback.connect(this.delay);
      lowpass.connect(this.master);

      this.playScene(this.pendingScene);
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(this.enabled ? 0.5 : 0, now + 0.35);
    }
    return this.enabled;
  }

  public note(
    midi: number,
    duration = 0.15,
    wave: OscillatorType = 'sine',
    volume = 0.12,
    bus?: AudioNode,
    attack = 0.03,
  ): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(duration, attack + 0.02));

    osc.connect(gain);
    gain.connect(bus ?? this.master);
    osc.start(now);
    osc.stop(now + duration + 0.12);
  }

  public sfx(
    midi: number,
    duration = 0.15,
    wave: OscillatorType = 'sine',
    volume = 0.12,
  ): void {
    if (!this.ctx || !this.enabled) return;
    this.note(midi, duration, wave, volume, this.master ?? undefined);
  }

  public playScene(scene: SceneId): void {
    this.pendingScene = scene;
    if (!this.ctx || !this.master || !this.delay) return;
    if (this.active && this.active.scene === scene) return;

    const now = this.ctx.currentTime;
    if (this.active) {
      const old = this.active;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(old.gain.gain.value, now);
      old.gain.gain.linearRampToValueAtTime(0, now + 2.0);
      window.setTimeout(() => {
        window.clearInterval(old.timer);
        try {
          old.gain.disconnect();
        } catch {
          // ignore
        }
      }, 2400);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 2.0);
    gain.connect(this.master);
    gain.connect(this.delay);

    const spec = TRACKS[scene];
    const len = spec.scale.length;
    let step = 0;

    const timer = window.setInterval(() => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const sh = spec.shift[Math.floor(step / 16) % spec.shift.length];
      const base = spec.root + 12 * spec.octave;
      const scaleNote = (n: number) =>
        base + 12 * Math.floor(n / len) + spec.scale[((n % len) + len) % len];

      let deg = spec.pattern[step % 16];
      if (deg >= 0) {
        if (Math.random() < 0.14) deg += Math.random() < 0.5 ? -1 : 1;
        this.note(scaleNote(deg + sh), spec.decay, spec.wave, 0.14, gain);
      }

      const b = spec.bass[step % 8];
      if (b >= 0) {
        this.note(
          spec.root - 12 + spec.scale[(b + sh + len * 4) % len],
          0.5,
          'triangle',
          0.11,
          gain,
        );
      }

      if (step % 16 === 0) {
        spec.pad.forEach((pd) =>
          this.note(
            spec.root - 12 + pd,
            (spec.stepMs * 16) / 1000 + 1,
            'sine',
            0.055,
            gain,
            1.2,
          ),
        );
      }

      if (Math.random() < spec.chimeChance) {
        this.note(
          scaleNote(Math.floor(Math.random() * len * 2)) + 24,
          2.2,
          'sine',
          0.055,
          gain,
        );
      }

      if (spec.drums) {
        if (step % 4 === 0) this.note(spec.root - 24, 0.22, 'triangle', 0.34, gain);
        if (step % 8 === 6) this.note(spec.root - 17, 0.18, 'triangle', 0.18, gain);
        this.note(108, 0.04, 'square', 0.018, gain);
      }

      step++;
    }, spec.stepMs);

    this.active = { scene, gain, timer };
  }

  public dispose(): void {
    if (this.active) {
      window.clearInterval(this.active.timer);
      try {
        this.active.gain.disconnect();
      } catch {
        // ignore
      }
      this.active = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.master = null;
    this.delay = null;
  }
}
