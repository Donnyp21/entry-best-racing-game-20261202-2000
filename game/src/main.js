// Boot and the game loop. Input is polled every frame; the world advances in
// fixed 1/120 s substeps (however many the frame's real time calls for, up to
// a cap), and the renderer paints the result. Screens: title, countdown,
// play, paused, finished. A ?shot=<scene> URL stages a screenshot scene
// instead of live play (see shots.js).

import { makeAudio } from './audio.js';
import { ACT_MUTE, ACT_PAUSE, ACT_RESTART, ACT_START, makeInput } from './input.js';
import {
  SCR_END, SCR_HOLD, SCR_LIGHTS, SCR_PLAY, SCR_TITLE, makeRenderer,
} from './render.js';
import { stageShot } from './shots.js';
import { makeTrack } from './track.js';
import { PHASE_DONE, PHASE_LIGHTS, makeWorld } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = makeTrack();
const renderer = makeRenderer(canvas, track);
const input = makeInput(canvas);
const audio = makeAudio();

const BEST_KEY = 'sunset-coast-best-ms-v2';
let bestMs = 0;
try {
  bestMs = Number(localStorage.getItem(BEST_KEY)) || 0;
} catch {
  bestMs = 0;
}

const shotName = new URLSearchParams(window.location.search).get('shot');
let world = makeWorld(track, 20261202);
let screen = SCR_TITLE;
let staged = null;
if (shotName) {
  staged = stageShot(shotName, track);
  world = staged.world;
  screen = staged.screen;
  renderer.snap(world.player, staged.overview);
}

let last = performance.now();
let accumulator = 0;
const SUBSTEP = 1 / 120;

function announce(text) {
  if (status) status.textContent = text;
}

function startRace() {
  world = makeWorld(track, (Math.random() * 1e9) | 0);
  screen = SCR_LIGHTS;
  announce('Race starting. Three laps.');
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;

  if (!staged) {
    const actions = input.takeActions();
    if (actions & ACT_MUTE) audio.toggleMute();
    if (actions) audio.unlock();

    if (screen === SCR_TITLE) {
      if (actions & ACT_START) startRace();
    } else if (screen === SCR_HOLD) {
      if (actions & (ACT_PAUSE | ACT_START)) {
        screen = SCR_PLAY;
        announce('Race resumed.');
      }
    } else {
      if (actions & ACT_PAUSE && screen === SCR_PLAY) {
        screen = SCR_HOLD;
        announce('Paused.');
      }
      if (actions & ACT_RESTART) startRace();
      if (screen !== SCR_HOLD) {
        accumulator += dt;
        let events = 0;
        let guard = 0;
        const ctl = input.read();
        while (accumulator >= SUBSTEP && guard < 16) {
          events |= world.step(SUBSTEP, ctl);
          accumulator -= SUBSTEP;
          guard += 1;
        }
        if (guard === 16) accumulator = 0;
        audio.frame(world, events);
        if (world.phase === PHASE_LIGHTS) screen = SCR_LIGHTS;
        else if (world.phase === PHASE_DONE) {
          if (screen !== SCR_END) {
            screen = SCR_END;
            const mine = world.player.finishMs;
            if (mine > 0 && (bestMs === 0 || mine < bestMs)) {
              bestMs = mine;
              try {
                localStorage.setItem(BEST_KEY, String(mine));
              } catch {
                // Private mode: the best time just lives for this session.
              }
            }
            announce('Finished. Place ' + world.player.place + ' of 4.');
          }
        } else if (screen === SCR_LIGHTS) {
          screen = SCR_PLAY;
          announce('Go! Lap 1.');
        }
      }
    }
  }

  renderer.draw(world, screen, { bestMs, now });
}

requestAnimationFrame(frame);

// A handle for the headless checks: the live world, the track, the screen.
window.__game = {
  get world() { return world; },
  get screen() { return screen; },
  track,
};
