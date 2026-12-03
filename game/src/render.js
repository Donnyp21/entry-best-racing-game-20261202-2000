// Rendering: world state in, pixels out. The camera chases the player's car
// (or frames the whole circuit on the title screen); the HUD lives in a fixed
// 1280x720 layer above the world. Everything is flat canvas shapes and text —
// the game ships no image assets at all.

import {
  CAM_ZOOM, CAR_LEN, CAR_WID, FONT_STACK, INK, LAPS_TO_WIN, LIGHTS,
  PX_TO_KMH, ROAD_HALF, VIEW_H, VIEW_W, WORLD_H, WORLD_W,
} from './config.js';
import { PHASE_DONE, PHASE_LIGHTS, PHASE_RUN } from './world.js';
import { seededRandom } from './random.js';

export const SCR_TITLE = 'title';
export const SCR_LIGHTS = 'lights';
export const SCR_PLAY = 'play';
export const SCR_HOLD = 'paused';
export const SCR_END = 'finished';

/** Milliseconds as M:SS.mmm, or a dash placeholder when there is no time. */
export function fmtClock(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = Math.floor(ms % 1000);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(r).padStart(3, '0');
}

export function makeRenderer(canvas, track) {
  const g = canvas.getContext('2d');
  const cam = { x: 1300, y: 800, zoom: 0.44 };
  let wobble = 0;

  // Scenery, scattered once with a fixed seed: palms along the beach strip,
  // pines on the grass, everything kept off the asphalt and out of the lagoon.
  const scenery = [];
  {
    const rng = seededRandom(20261202);
    let tries = 0;
    while (scenery.length < 96 && tries < 5000) {
      tries += 1;
      const palm = scenery.length >= 68;
      const x = 70 + rng() * (WORLD_W - 140);
      const y = palm ? 1428 + rng() * 34 : 70 + rng() * 1330;
      if (!palm) {
        const ex = (x - 1470) / 265;
        const ey = (y - 500) / 200;
        if (ex * ex + ey * ey < 1) continue;
      }
      if (track.locate(x, y, -1).gap < ROAD_HALF + 44) continue;
      scenery.push({ x, y, palm, size: 12 + rng() * 8, phase: rng() * 6.28 });
    }
  }

  function label(text, x, y, size, colour, align, weight) {
    g.font = (weight || 700) + ' ' + size + 'px ' + FONT_STACK;
    g.fillStyle = colour;
    g.textAlign = align || 'left';
    g.fillText(text, x, y);
  }

  function paintBackdrop() {
    g.fillStyle = INK.grass;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    // Mowing stripes: alternating darker grass bands.
    g.fillStyle = INK.grassDark;
    for (let x = 0; x < WORLD_W; x += 260) g.fillRect(x, 0, 130, 1420);
    // Beach, then sea with a foam line and darker swells.
    g.fillStyle = INK.sand;
    g.fillRect(0, 1420, WORLD_W, 90);
    g.fillStyle = INK.sea;
    g.fillRect(0, 1510, WORLD_W, WORLD_H - 1510);
    g.fillStyle = INK.seaDeep;
    for (let x = 40; x < WORLD_W; x += 300) {
      g.beginPath();
      g.arc(x, 1585, 52, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= WORLD_W; x += 90) {
      const y = 1512 + Math.sin(x / 130) * 4;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    // The lagoon inside the carousel.
    g.fillStyle = INK.sand;
    g.beginPath();
    g.ellipse(1470, 500, 238, 178, 0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK.lagoon;
    g.beginPath();
    g.ellipse(1470, 500, 208, 148, 0.3, 0, Math.PI * 2);
    g.fill();
    // Circuit name lettered on the sand by the home straight.
    g.save();
    g.translate(1300, 1472);
    g.font = '800 40px ' + FONT_STACK;
    g.fillStyle = 'rgba(122, 88, 44, 0.5)';
    g.textAlign = 'center';
    g.fillText('C O R A L   C O A S T', 0, 0);
    g.restore();
  }

  function paintRoad() {
    const pts = track.samples;
    const n = pts.length;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const trace = (inset) => {
      g.beginPath();
      for (let i = 0; i <= n; i += 1) {
        const p = pts[i % n];
        const x = p.x - Math.sin(p.ang) * inset;
        const y = p.y + Math.cos(p.ang) * inset;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    };
    g.strokeStyle = INK.road;
    g.lineWidth = ROAD_HALF * 2;
    trace(0);
    g.stroke();
    g.strokeStyle = INK.edgeLine;
    g.lineWidth = 3;
    trace(ROAD_HALF - 5);
    g.stroke();
    trace(-(ROAD_HALF - 5));
    g.stroke();
    // Painted curbs on the bends that bite.
    for (let i = 0; i < n; i += 3) {
      const p = pts[i];
      if (Math.abs(p.curv) < 0.0016) continue;
      const side = p.curv > 0 ? 1 : -1;
      g.save();
      g.translate(p.x - Math.sin(p.ang) * side * ROAD_HALF, p.y + Math.cos(p.ang) * side * ROAD_HALF);
      g.rotate(p.ang);
      g.fillStyle = (i / 3) % 2 === 0 ? INK.curbA : INK.curbB;
      g.fillRect(-7, -7, 14, 14);
      g.restore();
    }
    g.strokeStyle = INK.centreLine;
    g.lineWidth = 4;
    g.setLineDash([24, 36]);
    trace(0);
    g.stroke();
    g.setLineDash([]);
    // Chequered start line and its banner.
    const at = track.posAt(0);
    g.save();
    g.translate(at.x, at.y);
    g.rotate(at.ang);
    const cellW = (ROAD_HALF * 2) / 8;
    for (let r = 0; r < 2; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        g.fillStyle = (r + c) % 2 === 0 ? '#141414' : '#f4f1e8';
        g.fillRect(-ROAD_HALF + c * cellW, -9 + r * 9, cellW, 9);
      }
    }
    g.fillStyle = INK.hudFace;
    g.fillRect(-72, -ROAD_HALF - 48, 144, 27);
    label('FINISH', 0, -ROAD_HALF - 28, 19, INK.accent, 'center', 800);
    g.restore();
  }

  function paintScenery(now) {
    for (const d of scenery) {
      if (d.palm) {
        const sway = Math.sin(now / 950 + d.phase) * 0.13;
        g.strokeStyle = INK.trunk;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(d.x, d.y);
        g.lineTo(d.x + Math.sin(sway) * 9, d.y - 23);
        g.stroke();
        g.fillStyle = INK.leaf;
        for (let f = 0; f < 5; f += 1) {
          const a = (f / 5) * Math.PI * 2 + sway;
          g.beginPath();
          g.ellipse(d.x + Math.sin(sway) * 9 + Math.cos(a) * 13, d.y - 23 + Math.sin(a) * 6, 13, 4.5, a, 0, Math.PI * 2);
          g.fill();
        }
      } else {
        g.fillStyle = INK.trunk;
        g.fillRect(d.x - 2, d.y - 2, 4, 9);
        g.fillStyle = d.size > 16 ? INK.leaf : INK.leafDark;
        g.beginPath();
        g.moveTo(d.x, d.y - d.size * 2.1);
        g.lineTo(d.x - d.size * 0.78, d.y);
        g.lineTo(d.x + d.size * 0.78, d.y);
        g.closePath();
        g.fill();
      }
    }
  }

  function paintSkids(state) {
    g.lineCap = 'round';
    for (const s of state.skids) {
      if (!s.on) continue;
      g.strokeStyle = 'rgba(18, 18, 20, ' + (s.fade * 0.85).toFixed(3) + ')';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(s.x1, s.y1);
      g.lineTo(s.x2, s.y2);
      g.stroke();
    }
  }

  function paintPuffs(state) {
    for (const p of state.puffs) {
      if (!p.on) continue;
      const share = p.life / p.full;
      g.fillStyle = p.kind === 0
        ? 'rgba(232, 230, 224, ' + (0.5 * share).toFixed(3) + ')'
        : 'rgba(216, 192, 142, ' + (0.55 * share).toFixed(3) + ')';
      g.beginPath();
      g.arc(p.x, p.y, p.size * (1.7 - share * 0.7), 0, Math.PI * 2);
      g.fill();
    }
  }

  function paintCar(car) {
    const hl = CAR_LEN / 2;
    const hw = CAR_WID / 2;
    g.save();
    g.translate(car.x, car.y);
    g.rotate(car.heading);
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath();
    g.roundRect(-hl + 2, -hw + 3, CAR_LEN, CAR_WID, 6);
    g.fill();
    g.fillStyle = car.def.paint;
    g.beginPath();
    g.roundRect(-hl, -hw, CAR_LEN, CAR_WID, 6);
    g.fill();
    g.fillStyle = car.def.shade;
    g.beginPath();
    g.roundRect(-hl - 3, -hw - 2, 8, CAR_WID + 4, 3);
    g.fill();
    g.fillStyle = '#232a33';
    g.beginPath();
    g.roundRect(-3, -hw + 3, 12, CAR_WID - 6, 3);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(-hl + 7, -2, CAR_LEN - 14, 4);
    g.fillStyle = '#fff6bf';
    g.fillRect(hl - 3, -hw + 2, 3, 4);
    g.fillRect(hl - 3, hw - 6, 3, 4);
    label(car.def.name[0], -hl + 10, 4, 11, '#ffffff', 'center', 800);
    g.restore();
    if (car.def.player) {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(car.x, car.y, 27, 0, Math.PI * 2);
      g.stroke();
    }
  }

  function box(x, y, w, h) {
    g.fillStyle = INK.hudFace;
    g.beginPath();
    g.roundRect(x, y, w, h, 12);
    g.fill();
  }

  function paintMinimap(state) {
    const mw = 228;
    const mh = 148;
    const x0 = VIEW_W - mw - 16;
    const y0 = VIEW_H - mh - 16;
    const k = Math.min(mw / WORLD_W, mh / WORLD_H);
    const ox = x0 + (mw - WORLD_W * k) / 2;
    const oy = y0 + (mh - WORLD_H * k) / 2;
    box(x0 - 8, y0 - 8, mw + 16, mh + 16);
    g.strokeStyle = '#d5dde2';
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.beginPath();
    const pts = track.samples;
    for (let i = 0; i <= pts.length; i += 1) {
      const p = pts[i % pts.length];
      const x = ox + p.x * k;
      const y = oy + p.y * k;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    const start = track.posAt(0);
    g.fillStyle = INK.accent;
    g.fillRect(ox + start.x * k - 3, oy + start.y * k - 3, 6, 6);
    for (const car of state.cars) {
      g.fillStyle = car.def.paint;
      g.beginPath();
      g.arc(ox + car.x * k, oy + car.y * k, car.def.player ? 6 : 4.5, 0, Math.PI * 2);
      g.fill();
      if (car.def.player) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.stroke();
      }
    }
  }

  function paintHud(state) {
    const me = state.player;
    g.save();
    g.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
    box(16, 14, 252, 106);
    label('LAP ' + Math.min(me.lap, LAPS_TO_WIN) + '/' + LAPS_TO_WIN, 34, 60, 40, INK.hudText, 'left', 800);
    const sub = me.lap > LAPS_TO_WIN ? 'FINISH' : me.lap === LAPS_TO_WIN ? 'FINAL LAP' : 'BEST ' + fmtClock(me.bestLapMs);
    label(sub, 34, 94, 20, me.lap === LAPS_TO_WIN ? INK.accent : INK.hudDim, 'left', 600);
    box(506, 14, 268, 106);
    const speed = Math.hypot(me.vx, me.vy);
    label(String(Math.round(speed * PX_TO_KMH)), 640, 80, 60, INK.hudText, 'center', 800);
    label('km/h', 640, 108, 19, INK.hudDim, 'center', 600);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.fillRect(526, 110, 228, 5);
    const share = Math.min(1, speed / 540);
    g.fillStyle = share > 0.9 ? '#ff5a3c' : INK.accent;
    g.fillRect(526, 110, 228 * share, 5);
    box(1012, 14, 252, 106);
    label('P' + me.place + '/4', 1246, 60, 40, me.place === 1 ? INK.accent : INK.hudText, 'right', 800);
    label(fmtClock(me.finished ? me.finishMs : state.clockMs), 1246, 94, 20, INK.hudDim, 'right', 600);
    if (me.offRoad && state.phase === PHASE_RUN) {
      label('OFF TRACK — SLOW!', 640, 166, 26, INK.warn, 'center', 800);
    }
    paintMinimap(state);
    if (state.clockMs < 9000 && state.phase === PHASE_RUN) {
      label('↑ / W accelerate    ↓ / S brake    ← → steer    P pause    R restart', 34, 698, 18, 'rgba(255,255,255,0.72)', 'left', 600);
    }
    g.restore();
  }

  function paintStreaks(state, viewScale) {
    const me = state.player;
    const speed = Math.hypot(me.vx, me.vy);
    const share = speed / 540;
    if (share < 0.72) return;
    const total = Math.floor((share - 0.72) * 42);
    const w = canvas.width;
    const h = canvas.height;
    const tick = Math.floor(performance.now() / 16);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.strokeStyle = INK.streak;
    g.lineWidth = 2 * viewScale;
    for (let i = 0; i < total; i += 1) {
      const len = (30 + share * 62) * viewScale;
      g.beginPath();
      if (i % 2 === 0) {
        const band = Math.max(6, Math.floor(h * 0.08));
        const y = i % 4 === 0 ? ((i * 97 + tick * 41) % band) + 4 : h - (((i * 97 + tick * 41) % band) + 4);
        const x = (i * 389 + tick * 7) % Math.max(10, Math.floor(w));
        g.moveTo(x, y);
        g.lineTo(x - len, y);
      } else {
        const band = Math.max(6, Math.floor(w * 0.06));
        const x = i % 4 === 1 ? ((i * 131 + tick * 37) % band) + 4 : w - (((i * 131 + tick * 37) % band) + 4);
        const y = (i * 271 + tick * 5) % Math.max(10, Math.floor(h));
        g.moveTo(x, y);
        g.lineTo(x, y - len);
      }
      g.stroke();
    }
    g.restore();
  }

  function paintLights(state) {
    g.save();
    g.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
    const cx = VIEW_W / 2;
    const cy = 208;
    box(cx - 150, cy - 46, 300, 92);
    for (let i = 0; i < LIGHTS.count; i += 1) {
      g.fillStyle = i < state.litCount ? '#ff3b30' : 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.arc(cx - 90 + i * 90, cy, 30, 0, Math.PI * 2);
      g.fill();
    }
    if (state.phase === PHASE_RUN && state.clockMs < 700) {
      label('GO!', cx, cy + 128, 70, INK.go, 'center', 800);
    }
    g.restore();
  }

  function panel(title, lines, prompt, titleColour) {
    g.save();
    g.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
    const w = 648;
    const h = 152 + lines.length * 36 + 68;
    const x = (VIEW_W - w) / 2;
    const y = (VIEW_H - h) / 2;
    box(x, y, w, h);
    label(title, VIEW_W / 2, y + 74, 50, titleColour || INK.hudText, 'center', 800);
    lines.forEach((line, i) => {
      label(line.text, VIEW_W / 2, y + 126 + i * 36, line.size || 22, line.colour || INK.hudDim, 'center', line.weight || 600);
    });
    label(prompt, VIEW_W / 2, y + h - 30, 24, INK.accent, 'center', 700);
    g.restore();
    return y;
  }

  function paintTitle(bestMs) {
    const top = panel('SUNSET COAST', [
      { text: 'Three laps of the Coral Coast Circuit — beat MANTA, VORTEX and EMBER.', size: 22 },
      { text: 'Brake early for the hairpin. Drift the carousel. Own the home straight.', size: 22 },
      { text: '↑ / W gas    ↓ / S brake    ← → steer    Click also works', size: 20 },
      { text: bestMs > 0 ? 'Your best race: ' + fmtClock(bestMs) : 'No race finished yet — set the first time.', size: 20, colour: INK.accent },
    ], 'Press Space or click to start');
    g.save();
    g.setTransform(canvas.width / VIEW_W, 0, 0, canvas.height / VIEW_H, 0, 0);
    label('G R A N D   P R I X', VIEW_W / 2, top - 22, 26, INK.accent, 'center', 800);
    g.restore();
  }

  function paintEnd(state) {
    const me = state.player;
    const order = [...state.cars].sort((a, b) => a.place - b.place);
    const lines = [{
      text: 'Your time ' + fmtClock(me.finishMs) + '  ·  Best lap ' + fmtClock(me.bestLapMs),
      size: 22, colour: INK.hudText, weight: 700,
    }];
    for (const car of order) {
      const tail = car.finished ? fmtClock(car.finishMs) : '+' + Math.max(1, LAPS_TO_WIN - car.lap + 1) + ' LAP';
      lines.push({
        text: 'P' + car.place + '  ' + car.def.name + '   ' + tail + '   Best lap ' + fmtClock(car.bestLapMs),
        size: 22,
        colour: car.def.player ? INK.accent : INK.hudDim,
        weight: car.def.player ? 800 : 600,
      });
    }
    panel(me.place === 1 ? 'YOU WIN!' : 'FINISH — P' + me.place, lines, 'Press R or Space to race again', me.place === 1 ? INK.accent : INK.hudText);
  }

  function fitCanvas() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
  }

  function draw(state, screen, opts) {
    const viewScale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
    const me = state.player;
    if (screen === SCR_TITLE) {
      cam.x += (1300 - cam.x) * 0.08;
      cam.y += (800 - cam.y) * 0.08;
      cam.zoom += (0.44 - cam.zoom) * 0.08;
    } else {
      const ahead = 92;
      const tx = me.x + Math.cos(me.heading) * ahead;
      const ty = me.y + Math.sin(me.heading) * ahead;
      cam.x += (tx - cam.x) * 0.12;
      cam.y += (ty - cam.y) * 0.12;
      cam.zoom += (CAM_ZOOM - cam.zoom) * 0.1;
    }
    const halfW = VIEW_W / 2 / cam.zoom;
    const halfH = VIEW_H / 2 / cam.zoom;
    cam.x = Math.max(halfW - 120, Math.min(WORLD_W - halfW + 120, cam.x));
    cam.y = Math.max(halfH - 120, Math.min(WORLD_H - halfH + 120, cam.y));
    // The impact bump: squared, so a tap is invisible and a real knock wobbles.
    wobble += 0.9;
    const amp = state.impact * state.impact * 7;
    const ox = amp * Math.sin(wobble);
    const oy = amp * Math.cos(wobble * 0.83);
    const k = viewScale * cam.zoom;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = INK.sky;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, canvas.width / 2 - (cam.x + ox) * k, canvas.height / 2 - (cam.y + oy) * k);
    paintBackdrop();
    paintRoad();
    paintSkids(state);
    paintScenery(opts.now);
    paintPuffs(state);
    const sorted = [...state.cars].sort((a, b) => (a.def.player ? 1 : 0) - (b.def.player ? 1 : 0));
    for (const car of sorted) paintCar(car);
    paintStreaks(state, viewScale);
    if (screen === SCR_TITLE) {
      paintTitle(opts.bestMs);
    } else {
      paintHud(state);
      if (screen === SCR_LIGHTS || state.phase === PHASE_LIGHTS) paintLights(state);
      if (screen === SCR_HOLD) panel('PAUSED', [{ text: 'The coast will wait for you.' }], 'Press P to resume');
      else if (screen === SCR_END || state.phase === PHASE_DONE) paintEnd(state);
    }
  }

  fitCanvas();
  window.addEventListener('resize', fitCanvas);
  return {
    draw,
    /** Jump the camera somewhere at once (screenshot staging). */
    snap(car, overview) {
      if (overview) {
        cam.x = 1300; cam.y = 800; cam.zoom = 0.44;
        return;
      }
      cam.x = car.x + Math.cos(car.heading) * 92;
      cam.y = car.y + Math.sin(car.heading) * 92;
      cam.zoom = CAM_ZOOM;
    },
  };
}
