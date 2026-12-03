# Sunset Coast Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Donnyp21/entry-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Donnyp21/entry-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down arcade racing game: three laps of the Coral Coast Circuit — home straight, west hairpin, cliff esses, a carousel around the lagoon and the beach run — against three AI rivals with distinct pace and nerve. Brake early, throw the car into a drift when a corner tightens, and own the home straight.

## Play it

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no dependencies: `game/` is plain static files and every sound is synthesised with WebAudio.

Controls: ↑/W accelerate, ↓/S brake and reverse, ←/→ or A/D steer (full lock at speed starts a drift), P pause, R restart, M mute. Space or a click starts.

## How it is put together

- `game/src/config.js` — every tuning number: physics, race format, palette.
- `game/src/track.js` — the circuit as a Catmull-Rom spline baked into an arc-length sample table (position, offset and curvature lookups).
- `game/src/world.js` — the simulation: car physics with a two-mode grip model (planted / drifting), three AI drivers, laps, timing, positions, collisions, skid marks, smoke and dust, and an impact value that drives the camera bump.
- `game/src/render.js` — canvas drawing: scenery, road, cars, HUD, minimap, countdown lights and the title / pause / finish panels.
- `game/src/input.js` — keyboard and pointer, with one-shot actions latched for the loop.
- `game/src/audio.js` — WebAudio engine, skid, beeps and jingles; nothing is loaded.
- `game/src/shots.js` — the `?shot=` scenes used to take the screenshots, played forward by an autopilot under the real rules.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.

## Verified headlessly

The simulation runs without a browser: an autopilot finishes 3-lap races in ~48 s with best laps ~15.5 s and under 3.5% of steps off-track across seeds; a full-lock throw at ~390 px/s holds a drift for 92 of 132 steps, laying 182 skid segments and smoke whose lifetime grows with slip (0.99 s at full slip vs ~0.55 s baseline). The staged screenshot scenes were rendered in headless Chromium with no page errors.
