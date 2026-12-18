# DUNESKIMMER

**Ride the wind. Wake the sleeping dunes.**

DUNESKIMMER is an original 3D wind-skimmer arcade game for the browser. Pilot a solar-sail skimmer across five handcrafted desert trails and an endless mode. Gather sunstones, thread wind hoops, hop crystal bars and sail over glowing rifts and chasms before the Long Dusk closes.

- **Play now:** https://theprabhanshu-dev.github.io/duneskimmer/
- Built with Three.js, React, TypeScript and Vite. All visuals, audio and UI are original and generated at runtime. There are no external game assets.

![DUNESKIMMER main menu](docs/screenshots/desktop-01-menu.png)

## Highlights

- **A real 3D world.** A custom sky shader with gradient, sun disc, stars, an aurora and lightning. Ringed planets, ridge silhouettes, drifting clouds, a procedural dune ribbon with rails, spires, rocks and glowing shards, all drawn with Three.js.
- **A skimmer that feels alive.** A kite-wing craft with a rider, a trailing scarf, sail glow, a ground shadow and an adaptive chase camera with FOV kick and shake.
- **Six ways to play.** Five trails of increasing length, speed and danger, plus Endless Dunes with an endless seeded course and a saved best score.
- **A score system with bite.** Tempo chains, tight hoops, near misses, leaps, Gale Surge and three hull sails. The finish bonus rewards clean runs.
- **Responsive interface.** Full keyboard play on desktop, touch controls with drag steering on phones and tablets, and layouts for small and large screens.
- **Sound you can shape.** A synthesized Web Audio soundtrack and effect set with per-trail moods, a mute toggle and reduced-motion support.
- **Tested game logic.** 51 unit tests cover physics, scoring, hazards, hoops, surge, ranks, the save format and full course generation, including an autopilot that finishes every trail cleanly.

## Trail map

| # | Trail | Length | Cruise speed | Danger | Notes |
|---|-------|--------|--------------|--------|-------|
| 1 | Amber Reach | 1800 m | 108 km/h | Low | Warm dusk, wide lanes |
| 2 | Mirage Flats | 2100 m | 119 km/h | Medium | Heat haze and long crystal runs |
| 3 | Crimson Mesa | 2400 m | 130 km/h | High | Red rock corridors |
| 4 | Stormglass Pass | 2700 m | 140 km/h | Very high | Lightning and rifts |
| 5 | The Aurora Spire | 3000 m | 151 km/h | Extreme | Night sky, aurora and the final beacon |
| ∞ | Endless Dunes | No finish | Rising | High | Endless course, best score saved |

Clearing a trail unlocks the next one. Clearing Amber Reach unlocks Endless Dunes. Progress, stars and best scores are stored in `localStorage`.

## Controls

| Action | Keyboard | Touch |
|--------|----------|-------|
| Steer | `A` / `D` or `←` / `→` | Hold the arrow buttons or drag on the play area |
| Jump | `Space`, `W` or `↑` | Tap **Jump** |
| Gale Surge | Hold `Shift` | Hold **Surge** |
| Pause | `Esc` or `P` | Pause button |
| Mute | `M` | Sound button |

## How scoring works

- **Sunstone:** +50 × Tempo. Each pickup adds one Tempo link.
- **Tempo:** every 5 links raises the multiplier by one, up to ×5. A hit resets it to ×1.
- **Gale wisp:** +20 score, +40 gale and one Tempo link.
- **Wind hoop:** +25 × Tempo and +20 gale. Threading the dead centre adds +15 × Tempo as a **THREADED** bonus.
- **Close call:** skim past a boulder or bar with little room to spare for +15 score and +16 gale.
- **Leap:** clear a bar, rift, chasm or ramp for +10 score and +10 gale.
- **Gale Surge:** hold Shift to burn 26 gale per second and ride +34% faster.
- **Hull:** 3 sails. Each crash costs one sail, resets Tempo and grants a short shield. Lose all three and the run ends.
- **Finish bonus:** +500 clear, +250 per sail left, +600 for a run with no hits.
- **Rank:** **S** for no hits and at least 75% of sunstones. **A** for one hit or less. **B** for any other finish.

