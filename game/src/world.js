// The race simulation. No canvas, no browser: cars, arcade physics, three AI
// rivals, laps, timing, positions, plus the visual side-effects the renderer
// needs (skid marks, smoke and dust, an impact value for the camera bump).
// step() advances one fixed substep and returns event flags for the shell.

import { CAR_LEN, LAPS_TO_WIN, LIGHTS, PHYS } from './config.js';
import { seededRandom } from './random.js';

export const EV_LAP = 1;
export const EV_FINISH = 2;
export const EV_HIT = 4;
export const EV_BEEP = 8;
export const EV_GO = 16;

export const PHASE_LIGHTS = 'lights';
export const PHASE_RUN = 'run';
export const PHASE_DONE = 'done';

export const ROSTER = [
  { name: 'SUN', paint: '#ffb454', shade: '#c07c24', player: true, pace: 1, nerve: 0.6 },
  { name: 'MANTA', paint: '#39c2d7', shade: '#1f7d90', player: false, pace: 0.985, nerve: 0.5 },
  { name: 'VORTEX', paint: '#b07fe8', shade: '#6f45a3', player: false, pace: 0.962, nerve: 0.9 },
  { name: 'EMBER', paint: '#ef5d60', shade: '#993236', player: false, pace: 0.94, nerve: 1.35 },
];

const SKID_POOL = 720;
const PUFF_POOL = 260;

function blankCar(def, slot) {
  return {
    def,
    slot,
    x: 0, y: 0, heading: 0, vx: 0, vy: 0,
    lap: 1, lapsDone: 0, prog: 0, sPos: 0, off: 0, idxHint: -1, prevS: 0,
    finished: false, finishMs: 0, lapStartMs: 0, bestLapMs: 0,
    place: slot + 1, drifting: false, slip: 0, offRoad: false,
    lane: 0, think: 0, targetSpeed: 0,
  };
}

