# UPSTREAM-WATCH.md

Every `upstream/src/main.js` region ported into `src/lite.js`, with its upstream line range and the upstream commit it was ported from. A `git subtree pull` that touches any listed region is reviewed against `lite.js` before it is flown.

Line ranges and commit are filled in as each region is ported (phase 2).

| Region | Upstream lines | Ported from commit | Where in Lite |
|---|---|---|---|
| `adoptSpawn` / `groundAt` | | | src/lite.js |
| `seatWorldFrame` (`setWorldFrame`) | | | src/lite.js |
| `uploadPlantWorld` / `pushWorldSolids` | | | src/lite.js |
| `resetCraft` core | | | src/lite.js |
| `pinRcGrid` / `adoptSimClock` | | | src/lite.js |
| `readState*` | | | src/lite.js |
| `plantUpZ` | | | src/lite.js |
| `worldPosToSim` / `worldDirToSim` / `poseFromState` | | | src/lite.js |
| `sampleGroundNormal*` | | | src/lite.js |
| `raiseGroundFromState` | | | src/lite.js |
| `frameBody`: takeoff block | | | src/lite.js |
| `frameBody`: step block | | | src/lite.js |
| `frameBody`: landing and landed blocks | | | src/lite.js |
| Render pose and FPV camera block | | | src/lite.js |
| Trick detector wiring | | | src/lite.js |
| Calibration action wiring | | | src/calibrate.js |
| Boot `applySettings` calls | | | src/lite.js |