## Screenshots

| Trails | Briefing |
|--------|----------|
| ![Trail map](docs/screenshots/desktop-02-trails.png) | ![Briefing](docs/screenshots/desktop-03-briefing.png) |

| Countdown | Riding the trail |
|-----------|------------------|
| ![Countdown](docs/screenshots/desktop-04-countdown.png) | ![Gameplay](docs/screenshots/desktop-06-run-mid.png) |

| Pause | How to play |
|-------|-------------|
| ![Pause](docs/screenshots/desktop-07-pause.png) | ![How to play](docs/screenshots/desktop-09-howto.png) |

Mobile screenshots are in `docs/screenshots/` as `mobile-*.png`.

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev       # http://127.0.0.1:5180
npm test          # 51 unit tests
npm run build     # type check and production build into dist/
npm run preview   # serve the production build on http://127.0.0.1:4180
```

## Project layout

```
src/
  main.tsx                 App bootstrap and font imports
  App.tsx                  Screen flow, persistence, audio unlock, keyboard, dev hook
  styles.css               Design system and responsive layout
  components/              Menu, trail map, run screen (HUD, touch), modals, SVG art and icons
  game/
    types.ts               Shared game, save and event types
    levels.ts              Trail definitions, palettes, unlock helpers
    course.ts              Seeded course generator with pattern-based rows
    rng.ts                 Deterministic PRNG helpers
    core.ts                SkimRun: physics, collisions, scoring, bonuses, ranks
    autopilot.ts           Dynamic-programming lane planner for tests and smoke runs
    audio.ts               Web Audio music, ambience and effects
    scene.ts               Three.js world: sky, dunes, decor, skimmer, particles
    engine.ts              Fixed-step loop, input controller, HUD and finish hooks
  lib/
    save.ts                Safe localStorage load/write, records, stars, unlocks
    format.ts              Display formatters
  test/                    Vitest suites for core, course and save
scripts/smoke.mjs          Headless Chrome smoke walk (dev server only)
```

## Architecture notes

- **Deterministic core.** `SkimRun` runs fixed 1/60 s steps split into substeps of at most 1/120 s. The same seed and inputs always produce the same run. Hazards, pickups and scoring live in `core.ts`; `scene.ts` only reads a view of the run and never changes it.
- **Seeded courses.** `CourseBuilder` lazily generates rows in `course.ts` from pattern pools (breathers, boulders, bars, leapfrog, rifts, chasms, hoops, wisps) using a seeded PRNG, so trails replay the same and Endless keeps streaming new rows.
- **Rendering.** The scene uses procedural canvas textures, pooled actor meshes, an additive shader particle burst system, a custom sky shader with lightning, and a pooled decor set. Depth fog hides the streaming edge of the dune ribbon.
- **Audio.** `getAudio()` lazily creates one `AudioContext` after the first pointer or key press. Music loops are scheduled with Web Audio oscillators and noise, and every effect is synthesized.
- **Save data.** `duneskimmer-save-v1` in `localStorage` stores mute state, per-trail records, endless best and unlocks. All reads are sanitized so corrupt or missing data falls back to a fresh profile.

## Deployment

The site is a static build. This repository uses GitHub Pages from the `gh-pages` branch:

1. `npm run build` writes the site to `dist/`.
2. The contents of `dist/` are pushed to an orphan `gh-pages` branch with a `.nojekyll` file.
3. GitHub Pages serves `gh-pages` from the repository root.

The Vite `base` is `./`, so the same build works from a project subpath, a custom domain or the local preview server.

## License

MIT © 2026 Prabhanshu Shukla. See [LICENSE](LICENSE).
