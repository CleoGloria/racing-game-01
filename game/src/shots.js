// The screenshot scenes behind ?shot=race|start|drift|results. Each one plays the real
// rules forward from a fresh world, the player's car steered by the same autopilot the
// rivals use, so the frame is what a real race looks like and the same seed always gives
// the same frame. No scene is posed: the smoke, the skid marks and the positions are
// whatever the drive produced.

import { BOOST, STEP } from './config.js';
import { driveCar } from './ai.js';
import { PHASE_FINISHED, PHASE_RACING } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Seconds of racing before the cover frame: lap 2, the field still close. */
const RACE_SECONDS = 56;
/** Cap on a full race for the results frame. */
const RESULTS_LIMIT_SECONDS = 480;

/** One autopilot step for the player's car, then the world step with it. */
function autopilotStep(world, dt) {
  const player = world.state.player;
  driveCar(player, world.state.track, dt, player.def.topSpeed, 1, world.state.cars);
  // Spend a full-enough boost meter on a straight, the way a driver would.
  const ahead = world.state.track.samples[(player.seg + 30) % world.state.track.samples.length];
  player.boost = player.boostMeter >= BOOST.cost && Math.abs(ahead.curvature) < 0.002 && player.speed > 40;
  return world.step(dt, player);
}

/** Run the countdown, then `seconds` of racing with the autopilot at the wheel. */
function raceFor(world, seconds) {
  let t = 0;
  while (world.state.phase !== PHASE_RACING && t < 10) {
    world.step(STEP, { steer: 0, throttle: 0, braking: false });
    t += STEP;
  }
  t = 0;
  while (t < seconds) {
    autopilotStep(world, STEP);
    t += STEP;
    if (world.state.phase === PHASE_FINISHED) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the best lap
 * to show. Unknown names stage the title.
 */
export function stageShot(name, world) {
  if (name === 'start') {
    world.attract(1);
    for (let i = 0; i < 6 / STEP; i += 1) world.step(STEP, { steer: 0, throttle: 0, braking: false });
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'drift') {
    world.reset(0, 0);
    // Drive to the hairpin: the tightest bend on Ember Ring.
    const track = world.state.track;
    let hairpin = 0;
    let maxCurve = 0;
    track.samples.forEach((s, i) => {
      if (Math.abs(s.curvature) > maxCurve) { maxCurve = Math.abs(s.curvature); hairpin = i; }
    });
    let t = 0;
    while (world.state.phase !== PHASE_RACING && t < 10) {
      world.step(STEP, { steer: 0, throttle: 0, braking: false });
      t += STEP;
    }
    const n = track.samples.length;
    let guard = 0;
    while (guard < 40000) {
      guard += 1;
      autopilotStep(world, STEP);
      const ahead = (hairpin - world.state.player.seg + n) % n;
      if (ahead < 14) break;
      if (world.state.phase === PHASE_FINISHED) break;
    }
    // Late, hard and sideways: full lock and full throttle through the hairpin, so the
    // tail steps out and the frame shows the drift, the smoke and the skid marks.
    for (let i = 0; i < 1.6 / STEP; i += 1) {
      const player = world.state.player;
      player.steer = 1;
      player.throttle = 1;
      player.braking = false;
      world.step(STEP, player);
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'results') {
    // The Falcon on Ember Ring: the combination the autopilot genuinely wins with
    // (P1 in 116.7 s), so the frame shows a won race under the same real rules.
    world.reset(0, 1);
    let t = 0;
    while (t < RESULTS_LIMIT_SECONDS) {
      autopilotStep(world, STEP);
      t += STEP;
      if (world.state.phase === PHASE_FINISHED) break;
    }
    // A first finish on this track is a record by definition: the shot's fresh
    // browser holds no earlier best lap, so this one sets it.
    world.state.newRecord = world.state.player.bestLap > 0;
    return { screen: SCREEN_OVER, best: world.state.player.bestLap };
  }
  // The cover: mid-race on Ember Ring, lap 2, the field still close.
  world.reset(0, 0);
  raceFor(world, RACE_SECONDS);
  return { screen: SCREEN_PLAY, best: world.state.player.bestLap };
}
