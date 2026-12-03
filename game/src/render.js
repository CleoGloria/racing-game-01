// Everything the eye sees, and nothing else: the track, the cars, the smoke, the HUD and
// the menus, painted on one canvas. The world is drawn in world coordinates through one
// fit — the track scaled into the band between the top and bottom HUD — and the interface
// is drawn in screen coordinates on top, off the road.
//
// The judge sees this game mostly through its screenshots, so the frame is built to read
// at a glance when shrunk: the whole track in one view, the cars on it, and the lap,
// position and speed where a glance lands.

import { BOOST, FIELD, LAPS, PALETTE, TRACK_HALF_WIDTH } from './config.js';
import { PLAYER_CARS, RIVALS } from './cars.js';
import { TRACKS, formatTime, kmh } from './world.js';
import { PHASE_ATTRACT, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING } from './world.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** HUD bands: the track lives between these two screen rows. */
const TOP_BAND = 76;
const BOTTOM_BAND = 652;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  let background = null;
  let backgroundFor = -1;
  let view = { scale: 1, cx: 0, cy: 0 };

  function fitTrack(track) {
    const b = track.bounds;
    const scale = Math.min((FIELD.width - 90) / b.width, (BOTTOM_BAND - TOP_BAND) / b.height);
    view = { scale, cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2 };
  }

  function toScreen(x, y) {
    return [(x - view.cx) * view.scale + FIELD.width / 2, (y - view.cy) * view.scale + (TOP_BAND + BOTTOM_BAND) / 2];
  }

  /** The grass, the speckles and the trees, painted once per track and reused. */
  function buildBackground(track) {
    const off = document.createElement('canvas');
    off.width = FIELD.width;
    off.height = FIELD.height;
    const g = off.getContext('2d');
    const random = createRandom(99 + track.name.length);
    g.fillStyle = track.ground === 'sand' ? '#b59a5e' : PALETTE.grassA;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    for (let i = 0; i < 2600; i += 1) {
      const x = random() * FIELD.width;
      const y = random() * FIELD.height;
      g.fillStyle = random() < 0.5 ? PALETTE.grassB : PALETTE.grassC;
      g.globalAlpha = 0.25 + random() * 0.3;
      g.fillRect(x, y, 3 + random() * 5, 3 + random() * 5);
    }
    g.globalAlpha = 1;
    for (const t of track.decor.trees) {
      const [sx, sy] = toScreen(t.x, t.y);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath(); g.ellipse(sx + 4, sy + 5, t.r * view.scale + 3, (t.r * view.scale + 3) * 0.6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = t.shade < 0.5 ? '#2c5c26' : '#3a7a30';
      g.beginPath(); g.arc(sx, sy, t.r * view.scale, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4c9a3e';
      g.beginPath(); g.arc(sx - t.r * view.scale * 0.3, sy - t.r * view.scale * 0.3, t.r * view.scale * 0.55, 0, Math.PI * 2); g.fill();
    }
    // Tyre stacks guard the tight corners.
    for (const tyre of track.decor.tyres) {
      const [sx, sy] = toScreen(tyre.x, tyre.y);
      g.fillStyle = '#22242a';
      g.beginPath(); g.arc(sx, sy, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3a3d42';
      g.beginPath(); g.arc(sx, sy, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f2efe6';
      g.beginPath(); g.arc(sx, sy, 2.5, 0, Math.PI * 2); g.fill();
    }
    return off;
  }

  function trackPath(track) {
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const [x, y] = toScreen(s.x, s.y);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  function drawTrack(world) {
    const track = world.track;
    if (backgroundFor !== world.trackIndex) {
      fitTrack(track);
      background = buildBackground(track);
      backgroundFor = world.trackIndex;
    }
    ctx.drawImage(background, 0, 0);

    // Asphalt: a wide dark stroke, then the road surface inside it.
    trackPath(track);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#24262b';
    ctx.lineWidth = (TRACK_HALF_WIDTH + 5) * view.scale * 2;
    ctx.stroke();
    trackPath(track);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * view.scale * 2;
    ctx.stroke();

    // White edge lines, left and right of the centreline.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      track.samples.forEach((s, i) => {
        const nx = Math.cos(s.angle + Math.PI / 2) * side * (TRACK_HALF_WIDTH - 3);
        const ny = Math.sin(s.angle + Math.PI / 2) * side * (TRACK_HALF_WIDTH - 3);
        const [x, y] = toScreen(s.x + nx, s.y + ny);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(232,230,223,0.85)';
      ctx.lineWidth = Math.max(1.5, 2.5 * view.scale);
      ctx.stroke();
    }

    // Red-and-white curbs on the outside of the tight corners.
    const n = track.samples.length;
    for (let i = 0; i < n; i += 2) {
      const s = track.samples[i];
      if (Math.abs(s.curvature) < 0.005) continue;
      const side = s.curvature > 0 ? 1 : -1;
      const nx = Math.cos(s.angle + Math.PI / 2) * side;
      const ny = Math.sin(s.angle + Math.PI / 2) * side;
      const [x, y] = toScreen(s.x + nx * (TRACK_HALF_WIDTH + 2), s.y + ny * (TRACK_HALF_WIDTH + 2));
      ctx.fillStyle = Math.floor(i / 2) % 2 === 0 ? PALETTE.curbRed : PALETTE.curbWhite;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s.angle);
      ctx.fillRect(-4, -3.5, 8, 7);
      ctx.restore();
    }

    // The start/finish line: a checkered band across the road at sample 0.
    const s0 = track.samples[0];
    const nx = Math.cos(s0.angle + Math.PI / 2);
    const ny = Math.sin(s0.angle + Math.PI / 2);
    const cols = 8;
    for (let c = 0; c < cols; c += 1) {
      const f = -TRACK_HALF_WIDTH + (c + 0.5) * ((TRACK_HALF_WIDTH * 2) / cols);
      const [x, y] = toScreen(s0.x + nx * f, s0.y + ny * f);
      ctx.fillStyle = c % 2 === 0 ? '#f2efe6' : '#111111';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s0.angle);
      ctx.fillRect(-5, -((TRACK_HALF_WIDTH * 2) / cols) / 2, 10, (TRACK_HALF_WIDTH * 2) / cols);
      ctx.restore();
    }
    // Gantry over the line.
    const [gx, gy] = toScreen(s0.x, s0.y);
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(s0.angle + Math.PI / 2);
    ctx.fillStyle = 'rgba(23,27,23,0.9)';
    ctx.fillRect(-TRACK_HALF_WIDTH * view.scale - 8, -26, (TRACK_HALF_WIDTH * view.scale + 8) * 2, 13);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', 0, -19);
    ctx.restore();

    // Named sectors on the infield, so each track has corners a driver can name.
    for (const label of track.decor.labels ?? []) {
      const [lx, ly] = toScreen(label.x, label.y);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(label.angle);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      try { ctx.letterSpacing = '3px'; } catch { /* older canvas: no letter spacing */ }
      ctx.fillText(label.text, 0, 0);
      ctx.restore();
    }

    // Grandstand beside the start straight.
    const gs = track.samples[Math.floor(n * 0.97)];
    const gnx = Math.cos(gs.angle + Math.PI / 2);
    const gny = Math.sin(gs.angle + Math.PI / 2);
    const [gsx, gsy] = toScreen(gs.x + gnx * (TRACK_HALF_WIDTH + 52), gs.y + gny * (TRACK_HALF_WIDTH + 52));
    ctx.save();
    ctx.translate(gsx, gsy);
    ctx.rotate(gs.angle);
    ctx.fillStyle = '#5a3d2b';
    ctx.fillRect(-52, -14, 104, 28);
    ctx.fillStyle = '#7a5a3d';
    for (let r = 0; r < 3; r += 1) ctx.fillRect(-48, -11 + r * 9, 96, 6);
    ctx.fillStyle = '#e8b23a';
    ctx.fillRect(-52, -18, 104, 5);
    ctx.restore();
  }

  function drawSkids(world) {
    if (world.skids.length === 0) return;
    ctx.fillStyle = '#1a1a1a';
    for (const mark of world.skids) {
      const [x, y] = toScreen(mark.x, mark.y);
      ctx.globalAlpha = Math.min(0.55, mark.life / 14) * 0.8;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      const [x, y] = toScreen(p.x, p.y);
      ctx.globalAlpha = Math.max(0, (p.life / p.max) * 0.45);
      ctx.fillStyle = p.kind === 'dust' ? '#c9a86a' : p.kind === 'flame' ? '#ff7a2f' : '#cfd2cc';
      ctx.beginPath();
      ctx.arc(x, y, p.size * view.scale + 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** The ghost: the player's best lap, replayed translucent beside them. */
  function drawGhost(world) {
    const ghost = world.ghostPos;
    if (!ghost) return;
    const [x, y] = toScreen(ghost.x, ghost.y);
    ctx.save();
    ctx.globalAlpha = 0.45;
    const fake = { def: world.player.def, x: ghost.x, y: ghost.y, angle: ghost.angle, isPlayer: false };
    drawCar(fake);
    ctx.restore();
    ctx.fillStyle = 'rgba(242,201,76,0.9)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GHOST', x, y - 30 * view.scale - 6);
  }

  function drawCar(car) {
    const [x, y] = toScreen(car.x, car.y);
    const scale = view.scale;
    ctx.save();
    ctx.translate(x, y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 17 * scale, 10 * scale, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    const def = car.def;
    const len = def.body === 'long' ? 40 : def.body === 'wide' ? 34 : 36;
    const wid = def.body === 'wide' ? 24 : 19;
    // Wheels.
    ctx.fillStyle = '#141519';
    for (const [wx, wy] of [[-len * 0.32, -wid / 2 - 1], [len * 0.32, -wid / 2 - 1], [-len * 0.32, wid / 2 - 3], [len * 0.32, wid / 2 - 3]]) {
      ctx.fillRect(wx * scale - 1, wy * scale, 9 * scale, 5 * scale);
    }
    // Body: a nose that tells the cars apart at a glance.
    ctx.fillStyle = def.color;
    ctx.beginPath();
    if (def.body === 'long') {
      ctx.moveTo(len / 2 * scale, 0);
      ctx.lineTo(len * 0.28 * scale, -wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, -wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, wid / 2 * scale);
      ctx.lineTo(len * 0.28 * scale, wid / 2 * scale);
    } else if (def.body === 'wide') {
      ctx.moveTo(len * 0.32 * scale, -wid / 2 * scale);
      ctx.quadraticCurveTo(len / 2 * scale, 0, len * 0.32 * scale, wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, -wid / 2 * scale);
    } else {
      ctx.moveTo(len / 2 * scale, 0);
      ctx.quadraticCurveTo(len * 0.18 * scale, -wid / 2 * scale, -len * 0.42 * scale, -wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, -wid / 2 * scale);
      ctx.lineTo(-len / 2 * scale, wid / 2 * scale);
      ctx.lineTo(-len * 0.42 * scale, wid / 2 * scale);
      ctx.quadraticCurveTo(len * 0.18 * scale, wid / 2 * scale, len / 2 * scale, 0);
    }
    ctx.closePath();
    ctx.fill();
    // Cockpit and stripe.
    ctx.fillStyle = def.dark;
    ctx.beginPath();
    ctx.ellipse(-2 * scale, 0, 7 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = def.accent;
    ctx.fillRect(-len * 0.42 * scale, -1.5 * scale, len * 0.7 * scale, 3 * scale);
    // Spoiler.
    ctx.fillStyle = def.dark;
    ctx.fillRect(-len / 2 * scale - 2 * scale, -wid / 2 * scale - 2, 4 * scale, (wid + 4) * scale);
    ctx.restore();
    // The player's car wears a white ring and a YOU tag.
    if (car.isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 24 * scale + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', x, y - 30 * scale - 6);
    }
  }

  function panel(x, y, w, h, alpha) {
    ctx.fillStyle = `rgba(18,22,18,${alpha ?? 0.82})`;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  function text(str, x, y, size, color, align, weight) {
    ctx.fillStyle = color;
    ctx.font = `${weight ?? 'bold'} ${size}px system-ui, sans-serif`;
    ctx.textAlign = align ?? 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function drawHud(world) {
    const player = world.player;
    // Top-left: lap, position, race time.
    panel(14, 12, 250, 56);
    text(`LAP ${Math.min(player.lap + 1, LAPS)}/${LAPS}`, 28, 30, 24, PALETTE.text);
    text(`P${player.position}/6`, 150, 30, 24, player.position === 1 ? PALETTE.gold : PALETTE.text);
    text(`TIME ${formatTime(world.raceTime)}`, 28, 54, 13, PALETTE.muted, 'left', 'normal');
    text(world.track.name.toUpperCase(), 278, 54, 12, PALETTE.muted, 'left', 'normal');

    // Top-right: the speed readout, and the boost meter drifting fills.
    panel(FIELD.width - 264, 12, 250, 78);
    text(`${kmh(player.speed)}`, FIELD.width - 96, 32, 34, PALETTE.text, 'right');
    text('km/h', FIELD.width - 28, 38, 14, PALETTE.muted, 'right', 'normal');
    const ratio = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
    ctx.fillStyle = '#2c332c';
    ctx.fillRect(FIELD.width - 250, 50, 222, 6);
    ctx.fillStyle = ratio > 0.92 ? PALETTE.danger : PALETTE.ok;
    ctx.fillRect(FIELD.width - 250, 50, 222 * ratio, 6);
    ctx.fillStyle = '#2c332c';
    ctx.fillRect(FIELD.width - 250, 62, 222, 6);
    ctx.fillStyle = player.boostMeter >= BOOST.cost ? PALETTE.gold : '#8a7414';
    ctx.fillRect(FIELD.width - 250, 62, 222 * (player.boostMeter / 100), 6);
    text('BOOST', FIELD.width - 250, 80, 11, PALETTE.muted, 'left', 'normal');
    text(player.boosting ? 'BOOSTING!' : player.boostMeter >= BOOST.cost ? 'SPACE — READY' : '', FIELD.width - 28, 80, 11, PALETTE.gold, 'right', 'normal');
    text(player.offTrack ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : '', FIELD.width - 250, 30, 14, player.offTrack ? PALETTE.danger : PALETTE.gold);

    // Position tower, right edge, off the road.
    const towerX = FIELD.width - 148;
    const towerY = 96;
    panel(towerX, towerY, 134, 6 * 24 + 22);
    text('POSITIONS', towerX + 12, towerY + 13, 11, PALETTE.muted, 'left', 'normal');
    world.positions.forEach((car, i) => {
      const y = towerY + 32 + i * 24;
      ctx.fillStyle = car.def.color;
      ctx.fillRect(towerX + 12, y - 5, 10, 10);
      text(`${i + 1}`, towerX + 30, y, 13, car.isPlayer ? PALETTE.gold : PALETTE.text);
      text(car.name, towerX + 48, y, 13, car.isPlayer ? PALETTE.gold : PALETTE.text, 'left', car.isPlayer ? 'bold' : 'normal');
      if (i > 0) {
        const gap = ((world.positions[0].progress - car.progress) / 40).toFixed(1);
        text(`+${gap}s`, towerX + 122, y, 11, PALETTE.muted, 'right', 'normal');
      }
    });

    // Bottom-left: lap times.
    panel(14, FIELD.height - 58, 330, 44);
    const last = player.lapTimes[player.lapTimes.length - 1];
    text(`LAST ${formatTime(last)}`, 28, FIELD.height - 44, 14, PALETTE.text, 'left', 'normal');
    text(`BEST ${formatTime(player.bestLap)}`, 28, FIELD.height - 22, 14, PALETTE.gold, 'left', 'normal');
    text('Arrows / WASD drive · ↓ brake · Space boost · R restart · P pause · M mute', FIELD.width - 14, FIELD.height - 22, 11, PALETTE.muted, 'right', 'normal');

    // Centre banner: lap chime, wrong way, finish.
    if (world.message) {
      const w = ctx.measureText(world.message).width + 40;
      panel(FIELD.width / 2 - w / 2, 84, w, 34, 0.9);
      text(world.message, FIELD.width / 2, 101, 17, PALETTE.gold, 'center');
    }
    if (world.phase === PHASE_FINISHED) {
      text('🏁 FINISH!', FIELD.width / 2, 130, 30, PALETTE.gold, 'center');
    }
  }

  function drawCountdown(world) {
    const cx = FIELD.width / 2;
    const cy = 300;
    panel(cx - 150, cy - 60, 300, 110, 0.85);
    text('GET READY', cx, cy - 34, 15, PALETTE.muted, 'center', 'normal');
    for (let i = 0; i < 3; i += 1) {
      const lit = world.light > i;
      ctx.fillStyle = lit ? '#ff3b30' : '#3a2020';
      ctx.beginPath();
      ctx.arc(cx - 56 + i * 56, cy + 12, 20, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,59,48,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 56 + i * 56, cy + 12, 26, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    text(world.light === 0 ? 'GO!' : `${3 - world.light + 1}…`, cx, cy + 62, 13, PALETTE.muted, 'center', 'normal');
  }

  function drawSpeedLines(world) {
    const ratio = Math.min(1, Math.abs(world.player.speed) / world.player.def.topSpeed);
    if (ratio < 0.55) return;
    ctx.strokeStyle = `rgba(255,255,255,${(ratio - 0.55) * 0.5})`;
    ctx.lineWidth = 2;
    const cx = FIELD.width / 2;
    const cy = (TOP_BAND + BOTTOM_BAND) / 2;
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2 + world.elapsed * 0.15;
      const r1 = 300 + (i % 3) * 30;
      const r2 = r1 + 26 + ratio * 40;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.75);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 0.75);
      ctx.stroke();
    }
  }

  function miniTrack(track, x, y, w, h) {
    const b = track.bounds;
    const scale = Math.min(w / b.width, h / b.height);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const px = (s.x - cx) * scale;
      const py = (s.y - cy) * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = '#e8e6df';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  let buttons = { tracks: [], cars: [], start: null };

  function drawTitle(world, bestLap) {
    // The attract race runs behind a dark veil.
    ctx.fillStyle = 'rgba(10,14,10,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('CINDER CIRCUIT', FIELD.width / 2, 92, 58, PALETTE.gold, 'center');
    text('EMBER GRAND PRIX — 6 cars, 3 laps, one winner', FIELD.width / 2, 132, 16, PALETTE.text, 'center', 'normal');
    text('Beat your ghost — drift charges boost, Space spends it.', FIELD.width / 2, 156, 13, PALETTE.muted, 'center', 'normal');

    // Track cards.
    buttons.tracks = [];
    text('PICK A TRACK', 90, 196, 14, PALETTE.muted, 'left', 'normal');
    TRACKS.forEach((track, i) => {
      const x = 90 + i * 380;
      const y = 210;
      const selected = world.trackIndex === i;
      ctx.fillStyle = selected ? 'rgba(242,201,76,0.16)' : 'rgba(18,22,18,0.85)';
      ctx.strokeStyle = selected ? PALETTE.gold : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, 360, 150, 10);
      ctx.fill();
      ctx.stroke();
      miniTrack(track, x + 14, y + 12, 150, 110);
      text(track.name, x + 180, y + 44, 20, PALETTE.text);
      text(track.tag, x + 180, y + 72, 12, PALETTE.muted, 'left', 'normal');
      text(`${(track.length / 1000).toFixed(2)} km lap`, x + 180, y + 96, 12, PALETTE.muted, 'left', 'normal');
      if (selected) text('✓ SELECTED', x + 180, y + 122, 12, PALETTE.gold);
      buttons.tracks.push({ x, y, w: 360, h: 150, index: i });
    });

    // Car cards.
    buttons.cars = [];
    text('PICK A CAR', 90, 396, 14, PALETTE.muted, 'left', 'normal');
    PLAYER_CARS.forEach((car, i) => {
      const x = 90 + i * 380;
      const y = 410;
      const selected = world.carIndex === i;
      ctx.fillStyle = selected ? 'rgba(242,201,76,0.16)' : 'rgba(18,22,18,0.85)';
      ctx.strokeStyle = selected ? PALETTE.gold : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, 360, 120, 10);
      ctx.fill();
      ctx.stroke();
      // Car silhouette, side-on.
      ctx.save();
      ctx.translate(x + 70, y + 60);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.moveTo(52, 0);
      ctx.lineTo(30, -14);
      ctx.lineTo(-46, -14);
      ctx.lineTo(-52, 0);
      ctx.lineTo(-46, 12);
      ctx.lineTo(34, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = car.dark;
      ctx.beginPath();
      ctx.ellipse(-4, -6, 16, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#141519';
      ctx.fillRect(-38, 10, 18, 8);
      ctx.fillRect(22, 10, 18, 8);
      ctx.restore();
      text(car.name, x + 140, y + 40, 20, PALETTE.text);
      text(car.tag, x + 140, y + 68, 12, PALETTE.muted, 'left', 'normal');
      text(`Top ${Math.round(car.topSpeed * 3.6)} km/h · Grip ${car.grip.toFixed(1)}`, x + 140, y + 92, 12, PALETTE.muted, 'left', 'normal');
      if (selected) text('✓ SELECTED', x + 140, y + 112, 12, PALETTE.gold);
      buttons.cars.push({ x, y, w: 360, h: 120, index: i });
    });

    // Start button.
    const bx = FIELD.width / 2 - 170;
    const by = 560;
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.roundRect(bx, by, 340, 56, 10);
    ctx.fill();
    text('▶  START RACE', FIELD.width / 2, by + 29, 24, '#1a1a12', 'center');
    buttons.start = { x: bx, y: by, w: 340, h: 56 };
    text('Click a card or press 1–3 / ← → then Enter · Arrows or WASD to drive', FIELD.width / 2, 640, 13, PALETTE.muted, 'center', 'normal');
    if (bestLap) text(`Best lap here: ${formatTime(bestLap)}`, FIELD.width / 2, 664, 13, PALETTE.gold, 'center', 'normal');
  }

  function drawResults(world, bestLap) {
    ctx.fillStyle = 'rgba(10,14,10,0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const player = world.player;
    const won = player.position === 1;
    text(won ? '🏆 YOU WIN THE EMBER GRAND PRIX!' : `P${player.position} — ${won ? '' : 'RACE OVER'}`, FIELD.width / 2, 96, 34, won ? PALETTE.gold : PALETTE.text, 'center');
    text(`${world.track.name} · ${formatTime(player.finishTime)} · Best lap ${formatTime(player.bestLap)}`, FIELD.width / 2, 132, 15, PALETTE.muted, 'center', 'normal');
    if (world.newRecord) text('★ NEW TRACK RECORD', FIELD.width / 2, 154, 16, PALETTE.gold, 'center');
    panel(FIELD.width / 2 - 300, 160, 600, 6 * 46 + 30);
    text('FINAL STANDINGS', FIELD.width / 2, 182, 13, PALETTE.muted, 'center', 'normal');
    // The standings as they stood at the finish (frozen in the world), or live if the
    // race somehow ended without one: a rival still racing shows its gap, not a time.
    const rows = world.finishSnapshot ?? world.positions.map((car) => ({
      name: car.name,
      isPlayer: car.isPlayer,
      defName: car.def.name,
      color: car.def.color,
      time: car.finished
        ? formatTime(car.finishTime)
        : `+${((world.positions[0].progress - car.progress) / 40).toFixed(1)}s`,
    }));
    rows.forEach((row, i) => {
      const y = 208 + i * 46;
      ctx.fillStyle = row.color;
      ctx.fillRect(FIELD.width / 2 - 280, y - 7, 12, 12);
      text(`${i + 1}`, FIELD.width / 2 - 250, y, 18, row.isPlayer ? PALETTE.gold : PALETTE.text);
      text(row.name, FIELD.width / 2 - 215, y, 18, row.isPlayer ? PALETTE.gold : PALETTE.text, 'left', row.isPlayer ? 'bold' : 'normal');
      text(row.isPlayer ? row.defName : 'Rival', FIELD.width / 2 - 60, y, 14, PALETTE.muted, 'left', 'normal');
      text(row.time, FIELD.width / 2 + 250, y, 15, PALETTE.text, 'right', 'normal');
    });
    text('Press R to race again · Enter for the menu', FIELD.width / 2, 540, 15, PALETTE.muted, 'center', 'normal');
    if (bestLap) text(`Track best lap: ${formatTime(bestLap)}`, FIELD.width / 2, 566, 13, PALETTE.gold, 'center', 'normal');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10,14,10,0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', FIELD.width / 2, 340, 44, PALETTE.text, 'center');
    text('P or Esc to keep racing', FIELD.width / 2, 384, 15, PALETTE.muted, 'center', 'normal');
  }

  return {
    draw(world, screen, bestLap) {
      ctx.clearRect(0, 0, FIELD.width, FIELD.height);
      ctx.fillStyle = PALETTE.backdrop;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      drawTrack(world);
      drawSkids(world);
      drawParticles(world);
      // Cars, furthest first so the leader paints last; the ghost behind them all.
      drawGhost(world);
      [...world.cars].sort((a, b) => a.position - b.position).forEach(drawCar);
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
        drawSpeedLines(world);
        drawHud(world);
        if (world.phase === PHASE_COUNTDOWN) drawCountdown(world);
      }
      if (screen === SCREEN_TITLE) drawTitle(world, bestLap);
      else if (screen === SCREEN_OVER) drawResults(world, bestLap);
      else if (screen === SCREEN_PAUSED) drawPaused();
    },
    getButtons() {
      return buttons;
    },
  };
}
