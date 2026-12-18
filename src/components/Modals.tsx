import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { getTrail } from '../game/levels';
import type { Mode, Rank, RunResult, Trail, TrailRecord } from '../game/types';
import { formatDistance, formatPercent, formatScore, formatTime } from '../lib/format';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  CrystalIcon,
  HoopIcon,
  HullIcon,
  InfinityIcon,
  JumpIcon,
  SoundOffIcon,
  SoundOnIcon,
  SparkIcon,
  TrophyIcon,
  WarningIcon,
  WindIcon,
} from './Icons';

/** Focus a freshly opened dialog without letting the browser scroll its overlay. */
function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const overlay = node.closest('.overlay');
    if (overlay) overlay.scrollTop = 0;
    node.focus({ preventScroll: true });
  }, []);
  return ref;
}

function BackdropClose({
  onClose,
  children,
}: {
  onClose: () => void;
  children: ReactNode;
}) {
  const onBackdrop = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.target === event.currentTarget) onClose();
  };
  return (
    <div className="overlay" role="presentation" onClick={onBackdrop}>
      {children}
    </div>
  );
}

function SoundButton({
  soundOn,
  onToggleSound,
  className = '',
}: {
  soundOn: boolean;
  onToggleSound: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      onClick={onToggleSound}
      aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
      aria-pressed={!soundOn}
    >
      {soundOn ? <SoundOnIcon /> : <SoundOffIcon />}
    </button>
  );
}

// ------------------------------------------------------------------ how to

const GUIDE_ITEMS: Array<{
  icon: (props: { className?: string }) => ReactNode;
  tone: string;
  name: string;
  tag: string;
  detail: string;
}> = [
  {
    icon: CrystalIcon,
    tone: 'gold',
    name: 'Sunstone',
    tag: '+50 × Tempo',
    detail: 'Crystal lines trace a flow across the trail. Every one you grab adds a Tempo link.',
  },
  {
    icon: WindIcon,
    tone: 'mint',
    name: 'Gale wisp',
    tag: '+40 gale',
    detail: 'A mint orb of captured wind. Drink it to refill your gale meter for a surge.',
  },
  {
    icon: HoopIcon,
    tone: 'teal',
    name: 'Wind hoop',
    tag: '+22 gale',
    detail: 'Thread the ring for score and Tempo. Thread the dead centre for a THREADED bonus.',
  },
  {
    icon: WarningIcon,
    tone: 'rose',
    name: 'Boulder',
    tag: 'Steer around',
    detail: 'Too tall to jump. Skim past close for a close call: +16 gale and bonus score.',
  },
  {
    icon: BoltIcon,
    tone: 'rose',
    name: 'Crystal bar & rift',
    tag: 'Jump or steer',
    detail: 'Low hazards can be hopped with a well-timed jump, or simply steered around.',
  },
  {
    icon: JumpIcon,
    tone: 'rose',
    name: 'Chasm',
    tag: 'Jump!',
    detail: 'A full-width split in the trail. Jump it and follow the crystal arc for a leap bonus.',
  },
];

