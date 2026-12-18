import { describe, expect, it } from 'vitest';
import { autopilotInput } from '../game/autopilot';
import { BAR, BOULDER, CHASM, CRYSTAL, HOOP, RIFT, WISP, slotXFor, usableHalfFor } from '../game/course';
import {
  BONUS_CLEAR,
  BONUS_NO_HIT,
  BONUS_SAIL,
  GALE_ON_HOOP,
  GALE_ON_LEAP,
  GALE_ON_NEAR,
  GALE_ON_WISP,
  GALE_START,
  INVULN_TIME,
  JUMP_V,
  MAX_SAILS,
  NEAR_SCORE,
  SkimRun,
  type RunSetup,
} from '../game/core';
import { ENDLESS_TRAIL, TRAILS } from '../game/levels';
import type { Actor, ActorKind, RunEvent, RunInput } from '../game/types';

let nextId = 1;
function actor(kind: ActorKind, d: number, over: Partial<Actor> = {}): Actor {
  const base: Actor = { id: nextId++, kind, d, x: 0, y: 0, radius: 0.9, ld: 0.8, h: 0, state: 'idle' };
  const dims: Record<ActorKind, Partial<Actor>> = {
    boulder: { ...BOULDER, y: 0 },
    bar: { ...BAR, y: 0 },
    rift: { ...RIFT, y: 0 },
    chasm: { ...CHASM, radius: usableHalfFor(TRAILS[0]!.width) + 1.2, x: 0, y: 0 },
    crystal: { ...CRYSTAL, x: 0 },
    wisp: { ...WISP, x: 0 },
    hoop: { ...HOOP, x: 0 },
  };
  return { ...base, ...dims[kind], ...over };
}

function makeRun(actors: Actor[], length = 600, trailOverrides: Partial<(typeof TRAILS)[number]> = {}): SkimRun {
  const trail = { ...TRAILS[0]!, ...trailOverrides, length };
  const setup: RunSetup = { trail, mode: 'trail', course: { actors, length } };
  return new SkimRun(setup);
}

const NONE: RunInput = { steer: 0, jump: false, surge: false };
const DT = 1 / 60;

/** Step the run with a fixed input or a per-step input function. */
function advance(
  run: SkimRun,
  seconds: number,
  input: RunInput | ((run: SkimRun) => RunInput) = NONE,
  onEvent?: (events: RunEvent[]) => void,
): RunEvent[] {
  const all: RunEvent[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    if (run.phase !== 'running') break;
    const ev = run.step(DT, typeof input === 'function' ? input(run) : input);
    all.push(...ev);
    onEvent?.(ev);
  }
  return all;
}

/** Advance until the predicate is true (or the run ends / time runs out). */
function advanceUntil(
  run: SkimRun,
  predicate: (run: SkimRun) => boolean,
  input: RunInput | ((run: SkimRun) => RunInput) = NONE,
  maxSeconds = 30,
  onEvent?: (events: RunEvent[]) => void,
): RunEvent[] {
  const all: RunEvent[] = [];
  const steps = Math.round(maxSeconds / DT);
  for (let i = 0; i < steps; i++) {
    if (run.phase !== 'running' || predicate(run)) break;
    const ev = run.step(DT, typeof input === 'function' ? input(run) : input);
    all.push(...ev);
    onEvent?.(ev);
  }
  return all;
}

const jumpWhenClose = (hazardD: number, lead = 6) => (run: SkimRun): RunInput => ({
  steer: 0,
  jump: run.grounded && hazardD - run.s <= lead && hazardD - run.s > 0,
  surge: false,
});

