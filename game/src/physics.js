// One car's physics, and where it sits on the track. Arcade, not simulation: speed is a
// single forward number, steering turns the nose, and a sideways velocity is what makes a
// car drift — it builds when you steer hard at speed, bleeds away with grip, and leaves
// smoke and skid marks while it lasts. Off the asphalt the car drags and dusts.
//
// The track never pushes a car back: run wide and you lose speed to the grass, which is
// what keeps a corner honest instead of a wall.

import { BOOST, OFFTRACK_MARGIN, STEP, TRACK_HALF_WIDTH } from './config.js';
import { nearestSample } from './tracks.js';

/** Lateral grip: how fast sideways velocity is pulled back to the car's heading. */
const GRIP_BASE = 6.5;

/** Past this sideways speed the car is visibly drifting. */
export const DRIFT_THRESHOLD = 8.5;

/** Off-track drag, per second, and the speed the grass lets you keep. */
const GRASS_DRAG = 1.9;
const GRASS_CAP = 30;

export function stepCar(car, dt, track) {
  const def = car.def;
  const speed = car.speed;
  const boosting = car.boostTimer > 0;
  car.boosting = boosting;
  if (boosting) car.boostTimer -= dt;
  const topSpeed = def.topSpeed * (boosting ? BOOST.topSpeed : 1);
  const accel = def.accel * (boosting ? BOOST.accel : 1);

  // Steering bites less the faster you go, and nothing at a standstill.
  const speedFactor = Math.min(1, Math.abs(speed) / 14);
  const turnRate = def.turn * speedFactor * (1 - 0.42 * Math.min(1, Math.abs(speed) / topSpeed));
  car.angle += car.steer * turnRate * dt * Math.sign(speed || 1);

  // Throttle, brake and reverse (reverse only up to a crawl, for getting out of trouble).
  if (car.throttle > 0) car.speed += accel * car.throttle * dt * (1 - Math.max(0, speed) / (topSpeed * 1.06));
  if (car.braking) {
    if (speed > 0.5) car.speed -= def.brake * dt;
    else car.speed -= 9 * dt; // reversing out
    if (car.speed < -9) car.speed = -9;
  }
  if (car.throttle <= 0 && !car.braking) {
    car.speed -= car.speed * 0.25 * dt; // coast drag
    if (Math.abs(car.speed) < 0.15 && car.throttle <= 0) car.speed = 0;
  }

  // Steering at speed throws the tail out: sideways velocity grows with the turn, and
  // grip pulls it back. Hard steering in a fast corner is a drift, and it scrubs speed.
  const lateralPush = car.steer * turnRate * Math.abs(speed) * 0.9;
  car.latVel += lateralPush * dt;
  const grip = GRIP_BASE * (def.grip / 2.6) * (car.offTrack ? 0.55 : 1);
  car.latVel -= car.latVel * Math.min(1, grip * dt);
  car.drifting = Math.abs(car.latVel) > DRIFT_THRESHOLD && Math.abs(speed) > 24;
  if (car.drifting) car.speed -= Math.abs(car.latVel) * 0.35 * dt;

  // Integrate: forward along the nose, sideways along the tail.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const lx = -fy;
  const ly = fx;
  car.x += (fx * car.speed + lx * car.latVel) * dt;
  car.y += (fy * car.speed + ly * car.latVel) * dt;

  // Where on the track are we? The nearest sample, searched near the last one.
  const near = nearestSample(track, car.x, car.y, car.seg);
  car.seg = near.index;
  const s = track.samples[car.seg];
  car.distAlong = s.dist;
  car.offTrack = near.dist > TRACK_HALF_WIDTH + OFFTRACK_MARGIN;
  if (car.offTrack && car.speed > GRASS_CAP) {
    car.speed -= (car.speed - GRASS_CAP) * Math.min(1, GRASS_DRAG * dt);
  }
  if (car.offTrack && Math.abs(car.speed) > 12) car.smokeTimer -= dt;
  return near.dist;
}

/**
 * Progress is NOT derived from the distance along the track: the centreline's distance
 * wraps to zero at the start line, so any formula on it puts a car that has just crossed
 * the line behind one still behind it. The world accumulates progress instead — see
 * world.js — and this module only moves the car.
 */

/**
 * Push two overlapping cars apart. A shunt costs each car a little speed, but only once
 * per contact: the old version taxed every step of a touch, so two cars that met stayed
 * locked together at walking pace, each step dragging both slower. The positions still
 * separate every step; the speed tax has a cooldown.
 */
export function collide(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d === 0) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  if (a.bumpTimer <= 0 && b.bumpTimer <= 0) {
    a.speed *= 0.96;
    b.speed *= 0.96;
    a.latVel += -nx * 1.5; b.latVel += nx * 1.5;
    a.bumpTimer = 0.4;
    b.bumpTimer = 0.4;
  }
}
