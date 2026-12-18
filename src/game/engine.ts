// Runtime glue: input controller, requestAnimationFrame loop, simulation,
// scene, audio and HUD callbacks. React never touches Three.js directly.

import type { AudioEngine } from './audio';
import { autopilotInput } from './autopilot';
import { SkimRun } from './core';
import { GameScene } from './scene';
import type { Mode, RunEvent, RunInput, RunResult, RunView, Trail } from './types';

export type DebugKey =
  | 'left'
  | 'right'
  | 'jump'
  | 'surge';

/** Collects keyboard, touch buttons and drag steering into one input snapshot. */
export class InputController {
  private left = false;
  private right = false;
  private drag = 0;
  private jumpHeld = false;
  private jumpPulseUntil = 0;
  surge = false;

  setDirection(direction: 'left' | 'right', down: boolean): void {
    if (direction === 'left') this.left = down;
    else this.right = down;
  }

  pressJump(): void {
    this.jumpHeld = true;
    this.jumpPulseUntil = performance.now() + 90;
  }

  releaseJump(): void {
    this.jumpHeld = false;
  }

  setSurge(down: boolean): void {
    this.surge = down;
  }

  setDrag(value: number): void {
    this.drag = Math.min(1, Math.max(-1, value));
  }

  reset(): void {
    this.left = false;
    this.right = false;
    this.drag = 0;
    this.jumpHeld = false;
    this.jumpPulseUntil = 0;
    this.surge = false;
  }

  snapshot(): RunInput {
    const keys = (this.right ? 1 : 0) - (this.left ? 1 : 0);
    const steer = Math.min(1, Math.max(-1, keys + this.drag));
    const jump = this.jumpHeld || performance.now() < this.jumpPulseUntil;
    return { steer, jump, surge: this.surge };
  }
}

export interface GameEngineOptions {
  canvas: HTMLCanvasElement;
  trail: Trail;
  mode: Mode;
  seed?: number;
  audio: AudioEngine;
  controller: InputController;
  onHud?: (view: RunView) => void;
  onFinish?: (result: RunResult) => void;
}

export class GameEngine {
  readonly run: SkimRun;
  readonly controller: InputController;
  readonly trail: Trail;
  readonly mode: Mode;

  onHud: ((view: RunView) => void) | null = null;
  onFinish: ((result: RunResult) => void) | null = null;
  onEvent: ((event: RunEvent) => void) | null = null;

  private readonly scene: GameScene;
  private readonly audio: AudioEngine;
  private readonly canvas: HTMLCanvasElement;
  private raf = 0;
  private last = 0;
  private disposed = false;
  private paused = false;
  private racing = false;
  private auto = false;
  private finishSent = false;
  private finishTimer: number | null = null;
  private shakeFrames = 0;

  constructor(options: GameEngineOptions) {
    this.canvas = options.canvas;
    this.trail = options.trail;
    this.mode = options.mode;
    this.audio = options.audio;
    this.controller = options.controller;
    this.onHud = options.onHud ?? null;
    this.onFinish = options.onFinish ?? null;
    this.run = new SkimRun({ trail: options.trail, mode: options.mode, seed: options.seed });
    this.scene = new GameScene(options.canvas, options.trail, options.mode);
  }

