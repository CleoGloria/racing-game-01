[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/CleoGloria/racing-game-01/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/CleoGloria/racing-game-01/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

# Cinder Circuit — Ember Grand Prix

A top-down circuit racer for make.fun's "Make the best racing game" bounty. Original
game, art, sounds and names — no copy of any commercial game.

## The game

- **3 tracks, 3 cars, 5 rivals, 3 laps.** Pick a track and a car on the title screen,
  then race from 5th on the grid. The cars play differently: the Comet S is balanced,
  the Falcon GT is fastest on the straight and loosest in the corners, the Badger R
  grips hardest and brakes latest.
- **Corners reward braking early.** Corner speed comes from the bend's curvature, so
  the hairpin on Ember Ring and the chicane on Comet Loop need a real lift, while the
  sweepers stay flat out. Run wide onto the grass and the car drags and dusts.
- **Drift you can see.** Steer hard at speed and the tail steps out: smoke, skid
  marks that stay on the asphalt, and a DRIFT! callout on the speed readout.
- **Beat your ghost.** Every lap you drive is recorded; your best lap comes back as a
  translucent ghost car from lap 2 on, so you race yourself as well as the field.
  The ghost of a track record is kept in the browser for the next visit.
- **Drift charges boost.** Steer hard at speed and the tail steps out; drifting fills
  the boost meter, and Space spends it for a burst down the straight.
- **A field that stays close.** Rivals rubber-band gently to the player and hold
  their own line across the road, so overtakes happen beside a rival, not through them.
- **A start that feels like a start.** Three red lights, then green; engine hum and
  skid noise are synthesised with WebAudio (M mutes, no audio files).
- **The finish line means something.** A checkered line with a FINISH gantry; cross it
  after both checkpoints and the lap counts. The final lap gets its own banner, and
  the results table shows the final standings, lap times, the best lap (kept in the
  browser per track) and a NEW TRACK RECORD callout when you set one.

## Controls

- **Arrows / WASD** — steer, accelerate, brake (and reverse out of trouble)
- **Space / Shift** — spend boost (once the meter has charged by drifting)
- **Enter / click** — start, pick a track or a car
- **R** — restart the race · **P / Esc** — pause · **M** — mute

## Play it

Open `game/index.html` in a desktop browser (or serve the folder with any static
server). No network request, no build step, no library: plain ES modules under
`game/src/`.

## Files

- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `dossier.json` with the vendored make.fun library
- `game/index.html` — the page; `game/src/` is the game, one job per file:
  `config` (tuning), `tracks` (the three circuits), `cars` (cars and rivals),
  `physics` (one car's motion and the track), `ai` (rival drivers and the
  autopilot), `world` (the race: laps, positions, times), `render` (canvas
  drawing, HUD, menus), `input` (keyboard and mouse), `audio` (synth sound),
  `shots` (the staged screenshot scenes), `main` (boot and the loop), `random`
  (seeded RNG)
- `screenshots/` — 4 real renders of the game's own code: mid-race (cover),
  title screen, a drift through the hairpin, and the results table
- `vendor/makefun-game.ts` — the kit's copy, unchanged
- `shots.json` — the four screenshot scenes and their URLs

## License

MIT. See `LICENSE`.
