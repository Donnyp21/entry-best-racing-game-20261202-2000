// Screenshot scenes, behind ?shot=start|countdown|play|battle|end. Each one
// builds a fresh race and plays it forward with an autopilot (aim at a point
// up the road, brake for the bend ahead), so every screenshot is the real
// game running its real rules — nothing is posed by hand.

import { PHYS } from './config.js';
import { PHASE_DONE, makeWorld } from './world.js';
import { SCR_END, SCR_LIGHTS, SCR_PLAY, SCR_TITLE } from './render.js';

const STEP = 1 / 120;

/** Driving controls for the player's car, good enough to finish a race. */
export function autopilot(world, car) {
  const speed = Math.hypot(car.vx, car.vy);
  const aim = world.track.posAt(car.sPos + 64 + speed * 0.5);
  const want = Math.atan2(aim.y - car.y, aim.x - car.x);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const bend = Math.abs(world.track.worstBend(car.sPos + 30, 215));
  const cornerSpeed = Math.sqrt(300 / Math.max(bend, 0.0004));
  const goal = Math.min(PHYS.topSpeed, Math.max(120, cornerSpeed));
  return {
    up: speed < goal,
    down: speed > goal * 1.09,
    steer: Math.max(-1, Math.min(1, diff * 2.3)),
  };
}

function runSeconds(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, autopilot(world, world.player));
  }
}

/** Build the world for a scene name. Returns { world, screen, overview }. */
export function stageShot(name, track) {
  const world = makeWorld(track, 7);
  if (name === 'start') return { world, screen: SCR_TITLE, overview: true };
  if (name === 'countdown') {
    runSeconds(world, 0.9);
    return { world, screen: SCR_LIGHTS, overview: false };
  }
  if (name === 'battle') {
    runSeconds(world, 16);
    return { world, screen: SCR_PLAY, overview: false };
  }
  if (name === 'end') {
    let guard = 0;
    while (world.phase !== PHASE_DONE && guard < 120 / STEP) {
      world.step(STEP, autopilot(world, world.player));
      guard += 1;
    }
    return { world, screen: SCR_END, overview: false };
  }
  // 'play' and anything unrecognised: a few seconds into the race.
  runSeconds(world, 9);
  return { world, screen: SCR_PLAY, overview: false };
}
