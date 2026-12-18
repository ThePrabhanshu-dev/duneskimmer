// Persistent progress for DUNESKIMMER. All functions are pure except the
// storage load/write helpers, which makes the unlock rules easy to test.

import { TRAILS, TOTAL_TRAILS } from '../game/levels';
import type { Rank, RunResult, SaveData, TrailRecord } from '../game/types';

export const SAVE_KEY = 'duneskimmer-save-v1';
export const SAVE_VERSION = 1 as const;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function emptySave(): SaveData {
  return { version: SAVE_VERSION, records: {}, endlessBest: 0, muted: false, runs: 0 };
}

function isRank(value: unknown): value is Rank {
  return value === 'S' || value === 'A' || value === 'B';
}

function nonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : NaN;
}

/** Turn any unknown value into a valid SaveData object. Never throws. */
export function sanitizeSave(raw: unknown): SaveData {
  const save = emptySave();
  if (!raw || typeof raw !== 'object') return save;
  const source = raw as Record<string, unknown>;
  if (source.version !== SAVE_VERSION) return save;

  const records = source.records;
  if (records && typeof records === 'object') {
    for (const trail of TRAILS) {
      const record = (records as Record<string, unknown>)[trail.id];
      if (!record || typeof record !== 'object') continue;
      const r = record as Record<string, unknown>;
      const score = nonNegative(r.score);
      const crystalsPct = nonNegative(r.crystalsPct);
      const bestMult = nonNegative(r.bestMult);
      if (!Number.isFinite(score) || !Number.isFinite(crystalsPct) || !Number.isFinite(bestMult)) {
        continue;
      }
      if (!isRank(r.rank)) continue;
      save.records[trail.id] = {
        score: Math.round(score),
        rank: r.rank,
        crystalsPct: Math.min(1, crystalsPct),
        bestMult: Math.min(5, Math.max(1, Math.round(bestMult))),
      };
    }
  }

  const endlessBest = nonNegative(source.endlessBest);
  if (Number.isFinite(endlessBest)) save.endlessBest = Math.round(endlessBest);
  if (typeof source.muted === 'boolean') save.muted = source.muted;
  const runs = nonNegative(source.runs);
  if (Number.isFinite(runs)) save.runs = Math.floor(runs);
  return save;
}

export function loadSave(storage: StorageLike | null | undefined): SaveData {
  if (!storage) return emptySave();
  try {
    const text = storage.getItem(SAVE_KEY);
    if (!text) return emptySave();
    return sanitizeSave(JSON.parse(text) as unknown);
  } catch {
    return emptySave();
  }
}

export function writeSave(save: SaveData, storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Storage can be full or blocked; progress simply stays in memory.
  }
}

export function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ unlocks

export function isTrailUnlocked(save: SaveData, trailId: string): boolean {
  const index = TRAILS.findIndex((trail) => trail.id === trailId);
  if (index < 0) return false;
  if (index === 0) return true;
  const previous = TRAILS[index - 1]!;
  return Boolean(save.records[previous.id]);
}

export function isEndlessUnlocked(save: SaveData): boolean {
  const first = TRAILS[0]!;
  return Boolean(save.records[first.id]);
}

export function firstUnlockedTrailId(save: SaveData): string {
  for (const trail of TRAILS) {
    if (!save.records[trail.id]) return trail.id;
  }
  return TRAILS[TOTAL_TRAILS - 1]!.id;
}

export function unlockedTrailCount(save: SaveData): number {
  let count = 0;
  for (const trail of TRAILS) {
    if (isTrailUnlocked(save, trail.id)) count++;
  }
  return count;
}

export function totalStars(save: SaveData): number {
  let stars = 0;
  for (const trail of TRAILS) {
    const record = save.records[trail.id];
    if (!record) continue;
    stars += record.rank === 'S' ? 3 : record.rank === 'A' ? 2 : 1;
  }
  return stars;
}

// ------------------------------------------------------------------ records

export interface RecordOutcome {
  save: SaveData;
  newBest: boolean;
  firstClear: boolean;
  unlockedTrailId: string | null;
  unlockedEndless: boolean;
}

export function recordRun(
  save: SaveData,
  trailId: string,
  mode: 'trail' | 'endless',
  result: RunResult,
): RecordOutcome {
  const before = save;
  const next: SaveData = {
    ...save,
    records: { ...save.records },
    runs: save.runs + 1,
  };
  let newBest = false;
  let firstClear = false;
  let unlockedTrailId: string | null = null;
  let unlockedEndless = false;

  if (mode === 'endless') {
    const score = Math.max(0, Math.round(result.score));
    if (score > save.endlessBest) {
      next.endlessBest = score;
      newBest = true;
    }
  } else if (result.completed && result.rank) {
    const index = TRAILS.findIndex((trail) => trail.id === trailId);
    if (index >= 0) {
      const previous: TrailRecord | undefined = save.records[trailId];
      firstClear = !previous;
      const score = Math.max(0, Math.round(result.score));
      if (!previous || score > previous.score) {
        next.records[trailId] = {
          score,
          rank: result.rank,
          crystalsPct: result.crystalPct,
          bestMult: Math.max(1, result.bestMult),
        };
        newBest = true;
      }
      const nextTrail = TRAILS[index + 1];
      if (firstClear && nextTrail && !before.records[nextTrail.id]) {
        unlockedTrailId = nextTrail.id;
      }
      if (index === 0 && firstClear) {
        unlockedEndless = true;
      }
    }
  }

  return { save: next, newBest, firstClear, unlockedTrailId, unlockedEndless };
}
