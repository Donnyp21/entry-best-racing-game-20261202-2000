// Sunset Coast Grand Prix — shared tuning numbers.
// Everything the other modules need lives here so the feel of the game can be
// adjusted in one place: world size, car physics, race format, colours.

export const WORLD_W = 2600;
export const WORLD_H = 1700;
export const VIEW_W = 1280;
export const VIEW_H = 720;

export const ROAD_HALF = 46;          // half the asphalt width, px
export const LAPS_TO_WIN = 3;
export const RACERS = 4;

export const CAR_LEN = 34;
export const CAR_WID = 18;

// Car physics, per second unless noted. Tuned so a clean lap takes ~15 s and
// the whole 3-lap race lands near 45 s.
export const PHYS = {
  topSpeed: 540,        // px/s forward
  reverseTop: 160,      // px/s backwards
  throttle: 300,        // px/s^2 under power
  brakePower: 520,      // px/s^2 on the brake pedal
  dragQuad: 0.35,       // quadratic drag coefficient
  dragRoll: 12,         // constant rolling drag, px/s^2
  steerRate: 2.6,       // rad/s at full lock, before speed scaling
  gripRoad: 9.0,        // lateral grip on asphalt, 1/s
  gripDrift: 2.1,       // lateral grip while drifting, 1/s
  driftSlip: 0.38,      // rear slip angle held in a drift, rad
  driftMinSpeed: 240,   // drifting needs at least this much pace
  dirtDrag: 2.6,        // extra drag multiplier off the asphalt
  dirtTop: 170,         // off-track speed cap, px/s
  wallBounce: 0.35,     // how much speed survives being pushed back on track
};

export const LIGHTS = { count: 3, each: 0.8 };   // countdown: 3 lights, 0.8 s apart
export const CAM_ZOOM = 0.62;
export const PX_TO_KMH = 0.16;                  // display-only speed conversion

export const INK = {
  sky: '#1d1420',        // letterbox behind the world
  grass: '#4d7c43',
  grassDark: '#426c39',
  sea: '#2e6f8e',
  seaDeep: '#276078',
  sand: '#e3cf9f',
  lagoon: '#3f87a8',
  road: '#3d3a40',
  edgeLine: '#f2ead8',
  centreLine: '#e8b64c',
  curbA: '#c33d2e',
  curbB: '#f5f1e6',
  trunk: '#6d4c33',
  leaf: '#2f6132',
  leafDark: '#265128',
  hudFace: 'rgba(16, 14, 22, 0.78)',
  hudText: '#fdf6e3',
  hudDim: '#b8ab8f',
  accent: '#ffb454',
  go: '#3ddc84',
  warn: '#ff8a5c',
  streak: 'rgba(255, 244, 214, 0.5)',
};

export const FONT_STACK = "'Segoe UI', 'Trebuchet MS', Verdana, sans-serif";
