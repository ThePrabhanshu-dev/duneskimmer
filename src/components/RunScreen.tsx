import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { AudioEngine } from '../game/audio';
import { GameEngine, InputController } from '../game/engine';
import type { Mode, RunEvent, RunResult, RunView, Trail } from '../game/types';
import { formatDistance, formatScore } from '../lib/format';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  HullIcon,
  JumpIcon,
  PauseIcon,
  SunMark,
  WindIcon,
} from './Icons';

interface RunScreenProps {
  trail: Trail;
  mode: Mode;
  seed: number;
  autoStart: boolean;
  paused: boolean;
  bestScore: number;
  audio: AudioEngine;
  onEngine: (engine: GameEngine | null) => void;
  onRaceStart: () => void;
  onFinish: (result: RunResult) => void;
  onPause: () => void;
  onLeave: () => void;
}

const COUNTDOWN_LABELS = ['3', '2', '1', 'GO!'] as const;

export function RunScreen({
  trail,
  mode,
  seed,
  autoStart,
  paused,
  bestScore,
  audio,
  onEngine,
  onRaceStart,
  onFinish,
  onPause,
  onLeave,
}: RunScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<InputController | null>(null);
  if (!controllerRef.current) controllerRef.current = new InputController();
  const engineRef = useRef<GameEngine | null>(null);

  const scoreRef = useRef<HTMLElement | null>(null);
  const multRef = useRef<HTMLDivElement | null>(null);
  const multStrongRef = useRef<HTMLElement | null>(null);
  const sailsRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<HTMLSpanElement | null>(null);
  const distRef = useRef<HTMLSpanElement | null>(null);
  const metaRightRef = useRef<HTMLSpanElement | null>(null);
  const galeRef = useRef<HTMLDivElement | null>(null);
  const galeFillRef = useRef<HTMLDivElement | null>(null);
  const galeTextRef = useRef<HTMLSpanElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const calloutBigRef = useRef<HTMLDivElement | null>(null);
  const calloutFeedRef = useRef<HTMLDivElement | null>(null);
  const vignetteRef = useRef<HTMLDivElement | null>(null);

  const dragRef = useRef<{ id: number; startX: number } | null>(null);
  const timersRef = useRef<number[]>([]);
  const calloutTimersRef = useRef<number[]>([]);
  const countdownStartedRef = useRef(false);
  const hitFlashUntilRef = useRef(0);
  const prevRef = useRef({ score: -1, mult: 1, sails: 3 });
  const stageRef = useRef<'idle' | 'countdown' | 'racing'>('idle');
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const onRaceStartRef = useRef(onRaceStart);
  onRaceStartRef.current = onRaceStart;
  const onEngineRef = useRef(onEngine);
  onEngineRef.current = onEngine;

  const [countLabel, setCountLabel] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  // ------------------------------------------------------------- HUD writes

  const updateHud = useCallback((view: RunView) => {
    const prev = prevRef.current;
    if (scoreRef.current && prev.score !== view.score) {
      scoreRef.current.textContent = formatScore(view.score);
      prev.score = view.score;
    }
    if (prev.mult !== view.multiplier) {
      prev.mult = view.multiplier;
      if (multStrongRef.current) multStrongRef.current.textContent = `×${view.multiplier}`;
      const el = multRef.current;
      if (el) {
        el.dataset.mult = String(view.multiplier);
        el.classList.remove('is-pop');
        void el.offsetWidth;
        el.classList.add('is-pop');
      }
    }
    if (prev.sails !== view.sails) {
      prev.sails = view.sails;
      const wrap = sailsRef.current;
      if (wrap) {
        Array.from(wrap.children).forEach((child, i) => {
          child.classList.toggle('is-lost', i >= view.sails);
        });
      }
    }
    if (galeFillRef.current) galeFillRef.current.style.width = `${view.gale.toFixed(1)}%`;
    if (galeTextRef.current) galeTextRef.current.textContent = String(Math.round(view.gale));
    const galeEl = galeRef.current;
    if (galeEl) {
      galeEl.classList.toggle('is-charged', view.gale >= 25);
      galeEl.classList.toggle('is-surging', view.surging);
    }
    const endless = modeRef.current === 'endless';
    if (fillRef.current) {
      fillRef.current.style.width = `${(endless ? (view.s % 500) / 500 : view.progress) * 100}%`;
    }
    if (markerRef.current) markerRef.current.style.left = `${view.progress * 100}%`;
    if (distRef.current) {
      distRef.current.textContent = endless
        ? formatDistance(view.s)
        : `${formatDistance(view.s)} / ${formatDistance(view.length)}`;
    }
    if (metaRightRef.current) {
      metaRightRef.current.textContent = endless
        ? `Best ${formatScore(bestScoreRef.current)}`
        : `${Math.round(view.progress * 100)}%`;
    }
    if (speedRef.current) speedRef.current.textContent = String(Math.round(view.speed * 3.6));
    if (vignetteRef.current) {
      vignetteRef.current.classList.toggle('is-hit', performance.now() < hitFlashUntilRef.current);
    }
  }, []);

  // -------------------------------------------------------------- callouts

  const pushCallout = useCallback((text: string, tone: string, big = false) => {
    const host = big ? calloutBigRef.current : calloutFeedRef.current;
    if (!host) return;
    if (big) {
      host.replaceChildren();
    } else {
      while (host.children.length >= 4) host.firstElementChild?.remove();
    }
    const el = document.createElement('span');
    el.className = `callout callout-${tone}${big ? ' is-big' : ''}`;
    el.textContent = text;
    host.appendChild(el);
    const timer = window.setTimeout(
      () => {
        el.remove();
        calloutTimersRef.current = calloutTimersRef.current.filter((t) => t !== timer);
      },
      big ? 1150 : 760,
    );
    calloutTimersRef.current.push(timer);
  }, []);

  const handleRunEvent = useCallback(
    (ev: RunEvent) => {
      switch (ev.type) {
        case 'crystal':
          pushCallout(`+${ev.value}`, 'gold');
          break;
        case 'wisp':
          pushCallout('GALE +40', 'mint');
          break;
        case 'hoop':
          if (ev.tight) pushCallout(`THREADED +${ev.value}`, 'teal', true);
          else pushCallout(`HOOP +${ev.value}`, 'teal');
          break;
        case 'near':
          pushCallout(`CLOSE CALL +${ev.value}`, 'cream');
          break;
        case 'leap':
          pushCallout(`LEAP +${ev.value}`, 'mint');
          break;
        case 'tempo':
          pushCallout(`TEMPO ×${ev.mult}`, 'gold', true);
          break;
        case 'hit':
          hitFlashUntilRef.current = performance.now() + 430;
          pushCallout('HULL HIT', 'rose', true);
          break;
        case 'surgeStart':
          pushCallout('GALE SURGE', 'mint', true);
          break;
        case 'finish':
          pushCallout('TRAIL CLEAR', 'gold', true);
          break;
        case 'wreck':
          hitFlashUntilRef.current = performance.now() + 900;
          pushCallout('WRECKED', 'rose', true);
          break;
        default:
          break;
      }
    },
    [pushCallout],
  );

  // --------------------------------------------------------------- engine

  useEffect(() => {
    const canvas = canvasRef.current;
    const controller = controllerRef.current;
    if (!canvas || !controller) return;
    let engine: GameEngine;
    try {
      engine = new GameEngine({
        canvas,
        trail,
        mode,
        seed,
        audio: audioRef.current,
        controller,
      });
    } catch (error) {
      console.error('DUNESKIMMER could not start the WebGL renderer.', error);
      setFatal(
        'This browser could not start the 3D canvas. Try a newer version of Chrome, Edge, Firefox or Safari with WebGL turned on.',
      );
      return;
    }
    engineRef.current = engine;
    engine.onHud = updateHud;
    engine.onEvent = handleRunEvent;
    engine.onFinish = (result) => onFinishRef.current(result);
    onEngineRef.current(engine);
    engine.setPaused(pausedRef.current);
    engine.begin();

    const onResize = (): void => engine.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(onResize);
      observer.observe(canvas);
    }

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      observer?.disconnect();
      onEngineRef.current(null);
      engine.dispose();
      engineRef.current = null;
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
      calloutTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      calloutTimersRef.current = [];
    };
  }, [trail, mode, seed, updateHud, handleRunEvent]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  // ------------------------------------------------------------- countdown

  const beginCountdown = useCallback(() => {
    if (countdownStartedRef.current) return;
    countdownStartedRef.current = true;
    stageRef.current = 'countdown';
    setCountLabel(COUNTDOWN_LABELS[0]);
    audioRef.current.playSfx('countdown');
    const timers = timersRef.current;
    timers.push(
      window.setTimeout(() => {
        setCountLabel(COUNTDOWN_LABELS[1]);
        audioRef.current.playSfx('countdown');
      }, 640),
    );
    timers.push(
      window.setTimeout(() => {
        setCountLabel(COUNTDOWN_LABELS[2]);
        audioRef.current.playSfx('countdown');
      }, 1280),
    );
    timers.push(
      window.setTimeout(() => {
        setCountLabel(COUNTDOWN_LABELS[3]);
        audioRef.current.playSfx('countdownGo');
        stageRef.current = 'racing';
        engineRef.current?.go();
        onRaceStartRef.current();
      }, 1920),
    );
    timers.push(window.setTimeout(() => setCountLabel(null), 2560));
  }, []);

  useEffect(() => {
    if (autoStart) beginCountdown();
  }, [autoStart, beginCountdown]);

  // ---------------------------------------------------------------- input

  const hold = (down: () => void, up: () => void) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best effort.
      }
      down();
    },
    onPointerUp: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      up();
    },
    onPointerCancel: () => up(),
    onLostPointerCapture: () => up(),
    onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => event.preventDefault(),
  });

  const onSurfacePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'mouse') return;
    if (stageRef.current !== 'racing' || pausedRef.current) return;
    dragRef.current = { id: event.pointerId, startX: event.clientX };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore capture failures.
    }
    controllerRef.current?.setDrag(0);
  };
  const onSurfacePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    controllerRef.current?.setDrag((event.clientX - drag.startX) / 72);
  };
  const onSurfacePointerEnd = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    dragRef.current = null;
    controllerRef.current?.setDrag(0);
  };

  // ---------------------------------------------------------------- render

  if (fatal) {
    return (
      <div className="run-fatal" role="alert">
        <SunMark className="fatal-mark" />
        <h1>The wind could not rise.</h1>
        <p>{fatal}</p>
        <button type="button" className="btn btn-primary" onClick={onLeave}>
          Back to trail map
        </button>
      </div>
    );
  }

  return (
    <div className="run-screen">
      <div
        className="stage-surface"
        onPointerDown={onSurfacePointerDown}
        onPointerMove={onSurfacePointerMove}
        onPointerUp={onSurfacePointerEnd}
        onPointerCancel={onSurfacePointerEnd}
      >
        <canvas ref={canvasRef} className="stage-canvas" aria-label={`${trail.name} gameplay in 3D`} />
        <div ref={vignetteRef} className="hit-vignette" aria-hidden="true" />
      </div>

      <div className="hud">
        <div className="hud-top">
          <div className="hud-left">
            <div className="hud-trail">
              <span className="hud-kicker">{mode === 'endless' ? 'Endless' : trail.chapter}</span>
              <strong>{trail.name}</strong>
            </div>
            <div className="hud-sails" ref={sailsRef} role="img" aria-label="Hull sails remaining">
              {[0, 1, 2].map((i) => (
                <span className="sail" key={i}>
                  <HullIcon />
                </span>
              ))}
            </div>
          </div>

          <div className={`hud-progress${mode === 'endless' ? ' is-endless' : ''}`}>
            <div className="hud-progress-track">
              <div className="hud-progress-fill" ref={fillRef} />
              <span className="hud-progress-marker" ref={markerRef} />
            </div>
            <div className="hud-progress-meta">
              <span ref={distRef}>0 m</span>
              <span ref={metaRightRef}>0%</span>
            </div>
          </div>

          <div className="hud-right">
            <div className="hud-score">
              <span className="hud-kicker">Score</span>
              <strong ref={scoreRef}>0</strong>
            </div>
            <div className="hud-mult" ref={multRef} data-mult="1" title="Tempo multiplier">
              <span>Tempo</span>
              <strong ref={multStrongRef}>×1</strong>
            </div>
            <button type="button" className="hud-icon-btn hud-pause" onClick={onPause} aria-label="Pause run">
              <PauseIcon />
            </button>
          </div>
        </div>

        <div className="hud-bottom">
          <div className="hud-gale" ref={galeRef} title="Gale meter">
            <div className="hud-gale-head">
              <span className="hud-kicker">
                <WindIcon />
                Gale
              </span>
              <strong>
                <span ref={galeTextRef}>35</span>
                <em>%</em>
              </strong>
            </div>
            <div className="hud-gale-track">
              <div className="hud-gale-fill" ref={galeFillRef} />
              <span className="hud-gale-ticks" aria-hidden="true" />
            </div>
            <span className="hud-gale-hint">
              <kbd>Shift</kbd> hold to surge
            </span>
          </div>
          <div className="hud-speed">
            <span className="hud-kicker">Wind speed</span>
            <strong>
              <span ref={speedRef}>0</span>
              <em>km/h</em>
            </strong>
          </div>
        </div>
      </div>

      <div className="callout-big" ref={calloutBigRef} aria-hidden="true" />
      <div className="callout-feed" ref={calloutFeedRef} aria-hidden="true" />

      <div className="touch-controls">
        <div className="touch-steer">
          <button
            type="button"
            className="touch-btn touch-steer-btn"
            aria-label="Steer left"
            {...hold(
              () => controllerRef.current?.setDirection('left', true),
              () => controllerRef.current?.setDirection('left', false),
            )}
          >
            <ChevronLeftIcon />
          </button>
          <button
            type="button"
            className="touch-btn touch-steer-btn"
            aria-label="Steer right"
            {...hold(
              () => controllerRef.current?.setDirection('right', true),
              () => controllerRef.current?.setDirection('right', false),
            )}
          >
            <ChevronRightIcon />
          </button>
        </div>
        <div className="touch-actions">
          <button
            type="button"
            className="touch-btn touch-surge"
            aria-label="Hold to surge"
            {...hold(
              () => controllerRef.current?.setSurge(true),
              () => controllerRef.current?.setSurge(false),
            )}
          >
            <WindIcon />
            <span>Surge</span>
          </button>
          <button
            type="button"
            className="touch-btn touch-jump"
            aria-label="Jump"
            {...hold(
              () => controllerRef.current?.pressJump(),
              () => controllerRef.current?.releaseJump(),
            )}
          >
            <JumpIcon />
            <span>Jump</span>
          </button>
        </div>
      </div>

      {countLabel && (
        <div
          className={`countdown${countLabel === 'GO!' ? ' is-go' : ''}`}
          role="status"
          aria-live="assertive"
        >
          <div className="countdown-sun" key={countLabel}>
            <span>{countLabel}</span>
          </div>
          <p>{countLabel === 'GO!' ? 'Catch the wind!' : 'Read the trail…'}</p>
        </div>
      )}
    </div>
  );
}
