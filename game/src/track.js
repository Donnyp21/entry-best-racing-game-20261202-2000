// The Coral Coast Circuit: a closed loop through sixteen control points,
// smoothed with a Catmull-Rom spline and baked into a dense sample table.
// Everything else (physics, AI, rendering, the minimap) reads this table:
// where a point sits along the lap, how far it is from the centreline, and
// how hard the road bends at any distance.

import { ROAD_HALF } from './config.js';

// Control points, in driving order. The home straight runs along the bottom,
// the west hairpin folds back, the carousel sweeps around the lagoon, and the
// cliff esses drop onto the beach straight.
const CONTROL = [
  [464, 1220], [968, 1220], [1509, 1220], [1994, 1220],
  [2193, 1134], [2250, 925], [2136, 726], [1851, 673],
  [1671, 602], [1466, 388], [1257, 498], [1025, 559],
  [801, 735], [616, 968], [497, 1163], [407, 1210],
];

const PER_SEGMENT = 22;

function splinePoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

export function makeTrack() {
  const n = CONTROL.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i + n - 1) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < PER_SEGMENT; j += 1) raw.push(splinePoint(p0, p1, p2, p3, j / PER_SEGMENT));
  }
  const count = raw.length;
  // Arc-length table: cum[i] is the distance from sample 0 to sample i.
  const cum = new Array(count + 1);
  cum[0] = 0;
  for (let i = 0; i < count; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[count];
  const samples = raw.map((p, i) => {
    const q = raw[(i + 1) % count];
    const r = raw[(i + count - 1) % count];
    const ang = Math.atan2(q.y - r.y, q.x - r.x);
    return { x: p.x, y: p.y, ang, curv: 0 };
  });
  // Curvature: heading change per metre, signed (left bends positive).
  for (let i = 0; i < count; i += 1) {
    const prev = samples[(i + count - 1) % count];
    const next = samples[(i + 1) % count];
    let turn = next.ang - prev.ang;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const span = (cum[i + 1] - cum[i]) + (cum[i] - cum[i - 1 < 0 ? count - 1 : i - 1] || 10);
    samples[i].curv = turn / Math.max(10, span);
  }

  function wrapDist(d) {
    let out = d % total;
    if (out < 0) out += total;
    return out;
  }

  /** The sample index whose arc range contains distance d. */
  function indexAt(d) {
    const target = wrapDist(d);
    let lo = 0;
    let hi = count;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** Point + heading + curvature at arc distance d (wraps around the lap). */
  function posAt(d) {
    const i = indexAt(d);
    const segLen = cum[i + 1] - cum[i];
    const f = segLen > 0 ? (wrapDist(d) - cum[i]) / segLen : 0;
    const a = samples[i];
    const b = samples[(i + 1) % count];
    let turn = b.ang - a.ang;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      ang: a.ang + turn * f,
      curv: a.curv + (b.curv - a.curv) * f,
    };
  }

  /**
   * Where a world point sits relative to the centreline. `hint` is the last
   * known sample index for this car; the search starts around it and widens
   * to the whole table when the point is far away. Returns the arc distance
   * of the nearest centreline point, the signed sideways offset (positive =
   * to the right of the direction of travel) and the nearest sample index.
   */
  function locate(x, y, hint) {
    let best = -1;
    let bestD2 = Infinity;
    const consider = (i) => {
      const s = samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    };
    if (hint === undefined || hint < 0) {
      for (let i = 0; i < count; i += 1) consider(i);
    } else {
      for (let k = -48; k <= 48; k += 1) consider((hint + k + count * 2) % count);
      if (bestD2 > 220 * 220) for (let i = 0; i < count; i += 1) consider(i);
    }
    const s = samples[best];
    const cross = Math.cos(s.ang) * (y - s.y) - Math.sin(s.ang) * (x - s.x);
    return { s: cum[best], off: cross, idx: best, gap: Math.sqrt(bestD2) };
  }

  /** Signed curvature of the sharpest bend within `look` px ahead of d. */
  function worstBend(d, look) {
    let worst = 0;
    const steps = 10;
    for (let i = 0; i <= steps; i += 1) {
      const c = posAt(d + (look * i) / steps).curv;
      if (Math.abs(c) > Math.abs(worst)) worst = c;
    }
    return worst;
  }

  return {
    samples,
    total,
    halfWidth: ROAD_HALF,
    posAt,
    locate,
    worstBend,
    wrapDist,
  };
}