export function HowToModal({ onClose }: { onClose: () => void }) {
  const dialogRef = useDialogFocus<HTMLElement>();
  return (
    <BackdropClose onClose={onClose}>
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="modal howto-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="howto-title"
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close how to play">
          <CloseIcon />
        </button>
        <header className="modal-head">
          <p className="eyebrow">
            <span className="eyebrow-mark">
              <SparkIcon />
            </span>
            Field guide
          </p>
          <h2 id="howto-title">How to ride the wind</h2>
          <p className="modal-lede">
            The solar sail catches every gust you give it. Steer wide, read the rocks early, and
            string clean pickups together to raise your Tempo.
          </p>
        </header>

        <div className="howto-controls">
          <article className="howto-control">
            <div className="howto-control-icon">
              <span className="kbd-pair">
                <kbd>A</kbd>
                <kbd>D</kbd>
              </span>
            </div>
            <h3>Steer</h3>
            <p>
              Glide left and right with <kbd>A</kbd> <kbd>D</kbd> or <kbd>←</kbd> <kbd>→</kbd>. On
              touch, hold the arrow buttons or drag anywhere on the sky.
            </p>
          </article>
          <article className="howto-control">
            <div className="howto-control-icon howto-control-icon-warm">
              <JumpIcon />
            </div>
            <h3>Jump</h3>
            <p>
              Press <kbd>Space</kbd>, <kbd>W</kbd> or <kbd>↑</kbd> to hop crystal bars and sail
              clean over rifts and chasms.
            </p>
          </article>
          <article className="howto-control">
            <div className="howto-control-icon howto-control-icon-mint">
              <WindIcon />
            </div>
            <h3>Surge</h3>
            <p>
              Hold <kbd>Shift</kbd> to burn gale and surge at +34% speed. Hoops, wisps, leaps and
              close calls refill the meter.
            </p>
          </article>
        </div>

        <div className="guide-section">
          <div className="guide-heading">
            <h3>Know the trail</h3>
            <span>Six things share the sand with you</span>
          </div>
          <div className="guide-grid">
            {GUIDE_ITEMS.map((item) => (
              <article className={`guide-item guide-item-${item.tone}`} key={item.name}>
                <div className="guide-icon">{item.icon({})}</div>
                <div className="guide-copy">
                  <div className="guide-title">
                    <h4>{item.name}</h4>
                    <span className="guide-tag">{item.tag}</span>
                  </div>
                  <p>{item.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="howto-rules">
          <div className="rule-row">
            <span className="rule-badge rule-gold">TEMPO</span>
            <p>
              Every 5 clean pickups raises Tempo by one, up to <strong>×5</strong>. A hit drops it
              back to ×1.
            </p>
          </div>
          <div className="rule-row">
            <span className="rule-badge rule-rose">HULL</span>
            <p>
              You carry 3 sails. Each crash costs one and gives you a moment of shield. Lose all
              three and the run ends.
            </p>
          </div>
          <div className="rule-row">
            <span className="rule-badge rule-teal">RANKS</span>
            <p>
              <strong>S</strong>: finish with no hits and at least 75% of the sunstones.{' '}
              <strong>A</strong>: finish with one hit or less. <strong>B</strong>: any finish.
            </p>
          </div>
        </div>

        <div className="howto-footer">
          <p>
            <kbd>Esc</kbd> or <kbd>P</kbd> pauses. <kbd>M</kbd> mutes. A trail takes about a minute.
          </p>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Got it
            <ArrowRightIcon />
          </button>
        </div>
      </section>
    </BackdropClose>
  );
}

// ---------------------------------------------------------------- briefing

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

export function BriefingModal({
  trail,
  mode,
  record,
  soundOn,
  onStart,
  onBack,
  onToggleSound,
}: {
  trail: Trail;
  mode: Mode;
  record?: TrailRecord;
  soundOn: boolean;
  onStart: () => void;
  onBack: () => void;
  onToggleSound: () => void;
}) {
  const dialogRef = useDialogFocus<HTMLElement>();
  const endless = mode === 'endless';
  return (
    <div className="overlay">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="modal briefing-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="briefing-title"
      >
        <div className="briefing-top">
          <div className="chip-row">
            <span className="chip chip-warm">{trail.chapter}</span>
            <span className="chip">{endless ? 'Endless mode' : formatDistance(trail.length)}</span>
            {!endless && (
              <span className="chip chip-pips">
                Danger <DangerPips danger={trail.danger} />
              </span>
            )}
          </div>
          <SoundButton soundOn={soundOn} onToggleSound={onToggleSound} />
        </div>

        <h2 id="briefing-title">{endless ? 'Endless Dunes' : trail.name}</h2>
        <p className="briefing-tagline">{trail.tagline}</p>
        <p className="briefing-story">{trail.blurb}</p>

        <div className="briefing-notes">
          <h3>Trail notes</h3>
          <ul>
            {trail.tips.map((tip, index) => (
              <li key={tip}>
                <span>{index + 1}</span>
                <p>{tip}</p>
              </li>
            ))}
          </ul>
        </div>

        {record && (
          <div className="briefing-best">
            <TrophyIcon />
            <span>
              Your best: <strong>{formatScore(record.score)}</strong> · Rank {record.rank}
            </span>
          </div>
        )}

        <div className="briefing-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
            <WindIcon />
            {endless ? 'Enter Endless Dunes' : 'Start the run'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            <ArrowLeftIcon />
            Trail map
          </button>
        </div>

        <p className="briefing-controls">
          <span>
            <kbd>A</kbd>
            <kbd>D</kbd> or <kbd>←</kbd>
            <kbd>→</kbd> steer
          </span>
          <span>
            <kbd>Space</kbd> jump
          </span>
          <span>
            <kbd>Shift</kbd> surge
          </span>
          <span className="briefing-controls-touch">Touch: hold arrows · tap JUMP and SURGE</span>
        </p>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------- pause

export function PauseModal({
  trail,
  mode,
  soundOn,
  onResume,
  onRestart,
  onLeave,
  onToggleSound,
}: {
  trail: Trail;
  mode: Mode;
  soundOn: boolean;
  onResume: () => void;
  onRestart: () => void;
  onLeave: () => void;
  onToggleSound: () => void;
}) {
  const dialogRef = useDialogFocus<HTMLElement>();
  return (
    <div className="overlay">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="modal pause-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
      >
        <div className="pause-orb" aria-hidden="true">
          <WindIcon />
        </div>
        <p className="eyebrow eyebrow-center">Wind held</p>
        <h2 id="pause-title">Take a breather.</h2>
        <p className="pause-copy">
          You are on <strong>{mode === 'endless' ? 'Endless Dunes' : trail.name}</strong>. The dunes
          will wait.
        </p>

        <div className="pause-actions">
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onResume}>
            Catch the wind
            <ArrowRightIcon />
          </button>
          <div className="pause-actions-row">
            <button type="button" className="btn btn-ghost" onClick={onRestart}>
              Restart run
            </button>
            <button type="button" className="btn btn-ghost" onClick={onLeave}>
              <ArrowLeftIcon />
              Trail map
            </button>
          </div>
        </div>

        <div className="pause-tools">
          <div className="pause-legend">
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
          </div>
          <SoundButton soundOn={soundOn} onToggleSound={onToggleSound} />
        </div>
        <p className="pause-hint">
          <kbd>Esc</kbd> resumes · <kbd>P</kbd> pauses · <kbd>M</kbd> mutes
        </p>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ result

function useCountUp(target: number, duration = 950): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || target <= 0) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setValue(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

const RANK_CAPTION: Record<Rank, string> = {
  S: 'No hits · at least 75% of the sunstones',
  A: 'Finished with one hit or less',
  B: 'Finished — the beacon wakes',
};

export function ResultModal({
  trail,
  mode,
  result,
  newBest,
  firstClear,
  bestScore,
  nextTrail,
  unlockedTrailId,
  unlockedEndless,
  onNextTrail,
  onReplay,
  onMap,
}: {
  trail: Trail;
  mode: Mode;
  result: RunResult;
  newBest: boolean;
  firstClear: boolean;
  bestScore: number | null;
  nextTrail: Trail | null;
  unlockedTrailId: string | null;
  unlockedEndless: boolean;
  onNextTrail: () => void;
  onReplay: () => void;
  onMap: () => void;
}) {
  const dialogRef = useDialogFocus<HTMLElement>();
  const shownScore = useCountUp(result.score);
  const endless = mode === 'endless';
  const won = result.completed;
  const rank = result.rank;

  const kicker = endless
    ? 'Endless Dunes'
    : won
      ? trail.index === 4
        ? 'The Long Dusk ends'
        : `${trail.chapter} complete`
      : 'Run ended';

  const title = endless
    ? newBest
      ? 'A new horizon.'
      : 'The dunes go on.'
    : !won
      ? 'The dark takes the sail.'
      : rank === 'S'
        ? 'A flawless crossing.'
        : trail.index === 4
          ? 'Dawn breaks over Sahar.'
          : 'The beacon wakes.';

  const narrative = endless
    ? newBest
      ? `You rode ${formatDistance(result.distance)} before the dark caught up. That is your farthest run yet.`
      : `You rode ${formatDistance(result.distance)} on this run. The trail keeps unfolding — go again and push the line further.`
    : won
      ? trail.debrief
      : 'Three sails are gone. Read the rocks earlier, save a jump for chasms, and try the trail again. The beacon is still waiting.';

  const rankCaption = endless
    ? newBest
      ? 'New endless best'
      : `Best ${formatScore(bestScore ?? result.score)}`
    : won && rank
      ? RANK_CAPTION[rank]
      : 'All three sails spent';

  const stats: Array<{ label: string; value: string }> = [
    endless
      ? { label: 'Distance', value: formatDistance(result.distance) }
      : { label: 'Sunstones', value: `${result.crystals}/${result.totalCrystals} · ${formatPercent(result.crystalPct)}` },
    { label: 'Wind hoops', value: String(result.hoops) },
    { label: 'Close calls', value: String(result.nearMisses) },
    { label: 'Best Tempo', value: `×${result.bestMult}` },
    endless
      ? { label: 'Sunstones', value: String(result.crystals) }
      : { label: 'Sails left', value: `${result.sails}/3` },
    { label: 'Run time', value: formatTime(result.time) },
  ];

  const nextName = unlockedTrailId ? getTrail(unlockedTrailId).name : null;

  return (
    <div className="overlay overlay-result">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className={`modal result-card${won ? '' : ' is-lost'}${endless ? ' is-endless' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="result-title"
      >
        <div className="result-sparkles" aria-hidden="true">
          <SparkIcon className="result-spark s1" />
          <SparkIcon className="result-spark s2" />
          <SparkIcon className="result-spark s3" />
        </div>

        <p className="eyebrow eyebrow-center">{kicker}</p>
        <h2 id="result-title">{title}</h2>

        <div className="result-hero">
          <div
            className={`rank-medallion ${
              endless ? 'rank-endless' : won && rank ? `rank-${rank.toLowerCase()}` : 'rank-lost'
            }`}
            aria-label={
              endless ? 'Endless run' : won && rank ? `Rank ${rank}` : 'No rank — wrecked'
            }
          >
            <span className="rank-orbit" aria-hidden="true" />
            {endless ? (
              <>
                <InfinityIcon />
                <em>Endless</em>
              </>
            ) : won && rank ? (
              <>
                <strong>{rank}</strong>
                <em>Rank</em>
              </>
            ) : (
              <>
                <WarningIcon />
                <em>Wrecked</em>
              </>
            )}
          </div>

          <div className="result-score">
            <span>{endless ? 'Final score' : won ? 'Final score' : 'Score before the wreck'}</span>
            <strong>{formatScore(shownScore)}</strong>
            <em>
              {won
                ? `Includes +${formatScore(result.bonus)} bonus · clear +${result.bonusClear} · sails +${result.bonusSails} · clean +${result.bonusNoHit}`
                : 'No completion bonus on this run'}
            </em>
            {(newBest || (bestScore != null && !endless)) && (
              <span className={`result-best${newBest ? ' is-new' : ''}`}>
                {newBest
                  ? firstClear
                    ? 'First clear'
                    : endless
                      ? 'New endless best'
                      : 'New best'
                  : `Best ${formatScore(bestScore ?? 0)}`}
              </span>
            )}
          </div>
        </div>

        <p className="rank-caption">{rankCaption}</p>
        <p className="result-narrative">{narrative}</p>

        <dl className="result-stats">
          {stats.map((stat) => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>

        {(nextName || unlockedEndless) && (
          <div className="result-unlock">
            <SparkIcon />
            <span>
              {nextName && (
                <>
                  New trail unlocked: <strong>{nextName}</strong>
                </>
              )}
              {nextName && unlockedEndless && ' · '}
              {unlockedEndless && (
                <>
                  New mode unlocked: <strong>Endless Dunes</strong>
                </>
              )}
            </span>
          </div>
        )}

        {endless && (
          <p className="result-footnote">
            <HullIcon />
            Endless Dunes never finishes. Wrecking ends the run and saves your best score.
          </p>
        )}
        {!endless && trail.index === 4 && won && (
          <p className="result-footnote">
            <CheckIcon />
            Every beacon is lit and dawn has returned. Replay any trail to chase a higher rank or
            try Endless Dunes.
          </p>
        )}

        <div className="result-actions">
          {endless ? (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={onReplay}>
                <span>Ride again</span>
                <ArrowRightIcon />
              </button>
              <div className="result-actions-row">
                <button type="button" className="btn btn-ghost" onClick={onMap}>
                  Trail map
                </button>
              </div>
            </>
          ) : won && nextTrail ? (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={onNextTrail}>
                <span>Next trail · {nextTrail.name}</span>
                <ArrowRightIcon />
              </button>
              <div className="result-actions-row">
                <button type="button" className="btn btn-ghost" onClick={onReplay}>
                  Run it again
                </button>
                <button type="button" className="btn btn-ghost" onClick={onMap}>
                  Trail map
                </button>
              </div>
            </>
          ) : won ? (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={onMap}>
                Back to trail map
                <ArrowRightIcon />
              </button>
              <div className="result-actions-row">
                <button type="button" className="btn btn-ghost" onClick={onReplay}>
                  Ride the Spire again
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={onReplay}>
                <span>Try again</span>
                <ArrowRightIcon />
              </button>
              <div className="result-actions-row">
                <button type="button" className="btn btn-ghost" onClick={onMap}>
                  Trail map
                </button>
              </div>
            </>
          )}
        </div>

        {trail.index === 4 && !endless && won && (
          <p className="result-foot-small">
            <ClockIcon />
            {formatScore(result.score)} points in {formatTime(result.time)}
          </p>
        )}
      </section>
    </div>
  );
}
