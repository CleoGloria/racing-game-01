// The race itself, with no drawing and no browser in it: the grid, the countdown, laps,
// positions, lap times, skid marks and smoke. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react — beep, chime, show a banner —
// without the world knowing about screens or sound.
//
// A lap only counts when the car has passed both checkpoints first, so cutting across
// the grass to the start line gains nothing. Positions sort on total progress, so a car
// a lap up is always ahead of one a lap down.

import { BOOST, COUNTDOWN, GRID, LAPS, STEP } from './config.js';
import { PLAYER_CARS, RIVALS, makeCar } from './cars.js';
import { buildTracks } from './tracks.js';
import { collide, stepCar } from './physics.js';
import { driveCar, rubberBandFor } from './ai.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_GO = 4;
export const EVENT_WRONG_WAY = 8;

export const PHASE_ATTRACT = 'attract';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const MAX_SKIDS = 700;
const MAX_PARTICLES = 240;

export const TRACKS = buildTracks();

/** Grid slots: two columns, staggered rows behind the start line. */
function gridSlot(track, row, col) {
  const n = track.samples.length;
  const seg = (n - 12 - row * 20 + n) % n;
  const s = track.samples[seg];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const side = col === 0 ? -20 : 20;
  return { x: s.x + nx * side, y: s.y + ny * side, angle: s.angle, seg };
}

