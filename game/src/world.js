// The race itself, with no drawing and no browser in it: the cars, their
// arcade physics, the three AI rivals, laps, positions and timing. step()
// advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound.

import { CAR, CARS, COUNTDOWN, KMH_PER_PX, RACE_LAPS, RUBBER_BAND, STEP, WORLD } from './config.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_POSITION = 4;
export const EVENT_GO = 8;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_FINISHED = 'finished';

/** Lateral slide (px/s) above which a car is drifting: smoke and skid marks. */
export const DRIFT_SLIP = 90;

/** How far ahead, in pixels, a rival looks down the road. */
const AI_LOOKAHEAD_BASE = 120;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Corner speed from the road ahead, solved from the steering model itself:
 * the fastest speed whose turning radius fits the bend (v = yaw * radius,
 * with yaw fading at speed). A bend the car cannot hold at any speed would
 * need a radius under ~70 px; the circuit keeps every bend wider than that.
 */
export function cornerSpeedFor(track, s, topSpeed) {
  const worst = track.maxCurvatureAhead(s, 280);
  if (worst <= 0.0001) return topSpeed;
  const radius = 1 / worst;
  const yaw = CAR.steerRate * radius;
  return clamp(yaw / (1 + (yaw * CAR.steerFade) / topSpeed), 140, topSpeed);
}

