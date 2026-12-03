// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and results.
//
// ?seed=N fixes the random draws. ?shot=race|start|drift|results (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { BEST_KEY, COUNTDOWN, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FINISH, EVENT_GO, EVENT_LAP, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

/** Ghost trails, one per track: the best lap's [x, y, angle] per step. */
const GHOST_KEY = 'cinder-circuit.ghosts';

function readGhosts() {
  try {
    const raw = window.localStorage.getItem(GHOST_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveGhosts(ghosts) {
  try {
    window.localStorage.setItem(GHOST_KEY, JSON.stringify(ghosts));
  } catch {
    // A trail is tens of kilobytes; if storage refuses it, the ghost lasts this visit.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let ghosts = readGhosts();
  let trackIndex = 0;
  let carIndex = 0;
  let accumulator = 0;
  let last = performance.now();
  let countdownBeeped = false;

  world.attract(trackIndex);

  function bestForTrack() {
    return best[world.state.track.id] || 0;
  }

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    world.reset(trackIndex, carIndex);
    // The ghost of this track's best lap, if one was ever set.
    world.state.ghost = ghosts[world.state.track.id] ?? null;
    screen = SCREEN_PLAY;
    countdownBeeped = false;
    announce(`Racing on ${world.state.track.name}. Three laps.`);
  }

  function backToTitle() {
    world.attract(trackIndex);
    screen = SCREEN_TITLE;
    announce('Cinder Circuit. Pick a track and a car, then start the race.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    const player = world.state.player;
    const key = world.state.track.id;
    const isRecord = player.bestLap > 0 && (best[key] === undefined || player.bestLap < best[key]);
    world.state.newRecord = isRecord;
    if (isRecord) {
      best = { ...best, [key]: player.bestLap };
      saveBest(best);
      // A record lap's ghost is worth keeping for the next visit.
      if (world.state.ghost) {
        ghosts = { ...ghosts, [key]: world.state.ghost };
        saveGhosts(ghosts);
      }
    }
    announce(`Race over. You finished P${player.position} in ${player.finishTime.toFixed(1)} seconds.`);
  }

  function clickHits(rect, click) {
    return click && click.x >= rect.x && click.x <= rect.x + rect.w && click.y >= rect.y && click.y <= rect.y + rect.h;
  }

  function handleTitleClick(click) {
    const buttons = renderer.getButtons();
    for (const b of buttons.tracks) {
      if (clickHits(b, click)) {
        trackIndex = b.index;
        world.attract(trackIndex);
        return;
      }
    }
    for (const b of buttons.cars) {
      if (clickHits(b, click)) {
        carIndex = b.index;
        return;
      }
    }
    if (buttons.start && clickHits(buttons.start, click)) startRace();
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_TITLE) {
      if (click) handleTitleClick(click);
      else if (actions & ACTION_CONFIRM) startRace();
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (actions & ACTION_RESTART) {
        startRace();
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      } else if (actions & ACTION_RESTART) {
        startRace();
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & ACTION_RESTART) startRace();
      else if (actions & ACTION_CONFIRM) backToTitle();
    }
  }

  function step() {
    const events = world.step(STEP, input.drive());
    if (events & EVENT_GO) {
      audio.countdown();
      countdownBeeped = true;
      announce('Go!');
    }
    if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_FINISH) {
      audio.finish();
      finishRace();
    }
    if (world.state.phase === PHASE_COUNTDOWN && !countdownBeeped && world.state.countdown < COUNTDOWN - 0.05) {
      audio.countdown();
      countdownBeeped = true;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const player = world.state.player;
    audio.update(
      player ? Math.min(1, Math.abs(player.speed) / player.def.topSpeed) : 0,
      player ? player.drifting : false,
      screen === SCREEN_PLAY && world.state.phase === PHASE_RACING,
    );
    renderer.draw(world.state, screen, bestForTrack());
    if (world.state.phase === PHASE_FINISHED && screen === SCREEN_PLAY) finishRace();
  }

  // Leaving the tab pauses a running game rather than letting the race run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Cinder Circuit. Pick a track and a car, then start the race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
