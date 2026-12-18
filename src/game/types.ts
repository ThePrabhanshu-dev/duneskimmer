// Shared types for DUNESKIMMER's deterministic simulation, save data and UI.

export type Mode = 'trail' | 'endless';
export type Phase = 'running' | 'finished' | 'wrecked';
export type Rank = 'S' | 'A' | 'B';
export type MusicMood = 'dawn' | 'mirage' | 'crimson' | 'storm' | 'aurora' | 'drift';

export type ActorKind = 'crystal' | 'wisp' | 'boulder' | 'bar' | 'rift' | 'chasm' | 'hoop';
export type ActorState = 'idle' | 'taken' | 'hit' | 'leapt' | 'missed' | 'near';

/**
 * One thing on the course. `d` is distance along the trail, `x` is the lateral
 * offset from the trail centreline. Hazard actors use `radius` (lateral half
 * extent), `ld` (longitudinal half extent) and `h` (minimum craft height to
 * clear). Pickups and hoops use the same fields as generous pickup windows.
 */
export interface Actor {
  id: number;
  kind: ActorKind;
  d: number;
  x: number;
  y: number;
  radius: number;
  ld: number;
  h: number;
  state: ActorState;
}

export interface TrailPalette {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fog: string;
  sunColor: string;
  sunDisc: string;
  sunDir: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  dirFrom: [number, number, number];
  pathCenter: string;
  pathEdge: string;
  dune: string;
  duneDeep: string;
  rail: string;
  rock: string;
  rockDeep: string;
  mountainFar: string;
  mountainNear: string;
  cloud: string;
  cloudCount: number;
  stars: number;
  aurora: number;
  auroraA: string;
  auroraB: string;
  flash: boolean;
  planet?: { colors: [string, string, string]; dir: [number, number, number]; size: number };
  crystal: string;
  crystalGlow: string;
  wisp: string;
  wispGlow: string;
  hoop: string;
  hoopGlow: string;
  hazard: string;
  hazardDeep: string;
  hazardGlow: string;
  rift: string;
  riftHot: string;
  craftHull: string;
  craftAccent: string;
  craftSail: string;
  craftGlow: string;
  particle: string;
}

export interface Trail {
  id: string;
  index: number;
  chapter: string;
  name: string;
  short: string;
  tagline: string;
  blurb: string;
  debrief: string;
  length: number;
  baseSpeed: number;
  width: number;
  danger: number;
  ramp: number;
  seed: number;
  mood: MusicMood;
  tips: string[];
  palette: TrailPalette;
}

export interface RunInput {
  steer: number;
  jump: boolean;
  surge: boolean;
}

export type RunEvent =
  | { type: 'jump' }
  | { type: 'land' }
  | { type: 'crystal'; d: number; x: number; y: number; value: number; chain: number; mult: number }
  | { type: 'wisp'; d: number; x: number; y: number; value: number }
  | { type: 'hoop'; d: number; x: number; y: number; value: number; tight: boolean }
  | { type: 'near'; d: number; x: number; y: number; value: number; kind: ActorKind }
  | { type: 'leap'; d: number; x: number; y: number; value: number; kind: ActorKind }
  | { type: 'tempo'; mult: number }
  | { type: 'hit'; d: number; x: number; y: number; kind: ActorKind; sails: number }
  | { type: 'surgeStart' }
  | { type: 'surgeEnd' }
  | { type: 'finish'; rank: Rank; bonus: number }
  | { type: 'wreck' };

export interface RunView {
  phase: Phase;
  mode: Mode;
  trailId: string;
  length: number;
  s: number;
  progress: number;
  px: number;
  y: number;
  vy: number;
  vx: number;
  speed: number;
  grounded: boolean;
  gale: number;
  surging: boolean;
  sails: number;
  score: number;
  chain: number;
  multiplier: number;
  crystals: number;
  totalCrystals: number;
  hoops: number;
  nearMisses: number;
  hits: number;
  bestMult: number;
  invuln: number;
  stumble: number;
  time: number;
  steer: number;
}

export interface RunResult {
  mode: Mode;
  trailId: string;
  completed: boolean;
  rank: Rank | null;
  score: number;
  baseScore: number;
  bonus: number;
  bonusClear: number;
  bonusSails: number;
  bonusNoHit: number;
  sails: number;
  crystals: number;
  totalCrystals: number;
  crystalPct: number;
  hoops: number;
  nearMisses: number;
  hits: number;
  bestMult: number;
  time: number;
  distance: number;
}

export interface TrailRecord {
  score: number;
  rank: Rank;
  crystalsPct: number;
  bestMult: number;
}

export interface SaveData {
  version: 1;
  records: Record<string, TrailRecord>;
  endlessBest: number;
  muted: boolean;
  runs: number;
}
