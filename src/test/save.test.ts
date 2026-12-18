import { describe, expect, it } from 'vitest';
import { ENDLESS_TRAIL, TRAILS, getNextTrail } from '../game/levels';
import type { RunResult, SaveData } from '../game/types';
import {
  SAVE_KEY,
  emptySave,
  firstUnlockedTrailId,
  isEndlessUnlocked,
  isTrailUnlocked,
  loadSave,
  recordRun,
  sanitizeSave,
  totalStars,
  unlockedTrailCount,
  writeSave,
  type StorageLike,
} from '../lib/save';

function result(over: Partial<RunResult> = {}): RunResult {
  return {
    mode: 'trail',
    trailId: TRAILS[0]!.id,
    completed: true,
    rank: 'A',
    score: 3000,
    baseScore: 1500,
    bonus: 1500,
    bonusClear: 500,
    bonusSails: 750,
    bonusNoHit: 250,
    sails: 2,
    crystals: 18,
    totalCrystals: 24,
    crystalPct: 0.75,
    hoops: 3,
    nearMisses: 4,
    hits: 1,
    bestMult: 3,
    time: 58.2,
    distance: 1800,
    ...over,
  };
}

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('save sanitising and storage', () => {
  it('returns an empty save for missing, old or broken data', () => {
    const empty = emptySave();
    expect(sanitizeSave(null)).toEqual(empty);
    expect(sanitizeSave('nope')).toEqual(empty);
    expect(sanitizeSave({ version: 2, records: {} })).toEqual(empty);
    expect(sanitizeSave({ records: { [TRAILS[0]!.id]: { score: 10, rank: 'S' } } })).toEqual(empty);
  });

  it('keeps valid records and drops invalid ones', () => {
    const raw = {
      version: 1,
      records: {
        'amber-reach': { score: 2400.4, rank: 'S', crystalsPct: 1.4, bestMult: 9 },
        'mirage-flats': { score: -5, rank: 'A', crystalsPct: 0.5, bestMult: 2 },
        'crimson-mesa': { score: 100, rank: 'Z', crystalsPct: 0.5, bestMult: 2 },
        'stormglass-pass': { score: 900, rank: 'B', crystalsPct: 0.4, bestMult: 1.2 },
        bogus: { score: 5000, rank: 'S', crystalsPct: 1, bestMult: 5 },
      },
      endlessBest: 1234.6,
      muted: true,
      runs: 7.9,
    };
    const save = sanitizeSave(raw);
    expect(save.records['amber-reach']).toEqual({ score: 2400, rank: 'S', crystalsPct: 1, bestMult: 5 });
    expect(save.records['mirage-flats']).toBeUndefined();
    expect(save.records['crimson-mesa']).toBeUndefined();
    expect(save.records['stormglass-pass']).toEqual({ score: 900, rank: 'B', crystalsPct: 0.4, bestMult: 1 });
    expect(save.records.bogus).toBeUndefined();
    expect(save.endlessBest).toBe(1235);
    expect(save.muted).toBe(true);
    expect(save.runs).toBe(7);
  });

  it('writes and loads through a storage object', () => {
    const storage = memoryStorage();
    expect(loadSave(storage)).toEqual(emptySave());
    const save: SaveData = sanitizeSave({
      version: 1,
      records: { 'amber-reach': { score: 3000, rank: 'S', crystalsPct: 0.9, bestMult: 4 } },
      endlessBest: 4321,
      muted: false,
      runs: 2,
    });
    writeSave(save, storage);
    expect(storage.data.has(SAVE_KEY)).toBe(true);
    expect(loadSave(storage)).toEqual(save);
    storage.data.set(SAVE_KEY, '{broken json');
    expect(loadSave(storage)).toEqual(emptySave());
    expect(loadSave(null)).toEqual(emptySave());
  });
});

describe('unlock rules', () => {
  it('opens trails one beacon at a time', () => {
    const save = emptySave();
    expect(isTrailUnlocked(save, TRAILS[0]!.id)).toBe(true);
    expect(isTrailUnlocked(save, TRAILS[1]!.id)).toBe(false);
    expect(isTrailUnlocked(save, 'unknown')).toBe(false);
    expect(isEndlessUnlocked(save)).toBe(false);
    expect(unlockedTrailCount(save)).toBe(1);
    expect(firstUnlockedTrailId(save)).toBe(TRAILS[0]!.id);

    const afterFirst = recordRun(save, TRAILS[0]!.id, 'trail', result()).save;
    expect(isTrailUnlocked(afterFirst, TRAILS[1]!.id)).toBe(true);
    expect(isTrailUnlocked(afterFirst, TRAILS[2]!.id)).toBe(false);
    expect(isEndlessUnlocked(afterFirst)).toBe(true);
    expect(unlockedTrailCount(afterFirst)).toBe(2);
    expect(firstUnlockedTrailId(afterFirst)).toBe(TRAILS[1]!.id);

    const afterSecond = recordRun(afterFirst, TRAILS[1]!.id, 'trail', result({ trailId: TRAILS[1]!.id })).save;
    expect(isTrailUnlocked(afterSecond, TRAILS[2]!.id)).toBe(true);
    expect(firstUnlockedTrailId(afterSecond)).toBe(TRAILS[2]!.id);
  });

  it('counts stars from ranks', () => {
    let save = emptySave();
    save = recordRun(save, TRAILS[0]!.id, 'trail', result({ rank: 'S' })).save;
    save = recordRun(save, TRAILS[1]!.id, 'trail', result({ trailId: TRAILS[1]!.id, rank: 'B' })).save;
    expect(totalStars(save)).toBe(4);
    expect(totalStars(emptySave())).toBe(0);
  });
});

