// The deterministic simulation of one run. No DOM, no Three.js, no timers:
// the same inputs always produce the same run, which keeps tests and replays honest.

import {
  CourseBuilder,
  PLAYER_LONG,
  PLAYER_RADIUS,
  clamp,
  usableHalfFor,
} from './course';
import type {
  Actor,
  Mode,
  Phase,
  Rank,
  RunEvent,
  RunInput,
  RunResult,
  RunView,
  Trail,
} from './types';

export const MAX_SAILS = 3;
export const CRAFT_CENTER = 0.55;
export const JUMP_V = 10.4;
export const GRAVITY = 32;

export const GALE_MAX = 100;
export const GALE_START = 35;
export const GALE_DRAIN = 26;
export const SURGE_FACTOR = 1.34;

export const INVULN_TIME = 1.5;
export const STUMBLE_TIME = 0.8;
export const STUMBLE_FACTOR = 0.74;
export const LAUNCH_TIME = 1.1;

export const CRYSTAL_SCORE = 50;
export const WISP_SCORE = 20;
export const HOOP_SCORE = 25;
export const HOOP_TIGHT_BONUS = 15;
export const NEAR_SCORE = 15;
export const LEAP_SCORE = 10;
export const CHAIN_STEP = 5;
export const MAX_MULTIPLIER = 5;

export const GALE_ON_HOOP = 22;
export const GALE_ON_NEAR = 16;
export const GALE_ON_LEAP = 10;
export const GALE_ON_WISP = 40;

export const NEAR_MARGIN = 1.0;
export const HOOP_TIGHT = 0.6;
export const CRYSTAL_V_TOL = 1.05;
export const WISP_V_TOL = 1.5;

export const BONUS_CLEAR = 500;
export const BONUS_SAIL = 250;
export const BONUS_NO_HIT = 600;
export const S_RANK_CRYSTAL_RATIO = 0.75;

export const MAX_DT = 0.1;
export const SUBSTEP = 1 / 120;

export interface RunSetup {
  trail: Trail;
  mode: Mode;
  seed?: number;
  /** Injected course for deterministic tests. */
  course?: { actors: Actor[]; length: number };
}

const NO_INPUT: RunInput = { steer: 0, jump: false, surge: false };

export class SkimRun {
  readonly trail: Trail;
  readonly mode: Mode;
  readonly length: number;
  readonly usableHalf: number;
  readonly steerMax: number;
  readonly totalCrystals: number;

  actors: Actor[];
  phase: Phase = 'running';

  // Craft state
  s = 0;
  px = 0;
  y = 0;
  vy = 0;
  vx = 0;
  speed = 0;
  grounded = true;
  steer = 0;

  // Meta state
  gale = GALE_START;
  surging = false;
  sails = MAX_SAILS;
  score = 0;
  baseScore = 0;
  bonus = 0;
  bonusClear = 0;
  bonusSails = 0;
  bonusNoHit = 0;
  rank: Rank | null = null;
  chain = 0;
  multiplier = 1;
  bestMult = 1;
  crystals = 0;
  hoops = 0;
  nearMisses = 0;
  hits = 0;
  invuln = 0;
  stumble = 0;
  time = 0;

  private readonly builder: CourseBuilder | null;
  private readonly events: RunEvent[] = [];
  private cursor = 0;
  private prevJump = false;
  private readonly baseSpeed: number;
  private readonly ramp: number;

