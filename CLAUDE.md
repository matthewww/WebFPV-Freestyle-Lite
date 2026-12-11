# CLAUDE.md

WebFPV-Freestyle-Lite: a town-only 5 inch fork of WebFPVSimulator. The plan is PLAN.md; live status is PROGRESS.md.

## Rules

1. **Never edit anything under `upstream/`.** It is a squashed git subtree of WebFPVSimulator and stays untouched. Anything Lite needs differently goes in `src/lite.js`, `src/settings.js` or `src/calibrate.js`. `npm run check:upstream` enforces this.
2. Before touching a `main.js` function that Lite ports, check `UPSTREAM-WATCH.md`: it lists every ported region with its upstream line range and the commit it was ported from. A `git subtree pull` that touches any listed region is reviewed against `lite.js` before it is flown.
3. Updating upstream: `git subtree pull --prefix=upstream https://github.com/Mathew-Harvey/WebFPVSimulator.git main --squash`, then `npm run check:upstream`, then walk `UPSTREAM-WATCH.md` against `git diff <old>..<new> -- upstream/src/main.js`, then fly it, then record the pin in PROGRESS.md.
4. Inherited from upstream: SI units; Z-up physics converted once in `frame.js`; physics never reads frame time; no `Math.sin`, `Math.cos` or `Math.pow` in the physics path; GPLv3 header on every file; no em or en dashes.
5. Local only for now: commits stay local. Do not push without the owner asking.

## Running

- `npm run serve` starts `serve.js` on `http://127.0.0.1:8002/`.
- `npm run check:upstream` verifies the subtree is unmodified.
