// Fully synthesized soundtrack and sound effects with the Web Audio API.
// No audio files are downloaded: every note and noise burst is built at runtime.

import type { MusicMood } from './types';

export type SfxName =
  | 'ui'
  | 'uiBack'
  | 'countdown'
  | 'countdownGo'
  | 'jump'
  | 'land'
  | 'crystal'
  | 'wisp'
  | 'hoop'
  | 'near'
  | 'leap'
  | 'tempo'
  | 'hit'
  | 'wreck'
  | 'finish'
  | 'surgeStart'
  | 'surgeStop'
  | 'unlock';

export interface SfxParams {
  pitch?: number;
  tight?: boolean;
}

interface MoodDef {
  root: number;
  scale: number[];
  bpm: number;
  pluckWave: OscillatorType;
  arp: number[];
  bass: number[];
  kick: number[];
  rim: number[];
  hat: number[];
  padChords: number[][];
  filter: number;
}

const MOODS: Record<MusicMood, MoodDef> = {
  dawn: {
    root: 62,
    scale: [0, 2, 3, 5, 7, 10],
    bpm: 94,
    pluckWave: 'triangle',
    arp: [0, 2, 4, -1, 3, 2, 5, -1, 4, 3, 2, -1, 1, 2, 4, 3],
    bass: [0, -1, -1, -1, 0, -1, 7, -1, 0, -1, -1, -1, 5, -1, 3, -1],
    kick: [0, 8, 11],
    rim: [4, 12],
    hat: [2, 6, 10, 14],
    padChords: [
      [0, 2, 4],
      [3, 4, 5],
    ],
    filter: 1500,
  },
  mirage: {
    root: 66,
    scale: [0, 2, 4, 7, 9, 11],
    bpm: 98,
    pluckWave: 'sine',
    arp: [0, 3, 2, -1, 4, 3, 2, -1, 5, 4, 3, -1, 2, 3, 4, -1],
    bass: [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 9, 7],
    kick: [0, 8],
    rim: [4, 12],
    hat: [2, 3, 6, 7, 10, 11, 14, 15],
    padChords: [
      [0, 2, 4],
      [2, 4, 5],
    ],
    filter: 1900,
  },
  crimson: {
    root: 64,
    scale: [0, 1, 3, 5, 7, 8, 10],
    bpm: 104,
    pluckWave: 'sawtooth',
    arp: [0, 1, 3, -1, 4, 3, 1, -1, 5, 4, 3, -1, 2, 1, 3, -1],
    bass: [0, -1, 0, -1, 1, -1, 0, -1, 0, -1, 0, 3, -1, 1, 0, -1],
    kick: [0, 8, 11, 14],
    rim: [4, 12],
    hat: [2, 6, 10, 14],
    padChords: [
      [0, 2, 4],
      [1, 3, 5],
    ],
    filter: 1200,
  },
  storm: {
    root: 60,
    scale: [0, 2, 3, 5, 7, 8, 11],
    bpm: 108,
    pluckWave: 'triangle',
    arp: [0, 2, 4, -1, 6, 4, 2, -1, 5, 4, 2, -1, 4, 5, 6, -1],
    bass: [0, -1, 0, 0, -1, 0, -1, 0, 7, -1, 7, -1, 8, -1, 7, 0],
    kick: [0, 8, 11],
    rim: [4, 12],
    hat: [2, 6, 10, 14],
    padChords: [
      [0, 2, 4],
      [4, 5, 3],
    ],
    filter: 1250,
  },
  aurora: {
    root: 69,
    scale: [0, 2, 4, 7, 9],
    bpm: 102,
    pluckWave: 'triangle',
    arp: [0, 2, 4, -1, 5, 4, 2, -1, 6, 5, 4, -1, 3, 2, 4, -1],
    bass: [0, -1, -1, -1, 0, -1, 5, -1, 0, -1, -1, -1, 7, -1, 9, -1],
    kick: [0, 8],
    rim: [4, 12],
    hat: [2, 6, 10, 14],
    padChords: [
      [0, 2, 4],
      [3, 4, 6],
    ],
    filter: 1700,
  },
  drift: {
    root: 67,
    scale: [0, 2, 3, 5, 7, 10],
    bpm: 112,
    pluckWave: 'triangle',
    arp: [0, 2, 4, -1, 5, 4, 2, -1, 4, 3, 2, -1, 1, 2, 4, 3],
    bass: [0, -1, 0, -1, 0, -1, 5, -1, 0, -1, 0, -1, 7, -1, 5, -1],
    kick: [0, 8, 11],
    rim: [4, 12],
    hat: [2, 6, 10, 14],
    padChords: [
      [0, 2, 4],
      [3, 4, 5],
    ],
    filter: 1500,
  },
};

