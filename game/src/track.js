// The circuit: a closed Catmull-Rom spline through TRACK_POINTS, sampled into
// a dense polyline, with the helpers the race needs — where a car is along the
// track, how far off the centreline it sits, and how sharp the road ahead is.

import { TRACK_HALF_WIDTH, TRACK_POINTS, TRACK_SAMPLES } from './config.js';

function catmullRomPoint(p0, p1, p2, p3, t) {
  // Centripetal Catmull-Rom: parametrise by sqrt(distance) between points, so
  // a sharp turn rounds off instead of looping into a cusp (uniform CR does).
  const t0 = 0;
  const t1 = t0 + Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5);
  const t2 = t1 + Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5);
  const t3 = t2 + Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5);
  const tt = t1 + t * (t2 - t1);
  const lerp = (a, b, ta, tb, x) => {
    const w = tb - ta === 0 ? 0 : (x - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
  };
  const a1 = lerp(p0, p1, t0, t1, tt);
  const a2 = lerp(p1, p2, t1, t2, tt);
  const a3 = lerp(p2, p3, t2, t3, tt);
  const b1 = lerp(a1, a2, t0, t2, tt);
  const b2 = lerp(a2, a3, t1, t3, tt);
  return lerp(b1, b2, t1, t2, tt);
}

function sampleCentreline() {
  const points = [];
  const n = TRACK_POINTS.length;
  const perSegment = Math.max(8, Math.floor(TRACK_SAMPLES / n));
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    for (let k = 0; k < perSegment; k += 1) points.push(catmullRomPoint(p0, p1, p2, p3, k / perSegment));
  }
  return points;
}

/** Distance from point (px, py) to segment (ax, ay)-(bx, by), squared. */
function distanceToSegmentSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

export function createTrack() {
  const points = sampleCentreline();
  const count = points.length;
  // Cumulative distance along the polyline, so s is in world pixels.
  const cumulative = new Array(count + 1);
  cumulative[0] = 0;
  for (let i = 0; i < count; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    cumulative[i + 1] = cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cumulative[count];
  // Heading of the road at each sample, and its curvature (radians per pixel).
  const heading = new Array(count);
  const curvature = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const a = points[(i - 1 + count) % count];
    const b = points[(i + 1) % count];
    heading[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  for (let i = 0; i < count; i += 1) {
    let dh = heading[(i + 1) % count] - heading[i];
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const ds = cumulative[i + 1] - cumulative[i] || 1;
    curvature[i] = dh / ds;
  }

  function sampleIndexAt(s) {
    const wrapped = ((s % length) + length) % length;
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid + 1] <= wrapped) lo = mid + 1;
      else hi = mid;
    }
    return Math.min(count - 1, lo);
  }

  /** Point and heading on the centreline at distance s along the track. */
  function pointAt(s, lateral = 0) {
    const wrapped = ((s % length) + length) % length;
    const i = sampleIndexAt(s);
    const p = points[i];
    const h = heading[i];
    return { x: p[0] - Math.sin(h) * lateral, y: p[1] + Math.cos(h) * lateral, angle: h, index: i, s: wrapped };
  }

  /** Sharpest |curvature| in the next `ahead` pixels after s: what the braking
  // zones are decided from. */
  function maxCurvatureAhead(s, ahead) {
    let worst = 0;
    const start = sampleIndexAt(s);
    const steps = Math.max(1, Math.round((ahead / length) * count));
    for (let k = 0; k < steps; k += 1) {
      const c = Math.abs(curvature[(start + k) % count]);
      if (c > worst) worst = c;
    }
    return worst;
  }

  /**
   * Where (x, y) sits on the track: distance along it (s), signed metres off
   * the centreline (lateral), and the distance to the road. `hint` is the last
   * known sample index, so the search stays local and never jumps across the
   * circuit where two stretches run near each other.
   */
  function locate(x, y, hint) {
    const window = 48;
    const start = hint === undefined ? 0 : hint;
    let best = start;
    let bestSq = Infinity;
    const span = hint === undefined ? count : window * 2 + 1;
    for (let k = 0; k < span; k += 1) {
      const i = hint === undefined ? k : (start - window + k + count) % count;
      const a = points[i];
      const b = points[(i + 1) % count];
      const d = distanceToSegmentSq(x, y, a[0], a[1], b[0], b[1]);
      if (d < bestSq) {
        bestSq = d;
        best = i;
      }
    }
    const p = points[best];
    const h = heading[best];
    // Signed lateral offset: positive to the left of the direction of travel.
    const lateral = -(x - p[0]) * Math.sin(h) + (y - p[1]) * Math.cos(h);
    return { s: cumulative[best], index: best, lateral, distance: Math.sqrt(bestSq) };
  }

  /** True when the point is on the asphalt (inside the half width). */
  function onTrack(x, y, hint) {
    return locate(x, y, hint).distance <= TRACK_HALF_WIDTH;
  }

  return { points, count, length, heading, curvature, pointAt, locate, onTrack, maxCurvatureAhead, halfWidth: TRACK_HALF_WIDTH };
}