describe('recording runs', () => {
  it('records a first clear, unlocks the next trail and endless, and flags new bests', () => {
    const first = recordRun(emptySave(), TRAILS[0]!.id, 'trail', result());
    expect(first.newBest).toBe(true);
    expect(first.firstClear).toBe(true);
    expect(first.unlockedTrailId).toBe(TRAILS[1]!.id);
    expect(first.unlockedEndless).toBe(true);
    expect(first.save.runs).toBe(1);
    expect(first.save.records[TRAILS[0]!.id]).toEqual({
      score: 3000,
      rank: 'A',
      crystalsPct: 0.75,
      bestMult: 3,
    });

    const lower = recordRun(first.save, TRAILS[0]!.id, 'trail', result({ score: 2500, rank: 'B' }));
    expect(lower.newBest).toBe(false);
    expect(lower.firstClear).toBe(false);
    expect(lower.unlockedTrailId).toBeNull();
    expect(lower.unlockedEndless).toBe(false);
    expect(lower.save.records[TRAILS[0]!.id]!.score).toBe(3000);
    expect(lower.save.records[TRAILS[0]!.id]!.rank).toBe('A');
    expect(lower.save.runs).toBe(2);

    const higher = recordRun(lower.save, TRAILS[0]!.id, 'trail', result({ score: 4200, rank: 'S', crystalPct: 0.9 }));
    expect(higher.newBest).toBe(true);
    expect(higher.unlockedTrailId).toBeNull();
    expect(higher.save.records[TRAILS[0]!.id]).toMatchObject({ score: 4200, rank: 'S', crystalsPct: 0.9 });
  });

  it('does not record a wrecked trail attempt as a clear', () => {
    const outcome = recordRun(
      emptySave(),
      TRAILS[0]!.id,
      'trail',
      result({ completed: false, rank: null, score: 900, bonus: 0 }),
    );
    expect(outcome.newBest).toBe(false);
    expect(outcome.firstClear).toBe(false);
    expect(outcome.unlockedTrailId).toBeNull();
    expect(outcome.unlockedEndless).toBe(false);
    expect(outcome.save.records).toEqual({});
    expect(outcome.save.runs).toBe(1);
  });

  it('tracks the endless best separately and only when it improves', () => {
    const a = recordRun(
      emptySave(),
      ENDLESS_TRAIL.id,
      'endless',
      result({ mode: 'endless', trailId: 'endless', completed: false, rank: null, score: 1500, bonus: 0, distance: 900 }),
    );
    expect(a.newBest).toBe(true);
    expect(a.save.endlessBest).toBe(1500);
    expect(a.save.records).toEqual({});
    const b = recordRun(a.save, ENDLESS_TRAIL.id, 'endless', result({ mode: 'endless', score: 1200, completed: false, rank: null }));
    expect(b.newBest).toBe(false);
    expect(b.save.endlessBest).toBe(1500);
    const c = recordRun(b.save, ENDLESS_TRAIL.id, 'endless', result({ mode: 'endless', score: 2600, completed: false, rank: null }));
    expect(c.newBest).toBe(true);
    expect(c.save.endlessBest).toBe(2600);
    expect(c.save.runs).toBe(3);
  });

  it('does not mutate the save object passed in', () => {
    const save = emptySave();
    const copy = JSON.parse(JSON.stringify(save)) as SaveData;
    recordRun(save, TRAILS[0]!.id, 'trail', result());
    recordRun(save, ENDLESS_TRAIL.id, 'endless', result({ mode: 'endless', score: 900 }));
    expect(save).toEqual(copy);
  });

  it('knows the next trail in the list', () => {
    expect(getNextTrail(TRAILS[0]!.id)?.id).toBe(TRAILS[1]!.id);
    expect(getNextTrail(TRAILS[TRAILS.length - 1]!.id)).toBeNull();
    expect(getNextTrail('endless')).toBeNull();
  });
});
