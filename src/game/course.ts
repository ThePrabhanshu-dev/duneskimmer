// Deterministic course generation. Every row guarantees a hazard-free lane,
// every trail is reproducible from its seed, and endless mode streams rows.

import { Rng } from './rng';
import type { Actor, ActorKind, Mode, Trail } from './types';

export const SLOT_FRACS = [-0.72, -0.36, 0, 0.36, 0.72] as const;
export const SLOT_COUNT = 5;
export const PLAYER_EDGE_MARGIN = 0.7;
export const PLAYER_RADIUS = 0.5;
export const PLAYER_LONG = 0.45;

export const BOULDER = { radius: 0.95, ld: 0.85, h: 2.5 } as const;
export const BAR = { radius: 0.95, ld: 0.35, h: 1.05 } as const;
export const RIFT = { radius: 1.25, ld: 2.2, h: 0.72 } as const;
export const CHASM = { ld: 2.4, h: 0.78 } as const;
export const CRYSTAL = { radius: 0.95, ld: 1.25, y: 1.05 } as const;
export const WISP = { radius: 1.15, ld: 1.3, y: 1.2 } as const;
export const HOOP = { radius: 1.38, ld: 1.0, y: 1.55 } as const;

export const FIRST_ROW_D = 72;
export const END_CLEARANCE = 44;

export type Pattern =
  | 'boulders'
  | 'bars'
  | 'leapfrog'
  | 'rift'
  | 'chasm'
  | 'hoop'
  | 'wisp'
  | 'breather';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function usableHalfFor(width: number): number {
  return width - PLAYER_EDGE_MARGIN;
}

export function slotXFor(slot: number, width: number): number {
  const frac = SLOT_FRACS[slot];
  return (frac ?? 0) * usableHalfFor(width);
}

export function rowGapFor(baseSpeed: number): number {
  return Math.round(clamp(baseSpeed * 0.4, 11.5, 17) * 10) / 10;
}