  /** Start the render loop in its pre-start (countdown) state. */
  begin(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.resize();
    this.scene.sync(this.run, 0, []);
    this.scene.render();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Release the craft: the simulation starts now. */
  go(): void {
    if (this.racing || this.run.phase !== 'running') return;
    this.racing = true;
    this.audio.startAmbience();
    this.audio.startMusic(this.trail.mood);
    this.controller.reset();
  }

  isRacing(): boolean {
    return this.racing;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.controller.reset();
      this.audio.stopAmbience();
    } else if (this.racing && this.run.phase === 'running') {
      this.audio.startAmbience();
      this.controller.reset();
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** Dev/autopilot switch used by tests and the browser smoke hook. */
  setAuto(auto: boolean): void {
    this.auto = auto;
  }

  setKey(key: DebugKey, down: boolean): void {
    if (key === 'left') this.controller.setDirection('left', down);
    else if (key === 'right') this.controller.setDirection('right', down);
    else if (key === 'jump') {
      if (down) this.controller.pressJump();
      else this.controller.releaseJump();
    } else if (key === 'surge') this.controller.setSurge(down);
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width || this.canvas.clientWidth || window.innerWidth);
    const h = Math.round(rect.height || this.canvas.clientHeight || window.innerHeight);
    this.scene.resize(w, h);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;

    const active = this.racing && !this.paused && this.run.phase === 'running';
    if (active) {
      const input = this.auto ? autopilotInput(this.run) : this.controller.snapshot();
      const events = this.run.step(dt, input);
      this.scene.sync(this.run, dt, events);
      const base = Math.max(1, this.trail.baseSpeed);
      this.audio.setAmbience(
        Math.min(1, Math.max(0, (this.run.speed / base - 0.85) * 1.3)),
        this.run.surging,
      );
      this.handleEvents(events);
      this.checkFinish();
    } else {
      // Keep ambient animation alive (countdown, pause, result backdrop).
      this.scene.sync(this.run, this.paused ? 0 : dt, []);
      if (this.run.phase !== 'running') this.checkFinish();
    }

    if (this.paused) {
      // Draw the frozen frame once every few frames instead of every frame.
      this.shakeFrames = (this.shakeFrames + 1) % 4;
      if (this.shakeFrames === 0) this.scene.render();
    } else {
      this.scene.render();
    }

    if (this.onHud) this.onHud(this.run.view());
  };

  private handleEvents(events: RunEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'jump':
          this.audio.playSfx('jump');
          break;
        case 'land':
          this.audio.playSfx('land');
          break;
        case 'crystal':
          this.audio.playSfx('crystal', { pitch: 0.92 + Math.min(5, ev.mult) * 0.06 + (ev.chain % 5) * 0.015 });
          break;
        case 'wisp':
          this.audio.playSfx('wisp');
          break;
        case 'hoop':
          this.audio.playSfx('hoop', { tight: ev.tight, pitch: 0.95 + Math.min(4, ev.value / 40) * 0.04 });
          break;
        case 'near':
          this.audio.playSfx('near');
          break;
        case 'leap':
          this.audio.playSfx('leap');
          break;
        case 'tempo':
          this.audio.playSfx('tempo');
          break;
        case 'hit':
          this.audio.playSfx('hit');
          break;
        case 'wreck':
          this.audio.playSfx('wreck');
          this.audio.stopAmbience();
          break;
        case 'finish':
          this.audio.playSfx('finish');
          this.audio.stopAmbience();
          break;
        case 'surgeStart':
          this.audio.playSfx('surgeStart');
          break;
        case 'surgeEnd':
          this.audio.playSfx('surgeStop');
          break;
      }
      this.onEvent?.(ev);
    }
  }

  private checkFinish(): void {
    if (this.finishSent) return;
    if (this.run.phase === 'running') return;
    this.finishSent = true;
    const result = this.run.result();
    this.audio.stopAmbience();
    // A short beat lets the finish or wreck effects play before the result card.
    const delay = this.run.phase === 'finished' ? 650 : 700;
    this.finishTimer = window.setTimeout(() => {
      this.finishTimer = null;
      if (this.disposed) return;
      this.racing = false;
      this.audio.stopMusic();
      this.onFinish?.(result);
    }, delay);
  }

  getResult(): RunResult {
    return this.run.result();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.finishTimer !== null) window.clearTimeout(this.finishTimer);
    this.finishTimer = null;
    this.audio.stopAmbience();
    this.audio.stopMusic();
    this.scene.dispose();
    this.onHud = null;
    this.onFinish = null;
    this.onEvent = null;
    this.controller.reset();
  }
}
