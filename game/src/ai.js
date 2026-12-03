// The rival drivers, and the autopilot that drives the player's car for the screenshots.
// Both steer at a point ahead on the racing line and brake for the corner after it: the
// speed they carry into a bend comes from the bend's curvature, so a tight corner makes
// them brake early and a sweeper lets them stay flat.
//
// Rubber-banding keeps the field close for a whole race: a rival far behind the player
// runs a touch quicker, one far ahead a touch slower. The player never gets it.

import { RUBBER_BAND } from './config.js';

/** Sideways acceleration a car can hold in a corner before it must slow down. */
const CORNER_GRIP = 38;

/** How far ahead, in seconds of travel, the driver aims. */
const LOOKAHEAD_TIME = 0.55;

/** Angle difference wrapped to -PI..PI. */
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * The racing line: the centreline pulled toward the inside of the next bend, so the car
 * cuts the corner instead of following the middle of the road. `lane` is the car's own
 * offset across the road: every driver holds a slightly different line, so the field
 * spreads out instead of queuing nose-to-tail on one identical line.
 */
function racingLinePoint(track, seg, look, lane) {
  const n = track.samples.length;
  const ahead = track.samples[(seg + look) % n];
  const further = track.samples[(seg + look + 14) % n];
  const inside = further.curvature > 0.004 ? 1 : further.curvature < -0.004 ? -1 : 0;
  const nx = Math.cos(ahead.angle + Math.PI / 2);
  const ny = Math.sin(ahead.angle + Math.PI / 2);
  const off = inside * 20 + (lane ?? 0);
  return { x: ahead.x + nx * off, y: ahead.y + ny * off, curvature: further.curvature };
}

/**
 * Drive one car for a step. `targetSpeed` is the car's own top speed times its skill;
 * `rubberBand` is a multiplier the race applies to rivals only; `others` is the field,
 * so a driver lifts and steps aside instead of ramming the car ahead. Sets steer,
 * throttle and braking on the car; the caller runs the physics.
 */
export function driveCar(car, track, dt, targetSpeed, rubberBand, others) {
  const n = track.samples.length;
  const speed = Math.max(0, car.speed);
  const look = Math.max(6, Math.floor((speed * LOOKAHEAD_TIME) / 4));
  const point = racingLinePoint(track, car.seg, look, car.lane);

  // A car right ahead: step to the side with the room, and lift if it is very close,
  // so overtakes happen beside a rival instead of through them.
  let lift = 1;
  if (others) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    for (const other of others) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const forward = dx * fx + dy * fy;
      const lateral = -dx * fy + dy * fx;
      if (forward > 4 && forward < 75 && Math.abs(lateral) < 32) {
        const side = lateral >= 0 ? -1 : 1;
        point.x += -fy * side * 30;
        point.y += fx * side * 30;
        if (forward < 25) lift = 0.75;
        break;
      }
    }
  }

  // Steer at the point ahead.
  const wantAngle = Math.atan2(point.y - car.y, point.x - car.x);
  const diff = wrapAngle(wantAngle - car.angle);
  car.steer = Math.max(-1, Math.min(1, diff * 2.4));

  // The corner after this one sets the speed: brake early, carry speed through.
  const corner = track.samples[(car.seg + look + 22) % n];
  const kappa = Math.abs(corner.curvature);
  const cornerSpeed = kappa > 0.0004 ? Math.sqrt(CORNER_GRIP / kappa) : targetSpeed;
  const want = Math.min(targetSpeed * rubberBand, cornerSpeed);
  // Brake while the corner is still ahead and we are too fast for it.
  const distToCorner = 22 * 4 + look * 4;
  const brakingDistance = (speed * speed - want * want) / (2 * 30);
  if (speed > want && brakingDistance > distToCorner * 0.55) {
    car.braking = true;
    car.throttle = 0;
  } else if (speed < want) {
    car.braking = false;
    car.throttle = 1;
  } else {
    car.braking = false;
    car.throttle = 0.35;
  }
  car.throttle = Math.min(car.throttle, lift);
  // A rival that has run wide steers back gently instead of sawing at the wheel.
  if (car.offTrack) car.steer *= 0.6;
}

/** Rubber-band multiplier for a rival at `gap` units behind the player (negative: ahead). */
export function rubberBandFor(gap) {
  if (gap > RUBBER_BAND.range) return RUBBER_BAND.behindBoost;
  if (gap < -RUBBER_BAND.range) return RUBBER_BAND.aheadCut;
  if (gap > 0) return 1 + (RUBBER_BAND.behindBoost - 1) * (gap / RUBBER_BAND.range);
  return 1 - (1 - RUBBER_BAND.aheadCut) * (-gap / RUBBER_BAND.range);
}
