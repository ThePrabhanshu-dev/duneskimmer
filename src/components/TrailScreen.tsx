import { ENDLESS_TRAIL, TRAILS, getTrail } from '../game/levels';
import type { Mode, SaveData } from '../game/types';
import { formatDistance, formatScore, padTrail } from '../lib/format';
import {
  isEndlessUnlocked,
  isTrailUnlocked,
  totalStars,
} from '../lib/save';
import { TrailArt } from './DuneArt';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  HelpIcon,
  InfinityIcon,
  LockIcon,
  SparkIcon,
  TrophyIcon,
} from './Icons';

function DangerPips({ danger }: { danger: number }) {
  const level = Math.max(1, Math.min(5, Math.round(1 + danger * 4)));
  return (
    <span className="pips" aria-label={`Danger level ${level} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= level ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export function TrailScreen({
  save,
  selectedId,
  onSelect,
  onBack,
  onLaunch,
  onHowTo,
}: {
  save: SaveData;
  selectedId: string;
  onSelect: (id: string) => void;
  onBack: () => void;
  onLaunch: (trailId: string, mode: Mode) => void;
  onHowTo: () => void;
}) {
  const selected = getTrail(selectedId);
  const endless = selected.id === ENDLESS_TRAIL.id;
  const clearedCount = TRAILS.filter((trail) => save.records[trail.id]).length;
  const stars = totalStars(save);
  const unlocked = endless ? isEndlessUnlocked(save) : isTrailUnlocked(save, selected.id);
  const record = endless ? undefined : save.records[selected.id];
  const prevTrail = !endless && selected.index > 0 ? TRAILS[selected.index - 1] : null;
  const best = endless ? save.endlessBest : (record?.score ?? 0);
  const rank = record?.rank ?? null;
  const mode: Mode = endless ? 'endless' : 'trail';

  const launchLabel = endless
    ? 'Enter Endless Dunes'
    : record
      ? 'Run this trail again'
      : 'Start this trail';

  const lockCopy = endless
    ? 'Clear Amber Reach to open Endless Dunes.'
    : prevTrail
      ? `Clear ${prevTrail.name} to open this trail.`
      : 'Clear the first beacon to open this trail.';

  return (
    <section className="trails-screen">
      <div className="trails-grid">
        <header className="trails-head area-head">
          <button type="button" className="text-link" onClick={onBack}>
            <ArrowLeftIcon />
            Menu
          </button>
          <div className="trails-head-row">
            <div>
              <p className="eyebrow">
                <span className="eyebrow-mark">
                  <SparkIcon />
                </span>
                Expedition map
              </p>
              <h1>Choose your trail</h1>
            </div>
            <div className="trails-head-side">
              <p className="trails-progress">
                <strong>{clearedCount}</strong> / {TRAILS.length} beacons lit ·{' '}
                <strong>{stars}</strong> / {TRAILS.length * 3} stars
              </p>
              <button type="button" className="text-link text-link-light" onClick={onHowTo}>
                <HelpIcon />
                How to play
              </button>
            </div>
          </div>
        </header>

        <div className="trail-chain area-chain" role="tablist" aria-label="Trails">
          {TRAILS.map((trail) => {
            const isSelected = trail.id === selectedId;
            const isUnlocked = isTrailUnlocked(save, trail.id);
            const rec = save.records[trail.id];
            return (
              <button
                key={trail.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-trail={trail.id}
                className={`trail-node${isSelected ? ' is-selected' : ''}${rec ? ' is-done' : ''}${isUnlocked ? '' : ' is-locked'}`}
                onClick={() => onSelect(trail.id)}
              >
                <span className="trail-node-dot">
                  {rec ? (
                    <span className="node-rank">{rec.rank}</span>
                  ) : isUnlocked ? (
                    <span className="node-num">{padTrail(trail.index)}</span>
                  ) : (
                    <LockIcon />
                  )}
                </span>
                <span className="trail-node-name">{trail.short}</span>
                <span className="trail-node-meta">
                  {rec ? formatScore(rec.score) : isUnlocked ? 'Open' : 'Locked'}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`endless-card area-endless${selectedId === ENDLESS_TRAIL.id ? ' is-selected' : ''}${isEndlessUnlocked(save) ? '' : ' is-locked'}`}
          aria-pressed={selectedId === ENDLESS_TRAIL.id}
          data-trail="endless"
          onClick={() => onSelect(ENDLESS_TRAIL.id)}
        >
          <span className="endless-card-icon">
            {isEndlessUnlocked(save) ? <InfinityIcon /> : <LockIcon />}
          </span>
          <span className="endless-card-copy">
            <strong>Endless Dunes</strong>
            <span>
              {isEndlessUnlocked(save)
                ? save.endlessBest > 0
                  ? `Best ${formatScore(save.endlessBest)} · no finish line`
                  : 'No finish line · no mercy'
                : 'Clear Amber Reach to unlock'}
            </span>
          </span>
          <ArrowRightIcon className="endless-card-arrow" />
        </button>

        <article className="trail-card area-card" key={selected.id}>
          <div className="trail-card-art">
            <TrailArt trail={selected} />
            <div className="trail-card-art-top">
              <span className="chip chip-warm">{endless ? 'Endless mode' : selected.chapter}</span>
              {rank && <span className={`rank-chip rank-chip-${rank.toLowerCase()}`}>Rank {rank}</span>}
              {endless && save.endlessBest > 0 && (
                <span className="chip chip-dark">
                  <TrophyIcon /> {formatScore(save.endlessBest)}
                </span>
              )}
            </div>
            <div className="trail-card-art-name" aria-hidden="true">
              {endless ? '∞' : padTrail(selected.index)}
            </div>
          </div>

          <div className="trail-card-body">
            <p className="trail-tagline">{selected.tagline}</p>
            <h2>{selected.name}</h2>
            <p className="trail-blurb">{selected.blurb}</p>

            <dl className="trail-stats">
              <div>
                <dt>Distance</dt>
                <dd>{endless ? 'No finish' : formatDistance(selected.length)}</dd>
              </div>
              <div>
                <dt>Cruise speed</dt>
                <dd>{Math.round(selected.baseSpeed * 3.6)} km/h</dd>
              </div>
              <div>
                <dt>Danger</dt>
                <dd>
                  <DangerPips danger={endless ? 0.95 : selected.danger} />
                </dd>
              </div>
              <div>
                <dt>Your best</dt>
                <dd>{best > 0 ? formatScore(best) : '—'}</dd>
              </div>
            </dl>

            {unlocked ? (
              <div className="trail-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  data-action="launch"
                  onClick={() => onLaunch(selected.id, mode)}
                >
                  {launchLabel}
                  <ArrowRightIcon />
                </button>
                {record ? (
                  <p className="trail-record-note">
                    <TrophyIcon />
                    Best {formatScore(record.score)} · Rank {record.rank} ·{' '}
                    {Math.round(record.crystalsPct * 100)}% sunstones
                  </p>
                ) : (
                  <p className="trail-record-note">
                    <SparkIcon />
                    {endless ? 'Last as long as you can.' : 'Three sails. One beacon. Go wake it.'}
                  </p>
                )}
              </div>
            ) : (
              <div className="trail-locked">
                <span className="trail-locked-icon">
                  <LockIcon />
                </span>
                <div>
                  <strong>Trail locked</strong>
                  <p>{lockCopy}</p>
                </div>
              </div>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}