export function makeWorld(track, seed) {
  const rng = seededRandom(seed);
  const cars = ROSTER.map((def, i) => blankCar(def, i));
  // Grid: two rows behind the line, player at the back — there is a race to win.
  cars.forEach((car, i) => {
    const back = 34 + Math.floor(i / 2) * 40;
    const side = i % 2 === 0 ? -19 : 19;
    const at = track.posAt(-back);
    // Sideways offset along the centreline normal (-sin, cos).
    car.x = at.x - Math.sin(at.ang) * side;
    car.y = at.y + Math.cos(at.ang) * side;
    car.heading = at.ang;
    const loc = track.locate(car.x, car.y, -1);
    car.idxHint = loc.idx;
    car.sPos = loc.s - track.total;
    car.prevS = car.sPos;
    // Progress starts negative behind the line, so the first crossing of the
    // start line begins lap 1 instead of completing it.
    car.prog = car.sPos > track.total / 2 ? car.sPos - track.total : car.sPos;
    car.lane = side * 0.4;
  });

  const skids = [];
  for (let i = 0; i < SKID_POOL; i += 1) skids.push({ x1: 0, y1: 0, x2: 0, y2: 0, fade: 0, on: false });
  let skidHead = 0;
  const puffs = [];
  for (let i = 0; i < PUFF_POOL; i += 1) puffs.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, full: 1, kind: 0, size: 4, on: false });
  let puffHead = 0;

  const world = {
    track,
    cars,
    player: cars[0],
    phase: PHASE_LIGHTS,
    lightsLeft: LIGHTS.count * LIGHTS.each,
    litCount: 0,
    clockMs: 0,
    impact: 0,
    skids,
    puffs,
    step,
  };

  function emitPuff(x, y, kind, baseLife, spreadVx, spreadVy) {
    const p = puffs[puffHead];
    puffHead = (puffHead + 1) % PUFF_POOL;
    p.x = x; p.y = y;
    p.vx = spreadVx + (rng() - 0.5) * 22;
    p.vy = spreadVy + (rng() - 0.5) * 22;
    p.full = baseLife * (0.8 + rng() * 0.45);
    p.life = p.full;
    p.kind = kind;
    p.size = 3.5 + rng() * 3.5;
    p.on = true;
  }

  function laySkid(x1, y1, x2, y2) {
    const s = skids[skidHead];
    skidHead = (skidHead + 1) % SKID_POOL;
    s.x1 = x1; s.y1 = y1; s.x2 = x2; s.y2 = y2;
    s.fade = 0.5;
    s.on = true;
  }

  // One car's physics for one substep. ctl = {up, down, steer (-1..1)}.
  function drive(car, ctl, dt) {
    const cosH = Math.cos(car.heading);
    const sinH = Math.sin(car.heading);
    let fwd = car.vx * cosH + car.vy * sinH;
    let lat = -car.vx * sinH + car.vy * cosH;

    if (ctl.up) fwd += PHYS.throttle * dt;
    if (ctl.down) {
      if (fwd > 12) fwd -= PHYS.brakePower * dt;
      else fwd -= PHYS.throttle * 0.55 * dt;   // reverse gear
    }
    const drag = PHYS.dragQuad * fwd * Math.abs(fwd) / 540 + PHYS.dragRoll * Math.sign(fwd);
    fwd -= drag * dt;
    if (car.offRoad) {
      fwd -= fwd * PHYS.dirtDrag * dt;
      if (fwd > PHYS.dirtTop) fwd = Math.max(PHYS.dirtTop, fwd - 320 * dt);
    }
    fwd = Math.max(-PHYS.reverseTop, Math.min(PHYS.topSpeed, fwd));

    // Steering bites less as speed rises; trail the lock smoothly.
    const speedShare = Math.max(-1, Math.min(1, fwd / 140));
    const yaw = ctl.steer * PHYS.steerRate * speedShare / (1 + Math.max(0, fwd) * 0.0011);
    car.heading += yaw * dt;

    // Drift state: big slip angle at speed means the rear is out.
    const slipAngle = Math.atan2(lat, Math.abs(fwd) + 0.001);
    const wasDrifting = car.drifting;
    car.slip = Math.max(-1, Math.min(1, slipAngle / 0.5));
    // A drift starts two ways: the rear steps out (big slip angle), or the
    // driver throws the car in with full lock at speed.
    const thrownIn = Math.abs(ctl.steer) > 0.85 && fwd > PHYS.driftMinSpeed;
    car.drifting = fwd > PHYS.driftMinSpeed && (Math.abs(slipAngle) > 0.21 || thrownIn);
    if (car.drifting && !wasDrifting && car === world.player) {
      world.impact = Math.max(world.impact, 0.3);
    }
    const grip = car.drifting ? PHYS.gripDrift : PHYS.gripRoad;
    lat -= lat * Math.min(1, grip * dt);
    if (car.drifting) {
      // Hold a slip angle: feed some forward pace into sideways slide.
      lat += Math.sign(lat || ctl.steer || 1) * Math.abs(fwd) * Math.sin(PHYS.driftSlip) * 1.9 * dt;
    }

    const nCos = Math.cos(car.heading);
    const nSin = Math.sin(car.heading);
    car.vx = nCos * fwd - nSin * lat;
    car.vy = nSin * fwd + nCos * lat;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Where are we now?
    const loc = track.locate(car.x, car.y, car.idxHint);
    car.idxHint = loc.idx;
    car.sPos = loc.s;
    car.off = loc.off;
    car.offRoad = Math.abs(loc.off) > track.halfWidth + 6;
    if (car.offRoad) {
      // The rough ground pushes the car back towards the asphalt.
      const at = track.posAt(loc.s);
      const push = (Math.abs(loc.off) - (track.halfWidth + 6)) * 2.4;
      car.x += Math.sin(at.ang) * Math.sign(loc.off) * push * dt;
      car.y -= Math.cos(at.ang) * Math.sign(loc.off) * push * dt;
    }

    // Progress by accumulated arc delta (wrap-corrected), so starting behind
    // the line and lapping both count exactly once.
    let ds = car.sPos - car.prevS;
    if (ds < -track.total / 2) ds += track.total;
    else if (ds > track.total / 2) ds -= track.total;
    car.prevS = car.sPos;
    const progBefore = car.prog;
    car.prog += ds;
    const doneOf = (p) => (p <= 0 ? 0 : Math.floor(p / track.total));
    const doneBefore = doneOf(progBefore);
    const doneNow = doneOf(car.prog);
    if (doneNow > doneBefore) {
      car.lapsDone = doneNow;
      car.lap = doneNow + 1;
      const lapMs = world.clockMs - car.lapStartMs;
      if (lapMs > 0 && (car.bestLapMs === 0 || lapMs < car.bestLapMs)) car.bestLapMs = lapMs;
      car.lapStartMs = world.clockMs;
      if (car === world.player) world.events |= EV_LAP;
      if (car.lapsDone >= LAPS_TO_WIN && !car.finished) {
        car.finished = true;
        car.finishMs = world.clockMs;
        if (car === world.player) { world.events |= EV_FINISH; world.phase = PHASE_DONE; }
      }
    } else if (doneNow < doneBefore) {
      car.lapsDone = doneNow;
      car.lap = Math.max(1, doneNow + 1);
    }

    // Side effects: skids and puffs from the rear axle.
    const rearX = car.x - nCos * (CAR_LEN / 2);
    const rearY = car.y - nSin * (CAR_LEN / 2);
    if (car.drifting) {
      const lx = rearX + nSin * 8;
      const ly = rearY - nCos * 8;
      const rx = rearX - nSin * 8;
      const ry = rearY + nCos * 8;
      if (car.lastL) {
        laySkid(car.lastL[0], car.lastL[1], lx, ly);
        laySkid(car.lastR[0], car.lastR[1], rx, ry);
      }
      car.lastL = [lx, ly];
      car.lastR = [rx, ry];
      const slipShare = Math.min(1, Math.abs(car.slip));
      emitPuff(rearX, rearY, 0, 0.55 + slipShare * 0.8, -car.vx * 0.08, -car.vy * 0.08);
    } else {
      car.lastL = null;
      car.lastR = null;
      if (car.offRoad && Math.abs(fwd) > 60 && rng() < 0.5) {
        emitPuff(rearX, rearY, 1, 0.4 + rng() * 0.3, -car.vx * 0.05, -car.vy * 0.05);
      }
    }
    return fwd;
  }

  function aiControl(car, dt) {
    car.think -= dt;
    const speed = Math.hypot(car.vx, car.vy);
    const look = 62 + speed * 0.55;
    const aim = track.posAt(car.sPos + look);
    if (car.think <= 0) {
      car.think = 0.14;
      // Lane wander + mistakes: a target offset that drifts over time.
      car.lane += (rng() - 0.5) * car.def.nerve * 14;
      const margin = track.halfWidth - 15;
      car.lane = Math.max(-margin, Math.min(margin, car.lane));
      // Corner speed from the worst bend in the next stretch of road.
      const bend = Math.abs(track.worstBend(car.sPos + 30, 210));
      const cornerSpeed = Math.sqrt(300 / Math.max(bend, 0.0004));
      let goal = Math.min(PHYS.topSpeed * car.def.pace, Math.max(120, cornerSpeed));
      const gap = world.player.prog - car.prog;
      if (gap > 260) goal *= 1.03;        // rubber-band: chase a runaway player
      if (gap < -260) goal *= 0.97;
      car.targetSpeed = goal;
    }
    const tx = aim.x - Math.sin(aim.ang) * car.lane;
    const ty = aim.y + Math.cos(aim.ang) * car.lane;
    const want = Math.atan2(ty - car.y, tx - car.x);
    let diff = want - car.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return {
      up: speed < car.targetSpeed,
      down: speed > car.targetSpeed * 1.09,
      steer: Math.max(-1, Math.min(1, diff * 2.3)),
    };
  }

  function collide() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const min = 30;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const shove = (min - d) / 2;
        a.x -= nx * shove; a.y -= ny * shove;
        b.x += nx * shove; b.y += ny * shove;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const impulse = -rel * 0.72;
          a.vx -= nx * impulse; a.vy -= ny * impulse;
          b.vx += nx * impulse; b.vy += ny * impulse;
          if (a === world.player || b === world.player) {
            world.impact = Math.max(world.impact, Math.min(1, 0.35 + Math.abs(rel) * 0.04));
            world.events |= EV_HIT;
          }
        }
      }
    }
  }

  function step(dt, input) {
    world.events = 0;
    if (world.phase === PHASE_LIGHTS) {
      const before = Math.ceil(world.lightsLeft / LIGHTS.each);
      world.lightsLeft -= dt;
      const after = Math.ceil(Math.max(0, world.lightsLeft) / LIGHTS.each);
      if (after < before) world.events |= EV_BEEP;
      world.litCount = LIGHTS.count - after;
      if (world.lightsLeft <= 0) {
        world.phase = PHASE_RUN;
        world.events |= EV_GO;
        cars.forEach((car) => { car.lapStartMs = 0; });
      }
      return world.events;
    }
    world.clockMs += dt * 1000;
    for (const car of cars) {
      if (car.finished) continue;
      const ctl = car.def.player ? input : aiControl(car, dt);
      drive(car, ctl, dt);
    }
    collide();
    // Places from total progress.
    const order = [...cars].sort((p, q) => q.prog - p.prog);
    order.forEach((car, i) => { car.place = i + 1; });
    // Particles and skid fade.
    for (const p of puffs) {
      if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) { p.on = false; continue; }
      const dragK = p.kind === 0 ? 0.9 : 1.6;
      const keep = Math.exp(-dragK * dt);
      p.vx *= keep; p.vy *= keep;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const s of skids) {
      if (!s.on) continue;
      s.fade -= dt / 16;
      if (s.fade <= 0) s.on = false;
    }
    world.impact *= Math.exp(-2.4 * dt);
    return world.events;
  }

  world.events = 0;
  return world;
}
