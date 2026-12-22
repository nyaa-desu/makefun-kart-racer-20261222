# Lantern Bay Grand Prix — 8 Karts, 3 Laps, Starfruit Boosts, Bubble Shields & the Sandcut Shortcut

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/nyaa-desu/makefun-kart-racer-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/nyaa-desu/makefun-kart-racer-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A complete original kart racer in plain Canvas 2D: one sunset seaside
circuit, **8 named racers** (Wren — that's you — plus Juno, Felix, Ada,
Bruno, Cleo, Otis and Vera), **3 laps**, **5 pick-up items**, **3 rows of
item boxes**, **3 boost pads**, and **1 sandy shortcut** (the Sandcut)
cutting the north-east hairpin. No libraries, no network, no build step:
open `game/index.html` in a desktop browser, or run `node serve.ts`.

## How to play

Pick a kart colour on the title screen (click a swatch or use ←/→), then
START RACE (or Enter). You start 4th on the grid behind the checkered
line, under the gantry, in front of the grandstand. Three laps later the
results table decides the Lantern Bay champion — crossing first is very
possible, but the pack rubber-bands and everybody uses items.

| Input | Action |
|---|---|
| W A S D / arrow keys | accelerate, steer, brake/reverse |
| Shift or Space (hold, steering) | drift — charge the bar, release for a mini-boost (blue sparks = bigger boost) |
| E or mouse click | use the item in your slot |
| Hold mouse | steer toward the pointer (and auto-accelerate) |
| P / R / M | pause / restart / mute |

## The five pick-ups

Drive through a glowing `?` box and the roulette rolls — leaders mostly
get defensive gear, tail-enders get the good stuff:

- ★ **Starfruit Boost** — a burst of flame-tailed speed.
- ◎ **Bubble Shield** — blocks one ink blot or lantern hit.
- ● **Ink Blot** — dropped behind you; whoever touches it spins out once.
- ∩ **Harbour Magnet** — pulls you forward and slows the kart ahead.
- ✦ **Triple Lanterns** — three orbiting lanterns that block hazards and
  spin rivals who barge into you.

Boost pads give a free surge. The shoulder and sand slow you down, kerbs
bounce you back, and the Sandcut is shorter but draggy — Felix and Vera
take it, so watch the minimap (the dashed gold line). HUD shows lap,
race clock, best lap, running order, position badge, item slot,
speedometer with drift meter, and the bay minimap. Engine hum and all
sound effects are generated with WebAudio; nothing is loaded.

## Structure

- `game/index.html` — page shell (1280×720 canvas, scales to window).
- `game/src/track.js` — pure circuit maths: Catmull-Rom spline, arc-length
  table, lap/progress, Sandcut projection, racers, item table + seeded
  position-aware roulette. Importable from node for tests.
- `game/src/main.js` — race state, physics, AI (racing line, rubber-banding,
  item use, ink avoidance, shortcut fans), input, particles, and the frozen
  screenshot scenes behind `?shot=cover|grid|items|finish&seed=7`.
- `game/src/render.js` — the dusk art direction: teal sea, coral kerbs,
  lanterns, palms, boats, grandstand, karts, HUD, title and results.
- `game/src/audio.js` — generated engine hum + beeps, M to mute.
- `screenshots/` — four 1280×720 frames (cover, grid, items, finish);
  `shots.json` lists the query that reproduces each one.
- `main.ts` + `vendor/makefun-game.ts` — hand-in: copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json`.
- `serve.ts` — tiny local static server (`node serve.ts --port 8931`).
- `autotest.mjs` — dependency-free checks: files, no-network rule, track
  maths, item-roll determinism, screenshot size/format, badge counts.

## Run the checks

```sh
node autotest.mjs
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.
