# WebFPV-Freestyle-Lite

A stripped fork of [WebFPVSimulator](https://github.com/Mathew-Harvey/WebFPVSimulator) that opens straight into one freestyle map, the town, on the stock 5 inch quad. The Betaflight WASM control loop, the plant, the config composition and the world upload are upstream's own code, used unchanged; only the shell around them is re-written, and small.

## Run

```
npm run serve
```

then open `http://127.0.0.1:8000/` in Chrome. No radio needed to try it: WASD plus arrows drive the sticks. The flight path stays honest: the same `upstream/dist/sim.wasm` (Betaflight + plant), the same config composition, the same world upload, ground feed and crash judge.

## Controls

| Input | Action |
|---|---|
| W/S, throttle; arrows or right stick keys | Fly (no radio needed) |
| R, pad Back/Select | Reset to spawn |
| Esc, pad Start | Settings (graphics, rates, tuning, radio, audio) |
| Throttle > 0.25 | Take off from spawn |

The stick calibration wizard opens by itself on first boot with a pad in and no stored stick map, and lives under Settings, Radio, Calibrate sticks. The same storage keys as the full sim (`webfpv_stick_map_v1`).

## Layout

- `src/lite.js`: the entry, boot, flight loop, camera, HUD, tricks.
- `src/settings.js`: the settings overlay (graphics, rates, tuning, radio, audio).
- `src/calibrate.js`: the stick calibration screen over `InputManager`'s own wizard.
- `upstream/`: WebFPVSimulator as a squashed git subtree, never edited. Updates via `git subtree pull`, guarded by `npm run check:upstream` and documented in `UPSTREAM-WATCH.md`.
- `serve.js`: a small static server rooted at the fork.

## License

GPLv3, inherited from upstream. See LICENSE and NOTICE.