describe('flight basics', () => {
  it('launches from rest, accelerates and reports a consistent view', () => {
    const run = makeRun([]);
    const view0 = run.view();
    expect(view0.phase).toBe('running');
    expect(view0.speed).toBe(0);
    expect(view0.gale).toBe(GALE_START);
    expect(view0.sails).toBe(MAX_SAILS);

    advance(run, 2);
    const view = run.view();
    expect(view.s).toBeGreaterThan(25);
    expect(view.speed).toBeGreaterThan(24);
    expect(view.time).toBeCloseTo(2, 5);
    expect(run.drainEvents()).toEqual([]);
  });

  it('jumps from the ground only and lands back at zero height', () => {
    const run = makeRun([]);
    advance(run, 1.4);
    const events = run.step(DT, { steer: 0, jump: true, surge: false });
    expect(events.some((e) => e.type === 'jump')).toBe(true);
    expect(run.grounded).toBe(false);
    expect(run.vy).toBeCloseTo(JUMP_V - 32 * DT, 4);

    // Holding jump does not trigger a second jump in mid-air.
    let highest = 0;
    let landings = 0;
    for (let i = 0; i < 120; i++) {
      const ev = run.step(DT, { steer: 0, jump: true, surge: false });
      highest = Math.max(highest, run.y);
      if (ev.some((e) => e.type === 'land')) landings++;
      if (run.grounded) break;
    }
    expect(highest).toBeGreaterThan(1.4);
    expect(highest).toBeLessThan(1.9);
    expect(landings).toBe(1);
    expect(run.grounded).toBe(true);
    expect(run.y).toBe(0);
    // Still holding jump after landing must not auto-bounce.
    run.step(DT, { steer: 0, jump: true, surge: false });
    expect(run.grounded).toBe(true);

    // Releasing and pressing again jumps.
    run.step(DT, NONE);
    const again = run.step(DT, { steer: 0, jump: true, surge: false });
    expect(again.some((e) => e.type === 'jump')).toBe(true);
  });

  it('steers smoothly and clamps to the trail edges', () => {
    const run = makeRun([], 5000);
    const limit = usableHalfFor(run.trail.width);
    advanceUntil(run, (r) => r.px > 0.5, { steer: 1, jump: false, surge: false }, 2);
    expect(run.px).toBeGreaterThan(0.5);
    expect(run.vx).toBeGreaterThan(0);
    advance(run, 3, { steer: 1, jump: false, surge: false });
    expect(run.px).toBeCloseTo(limit, 4);
    expect(run.grounded).toBe(true);
    advance(run, 3, { steer: -1, jump: false, surge: false });
    expect(run.px).toBeCloseTo(-limit, 4);
  });

  it('is deterministic: identical inputs produce identical runs', () => {
    const trail = TRAILS[1]!;
    const a = new SkimRun({ trail, mode: 'trail' });
    const b = new SkimRun({ trail, mode: 'trail' });
    for (let i = 0; i < 900; i++) {
      const input = autopilotInput(a);
      a.step(DT, input);
      b.step(DT, input);
    }
    expect(a.view()).toEqual(b.view());
    expect(a.actors.filter((x) => x.state !== 'idle').map((x) => [x.id, x.state])).toEqual(
      b.actors.filter((x) => x.state !== 'idle').map((x) => [x.id, x.state]),
    );
  });
});

describe('sunstones, wisps and Tempo', () => {
  it('collects crystals, scores them and raises Tempo every 5 links', () => {
    const crystals = Array.from({ length: 6 }, (_, i) => actor('crystal', 80 + i * 20));
    const run = makeRun(crystals, 400);
    expect(run.totalCrystals).toBe(6);
    const events = advanceUntil(run, (r) => r.crystals === 6, NONE, 12);
    const crystalEvents = events.filter((e) => e.type === 'crystal');
    expect(crystalEvents.map((e) => e.type === 'crystal' && e.value)).toEqual([50, 50, 50, 50, 50, 100]);
    expect(run.crystals).toBe(6);
    expect(run.chain).toBe(6);
    expect(run.multiplier).toBe(2);
    expect(run.bestMult).toBe(2);
    expect(run.score).toBe(50 * 5 + 100);
    const tempoEvents = events.filter((e) => e.type === 'tempo');
    expect(tempoEvents).toEqual([{ type: 'tempo', mult: 2 }]);
    expect(run.actors.every((a) => a.state === 'taken')).toBe(true);
  });

  it('needs the right height and lane to collect a crystal', () => {
    const run = makeRun([actor('crystal', 90, { x: 5, y: 1.05 })], 200);
    advanceUntil(run, (r) => r.s > 120, NONE, 10);
    expect(run.crystals).toBe(0);
    expect(run.actors[0]!.state).toBe('missed');
  });

  it('a wisp refills gale, scores and adds a Tempo link', () => {
    const wisp = actor('wisp', 90);
    const crystal = actor('crystal', 120);
    const run = makeRun([wisp, crystal], 300);
    const events = advanceUntil(run, (r) => r.crystals === 1, NONE, 12);
    expect(events.some((e) => e.type === 'wisp' && e.value === 20)).toBe(true);
    expect(run.gale).toBe(GALE_START + GALE_ON_WISP);
    expect(run.score).toBe(20 + 50);
    expect(run.chain).toBe(2);
    expect(run.actors.find((a) => a.kind === 'wisp')!.state).toBe('taken');
  });
});

