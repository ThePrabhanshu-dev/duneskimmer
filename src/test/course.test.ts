import { describe, expect, it } from 'vitest';
import {
  BOULDER,
  CourseBuilder,
  FIRST_ROW_D,
  PLAYER_RADIUS,
  SLOT_FRACS,
  generateCourse,
  minChasmGapFor,
  rowGapFor,
  slotXFor,
  usableHalfFor,
} from '../game/course';
import { ENDLESS_TRAIL, TRAILS } from '../game/levels';
import type { Actor, Trail } from '../game/types';

const HAZARD_KINDS = new Set(['boulder', 'bar', 'rift', 'chasm']);

function blockedSlots(trail: Trail, actors: Actor[], rowD: number, rowGap: number): number {
  const usable = usableHalfFor(trail.width);
  let blocked = 0;
  for (const frac of SLOT_FRACS) {
    const x = frac * usable;
    const hit = actors.some((a) => {
      if (a.kind !== 'boulder' && a.kind !== 'bar' && a.kind !== 'rift') return false;
      if (Math.abs(a.d - rowD) > rowGap * 0.45) return false;
      return Math.abs(a.x - x) < a.radius + PLAYER_RADIUS;
    });
    if (hit) blocked++;
  }
  return blocked;
}

describe('course generation', () => {
  it('is deterministic for a given trail and seed', () => {
    for (const trail of TRAILS) {
      const a = generateCourse(trail);
      const b = generateCourse(trail);
      expect(a.actors.length).toBe(b.actors.length);
      expect(a.totalCrystals).toBe(b.totalCrystals);
      expect(a.actors.map((x) => [x.id, x.kind, x.d, x.x, x.y, x.radius, x.ld, x.h])).toEqual(
        b.actors.map((x) => [x.id, x.kind, x.d, x.x, x.y, x.radius, x.ld, x.h]),
      );
    }
  });

  it('changes when the seed changes', () => {
    const a = generateCourse(TRAILS[0]!);
    const b = generateCourse(TRAILS[0]!, 12345);
    const signature = (actors: Actor[]) =>
      actors.slice(0, 40).map((x) => `${x.kind}:${x.d}:${x.x.toFixed(2)}`).join('|');
    expect(signature(a.actors)).not.toBe(signature(b.actors));
  });

  it('keeps every actor sorted by distance along the trail', () => {
    for (const trail of TRAILS) {
      const { actors } = generateCourse(trail);
      for (let i = 1; i < actors.length; i++) {
        expect(actors[i]!.d).toBeGreaterThanOrEqual(actors[i - 1]!.d);
      }
    }
  });

  it('leaves at least one hazard-free slot in every row of every trail', () => {
    for (const trail of TRAILS) {
      const { actors, rowGap } = generateCourse(trail);
      const rows = Math.floor((trail.length - 44 - FIRST_ROW_D) / rowGap) + 1;
      let chasms = 0;
      for (let k = 0; k < rows; k++) {
        const rowD = FIRST_ROW_D + k * rowGap;
        const blocked = blockedSlots(trail, actors, rowD, rowGap);
        expect(blocked, `${trail.name} row ${k} at d=${rowD}`).toBeLessThanOrEqual(4);
      }
      for (const actor of actors) {
        if (actor.kind === 'chasm') chasms++;
        if (HAZARD_KINDS.has(actor.kind) && actor.kind !== 'chasm') {
          expect(Math.abs(actor.x) + actor.radius).toBeLessThanOrEqual(usableHalfFor(trail.width) + 1.2);
        }
        if (actor.kind === 'crystal') {
          expect(Math.abs(actor.x)).toBeLessThanOrEqual(usableHalfFor(trail.width) + 0.9);
        }
      }
      expect(chasms, `${trail.name} has no chasm rows`).toBeGreaterThan(0);
    }
  });

  it('spaces full-width chasms for the top speed of each trail', () => {
    for (const trail of TRAILS) {
      const { actors, rowGap } = generateCourse(trail);
      const chasms = actors.filter((a) => a.kind === 'chasm');
      const minimum = minChasmGapFor(trail, rowGap);
      for (let i = 1; i < chasms.length; i++) {
        expect(chasms[i]!.d - chasms[i - 1]!.d).toBeGreaterThanOrEqual(minimum - 1e-6);
      }
      for (const chasm of chasms) {
        expect(chasm.radius).toBeGreaterThanOrEqual(usableHalfFor(trail.width));
      }
    }
  });

  it('keeps a clear run-in and run-out around each finite trail', () => {
    for (const trail of TRAILS) {
      const { actors } = generateCourse(trail);
      for (const actor of actors) {
        expect(actor.d).toBeGreaterThan(20);
        expect(actor.d).toBeLessThanOrEqual(trail.length - 44 + 10);
      }
      // No boulder in the first row zone so the launch feels calm.
      expect(actors.some((a) => a.d < FIRST_ROW_D - 6 && HAZARD_KINDS.has(a.kind))).toBe(false);
    }
  });

  it('gives each trail plenty of sunstones and a mix of obstacles', () => {
    for (const trail of TRAILS) {
      const { actors, totalCrystals } = generateCourse(trail);
      expect(totalCrystals).toBeGreaterThan(80);
      const kinds = new Set(actors.map((a) => a.kind));
      expect(kinds.has('crystal')).toBe(true);
      expect(kinds.has('boulder')).toBe(true);
      expect(kinds.has('hoop')).toBe(true);
      expect(kinds.has('chasm')).toBe(true);
      expect(kinds.has('bar') || kinds.has('rift')).toBe(true);
    }
  });

  it('streams endless rows lazily and keeps the layout fair', () => {
    const builder = new CourseBuilder(ENDLESS_TRAIL, 'endless', 4242);
    expect(builder.actors.length).toBe(0);
    builder.ensure(600);
    const early = builder.actors.length;
    expect(early).toBeGreaterThan(40);
    builder.ensure(4000);
    const grown = builder.actors.length;
    expect(grown).toBeGreaterThan(early * 4);
    const gap = rowGapFor(ENDLESS_TRAIL.baseSpeed);
    for (let k = 0; k < 200; k++) {
      const rowD = FIRST_ROW_D + k * gap;
      expect(blockedSlots(ENDLESS_TRAIL, builder.actors, rowD, gap)).toBeLessThanOrEqual(4);
    }
    // Chasm spacing also holds in the streamed section.
    const chasms = builder.actors.filter((a) => a.kind === 'chasm');
    expect(chasms.length).toBeGreaterThan(3);
    for (let i = 1; i < chasms.length; i++) {
      expect(chasms[i]!.d - chasms[i - 1]!.d).toBeGreaterThanOrEqual(
        minChasmGapFor(ENDLESS_TRAIL, gap) - 1e-6,
      );
    }
    // Deterministic for the same seed.
    const again = new CourseBuilder(ENDLESS_TRAIL, 'endless', 4242);
    again.ensure(4000);
    expect(again.actors.map((a) => `${a.kind}:${a.d}:${a.x}`)).toEqual(
      builder.actors.map((a) => `${a.kind}:${a.d}:${a.x}`),
    );
  });

  it('anchors slots inside the usable trail width', () => {
    const usable = usableHalfFor(6.4);
    expect(slotXFor(0, 6.4)).toBeLessThan(0);
    expect(slotXFor(2, 6.4)).toBe(0);
    expect(slotXFor(4, 6.4)).toBeGreaterThan(0);
    for (let slot = 0; slot < 5; slot++) {
      expect(Math.abs(slotXFor(slot, 6.4))).toBeLessThan(usable);
    }
    expect(BOULDER.radius + PLAYER_RADIUS).toBeGreaterThan(0);
  });
});
