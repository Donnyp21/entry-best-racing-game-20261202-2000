// Drawing only: the world's state and the current screen in, pixels out. The
// camera follows the player's car; the HUD is drawn in a fixed 1280x720
// logical space on top. Flat shapes and canvas text, no images, so the game
// needs no asset files at all.
import { CAMERA_ZOOM, CAR, COUNTDOWN, FONT, PALETTE, RACE_LAPS, TRACK_HALF_WIDTH, VIEW, WORLD } from './config.js';
import { KMH_PER_PX } from './config.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

const TREE_COUNT = 70;
const PALM_COUNT = 26;

/** Format milliseconds as M:SS.mmm. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const totalSeconds = ms / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function mulberry(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const camera = { x: 1300, y: 850, zoom: 0.45 };
  // Free-running phase for the impact wobble: advanced once per frame,
  // so the bump oscillates at a steady rate whatever the clock source.
  let shakePhase = 0;
  const fonts = new Map();

  // Decorations, placed once: palms along the beach straight, pines inland,
  // all kept clear of the asphalt.
  const decorations = [];
  {
    const random = mulberry(20261202);
    let placed = 0;
    let guard = 0;
    while (placed < TREE_COUNT + PALM_COUNT && guard < 4000) {
      guard += 1;
      const palm = placed >= TREE_COUNT;
      // Palms line the beach; pines stay on the grass, clear of the lagoon.
      const x = 80 + random() * (WORLD.width - 160);
      const y = palm ? 1430 + random() * 36 : 80 + random() * 1340;
      if (!palm) {
        const lx = (x - 1470) / 250;
        const ly = (y - 500) / 190;
        if (lx * lx + ly * ly < 1) continue;
      }
      const loc = track.locate(x, y);
      if (loc.distance < TRACK_HALF_WIDTH + 46) continue;
      decorations.push({ x, y, palm, size: palm ? 15 + random() * 6 : 13 + random() * 7, sway: random() * Math.PI * 2 });
      placed += 1;
    }
  }

  function text(value, x, y, size, color, align = 'left', weight = 700) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawBackdrop() {
    // Sea along the bottom, sand beach, grass everywhere else.
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    context.fillStyle = PALETTE.sea;
    context.fillRect(0, 1560, WORLD.width, WORLD.height - 1560);
    context.fillStyle = PALETTE.seaDeep;
    for (let x = 0; x < WORLD.width; x += 260) {
      context.beginPath();
      context.moveTo(x, 1590);
      context.quadraticCurveTo(x + 130, 1610, x + 260, 1590);
      context.lineTo(x + 260, 1560);
      context.lineTo(x, 1560);
      context.closePath();
      context.fill();
    }
    context.fillStyle = PALETTE.sand;
    context.fillRect(0, 1480, WORLD.width, 80);
    // The lagoon the carousel wraps around.
    context.fillStyle = PALETTE.lagoon;
    context.beginPath();
    context.ellipse(1470, 500, 210, 150, 0.3, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.sea;
    context.beginPath();
    context.ellipse(1470, 500, 150, 100, 0.3, 0, Math.PI * 2);
    context.fill();
    // Track name painted on the sand beside the home straight.
    context.save();
    context.translate(1350, 1530);
    context.font = `800 44px ${FONT}`;
    context.fillStyle = 'rgba(120, 84, 40, 0.55)';
    context.textAlign = 'center';
    context.fillText('C O R A L   C O A S T   C I R C U I T', 0, 0);
    context.restore();
  }

  function drawTrack() {
    const pts = track.points;
    const n = pts.length;
    // Asphalt.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK_HALF_WIDTH * 2;
    context.beginPath();
    context.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i += 1) context.lineTo(pts[i][0], pts[i][1]);
    context.closePath();
    context.stroke();
    // Edge lines.
    context.strokeStyle = PALETTE.lineWhite;
    context.lineWidth = 3;
    for (const side of [-1, 1]) {
      context.beginPath();
      for (let i = 0; i <= n; i += 1) {
        const p = pts[i % n];
        const h = track.heading[i % n];
        const x = p[0] - Math.sin(h) * side * (TRACK_HALF_WIDTH - 5);
        const y = p[1] + Math.cos(h) * side * (TRACK_HALF_WIDTH - 5);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
    }
    // Red/white curbs where the road bends hard.
    for (let i = 0; i < n; i += 3) {
      if (Math.abs(track.curvature[i]) < 0.0016) continue;
      const p = pts[i];
      const h = track.heading[i];
      const side = track.curvature[i] > 0 ? 1 : -1;
      const x = p[0] - Math.sin(h) * side * TRACK_HALF_WIDTH;
      const y = p[1] + Math.cos(h) * side * TRACK_HALF_WIDTH;
      context.fillStyle = Math.floor(i / 3) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
      context.save();
      context.translate(x, y);
      context.rotate(h);
      context.fillRect(-7, -7, 14, 14);
      context.restore();
    }
    // Centre dashes.
    context.strokeStyle = PALETTE.lineYellow;
    context.lineWidth = 4;
    context.setLineDash([26, 34]);
    context.beginPath();
    context.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n; i += 1) context.lineTo(pts[i][0], pts[i][1]);
    context.closePath();
    context.stroke();
    context.setLineDash([]);
    drawFinishLine();
  }

  function drawFinishLine() {
    const at = track.pointAt(0);
    const cols = 8;
    const rows = 2;
    const cellW = (TRACK_HALF_WIDTH * 2) / cols;
    const cellH = 9;
    context.save();
    context.translate(at.x, at.y);
    context.rotate(at.angle);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f0';
        context.fillRect(-TRACK_HALF_WIDTH + c * cellW, -cellH + r * cellH, cellW, cellH);
      }
    }
    context.restore();
    // FINISH gantry banner above the line.
    context.save();
    context.translate(at.x, at.y);
    context.rotate(at.angle);
    context.fillStyle = PALETTE.hud;
    context.fillRect(-70, -TRACK_HALF_WIDTH - 46, 140, 26);
    context.font = `800 19px ${FONT}`;
    context.fillStyle = PALETTE.accent;
    context.textAlign = 'center';
    context.fillText('FINISH', 0, -TRACK_HALF_WIDTH - 27);
    context.restore();
  }

  function drawDecorations(time) {
    for (const d of decorations) {
      if (d.palm) {
        const sway = Math.sin(time / 900 + d.sway) * 0.12;
        context.strokeStyle = PALETTE.trunk;
        context.lineWidth = 4;
        context.beginPath();
        context.moveTo(d.x, d.y);
        context.lineTo(d.x + Math.sin(sway) * 8, d.y - 22);
        context.stroke();
        context.fillStyle = PALETTE.tree;
        for (let f = 0; f < 5; f += 1) {
          const a = (f / 5) * Math.PI * 2 + sway;
          context.beginPath();
          context.ellipse(d.x + Math.sin(sway) * 8 + Math.cos(a) * 13, d.y - 22 + Math.sin(a) * 6, 13, 4.5, a, 0, Math.PI * 2);
          context.fill();
        }
      } else {
        context.fillStyle = PALETTE.trunk;
        context.fillRect(d.x - 2, d.y, 4, 8);
        context.fillStyle = d.size > 17 ? PALETTE.tree : PALETTE.treeDark;
        context.beginPath();
        context.moveTo(d.x, d.y - d.size * 2);
        context.lineTo(d.x - d.size * 0.75, d.y);
        context.lineTo(d.x + d.size * 0.75, d.y);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawSkids(state) {
    context.lineCap = 'round';
    for (const s of state.skids) {
      if (!s.active) continue;
      context.strokeStyle = `rgba(20, 20, 22, ${s.alpha.toFixed(3)})`;
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(s.x1, s.y1);
      context.lineTo(s.x2, s.y2);
      context.stroke();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      const fade = p.life / p.maxLife;
      context.fillStyle = p.kind === 0 ? `rgba(230, 230, 225, ${(0.55 * fade).toFixed(3)})` : `rgba(214, 190, 140, ${(0.6 * fade).toFixed(3)})`;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (1.6 - fade * 0.6), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCar(car) {
    const half = CAR.length / 2;
    const halfW = CAR.width / 2;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    // Shadow.
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.beginPath();
    context.roundRect(-half + 2, -halfW + 3, CAR.length, CAR.width, 6);
    context.fill();
    // Body: nose, cabin, rear wing, stripe — each car told apart by colour.
    context.fillStyle = car.def.color;
    context.beginPath();
    context.roundRect(-half, -halfW, CAR.length, CAR.width, 6);
    context.fill();
    context.fillStyle = car.def.dark;
    context.beginPath();
    context.roundRect(-half - 3, -halfW - 2, 8, CAR.width + 4, 3);
    context.fill();
    context.fillStyle = '#20262e';
    context.beginPath();
    context.roundRect(-4, -halfW + 3, 12, CAR.width - 6, 3);
    context.fill();
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    context.fillRect(-half + 6, -2, CAR.length - 12, 4);
    // Headlights and driver number.
    context.fillStyle = '#fff8c9';
    context.fillRect(half - 3, -halfW + 2, 3, 4);
    context.fillRect(half - 3, halfW - 6, 3, 4);
    context.font = `800 11px ${FONT}`;
    context.fillStyle = '#ffffff';
    context.textAlign = 'center';
    context.fillText(car.def.name[0], -half + 10, 4);
    context.restore();
    // Player marker: a white ring so the eye finds your car at once.
    if (car.def.player) {
      context.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(car.x, car.y, 26, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawSpeedLines(player, viewScale) {
    // Streaks only at the frame's edges, so they read as speed, not scratches
    // across the grass.
    const ratio = Math.abs(player.speed) / 540;
    if (ratio < 0.72) return;
    const count = Math.floor((ratio - 0.72) * 40);
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const w = canvas.width;
    const h = canvas.height;
    const tick = Math.floor(performance.now() / 16);
    context.strokeStyle = PALETTE.speedLine;
    context.lineWidth = 2 * viewScale;
    for (let i = 0; i < count; i += 1) {
      const len = (30 + ratio * 60) * viewScale;
      if (i % 2 === 0) {
        // Horizontal streaks along the top and bottom edges.
        const y = i % 4 === 0 ? ((i * 97 + tick * 41) % Math.floor(h * 0.08)) + 4 : h - (((i * 97 + tick * 41) % Math.floor(h * 0.08)) + 4);
        const x = (i * 389 + tick * 7) % Math.floor(w);
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - len, y);
        context.stroke();
      } else {
        // Vertical streaks along the left and right edges.
        const x = i % 4 === 1 ? ((i * 131 + tick * 37) % Math.floor(w * 0.06)) + 4 : w - (((i * 131 + tick * 37) % Math.floor(w * 0.06)) + 4);
        const y = (i * 271 + tick * 5) % Math.floor(h);
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x, y - len);
        context.stroke();
      }
    }
    context.restore();
  }

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.hudPanel;
    context.beginPath();
    context.roundRect(x, y, w, h, 12);
    context.fill();
  }

  function drawHud(state, extras) {
    const player = state.player;
    const lap = Math.max(1, Math.min(RACE_LAPS, player.lap));
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_PX);
    context.save();
    context.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
    // Lap counter, top left.
    panel(18, 16, 250, 108);
    text(`LAP ${lap}/${RACE_LAPS}`, 36, 62, 40, PALETTE.text, 'left', 800);
    text(player.lap > RACE_LAPS ? 'FINISH' : player.lap === RACE_LAPS ? 'FINAL LAP' : `BEST ${formatTime(player.bestLapMs)}`, 36, 96, 20, player.lap === RACE_LAPS ? PALETTE.accent : PALETTE.muted, 'left', 600);
    // Speed, top centre.
    panel(505, 16, 270, 108);
    text(String(kmh), 640, 82, 62, PALETTE.text, 'center', 800);
    text('km/h', 640, 110, 20, PALETTE.muted, 'center', 600);
    const speedRatio = Math.abs(player.speed) / 540;
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.fillRect(525, 112, 230, 5);
    context.fillStyle = speedRatio > 0.9 ? '#ff5a3c' : PALETTE.accent;
    context.fillRect(525, 112, 230 * speedRatio, 5);
    // Position and time, top right.
    panel(1012, 16, 250, 108);
    text(`P${player.position}/4`, 1244, 62, 40, player.position === 1 ? PALETTE.accent : PALETTE.text, 'right', 800);
    const shownMs = player.finished ? player.finishMs : state.raceMs;
    text(formatTime(shownMs), 1244, 96, 20, PALETTE.muted, 'right', 600);
    // Off-track warning.
    if (player.offTrack && state.phase === PHASE_RACE) {
      text('OFF TRACK — SLOW!', 640, 168, 26, '#ff8a5c', 'center', 800);
    }
    drawMinimap(state);
    // Controls hint, first seconds only.
    if (state.raceMs < 9000 && state.phase === PHASE_RACE) {
      text('↑ / W accelerate    ↓ / S brake    ← → steer    P pause    R restart', 36, 700, 18, 'rgba(255,255,255,0.75)', 'left', 600);
    }
    context.restore();
  }

  function drawMinimap(state) {
    const mw = 230;
    const mh = 150;
    const x0 = VIEW.width - mw - 18;
    const y0 = VIEW.height - mh - 18;
    const scale = Math.min(mw / WORLD.width, mh / WORLD.height);
    const ox = x0 + (mw - WORLD.width * scale) / 2;
    const oy = y0 + (mh - WORLD.height * scale) / 2;
    panel(x0 - 8, y0 - 8, mw + 16, mh + 16);
    context.strokeStyle = '#cfd6da';
    context.lineWidth = 4;
    context.lineJoin = 'round';
    context.beginPath();
    for (let i = 0; i <= track.points.length; i += 1) {
      const p = track.points[i % track.points.length];
      const x = ox + p[0] * scale;
      const y = oy + p[1] * scale;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
    const finish = track.pointAt(0);
    context.fillStyle = PALETTE.accent;
    context.fillRect(ox + finish.x * scale - 3, oy + finish.y * scale - 3, 6, 6);
    for (const car of state.cars) {
      context.fillStyle = car.def.color;
      context.beginPath();
      context.arc(ox + car.x * scale, oy + car.y * scale, car.def.player ? 6 : 4.5, 0, Math.PI * 2);
      context.fill();
      if (car.def.player) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2;
        context.stroke();
      }
    }
  }

  function drawCountdownLights(state) {
    const total = COUNTDOWN_LIGHTS_TOTAL;
    const lit = Math.min(3, Math.ceil((total - state.countdown) / 0.8));
    context.save();
    context.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
    const cx = VIEW.width / 2;
    const cy = 210;
    panel(cx - 150, cy - 46, 300, 92);
    for (let i = 0; i < 3; i += 1) {
      context.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
      context.beginPath();
      context.arc(cx - 90 + i * 90, cy, 30, 0, Math.PI * 2);
      context.fill();
    }
    if (state.phase === PHASE_RACE && state.raceMs < 700) {
      text('GO!', cx, cy + 130, 72, '#37e08b', 'center', 800);
    }
    context.restore();
  }

  function drawPanel(title, lines, prompt, accent) {
    context.save();
    context.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
    const w = 640;
    const h = 150 + lines.length * 36 + 70;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    panel(x, y, w, h);
    text(title, VIEW.width / 2, y + 74, 52, accent || PALETTE.text, 'center', 800);
    lines.forEach((line, i) => {
      text(line.text, VIEW.width / 2, y + 128 + i * 36, line.size || 22, line.color || PALETTE.muted, 'center', line.weight || 600);
    });
    text(prompt, VIEW.width / 2, y + h - 32, 24, PALETTE.accent, 'center', 700);
    context.restore();
  }

  function drawTitle(state, bestMs) {
    const lines = [
      { text: '3 laps around the Coral Coast Circuit — beat MANTA, VORTEX and EMBER.', size: 22 },
      { text: 'Brake early for the hairpin. Drift the carousel. Own the home straight.', size: 22 },
      { text: '↑ / W gas    ↓ / S brake    ← → steer    Click also works', size: 20 },
      { text: bestMs > 0 ? `Your best race: ${formatTime(bestMs)}` : 'No race finished yet — set the first time.', size: 20, color: PALETTE.accent },
    ];
    drawPanel('SUNSET COAST', lines, 'Press Space or click to start', PALETTE.text);
    // Title kicker above the panel.
    context.save();
    context.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
    text('G R A N D   P R I X', VIEW.width / 2, (VIEW.height - (150 + lines.length * 36 + 70)) / 2 - 24, 26, PALETTE.accent, 'center', 800);
    context.restore();
  }

  function drawFinished(state) {
    const player = state.player;
    const order = [...state.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    const lines = order.map((car) => ({
      text: `P${car.position}  ${car.def.name}   ${car.finished ? formatTime(car.finishMs) : `+${Math.max(1, RACE_LAPS - car.lap + 1)} LAP${RACE_LAPS - car.lap + 1 > 1 ? 'S' : ''}`}   Best lap ${formatTime(car.bestLapMs)}`,
      size: 22,
      color: car.def.player ? PALETTE.accent : PALETTE.muted,
      weight: car.def.player ? 800 : 600,
    }));
    lines.unshift({ text: `Your time ${formatTime(player.finishMs)}  ·  Best lap ${formatTime(player.bestLapMs)}`, size: 22, color: PALETTE.text, weight: 700 });
    drawPanel(player.position === 1 ? 'YOU WIN!' : `FINISH — P${player.position}`, lines, 'Press R or Space to race again', player.position === 1 ? PALETTE.accent : PALETTE.text);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants; `extras`
  // carries the best time and the clock for the palm sway. */
  function draw(state, screen, extras) {
    const viewScale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const player = state.player;
    // Camera: follow the car with a look-ahead; the title screen shows the
    // whole circuit instead.
    if (screen === SCREEN_TITLE) {
      camera.x += (1300 - camera.x) * 0.08;
      camera.y += (820 - camera.y) * 0.08;
      camera.zoom += (0.42 - camera.zoom) * 0.08;
    } else {
      const look = 90;
      const tx = player.x + Math.cos(player.angle) * look;
      const ty = player.y + Math.sin(player.angle) * look;
      camera.x += (tx - camera.x) * 0.12;
      camera.y += (ty - camera.y) * 0.12;
      camera.zoom += (CAMERA_ZOOM - camera.zoom) * 0.1;
    }
    const halfW = VIEW.width / 2 / camera.zoom;
    const halfH = VIEW.height / 2 / camera.zoom;
    camera.x = Math.max(halfW - 120, Math.min(WORLD.width - halfW + 120, camera.x));
    camera.y = Math.max(halfH - 120, Math.min(WORLD.height - halfH + 120, camera.y));
    // Camera bump: state.impact (impacts, hard drift entries) becomes a
    // few pixels of fast, decaying wobble — squared, so small taps stay
    // invisible and only a real knock moves the frame.
    shakePhase += 0.9;
    const bump = (state.impact ?? 0) * (state.impact ?? 0) * 7;
    const shakeX = bump * Math.sin(shakePhase);
    const shakeY = bump * Math.cos(shakePhase * 0.83);
    const scale = viewScale * camera.zoom;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(scale, 0, 0, scale, canvas.width / 2 - (camera.x + shakeX) * scale, canvas.height / 2 - (camera.y + shakeY) * scale);
    drawBackdrop();
    drawTrack();
    drawSkids(state);
    drawDecorations(extras.time);
    drawParticles(state);
    // Rivals behind, player on top.
    const ordered = [...state.cars].sort((a, b) => (a.def.player ? 1 : 0) - (b.def.player ? 1 : 0));
    for (const car of ordered) drawCar(car);
    drawSpeedLines(player, viewScale);
    if (screen === SCREEN_TITLE) drawTitle(state, extras.bestMs);
    else {
      drawHud(state, extras);
      if (screen === SCREEN_COUNTDOWN || (state.phase === PHASE_COUNTDOWN)) drawCountdownLights(state);
      if (screen === SCREEN_PAUSED) {
        drawPanel('PAUSED', [{ text: 'The coast will wait for you.' }], 'Press P to resume');
      } else if (screen === SCREEN_FINISHED) {
        drawFinished(state);
      }
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Point the camera at a car at once (screenshot staging), or at the
    // whole circuit for the title screen. */
    snapTo(car, overview) {
      if (overview) {
        camera.x = 1300;
        camera.y = 820;
        camera.zoom = 0.42;
        return;
      }
      camera.x = car.x + Math.cos(car.angle) * 90;
      camera.y = car.y + Math.sin(car.angle) * 90;
      camera.zoom = CAMERA_ZOOM;
    },
  };
}

// Re-exported for drawCountdownLights; defined here to keep the countdown
// numbers next to the renderer that shows them.
const COUNTDOWN_LIGHTS_TOTAL = COUNTDOWN.lights * COUNTDOWN.lightSeconds;
