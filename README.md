# Sunset Coast Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Donnyp21/entry-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Donnyp21/entry-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down arcade racing game: three laps around the Coral Coast Circuit — a beach straight, a hairpin, esses and a carousel around a lagoon — against three AI rivals who each drive differently. Brake early for the corners, drift the carousel, and own the home straight. Built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network requests: `game/` is plain static files.

## How to play

- **↑ / W** accelerate, **↓ / S** brake and reverse, **← → / A D** steer; click also starts the race and holding the mouse accelerates.
- **P** pause, **R** restart.
- 3 laps, 4 cars. The lap counter, speedometer, position and race time stay on screen; the minimap shows the whole circuit and every car. Cross the chequered finish line after lap 3 to see the results.

## What is in the game

- A closed circuit with a shape of its own: beach straight, Turn 1 hairpin, esses, lagoon carousel, final corner — with red/white curbs on the bends and a chequered finish line with a FINISH gantry.
- Four cars with different top speed, acceleration and grip (COMET, MANTA, VORTEX, EMBER); rivals rubber-band so the field stays close for the whole race.
- Real racing feel: speed-sensitive steering, drift with smoke and skid marks, off-track slowdown with dust, speed lines at full throttle, a 3-2-1 lights start, and a synthesised engine hum, skid noise and lap chimes (WebAudio, no audio files).
- Lap timing with best lap, live positions, a results table, and a saved best race time.

## Files

- `game/` — the playable game (`index.html` + `src/*.js`, no libraries).
- `screenshots/` — 4 real renders of the game (cover first).
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to the output and writes `dossier.json`.
- `serve.ts` — a tiny static server for local play-testing.

---

<sub>Entered on [make.fun](https://make.fun/?ref=donny-permana&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
