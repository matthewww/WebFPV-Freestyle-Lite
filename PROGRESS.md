# PROGRESS.md

Reverse-chronological log of what changed and why. Upstream pins recorded here after each `git subtree pull`.

## 2026-12-10

- Phase 1: scaffold to rendered town. Subtree added (`upstream`, squashed, pinned at upstream `59647eef17db67cca6d4e1e1ec308a3ca6d10c3a`, 1,512 files, `dist/sim.wasm` 177,554 bytes). Hand written: `package.json`, `check-upstream.js`, `serve.js` (copy of upstream `scripts/serve.js`, root pointed at the fork), `index.html` (inline import map, three@0.160.0 jsDelivr, canvas, one HUD line, one loading line), `src/lite.js` phase 1 (shell, town at Low, look, pixel ratio, spawn from the two step ground query, FPV camera at the mount offsets with 30 degrees of uptilt, lens floor, resize, rAF loop calling `updateAnim` on the 1000 Hz step index), `LICENSE` (upstream's GPLv3 text) and `NOTICE`, `README.md`, `CLAUDE.md`, `UPSTREAM-WATCH.md` (line ranges to be filled as each region is ported in phase 2).
- Wrong on the way: the spawn height line in `src/lite.js` first went down with mismatched parentheses and was fixed before any run; `PLAN.md`'s first edit missed because the path string in the plan differed from the exact text read back, re-read and edited.
- Checks run, all green and local: `node --check` on all three JS files, `npm run check:upstream` (OK against the pin), the server answering `http://127.0.0.1:8000/` with the right MIME types for the page, `src/lite.js`, `upstream/src/main.js`, `upstream/dist/sim.wasm` (`application/wasm`) and the tune diff, and a static import walk from `src/lite.js`: 104 modules, every specifier resolves on disk (the plan predicted about 102 town files plus 13 shell files). No browser pass yet: none was available in this session, and the page has not been opened.
- PLAN.md path corrected to the fork's real home, F: drive, with the local only note the owner gave.
- Commits stay local (CLAUDE.md rule 5). The plan's initial tree commit with its co-author line is a phase 5 step and will name what actually wrote the tree.

## 2026-12-10

- PLAN.md committed: the fork's layout, feature table and verification plan.
- Phase 1 started (scaffold to rendered town).