export function createWorld(track, random) {
  const cars = [];
  for (let index = 0; index < CARS.length; index += 1) {
    cars.push({
      def: CARS[index],
      x: 0, y: 0, angle: 0,
      vx: 0, vy: 0,
      speed: 0,
      lateralSpeed: 0,
      s: 0, trackIndex: 0, lateral: 0, distance: 0,
      lap: 1, totalProgress: 0,
      lapStartTime: 0, lastLapMs: 0, bestLapMs: 0,
      finished: false, finishMs: 0,
      position: index + 1,
      offTrack: false, drifting: false, wasDrifting: false,
      steer: 0, throttle: 0,
    });
  }
  const particles = [];
  for (let i = 0; i < 256; i += 1) particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 4, kind: 0 });
  const skids = [];
  for (let i = 0; i < 512; i += 1) skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, alpha: 0 });

  const state = {
    cars, particles, skids,
    phase: PHASE_COUNTDOWN,
    countdown: COUNTDOWN.lights * COUNTDOWN.lightSeconds,
    raceMs: 0,
    /** The clock lap and finish times run on: it keeps ticking after the
    // player finishes, so rivals crossing in the grace period get real times,
    // while raceMs (the HUD clock) freezes at the player's finish. */
    clockMs: 0,
    player: cars[0],
    winner: null,
    goAnnounced: false,
    /** Camera-juice level, 0..1: raised by player impacts and hard drift
    // entries, decayed in step(); the renderer turns it into a subtle
    // camera bump. Purely cosmetic — physics never reads it. */
    impact: 0,
  };

  function placeOnGrid() {
    const start = track.pointAt(0);
    for (let index = 0; index < cars.length; index += 1) {
      const car = cars[index];
      const row = Math.floor(index / 2);
      const side = index % 2 === 0 ? -1 : 1;
      const spot = track.pointAt(-70 - row * 62, side * 26);
      car.x = spot.x;
      car.y = spot.y;
      car.angle = start.angle;
      car.vx = 0; car.vy = 0; car.speed = 0; car.lateralSpeed = 0;
      car.s = spot.s;
      car.trackIndex = spot.index;
      // Lap 0: the cars sit behind the line, so the first crossing starts lap 1.
      car.lap = 0; car.totalProgress = car.s - track.length;
      car.lapStartTime = 0; car.lastLapMs = 0; car.bestLapMs = 0;
      car.finished = false; car.finishMs = 0;
      car.position = index + 1;
      car.offTrack = false; car.drifting = false;
    }
    for (const p of particles) p.active = false;
    for (const s of skids) s.active = false;
    state.phase = PHASE_COUNTDOWN;
    state.countdown = COUNTDOWN.lights * COUNTDOWN.lightSeconds;
    state.raceMs = 0;
    state.clockMs = 0;
    state.winner = null;
    state.goAnnounced = false;
    updatePositions();
  }

  function updatePositions() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    order.forEach((car, i) => { car.position = i + 1; });
  }

  function spawnParticle(x, y, vx, vy, life, size, kind) {
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (p.active) continue;
      p.active = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size; p.kind = kind;
      return;
    }
  }

  function addSkid(x1, y1, x2, y2) {
    let slot = null;
    for (let i = 0; i < skids.length; i += 1) {
      if (!skids[i].active) { slot = skids[i]; break; }
    }
    if (slot === null) {
      slot = skids[0];
      for (let i = 1; i < skids.length; i += 1) if (skids[i].alpha < slot.alpha) slot = skids[i];
    }
    slot.active = true; slot.x1 = x1; slot.y1 = y1; slot.x2 = x2; slot.y2 = y2; slot.alpha = 0.55;
  }

  /** Corner speed from the road ahead (see cornerSpeedFor above). */
  function cornerSpeed(car) {
    return cornerSpeedFor(track, car.s, car.def.topSpeed);
  }

  function driveAi(car, dt) {
    const lookahead = AI_LOOKAHEAD_BASE + car.speed * 0.35;
    const lineOffset = [-14, 10, 22, -24][cars.indexOf(car)] ?? 0;
    const target = track.pointAt(car.s + lookahead, lineOffset);
    const desired = Math.atan2(target.y - car.y, target.x - car.x);
    const diff = angleDiff(desired, car.angle);
    car.steer = clamp(diff * 2.4, -1, 1);
    let targetSpeed = Math.min(cornerSpeed(car), car.def.topSpeed) * car.def.skill;
    // Rubber-banding keeps the field close for the whole race.
    const gap = state.player.totalProgress - car.totalProgress;
    if (car !== state.player) {
      if (gap > 300) targetSpeed *= 1 + Math.min(RUBBER_BAND.behindBonus, gap * RUBBER_BAND.perMetre);
      else if (gap < -300) targetSpeed *= 1 - RUBBER_BAND.aheadPenalty;
    }
    if (car.speed < targetSpeed) car.throttle = 1;
    else if (car.speed > targetSpeed * 1.06) car.throttle = -1;
    else car.throttle = 0;
  }

  function stepCar(car, dt) {
    const def = car.def;
    const forwardX = Math.cos(car.angle);
    const forwardY = Math.sin(car.angle);
    // Steering bites hardest at middling speed and fades at a standstill.
    const speedFactor = clamp(Math.abs(car.speed) / 220, 0, 1) * (1 - clamp(Math.abs(car.speed) / def.topSpeed, 0, 1) * CAR.steerFade);
    car.angle += car.steer * CAR.steerRate * speedFactor * dt * (car.speed < 0 ? -1 : 1);

    let accel = 0;
    if (car.throttle > 0) accel = def.accel;
    else if (car.throttle < 0) accel = car.speed > 20 ? -CAR.brake : -CAR.reverseAccel;
    car.speed += accel * dt;
    // Rolling drag and air drag.
    car.speed -= car.speed * 0.12 * dt;
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 26 * dt);
    const top = car.offTrack ? Math.min(def.topSpeed, CAR.offTrackMaxSpeed) : def.topSpeed;
    car.speed = clamp(car.speed, -CAR.maxReverse, top);

    // Velocity follows the heading, but lags it: the lag is the drift.
    const desiredVx = forwardX * car.speed;
    const desiredVy = forwardY * car.speed;
    const hardSteer = Math.abs(car.steer) > 0.75 && Math.abs(car.speed) > 260;
    const gripRate = car.offTrack ? 4.5 : hardSteer ? 3.2 : 8.5;
    const blend = Math.min(1, gripRate * dt);
    car.vx += (desiredVx - car.vx) * blend;
    car.vy += (desiredVy - car.vy) * blend;
    const prevX = car.x;
    const prevY = car.y;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    // Invisible walls at the world's edge: a missed corner can never lose the
    // car off the map — it scrubs speed against the wall instead.
    if (car.x < 24) { car.x = 24; car.vx = Math.max(0, car.vx); car.speed *= 0.92; }
    if (car.x > WORLD.width - 24) { car.x = WORLD.width - 24; car.vx = Math.min(0, car.vx); car.speed *= 0.92; }
    if (car.y < 24) { car.y = 24; car.vy = Math.max(0, car.vy); car.speed *= 0.92; }
    if (car.y > WORLD.height - 24) { car.y = WORLD.height - 24; car.vy = Math.min(0, car.vy); car.speed *= 0.92; }
    // Lateral slide, measured across the heading.
    car.lateralSpeed = -car.vx * Math.sin(car.angle) + car.vy * Math.cos(car.angle);
    car.drifting = Math.abs(car.lateralSpeed) > DRIFT_SLIP && Math.abs(car.speed) > 200;

    const loc = track.locate(car.x, car.y, car.trackIndex);
    const prevS = car.s;
    car.s = loc.s;
    car.trackIndex = loc.index;
    car.lateral = loc.lateral;
    car.distance = loc.distance;
    car.offTrack = loc.distance > track.halfWidth;
    if (car.offTrack && Math.abs(car.speed) > 60 && random() < 0.5) {
      spawnParticle(car.x - forwardX * 14, car.y - forwardY * 14, -car.vx * 0.1 + (random() - 0.5) * 40, -car.vy * 0.1 + (random() - 0.5) * 40, 0.5 + random() * 0.4, 5 + random() * 5, 1);
    }
    if (car.drifting && !car.wasDrifting && car === state.player) {
      // A hard drift entry earns a small camera bump (see state.impact).
      state.impact = Math.max(state.impact, 0.3);
    }
    car.wasDrifting = car.drifting;
    if (car.drifting) {
      const backX = car.x - forwardX * (CAR.length / 2);
      const backY = car.y - forwardY * (CAR.length / 2);
      // Drift smoke lingers longer the harder the slide: a fast, wide
      // drift leaves a hanging cloud that reads as arcade polish in
      // stills, instead of puffs that vanish the moment they spawn.
      const slip = Math.min(1, Math.abs(car.lateralSpeed) / 320);
      const smokeLife = 0.55 + random() * 0.35 + slip * 0.45;
      spawnParticle(backX, backY, -car.vx * 0.08 + (random() - 0.5) * 30, -car.vy * 0.08 + (random() - 0.5) * 30, smokeLife, 6 + random() * 6, 0);
      addSkid(prevX - forwardX * 12, prevY - forwardY * 12, car.x - forwardX * 12, car.y - forwardY * 12);
    }

    // Lap counting: crossing the start/finish line forward.
    let lapEvent = false;
    if (prevS > track.length * 0.75 && car.s < track.length * 0.25 && car.speed > 0) {
      // The first crossing only starts lap 1; later crossings time a full lap.
      if (car.lap >= 1) {
        const lapMs = state.clockMs - car.lapStartTime;
        car.lastLapMs = lapMs;
        if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      }
      car.lap += 1;
      car.lapStartTime = state.clockMs;
      lapEvent = true;
      if (car.lap > RACE_LAPS && !car.finished) {
        car.finished = true;
        car.finishMs = state.clockMs;
        if (state.winner === null) state.winner = car;
      }
    } else if (prevS < track.length * 0.25 && car.s > track.length * 0.75 && car.speed > 0) {
      car.lap = Math.max(0, car.lap - 1);
    }
    car.totalProgress = (car.lap - 1) * track.length + car.s;
    return lapEvent;
  }

  function separateCars() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = 26;
        if (dist > 0.01 && dist < min) {
          const push = (min - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          const tap = 24;
          a.vx -= nx * tap; a.vy -= ny * tap;
          b.vx += nx * tap; b.vy += ny * tap;
          if (a === state.player || b === state.player) {
            // A solid knock against the player bumps the camera.
            state.impact = Math.min(1, state.impact + 0.35 + push * 0.04);
          }
        }
      }
    }
  }

  function stepParticles(dt) {
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // Smoke (kind 0) hangs in the air: it keeps most of its drift
      // velocity while it fades, so a drift leaves a trailing cloud.
      // Dust (kind 1) settles faster.
      const drag = p.kind === 0 ? 0.9 : 1.6;
      p.vx *= 1 - drag * dt;
      p.vy *= 1 - drag * dt;
    }
    for (const s of skids) {
      if (!s.active) continue;
      s.alpha -= dt * 0.06;
      if (s.alpha <= 0) s.active = false;
    }
  }

  /**
   * One fixed step. `drive` is the player's { steer, throttle } for this step.
   * During the countdown the cars hold still; on GO the race runs.
   */
  function step(dt, drive) {
    let events = 0;
    state.impact = Math.max(0, state.impact - dt * 2.4);
    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.phase = PHASE_RACE;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase === PHASE_RACE || state.phase === PHASE_FINISHED) {
      if (state.phase === PHASE_RACE) state.raceMs += dt * 1000;
      state.clockMs += dt * 1000;
      const player = state.player;
      player.steer = drive.steer;
      player.throttle = drive.throttle;
      let playerLap = false;
      for (const car of cars) {
        if (car.finished) continue;
        if (car !== player) driveAi(car, dt);
        if (stepCar(car, dt) && car === player) playerLap = true;
      }
      separateCars();
      stepParticles(dt);
      const prevPosition = player.position;
      updatePositions();
      if (playerLap) events |= EVENT_LAP;
      if (player.position !== prevPosition) events |= EVENT_POSITION;
      if (player.finished && state.phase === PHASE_RACE) {
        state.phase = PHASE_FINISHED;
        events |= EVENT_FINISH;
      }
    }
    return events;
  }

  placeOnGrid();
  return { state, step, reset: placeOnGrid };
}