  constructor(setup: RunSetup) {
    this.trail = setup.trail;
    this.mode = setup.mode;
    this.baseSpeed = setup.trail.baseSpeed;
    this.ramp = setup.mode === 'trail' ? setup.trail.ramp : 0;
    this.usableHalf = usableHalfFor(setup.trail.width);
    this.steerMax = 16.5 * clamp(this.usableHalf / 6.6, 0.85, 1.12);

    if (setup.course) {
      this.length = setup.course.length;
      this.actors = setup.course.actors.map((actor) => ({ ...actor, state: 'idle' }));
      this.totalCrystals = this.actors.filter((actor) => actor.kind === 'crystal').length;
      this.builder = null;
    } else if (setup.mode === 'trail') {
      this.length = setup.trail.length;
      const seed = setup.seed ?? setup.trail.seed;
      const builder = new CourseBuilder(setup.trail, 'trail', seed);
      builder.finish();
      this.builder = builder;
      this.actors = builder.actors;
      this.totalCrystals = builder.totalCrystals;
    } else {
      this.length = 0;
      const seed = setup.seed ?? setup.trail.seed;
      const builder = new CourseBuilder(setup.trail, 'endless', seed);
      builder.ensure(420);
      this.builder = builder;
      this.actors = builder.actors;
      this.totalCrystals = 0;
    }
  }

  // ------------------------------------------------------------------ events

  private emit(event: RunEvent): void {
    this.events.push(event);
  }

  drainEvents(): RunEvent[] {
    if (this.events.length === 0) return [];
    return this.events.splice(0, this.events.length);
  }

  // ------------------------------------------------------------------ helpers

  progress(): number {
    if (this.mode !== 'trail' || this.length <= 0) return 0;
    return clamp(this.s / this.length, 0, 1);
  }

  crystalRatio(): number {
    if (this.totalCrystals <= 0) return 0;
    return clamp(this.crystals / this.totalCrystals, 0, 1);
  }

  addGale(amount: number): void {
    this.gale = clamp(this.gale + amount, 0, GALE_MAX);
  }