const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function degreeToMidi(def: MoodDef, degree: number, octave = 0): number {
  const len = def.scale.length;
  const oct = Math.floor(degree / len) + octave;
  const idx = ((degree % len) + len) % len;
  return def.root + 12 * oct + def.scale[idx]!;
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

const MUTE_KEY = 'duneskimmer-muted';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambience: { gain: GainNode; filter: BiquadFilterNode; hiss: GainNode } | null = null;

  private muted = false;
  private mood: MusicMood = 'dawn';
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;
  private musicOn = false;

  private surge = false;
  private ambienceLevel = 0.4;

  constructor() {
    const stored = safeStorage()?.getItem(MUTE_KEY);
    this.muted = stored === '1';
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Create or resume the AudioContext. Call from a user gesture. */
  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.master = master;

      const musicBus = ctx.createGain();
      musicBus.gain.value = 0.55;
      musicBus.connect(master);
      this.musicBus = musicBus;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.85;
      sfxBus.connect(master);
      this.sfxBus = sfxBus;

      // Noise buffer used for wind, hats, impacts and sweeps.
      const length = Math.floor(ctx.sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28;
        data[i] = last;
      }
      this.noiseBuffer = buffer;

      // Small procedural plate reverb.
      const reverb = ctx.createConvolver();
      const impulseLength = Math.floor(ctx.sampleRate * 1.7);
      const impulse = ctx.createBuffer(2, impulseLength, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const channel = impulse.getChannelData(ch);
        for (let i = 0; i < impulseLength; i++) {
          channel[i] = (Math.random() * 2 - 1) * (1 - i / impulseLength) ** 2.6;
        }
      }
      reverb.buffer = impulse;
      const reverbGain = ctx.createGain();
      reverbGain.gain.value = 0.32;
      reverb.connect(reverbGain);
      reverbGain.connect(master);
      this.reverb = reverb;

      return ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    safeStorage()?.setItem(MUTE_KEY, muted ? '1' : '0');
    const ctx = this.ctx;
    if (ctx && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.04);
    }
  }

  // ------------------------------------------------------------ low-level

  private envGain(bus: GainNode | null, attack: number, peak: number, start: number, dur: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !bus) return null;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.max(0.002, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack + 0.02, dur));
    g.connect(bus);
    return g;
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    peak: number,
    opts: {
      when?: number;
      attack?: number;
      bus?: GainNode | null;
      reverb?: number;
      detune?: number;
      filter?: number;
    } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const when = (opts.when ?? 0) + ctx.currentTime;
    const bus = opts.bus ?? this.sfxBus;
    const g = this.envGain(bus, opts.attack ?? 0.006, peak, when, dur);
    if (!g) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), when);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), when + dur * 0.9);
    }
    if (opts.detune) osc.detune.value = opts.detune;
    let tail: AudioNode = g;
    if (opts.filter) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.filter;
      g.connect(lp);
      tail = lp;
    }
    osc.connect(g);
    if (opts.reverb && this.reverb) {
      const send = ctx.createGain();
      send.gain.value = opts.reverb;
      tail.connect(send);
      send.connect(this.reverb);
    }
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  private noiseBurst(
    dur: number,
    peak: number,
    filter: { type: BiquadFilterType; f0: number; f1?: number; q?: number },
    opts: { when?: number; attack?: number; bus?: GainNode | null; reverb?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const when = (opts.when ?? 0) + ctx.currentTime;
    const bus = opts.bus ?? this.sfxBus;
    const g = this.envGain(bus, opts.attack ?? 0.005, peak, when, dur);
    if (!g) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const bq = ctx.createBiquadFilter();
    bq.type = filter.type;
    bq.frequency.setValueAtTime(filter.f0, when);
    if (filter.f1 && filter.f1 !== filter.f0) {
      bq.frequency.exponentialRampToValueAtTime(filter.f1, when + dur * 0.9);
    }
    bq.Q.value = filter.q ?? 0.8;
    src.connect(bq);
    bq.connect(g);
    if (opts.reverb && this.reverb) {
      const send = ctx.createGain();
      send.gain.value = opts.reverb;
      g.connect(send);
      send.connect(this.reverb);
    }
    src.start(when, Math.random() * 1.5);
    src.stop(when + dur + 0.05);
  }

  // ------------------------------------------------------------------ SFX

  playSfx(name: SfxName, params: SfxParams = {}): void {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const pitch = params.pitch ?? 1;
    switch (name) {
      case 'ui':
        this.tone('sine', 620 * pitch, 880 * pitch, 0.09, 0.1, { attack: 0.004 });
        break;
      case 'uiBack':
        this.tone('sine', 560 * pitch, 400 * pitch, 0.1, 0.09);
        break;
      case 'countdown':
        this.tone('triangle', 520, 520, 0.16, 0.16, { attack: 0.004, reverb: 0.2 });
        this.tone('sine', 1040, 1040, 0.12, 0.05);
        break;
      case 'countdownGo':
        this.tone('triangle', 784, 784, 0.5, 0.17, { reverb: 0.35 });
        this.tone('triangle', 1176, 1176, 0.55, 0.1, { reverb: 0.35 });
        this.tone('sine', 1568, 1568, 0.5, 0.06);
        this.noiseBurst(0.5, 0.07, { type: 'bandpass', f0: 800, f1: 4200, q: 0.7 });
        break;
      case 'jump':
        this.tone('triangle', 260, 640, 0.2, 0.14, { attack: 0.01 });
        this.noiseBurst(0.16, 0.06, { type: 'bandpass', f0: 500, f1: 1500, q: 0.9 });
        break;
      case 'land':
        this.tone('sine', 130, 55, 0.14, 0.2, { attack: 0.004 });
        this.noiseBurst(0.12, 0.08, { type: 'lowpass', f0: 700, f1: 200 });
        break;
      case 'crystal': {
        const base = 880 * pitch;
        this.tone('triangle', base, base, 0.16, 0.1, { reverb: 0.35 });
        this.tone('sine', base * 2, base * 2, 0.12, 0.035);
        this.tone('sine', base * 3, base * 3, 0.08, 0.02);
        break;
      }
      case 'wisp':
        [660, 880, 1320, 1760].forEach((f, i) => {
          this.tone('sine', f, f * 1.01, 0.22, 0.09, { when: i * 0.045, reverb: 0.5 });
        });
        this.noiseBurst(0.3, 0.04, { type: 'highpass', f0: 2500, q: 0.5 });
        break;
      case 'hoop':
        this.noiseBurst(0.32, 0.09, { type: 'bandpass', f0: 500, f1: 3200, q: 1.2 });
        this.tone('sine', 1046 * pitch, 1046 * pitch, 0.3, 0.09, { reverb: 0.5 });
        this.tone('sine', 1568 * pitch, 1568 * pitch, 0.26, 0.05, { when: 0.03, reverb: 0.5 });
        if (params.tight) this.tone('triangle', 2093, 2093, 0.22, 0.05, { when: 0.06, reverb: 0.5 });
        break;
      case 'near':
        this.noiseBurst(0.16, 0.1, { type: 'bandpass', f0: 1800, f1: 600, q: 1.6 });
        this.tone('sine', 1760, 1500, 0.08, 0.04);
        break;
      case 'leap':
        this.tone('triangle', 440, 920, 0.18, 0.09, { attack: 0.01, reverb: 0.25 });
        break;
      case 'tempo':
        this.tone('triangle', 784, 784, 0.24, 0.09, { reverb: 0.4 });
        this.tone('triangle', 1176, 1176, 0.3, 0.08, { when: 0.08, reverb: 0.4 });
        this.tone('sine', 1568, 1568, 0.34, 0.05, { when: 0.16, reverb: 0.4 });
        break;
      case 'hit':
        this.tone('sine', 150, 42, 0.4, 0.38, { attack: 0.003 });
        this.tone('sawtooth', 180, 60, 0.22, 0.12, { filter: 600 });
        this.noiseBurst(0.34, 0.22, { type: 'lowpass', f0: 1800, f1: 200, q: 0.7 });
        break;
      case 'wreck':
        this.tone('sine', 140, 35, 0.7, 0.4);
        this.tone('sawtooth', 340, 55, 0.75, 0.14, { filter: 700 });
        this.noiseBurst(0.8, 0.2, { type: 'lowpass', f0: 1500, f1: 120 });
        break;
      case 'finish': {
        const def = MOODS[this.mood];
        [0, 2, 4, 5, 7, 9].forEach((deg, i) => {
          const hz = midiToHz(degreeToMidi(def, deg, 1));
          this.tone('triangle', hz, hz, 0.5, 0.12, { when: i * 0.085, reverb: 0.55 });
          this.tone('sine', hz * 2, hz * 2, 0.35, 0.035, { when: i * 0.085, reverb: 0.5 });
        });
        this.noiseBurst(0.9, 0.06, { type: 'bandpass', f0: 900, f1: 5000, q: 0.6 });
        break;
      }
      case 'surgeStart':
        this.noiseBurst(0.45, 0.11, { type: 'bandpass', f0: 350, f1: 3600, q: 1.4 });
        this.tone('sawtooth', 160, 520, 0.4, 0.07, { filter: 1400 });
        break;
      case 'surgeStop':
        this.noiseBurst(0.35, 0.07, { type: 'bandpass', f0: 2400, f1: 300, q: 1 });
        break;
      case 'unlock':
        [523, 659, 784, 1047].forEach((f, i) => {
          this.tone('triangle', f, f, 0.4, 0.09, { when: i * 0.09, reverb: 0.5 });
        });
        break;
    }
  }

  // --------------------------------------------------------------- music

  startMusic(mood: MusicMood): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.mood = mood;
    this.musicOn = true;
    this.musicStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.08;
    if (this.musicTimer === null) {
      this.musicTimer = window.setInterval(() => this.scheduleMusic(), 25);
    }
  }

  stopMusic(): void {
    this.musicOn = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn) return;
    const def = MOODS[this.mood];
    const stepDur = 60 / def.bpm / 4;
    let guard = 0;
    while (this.nextNoteTime < ctx.currentTime + 0.16 && guard < 8) {
      this.scheduleStep(def, this.musicStep % 32, this.nextNoteTime);
      this.musicStep++;
      this.nextNoteTime += stepDur;
      guard++;
    }
  }

  private scheduleStep(def: MoodDef, barStep: number, when: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const entries = ctx.currentTime;
    if (when < entries - 0.3) return; // skip missed notes after a stall
    const step = barStep % 16;
    const bar = Math.floor(barStep / 16);
    const stepDur = 60 / def.bpm / 4;
    const bus = this.musicBus;

    // Drums
    if (def.kick.includes(step)) {
      const g = this.envGain(bus, 0.004, 0.5, when, 0.26);
      if (g) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, when);
        osc.frequency.exponentialRampToValueAtTime(44, when + 0.16);
        osc.connect(g);
        osc.start(when);
        osc.stop(when + 0.3);
      }
    }
    if (def.rim.includes(step)) {
      this.noiseBurst(0.09, 0.14, { type: 'bandpass', f0: 1900, q: 2.2 }, { when, bus });
    }
    if (def.hat.includes(step)) {
      this.noiseBurst(0.045, 0.055, { type: 'highpass', f0: 7000, q: 0.6 }, { when, bus });
    }

    // Bass
    const bassNote = def.bass[step] ?? -1;
    if (bassNote >= 0) {
      const hz = midiToHz(def.root - 24 + bassNote);
      this.tone('triangle', hz, hz, stepDur * 1.8, 0.25, { when, bus, attack: 0.012, filter: 420 });
      this.tone('sine', hz / 2, hz / 2, stepDur * 1.8, 0.16, { when, bus, attack: 0.012 });
    }

    // Plucked arpeggio
    const arpDeg = def.arp[step] ?? -1;
    if (arpDeg >= 0) {
      const hz = midiToHz(degreeToMidi(def, arpDeg, 1));
      const accent = step % 4 === 0 ? 1 : 0.72;
      this.tone(def.pluckWave, hz, hz, stepDur * 2.2, 0.075 * accent, {
        when,
        bus,
        attack: 0.004,
        filter: def.filter,
        reverb: 0.45,
      });
      this.tone('sine', hz * 2, hz * 2, stepDur * 1.2, 0.018 * accent, {
        when,
        bus,
        attack: 0.004,
        reverb: 0.4,
      });
    }

    // Pad chord on the first step of each half-bar.
    if (step === 0 || step === 8) {
      const chord = def.padChords[(bar * 2 + (step === 8 ? 1 : 0)) % def.padChords.length]!;
      const padDur = stepDur * 16;
      for (const deg of chord) {
        const hz = midiToHz(degreeToMidi(def, deg, 0));
        this.tone('triangle', hz, hz, padDur, 0.035, {
          when,
          bus,
          attack: stepDur * 3.5,
          filter: 900,
          reverb: 0.6,
          detune: -5,
        });
        this.tone('sine', hz * 1.005, hz * 1.005, padDur, 0.03, {
          when,
          bus,
          attack: stepDur * 4,
          filter: 1200,
          reverb: 0.6,
          detune: 5,
        });
      }
    }
  }

  // ----------------------------------------------------------- ambience

  startAmbience(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (!this.ambience) {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 480;
      filter.Q.value = 0.55;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();

      const hissSource = ctx.createBufferSource();
      hissSource.buffer = this.noiseBuffer;
      hissSource.loop = true;
      const hissFilter = ctx.createBiquadFilter();
      hissFilter.type = 'highpass';
      hissFilter.frequency.value = 3200;
      const hiss = ctx.createGain();
      hiss.gain.value = 0.0001;
      hissSource.connect(hissFilter);
      hissFilter.connect(hiss);
      hiss.connect(this.master);
      hissSource.start();

      this.ambience = { gain, filter, hiss };
    }
    this.ambience.gain.gain.setTargetAtTime(0.06 + this.ambienceLevel * 0.05, ctx.currentTime, 0.25);
    this.ambience.hiss.gain.setTargetAtTime(0.008 + this.ambienceLevel * 0.012, ctx.currentTime, 0.25);
  }

  stopAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambience) return;
    this.ambience.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
    this.ambience.hiss.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
  }

  setAmbience(level: number, surge: boolean): void {
    this.ambienceLevel = Math.min(1, Math.max(0, level));
    this.surge = surge;
    const ctx = this.ctx;
    if (!ctx || !this.ambience) return;
    const targetFreq = surge ? 1150 : 430 + this.ambienceLevel * 380;
    this.ambience.filter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.12);
    const g = (0.05 + this.ambienceLevel * 0.055) * (surge ? 1.5 : 1);
    this.ambience.gain.gain.setTargetAtTime(g, ctx.currentTime, 0.15);
  }

  isSurging(): boolean {
    return this.surge;
  }
}

let shared: AudioEngine | null = null;

export function getAudio(): AudioEngine {
  if (!shared) shared = new AudioEngine();
  return shared;
}
