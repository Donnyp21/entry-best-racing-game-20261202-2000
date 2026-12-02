// The screenshot scenes behind ?shot=start|countdown|play|battle|end. Each one
// plays the real rules forward from a fresh race with a simple autopilot
// (steer at a point up the road, brake for the corners ahead), so the frame is
// what a real race looks like and the same seed always gives the same frame.
import { RACE_LAPS, STEP } from './config.js';
import { cornerSpeedFor, PHASE_FINISHED } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_LAP = 2;
const BATTLE_S_MIN = 0.42;
const BATTLE_S_MAX = 0.62;
const MAX_SECONDS = 420;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/** The autopilot: look up the road, steer at it, brake when the road ahead bends. */
export function autopilotDrive(car, track) {
  const lookahead = 120 + car.speed * 0.35;
  const target = track.pointAt(car.s + lookahead, car.offTrack ? 0 : -10);
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const steer = clamp(angleDiff(desired, car.angle) * 2.4, -1, 1);
  const cornerSpeed = cornerSpeedFor(track, car.s, car.def.topSpeed);
  let throttle = 0;
  if (car.speed < cornerSpeed * 0.96) throttle = 1;
  else if (car.speed > cornerSpeed * 1.05) throttle = -1;
  return { steer, throttle };
}

/** Step the world with the autopilot driving the player until `done` says stop. */
function runUntil(world, track, done) {
  const player = world.state.player;
  for (let index = 0; index < MAX_SECONDS / STEP; index += 1) {
    world.step(STEP, autopilotDrive(player, track));
    if (done(world)) return true;
  }
  return false;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best race time to show. Names: start, countdown, play, battle, end.
 */
export function stageShot(name, world, track) {
  world.reset();
  const player = world.state.player;
  if (name === 'countdown') {
    for (let index = 0; index < 1.2 / STEP; index += 1) world.step(STEP, { steer: 0, throttle: 0 });
    return { screen: SCREEN_COUNTDOWN, best: 0 };
  }
  if (name !== 'play' && name !== 'battle' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'end') {
    // Race to the player's finish, then let the rivals cross too (up to 12 s
    // of grace) so the results table shows times, not retirements.
    runUntil(world, track, (w) => w.state.phase === PHASE_FINISHED);
    let grace = 0;
    while (grace < 12 && world.state.cars.some((car) => !car.finished)) {
      world.step(STEP, { steer: 0, throttle: 0 });
      grace += STEP;
    }
    return { screen: SCREEN_FINISHED, best: player.finishMs || 0 };
  }
  if (name === 'play') {
    // Lap 2 on the final approach to the finish line (the last stretch of the
    // home straight): the cover shows the track, the car, the lap counter,
    // the speed and the chequered line ahead.
    runUntil(world, track, (w) => w.state.player.lap === PLAY_LAP && w.state.player.s > track.length * 0.93 && w.state.player.s < track.length * 0.985);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // Battle: lap 2 through the esses and carousel, the field bunched up.
  runUntil(world, track, (w) => {
    const p = w.state.player;
    return p.lap === PLAY_LAP && p.s > track.length * BATTLE_S_MIN && p.s < track.length * BATTLE_S_MAX;
  });
  return { screen: SCREEN_PLAY, best: 0 };
}
