// The cars. Three player cars that play differently — top speed against acceleration
// against grip, so a track rewards a different pick — and five rivals with their own
// liveries, silhouettes and temperaments. All names, colours and shapes are original.

export const PLAYER_CARS = [
  {
    id: 'comet',
    name: 'Comet S',
    tag: 'Balanced — quick everywhere',
    color: '#e8b23a', dark: '#9a7414', accent: '#20242a',
    topSpeed: 80, accel: 17, brake: 36, grip: 2.6, turn: 2.35,
    body: 'dart',
  },
  {
    id: 'falcon',
    name: 'Falcon GT',
    tag: 'Fastest on the straight',
    color: '#d43d2f', dark: '#8c2318', accent: '#f2efe6',
    topSpeed: 88, accel: 14.5, brake: 33, grip: 2.1, turn: 2.1,
    body: 'long',
  },
  {
    id: 'badger',
    name: 'Badger R',
    tag: 'Grips hard, brakes latest',
    color: '#3f8f4f', dark: '#215c2c', accent: '#20242a',
    topSpeed: 74, accel: 20, brake: 40, grip: 3.1, turn: 2.6,
    body: 'wide',
  },
];

export const RIVALS = [
  { name: 'Vex', color: '#7a5fd0', dark: '#4a3590', accent: '#f2efe6', skill: 0.99, aggression: 0.9, body: 'dart' },
  { name: 'Mira', color: '#2f9fd0', dark: '#175a7d', accent: '#20242a', skill: 0.97, aggression: 0.7, body: 'long' },
  { name: 'Juno', color: '#d06a2f', dark: '#8a3f14', accent: '#f2efe6', skill: 0.95, aggression: 0.8, body: 'wide' },
  { name: 'Pip', color: '#c9c9c9', dark: '#777777', accent: '#20242a', skill: 0.93, aggression: 0.6, body: 'dart' },
  { name: 'Rook', color: '#2fd0a5', dark: '#147a5c', accent: '#20242a', skill: 0.91, aggression: 0.85, body: 'long' },
];

/** A fresh car state on the grid, facing along the track at sample `seg`. */
export function makeCar(def, x, y, angle) {
  return {
    def,
    x, y, angle,
    speed: 0, latVel: 0,
    steer: 0, throttle: 0, braking: false,
    seg: 0, distAlong: 0, offTrack: false, drifting: false,
    lap: 0, progress: 0, finished: false, finishTime: 0,
    lapStart: 0, lapTimes: [], bestLap: 0,
    checkpoint: 0, wrongWay: 0, wrongWayTimer: 0,
    smokeTimer: 0, scrapeTimer: 0, bumpTimer: 0,
    boostMeter: 0, boostTimer: 0, boosting: false,
  };
}
