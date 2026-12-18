import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SoundOffIcon, SoundOnIcon, SunMark } from './components/Icons';
import { MenuScreen } from './components/MenuScreen';
import {
  BriefingModal,
  HowToModal,
  PauseModal,
  ResultModal,
} from './components/Modals';
import { RunScreen } from './components/RunScreen';
import { TrailScreen } from './components/TrailScreen';
import { getAudio } from './game/audio';
import type { DebugKey, GameEngine } from './game/engine';
import { ENDLESS_TRAIL, TRAILS, getNextTrail, getTrail } from './game/levels';
import type { Mode, RunResult, RunView, SaveData } from './game/types';
import {
  firstUnlockedTrailId,
  getBrowserStorage,
  loadSave,
  recordRun,
  writeSave,
} from './lib/save';

type Screen = 'menu' | 'trails' | 'run';

interface ActiveRun {
  trailId: string;
  mode: Mode;
  seed: number;
  key: number;
}

interface ResultState {
  trailId: string;
  mode: Mode;
  result: RunResult;
  newBest: boolean;
  firstClear: boolean;
  bestScore: number | null;
  unlockedTrailId: string | null;
  unlockedEndless: boolean;
}

interface DevApi {
  version: number;
  getScreen: () => Screen;
  getSelected: () => string;
  getSave: () => SaveData;
  getPaused: () => boolean;
  getBriefingOpen: () => boolean;
  getResultOpen: () => boolean;
  getRun: () => RunView | null;
  setAuto: (auto: boolean) => void;
  setKey: (key: DebugKey, down: boolean) => void;
}