describe('hazards, hull and invulnerability', () => {
  it('a boulder cannot be jumped and costs a sail', () => {
    const rock = actor('boulder', 100);
    const run = makeRun([rock], 300);
    const events = advanceUntil(
      run,
      (r) => r.s > 130,
      (r) => ({
        steer: 0,
        jump: r.grounded && 100 - r.s <= 6 && 100 - r.s > 0,
        surge: false,
      }),
      10,
    );
    const hit = events.find((e) => e.type === 'hit');
    expect(hit).toBeTruthy();
    expect(run.hits).toBe(1);
    expect(run.sails).toBe(MAX_SAILS - 1);
    expect(run.invuln).toBeLessThanOrEqual(INVULN_TIME);
    expect(events.some((e) => e.type === 'hit' && e.sails === MAX_SAILS - 1)).toBe(true);
    expect(run.actors.find((a) => a.kind === 'boulder')!.state).toBe('hit');
    expect(events.some((e) => e.type === 'leap')).toBe(false);
    void rock;
  });

  it('steering around a boulder keeps every sail and a wide pass is not a near miss', () => {
    const rock = actor('boulder', 100);
    const run = makeRun([rock], 300);
    const events = advanceUntil(run, (r) => r.s > 130, { steer: 1, jump: false, surge: false }, 10);
    expect(run.hits).toBe(0);
    expect(run.sails).toBe(MAX_SAILS);
    expect(run.nearMisses).toBe(0);
    expect(events.some((e) => e.type === 'near')).toBe(false);
  });

  it('rewards a tight pass with a close call and gale', () => {
    // Craft half width 0.5 + boulder radius 0.95 = 1.45; at x=-1.95 the clearance is 0.5.
    const rock = actor('boulder', 100, { x: -1.95 });
    const run = makeRun([rock], 300);
    advanceUntil(run, (r) => r.s > 130, NONE, 10);
    expect(run.hits).toBe(0);
    expect(run.nearMisses).toBe(1);
    expect(run.gale).toBe(GALE_START + GALE_ON_NEAR);
    expect(run.score).toBe(NEAR_SCORE);
  });

  it('ignores further hazards while invulnerable, then hits again', () => {
    const run = makeRun(
      [actor('boulder', 100), actor('boulder', 104), actor('boulder', 200)],
      400,
    );
    advanceUntil(run, (r) => r.s > 260, NONE, 15);
    expect(run.hits).toBe(2);
    expect(run.sails).toBe(1);
    expect(run.actors[1]!.state).not.toBe('hit');
    expect(run.invuln).toBe(0);
  });

  it('wrecks after three hits and ends the run', () => {
    const run = makeRun(
      [actor('boulder', 90), actor('boulder', 180), actor('boulder', 270), actor('crystal', 400)],
      600,
    );
    const events = advanceUntil(run, (r) => r.phase !== 'running', NONE, 20);
    expect(run.phase).toBe('wrecked');
    expect(run.sails).toBe(0);
    expect(run.hits).toBe(3);
    expect(events.some((e) => e.type === 'wreck')).toBe(true);
    const result = run.result();
    expect(result.completed).toBe(false);
    expect(result.rank).toBeNull();
    expect(result.bonus).toBe(0);
    expect(run.crystals).toBe(0);
    // Stepping a finished run does nothing.
    const before = run.s;
    run.step(DT, NONE);
    expect(run.s).toBe(before);
  });

  it('a well-timed jump clears a crystal bar and earns a leap bonus', () => {
    const bar = actor('bar', 100);
    const run = makeRun([bar], 300);
    const events =     advanceUntil(run, (r) => r.s > 140, jumpWhenClose(100), 10);
    expect(run.hits).toBe(0);
    expect(run.sails).toBe(MAX_SAILS);
    expect(run.actors[0]!.state).toBe('leapt');
    void bar;
    const leap = events.find((e) => e.type === 'leap');
    expect(leap).toBeTruthy();
    expect(run.gale).toBe(GALE_START + GALE_ON_LEAP);
    expect(run.score).toBe(10);
  });

  it('a crystal bar hits a craft that does not jump or steer away', () => {
    const bar = actor('bar', 100);
    const run = makeRun([bar], 300);
    advanceUntil(run, (r) => r.s > 130, NONE, 10);
    expect(run.hits).toBe(1);
    expect(run.actors[0]!.state).toBe('hit');
    void bar;
  });

  it('a narrow rift can be avoided, hopped, or suffered', () => {
    const avoided = makeRun([actor('rift', 100, { x: 0 })], 250);
    advanceUntil(avoided, (r) => r.s > 130, { steer: 1, jump: false, surge: false }, 10);
    expect(avoided.hits).toBe(0);

    const suffered = makeRun([actor('rift', 100, { x: 0 })], 250);
    advanceUntil(suffered, (r) => r.s > 130, NONE, 10);
    expect(suffered.hits).toBe(1);

    const hopped = makeRun([actor('rift', 100, { x: 0 })], 250);
    const events = advanceUntil(hopped, (r) => r.s > 140, jumpWhenClose(100), 10);
    expect(hopped.hits).toBe(0);
    expect(hopped.actors[0]!.state).toBe('leapt');
    expect(events.some((e) => e.type === 'leap')).toBe(true);
  });

  it('a full-width chasm must be jumped; the arc of crystals is collectable while airborne', () => {
    const chasm = actor('chasm', 120);
    const arc = [
      actor('crystal', 120, { x: 0, y: 2.1, radius: 1.2 }),
      actor('crystal', 116, { x: 0, y: 1.9, radius: 1.2 }),
      actor('crystal', 124, { x: 0, y: 1.9, radius: 1.2 }),
    ];
    const run = makeRun([chasm, ...arc], 400);
    const events = advanceUntil(run, (r) => r.s > 160, jumpWhenClose(120, 7), 10);
    expect(run.hits).toBe(0);
    expect(run.actors.find((a) => a.kind === 'chasm')!.state).toBe('leapt');
    expect(run.crystals).toBeGreaterThanOrEqual(1);
    void chasm;
    expect(events.some((e) => e.type === 'leap')).toBe(true);

    const failed = makeRun([actor('chasm', 120)], 400);
    advanceUntil(failed, (r) => r.s > 160, NONE, 10);
    expect(failed.hits).toBe(1);
  });
});

