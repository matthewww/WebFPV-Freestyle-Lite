/*
 * lite.js: the Lite entry. Phase 1: the town, rendered, in an FPV lens at
 * the spawn. The physics, input, audio, HUD and settings arrive in the
 * phases the plan names; the flight port reuses upstream's calls unchanged
 * (PLAN.md), so everything below is either an import from upstream/ or a
 * short port with its source line named.
 *
 * This file is part of WebFPV-Freestyle-Lite.
 *
 * WebFPV-Freestyle-Lite is free software: you can redistribute it and/or
 * modify it under the terms of the GNU General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or (at
 * your option) any later version.
 *
 * WebFPV-Freestyle-Lite is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY, without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General
 * Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with WebFPV-Freestyle-Lite. If not, see <https://www.gnu.org/licenses/>.
 */

import * as THREE from 'three';
import { buildShell } from '../upstream/src/render/shell.js';
import { applyLook } from '../upstream/src/render/look.js';
import { applyPixelRatio } from '../upstream/src/render/quality.js';
import { buildMap } from '../upstream/src/maps/city/index.js';
import { setWorldScale, simLenToWorld } from '../upstream/src/render/frame.js';
import {
  CAMERA_FOV_DEFAULT,
  CAMERA_ANGLE_DEFAULT,
  CAMERA_MOUNT_FORWARD,
  CAMERA_MOUNT_UP,
  cameraTiltRad,
  clampCameraAngle,
  fpvFov,
  fpvLensClear,
} from '../upstream/src/render/lens.js';

/* The spawn's rest height over the world frame (main.js:206). Named here so
   the phase 2 port moves it into one place rather than re-deriving it. */
const SPAWN_ALT = 0.033;
/* How far above a point a ground query is made FROM (main.js:299), so a
   deck is offered only to a query that could actually be standing on it. */
const SURFACE_BIAS = 0.4;

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

const loading = document.getElementById('loading');
const hud = document.getElementById('hud');

function say(text) {
  loading.textContent = text;
}

function fail(err) {
  loading.dataset.error = '1';
  loading.textContent = 'Lite could not start. Reload to try again.';
  console.error(err);
}

async function boot() {
  const canvas = document.getElementById('view');
  /* The stock 5 inch, the opaque context: the flight canvas covers the
     window and nothing behind it shows through (shell.js, main.js:788). */
  const shell = buildShell(canvas, { airframe: '5inch', opaque: true });
  const camera = shell.camera;
  const camTilt = clampCameraAngle(CAMERA_ANGLE_DEFAULT);

  /* World scale 1: the fork flies the stock 5 inch at the stock scale
     (PLAN.md item 3). setCraftAirframe and the plant arrive in phase 2. */
  setWorldScale(1);

  /* The boot lens is the pilot default: 85 degrees held to 16:9, 30 degrees
     of uptilt (lens.js, PLAN.md item 6). Settings take over in phase 4. */
  camera.fov = fpvFov(CAMERA_FOV_DEFAULT, camera.aspect);
  camera.updateProjectionMatrix();

  say('building the town...');
  const map = await buildMap(
    shell,
    (f) => say(`building the town... ${Math.round(f * 100)}%`),
    { quality: 'low' },
  );
  /* The Gem look once the world is built: colours and vertex tones only,
     nothing per frame (main.js:662). */
  applyLook(map.scene, shell.quad);
  /* Default Low (PLAN.md item 2): applyPixelRatio sets the renderer's
     ratio for the preset, the resize below keeps it current. */
  applyPixelRatio(shell, 'low', 1);
  /* FPV hides the aircraft: the lens is the picture (PLAN.md item 2). */
  shell.quad.visible = false;

  /*
   * The spawn, ported from main.js:1743 (groundAt) and 1764 (adoptSpawn).
   * The town's spawn is { x: 0, z: 24, yaw: Math.PI }, no y hint, so the
   * height is the two step query: one from far below to find the bare
   * street, then one from there, so a spawn parked in the street does not
   * seat itself on a roof seven metres over it.
   */
  const sp = map.spawn;
  function groundAt(x, z) {
    const bare = map.height(x, z, -1000);
    return map.height(x, z, bare);
  }
  const startY = (sp.y != null ? map.height(sp.x, sp.z, sp.y) : groundAt(sp.x, sp.z)) + SPAWN_ALT;

  /* A parked visual pose until the phase 2 render pose lands: the plant
     seats the craft SPAWN_ALT over the ground it was seated on. */
  const qSpawn = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, sp.yaw);
  shell.quad.position.set(sp.x, startY, sp.z);
  shell.quad.quaternion.copy(qSpawn);
  shell.quad.updateMatrixWorld(true);

  /*
   * The FPV camera at spawn, from the same numbers the phase 2 port will
   * drive per frame (main.js:13948 to 13976): the craft's forward and up
   * carry the mount offsets, the tilt is an X rotation on top of the yaw,
   * and the lens never sits under the terrain it looks into.
   */
  const qTilt = new THREE.Quaternion().setFromAxisAngle(AXIS_X, cameraTiltRad(camTilt));
  const camFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(qSpawn);
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qSpawn);
  const fpvPos = new THREE.Vector3(sp.x, startY, sp.z)
    .addScaledVector(camFwd, simLenToWorld(CAMERA_MOUNT_FORWARD))
    .addScaledVector(camUp, simLenToWorld(CAMERA_MOUNT_UP));
  const camFloor = map.height(fpvPos.x, fpvPos.z, fpvPos.y - SURFACE_BIAS)
    + fpvLensClear(camFwd.y, camUp.y);
  if (fpvPos.y < camFloor) {
    fpvPos.y = camFloor;
  }
  camera.position.copy(fpvPos);
  camera.quaternion.copy(qSpawn).multiply(qTilt);

  loading.hidden = true;
  hud.textContent = 'Freestyle Lite: the town. Flight lands next.';

  /*
   * Resize: the canvas's own size, the pixel ratio re-read, and the town's
   * post targets reallocated (main.js:1306 to 1340, without the film pin
   * and the auto scale the fork does not carry).
   */
  let resizeDirty = true;
  window.addEventListener('resize', () => {
    resizeDirty = true;
  });
  function applyResizeIfDirty() {
    if (!resizeDirty) {
      return;
    }
    resizeDirty = false;
    const d = shell.resize();
    applyPixelRatio(shell, 'low', 1);
    if (map.post && map.post.setSize) {
      map.post.setSize(d.w, d.h);
    }
  }
  applyResizeIfDirty();

  function frame(now) {
    /* Phase 2 puts the accumulator and the flight step here (PLAN.md item
       5): render time never reaches the integrator. Until then the town's
       animated parts take the fixed step index they will take then, 1000
       steps a second (maps/README.md), read off the frame clock. */
    applyResizeIfDirty();
    map.updateAnim(Math.floor(now));
    map.updateShadowFocus(camera.position);
    map.post.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch(fail);
