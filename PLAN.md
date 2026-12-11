# WebFPV-Freestyle-Lite: plan

## Context

WebFPVSimulator's shell (`src/main.js`, 18.5k lines) carries career, multiplayer, track builder, ghosts, 40 maps, menus, music and sharing. The owner wants a separate, stripped fork that opens straight into one freestyle map, the town (`city`), on the stock 5 inch, using as little as possible. Decisions taken: **new thin shell** reusing the core modules unchanged, **the town**, **local folder only** (`F:\Repos\github\WebFPV-Freestyle-Lite`, its own git history, no hosting for now; an `origin` remote is configured but nothing is pushed until the owner says so).

The flight path stays honest: the same `dist/sim.wasm` (Betaflight + plant), the same config composition, the same world upload, ground feed and crash judge. Only the shell around them is re-written, and small.

## Layout of the fork

```
WebFPV-Freestyle-Lite/
  index.html          canvas + tiny HUD + inline import map (three@0.160.0 jsDelivr)
  src/lite.js        the new entry, ~900 lines, GPLv3 header (flight, camera, HUD)
  src/settings.js     the settings overlay, ~300 lines
  src/calibrate.js    the calibration screen over InputManager's wizard, ~150 lines
  serve.js            copy of upstream scripts/serve.js with ROOT set to the fork root (upstream's serves its own root)
  check-upstream.js   the never-edited check, below
  package.json        {"type":"module","scripts":{"serve":"node serve.js","check:upstream":"node check-upstream.js"}}, no deps
  README.md, CLAUDE.md, PROGRESS.md, UPSTREAM-WATCH.md, LICENSE, NOTICE
  upstream/           WebFPVSimulator as a squashed git subtree, NEVER edited
```

### Upstream as a subtree (owner, 2026-12-10)

- Created with `git subtree add --prefix=upstream https://github.com/Mathew-Harvey/WebFPVSimulator.git main --squash` from the local clone's fetched main. About 27 MB of tracked files; upstream's 402 MB history is not taken. `vendor/betaflight` arrives as an uninitialised gitlink and is never initialised: the fork flies upstream's committed `dist/sim.wasm`.
- `src/lite.js` imports everything as `../upstream/src/...`, `../upstream/configs/...`, `../upstream/tests/lib/simmod.js`. Runtime fetches inside the closure resolve from `import.meta.url` (checked: `src/art/partnermark.js:242`, `src/render/whoopcraft.js:68`), so they work under the prefix unchanged. `lite.js` fetches `upstream/dist/sim.wasm` and `upstream/configs/betaflight-default.diff` the same way.
- The browser fetches only the reached modules, so the full upstream tree in the folder costs disk, not runtime. The closure is ~102 town files plus ~13 shell files; no net, career, share UI, steam, trackbuilder or i18n.
- **Update:** `git subtree pull --prefix=upstream https://github.com/Mathew-Harvey/WebFPVSimulator.git main --squash`, then `npm run check:upstream`, then walk `UPSTREAM-WATCH.md` against `git diff <old>..<new> -- upstream/src/main.js`, then fly it, then record the pin in PROGRESS.md.
- **Never edit `upstream/`.** Written as the first rule in the fork's CLAUDE.md: anything Lite needs differently goes in `src/lite.js`, `src/settings.js` or `src/calibrate.js`. `check-upstream.js` enforces it: it reads the upstream commit named by the last `git-subtree-split:` line in the log, runs `git subtree split --prefix=upstream` (or compares `git rev-parse HEAD:upstream` with that commit's tree) and fails on any difference.
- **`UPSTREAM-WATCH.md`** lists every `main.js` function ported into `lite.js` with its upstream line range and the upstream commit it was ported from: `adoptSpawn`/`groundAt`, `seatWorldFrame`, `uploadPlantWorld`, `pushWorldSolids`, `resetCraft`, `pinRcGrid`/`adoptSimClock`, `readState*`, `plantUpZ`, `worldPosToSim`/`worldDirToSim`/`poseFromState`, `sampleGroundNormal*`, `raiseGroundFromState`, the takeoff, step, landing and landed blocks of `frameBody`, the render pose and FPV camera block, the trick detector wiring, the calibration action wiring, and the boot `applySettings` calls. A pull that touches any of these is reviewed against `lite.js` before it is flown.
- The fork's other CLAUDE.md rules, inherited: SI units, Z-up physics converted once in `frame.js`, physics never reads frame time, no `Math.sin`/`cos`/`pow` in the physics path, GPLv3 header on every file, no em or en dashes.

