// A tiny seeded random source (mulberry32). The whole game draws from seeded
// generators so a race with a given seed replays identically — the headless
// checks lean on that.

export function seededRandom(seed) {
  let state = seed | 0;
  return function next() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random float in [lo, hi) from a generator made by seededRandom. */
export function between(rng, lo, hi) {
  return lo + rng() * (hi - lo);
}

/** Random integer in [lo, hi] inclusive. */
export function betweenInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