/** Minimum distance between two full-width chasms for a trail's top speed. */
export function minChasmGapFor(trail: Trail, rowGap: number): number {
  return Math.max(rowGap * 3.1, trail.baseSpeed * 1.34 * 0.7 + 12);
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export class CourseBuilder {
  readonly trail: Trail;
  readonly mode: Mode;
  readonly rowGap: number;
  readonly usableHalf: number;
  readonly actors: Actor[] = [];
  totalCrystals = 0;

  private rng: Rng;
  private nextRowD = FIRST_ROW_D;
  private rowIndex = 0;
  private lineSlot = 2;
  private lastChasmD = -1e9;
  private lastHoopD = -1e9;
  private lastPattern: Pattern | null = null;
  private nextId = 0;

  constructor(trail: Trail, mode: Mode, seed: number) {
    this.trail = trail;
    this.mode = mode;
    this.rng = new Rng(seed);
    this.rowGap = rowGapFor(trail.baseSpeed);
    this.usableHalf = usableHalfFor(trail.width);
  }

  /** Generate every row whose start is at or before `upToD`. */
  ensure(upToD: number): void {
    const limit = this.mode === 'trail' ? this.trail.length - END_CLEARANCE : Infinity;
    while (this.nextRowD <= upToD && this.nextRowD <= limit) this.buildRow();
  }

  /** Build the complete finite course. */
  finish(): void {
    if (this.mode === 'trail') this.ensure(this.trail.length);
  }

  private sx(slot: number): number {
    return slotXFor(slot, this.trail.width);
  }

  private add(
    kind: ActorKind,
    d: number,
    x: number,
    y: number,
    radius: number,
    ld: number,
    h: number,
  ): Actor {
    const actor: Actor = { id: this.nextId++, kind, d, x, y, radius, ld, h, state: 'idle' };
    this.actors.push(actor);
    if (kind === 'crystal') this.totalCrystals++;
    return actor;
  }

  private dangerAt(d: number): number {
    if (this.mode === 'endless') return clamp(0.24 + 0.76 * Math.min(1, d / 9000), 0, 1);
    const base = this.trail.danger;
    const progress = clamp(d / this.trail.length, 0, 1);
    return clamp(base + 0.16 * (progress - 0.5), 0, 1);
  }

  private pickPattern(danger: number, canChasm: boolean, canHoop: boolean): Pattern {
    const repeatPenalty = 0.22;
    const entries: Array<[Pattern, number]> = [
      ['breather', this.rowIndex === 0 ? 50 : this.rowIndex % 9 === 8 ? 2.2 : Math.max(0.25, 0.9 - danger * 0.7)],
      ['boulders', (3.0 + danger) * (this.lastPattern === 'boulders' ? repeatPenalty : 1)],
      ['bars', 2.0 * (this.lastPattern === 'bars' ? repeatPenalty : 1)],
      ['leapfrog', (1.2 + danger * 0.7) * (this.lastPattern === 'leapfrog' ? repeatPenalty : 1)],
      ['rift', 1.5 * (this.lastPattern === 'rift' ? repeatPenalty : 1)],
      ['chasm', canChasm ? (0.8 + danger * 1.7) * (this.lastPattern === 'chasm' ? 0.4 : 1) : 0],
      ['hoop', canHoop ? 2.0 * (this.lastPattern === 'hoop' ? 0.3 : 1) : 0],
      ['wisp', 0.9 * (this.lastPattern === 'wisp' ? repeatPenalty : 1)],
    ];
    let total = 0;
    for (const [, weight] of entries) total += weight;
    let roll = this.rng.next() * total;
    for (const [pattern, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return pattern;
    }
    return 'breather';
  }

  /** Move the guiding crystal line by up to two slots, bouncing at the edges. */
  private stepLineSlot(): number {
    const roll = this.rng.next();
    let delta = roll < 0.33 ? -1 : roll < 0.64 ? 0 : 1;
    if (this.rng.chance(0.16)) delta = this.rng.chance(0.5) ? -2 : 2;
    let next = this.lineSlot + delta;
    if (next < 0) next = Math.min(SLOT_COUNT - 1, -next);
    if (next > SLOT_COUNT - 1) next = Math.max(0, 2 * (SLOT_COUNT - 1) - next);
    this.lineSlot = next;
    return next;
  }

  private addGroundCrystals(d: number, slot: number): void {
    const x = this.sx(slot);
    const offset = this.rowGap * 0.24;
    this.add('crystal', d - offset, x, CRYSTAL.y, CRYSTAL.radius, CRYSTAL.ld, 0);
    this.add('crystal', d + offset, x, CRYSTAL.y, CRYSTAL.radius, CRYSTAL.ld, 0);
  }

  private buildRow(): void {
    const rowStart = this.actors.length;
    const d = this.nextRowD;
    const gap = this.rowGap;
    const trail = this.trail;
    const danger = this.dangerAt(d);
    const sinceChasm = d - this.lastChasmD;
    const minChasmGap = minChasmGapFor(trail, gap);
    const canChasm =
      danger >= 0.14 &&
      this.rowIndex >= 3 &&
      sinceChasm >= minChasmGap &&
      (this.mode === 'endless' || d <= trail.length - 80);
    const canHoop = d - this.lastHoopD >= gap * 2.2;
    const pattern = this.pickPattern(danger, canChasm, canHoop);
    const allSlots = [0, 1, 2, 3, 4];

    switch (pattern) {
      case 'breather': {
        const slot = this.stepLineSlot();
        this.addGroundCrystals(d, slot);
        if (this.rowIndex > 0 && this.rng.chance(0.22)) {
          this.add('wisp', d, this.sx(slot), WISP.y, WISP.radius, WISP.ld, 0);
        }
        break;
      }
      case 'boulders': {
        const safe = this.rng.int(0, SLOT_COUNT - 1);
        let count = 1;
        if (this.rng.chance(0.35 + danger * 0.45)) count++;
        if (danger > 0.5 && this.rng.chance(danger * 0.55)) count++;
        count = Math.min(3, count);
        const slots = shuffle(
          this.rng,
          allSlots.filter((slot) => slot !== safe),
        ).slice(0, count);
        for (const slot of slots) {
          this.add(
            'boulder',
            d + this.rng.range(-1.1, 1.1),
            this.sx(slot),
            0,
            BOULDER.radius,
            BOULDER.ld,
            BOULDER.h,
          );
        }
        const line = this.stepLineSlot();
        if (!slots.includes(line)) this.addGroundCrystals(d, line);
        break;
      }
      case 'bars': {
        const safe = this.rng.int(0, SLOT_COUNT - 1);
        const count = 1 + (this.rng.chance(0.3 + danger * 0.4) ? 1 : 0);
        const slots = shuffle(
          this.rng,
          allSlots.filter((slot) => slot !== safe),
        ).slice(0, count);
        for (const slot of slots) {
          this.add(
            'bar',
            d + this.rng.range(-0.8, 0.8),
            this.sx(slot),
            0,
            BAR.radius,
            BAR.ld,
            BAR.h,
          );
        }
        const line = this.stepLineSlot();
        if (!slots.includes(line)) this.addGroundCrystals(d, line);
        break;
      }
      case 'leapfrog': {
        const arcSlot = this.rng.int(0, SLOT_COUNT - 1);
        const barSlots = [arcSlot];
        if (this.rng.chance(0.45 + danger * 0.25)) {
          const others = allSlots.filter((slot) => slot !== arcSlot);
          barSlots.push(others[this.rng.int(0, others.length - 1)]!);
        }
        for (const slot of barSlots) {
          this.add('bar', d, this.sx(slot), 0, BAR.radius, BAR.ld, BAR.h);
        }
        const xs = this.sx(arcSlot);
        for (const off of [-4.6, -2.3, 0, 2.3, 4.6]) {
          const y = CRYSTAL.y + 1.3 * (1 - (off / 7.2) ** 2);
          this.add('crystal', d + off, xs, y, CRYSTAL.radius, CRYSTAL.ld, 0);
        }
        const line = this.stepLineSlot();
        if (!barSlots.includes(line)) this.addGroundCrystals(d, line);
        break;
      }
      case 'rift': {
        const slot = this.rng.int(0, SLOT_COUNT - 1);
        this.add('rift', d, this.sx(slot), 0, RIFT.radius, RIFT.ld, RIFT.h);
        const xs = this.sx(slot);
        for (const off of [-5.4, -2.7, 0, 2.7, 5.4]) {
          const y = CRYSTAL.y + 1.25 * (1 - (off / 7.4) ** 2);
          this.add('crystal', d + off, xs, y, CRYSTAL.radius, CRYSTAL.ld, 0);
        }
        break;
      }
      case 'chasm': {
        this.add('chasm', d, 0, 0, this.usableHalf + 1.2, CHASM.ld, CHASM.h);
        this.lastChasmD = d;
        for (const off of [-8.5, -5.1, -1.7, 1.7, 5.1, 8.5]) {
          const y = CRYSTAL.y + 1.35 * (1 - (off / 11) ** 2);
          this.add('crystal', d + off, 0, y, CRYSTAL.radius + 0.25, CRYSTAL.ld, 0);
        }
        break;
      }
      case 'hoop': {
        const slot = this.stepLineSlot();
        this.add('hoop', d, this.sx(slot), HOOP.y, HOOP.radius, HOOP.ld, 0);
        this.lastHoopD = d;
        if (this.rng.chance(0.35 + danger * 0.4)) {
          const others = allSlots.filter((s) => s !== slot);
          const other = others[this.rng.int(0, others.length - 1)]!;
          this.add(
            'boulder',
            d,
            this.sx(other),
            0,
            BOULDER.radius,
            BOULDER.ld,
            BOULDER.h,
          );
        }
        this.addGroundCrystals(d, slot);
        break;
      }
      case 'wisp': {
        const slot = this.stepLineSlot();
        this.add('wisp', d, this.sx(slot), WISP.y, WISP.radius, WISP.ld, 0);
        const others = allSlots.filter((s) => s !== slot);
        const other = others[this.rng.int(0, others.length - 1)]!;
        this.add(
          'boulder',
          d,
          this.sx(other),
          0,
          BOULDER.radius,
          BOULDER.ld,
          BOULDER.h,
        );
        break;
      }
    }

    // Chasm arcs reach 8.5 units ahead, so rows can overlap by a few units.
    // Merge this row's actors into the list in place, keeping it sorted by distance.
    if (this.actors.length - rowStart > 1) {
      const added = this.actors.splice(rowStart);
      added.sort((a, b) => a.d - b.d || a.id - b.id);
      for (const actor of added) {
        let lo = 0;
        let hi = this.actors.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (this.actors[mid]!.d <= actor.d) lo = mid + 1;
          else hi = mid;
        }
        this.actors.splice(lo, 0, actor);
      }
    }

    this.rowIndex++;
    this.lastPattern = pattern;
    this.nextRowD += gap;
  }
}

export interface GeneratedCourse {
  actors: Actor[];
  totalCrystals: number;
  rowGap: number;
}

export function generateCourse(trail: Trail, seed: number = trail.seed): GeneratedCourse {
  const builder = new CourseBuilder(trail, 'trail', seed);
  builder.finish();
  return { actors: builder.actors, totalCrystals: builder.totalCrystals, rowGap: builder.rowGap };
}