export function createWorld(random) {
  const state = {
    trackIndex: 0,
    carIndex: 0,
    track: TRACKS[0],
    cars: [],
    player: null,
    phase: PHASE_ATTRACT,
    countdown: 0,
    light: 0,
    raceTime: 0,
    positions: [],
    skids: [],
    particles: [],
    lapFlash: 0,
    finishFlash: 0,
    message: '',
    messageTimer: 0,
    elapsed: 0,
    // The ghost: the player's best lap, recorded as [x, y, angle] per step and replayed
    // beside them from lap 2 on. `trail` is the lap in progress, kept the same way.
    trail: [],
    ghost: null,
    ghostPos: null,
    newRecord: false,
    origin: 0,
    // The standings as they stood the moment the player finished: the cars behind keep
    // driving behind the results table, so their live gaps would shrink while it is up.
    finishSnapshot: null,
  };

  function placeCars() {
    const track = state.track;
    // Progress is measured from the front grid row, just behind the start line.
    const n = track.samples.length;
    state.origin = track.samples[(n - 12 + n) % n].dist;
    state.cars = [];
    const playerDef = PLAYER_CARS[state.carIndex];
    const defs = [playerDef, ...RIVALS.map((r) => ({ ...r, topSpeed: 74, accel: 16, brake: 34, grip: 2.5, turn: 2.3 }))];
    // [row, column] per car: the player starts 5th of 6 and has to fight forward.
    const SLOTS = [[2, 0], [0, 0], [0, 1], [1, 0], [1, 1], [2, 1]];
    for (let i = 0; i < GRID; i += 1) {
      const slot = gridSlot(track, SLOTS[i][0], SLOTS[i][1]);
      const car = makeCar(defs[i], slot.x, slot.y, slot.angle);
      car.seg = slot.seg;
      // Progress starts at the grid: a back-row car begins a little behind zero, so
      // the front row's head start is real and nobody starts ahead of the line.
      car.progress = track.samples[slot.seg].dist - state.origin;
      car.name = i === 0 ? 'YOU' : RIVALS[i - 1].name;
      car.isPlayer = i === 0;
      // Each driver holds their own line across the road, so the field spreads instead
      // of queuing on one identical line and shunting each other to a standstill.
      car.lane = (i - 2.5) * 11;
      state.cars.push(car);
    }
    state.player = state.cars[0];
  }

  function reset(trackIndex, carIndex) {
    state.trackIndex = trackIndex;
    state.carIndex = carIndex;
    state.track = TRACKS[trackIndex];
    state.skids = [];
    state.particles = [];
    state.raceTime = 0;
    state.countdown = COUNTDOWN;
    state.light = 0;
    state.phase = PHASE_COUNTDOWN;
    state.positions = [];
    state.lapFlash = 0;
    state.finishFlash = 0;
    state.message = '';
    state.messageTimer = 0;
    state.trail = [];
    state.ghostPos = null;
    state.newRecord = false;
    state.finishSnapshot = null;
    placeCars();
    updatePositions();
  }

  /** Title-screen backdrop: every car circulates on autopilot, no laps counted. */
  function attract(trackIndex) {
    state.trackIndex = trackIndex;
    state.track = TRACKS[trackIndex];
    state.skids = [];
    state.particles = [];
    state.phase = PHASE_ATTRACT;
    state.raceTime = 0;
    state.origin = 0;
    placeCars();
    // Spread the field round the loop so the title shows cars everywhere.
    const n = state.track.samples.length;
    state.cars.forEach((car, i) => {
      const seg = Math.floor((i * n) / GRID);
      const s = state.track.samples[seg];
      car.x = s.x;
      car.y = s.y;
      car.angle = s.angle;
      car.seg = seg;
      car.speed = 34 + i * 2;
      car.lap = 0;
    });
    updatePositions();
  }

  function updatePositions() {
    // Finished cars rank by finish time, earliest first, above every car still racing;
    // the rest rank by the distance they have actually covered. Sorting by progress
    // alone would let a finished car's frozen total be passed by a car still driving.
    const finished = state.cars.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
    const racing = state.cars.filter((c) => !c.finished).sort((a, b) => b.progress - a.progress);
    const order = [...finished, ...racing];
    state.positions = order.map((car) => car);
    state.cars.forEach((car) => {
      car.position = order.indexOf(car) + 1;
    });
  }

  function noteLap(car) {
    const lapTime = state.raceTime - car.lapStart;
    car.lapTimes.push(lapTime);
    const isBest = car.bestLap === 0 || lapTime < car.bestLap;
    if (isBest) car.bestLap = lapTime;
    car.lapStart = state.raceTime;
    if (car.isPlayer) {
      // A best lap becomes the ghost: the next laps race against it.
      if (isBest && state.trail.length > 0) {
        state.ghost = state.trail.slice();
      }
      state.trail = [];
      state.lapFlash = 2.2;
      if (car.lap < LAPS) {
        state.message = car.lap + 1 === LAPS
          ? '🏁 FINAL LAP — make it count!'
          : `LAP ${car.lap + 1} — ${formatTime(lapTime)}`;
        state.messageTimer = car.lap + 1 === LAPS ? 3 : 2.2;
      }
    }
  }

  function crossLine(car) {
    // A lap counts only after both checkpoints: no cutting the loop.
    if (car.checkpoint < 2) return;
    car.checkpoint = 0;
    car.lap += 1;
    if (car.lap >= LAPS) {
      car.finished = true;
      car.finishTime = state.raceTime;
      noteLap(car);
      if (car.isPlayer) {
        state.phase = PHASE_FINISHED;
        state.finishFlash = 3;
        return EVENT_FINISH;
      }
    } else {
      noteLap(car);
      return EVENT_LAP;
    }
    return 0;
  }

  function addSkid(car) {
    if (state.skids.length >= MAX_SKIDS) state.skids.shift();
    const bx = Math.cos(car.angle);
    const by = Math.sin(car.angle);
    const px = -by;
    const py = bx;
    for (const side of [-9, 9]) {
      state.skids.push({
        x: car.x - bx * 12 + px * side,
        y: car.y - by * 12 + py * side,
        life: 14,
      });
    }
  }

  function addSmoke(car, kind) {
    if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
    const bx = Math.cos(car.angle);
    const by = Math.sin(car.angle);
    state.particles.push({
      x: car.x - bx * 14 + (random() - 0.5) * 10,
      y: car.y - by * 14 + (random() - 0.5) * 10,
      vx: -bx * car.speed * 0.15 + (random() - 0.5) * 12,
      vy: -by * car.speed * 0.15 + (random() - 0.5) * 12,
      life: 0.7 + random() * 0.5,
      max: 1.2,
      size: 5 + random() * 6,
      kind,
    });
  }

  /**
   * One fixed step. `drive` gives the player's steer/throttle/braking for this step
   * (ignored before the green light, and in attract mode the player is AI-driven too).
   * Returns event flags.
   */
  function step(dt, drive) {
    let events = 0;
    state.elapsed += dt;

    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown -= dt;
      state.light = state.countdown > 2 ? 1 : state.countdown > 1 ? 2 : state.countdown > 0 ? 3 : 0;
      if (state.countdown <= 0) {
        state.phase = PHASE_RACING;
        state.raceTime = 0;
        state.cars.forEach((car) => { car.lapStart = 0; });
        events |= EVENT_GO;
      }
      return events;
    }

    const racing = state.phase === PHASE_RACING || state.phase === PHASE_FINISHED;
    if (state.phase === PHASE_RACING) state.raceTime += dt;
    if (state.lapFlash > 0) state.lapFlash -= dt;
    if (state.finishFlash > 0) state.finishFlash -= dt;
    if (state.messageTimer > 0) {
      state.messageTimer -= dt;
      if (state.messageTimer <= 0) state.message = '';
    }

    const player = state.player;
    for (const car of state.cars) {
      if (car.finished && state.phase === PHASE_FINISHED) continue;
      if (car.bumpTimer > 0) car.bumpTimer -= dt;
      const prevSeg = car.seg;
      if (car.isPlayer && state.phase === PHASE_RACING) {
        car.steer = drive.steer;
        car.throttle = drive.throttle;
        car.braking = drive.braking;
      } else {
        // Rivals, and the player before the finish: AI at the wheel.
        const target = car.def.topSpeed * (car.def.skill ?? 1);
        let band = 1;
        if (!car.isPlayer && state.phase === PHASE_RACING) {
          band = rubberBandFor(player.progress - car.progress);
        }
        driveCar(car, state.track, dt, target, band, state.cars);
      }
      const prevX = car.x;
      const prevY = car.y;
      stepCar(car, dt, state.track);
      // Progress accumulates from the grid as the car's real travel along the track:
      // each step's displacement dotted with the track's direction at the car's sample.
      // The centreline distance wraps at the start line and snaps when the nearest
      // sample jumps, so deriving progress from it invents distance; the displacement
      // is always honest, a shove forward gains what a shove back loses, and the total
      // is the distance the car actually covered.
      {
        const s = state.track.samples[car.seg];
        car.progress += (car.x - prevX) * Math.cos(s.angle) + (car.y - prevY) * Math.sin(s.angle);
      }

      // Lap line: the sample index wrapped from the end of the loop to the start.
      const n = state.track.samples.length;
      if (prevSeg > n * 0.85 && car.seg < n * 0.15 && state.phase === PHASE_RACING) {
        events |= crossLine(car) || 0;
      }
      // Checkpoints at one and two thirds of the loop.
      if (car.checkpoint === 0 && prevSeg < n / 3 && car.seg >= n / 3) car.checkpoint = 1;
      if (car.checkpoint === 1 && prevSeg < (2 * n) / 3 && car.seg >= (2 * n) / 3) car.checkpoint = 2;

      // Wrong way: moving briskly against the track's direction.
      const s = state.track.samples[car.seg];
      const along = Math.cos(car.angle) * Math.cos(s.angle) + Math.sin(car.angle) * Math.sin(s.angle);
      if (car.isPlayer && car.speed > 10 && along < -0.5) {
        car.wrongWayTimer += dt;
        if (car.wrongWayTimer > 1 && !(events & EVENT_WRONG_WAY)) {
          events |= EVENT_WRONG_WAY;
          state.message = 'WRONG WAY — turn around!';
          state.messageTimer = 2;
        }
      } else {
        car.wrongWayTimer = 0;
      }

      // Drift smoke and skid marks; dust when the grass slows you.
      if (car.drifting) {
        addSkid(car);
        car.smokeTimer -= dt;
        if (car.smokeTimer <= 0) {
          addSmoke(car, 'smoke');
          car.smokeTimer = 0.05;
        }
      }
      if (car.offTrack && Math.abs(car.speed) > 14) {
        car.smokeTimer -= dt;
        if (car.smokeTimer <= 0) {
          addSmoke(car, 'dust');
          car.smokeTimer = 0.09;
        }
      }
      if (state.phase === PHASE_ATTRACT) {
        // Attract mode circulates forever: wrap laps silently.
        if (prevSeg > n * 0.85 && car.seg < n * 0.15) car.lap += 1;
      }
    }

    // Car-to-car shunts.
    for (let i = 0; i < state.cars.length; i += 1) {
      for (let j = i + 1; j < state.cars.length; j += 1) {
        collide(state.cars[i], state.cars[j]);
      }
    }

    // Fade the marks and the smoke.
    for (let i = state.skids.length - 1; i >= 0; i -= 1) {
      state.skids[i].life -= dt;
      if (state.skids[i].life <= 0) state.skids.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += 14 * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // The player's boost and ghost, both live only while racing.
    if (state.phase === PHASE_RACING && !player.finished) {
      // Drifting charges the boost meter; Space spends a full-enough meter.
      if (player.drifting) player.boostMeter = Math.min(100, player.boostMeter + BOOST.chargePerSecond * dt);
      if (drive.boost && player.boostMeter >= BOOST.cost && player.boostTimer <= 0) {
        player.boostMeter -= BOOST.cost;
        player.boostTimer = BOOST.duration;
      }
      if (player.boosting) addSmoke(player, 'flame');
      // Record this lap for the ghost, and place the ghost at the same lap time.
      state.trail.push(player.x, player.y, player.angle);
      if (state.ghost) {
        const t = state.raceTime - player.lapStart;
        const idx = Math.floor(t / STEP);
        const samples = state.ghost.length / 3;
        if (idx < samples - 1) {
          const f = t / STEP - idx;
          const a = idx * 3;
          state.ghostPos = {
            x: state.ghost[a] + (state.ghost[a + 3] - state.ghost[a]) * f,
            y: state.ghost[a + 1] + (state.ghost[a + 4] - state.ghost[a + 1]) * f,
            angle: state.ghost[a + 2] + (state.ghost[a + 5] - state.ghost[a + 2]) * f,
          };
        } else {
          state.ghostPos = null;
        }
      } else {
        state.ghostPos = null;
      }
    } else {
      state.ghostPos = null;
    }

    updatePositions();
    // Freeze the standings the moment the player finishes: the field keeps driving
    // behind the results table, and their live gaps would shrink while it is up.
    if (state.phase === PHASE_FINISHED && !state.finishSnapshot) {
      const leader = state.positions[0];
      state.finishSnapshot = state.positions.map((car) => ({
        name: car.name,
        isPlayer: car.isPlayer,
        defName: car.def.name,
        color: car.def.color,
        time: car.finished
          ? formatTime(car.finishTime)
          : `+${((leader.progress - car.progress) / 40).toFixed(1)}s`,
      }));
    }
    return events;
  }

  return { state, reset, attract, step };
}

export function formatTime(t) {
  if (!t || !Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function kmh(speed) {
  return Math.round(Math.abs(speed) * 3.6);
}
