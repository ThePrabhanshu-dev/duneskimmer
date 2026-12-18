import { ENDLESS_TRAIL, TRAILS, getTrail } from '../game/levels';
import type { SaveData } from '../game/types';
import { formatDistance, formatScore } from '../lib/format';
import { firstUnlockedTrailId, isEndlessUnlocked, totalStars } from '../lib/save';
import { MenuBackdrop, TrailArt } from './DuneArt';
import { ArrowRightIcon, HelpIcon, SparkIcon, TrophyIcon } from './Icons';

export function MenuScreen({
  save,
  onStart,
  onHowTo,
}: {
  save: SaveData;
  onStart: () => void;
  onHowTo: () => void;
}) {
  const cleared = TRAILS.filter((trail) => save.records[trail.id]).length;
  const stars = totalStars(save);
  const allCleared = cleared >= TRAILS.length;
  const nextId = firstUnlockedTrailId(save);
  const feature = allCleared ? ENDLESS_TRAIL : getTrail(nextId);
  const featureRecord = allCleared ? null : save.records[feature.id];
  const endlessUnlocked = isEndlessUnlocked(save);
  const nextIndex = allCleared ? null : TRAILS.findIndex((trail) => trail.id === nextId) + 1;

  return (
    <section className="menu-screen">
      <MenuBackdrop />
      <div className="menu-inner">
        <div className="menu-copy">
          <p className="menu-eyebrow">
            <span className="menu-eyebrow-dot" />
            A 3D wind-skimmer arcade
          </p>
          <h1 className="menu-title">
            <span>Dune</span>
            <span className="menu-title-accent">skimmer</span>
          </h1>
          <p className="menu-tagline">Ride the wind. Wake the sleeping dunes.</p>
          <p className="menu-blurb">
            Pilot a solar-sail skimmer across five desert worlds. Gather sunstones, thread wind
            hoops, leap glowing chasms and reach the Aurora Spire before the Long Dusk closes.
          </p>
          <div className="menu-cta">
            <button type="button" className="btn btn-primary btn-xl" onClick={onStart}>
              Choose a trail
              <ArrowRightIcon />
            </button>
            <button type="button" className="btn btn-ghost-light" onClick={onHowTo}>
              <HelpIcon />
              How to play
            </button>
          </div>
          <dl className="menu-stats">
            <div>
              <dt>Beacons lit</dt>
              <dd>
                {cleared}
                <span>/{TRAILS.length}</span>
              </dd>
            </div>
            <div>
              <dt>Stars earned</dt>
              <dd>
                {stars}
                <span>/{TRAILS.length * 3}</span>
              </dd>
            </div>
            <div>
              <dt>Endless best</dt>
              <dd>{endlessUnlocked && save.endlessBest > 0 ? formatScore(save.endlessBest) : '—'}</dd>
            </div>
          </dl>
        </div>

        <aside className="menu-next">
          <button
            type="button"
            className="next-card"
            onClick={onStart}
            aria-label={`Open trail map. ${allCleared ? 'Endless Dunes is waiting' : `Next stop: ${feature.name}`}`}
          >
            <div className="next-card-art">
              <TrailArt trail={feature} />
              <span className="next-card-tag">
                <SparkIcon />
                {allCleared ? 'Endless' : `Trail ${nextIndex}`}
              </span>
            </div>
            <div className="next-card-body">
              <span className="next-card-kicker">{allCleared ? 'The map is wide open' : 'Next stop'}</span>
              <strong>{feature.name}</strong>
              <p>{allCleared ? 'All five beacons burn. See how far the twilight road will take you.' : feature.tagline}</p>
              <span className="next-card-meta">
                {allCleared ? (
                  <>
                    <TrophyIcon />
                    {save.endlessBest > 0 ? `Best ${formatScore(save.endlessBest)}` : 'No run yet'}
                  </>
                ) : featureRecord ? (
                  <>
                    <TrophyIcon />
                    Best {formatScore(featureRecord.score)} · Rank {featureRecord.rank}
                  </>
                ) : (
                  <>
                    <SparkIcon />
                    {formatDistance(feature.length)} · not yet crossed
                  </>
                )}
                <ArrowRightIcon className="next-card-arrow" />
              </span>
            </div>
          </button>
        </aside>
      </div>

      <footer className="menu-foot">
        <span>
          <kbd>A</kbd>
          <kbd>D</kbd> steer
        </span>
        <span>
          <kbd>Space</kbd> jump
        </span>
        <span>
          <kbd>Shift</kbd> surge
        </span>
        <span className="menu-foot-note">3D WebGL · keyboard, mouse-free touch controls</span>
      </footer>
    </section>
  );
}