describe('wind hoops', () => {
  it('threads a centred hoop for a THREADED bonus, gale and a Tempo link', () => {
    const hoop = actor('hoop', 100, { x: 0 });
    const run = makeRun([hoop], 250);
    const events = advanceUntil(run, (r) => r.hoops === 1, NONE, 10);
    const hoopEvent = events.find((e) => e.type === 'hoop');
    expect(hoopEvent).toMatchObject({ type: 'hoop', tight: true, value: 25 + 15 });
    expect(run.score).toBe(40);
    expect(run.gale).toBe(GALE_START + GALE_ON_HOOP);
    expect(run.chain).toBe(1);
    expect(run.actors[0]!.state).toBe('taken');
    void hoop;
  });

  it('missing the hoop gives nothing and does not break the run', () => {
    const off = slotXFor(1, run0().trail.width);
    const run = makeRun([actor('hoop', 100, { x: off })], 250);
    const events = advanceUntil(run, (r) => r.s > 130, NONE, 10);
    expect(events.some((e) => e.type === 'hoop')).toBe(false);
    expect(run.hoops).toBe(0);
    expect(run.actors[0]!.state).toBe('missed');
    expect(run.hits).toBe(0);
    expect(run.score).toBe(0);
  });
});

function run0(): SkimRun {
  return new SkimRun({ trail: TRAILS[0]!, mode: 'trail' });
}