export default function App() {
  const audio = useMemo(() => getAudio(), []);
  const [save, setSave] = useState<SaveData>(() => loadSave(getBrowserStorage()));
  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial = loadSave(getBrowserStorage());
    const allCleared = TRAILS.every((trail) => initial.records[trail.id]);
    return allCleared ? ENDLESS_TRAIL.id : firstUnlockedTrailId(initial);
  });
  const [screen, setScreen] = useState<Screen>('menu');
  const [activeRun, setActiveRun] = useState<ActiveRun | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [autoStart, setAutoStart] = useState(false);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<ResultState | null>(null);
  const [howto, setHowto] = useState(false);
  const [audioReady, setAudioReady] = useState(false);

  const saveRef = useRef(save);
  saveRef.current = save;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const activeRunRef = useRef(activeRun);
  activeRunRef.current = activeRun;
  const briefingOpenRef = useRef(briefingOpen);
  briefingOpenRef.current = briefingOpen;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resultRef = useRef(result);
  resultRef.current = result;
  const engineRef = useRef<GameEngine | null>(null);
  const raceLiveRef = useRef(false);
  const runSeq = useRef(0);

  const soundOn = !save.muted;

  // ------------------------------------------------------------- persistence

  const commitSave = useCallback((next: SaveData) => {
    saveRef.current = next;
    setSave(next);
    writeSave(next, getBrowserStorage());
  }, []);

  const toggleSound = useCallback(() => {
    const muted = !saveRef.current.muted;
    audio.setMuted(muted);
    if (!muted) audio.playSfx('ui');
    commitSave({ ...saveRef.current, muted });
  }, [audio, commitSave]);

  // ------------------------------------------------------------------ audio

  useEffect(() => {
    audio.setMuted(saveRef.current.muted);
  }, [audio]);

  useEffect(() => {
    const unlock = (): void => {
      audio.unlock();
      setAudioReady(true);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [audio]);

  useEffect(() => {
    if (!audioReady) return;
    if (screen === 'menu') {
      audio.startMusic('dawn');
    } else if (screen === 'trails') {
      audio.startMusic(getTrail(selectedId).mood);
    } else {
      audio.stopMusic();
    }
  }, [audio, audioReady, screen, selectedId]);

  // ---------------------------------------------------------------- actions

  const openHowTo = useCallback(() => {
    audio.playSfx('ui');
    setHowto(true);
  }, [audio]);

  const closeHowTo = useCallback(() => {
    audio.playSfx('uiBack');
    setHowto(false);
  }, [audio]);

  const openMap = useCallback(() => {
    audio.unlock();
    audio.playSfx('ui');
    const current = saveRef.current;
    const allCleared = TRAILS.every((trail) => current.records[trail.id]);
    setSelectedId(allCleared ? ENDLESS_TRAIL.id : firstUnlockedTrailId(current));
    setScreen('trails');
  }, [audio]);

  const goMenu = useCallback(() => {
    audio.playSfx('uiBack');
    setScreen('menu');
  }, [audio]);

  const selectTrail = useCallback(
    (id: string) => {
      audio.playSfx('ui');
      setSelectedId(id);
    },
    [audio],
  );

  const launchRun = useCallback(
    (trailId: string, mode: Mode, withBriefing: boolean, freshSeed = false) => {
      audio.unlock();
      audio.playSfx('ui');
      runSeq.current += 1;
      const trail = getTrail(trailId);
      const seed =
        mode === 'endless' || freshSeed
          ? (trail.seed + runSeq.current * 7919) >>> 0
          : trail.seed;
      raceLiveRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      setResult(null);
      setSelectedId(trailId);
      setActiveRun({ trailId, mode, seed, key: runSeq.current });
      setBriefingOpen(withBriefing);
      setAutoStart(!withBriefing);
      setScreen('run');
    },
    [audio],
  );

  const startFromBriefing = useCallback(() => {
    audio.playSfx('ui');
    setBriefingOpen(false);
    setAutoStart(true);
  }, [audio]);

  const leaveRun = useCallback(
    (to: 'trails' | 'menu' = 'trails') => {
      audio.playSfx('uiBack');
      raceLiveRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      setBriefingOpen(false);
      setAutoStart(false);
      setResult(null);
      setActiveRun(null);
      setScreen(to);
    },
    [audio],
  );

  const pauseGame = useCallback(() => {
    if (!raceLiveRef.current || pausedRef.current) return;
    pausedRef.current = true;
    setPaused(true);
    audio.playSfx('ui');
    audio.stopMusic();
  }, [audio]);

  const resumeGame = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
    audio.playSfx('ui');
    const run = activeRunRef.current;
    if (run) audio.startMusic(getTrail(run.trailId).mood);
  }, [audio]);

  const handleEngine = useCallback((engine: GameEngine | null) => {
    engineRef.current = engine;
  }, []);

  const handleRaceStart = useCallback(() => {
    raceLiveRef.current = true;
  }, []);

  const handleFinish = useCallback(
    (runResult: RunResult) => {
      const run = activeRunRef.current;
      if (!run) return;
      raceLiveRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      const outcome = recordRun(saveRef.current, run.trailId, run.mode, runResult);
      commitSave(outcome.save);
      if (outcome.unlockedTrailId || outcome.unlockedEndless) audio.playSfx('unlock');
      const bestScore =
        run.mode === 'endless'
          ? outcome.save.endlessBest
          : (outcome.save.records[run.trailId]?.score ?? null);
      setSelectedId(run.trailId);
      setResult({
        trailId: run.trailId,
        mode: run.mode,
        result: runResult,
        newBest: outcome.newBest,
        firstClear: outcome.firstClear,
        bestScore,
        unlockedTrailId: outcome.unlockedTrailId,
        unlockedEndless: outcome.unlockedEndless,
      });
    },
    [audio, commitSave],
  );

  const restartRun = useCallback(() => {
    const run = activeRunRef.current;
    if (!run) return;
    launchRun(run.trailId, run.mode, false, run.mode === 'endless');
  }, [launchRun]);

  const handleNextTrail = useCallback(() => {
    if (!result) return;
    const next = getNextTrail(result.trailId);
    if (next) launchRun(next.id, 'trail', true);
  }, [launchRun, result]);

  const handleReplay = useCallback(() => {
    if (!result) return;
    launchRun(result.trailId, result.mode, false, result.mode === 'endless');
  }, [launchRun, result]);

  const handleResultMap = useCallback(() => {
    audio.playSfx('ui');
    const last = resultRef.current;
    if (last) setSelectedId(last.trailId);
    raceLiveRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    setBriefingOpen(false);
    setAutoStart(false);
    setResult(null);
    setActiveRun(null);
    setScreen('trails');
  }, [audio]);

  // --------------------------------------------------- auto-pause on hide

  useEffect(() => {
    const onVisibility = (): void => {
      if (document.hidden && raceLiveRef.current) pauseGame();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pauseGame]);

  // ------------------------------------------------------------- dev hook

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const host = window as unknown as { __duneskimmer?: DevApi };
    const api: DevApi = {
      version: 1,
      getScreen: () => screenRef.current,
      getSelected: () => selectedIdRef.current,
      getSave: () => saveRef.current,
      getPaused: () => pausedRef.current,
      getBriefingOpen: () => briefingOpenRef.current,
      getResultOpen: () => resultRef.current !== null,
      getRun: () => engineRef.current?.run.view() ?? null,
      setAuto: (auto: boolean) => engineRef.current?.setAuto(auto),
      setKey: (key: DebugKey, down: boolean) => engineRef.current?.setKey(key, down),
    };
    host.__duneskimmer = api;
    return () => {
      if (host.__duneskimmer === api) delete host.__duneskimmer;
    };
  }, []);

  // -------------------------------------------------------------- keyboard

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const key = event.key;
      const engine = engineRef.current;

      if (key === 'm' || key === 'M') {
        if (!event.repeat) toggleSound();
        return;
      }

      if (howto) {
        if (key === 'Escape') {
          event.preventDefault();
          closeHowTo();
        }
        return;
      }

      if (screen === 'trails' && key === 'Escape') {
        event.preventDefault();
        goMenu();
        return;
      }

      if (screen !== 'run' || !engine) return;

      if (result) {
        if (key === 'Escape') {
          event.preventDefault();
          handleResultMap();
        }
        return;
      }

      if (briefingOpen) {
        if (key === 'Escape') {
          event.preventDefault();
          leaveRun('trails');
        } else if (key === 'Enter' && target?.tagName !== 'BUTTON') {
          event.preventDefault();
          startFromBriefing();
        }
        return;
      }

      if (paused) {
        if (key === 'Escape' || key === 'p' || key === 'P') {
          event.preventDefault();
          if (!event.repeat) resumeGame();
        }
        return;
      }

      if (!raceLiveRef.current) return;

      switch (key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          event.preventDefault();
          if (!event.repeat) engine.controller.setDirection('left', true);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          event.preventDefault();
          if (!event.repeat) engine.controller.setDirection('right', true);
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
        case ' ':
        case 'Spacebar':
          event.preventDefault();
          if (!event.repeat) engine.controller.pressJump();
          break;
        case 'Shift':
          event.preventDefault();
          if (!event.repeat) engine.controller.setSurge(true);
          break;
        case 'Escape':
        case 'p':
        case 'P':
          event.preventDefault();
          if (!event.repeat) pauseGame();
          break;
        default:
          break;
      }
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      const engine = engineRef.current;
      if (!engine) return;
      switch (event.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          engine.controller.setDirection('left', false);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          engine.controller.setDirection('right', false);
          break;
        case 'ArrowUp':
        case 'w':
        case 'W':
        case ' ':
        case 'Spacebar':
          engine.controller.releaseJump();
          break;
        case 'Shift':
          engine.controller.setSurge(false);
          break;
        default:
          break;
      }
    };

    const onBlur = (): void => {
      engineRef.current?.controller.reset();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    briefingOpen,
    closeHowTo,
    goMenu,
    handleResultMap,
    howto,
    leaveRun,
    paused,
    pauseGame,
    result,
    resumeGame,
    screen,
    startFromBriefing,
    toggleSound,
  ]);

  // ---------------------------------------------------------------- render

  const showTopbar = screen !== 'run';
  const activeTrail = activeRun ? getTrail(activeRun.trailId) : null;

  return (
    <div className="app" data-screen={screen}>
      {showTopbar && (
        <header className="topbar">
          <button type="button" className="brand" onClick={goMenu} aria-label="Duneskimmer home">
            <SunMark className="brand-mark" />
            <span className="brand-name">Duneskimmer</span>
          </button>
          <div className="topbar-actions">
            {screen === 'trails' && <span className="topbar-note">A 3D wind-skimmer arcade</span>}
            <button
              type="button"
              className="icon-btn topbar-sound"
              onClick={toggleSound}
              aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
              aria-pressed={!soundOn}
            >
              {soundOn ? <SoundOnIcon /> : <SoundOffIcon />}
            </button>
          </div>
        </header>
      )}

      {screen === 'menu' && (
        <main className="screen-wrap" key="menu">
          <MenuScreen save={save} onStart={openMap} onHowTo={openHowTo} />
        </main>
      )}

      {screen === 'trails' && (
        <main className="screen-wrap" key="trails">
          <TrailScreen
            save={save}
            selectedId={selectedId}
            onSelect={selectTrail}
            onBack={goMenu}
            onLaunch={(trailId, mode) => launchRun(trailId, mode, true)}
            onHowTo={openHowTo}
          />
        </main>
      )}

      {screen === 'run' && activeRun && activeTrail && (
        <RunScreen
          key={activeRun.key}
          trail={activeTrail}
          mode={activeRun.mode}
          seed={activeRun.seed}
          autoStart={autoStart}
          paused={paused}
          bestScore={
            activeRun.mode === 'endless'
              ? save.endlessBest
              : (save.records[activeRun.trailId]?.score ?? 0)
          }
          audio={audio}
          onEngine={handleEngine}
          onRaceStart={handleRaceStart}
          onFinish={handleFinish}
          onPause={pauseGame}
          onLeave={() => leaveRun('trails')}
        />
      )}

      {screen === 'run' && briefingOpen && activeRun && activeTrail && (
        <BriefingModal
          trail={activeTrail}
          mode={activeRun.mode}
          record={activeRun.mode === 'endless' ? undefined : save.records[activeRun.trailId]}
          soundOn={soundOn}
          onStart={startFromBriefing}
          onBack={() => leaveRun('trails')}
          onToggleSound={toggleSound}
        />
      )}

      {screen === 'run' && paused && !briefingOpen && !result && activeRun && activeTrail && (
        <PauseModal
          trail={activeTrail}
          mode={activeRun.mode}
          soundOn={soundOn}
          onResume={resumeGame}
          onRestart={restartRun}
          onLeave={() => leaveRun('trails')}
          onToggleSound={toggleSound}
        />
      )}

      {screen === 'run' && result && activeRun && (
        <ResultModal
          trail={getTrail(result.trailId)}
          mode={result.mode}
          result={result.result}
          newBest={result.newBest}
          firstClear={result.firstClear}
          bestScore={result.bestScore}
          nextTrail={result.mode === 'trail' ? getNextTrail(result.trailId) : null}
          unlockedTrailId={result.unlockedTrailId}
          unlockedEndless={result.unlockedEndless}
          onNextTrail={handleNextTrail}
          onReplay={handleReplay}
          onMap={handleResultMap}
        />
      )}

      {howto && <HowToModal onClose={closeHowTo} />}
    </div>
  );
}