  private registerChain(): void {
    this.chain += 1;
    const next = Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.chain / CHAIN_STEP));
    if (next > this.multiplier) {
      this.multiplier = next;
      this.bestMult = Math.max(this.bestMult, next);
      this.emit({ type: 'tempo', mult: next });
    }
  }

  private addScore(value: number): number {
    this.score += value;
    return value;
  }

  view(): RunView {
    return {
      phase: this.phase,
      mode: this.mode,
      trailId: this.trail.id,
      length: this.length,
      s: this.s,
      progress: this.progress(),
      px: this.px,
      y: this.y,
      vy: this.vy,
      vx: this.vx,
      speed: this.speed,
      grounded: this.grounded,
      gale: this.gale,
      surging: this.surging,
      sails: this.sails,
      score: this.score,
      chain: this.chain,
      multiplier: this.multiplier,
      crystals: this.crystals,
      totalCrystals: this.totalCrystals,
      hoops: this.hoops,
      nearMisses: this.nearMisses,
      hits: this.hits,
      bestMult: this.bestMult,
      invuln: this.invuln,
      stumble: this.stumble,
      time: this.time,
      steer: this.steer,
    };
  }

  result(): RunResult {
    const completed = this.phase === 'finished';
    return {
      mode: this.mode,
      trailId: this.trail.id,
      completed,
      rank: completed ? this.rank : null,
      score: this.score,
      baseScore: this.baseScore,
      bonus: this.bonus,
      bonusClear: this.bonusClear,
      bonusSails: this.bonusSails,
      bonusNoHit: this.bonusNoHit,
      sails: this.sails,
      crystals: this.crystals,
      totalCrystals: this.totalCrystals,
      crystalPct: this.crystalRatio(),
      hoops: this.hoops,
      nearMisses: this.nearMisses,
      hits: this.hits,
      bestMult: this.bestMult,
      time: this.time,
      distance: this.mode === 'trail' ? Math.min(this.s, this.length) : this.s,
    };
  }

  // -------------------------------------------------------------------- step

  step(dt: number, input: RunInput = NO_INPUT): RunEvent[] {
    if (this.phase !== 'running' || !(dt > 0)) return [];
    const clamped = Math.min(dt, MAX_DT);
    const steps = Math.min(12, Math.max(1, Math.ceil(clamped / SUBSTEP)));
    const sub = clamped / steps;
    for (let i = 0; i < steps && this.phase === 'running'; i++) {
      this.substep(sub, input);
    }
    return this.drainEvents();
  }

  private substep(dt: number, input: RunInput): void {
    this.time += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.stumble > 0) this.stumble = Math.max(0, this.stumble - dt);

    // Steering: smooth glide with a little less authority in the air.
    const steer = clamp(input.steer, -1, 1);
    this.steer = steer;
    const targetVx = steer * this.steerMax * (this.grounded ? 1 : 0.86);
    this.vx += (targetVx - this.vx) * Math.min(1, dt * 13);
    this.px += this.vx * dt;
    if (this.px > this.usableHalf) {
      this.px = this.usableHalf;
      if (this.vx > 0) this.vx = 0;
    } else if (this.px < -this.usableHalf) {
      this.px = -this.usableHalf;
      if (this.vx < 0) this.vx = 0;
    }

    // Jump: fresh press only, only from the ground.
    if (input.jump && !this.prevJump && this.grounded) {
      this.vy = JUMP_V;
      this.grounded = false;
      this.emit({ type: 'jump' });
    }
    this.prevJump = input.jump;
    if (!this.grounded) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.grounded = true;
        this.emit({ type: 'land' });
      }
    }

    // Gale surge.
    if (input.surge && this.gale > 0) {
      if (!this.surging) {
        this.surging = true;
        this.emit({ type: 'surgeStart' });
      }
      this.gale = Math.max(0, this.gale - GALE_DRAIN * dt);
      if (this.gale <= 0) {
        this.gale = 0;
        this.surging = false;
        this.emit({ type: 'surgeEnd' });
      }
    } else if (this.surging) {
      this.surging = false;
      this.emit({ type: 'surgeEnd' });
    }

    // Forward speed: launch, trail ramp, endless ramp, stumble and surge.
    const progress = this.mode === 'trail' ? Math.min(1, this.s / this.length) : Math.min(1, this.s / 9000);
    const endlessRamp = this.mode === 'endless' ? 1 + 0.28 * Math.min(1, this.s / 9000) : 1;
    const cruise = this.baseSpeed * (1 + this.ramp * progress) * endlessRamp;
    const launchT = Math.min(1, this.time / LAUNCH_TIME);
    const launch = launchT * launchT * (3 - 2 * launchT);
    const target =
      cruise *
      launch *
      (this.stumble > 0 ? STUMBLE_FACTOR : 1) *
      (this.surging ? SURGE_FACTOR : 1);
    this.speed += (target - this.speed) * Math.min(1, dt * 4.5);
    if (this.speed < 0) this.speed = 0;
    this.s += this.speed * dt;

    if (this.builder && this.mode === 'endless') {
      this.builder.ensure(this.s + 360);
    }

    this.processActors();
    if (this.phase !== 'running') return;

    if (this.mode === 'trail' && this.s >= this.length) {
      this.finishRun();
    }
  }

  // ----------------------------------------------------------------- actors

  private processActors(): void {
    const s = this.s;
    const px = this.px;

    while (
      this.cursor < this.actors.length &&
      this.actors[this.cursor]!.d + this.actors[this.cursor]!.ld + 0.9 < s - 1
    ) {
      this.cursor++;
    }

    for (let i = this.cursor; i < this.actors.length; i++) {
      const a = this.actors[i]!;
      if (a.d - a.ld - 0.9 > s) break;
      if (a.state !== 'idle') continue;
      const inLong = Math.abs(s - a.d) <= a.ld + PLAYER_LONG;
      const dx = Math.abs(px - a.x);

      switch (a.kind) {
        case 'crystal': {
          if (
            inLong &&
            dx <= a.radius &&
            Math.abs(this.y + CRAFT_CENTER - a.y) <= CRYSTAL_V_TOL
          ) {
            a.state = 'taken';
            this.crystals++;
            const mult = this.multiplier;
            const value = this.addScore(CRYSTAL_SCORE * mult);
            this.registerChain();
            this.emit({ type: 'crystal', d: a.d, x: a.x, y: a.y, value, mult, chain: this.chain });
          }
          break;
        }
        case 'wisp': {
          if (
            inLong &&
            dx <= a.radius &&
            Math.abs(this.y + CRAFT_CENTER - a.y) <= WISP_V_TOL
          ) {
            a.state = 'taken';
            const mult = this.multiplier;
            const value = this.addScore(WISP_SCORE * mult);
            this.addGale(GALE_ON_WISP);
            this.registerChain();
            this.emit({ type: 'wisp', d: a.d, x: a.x, y: a.y, value });
          }
          break;
        }
        case 'hoop': {
          if (inLong && dx <= a.radius) {
            a.state = 'taken';
            const tight = dx <= HOOP_TIGHT;
            const mult = this.multiplier;
            const value = this.addScore((HOOP_SCORE + (tight ? HOOP_TIGHT_BONUS : 0)) * mult);
            this.hoops++;
            this.addGale(GALE_ON_HOOP);
            this.emit({ type: 'hoop', d: a.d, x: a.x, y: a.y, value, tight });
            this.registerChain();
          }
          break;
        }
        case 'boulder':
        case 'bar':
        case 'rift':
        case 'chasm': {
          if (inLong && dx <= a.radius + PLAYER_RADIUS) {
            if (this.y >= a.h) {
              a.state = 'leapt';
              const mult = this.multiplier;
              const value = this.addScore(LEAP_SCORE * mult);
              this.addGale(GALE_ON_LEAP);
              this.emit({ type: 'leap', d: a.d, x: a.x, y: 0, value, kind: a.kind });
            } else if (this.invuln <= 0) {
              a.state = 'hit';
              this.takeHit(a);
              if (this.phase !== 'running') return;
            }
          }
          break;
        }
      }
    }

    // Anything the craft has fully passed without touching: near miss or miss.
    for (let i = this.cursor; i < this.actors.length; i++) {
      const a = this.actors[i]!;
      if (a.d - a.ld - 0.9 > s) break;
      if (a.state !== 'idle') continue;
      if (s <= a.d + a.ld + 0.6) continue;
      if (a.kind === 'boulder' || a.kind === 'bar') {
        const clearance = Math.abs(px - a.x) - (a.radius + PLAYER_RADIUS);
        if (clearance > 0 && clearance <= NEAR_MARGIN) {
          a.state = 'near';
          this.nearMisses++;
          const value = this.addScore(NEAR_SCORE * this.multiplier);
          this.addGale(GALE_ON_NEAR);
          this.emit({ type: 'near', d: a.d, x: a.x, y: 0, value, kind: a.kind });
          continue;
        }
      }
      a.state = 'missed';
    }
  }

  private takeHit(a: Actor): void {
    this.sails = Math.max(0, this.sails - 1);
    this.hits++;
    this.chain = 0;
    this.multiplier = 1;
    this.gale = Math.floor(this.gale * 0.5);
    this.invuln = INVULN_TIME;
    this.stumble = STUMBLE_TIME;
    if (this.surging) {
      this.surging = false;
      this.emit({ type: 'surgeEnd' });
    }
    this.emit({ type: 'hit', d: a.d, x: a.x, y: 0, kind: a.kind, sails: this.sails });
    if (this.sails <= 0) {
      this.phase = 'wrecked';
      this.rank = null;
      this.baseScore = this.score;
      this.bonus = 0;
      this.bonusClear = 0;
      this.bonusSails = 0;
      this.bonusNoHit = 0;
      this.emit({ type: 'wreck' });
    }
  }

  private finishRun(): void {
    this.s = this.length;
    this.phase = 'finished';
    this.baseScore = this.score;
    this.bonusClear = BONUS_CLEAR;
    this.bonusSails = this.sails * BONUS_SAIL;
    this.bonusNoHit = this.hits === 0 ? BONUS_NO_HIT : 0;
    this.bonus = this.bonusClear + this.bonusSails + this.bonusNoHit;
    this.score += this.bonus;
    this.rank = this.computeRank();
    this.surging = false;
    this.emit({ type: 'finish', rank: this.rank, bonus: this.bonus });
  }

  private computeRank(): Rank {
    if (this.hits === 0 && this.crystalRatio() >= S_RANK_CRYSTAL_RATIO) return 'S';
    if (this.hits <= 1) return 'A';
    return 'B';
  }
}