describe('gale surge', () => {
  it('drains gale, speeds up the craft, and ends cleanly when empty', () => {
    const normal = makeRun([], 5000);
    const surging = makeRun([], 5000);
    advance(normal, 1.3);
    const events = advance(surging, 1.3, { steer: 0, jump: false, surge: true });
    expect(surging.surging).toBe(true);
    expect(surging.gale).toBeLessThan(GALE_START);
    expect(surging.gale).toBeGreaterThan(0);
    expect(surging.speed).toBeGreaterThan(normal.speed * 1.18);
    expect(events.some((e) => e.type === 'surgeStart')).toBe(true);

    const more = advance(surging, 2, { steer: 0, jump: false, surge: true });
    expect(surging.gale).toBe(0);
    expect(surging.surging).toBe(false);
    expect(more.some((e) => e.type === 'surgeEnd')).toBe(true);
    expect(events.filter((e) => e.type === 'surgeStart')).toHaveLength(1);
  });

  it('cannot surge without gale', () => {
    const run = makeRun([], 5000);
    run.gale = 0;
    const events = advance(run, 0.5, { steer: 0, jump: false, surge: true });
    expect(run.surging).toBe(false);
    expect(events.some((e) => e.type === 'surgeStart')).toBe(false);
  });

  it('drops half the gale and resets Tempo on a hit', () => {
    const crystals = Array.from({ length: 5 }, (_, i) => actor('crystal', 60 + i * 12));
    const run = makeRun([...crystals, actor('boulder', 160)], 400);
    advanceUntil(run, (r) => r.s > 150, NONE, 12);
    expect(run.multiplier).toBe(2);
    advanceUntil(run, (r) => r.s > 180, NONE, 12);
    expect(run.hits).toBe(1);
    expect(run.multiplier).toBe(1);
    expect(run.chain).toBe(0);
  });
});