## src/lite.js, in order

All reused functions below are imported, not re-implemented. The `main.js` closures listed are ported as short local functions with a comment naming their source line.

1. **Boot.** `loadSim` (`tests/lib/simmod.js:72`) on `dist/sim.wasm`. Fetch `configs/betaflight-default.diff` (`tunePath`, `configs/registry.js:205`), `composeConfig(tune, RATE_DEFAULTS, RATES_KEEP, '')` (`src/fc/dump.js:476`, `configs/rates.js:201`), `sim.init`. Then the stock 5 inch settings `applySettings` makes at boot: `setCellVoltage(4.2)`, `sim_set_flight_style(0)`, `sim_set_realism(255)` (realistic on, freestyle unscored, `main.js:6058`), no gravity call at stock weight, `sim_set_air(airScaleFor(110))` (`src/share/tune.js`; import if its closure is clean, else the constant 1.1 with a `ponytail:` comment naming the source). No `sim_set_airframe`: the module defaults to the 5 inch (`plant.c:568`). Angle mode off (acro).
2. **Render shell and map.** `buildShell(canvas, { airframe: '5inch', opaque: true })` (`src/render/shell.js:147`, must get an options object). `buildMap(shell, onProgress, { quality: 'low' })` from `src/maps/city/index.js`, then `applyLook(map.scene, shell.quad)` (`src/render/look.js`), `applyPixelRatio`. Hide the partner/patron sign meshes after build by name (`partnerMarkTrim`, `partnerMark`) only if the owner asks; default leaves them. `shell.quad.visible = false` in FPV.
3. **World.** `setWorldScale(1)`, `setCraftAirframe(dims)`, `uploadWorld(sim, map.colliders)`, park the train movers (`setMover ... 'train', false`), port `adoptSpawn`/`groundAt`, `seatWorldFrame` (`setWorldFrame`), `worldPosToSim`, `worldDirToSim`, `poseFromState`, `sampleGroundNormal(FromState)`, `raiseGroundFromState`, `pushWorldSolids` (`main.js:1739-1818, 3746, 11740-11910`).
4. **Reset.** Port `resetCraft(null)` core: `sim.reset`, `setCellVoltage`, clear `acc`/`rcPending`/`rcHeld`, `adoptSimClock`, `seatWorldFrame`, `crashJudge.forget()`, `landed = true`, read state. Bound to R and a pad button (Back/Select). Replaces the stuck/turtle/auto reset machinery.
5. **Frame loop.** rAF, `dt = min(now - prev, 100)`, `input.poll` + `input.drain` into `rcPending`. Landed: freeze the integrator, advance only the clock, take off when throttle > 0.25 (`main.js:12596`), with the `takingOff` latch released at 0.18. Flying: accumulator at 1000 Hz, RC grid at 250 Hz with `pickAt` (held sample, linear across stalls > 6 ms), then per step `sampleGroundNormalFromState` (every 8 or when tilted), `raiseGroundFromState`, `pushWorldSolids`, `sim.step(1)`, read state, `sim_world_report`, `CrashJudge.step`/`knock` and `putDullBounce` (`src/game/collide.js`), perch landing with `canPerch` and `sim.rest`. Render time never reaches the integrator.
6. **Camera.** Interpolate `statePrev`/`stateCurr` (lerp + slerp, `main.js:13204`), mount offset `CAMERA_MOUNT_FORWARD/UP`, 30 degree uptilt (`cameraTiltRad`), `fpvFov(85, aspect)`, lens floor with `fpvLensClear`, near plane clamp. Then `map.updateAnim(simTimeMs)`, `map.updateShadowFocus(pos)` (required: culling, sky follow), `map.post.render()`. Resize: `shell.resize`, `applyPixelRatio`, `post.setSize`.
7. **Audio.** `MotorAudio` started on first key/click/pad press, `update(rpm[14..17], speed)`; music stays off (nothing fetched).
8. **HUD.** One corner line: speed, battery volts (`st[18]`), "R reset", "Esc settings", "no radio: WASD + arrows". A loading line while the town builds. `InputManager` starts from its stored or guessed map; the wizard is in the settings overlay (item 10).

