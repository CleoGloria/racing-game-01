// The three circuits. Each track is a closed loop of control points; a Catmull-Rom spline
// turns them into a smooth centreline sampled every few units, with a tangent, a curvature
// and a distance-along-track at every sample. The curvature is what makes corners reward
// braking early: the tighter the bend, the slower a car must go through it.
//
// Control points are in world units. The world is roughly 1500 x 880; the renderer fits
// whichever track is chosen into the 1280x720 playfield.

import { TRACK_HALF_WIDTH } from './config.js';
import { createRandom } from './random.js';

/** Samples per spline segment: a smooth line with cheap, even spacing. */
const SAMPLES_PER_SEGMENT = 14;

const TRACK_DEFS = [
  {
    id: 'ember',
    name: 'Ember Ring',
    tag: 'Fast sweepers, one hairpin',
    width: 92,
    ground: 'grass',
    points: [
      [250, 300], [650, 210], [1080, 200], [1300, 330], [1300, 560],
      [1120, 690], [780, 720], [470, 690], [230, 600], [170, 430],
    ],
  },
  {
    id: 'serpent',
    name: 'Serpent Coast',
    tag: 'S-curves all the way round',
    width: 88,
    ground: 'grass',
    points: [
      [300, 210], [590, 330], [900, 210], [1200, 330], [1350, 540],
      [1100, 720], [800, 600], [560, 730], [260, 620], [180, 400],
    ],
  },
  {
    id: 'comet',
    name: 'Comet Loop',
    tag: 'Long straights, tight chicane',
    width: 92,
    ground: 'sand',
    points: [
      [750, 150], [1180, 300], [1320, 520], [1080, 730], [820, 700],
      [660, 600], [560, 730], [300, 700], [180, 430], [330, 210],
    ],
  },
];

/** One Catmull-Rom point between p1 and p2, pulled by p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Sample a closed Catmull-Rom loop into evenly spaced points (about 4 units apart),
 * each with its tangent angle, its curvature (1 / radius) and its distance along the loop.
 */
function sampleLoop(points) {
  const raw = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Resample to even spacing so "distance along track" is honest.
  const spacing = 4;
  const samples = [];
  let carried = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    let segLen = distance(a, b);
    let t = carried;
    while (t < segLen) {
      const f = segLen === 0 ? 0 : t / segLen;
      samples.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      t += spacing;
    }
    carried = t - segLen;
  }
  const count = samples.length;
  let total = 0;
  const out = samples.map((p, i) => {
    const next = samples[(i + 1) % count];
    const prev = samples[(i - 1 + count) % count];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    const nextAngle = Math.atan2(next[1] - p[1], next[0] - p[0]);
    let turn = nextAngle - angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const stepLen = distance(p, next);
    total += stepLen;
    return {
      x: p[0], y: p[1], angle,
      curvature: turn / Math.max(stepLen, 0.001),
      dist: total - stepLen,
    };
  });
  return { samples: out, length: total };
}

/** Scatter scenery that never sits on the asphalt: trees, tyre stacks, grandstands. */
function decorate(track, seed) {
  const random = createRandom(seed);
  const trees = [];
  const tyres = [];
  let tries = 0;
  while (trees.length < 46 && tries < 800) {
    tries += 1;
    const x = 40 + random() * 1420;
    const y = 40 + random() * 800;
    let clear = true;
    for (let i = 0; i < track.samples.length; i += 3) {
      const s = track.samples[i];
      if (Math.hypot(s.x - x, s.y - y) < TRACK_HALF_WIDTH + 42) { clear = false; break; }
    }
    if (clear) trees.push({ x, y, r: 9 + random() * 9, shade: random() });
  }
  // Tyre stacks guard the outside of the tightest corners.
  const byCurve = [...track.samples]
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => Math.abs(s.curvature) > 0.006)
    .sort((a, b) => Math.abs(b.s.curvature) - Math.abs(a.s.curvature));
  const used = new Set();
  for (const { s, i } of byCurve) {
    if (tyres.length >= 10) break;
    if (used.has(Math.floor(i / 12))) continue;
    used.add(Math.floor(i / 12));
    const nx = Math.cos(s.angle + Math.PI / 2);
    const ny = Math.sin(s.angle + Math.PI / 2);
    const side = s.curvature > 0 ? 1 : -1;
    tyres.push({ x: s.x + nx * side * (TRACK_HALF_WIDTH + 16), y: s.y + ny * side * (TRACK_HALF_WIDTH + 16) });
  }
  // Named sectors, painted on the infield: the hairpin, the longest straight, and the
  // next tightest bend, so each track has corners a driver can name.
  const labels = [];
  const n = track.samples.length;
  let hairpin = 0;
  let maxCurve = 0;
  track.samples.forEach((s, i) => {
    if (Math.abs(s.curvature) > maxCurve) { maxCurve = Math.abs(s.curvature); hairpin = i; }
  });
  const hs = track.samples[hairpin];
  const hnx = Math.cos(hs.angle + Math.PI / 2);
  const hny = Math.sin(hs.angle + Math.PI / 2);
  const inside = hs.curvature > 0 ? 1 : -1;
  labels.push({ x: hs.x + hnx * inside * 95, y: hs.y + hny * inside * 95, angle: hs.angle, text: 'HAIRPIN' });
  let straightStart = 0;
  let straightLen = 0;
  let runStart = -1;
  for (let i = 0; i < n; i += 1) {
    if (Math.abs(track.samples[i].curvature) < 0.0015) {
      if (runStart < 0) runStart = i;
      if (i - runStart + 1 > straightLen) { straightLen = i - runStart + 1; straightStart = runStart; }
    } else runStart = -1;
  }
  if (straightLen > 40) {
    const mid = track.samples[(straightStart + Math.floor(straightLen / 2)) % n];
    const mnx = Math.cos(mid.angle + Math.PI / 2);
    const mny = Math.sin(mid.angle + Math.PI / 2);
    labels.push({ x: mid.x - mnx * 95, y: mid.y - mny * 95, angle: mid.angle, text: 'MAIN STRAIGHT' });
  }
  let second = -1;
  let secondCurve = 0;
  track.samples.forEach((s, i) => {
    const away = Math.min(Math.abs(i - hairpin), n - Math.abs(i - hairpin));
    if (away > 80 && Math.abs(s.curvature) > secondCurve) { secondCurve = Math.abs(s.curvature); second = i; }
  });
  if (second >= 0 && secondCurve > 0.008) {
    const ss = track.samples[second];
    const snx = Math.cos(ss.angle + Math.PI / 2);
    const sny = Math.sin(ss.angle + Math.PI / 2);
    const side = ss.curvature > 0 ? 1 : -1;
    labels.push({ x: ss.x + snx * side * 95, y: ss.y + sny * side * 95, angle: ss.angle, text: 'S-BENDS' });
  }
  return { trees, tyres, labels };
}

export function buildTracks() {
  return TRACK_DEFS.map((def, index) => {
    const { samples, length } = sampleLoop(def.points);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of samples) {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    const track = {
      ...def,
      samples,
      length,
      bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    };
    track.decor = decorate(track, 1234 + index * 777);
    return track;
  });
}

/**
 * The nearest centreline sample to (x, y), searching a window around `hint` so a car
 * never snaps to the far side of the loop. Returns the sample index and the distance.
 */
export function nearestSample(track, x, y, hint) {
  const n = track.samples.length;
  const window = 24;
  let best = hint;
  let bestD = Infinity;
  for (let k = -window; k <= window; k += 1) {
    const i = (hint + k + n) % n;
    const s = track.samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}