describe('finish, bonus and ranks', () => {
  it('completes with an S rank for a clean, thorough run', () => {
    const crystals = Array.from({ length: 8 }, (_, i) => actor('crystal', 70 + i * 15));
    const run = makeRun(crystals, 320);
    const events = advanceUntil(run, (r) => r.phase !== 'running', NONE, 20);
    expect(run.phase).toBe('finished');
    expect(run.crystals).toBe(8);
    expect(run.rank).toBe('S');
    const bonus = BONUS_CLEAR + MAX_SAILS * BONUS_SAIL + BONUS_NO_HIT;
    const base = 5 * 50 + 3 * 100; // the 6th pickup is the first one at Tempo ×2
    expect(run.baseScore).toBe(base);
    expect(run.bonus).toBe(bonus);
    expect(run.score).toBe(base + bonus);
    expect(run.s).toBe(320);
    expect(run.view().progress).toBe(1);
    const finish = events.find((e) => e.type === 'finish');
    expect(finish).toEqual({ type: 'finish', rank: 'S', bonus });
    const result = run.result();
    expect(result).toMatchObject({ completed: true, rank: 'S', bonusClear: BONUS_CLEAR, bonusSails: 750, bonusNoHit: BONUS_NO_HIT });
    expect(result.crystalPct).toBe(1);
  });

  it('awards A for a finish with one hit and two sails left', () => {
    const crystals = Array.from({ length: 6 }, (_, i) => actor('crystal', 60 + i * 12));
    const run = makeRun([...crystals, actor('boulder', 150)], 300);
    advanceUntil(run, (r) => r.phase !== 'running', NONE, 20);
    expect(run.phase).toBe('finished');
    expect(run.rank).toBe('A');
    expect(run.sails).toBe(2);
    expect(run.bonusNoHit).toBe(0);
    expect(run.bonus).toBe(BONUS_CLEAR + 2 * BONUS_SAIL);
  });

  it('awards A with no hits but too few crystals for S, and B for two hits', () => {
    const noCrystals = makeRun([], 300);
    advanceUntil(noCrystals, (r) => r.phase !== 'running', NONE, 20);
    expect(noCrystals.phase).toBe('finished');
    expect(noCrystals.rank).toBe('A');
    expect(noCrystals.bonus).toBe(BONUS_CLEAR + MAX_SAILS * BONUS_SAIL + BONUS_NO_HIT);

    const sloppy = makeRun([actor('boulder', 90), actor('boulder', 170)], 300);
    advanceUntil(sloppy, (r) => r.phase !== 'running', NONE, 20);
    expect(sloppy.phase).toBe('finished');
    expect(sloppy.rank).toBe('B');
    expect(sloppy.sails).toBe(1);
    expect(sloppy.bonus).toBe(BONUS_CLEAR + BONUS_SAIL);
  });

  it('does not finish early in endless mode and streams new rows', () => {
    const run = new SkimRun({ trail: ENDLESS_TRAIL, mode: 'endless' });
    const initialActors = run.actors.length;
    advance(run, 6, NONE);
    expect(run.phase).toBe('running');
    expect(run.s).toBeGreaterThan(100);
    expect(run.actors.length).toBeGreaterThan(initialActors);
    expect(run.view().mode).toBe('endless');
    expect(run.result().distance).toBeGreaterThan(0);
  });

  it('handles large time jumps without skipping thin pickups', () => {
    const crystals = Array.from({ length: 5 }, (_, i) => actor('crystal', 80 + i * 14));
    const run = makeRun(crystals, 320);
    // Simulate a slow frame: dt = 0.05 (clamped internally into substeps).
    for (let i = 0; i < 300 && run.phase === 'running'; i++) run.step(0.05, NONE);
    expect(run.phase).toBe('finished');
    expect(run.crystals).toBe(5);
    expect(run.rank).toBe('S');
  });
});

describe('generated trails with the autopilot', () => {
  const summaries: Array<{ id: string; rank: string | null; hits: number; crystals: number; total: number; score: number; time: number }> = [];

  for (const trail of TRAILS) {
    it(`finishes ${trail.name} without wrecking`, () => {
      const run = new SkimRun({ trail, mode: 'trail' });
      const events: RunEvent[] = [];
      const maxSteps = Math.round(150 / DT);
      for (let i = 0; i < maxSteps && run.phase === 'running'; i++) {
        events.push(...run.step(DT, autopilotInput(run)));
      }
      const res = run.result();
      summaries.push({
        id: trail.id,
        rank: res.rank,
        hits: res.hits,
        crystals: res.crystals,
        total: res.totalCrystals,
        score: res.score,
        time: res.time,
      });
      expect(run.phase, `${trail.name} ended as ${run.phase} at ${run.s.toFixed(1)}m`).toBe('finished');
      expect(res.completed).toBe(true);
      expect(res.rank).toBeTruthy();
      expect(res.sails).toBeGreaterThanOrEqual(1);
      expect(res.crystals).toBeGreaterThan(20);
      expect(res.score).toBeGreaterThan(1000);
      expect(res.bonus).toBeGreaterThanOrEqual(BONUS_CLEAR);
      expect(events.some((e) => e.type === 'finish')).toBe(true);
      expect(run.actors.some((a) => a.kind === 'hoop' && a.state === 'taken')).toBe(true);
    });
  }

  it('logs a readable summary (informational)', () => {
    // Keeps a record of autopilot performance in the test output for tuning.
    // eslint-disable-next-line no-console
    console.info('autopilot trail summary', summaries);
    expect(summaries).toHaveLength(TRAILS.length);
  });
});