9. **Trick detection.** `TrickDetector` (`src/game/trickdetect.js:2367`) fed exactly as `main.js` does: `deriveObstacles(map.colliders, map.height)` once after build (`main.js:4088`), `step(...)` per physics step (`main.js:12907`), `idle` while landed, `bump` on crash, `near(colliders.gapAt(...))` per frame, `reset` on reset. Callback shows the trick name and points (`trickPoints`, `src/game/tricks.js`) as a fading HUD line. No combo counter, no score saving.
10. **Settings overlay (Esc / pad Start).** One plain HTML panel, native `<input type=range>` and `<select>`, persisted under its own localStorage key `fslite.settings.v1`. Pauses the loop while open.
    - Graphics: quality low/medium/high (rebuilds the map, as `main.js` does), render scale, FOV, camera uptilt, fisheye strength (`setFisheye`, `src/render/fisheye.js:104`; the town's post chain already carries the pass).
    - Rates: Actual rates per axis (centre, max, expo), throttle mid/expo/cap, through `normaliseRates` and `ratesDiff` (`configs/rates.js`), with the existing curve graph `mountRatesPanel` (`src/ui/ratespanel.js:134`).
    - Tuning: the Betaflight master sliders (`SLIDERS`, `pidsDiffFor` in `configs/pids.js`) with `mountPidsPanel` (`src/ui/pidspanel.js:78`), air grip and motor KV (`clampAirGrip`, `airScaleFor`, `kvScaleFor` in `src/share/tune.js`), pack voltage. Applied by re-composing the config and `sim.init`, then a reset, as `main.js:9809` does.
    - Radio: stick mode (`setStickMode`, `src/input/stickmode.js`) and **Calibrate sticks**. The wizard's logic, titles, prompts and hints already live in `InputManager` (`src/input/input.js`: `startCalibration` :3932, `startCalibrationCheck` :3982, `cancelCalibration` :4151, `skipCalibrationSelect` :4172, `acceptCalibration` :4220, `calibrationView` :4401, plus `reverseMovingChannel`, `listenForChannel`, `zeroThrottleHere`). The fork adds only a thin screen: each frame render `calibrationView()` (title, prompt, hint, step n of m, a bar per raw axis from `axes[]` with lo/hi/mapped, the four mapped channels) and buttons shown by its `canSave`/`canSkip`/`canReverse`/`canZeroThrottle` flags, wired the way `main.js:11265-11330` wires the actions. On save, report `input.calResult` (`saved` vs `saved-unstored`). The wizard zeroes the sticks while it runs, so it is cancelled whenever the screen closes (the bug-97aa6ae3 rule, `main.js:14790`). Shown automatically on first boot when a pad is present and no stick map is stored (`webfpv_stick_map_v1`).
    - Audio: volume and motors/wind mix. Music has no control; it is never started.

Panel CSS is copied from the relevant `index.html` rules (`.rates-panel`, `.rates-graph`), not the 7.8k line stylesheet.

## Feature table

| Feature (full sim) | Freestyle-Lite | Note |
|---|---|---|
| Betaflight WASM control loop, plant, world contact | Kept | Same `dist/sim.wasm`, same calls |
| Maps | Town only | Boots straight into it, no title screen |
| Airframes (5", whoop, micro, 3D) | 5" only | Module default plant |
| Tune choice | Betaflight default | The only 5" tune upstream |
| Rates editing + curve graph | Kept | Settings overlay |
| PID master sliders, air grip, motor KV, pack voltage | Kept | Settings overlay |
| Graphics quality, render scale | Kept | Default Low |
| FOV, uptilt, fisheye | Kept | Settings overlay |
| Trick detection | Kept | Names and points only |
| Freestyle score counter, close calls, named gaps, chase | Dropped | Score saving went with sharing |
| Motor and wind audio | Kept | |
| Music | Dropped | Never fetched |
| Lap voice, clip voice | Dropped | |
| Crash dull bounce, perch landing | Kept | `CrashJudge` |
| Turtle mode, stuck recovery, auto reset, set down nearby | Dropped | R / pad Back resets to spawn |
| Launch control, launch stand | Dropped | |
| Gamepad + keyboard | Kept | `InputManager`, stored stick map |
| Stick calibration wizard, stick mode | Kept | Thin screen over `InputManager`'s own wizard; same storage keys as the full sim |
| Joystick picker (several pads), stick help screen | Dropped | First pad is used |
| Touch sticks | Dropped | Owner: audience flies radios |
| Radio link latency model, predicted view | Dropped | Perfect link path |
| Race mode, gates, ghosts, lap board | Dropped | |
| Career, multiplayer, dogfight, minigames | Dropped | |
| Track builder, sharing, bug board, flight log | Dropped | |
| Manga layer, speed lines, auto scale, GPU gate | Dropped | Fixed quality instead of auto scaling |
| i18n, Steam, partners pages | Dropped | Town's painted partner signs stay (they are map art) |

Touch sticks: settled no (owner, 2026-12-10): the audience flies radios. Still open: auto scale, if Low stutters on a weak laptop.

## Verification

- Cheap: `node serve.js`, then load `http://127.0.0.1:8002/` in Chrome via the DevTools MCP; no page errors or failed requests, screenshot of the town in FPV, network panel shows nothing fetched from outside the closure plus the three CDN.
- Calibration: headless Chromium has no gamepad, so the screen is checked for opening and cancelling cleanly with none present (it must say no radio, not hang); the real wizard is checked by the owner with a radio in the fly-it pass.
- Settings smoke: change quality, a rate, a slider; confirm the map rebuilds, `sim.init` returns OK and the curve graph moves; reload and confirm they persisted.
- Behaviour smoke in the same page: drive `window.__stick` (the harness override in `input.js`) for throttle up, a roll, throttle off; confirm takeoff, a crash bounce against a wall and landing, and that R resets to spawn.
- Size: report file count and bytes of the fork against the full repo, and JS heap / GPU memory from DevTools after 30 s of flight.
- Then hand it to the owner to fly: what to look for is feel matching the full sim's town on the default tune; anything different (ground hop on landing, stick lag, train not solid) is a porting bug in lite.js, not the plant.
- Commit the fork's initial tree locally with the Opus 5.5 co-author line. Nothing pushed. The upstream repo is not changed, so no PROGRESS.md entry there; the fork gets its own PROGRESS.md with this record.

## Predicted size and workload (estimates, 2026-12-10)

- Upstream repo: unchanged.
- Fork commit 1, subtree import: 1,503 files, ~27 MB (measured), none hand written.
- Fork commit 2, hand written: ~1,600 to 2,100 lines. `src/lite.js` 750 to 950, `src/settings.js` 300 to 400, `src/calibrate.js` 150 to 200, `index.html` 200 to 300, `serve.js` ~180, `check-upstream.js` 40 to 60, docs 200 to 300.
- Ported `main.js` regions hold ~660 code lines (measured, comments excluded); ~350 to 450 expected to survive the feature cut.
- Phases: 1 scaffold to rendered town (small, low risk); 2 flight port (large, ~40%, high risk: quiet feel bugs); 3 audio, HUD, tricks (small to medium); 4 settings and calibration (medium: quality change rebuilds the map and re-uploads the world; wizard needs a real radio); 5 smoke, check, docs, commit (small).
- Agent: one long or two normal sessions. Owner: two or three ~10 minute flights (after phase 2, after phase 4 with a radio). Expect one fix pass on phase 2 after the first flight.
