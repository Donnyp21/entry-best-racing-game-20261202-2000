// Every tuning number, colour and car in one place. The world is a fixed
// 2600x1700 circuit; the renderer follows the player's car with a camera, so
// no rule below depends on the screen size.
export const WORLD = { width: 2600, height: 1700 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps that win the race. */
export const RACE_LAPS = 3;

/** Half the asphalt's width, in world pixels. */
export const TRACK_HALF_WIDTH = 48;

/** The Coral Coast Circuit: control points of the closed centreline, in order.
// The start/finish straight runs along the beach at the bottom; Turn 1 is the
// hairpin at the right; the esses climb to the carousel around the lagoon;
// the last corner drops back onto the straight. Sections stay well apart so
// the nearest-point lookup never jumps across the track. */
export const TRACK_POINTS = [
  [1350, 1400],
  [1800, 1400],
  [2250, 1350],
  [2430, 1150],
  [2380, 880],
  [2150, 720],
  [1850, 780],
  [1600, 640],
  [1450, 420],
  [1200, 280],
  [850, 260],
  [600, 420],
  [650, 700],
  [900, 820],
  [950, 1050],
  [780, 1160],
  [756, 1199],
  [744, 1244],
  [747, 1290],
  [763, 1333],
  [791, 1369],
  [829, 1395],
  [873, 1409],
  [919, 1409],
  [1100, 1400],
];

/** Samples along the centreline spline; more samples, smoother racing line. */
export const TRACK_SAMPLES = 720;

/** Pixels of world shown per screen pixel at the default zoom. */
export const CAMERA_ZOOM = 1.0;

/** Displayed km/h per world pixel per second of speed. */
export const KMH_PER_PX = 0.45;

export const CAR = {
  length: 34,
  width: 18,
  accel: 430,
  brake: 760,
  reverseAccel: 220,
  maxSpeed: 540,
  maxReverse: 140,
  /** Steering radians per second at full lock, scaled by speed in world.js. */
  steerRate: 3.4,
  /** How much steering fades at top speed (keeps fast corners drivable). */
  steerFade: 0.25,
  /** How much of the velocity follows the heading each step (1 = kart grip). */
  grip: 0.86,
  offTrackGrip: 0.55,
  offTrackMaxSpeed: 210,
};

/** The four cars on the grid. The player drives COMET; each rival has its own
// top speed, acceleration and grip, so they play differently. */
export const CARS = [
  { name: 'COMET', color: '#ff8c1a', dark: '#c25e00', topSpeed: 540, accel: 430, grip: 0.86, skill: 0.97, player: true },
  { name: 'MANTA', color: '#19c2b8', dark: '#0a7d78', topSpeed: 562, accel: 390, grip: 0.82, skill: 0.96, player: false },
  { name: 'VORTEX', color: '#9b5cff', dark: '#5f2fb0', topSpeed: 528, accel: 430, grip: 0.92, skill: 0.95, player: false },
  { name: 'EMBER', color: '#ff3d5e', dark: '#b31230', topSpeed: 548, accel: 470, grip: 0.84, skill: 0.94, player: false },
];

/** Rubber-banding: rivals behind the player gain speed, rivals ahead lose a little,
// so the field stays close for the whole race. */
export const RUBBER_BAND = { behindBonus: 0.09, aheadPenalty: 0.05, perMetre: 0.00012 };

export const COUNTDOWN = { lights: 3, lightSeconds: 0.8, goSeconds: 0.6 };

export const PALETTE = {
  backdrop: '#0d1b2e',
  sand: '#e8cf9a',
  sea: '#1b6f8f',
  seaDeep: '#155a75',
  grass: '#3f7d3a',
  grassDark: '#356b31',
  lagoon: '#2fa8c9',
  asphalt: '#3a3f47',
  asphaltEdge: '#2c3038',
  curbRed: '#e8443c',
  curbWhite: '#f2ede2',
  lineWhite: '#e8e8e8',
  lineYellow: '#ffd23e',
  tree: '#2e7d32',
  treeDark: '#256b29',
  trunk: '#6d4c2f',
  hud: '#101820',
  hudPanel: 'rgba(10, 18, 28, 0.94)',
  text: '#f4f7f5',
  muted: '#aebac2',
  accent: '#ffd23e',
  player: '#ff8c1a',
  smoke: 'rgba(230, 230, 225, 0.55)',
  dust: 'rgba(214, 190, 140, 0.6)',
  speedLine: 'rgba(255, 255, 255, 0.22)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best race time is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-coast-grand-prix.best-ms';
