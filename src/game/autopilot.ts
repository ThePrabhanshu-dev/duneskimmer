// A look-ahead autopilot with short-horizon dynamic programming over lanes.
// It is used by the test suite and by the dev-only smoke hook to play real
// runs through the real physics. Every frame it plans the best line for the
// next ~1.1 seconds: stay clear of hazards (with soft clearance penalties),
// sweep through pickups, and steer back onto the plan.

import { PLAYER_LONG, PLAYER_RADIUS, clamp } from './course';
import type { SkimRun } from './core';
import type { RunInput } from './types';

const BIN = 0.06; // seconds per planning step
const PLAN_T = 1.08; // seconds of look-ahead
const N_BINS = Math.round(PLAN_T / BIN);
const CELL = 0.28; // lateral resolution of the lane grid
const SMOOTH = 0.45; // cost of lateral movement between bins
const HARD_MARGIN = 0.55; // extra clearance on top of the collision radius
const SOFT_MARGIN = 1.15;
const HARD_COST = 420;
const SOFT_COST = 4;
const ESCAPE_FACTOR = 0.74; // fraction of lateral speed we trust in a bin
const INF = 1e15;

interface HazardView {
  x: number;
  collide: number;
  t0: number;
  t1: number;
}

interface PickupView {
  x: number;
  bin: number;
  tol: number;
  weight: number;
}

export function autopilotInput(run: SkimRun): RunInput {
  const uh = run.usableHalf;
  const px = clamp(run.px, -uh, uh);
  const speed = Math.max(10, run.speed);
  const n = Math.max(2, Math.ceil((2 * uh) / CELL));
  const xs = (i: number) => -uh + (i / n) * 2 * uh;
  const cap = run.steerMax * BIN * ESCAPE_FACTOR;
  const kMax = Math.max(1, Math.floor((cap / (2 * uh)) * n));

  const hazards: HazardView[] = [];
  const pickups: PickupView[] = [];
  const scanEnd = run.s + speed * PLAN_T + 8;

  for (let j = 0; j < run.actors.length; j++) {
    const a = run.actors[j]!;
    if (a.d - a.ld > scanEnd) break;
    if (a.state !== 'idle') continue;
    const dd = a.d - run.s;
    if (a.kind === 'boulder' || a.kind === 'bar' || a.kind === 'rift') {
      const t0 = (dd - a.ld - PLAYER_LONG) / speed - 0.03;
      const t1 = (dd + a.ld + PLAYER_LONG) / speed + 0.03;
      if (t1 < BIN * 0.5 || t0 > PLAN_T) continue;
      hazards.push({ x: a.x, collide: a.radius + PLAYER_RADIUS, t0, t1 });
    } else if (a.kind === 'crystal' || a.kind === 'wisp' || a.kind === 'hoop') {
      if (a.kind === 'crystal' && a.y > 1.3) continue; // arc crystals need a jump
      const tp = dd / speed;
      if (tp < BIN * 0.5 || tp > PLAN_T - BIN * 0.5) continue;
      const bin = clamp(Math.round(tp / BIN), 1, N_BINS);
      if (a.kind === 'hoop') pickups.push({ x: a.x, bin, tol: 0.9, weight: 9 });
      else if (a.kind === 'wisp') pickups.push({ x: a.x, bin, tol: 0.8, weight: 5.5 });
      else pickups.push({ x: a.x, bin, tol: 0.7, weight: 3 });
    }
  }

  // State cost of standing at lane x during planning bin t (t = 1..N_BINS).
  const stateCost = (t: number, x: number): number => {
    const time = t * BIN;
    let cost = 0;
    for (let j = 0; j < hazards.length; j++) {
      const h = hazards[j]!;
      if (time < h.t0 || time > h.t1) continue;
      const dist = Math.abs(x - h.x);
      const hard = h.collide + HARD_MARGIN;
      if (dist < hard) cost += HARD_COST + 60 * (hard - dist);
      else if (dist < h.collide + SOFT_MARGIN) {
        cost += SOFT_COST * (h.collide + SOFT_MARGIN - dist);
      }
    }
    for (let j = 0; j < pickups.length; j++) {
      const p = pickups[j]!;
      if (p.bin !== t) continue;
      if (Math.abs(x - p.x) <= p.tol) cost -= p.weight;
    }
    return cost;
  };

  const cols = n + 1;
  let prev = new Float64Array(cols);
  let cur = new Float64Array(cols);
  const parent = new Int16Array((N_BINS + 1) * cols);

  // The craft starts from its current lateral position.
  for (let i = 0; i < cols; i++) {
    prev[i] = Math.abs(xs(i) - px) <= (2 * uh) / n ? 0 : INF;
    parent[i] = -1;
  }

  for (let t = 1; t <= N_BINS; t++) {
    for (let i = 0; i < cols; i++) {
      const x = xs(i);
      let best = INF;
      let bestJ = -1;
      const j0 = Math.max(0, i - kMax);
      const j1 = Math.min(n, i + kMax);
      for (let j = j0; j <= j1; j++) {
        const base = prev[j]!;
        if (base >= INF) continue;
        const dx = x - xs(j);
        const c = base + SMOOTH * dx * dx;
        if (c < best) {
          best = c;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        cur[i] = best + stateCost(t, x);
        parent[t * cols + i] = bestJ;
      } else {
        cur[i] = INF;
        parent[t * cols + i] = -1;
      }
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }

  let end = 0;
  let bestEnd = INF;
  for (let i = 0; i < cols; i++) {
    if (prev[i]! < bestEnd) {
      bestEnd = prev[i]!;
      end = i;
    }
  }
  // Walk the plan back to the first bin to get the next steering target.
  let target = px;
  if (bestEnd < INF) {
    let i = end;
    for (let t = N_BINS; t >= 1; t--) {
      target = xs(i);
      const p = parent[t * cols + i]!;
      if (p < 0) break;
      i = p;
    }
  }
  const steer = clamp((target - px) / Math.max(0.25, cap), -1, 1);

  // Jump chasms, and hop any bar or rift that happens to line up with the hull.
  let jump = false;
  const lead = speed * 0.14 + 2;
  for (let j = 0; j < run.actors.length; j++) {
    const a = run.actors[j]!;
    if (a.d - run.s > lead + 4) break;
    if (a.state !== 'idle') continue;
    if (a.kind !== 'chasm' && a.kind !== 'bar' && a.kind !== 'rift') continue;
    const dd = a.d - run.s;
    const windowLead = lead + (a.kind === 'chasm' ? 1.5 : 1.0);
    if (dd <= windowLead && dd > 1.0) {
      const aligned =
        a.kind === 'chasm' || Math.abs(px - a.x) < a.radius + PLAYER_RADIUS + 0.2;
      if (aligned) {
        jump = true;
        break;
      }
    }
  }

  return { steer, jump: jump && run.grounded, surge: false };
}
