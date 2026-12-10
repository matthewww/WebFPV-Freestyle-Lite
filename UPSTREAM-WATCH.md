# UPSTREAM-WATCH.md

Every `upstream/src/main.js` region ported into the fork's own files, with its upstream line range and the upstream commit it was ported from. A `git subtree pull` that touches any listed region is reviewed against the fork before it is flown.

All regions below were ported from upstream commit `59647eef17db67cca6d4e1e1ec308a3ca6d10c3a` (the subtree's squash source, recorded by `git log -n 1 --grep git-subtree-split`).

| Region | Upstream lines | Ported from commit | Where in Lite |
|---|---|---|---|
| `loadSim` (import, not ported) | tests/lib/simmod.js:72 | 59647eef | src/lite.js boot |
| `composeConfig` / `RATES_KEEP` (import) | src/fc/dump.js:476 | 59647eef | src/lite.js boot and `swapRates` |
| `WASM_URL` resolution | main.js:168 | 59647eef | src/lite.js top |
| `SPAWN_ALT` / `REST_HEIGHT` / `seatRestHeight` / `restW` | main.js:186-228 | 59647eef | src/lite.js top |
| Takeoff latch constants | main.js:232-277 | 59647eef | src/lite.js top |
| `SURFACE_BIAS` | main.js:299 | 59647eef | src/lite.js top |
| Parked camera lift constants | main.js:325-334 | 59647eef | src/lite.js top |
| Near plane constants + `fpvNear` + `setCameraNear` | main.js:3837-3914 | 59647eef | src/lite.js |
| `PLANT_FACTS` full RPM (5 inch row) | main.js:440-449 | 59647eef | src/lite.js `FULL_RPM` |
| `RC_HZ` / `SIM_HZ` / `MS_PER_STEP` / `STALL_GAP_MS` | main.js:401, 417, 5707 | 59647eef | src/lite.js top |
| `REAL_*` mask constants | main.js:6188-6207 | 59647eef | src/lite.js top |
| `groundAt` / `craftUpY` | main.js:1743-1762 | 59647eef | src/lite.js |
| `adoptSpawn` | main.js:1764-1786 | 59647eef | src/lite.js |
| `parkedPitch` / `frameTurn` / `crashJudge` | main.js:1717-1731 | 59647eef | src/lite.js |
| `seatWorldFrame` | main.js:1794-1800 | 59647eef | src/lite.js |
| `uploadPlantWorld` (without sails) | main.js:1804-1818 | 59647eef | src/lite.js |
| `pushWorldSolids` (without booms' sails) | main.js:3757-3779 | 59647eef | src/lite.js |
| `supportY` / `readWorldReport` / `readStepReport` | main.js:3918-3948 | 59647eef | src/lite.js |
| `pinRcGrid` / `adoptSimClock` | main.js:5716-5751 | 59647eef | src/lite.js |
| `liftThrottle` (3D off) | main.js:6272-6274 | 59647eef | src/lite.js |
| `plantUpZ` / `plantRateMag` / `plantSpeed` | main.js:6381-6393, 6801 | 59647eef | src/lite.js |
| `feelImpact` / `padRumble` / `decayImpactKick` (without clip grace, stand) | main.js:6602-6719 | 59647eef | src/lite.js |
| `readState` / `readClock` / `readStateStep` | main.js:7006-7058 | 59647eef | src/lite.js |
| `resetCraft` core (rooms, minigames, ghosts, turtle, launch control dropped) | main.js:7066-7194 | 59647eef | src/lite.js `resetCraft` |
| `crashCanBounce` / `applyDullBounce` (mover surface simplified) | main.js:7698-7710, 7729-7742 | 59647eef | src/lite.js |
| `reset` (race, minigames, settings passes dropped) | main.js:8488-8587 | 59647eef | src/lite.js `reset` |
| `reseatAfterConfigSwap` | main.js:5786-5805 | 59647eef | src/lite.js |
| `syncKeyHover` / pack poll | main.js:9598-9602, 12971-12985 | 59647eef | src/lite.js |
| Render scale (`renderScaleOf` / `applyRenderScale`) | main.js:9334-9377 | 59647eef | src/lite.js `applyRenderScaleLite` |
| Weight / air / KV immediate apply (no gravity at real physics) | main.js:9806-9962 | 59647eef | src/lite.js boot and `applyLiteSettings` |
| Rates re-init and reseat (no run reset) | main.js:10043-10095 | 59647eef | src/lite.js `swapRates` |
| PID re-init and reset | main.js:10096-10126 | 59647eef | src/lite.js `swapPids` |
| Audio level and mix | main.js:10138-10140 | 59647eef | src/lite.js |
| `publishPids` (module readback) | main.js:1534-1578 | 59647eef | src/lite.js |
| Boot order (upload, adoptSpawn, reset) | main.js:12241-12255 | 59647eef | src/lite.js boot |
| `frameBody` frame boundary and resize swallow | main.js:12662-12705 | 59647eef | src/lite.js `runFrame` / `frameBody` |
| Takeoff block, parked | main.js:12898-12939 | 59647eef | src/lite.js `frameBody` |
| Module clock resync | main.js:12945-12968 | 59647eef | src/lite.js `frameBody` |
| Accumulator, RC grid, `pickAt`, perfect link input | main.js:12986-13060 | 59647eef | src/lite.js `frameBody` |
| Step loop (ground sample, raise, push, step, read, judge, dull bounce) | main.js:13138-13263 | 59647eef | src/lite.js `frameBody` |
| Landing judgement and perch | main.js:13293-13400 | 59647eef | src/lite.js `frameBody` |
| Ground hit judging (trick bump/reset, feelImpact) | main.js:13401-13468 | 59647eef | src/lite.js `frameBody` |
| Landed branch (integrator frozen, clock runs, `idle`) | main.js:13470-13498 | 59647eef | src/lite.js `frameBody` |
| Render pose interpolation and parked seat | main.js:13503-13541 | 59647eef | src/lite.js `frameBody` |
| Frame world report fold | main.js:13543-13582 | 59647eef | src/lite.js `frameBody` |
| Trick detector step feed | main.js:13187-13216 | 59647eef | src/lite.js step loop |
| Solid touch bump on the recogniser | main.js:13641-13644 | 59647eef | src/lite.js `frameBody` |
| Solid impulse cue (`feelImpact`) | main.js:13656-13672 | 59647eef | src/lite.js `frameBody` |
| `input.noteLanded` position | main.js:13501 | 59647eef | src/lite.js `frameBody` |
| Motor audio update | main.js:14749-14756 | 59647eef | src/lite.js `frameBody` |
| Trick `near` query | main.js:14797-14805 | 59647eef | src/lite.js render |
| Fisheye set per frame | main.js:14630-14636 | 59647eef | src/lite.js render |
| FPV camera: mount offsets, lens floor, parked lift, shake, quat | main.js:13948-14047 | 59647eef | src/lite.js `frameBody` |
| Camera pose apply | main.js:14255-14258, 16866-16869 | 59647eef | src/lite.js `frameBody` |
| `map.updateAnim(simTimeMs)` | main.js:14403-14407 | 59647eef | src/lite.js render |
| R key reset via `input.onKey` | main.js:11863-11870 | 59647eef | src/lite.js `wireInput` |
| Calibration action wiring | main.js:11571-11632 | 59647eef | src/calibrate.js |
| Wizard cancelled when its screen is not up (bug-97aa6ae3) | main.js:15115-15118 | 59647eef | src/lite.js `frameBody` |
| Calibrate branch of the frame loop | main.js:15152-15167 | 59647eef | src/calibrate.js `frame` |
| Boot `applySettings` sim calls (realism, style, air, no gravity) | main.js:6058, 6241-6259, 9806-9962 | 59647eef | src/lite.js boot |
| Map swap for a quality change (dispose, build, adopt) | main.js:8890-8990 | 59647eef | src/lite.js `rebuildMap` |

Ported from other files, unchanged imports: `buildShell` (render/shell.js), `applyLook` (render/look.js), `applyPixelRatio` / `normalizeGraphics` / `pixelRatioFor` (render/quality.js), `setFisheye` (render/fisheye.js), `makeLensShake` (render/lens.js), lens constants (render/lens.js), frame conversions (render/frame.js), collide (game/collide.js), plantworld (game/plantworld.js), obstacles (game/obstacles.js), `TrickDetector` (game/trickdetect.js), `trickPoints` / `EXECUTION` (game/tricks.js), `MotorAudio` (render/audio.js), `InputManager` (input/input.js), `normaliseStickMode` (input/stickmode.js), rates (configs/rates.js), pids (configs/pids.js), airframes (configs/airframes.js), tune scales (src/share/tune.js), `sincos` (props/trig.js), city map (maps/city/index.js), rates and PIDs panels (ui/ratespanel.js, ui/pidspanel.js).
