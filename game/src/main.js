// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, countdown,
// play, paused and finished.
//
// ?seed=N fixes the race. ?shot=start|countdown|play|battle|end (with &seed=N)
// stages that scene instead of running the loop, paints it and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createWorld, EVENT_FINISH, EVENT_LAP, PHASE_RACE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const world = createWorld(track, createRandom(seed));
const renderer = createRenderer(canvas, track);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, track);
  renderer.snapTo(world.state.player, scene.screen === SCREEN_TITLE);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, { bestMs: scene.best, time: performance.now() });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCountdownSecond = -1;
  // After the player finishes, the race keeps running this long so the
  // rivals can cross the line and the results table shows their times.
  let finishGraceMs = 10000;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset();
    screen = SCREEN_COUNTDOWN;
    lastCountdownSecond = -1;
    finishGraceMs = 10000;
    announce('Sunset Coast Grand Prix. Lights out soon.');
  }

  function finishRace() {
    screen = SCREEN_FINISHED;
    const player = world.state.player;
    if (player.finishMs > 0 && (best === 0 || player.finishMs < best)) {
      best = player.finishMs;
      saveBest(best);
    }
    audio.finishFanfare();
    announce(`Finished. Position ${player.position} of 4.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_FINISHED || screen === SCREEN_PAUSED)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_FINISHED)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const drive = { steer: input.steer(), throttle: input.throttle() };
    const events = world.step(STEP, drive);
    if (screen === SCREEN_FINISHED) {
      finishGraceMs -= STEP * 1000;
      return;
    }
    if (screen === SCREEN_COUNTDOWN) {
      const second = Math.ceil(world.state.countdown / 0.8);
      if (second !== lastCountdownSecond && second > 0) {
        lastCountdownSecond = second;
        audio.countdownBeep();
      }
      if (world.state.phase === PHASE_RACE) {
        screen = SCREEN_PLAY;
        audio.goBeep();
        announce('Go! Lap 1 of 3.');
      }
      return;
    }
    if (events & EVENT_LAP) {
      audio.lapChime();
      announce(`Lap ${Math.min(3, world.state.player.lap)} of 3.`);
    }
    if (events & EVENT_FINISH) finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    const racing = screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY || (screen === SCREEN_FINISHED && finishGraceMs > 0);
    if (racing) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY || (screen === SCREEN_FINISHED && finishGraceMs > 0))) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = world.state.player;
    audio.engine(Math.abs(player.speed) / 540, player.drifting, screen === SCREEN_PLAY);
    renderer.draw(world.state, screen, { bestMs: best, time: now });
  }

  // Leaving the tab pauses a running game rather than letting the race run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Coast Grand Prix. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
