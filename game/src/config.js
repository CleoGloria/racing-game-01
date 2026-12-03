// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales the track into the middle band, so no rule below depends on
// the screen size. Speeds are in world units per second; 1 unit reads as ~1 km/h / 3.6
// on the speedometer (the display converts, the physics stays in units).

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps. */
export const LAPS = 3;

/** Cars on the grid, player included. */
export const GRID = 6;

/** Track half-width in world units (the asphalt is TRACK_WIDTH wide). */
export const TRACK_HALF_WIDTH = 46;

/** World units per second at 100 km/h, for the speedometer. */
export const UNITS_PER_KMH = 1 / 3.6;

/** How far a car may stray past the asphalt edge before it counts as off-track. */
export const OFFTRACK_MARGIN = 6;

/** Countdown lights, in seconds, before the green. */
export const COUNTDOWN = 3;

/** Boost: drifting charges the meter, Space spends it for a burst of speed. */
export const BOOST = {
  chargePerSecond: 60, // meter gained while drifting
  cost: 25, // meter spent per burst
  duration: 1.2, // seconds a burst lasts
  topSpeed: 1.3, // top-speed multiplier while boosting
  accel: 1.6, // acceleration multiplier while boosting
};

/** Rubber-band limits: how much faster/slower an AI car may run to keep the field close. */
export const RUBBER_BAND = { behindBoost: 1.05, aheadCut: 0.95, range: 900 };

export const PALETTE = {
  backdrop: '#10130f',
  grassA: '#3f7a34',
  grassB: '#356b2c',
  grassC: '#4a8a3c',
  sand: '#c9a86a',
  asphalt: '#3a3d42',
  asphaltEdge: '#e8e6df',
  curbRed: '#d43d2f',
  curbWhite: '#f2efe6',
  startLine: '#111111',
  panel: '#171b17',
  panelEdge: '#2c332c',
  text: '#f2f4ee',
  muted: '#9aa58f',
  gold: '#f2c94c',
  danger: '#e5534b',
  ok: '#58c96b',
  sky: '#0e1420',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap (per track) is kept between visits (this browser only). */
export const BEST_KEY = 'cinder-circuit.best-lap';
