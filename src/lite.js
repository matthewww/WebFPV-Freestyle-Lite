/*
 * lite.js: the Lite entry. Phase 2: the flight port. The same dist/sim.wasm
 * (Betaflight plus the plant), the same config composition, the same world
 * upload, ground feed and crash judge as upstream src/main.js, driven by a
 * thin shell. Every block below is either an import from upstream/ or a
 * port of a named main.js region, listed in UPSTREAM-WATCH.md. The town
 * only, the stock 5 inch, local only (PLAN.md).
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
import {
  setWorldScale,
  simLenToWorld,
  simPosToThree,
  simQuatToThree,
  threePosToSim,
  threeDirToSim,
} from '../upstream/src/render/frame.js';
import {
  CAMERA_MOUNT_FORWARD,
  CAMERA_MOUNT_UP,
  cameraTiltRad,
  clampCameraAngle,
  fpvFov,
  fpvLensClear,
  makeLensShake,
  FPV_NEAR_CLEAR,
} from '../upstream/src/render/lens.js';
import {
  setCraftAirframe,
  craftVerticalHalf,
  canPerch,
  CrashJudge,
  putDullBounce,
  emptyWorldReport,
  foldWorldReport,
  GROUND_MU,
  GROUND_E,
  BOUNCE_COOLDOWN_MS,
} from '../upstream/src/game/collide.js';
import { deriveObstacles } from '../upstream/src/game/obstacles.js';
import { TrickDetector } from '../upstream/src/game/trickdetect.js';
import { trickPoints, EXECUTION } from '../upstream/src/game/tricks.js';
import { MotorAudio } from '../upstream/src/render/audio.js';
import {
  uploadWorld,
  setWorldFrame,
  setMover,
  setBoxHeight,
} from '../upstream/src/game/plantworld.js';
import { loadSim, simErrorName, SIM_OK } from '../upstream/tests/lib/simmod.js';
import { composeConfig, RATES_KEEP, moduleGet } from '../upstream/src/fc/dump.js';
import {
  normaliseRates,
  ratesDiff,
  hoverStickPercent,
  packRestVolts,
} from '../upstream/configs/rates.js';
import {
  normalisePids,
  pidsDiffFor,
  pidCliKey,
  PID_AXES,
  PID_FIELDS,
} from '../upstream/configs/pids.js';
import { airScaleFor, kvScaleFor } from '../upstream/src/share/tune.js';
import { airframeById } from '../upstream/configs/airframes.js';
import { InputManager } from '../upstream/src/input/input.js';
import { normaliseStickMode } from '../upstream/src/input/stickmode.js';
import { sincos } from '../upstream/src/props/trig.js';
import { normalizeGraphics, pixelRatioFor } from '../upstream/src/render/quality.js';
import { setFisheye } from '../upstream/src/render/fisheye.js';
import { loadSettings, createSettingsPanel } from './settings.js';
import { createCalibrateScreen } from './calibrate.js';

/*
 * THE MODULE'S BYTES AND THE TUNE, resolved against this file (main.js:168,
 * which makes the same move for a shell mounted under a prefix).
 */
const WASM_URL = new URL('../upstream/dist/sim.wasm', import.meta.url).href;
const TUNE_URL = new URL('../upstream/configs/betaflight-default.diff', import.meta.url).href;

/*
 * Metres between sim z = 0 and the surface the craft spawns parked on, and
 * the craft's own number: the 5 inch's vHalfDown, seated by
 * seatRestHeight from the airframe (main.js:186 to 216).
 */
const SPAWN_ALT_STOCK = 0.033;
let SPAWN_ALT = SPAWN_ALT_STOCK;
let REST_HEIGHT = SPAWN_ALT_STOCK;
function seatRestHeight(dims) {
  const h = dims && Number.isFinite(dims.vHalfDown) ? dims.vHalfDown : SPAWN_ALT_STOCK;
  SPAWN_ALT = h;
  REST_HEIGHT = h;
}
/* REST_HEIGHT in world metres (main.js:226). */
function restW() {
  return simLenToWorld(REST_HEIGHT);
}

/* Throttle over which a parked craft takes off, and back under which it
   may sit down again: one latch, two edges (main.js:232, 244). */
const TAKEOFF_THROTTLE = 0.25;
const TAKEOFF_RELEASE = 0.18;
/* How long after a takeoff the leaving test runs before it gives up
   (main.js:277). */
const TAKEOFF_WINDOW_MS = 250;
/* Bias subtracted from the height query's fromY (main.js:299): the town's
   walker rule turned into a landable depth. */
const SURFACE_BIAS = 0.4;
/* The camera's lift while parked, and how fast travel bleeds the hold
   (main.js:325, 334). Render only. */
const PARKED_LIFT = 0.3;
const LIFT_TRAVEL_BLEED = 0.5;
/* The lens's near plane follows the lens (main.js:3837 to 3839). */
const CAMERA_NEAR_OPEN = 0.2;
const CAMERA_NEAR_MIN = 0.01;
const CAMERA_NEAR_FRACTION = 0.45;
/* The radio's RC frame grid and the integrator (main.js:401, 417), and the
   poll stall the pickAt interpolation spans (main.js:5707). */
const RC_HZ = 250;
const SIM_HZ = 1000;
const MS_PER_STEP = 1000 / SIM_HZ;
const STALL_GAP_MS = 6;
/* Realistic physics' mask: everything on, the pack included, which is what
   freestyle with scoring off flies (main.js:6188 to 6207). */
const REAL_ALL = 255;
const REAL_PACK = 16;
const REAL_PACK_LOW_AH = 1.0;
const PACK_POLL_MS = 500;
const PACK_HOVER_STEP_AH = 0.01;

const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);

const loading = document.getElementById('loading');
const hud = document.getElementById('hud');
const noticeEl = document.getElementById('notice');

function say(text) {
  loading.hidden = false;
  loading.textContent = text;
}

function fail(err) {
  loading.dataset.error = '1';
  loading.textContent = 'Lite could not start. Reload to try again.';
  console.error(err);
}

/*
 * THE PORTED SHELL STATE. One map, one craft, one camera. What Lite drops
 * from main.js is not here: no mode, no race, no ghosts, no mini games, no
 * turtle, no launch control, no replay, no predicted view, no manga layer,
 * no i18n. What it keeps is named at each block.
 */
let map = null;
let shell = null;
let camera = null;
let camTilt = clampCameraAngle(loadSettings().cameraAngle);
const qTilt = new THREE.Quaternion();

/* The spawn's placement in the world (main.js:12241: re-adopted, not
   fixed). startY is the ground height WITHOUT SPAWN_ALT: the plant's
   origin is seated SPAWN_ALT over it (setWorldFrame), and poseFromState
   adds both. */
let startX = 0;
let startY = 0;
let startZ = 0;
let startYaw = 0;
let startPitch = 0;
const qSpawn = new THREE.Quaternion();
const qSpawnInv = new THREE.Quaternion();
let parkedOnStand = true;
/* The pitch the parked craft rests at: 0 everywhere in Lite, because there
   is no launch stand (main.js:1719; parkedOnStand keeps the shape). */
function parkedPitch() {
  return parkedOnStand ? startPitch : 0;
}
/* The cosine and sine of the yaw the plant's frame was last seated at
   (main.js:1724). seatWorldFrame writes it; crashJudge.seat reads it. */
const frameTurn = { s: 0, c: 1 };
const crashJudge = new CrashJudge();

/* The run's machine: the pack a run flies on, fixed when it starts
   (main.js:8498). Lite has no menu yet, so these are the stock 5 inch
   values; settings arrive in phase 4. */
let runVoltage = 4.2;
let runReal = 0;

/* The keyboard's throttle springs to the measured hover of the machine
   this run is flying (main.js:9598 syncKeyHover), read on the pack the
   realistic physics drains (main.js:6260 to 6264). */
let packUsedAh = 0;
let packPollAtMs = 0;
let packUnstepped = true;
let toldPackLow = false;
function hoverVolts() {
  return (runReal & REAL_PACK) !== 0 ? packRestVolts(runVoltage, packUsedAh) : runVoltage;
}
function syncKeyHover() {
  input.setKeyHover(hoverStickPercent(
    normaliseRates(liteSettings.rates).throttleCap, '5inch', 100, hoverVolts(), runKvScale ? Math.round(runKvScale * 1000) : 100, runReal !== 0,
  ) / 100);
}

/* The craft's two most recent physics states, the accumulator, and the
   clock. simStepIdx mirrors the module's step_index; simTimeMs is the lap
   clock, which a reset deliberately leaves alone (main.js:7094 to 7104)
   and Lite zeroes with the run because there is no race to keep. */
let statePrev = null;
let stateCurr = null;
let acc = 0;
let simStepIdx = 0;
let simTimeMs = 0;
let prevWall = performance.now();
let landed = true;
let takingOff = false;
let takeoffUntil = 0;
let flownThisRun = false;

/* The RC stream: the queue of polled samples, the receiver's held frame,
   and the grid's next slot (main.js:13014 area). */
const rcPending = [];
let rcHeld = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
let rcNextMs = 0;
let lastTs = 0;

/* The ground under a parked craft, world y (main.js:13372). */
let groundY = 0;
/* This frame's contact facts, for the leaving test and the landing
   judgement (main.js:13319 to 13327). */
let sawGroundHit = false;
let lastGroundHits = 0;
let lastDescent = 0;
let lastTiltDeg = 0;
let lastUpz = 1;
let speedNow = 0;
let msSinceGround = 0;
/* The craft's tilt aware vertical half extent this frame
   (main.js:6054). */
let vHalfFrame = craftVerticalHalf(0);
/* Whether a crash happened since the last reset, for the HUD hint. */
let crashedHint = false;

/*
 * THE AUDIO, THE SHAKE AND THE TRICKS (PLAN.md items 7 and 9). One MotorAudio
 * started by a gesture, the lens's own vibration model, and the recogniser
 * fed exactly as main.js feeds it. Music is never started, so nothing is
 * fetched (audio.js's Music constructor fetches nothing either).
 */
const audio = new MotorAudio();
const lensShake = makeLensShake();
/* The 5 inch's plant, full throttle (main.js:445: plant 0, 25,600 RPM).
   Only the shake and the flight log read it. */
const FULL_RPM = 25600;
const audioRpm = new Float64Array(4);

/* THE SETTINGS (phase 4). The panel owns the DOM and the persistence;
   Lite owns what each change does. Created in boot, wired there. */
let liteSettings = loadSettings();
let settingsUi = null;
let calibrateUi = null;
/* A map rebuild in flight: the frame loop swallows its time rather than
   handing it to the accumulator on the far side (main.js:12696). */
let swapBusy = false;
/* The config text as last accepted by the module (main.js:1513), so a
   refused sim_init can be backed out and the craft re-seated on what
   worked. configId is Lite's only tune. */
const configId = 'betaflight-default';
let tuneText = '';
let configText = '';
let ratesText = '';
let pidsText = '';
/* The run's flight feel sliders (main.js:9914): the scales the module is
   actually holding. */
let runAirScale = null;
let runKvScale = null;
/* A notice line for the HUD, one at a time. */
let noticeLine = null;
/* The impact kick (main.js:6602 to 6607) and its seed. */
const IMPACT_FULL = 12;
const IMPACT_KICK_RAD = 0.075;
const IMPACT_PROP_MAX = 0.28;
const IMPACT_DECAY_HZ = 9;
const impactKick = { x: 0, y: 0, z: 0 };
let impactSeed = 0;
/* The trick line: one fading HUD line, no combo, no score saving
   (PLAN.md item 9). */
let trickLine = null;
let trickTouchAtSimMs = -1e9;
/* How near the craft is to something solid, once a frame
   (main.js:14797, WALL_NEAR_M at main.js:429). */
const WALL_NEAR_M = 2;
/* The recogniser's scratch, written in place, never allocated in the step
   loop (main.js:3983 to 3989). */
const scorePos = new THREE.Vector3();
const scoreFwd = new THREE.Vector3();
const scoreUp = new THREE.Vector3();
const scoreQuat = new THREE.Quaternion();
const qShake = new THREE.Quaternion();
const shakeEuler = new THREE.Euler();

/* Scratch. Everything below allocates nothing per frame. */
const pPrev = new THREE.Vector3();
const pCurr = new THREE.Vector3();
const qPrev = new THREE.Quaternion();
const qCurr = new THREE.Quaternion();
const qPad = new THREE.Quaternion();
const pProbe = new THREE.Vector3();
const qCollide = new THREE.Quaternion();
const camFwd = new THREE.Vector3();
const camUp = new THREE.Vector3();
const fpvPos = new THREE.Vector3();
const fpvQuat = new THREE.Quaternion();
const groundNWorld = new THREE.Vector3(0, 1, 0);
const pBounce = new THREE.Vector3();
const nWorld = new THREE.Vector3();
const pSim = new Float64Array(3);
const nSim = new Float64Array(3);
const dullOut = new Float64Array(3);

/* The world contact report (main.js:6030 to 6034): the module's own
   per-step read, folded into the frame's. */
const worldReport = new Float64Array(11);
let worldReportPtr = 0;
let worldReportView = null;
let worldReportViewBuf = null;
const frameReport = emptyWorldReport(new Float64Array(11));

/* The town's moving solids: the train and the crossing's booms
   (main.js:3754 to 3756). */
let worldSolids = null;
let worldSolidDown = null;
const worldSolidState = { offset: 0, armT: 0, down: false, closing: false, visible: false };

/* The camera's parked lift state (main.js:13977 to 14019). */
let parkedLift = 0;
let parkedFloorRaise = 0;
let liftFloorY = null;
let liftAnchorX = 0;
let liftAnchorZ = 0;
let parkedViewY = null;

/* The step loop's state buffers (main.js:7038): four buffers always leave
   one that none of the three is holding, so the 1 kHz read allocates
   nothing. */
const stepPool = [];

function readState() {
  const { code, state } = sim.readState();
  if (code !== SIM_OK) {
    throw new Error(`sim_state: ${simErrorName(code)}`);
  }
  return state;
}

/* The sim clock with nothing allocated (main.js:7018). */
function readClock() {
  const t = sim.readClock();
  return Number.isFinite(t) ? t : readState()[0];
}

function readStateStep(before) {
  if (!stepPool.length) {
    const n = sim.stateLength();
    for (let k = 0; k < 4; k += 1) {
      stepPool.push(new Float64Array(Math.max(0, n)));
    }
  }
  let out = stepPool[0];
  for (let k = 0; k < stepPool.length; k += 1) {
    out = stepPool[k];
    if (out !== before && out !== statePrev && out !== stateCurr) {
      break;
    }
  }
  const code = sim.readStateInto(out);
  if (code !== SIM_OK) {
    throw new Error(`sim_state: ${simErrorName(code)}`);
  }
  return out;
}

function plantUpZ(st) {
  const x = st[8];
  const y = st[9];
  const u = 1 - 2 * (x * x + y * y);
  if (u > 1) {
    return 1;
  }
  return u < -1 ? -1 : u;
}

function plantRateMag(st) {
  return Math.sqrt(st[11] * st[11] + st[12] * st[12] + st[13] * st[13]);
}

function plantSpeed(st) {
  return Math.sqrt(st[4] * st[4] + st[5] * st[5] + st[6] * st[6]);
}

/* No 3D mode in Lite, so the stick asks for lift directly (main.js:6272). */
function liftThrottle(thr) {
  return thr;
}

/* The y of the craft's own up, from the attitude the ground and hit
   queries use this frame (main.js:1754). */
function craftUpY() {
  const qx = qCollide.x;
  const qz = qCollide.z;
  const u = 1 - 2 * (qx * qx + qz * qz);
  if (u > 1) {
    return 1;
  }
  return u < -1 ? -1 : u;
}

/* The two step height query (main.js:1743). */
function groundAt(x, z) {
  const bare = map.height(x, z, -1000);
  return map.height(x, z, bare);
}

/* The spawn's placement (main.js:1764, without the whoop yard). */
function adoptSpawn() {
  const sp = map.spawn;
  startX = sp.x;
  startZ = sp.z;
  startYaw = sp.yaw;
  startPitch = sp.pitch || 0;
  startY = sp.y != null ? map.height(sp.x, sp.z, sp.y) : groundAt(sp.x, sp.z);
  qSpawn.setFromAxisAngle(AXIS_Y, startYaw);
  qSpawnInv.copy(qSpawn).invert();
}

/* The plant's world frame (main.js:1794). */
function seatWorldFrame() {
  setWorldFrame(sim, startX, startY, startZ, startYaw, SPAWN_ALT);
  sincos(startYaw, frameTurn);
  crashJudge.seat(frameTurn.c, frameTurn.s);
}

/* Hand the map's solids to the plant (main.js:1804, without the sails).
   The train's movers start parked: pushWorldSolids seats them every step. */
function uploadPlantWorld() {
  uploadWorld(sim, map.colliders);
  worldSolids = map.solids || null;
  worldSolidDown = null;
  if (!worldSolids) {
    return;
  }
  for (let m = 0; m < worldSolids.cars.length; m += 1) {
    setMover(sim, m, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'train', false);
  }
}

/* The moving solids seated for one step of the lap clock (main.js:3757).
   The booms' height only moves when the crossing's answer changes. */
function pushWorldSolids(step) {
  if (!worldSolids) {
    return;
  }
  const st = worldSolids.at(step, worldSolidState);
  const col = map.colliders;
  for (let m = 0; m < worldSolids.cars.length; m += 1) {
    const c = worldSolids.cars[m];
    const i = c.index;
    setMover(
      sim, m, c.x + st.offset, c.y, c.z,
      col.movingHx[i], col.movingHy[i], col.movingHz[i],
      worldSolids.speed, 0, 0, 'train', st.visible,
    );
  }
  if (st.down !== worldSolidDown) {
    worldSolidDown = st.down;
    const y = st.down ? worldSolids.boomDown : worldSolids.boomParked;
    for (const i of worldSolids.booms) {
      setBoxHeight(sim, i, y[0], y[1]);
    }
  }
}

/* A WORLD POSITION INTO THE PLANT (main.js:12042). */
function worldPosToSim(wx, wy, wz, out) {
  pBounce.set(wx - startX, wy - startY, wz - startZ);
  pBounce.applyQuaternion(qSpawnInv);
  threePosToSim(pBounce.x, pBounce.y, pBounce.z, out);
  out.z -= SPAWN_ALT;
  return out;
}

/* A WORLD DIRECTION INTO THE PLANT (main.js:12090). The one seam every
   direction goes through: a permutation cannot undo a rotation. */
function worldDirToSim(wx, wy, wz, out) {
  nWorld.set(wx, wy, wz);
  nWorld.applyQuaternion(qSpawnInv);
  threeDirToSim(nWorld.x, nWorld.y, nWorld.z, out);
  return out;
}

/* The craft's world pose from a state block (main.js:12097). */
function poseFromState(st, out) {
  simPosToThree(st[1], st[2], st[3] + SPAWN_ALT, out);
  out.applyQuaternion(qSpawn);
  out.x += startX;
  out.z += startZ;
  out.y += startY;
  return out;
}

/* One axis of the slope, minmod limited so a STEP cannot be read as a
   RAMP (main.js:12134). */
function limitSlope(a, b) {
  if (a * b <= 0) {
    return 0;
  }
  return (a < 0 ? -a : a) < (b < 0 ? -b : b) ? a : b;
}

/* Terrain slope at (x, z), unit, pointing up (main.js:12149). Five taps,
   centred, no trig in the physics path. */
function sampleGroundNormal(wx, wz, fromY, cgY, out) {
  const eps = 0.35;
  const h0 = map.height(wx, wz, fromY, cgY);
  const nx = limitSlope(
    h0 - map.height(wx + eps, wz, fromY, cgY),
    map.height(wx - eps, wz, fromY, cgY) - h0,
  );
  const nz = limitSlope(
    h0 - map.height(wx, wz + eps, fromY, cgY),
    map.height(wx, wz - eps, fromY, cgY) - h0,
  );
  const ny = eps;
  const n2 = nx * nx + ny * ny + nz * nz;
  if (!(n2 > 1e-12)) {
    out.set(0, 1, 0);
    return h0;
  }
  const inv = 1 / Math.sqrt(n2);
  out.set(nx * inv, ny * inv, nz * inv);
  return h0;
}

function sampleGroundNormalFromState(st) {
  poseFromState(st, pProbe);
  sampleGroundNormal(pProbe.x, pProbe.z, pProbe.y - SURFACE_BIAS, pProbe.y, groundNWorld);
}

/* The ground plane asserted for one step (main.js:12176). The plane's
   POINT goes through worldPosToSim, its NORMAL through worldDirToSim. */
function raiseGroundFromState(st) {
  poseFromState(st, pProbe);
  const hy = map.height(pProbe.x, pProbe.z, pProbe.y - SURFACE_BIAS, pProbe.y);
  worldPosToSim(pProbe.x, hy, pProbe.z, pSim);
  worldDirToSim(groundNWorld.x, groundNWorld.y, groundNWorld.z, nSim);
  const n2 = nSim[0] * nSim[0] + nSim[1] * nSim[1] + nSim[2] * nSim[2];
  if (!(n2 > 0.97) || !(n2 < 1.03)) {
    nSim[0] = 0;
    nSim[1] = 0;
    nSim[2] = 1;
  } else {
    const inv = 1 / Math.sqrt(n2);
    nSim[0] *= inv;
    nSim[1] *= inv;
    nSim[2] *= inv;
  }
  return sim.e.sim_set_ground(
    1, nSim[0], nSim[1], nSim[2], pSim[0], pSim[1], pSim[2], GROUND_MU, GROUND_E,
  );
}

/* JS RC time follows the module (main.js:5716, 5746). */
function pinRcGrid() {
  rcNextMs = simStepIdx * MS_PER_STEP;
  lastTs = rcNextMs / 1000;
  if (rcPending.length > 1) {
    rcPending.splice(0, rcPending.length - 1);
  }
}

function adoptSimClock() {
  const st = readState();
  simStepIdx = Math.round(st[0] * SIM_HZ);
  pinRcGrid();
  msSinceGround = 0;
}

/* The height the plant is resting the craft on (main.js:3918). */
function supportY(surf) {
  const i = sim.e.sim_world_support();
  if (i >= 0 && map.colliders && i < map.colliders.count) {
    return map.colliders.fby[i];
  }
  return surf;
}

/* Read and clear the module's contact report (main.js:3927). */
function readWorldReport() {
  if (!worldReportPtr) {
    worldReportPtr = sim.e.malloc(11 * 8);
  }
  sim.e.sim_world_report(worldReportPtr);
  const buf = sim.e.memory.buffer;
  if (worldReportView === null || worldReportViewBuf !== buf) {
    worldReportView = new Float64Array(buf, worldReportPtr, 11);
    worldReportViewBuf = buf;
  }
  worldReport.set(worldReportView);
  return worldReport;
}

function readStepReport() {
  const r = readWorldReport();
  foldWorldReport(frameReport, r);
  return r;
}

/* Whether a crash read now gets the bounce (main.js:7701, minus the
   screens and modes Lite does not have). */
function crashCanBounce() {
  return !landed;
}

/* The crash step's bounce, or a knock's (main.js:7707). The town's movers
   are the train and the crossing's booms, both seated by
   pushWorldSolids; a mover met as a still wall keeps null, which is what
   moverSurface (main.js:7729) gives for a solid that stands still. */
function applyDullBounce(kind, before, after, rep, knock) {
  putDullBounce(sim, kind, before, after, rep, nSim[0], nSim[1], nSim[2], frameTurn.c, frameTurn.s, dullOut, knock, null);
  return readState();
}

/* The lens's near plane (main.js:3853, 3875, minus the traffic and sails
   the town has none of). */
function nearScale() {
  const k = simLenToWorld(1);
  return k < 1 ? k : 1;
}

function fpvNear(p) {
  const k = nearScale();
  const open = CAMERA_NEAR_OPEN * k;
  const least = CAMERA_NEAR_MIN * k;
  const reach = open / CAMERA_NEAR_FRACTION;
  let gap = map.colliders ? map.colliders.gapAt(p.x, p.y, p.z, reach) : Infinity;
  const floor = p.y - map.height(p.x, p.z, p.y - SURFACE_BIAS, p.y);
  if (floor < gap) {
    gap = floor;
  }
  const near = gap * CAMERA_NEAR_FRACTION;
  return near < least ? least : (near > open ? open : near);
}

function setCameraNear(near) {
  if (camera.near !== near) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

/*
 * PUT THE CRAFT BACK AT THE START LINE (main.js:7066 resetCraft(null),
 * with the rooms, minigames, ghosts, turtle and launch control dropped and
 * each dropped line named). R and the pad's Back/Select land here.
 */
function resetCraft() {
  sim.reset();
  sim.setCellVoltage(runVoltage);
  /* THE LAP CLOCK IS NOT TOUCHED by resetCraft (main.js:7094); Lite's run
     clock is simTimeMs and there is no race, so reset() zeroes it. */
  acc = 0;
  rcPending.length = 0;
  rcHeld = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
  adoptSimClock();
  seatWorldFrame();
  sim.e.sim_set_crashflip(0);
  readWorldReport();
  /* Back on the ground, landed, exactly as at boot (main.js:7138). */
  landed = true;
  parkedOnStand = true;
  takingOff = false;
  input.forcePadRest = false;
  flownThisRun = false;
  groundY = startY;
  lastDescent = 0;
  lastTiltDeg = 0;
  input.keys.clear();
  input.drain();
  input.resetKeyboardSticks();
  crashedHint = false;
  crashJudge.forget();
  statePrev = readState();
  stateCurr = statePrev;
}

/* A fresh run (main.js:8488, minus the race, the minigames and the
   settings passes Lite does not carry). */
function reset() {
  simTimeMs = 0;
  /* The pack the realistic physics drains starts fresh with the run, and
     the keyboard's hover is read on it (main.js:8513 to 8520). */
  packUsedAh = 0;
  packPollAtMs = 0;
  packUnstepped = true;
  toldPackLow = false;
  syncKeyHover();
  /* A fresh run is a fresh trick run: the recogniser starts again
     (PLAN.md item 9). */
  trickDetector.reset();
  trickTouchAtSimMs = -1e9;
  /* Back to the MAP's own spawn (main.js:8539). */
  adoptSpawn();
  resetCraft();
}

/*
 * THE SETTINGS' EFFECTS (phase 4, PLAN.md item 10). Each one is a port of
 * the applySettings branch that does the same job, with the screens Lite
 * does not have dropped.
 */

/* The guard main.js uses for the flight feel exports (main.js:6294). */
function pushTune(name, scale) {
  if (typeof sim.e[name] !== 'function') {
    return false;
  }
  return sim.e[name](scale) === SIM_OK;
}

/* PUT THE CRAFT BACK WHERE IT WAS AFTER A CONFIG SWAP (main.js:5786).
   Velocity, angular rate and motor RPM cannot follow: sim_init zeroes
   them, no export writes them. */
function reseatAfterConfigSwap(before) {
  sim.setCellVoltage(runVoltage);
  sim.e.sim_set_crashflip(0);
  const code = sim.e.sim_set_pose(
    before[1], before[2], before[3],
    before[7], before[8], before[9], before[10],
  );
  if (code !== SIM_OK) {
    /* The pose refused, so there is nowhere honest to put the craft
       back: the old behaviour rather than flying from wherever init
       happened to leave it (main.js:5794). */
    reset();
    return;
  }
  acc = 0;
  rcPending.length = 0;
  adoptSimClock();
  stateCurr = readState();
  statePrev = stateCurr;
}

/* Rates are part of the config text, so changing one re-inits the module,
   and does NOT reset the run: rates change the PILOT (main.js:10043). */
function swapRates() {
  const s = liteSettings;
  const nextRates = ratesDiff(s.rates);
  if (nextRates === ratesText) {
    return;
  }
  const nextText = composeConfig(tuneText, s.rates, RATES_KEEP, pidsText);
  const before = readState();
  if (sim.init(nextText) === SIM_OK) {
    ratesText = nextRates;
    configText = nextText;
    reseatAfterConfigSwap(before);
  } else if (sim.init(configText) === SIM_OK) {
    /* Back to the config that worked (main.js:10087). */
    reseatAfterConfigSwap(before);
  }
  publishPids();
}

/* The PID adjustment, same contract as rates, but it changes the MACHINE,
   so it resets the run (main.js:10096). */
function swapPids() {
  const s = liteSettings;
  const nextPids = pidsDiffFor(normalisePids(s.pids), configId);
  if (nextPids === pidsText) {
    return;
  }
  const nextText = composeConfig(tuneText, s.rates, RATES_KEEP, nextPids);
  if (sim.init(nextText) === SIM_OK) {
    pidsText = nextPids;
    configText = nextText;
    adoptSimClock();
    sim.setCellVoltage(runVoltage);
    reset();
  } else if (sim.init(configText) === SIM_OK) {
    adoptSimClock();
    sim.setCellVoltage(runVoltage);
    reset();
  }
  publishPids();
}

/* What the controller is actually flying, read back out of the module
   after every successful init (main.js:1541). The screen never computes a
   PID from a slider itself. */
function publishPids() {
  if (!settingsUi) {
    return;
  }
  const num = (key) => {
    const v = Number(moduleGet(sim, key));
    return Number.isFinite(v) ? v : 0;
  };
  const pids = {};
  for (const axis of PID_AXES) {
    pids[axis] = {};
    for (const f of PID_FIELDS) {
      pids[axis][f] = num(pidCliKey(f, axis));
    }
  }
  settingsUi.repaintPids({ pids }, 'read back from the module after the last init');
}

/* The render scale, on the town's own pipeline: the post chain takes it
   as its userScale and the canvas stays at the preset's ratio
   (main.js:9339). */
function applyRenderScaleLite() {
  const userScale = (Number(liteSettings.renderScale) || 100) / 100;
  const userChanged = Boolean(map && map.post && map.post.userScale != null
    && map.post.userScale !== userScale);
  if (map && map.post && map.post.userScale != null) {
    map.post.userScale = userScale;
  }
  const wantPr = pixelRatioFor(liteSettings.quality, 1);
  if (shell.pixelRatio !== wantPr || userChanged) {
    if (shell.pixelRatio !== wantPr) {
      applyPixelRatio(shell, liteSettings.quality, 1);
    }
    const d = shell.resize();
    if (map && map.post && map.post.setSize) {
      map.post.setSize(d.w, d.h);
    }
  }
}

/* A change of graphics quality rebuilds the map, as main.js does
   (main.js:8890, minus every world but the town). Disposing before
   building is what keeps two maps' render targets from ever
   coexisting. */
/*
 * View distance. The town hides cells past the cull radius, and the fog
 * has to end inside that radius or buildings wink out in clear air
 * (CULL_RADIUS note in upstream/src/maps/city/index.js), so the two move
 * together: fog ends 4 m short of the cull, as buildMap sets it, and
 * starts at the same third of the way out as High's 22 of 65. 0 puts
 * back what the quality built. Far past the default costs draw calls.
 */
const FOG_NEAR_SHARE = 22 / 65;

/*
 * Aerial perspective and height haze, on Three's own fog chunks, the way
 * src/render/celmat.js patches the gradient map chunk. Two changes to
 * linear fog, both of which still end at exactly the fog colour at
 * fog.far, so the cull past it stays invisible:
 *
 * Distance washes colour out before the fog takes it: saturation and
 * contrast fall from half the fog start, so far blocks read as far even
 * while still clear. Height thins the haze: the fog curve is raised to a
 * power that grows with a fragment's height over the street, so rooftops
 * and the skyline stand out of a hazy street level at middle distance.
 * World height comes from the view space position through the view
 * matrix's transpose, which is exact for a rigid camera and needs no new
 * uniform. Set once, before the first material compiles.
 *
 * The switch rides in the sign of fog.near: negative is off. Three keys
 * its built-in programs by material type, not chunk text, so re-patching
 * the chunks and recompiling would not reliably swap them, and fogNear is
 * a uniform every fogged material already uploads each frame. Only Lite
 * writes fog.near in the town (bake.js reads fog.far alone).
 */
const AERIAL_DESAT = 0.55;
const AERIAL_TINT = 0.2;
const HAZE_LIFT = 1.6;
const HAZE_TOP_M = 35;
function installAerialFog() {
  const C = THREE.ShaderChunk;
  const mixLine = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
  if (!C.fog_fragment.includes(mixLine) || !C.fog_fragment.includes('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );')
    || C.fog_fragment.includes('fogWorldY')) {
    return;
  }
  C.fog_pars_vertex += '\n#ifdef USE_FOG\n\tvarying float fogWorldY;\n#endif';
  C.fog_vertex += '\n#ifdef USE_FOG\n\tfogWorldY = ( ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) ).y;\n#endif';
  C.fog_pars_fragment += '\n#ifdef USE_FOG\n\tvarying float fogWorldY;\n#endif';
  const linLine = 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );';
  C.fog_fragment = C.fog_fragment.replace(linLine, 'float fogFactor = smoothstep( abs( fogNear ), fogFar, vFogDepth );');
  C.fog_fragment = C.fog_fragment.replace(mixLine, `
	#ifndef FOG_EXP2
	if ( fogNear > 0.0 ) {
		float fogLift = 1.0 + ${HAZE_LIFT.toFixed(2)} * clamp( fogWorldY / ${HAZE_TOP_M.toFixed(1)}, 0.0, 1.0 );
		fogFactor = pow( fogFactor, fogLift );
		float aerial = smoothstep( fogNear * 0.5, fogFar, vFogDepth );
		float fogLuma = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( fogLuma ), aerial * ${AERIAL_DESAT.toFixed(2)} );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, aerial * ${AERIAL_TINT.toFixed(2)} );
	}
	#endif
	${mixLine}`);
}
let fogBuilt = null;

function applyViewDistance() {
  if (!map || !map.scene.fog) {
    return;
  }
  const fog = map.scene.fog;
  fogBuilt ??= { near: fog.near, far: fog.far };
  const d = liteSettings.viewDistance;
  if (!d) {
    map.setCullRadius(null);
    fog.near = fogBuilt.near;
    fog.far = fogBuilt.far;
  } else {
    const radius = Math.max(40, d);
    map.setCullRadius(radius);
    fog.far = radius - 4;
    fog.near = fog.far * FOG_NEAR_SHARE;
  }
  /* The atmosphere switch (installAerialFog). */
  fog.near = liteSettings.atmosphere ? Math.abs(fog.near) : -Math.abs(fog.near);
}

/* The vignette: the grade pass's own uniform, which nothing in the town
   writes after the build (only the built maps' looks set it). The town
   draws through the vendored pipeline, whose grade keeps its uniforms on
   .mat; the lookup is fisheye.js setFisheye's, which covers both. */
/*
 * The curve presets. The vendored grade's vignette is
 * pow(clamp(r), 2.6) over r, 0 at the centre and 1 at the corners; the
 * patch below makes it pow(clamp((r - start) / (1 - start)), power), so a
 * preset is [start, power]: start is where the darkening begins, power how
 * fast it then comes in. Power stays at 1.5 or more: under 1 the curve
 * starts with a kink at `start`, which draws a bright ring across the sky
 * (seen in the browser with goggles at [0.5, 0.5]). Soft is the
 * town's own line, unchanged. An in place edit of the pipeline's own
 * material, as fisheye.js fisheyePipeline makes, so nothing under
 * upstream/ changes; if a vendored update moves the line, the presets go
 * quiet and the strength slider still works.
 */
const VIGNETTE_CURVES = Object.freeze({
  soft: [0, 2.6],
  lens: [0.1, 1.8],
  heavy: [0.2, 1.5],
  goggles: [0.3, 1.5],
});
const VIGNETTE_LINE = 'c *= 1.0 - uVignette * pow( clamp( r, 0.0, 1.0 ), 2.6 );';
function vignetteUniforms() {
  const g = map && map.post && map.post.grade;
  const mat = g && (g.mat || g.material);
  if (!mat || !mat.uniforms || !mat.uniforms.uVignette) {
    return null;
  }
  if (!mat.uniforms.uVigShape && mat.fragmentShader.includes(VIGNETTE_LINE)) {
    mat.fragmentShader = mat.fragmentShader
      .replace('void main() {', 'uniform vec2 uVigShape;\nvoid main() {')
      .replace(VIGNETTE_LINE,
        'c *= 1.0 - uVignette * pow( clamp( ( r - uVigShape.x ) / ( 1.0 - uVigShape.x ), 0.0, 1.0 ), uVigShape.y );');
    mat.uniforms.uVigShape = { value: new THREE.Vector2(0, 2.6) };
    mat.needsUpdate = true;
  }
  return mat.uniforms;
}

function applyVignette() {
  const u = vignetteUniforms();
  if (!u) {
    return;
  }
  u.uVignette.value = liteSettings.vignette / 100;
  const curve = VIGNETTE_CURVES[liteSettings.vignetteCurve] || VIGNETTE_CURVES.soft;
  if (u.uVigShape) {
    u.uVigShape.value.set(curve[0], curve[1]);
  }
}

async function rebuildMap() {
  if (swapBusy || !shell) {
    return;
  }
  swapBusy = true;
  say('rebuilding the town...');
  const quality = normalizeGraphics(liteSettings.quality);
  try {
    const old = map;
    map = null;
    try {
      if (old && old.dispose) {
        old.dispose();
      }
    } catch (e) {
      /* Already gone. */
    }
    applyPixelRatio(shell, quality, 1);
    map = await buildMap(shell, (f) => say(`rebuilding the town... ${Math.round(f * 100)}%`), { quality });
    fogBuilt = null;
    applyViewDistance();
    applyVignette();
    applyLook(map.scene, shell.quad);
    shell.quad.visible = false;
    applyRenderScaleLite();
    uploadPlantWorld();
    adoptSpawn();
    rebuildObstacles();
    reset();
    loading.hidden = true;
  } catch (e) {
    console.error('map rebuild', e);
    noticeLine = { text: 'The town would not rebuild. Reload the page.', untilMs: performance.now() + 6000 };
  } finally {
    swapBusy = false;
  }
}

function applyLiteSettings(name) {
  const s = liteSettings;
  switch (name) {
    case 'quality':
      rebuildMap();
      break;
    case 'renderScale':
      applyRenderScaleLite();
      break;
    case 'fov':
      if (camera) {
        camera.fov = fpvFov(s.cameraFov, camera.aspect);
        camera.updateProjectionMatrix();
      }
      break;
    case 'uptilt':
      camTilt = clampCameraAngle(s.cameraAngle);
      break;
    case 'viewDistance':
    case 'atmosphere':
      applyViewDistance();
      break;
    case 'vignette':
    case 'vignetteCurve':
      applyVignette();
      break;
    case 'fisheye':
      /* Read per frame, set only when one of its inputs moved
         (main.js:14630). */
      break;
    case 'air':
      /* The air applies at once, mid flight included (main.js:9807). */
      if (pushTune('sim_set_air', airScaleFor(s.airGrip))) {
        runAirScale = airScaleFor(s.airGrip);
      }
      syncKeyHover();
      break;
    case 'kv':
      if (pushTune('sim_set_motor_kv', kvScaleFor(s.motorKv))) {
        runKvScale = kvScaleFor(s.motorKv);
      }
      syncKeyHover();
      break;
    case 'pack':
      /* The pack a run flies on is fixed when the run starts
         (main.js:8498): it lands at the next reset. */
      runVoltage = s.packVoltage;
      break;
    case 'rates':
      swapRates();
      break;
    case 'pids':
      swapPids();
      break;
    case 'stickMode':
      input.setStickMode(normaliseStickMode(s.stickMode));
      break;
    case 'volume':
      audio.setLevel(s.volume / 10);
      break;
    case 'mix':
      audio.setMix({ motors: s.mixMotors, wind: s.mixWind });
      break;
    default:
      break;
  }
}

/*
 * THE STICKS. InputManager owns the keyboard, the pad and the stored
 * stick map; Lite only wires R through its own key hook (main.js:11863)
 * and reads the pad's Back/Select for reset itself, because main.js
 * drives the pad through the Ui Lite does not carry.
 */
let input = null;
let padResetPrev = false;
function padResetTick() {
  const gp = input.firstGamepad();
  const now = Boolean(gp && gp.buttons && gp.buttons[8] && gp.buttons[8].pressed);
  if (now && !padResetPrev) {
    reset();
  }
  if (gp) {
    /* A pad press is a gesture too: the audio context asks for itself
       here, as main.js's pad path does for wakeAudio. */
    wakeAudio();
  }
  padResetPrev = now;
}

/* The audio context opens on a gesture or not at all (main.js:11808). The
   level and the mix come from the settings panel (phase 4). */
let audioWoken = false;
function wakeAudio() {
  if (audioWoken) {
    audio.wake();
    return;
  }
  audioWoken = true;
  audio.start();
  audio.setLevel(liteSettings.volume / 10);
  audio.setEnabled(true);
  audio.setMix({ motors: liteSettings.mixMotors, wind: liteSettings.mixWind });
}

/* A named trick on the HUD, fading (PLAN.md item 9). Points are the
   sheet's base value times the execution grade (tricks.js EXECUTION). */
function onTrick(trick) {
  let pts = null;
  try {
    pts = trickPoints(trick.name);
  } catch {
    /* A name the sheet does not carry is a recogniser bug, not a reason
       to stop flying. Say the name alone. */
    pts = null;
  }
  const grade = EXECUTION[trick.execution];
  const shown = pts != null ? Math.round(pts * (grade ? grade.points : 1)) : null;
  trickLine = {
    text: shown != null ? `${trick.name}  ${shown}${grade && grade.label !== 'CLEAN' ? `  ${grade.label}` : ''}` : trick.name,
    untilMs: performance.now() + 2000,
  };
}
const trickDetector = new TrickDetector(onTrick);

/* Rebuild the obstacle list for the map now loaded (main.js:4088). */
function rebuildObstacles() {
  if (!map || !map.colliders) {
    trickDetector.obstacles = null;
    trickDetector.solids = null;
    return;
  }
  trickDetector.obstacles = deriveObstacles(map.colliders, (x, z, fromY) => map.height(x, z, fromY));
  trickDetector.solids = {
    gapAt: (x, y, z, r) => map.colliders.gapAt(x, y, z, r),
    axisAt: (x, y, z, r) => (map.colliders.axisAt(x, y, z, r)
      ? {
        gap: map.colliders.axisGap,
        dx: map.colliders.axisDx,
        dy: map.colliders.axisDy,
        dz: map.colliders.axisDz,
        cx: map.colliders.axisCx,
        cy: map.colliders.axisCy,
        cz: map.colliders.axisCz,
      }
      : null),
  };
}

/* The impact: the cue, the camera kick and the pad's rumble
   (main.js:6609 feelImpact, minus the clip grace the fork has no use for
   and the launch stand Lite does not carry). */
function feelImpact(scale, kind) {
  if (!(scale > 0)) {
    return;
  }
  const nowHit = performance.now();
  if (kind === 'ground' && (takingOff || nowHit < takeoffUntil)) {
    /* Leaving the ground is still ground contact (main.js:6636). */
    return;
  }
  let u = scale / IMPACT_FULL;
  if (u > 1) {
    u = 1;
  }
  if (typeof audio.event === 'function') {
    audio.event(u > 0.45 ? 'crash' : 'clip', null, u);
  }
  /* A kick about all three camera axes, the sign walking so two hits in a
     row do not throw the picture the same way (main.js:6664). */
  impactSeed = (impactSeed + 1) & 3;
  const s0 = (impactSeed & 1) ? 1 : -1;
  const s1 = (impactSeed & 2) ? 1 : -1;
  const a = IMPACT_KICK_RAD * u;
  impactKick.x += a * s0;
  impactKick.y += a * 0.7 * s1;
  impactKick.z += a * 0.8 * s0 * s1;
  /* Blades only: a belly landing does not spin the props down
     (main.js:6674). */
  if (kind !== 'ground' && typeof sim.e.sim_prop_strike === 'function') {
    sim.e.sim_prop_strike(IMPACT_PROP_MAX * u);
    /* Into the step loop's own buffers (main.js:6678), not a fresh copy. */
    stateCurr = readStateStep(null);
  }
  if (u > 0.25) {
    padRumble(u);
  }
}

/* Gamepad haptics, where the browser has them (main.js:6693). */
function padRumble(u) {
  try {
    const pad = input.firstGamepad();
    const act = pad && pad.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') {
      return;
    }
    const p = act.playEffect('dual-rumble', {
      startDelay: 0,
      duration: Math.round(60 + 140 * u),
      weakMagnitude: Math.min(1, 0.3 + 0.7 * u),
      strongMagnitude: Math.min(1, u),
    });
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  } catch {
    /* A rejected promise here would take the frame loop with it. */
  }
}

/* The kick decays on the wall clock and is added at the one place that
   already rotates the lens (main.js:6714), so it is render only. */
function decayImpactKick(dtMs) {
  const k = Math.exp(-(dtMs > 0 ? dtMs : 0) / 1000 * 2 * Math.PI * IMPACT_DECAY_HZ);
  impactKick.x *= k;
  impactKick.y *= k;
  impactKick.z *= k;
}

function wireInput() {
  input.onKey = (code, repeat) => {
    /* A key is a gesture: the audio asks for itself here first
       (main.js:11825). */
    wakeAudio();
    if (code === 'KeyR') {
      reset();
      return;
    }
    if (code === 'KeyP' && !repeat) {
      statsOn = !statsOn;
      return;
    }
    /* Escape: out of the wizard first, then the panel (main.js:2119 hands
       Escape to onKey). */
    if (code === 'Escape') {
      if (calibrateUi && calibrateUi.isOpen()) {
        calibrateUi.close();
      } else if (settingsUi) {
        settingsUi.toggle();
      }
    }
  };
  /* And a click is one too (main.js:15562 area). */
  window.addEventListener('pointerdown', wakeAudio);
}

/* The pad's Start opens the panel, Back resets (PLAN.md items 4 and 10).
   Lite reads both edges itself, on the pad InputManager already picked. */
let padStartPrev = false;
function padUiTick() {
  const gp = input.firstGamepad();
  if (gp) {
    /* A pad press is a gesture too: the audio context asks for itself
       here, as main.js's pad path does for wakeAudio. */
    wakeAudio();
  }
  const start = Boolean(gp && gp.buttons && gp.buttons[9] && gp.buttons[9].pressed);
  if (start && !padStartPrev) {
    if (calibrateUi.isOpen()) {
      calibrateUi.close();
    } else if (settingsUi) {
      settingsUi.toggle();
    }
  }
  padStartPrev = start;
}

/*
 * THE FLIGHT FRAME (main.js:12686 frameBody, with every dropped feature
   named where it was).
 */
function frameBody(nowWall) {
  /* Mid swap, or a panel up: swallow the elapsed time rather than handing
     it to the accumulator on the far side (main.js:12696), and keep the
     wall moving for the frame after (main.js:12681). */
  if (swapBusy || !map || !stateCurr) {
    prevWall = nowWall;
    if (calibrateUi && calibrateUi.isOpen()) {
      calibrateUi.frame();
    }
    return;
  }
  const uiOpen = settingsUi.isOpen() || calibrateUi.isOpen();
  if (uiOpen) {
    /* The wizard holds the sticks only while its screen is up: whatever
       took the screen, the wizard behind it is over (main.js:15115, the
       bug-97aa6ae3 rule). */
    if (input.calibration && !calibrateUi.isOpen()) {
      input.cancelCalibration();
      input.calResult = null;
    }
    input.flying = false;
    if (calibrateUi.isOpen()) {
      calibrateUi.frame();
    }
    settingsUi.frame();
    /* A sample taken while nothing runs has no RC slot to land in: keep
       the newest (main.js:12864). */
    if (landed && rcPending.length > 1) {
      rcPending.splice(0, rcPending.length - 1);
    }
    prevWall = nowWall;
    input.noteLanded(landed);
    return;
  }
  applyResizeIfDirty();
  const dt = Math.min(nowWall - prevWall, 100);
  prevWall = nowWall;
  crashJudge.beginFrame();
  emptyWorldReport(frameReport);

  /* Flight only, always: the poll ladder reads this flag
     (main.js:12761). */
  input.flying = true;
  /* On the timer's clock, read now (main.js:12765). */
  input.poll(performance.now());
  padResetTick();
  padUiTick();
  const samples = input.drain();
  for (const smp of samples) {
    rcPending.push(smp);
  }
  /* A sample taken while the integrator is not running has no RC slot to
     land in: keep the newest (main.js:12864), and keep the hard bound. */
  if (landed && rcPending.length > 1) {
    rcPending.splice(0, rcPending.length - 1);
  }
  if (rcPending.length > 1024) {
    rcPending.splice(0, rcPending.length - 256);
  }

  /*
   * THE TAKEOFF, parked (main.js:12898). No turtle and no infected: the
   * throttle is the only question, and a craft parked props down is the
   * pilot's R, not a latch. The RC frame grid rides the sim's own clock,
   * which froze with the integrator, so the re-pin is belt and braces
   * (main.js:12921).
   */
  if (landed) {
    const thr = samples.length ? samples[samples.length - 1].throttle : input.channels.throttle;
    if (liftThrottle(thr) > TAKEOFF_THROTTLE) {
      landed = false;
      takingOff = true;
      takeoffUntil = nowWall + TAKEOFF_WINDOW_MS;
      flownThisRun = true;
      adoptSimClock();
    }
  }

  if (!landed) {
    /* The module is the source of truth (main.js:12945): if JS time was
       left behind, snap the shell to step_index instead. */
    const moduleIdx = Math.round(readClock() * SIM_HZ);
    if (simStepIdx !== moduleIdx) {
      acc = 0;
      simStepIdx = moduleIdx;
      pinRcGrid();
      takingOff = false;
      sim.rest();
      stateCurr = readState();
      statePrev = stateCurr;
      landed = plantUpZ(stateCurr) < 0 ? false : true;
    } else {
      /* Realistic physics' pack, read twice a second where it runs down
         (main.js:12971). */
      if ((runReal & REAL_PACK) !== 0 && !packUnstepped && nowWall >= packPollAtMs
        && typeof sim.e.sim_bf_debug === 'function') {
        packPollAtMs = nowWall + PACK_POLL_MS;
        const used = sim.e.sim_bf_debug(74);
        if (!toldPackLow && used > REAL_PACK_LOW_AH) {
          toldPackLow = true;
        }
        if (Math.abs(used - packUsedAh) >= PACK_HOVER_STEP_AH) {
          packUsedAh = used;
          syncKeyHover();
        }
      }
      acc += dt;
      const steps = Math.floor(acc / MS_PER_STEP);
      acc -= steps * MS_PER_STEP;
      /* The steps below run on this pack, so the next frame's read of it
         is the module's own (main.js:12990). */
      if (steps > 0) {
        packUnstepped = false;
      }
      /* Resample the polled stick values onto a fixed RC frame grid
         (main.js:12998). The display runs at whatever rate it runs at;
         the radio does not. */
      const blockEndSim = (simStepIdx + steps) * MS_PER_STEP;
      const wallToSim = blockEndSim - nowWall;
      /* Take every sample whose moment has arrived; hold the last one
         (main.js:13014). A lost frame is simply one never emitted, and a
         stall is bridged straight across (main.js:13018). */
      const pickAt = (atMs) => {
        while (rcPending.length > 0 && rcPending[0].wallT + wallToSim <= atMs) {
          rcHeld = rcPending.shift();
        }
        const after = rcPending.length > 0 ? rcPending[0] : null;
        if (after !== null && after.prevWall !== undefined) {
          const span = after.wallT - after.prevWall;
          const from = after.prevWall + wallToSim;
          if (span > STALL_GAP_MS && atMs > from) {
            const u = (atMs - from) / span;
            return {
              roll: rcHeld.roll + (after.roll - rcHeld.roll) * u,
              pitch: rcHeld.pitch + (after.pitch - rcHeld.pitch) * u,
              yaw: rcHeld.yaw + (after.yaw - rcHeld.yaw) * u,
              throttle: rcHeld.throttle + (after.throttle - rcHeld.throttle) * u,
            };
          }
        }
        return rcHeld;
      };
      /* The perfect link path only: Lite has no radio link model
         (main.js:13039). One frame per slot, exact grid. */
      const framePeriod = 1000 / RC_HZ;
      while (rcNextMs < blockEndSim) {
        const held = pickAt(rcNextMs);
        /* Stamp the grid, never lastTs (main.js:13048). */
        const ts = rcNextMs / 1000;
        lastTs = ts;
        const inCode = sim.input(ts, held.roll, held.pitch, held.yaw, held.throttle);
        if (inCode !== SIM_OK) {
          adoptSimClock();
          break;
        }
        rcNextMs += framePeriod;
      }
      if (steps >= 1) {
        /*
         * THE STEP LOOP (main.js:13138, minus the launch stand, traffic,
         * balloons, dogfight and the trick detector, which arrives in
         * phase 3). Inbound closing is sampled BEFORE sim_step: ground
         * contact runs inside the 1 ms step.
         */
        let stNow = stateCurr;
        sampleGroundNormalFromState(stNow);
        sawGroundHit = false;
        const mayPerch = !takingOff;
        const bounces = crashCanBounce();
        for (let i = 0; i < steps; i += 1) {
          if (i === 0 || (i & 7) === 0 || plantUpZ(stNow) < 0.5) {
            sampleGroundNormalFromState(stNow);
          }
          const stBefore = stNow;
          raiseGroundFromState(stNow);
          /* The train, where it is at this step of the lap clock
             (main.js:13166). */
          pushWorldSolids(simTimeMs + i);
          sim.step(1);
          stNow = readStateStep(stBefore);
          const stepRep = readStepReport();
          if (i === steps - 2) {
            statePrev = stNow;
          }
          const groundHits = sim.e.sim_ground_contacts();
          if (groundHits > 0) {
            sawGroundHit = true;
          }
          /* The recogniser, fed every physics step (main.js:13187). The
             position and the heading go through frame.js's own conversion,
             so nothing new crosses the frame boundary here. */
          poseFromState(stNow, scorePos);
          simQuatToThree(stNow[7], stNow[8], stNow[9], stNow[10], scoreQuat);
          scoreQuat.premultiply(qSpawn);
          scoreFwd.set(0, 0, -1).applyQuaternion(scoreQuat);
          scoreUp.set(0, 1, 0).applyQuaternion(scoreQuat);
          trickDetector.step(
            0.001, stNow[11], stNow[12], stNow[13], stNow[8], stNow[9],
            Math.sqrt(stNow[4] * stNow[4] + stNow[5] * stNow[5] + stNow[6] * stNow[6]),
            scorePos.x, scorePos.y, scorePos.z,
            scoreFwd.x, scoreFwd.y, scoreFwd.z,
            scoreUp.x, scoreUp.y, scoreUp.z,
          );
          /* THE STEP, JUDGED AT ITS OWN ATTITUDE (main.js:13239). A crash
             no longer ends the loop: the crash step's outcome is replaced
             by the dull bounce here, and the frame flies on from it. */
          const crashed = crashJudge.step(stBefore, stNow, groundHits, stepRep, simTimeMs + i + 1, mayPerch);
          const knocked = !crashed && bounces && crashJudge.knock(stepRep, stNow);
          if (bounces && (crashed || knocked)) {
            stNow = applyDullBounce(crashed ? crashJudge.stepKind : 'solid', stBefore, stNow, stepRep, !crashed);
            if (i === steps - 2) {
              statePrev = stNow;
            }
          }
        }
        if (steps === 1) {
          statePrev = stateCurr;
        }
        stateCurr = stNow;
        /* The steps the module actually took: all of them
           (main.js:13265). */
        simTimeMs += steps * MS_PER_STEP;
        simStepIdx += steps;
      }

      /*
       * THE LANDING JUDGEMENT (main.js:13293). Ground is a plane in the
       * plant; perch freezes the integrator only when the hull is
       * upright, slow and in contact.
       */
      poseFromState(stateCurr, pProbe);
      simQuatToThree(stateCurr[7], stateCurr[8], stateCurr[9], stateCurr[10], qCollide);
      qCollide.premultiply(qSpawn);
      vHalfFrame = craftVerticalHalf(Math.sqrt(1 - craftUpY() * craftUpY()));
      const surf = map.height(pProbe.x, pProbe.z, pProbe.y - SURFACE_BIAS, pProbe.y);
      const clearance = pProbe.y - surf;
      const hits = sim.e.sim_ground_contacts();
      const upz = plantUpZ(stateCurr);
      const uClamp = upz > 1 ? 1 : upz < -1 ? -1 : upz;
      const tiltDeg = (Math.acos(uClamp) * 180) / Math.PI;
      const speed = plantSpeed(stateCurr);
      const rate = plantRateMag(stateCurr);
      lastDescent = -stateCurr[6];
      lastTiltDeg = tiltDeg;
      lastGroundHits = hits;
      msSinceGround = (hits > 0 || sawGroundHit) ? 0 : msSinceGround + steps * MS_PER_STEP;
      lastUpz = upz;
      speedNow = speed;
      if (takingOff) {
        /* A LEAVING TEST, not a height (main.js:13328). */
        if (hits === 0 && !sawGroundHit && clearance > vHalfFrame + simLenToWorld(0.05)) {
          takingOff = false;
        } else {
          const thrNow = samples.length ? samples[samples.length - 1].throttle : input.channels.throttle;
          /* TAKEOFF_RELEASE, not TAKEOFF_THROTTLE (main.js:13345). */
          if (liftThrottle(thrNow) <= TAKEOFF_RELEASE && hits > 0 && canPerch(tiltDeg, speed, rate)) {
            takingOff = false;
          }
        }
      }
      if (
        !takingOff
        && hits > 0
        && canPerch(tiltDeg, speed, rate)
      ) {
        sim.rest();
        landed = true;
        parkedOnStand = false;
        takingOff = false;
        adoptSimClock();
        /* Seated on whatever the plant is resting it on (main.js:13368). */
        groundY = supportY(surf);
        stateCurr = readState();
        statePrev = stateCurr;
        acc = 0;
      }
      /* The ground's hit is the judge's, at the step it happened
         (main.js:13401). Lite keeps the judge's own line: a hard hit
         bails the recogniser, a light one is a BUMP, and either is felt
         as the impact. */
      if (crashJudge.hit) {
        const closing = crashJudge.hitClosing;
        const hitSpeed = crashJudge.hitSpeed;
        if (crashJudge.hitHard) {
          trickDetector.reset();
        } else {
          /* NOT TAPPABLE: this is the ground (main.js:13457). */
          trickDetector.bump(undefined, false);
        }
        feelImpact(closing > hitSpeed ? closing : hitSpeed, 'ground');
      }
    }
  } else {
    /*
     * SITTING ON THE GROUND (main.js:13470). The integrator does NOT
     * step: a perch is rest. The lap clock DOES keep running.
     */
    acc += dt;
    const steps = Math.floor(acc / MS_PER_STEP);
    acc -= steps * MS_PER_STEP;
    simTimeMs += steps * MS_PER_STEP;
    /* THE TWO CLOCKS HAVE TO STAY LEVEL (main.js:13482): idle() advances
       the recogniser's clock and reads no motion at all. */
    trickDetector.idle(steps * MS_PER_STEP);
    adoptSimClock();
    statePrev = stateCurr;
  }

  /* After this frame's landing judgement (main.js:13501). */
  input.noteLanded(landed);

  /*
   * RENDER: interpolate the two most recent physics states
   * (main.js:13503). The sim flies about its own origin; the spawn
   * placement is a render side offset and rotation.
   */
  const a = Math.max(0, Math.min(1, acc));
  simPosToThree(statePrev[1], statePrev[2], statePrev[3] + SPAWN_ALT, pPrev);
  simPosToThree(stateCurr[1], stateCurr[2], stateCurr[3] + SPAWN_ALT, pCurr);
  pCurr.lerpVectors(pPrev, pCurr, a);
  simQuatToThree(statePrev[7], statePrev[8], statePrev[9], statePrev[10], qPrev);
  simQuatToThree(stateCurr[7], stateCurr[8], stateCurr[9], stateCurr[10], qCurr);
  qPrev.slerp(qCurr, a);
  pCurr.applyQuaternion(qSpawn);
  pCurr.x += startX;
  pCurr.z += startZ;
  pCurr.y += startY;
  qPrev.premultiply(qSpawn);
  if (landed) {
    /* Seat the render on the resolved ground so a landing looks like a
       landing (main.js:13520). Render only. */
    const padPitch = parkedPitch();
    pCurr.y = groundY + restW() * Math.cos(padPitch);
    if (padPitch) {
      qPad.setFromAxisAngle(AXIS_X, -padPitch);
      qPrev.multiply(qPad);
    }
  }
  shell.quad.position.copy(pCurr);
  shell.quad.quaternion.copy(qPrev);

  /* What the solid world did this frame (main.js:13556). The judge's
     flags become the HUD's hint and the recogniser's bump; the count and
     the score saving Lite does not carry. */
  speedNow = plantSpeed(stateCurr);
  const rep = foldWorldReport(frameReport, readWorldReport());
  if (crashJudge.crash) {
    crashedHint = true;
  }
  /* THE RECOGNISER IS TOLD ON CONTACT, not on impulse (main.js:13641). */
  const frameTouched = rep[0] > 0;
  if (frameTouched && simTimeMs - trickTouchAtSimMs >= BOUNCE_COOLDOWN_MS) {
    trickTouchAtSimMs = simTimeMs;
    trickDetector.bump(rep[1]);
  }
  /* One cue per frame at the hardest impulse the pass applied
     (main.js:13656). */
  if (rep[2] > 0) {
    feelImpact(rep[2], 'solid');
  }

  /* The motors, for the audio and the shake (main.js:14749): magnitudes,
     because a rotor turning backwards still sings. */
  const motorsTurning = !landed;
  audioRpm[0] = motorsTurning ? Math.abs(stateCurr[14]) : 0;
  audioRpm[1] = motorsTurning ? Math.abs(stateCurr[15]) : 0;
  audioRpm[2] = motorsTurning ? Math.abs(stateCurr[16]) : 0;
  audioRpm[3] = motorsTurning ? Math.abs(stateCurr[17]) : 0;
  audio.update(audioRpm, motorsTurning ? speedNow : 0);

  /*
   * THE FPV CAMERA (main.js:13948 to 14019, minus the prop spin the
   * hidden craft does not need and the lens shake, which arrives with the
   * audio pass). The lens sits forward AND up of the centre of gravity,
   * camUp is the craft's own up so the offset rolls with it, and the lens
   * never sits under the terrain it looks into.
   */
  qTilt.setFromAxisAngle(AXIS_X, cameraTiltRad(camTilt));
  camFwd.set(0, 0, -1).applyQuaternion(qPrev);
  camUp.set(0, 1, 0).applyQuaternion(qPrev);
  fpvPos.copy(pCurr)
    .addScaledVector(camFwd, simLenToWorld(CAMERA_MOUNT_FORWARD))
    .addScaledVector(camUp, simLenToWorld(CAMERA_MOUNT_UP));
  let floorRaise = 0;
  {
    const camFloor = map.height(fpvPos.x, fpvPos.z, fpvPos.y - SURFACE_BIAS, fpvPos.y)
      + fpvLensClear(camFwd.y, camUp.y);
    if (fpvPos.y < camFloor) {
      floorRaise = camFloor - fpvPos.y;
      fpvPos.y = camFloor;
    }
  }
  const parked = landed;
  if (parked) {
    parkedLift += (simLenToWorld(PARKED_LIFT) - parkedLift) * Math.min(1, dt * 0.006);
    parkedFloorRaise = floorRaise;
    liftFloorY = null;
  } else {
    if (liftFloorY === null) {
      /* THE PAD'S HOLD IS CARRIED TOO (main.js:13990). */
      liftFloorY = fpvPos.y + parkedLift;
      if (parkedViewY !== null && parkedViewY > liftFloorY
        && parkedViewY - liftFloorY <= FPV_NEAR_CLEAR + simLenToWorld(PARKED_LIFT)) {
        liftFloorY = parkedViewY;
      }
      parkedLift += parkedFloorRaise;
      parkedFloorRaise = 0;
      liftAnchorX = pCurr.x;
      liftAnchorZ = pCurr.z;
    }
    const travel = Math.hypot(pCurr.x - liftAnchorX, pCurr.z - liftAnchorZ);
    const hold = liftFloorY - fpvPos.y - LIFT_TRAVEL_BLEED * travel;
    parkedLift = Math.min(parkedLift, hold > 0 ? hold : 0);
  }
  if (parkedLift > 0.001) {
    fpvPos.y += parkedLift;
  }
  parkedViewY = parked ? fpvPos.y : null;
  /* Vibration, so the buzz the flight controller is fighting is
     something the pilot can see (main.js:14022). Driven by the motors'
     own speed, plus whatever the last contact threw the airframe by:
     render only. */
  const rpmMean = (Math.abs(stateCurr[14]) + Math.abs(stateCurr[15])
    + Math.abs(stateCurr[16]) + Math.abs(stateCurr[17])) * 0.25;
  const shake = lensShake.update(dt, rpmMean / FULL_RPM);
  decayImpactKick(dt);
  qShake.setFromEuler(shakeEuler.set(
    shake.x + impactKick.x,
    shake.y + impactKick.y,
    shake.z + impactKick.z,
    'XYZ',
  ));
  fpvQuat.copy(qPrev).multiply(qTilt).multiply(qShake);
  camera.position.copy(fpvPos);
  camera.quaternion.copy(fpvQuat);
  setCameraNear(fpvNear(camera.position));

  /* How near the craft is to something solid, once a frame
     (main.js:14797). */
  if (map.colliders) {
    const q = shell.quad.position;
    trickDetector.near(map.colliders.gapAt(q.x, q.y, q.z, Math.min(WALL_NEAR_M, simLenToWorld(WALL_NEAR_M))));
  }

  /* The pilot's fisheye, on their own lens only: a uniform, set only when
     one of its inputs moved (main.js:14630). */
  setFisheye(map.post, liteSettings.fisheye, camera.fov, camera.aspect);

  /* The town's animated parts are a function of the lap clock, which is
     the plant's step count while flying (maps/README.md, main.js:14403).
     The mover the plant saw at simTimeMs + i is the one drawn at
     simTimeMs. */
  map.updateAnim(simTimeMs);
  map.updateShadowFocus(camera.position);
  if (statsOn) {
    shell.renderer.info.reset();
  }
  map.post.render();
  if (statsOn) {
    const info = shell.renderer.info.render;
    frameStats.calls = info.calls;
    frameStats.tris = info.triangles;
  }
}

/* The HUD: one corner line, updated five times a second, not a layout
   every frame (PLAN.md item 8). The trick line rides above it and fades
   on its own clock. */
let hudAt = 0;
/* P toggles the draw cost line: draw calls and triangles summed over every
   pass of the frame (autoReset off while on, as main.js:15624 does), and
   the frame interval averaged between HUD paints. */
let statsOn = false;
const frameStats = { calls: 0, tris: 0, frames: 0, sinceMs: 0 };
function hudFrame(nowWall) {
  frameStats.frames += 1;
  if (trickLine && nowWall > trickLine.untilMs) {
    trickLine = null;
  }
  if (nowWall - hudAt < 200) {
    return;
  }
  const lines = [];
  if (statsOn) {
    shell.renderer.info.autoReset = false;
    const ms = frameStats.frames ? (nowWall - frameStats.sinceMs) / frameStats.frames : 0;
    const view = liteSettings.viewDistance ? `${liteSettings.viewDistance} m` : 'auto';
    lines.push(`${frameStats.calls} calls  ${(frameStats.tris / 1000).toFixed(0)}k tris  ${ms.toFixed(1)} ms  view ${view}`);
  } else {
    shell.renderer.info.autoReset = true;
  }
  frameStats.frames = 0;
  frameStats.sinceMs = nowWall;
  hudAt = nowWall;
  if (trickLine) {
    lines.push(trickLine.text);
  }
  if (stateCurr) {
    const volts = stateCurr.length > 18 ? stateCurr[18] : 0;
    lines.push(`${(speedNow * 3.6).toFixed(0)} km/h  ${volts.toFixed(2)} V`);
  }
  if (crashedHint && !landed) {
    lines.push('crashed. R to reset.');
  } else if (toldPackLow) {
    lines.push('pack getting low. R for a fresh one.');
  }
  hud.textContent = lines.join('\n');
  /* The notice, its own line, one at a time. */
  const on = noticeLine && nowWall < noticeLine.untilMs;
  noticeEl.hidden = !on;
  if (on) {
    noticeEl.textContent = noticeLine.text;
  }
}

/* The frame fault boundary (main.js:12662): a thrown frame says so and
   keeps wall time moving, so the frame after a reset does not step the
   physics by however long the pilot spent reading it. */
let frameFault = null;
function runFrame(nowWall) {
  try {
    frameBody(nowWall);
    hudFrame(nowWall);
  } catch (e) {
    if (!frameFault) {
      frameFault = e;
      console.error('frame fault', e);
      hud.textContent = `The simulator hit a fault and stopped flying.\nPress R to reset.\n${e && e.message ? e.message : e}`;
    }
    prevWall = nowWall;
  }
}

/* Resize (main.js:1306, minus the film pin and the auto scale): the
   canvas's own size, the pixel ratio re-read for the preset and scale the
   settings hold, and the town's post targets reallocated. */
let resizeDirty = true;
function applyResizeIfDirty() {
  if (!resizeDirty || !map) {
    return;
  }
  resizeDirty = false;
  const d = shell.resize();
  applyRenderScaleLite();
  camera.fov = fpvFov(liteSettings.cameraFov, camera.aspect);
  camera.updateProjectionMatrix();
  if (map.post && map.post.setSize) {
    map.post.setSize(d.w, d.h);
  }
}

let sim = null;

async function boot() {
  const canvas = document.getElementById('view');
  /* The stock 5 inch, the opaque context (main.js:788). */
  shell = buildShell(canvas, { airframe: '5inch', opaque: true });
  camera = shell.camera;
  camTilt = clampCameraAngle(liteSettings.cameraAngle);
  camera.fov = fpvFov(liteSettings.cameraFov, camera.aspect);
  camera.updateProjectionMatrix();
  /* World scale 1 and the 5 inch's own collision frame
     (main.js:9528 seatWorldScale, at the stock numbers). */
  setWorldScale(1);
  const dims = airframeById('5inch').dims;
  setCraftAirframe(dims);
  seatRestHeight(dims);

  /* The sticks, before the reset that clears them. */
  input = new InputManager();
  wireInput();
  input.startPolling(2);
  input.flying = true;
  /* The stick mode the settings hold (main.js:applySettings's radio
     branch). */
  input.setStickMode(normaliseStickMode(liteSettings.stickMode));

  /* THE PANELS (phase 4): the settings overlay and the wizard screen over
     it. Both plain DOM, appended here, hidden until asked for. */
  calibrateUi = createCalibrateScreen({
    input,
    onDone: (result) => {
      if (result === 'saved') {
        noticeLine = { text: 'Stick mapping saved.', untilMs: performance.now() + 2800 };
      } else if (result === 'saved-unstored') {
        noticeLine = { text: 'Mapping live, gone on reload.', untilMs: performance.now() + 5200 };
      }
    },
  });
  settingsUi = createSettingsPanel({
    onApply: applyLiteSettings,
    onCalibrate: () => {
      /* Stick help's door is a round trip (main.js:11571). No radio: say
         so, and never hang. */
      const opened = calibrateUi.open() || calibrateUi.openCheck();
      if (!opened) {
        noticeLine = { text: 'No radio to calibrate. Plug one in and reload.', untilMs: performance.now() + 5000 };
      }
    },
    channels: () => input.channels,
  });
  /* The panel's object is the live one: it writes there before onApply,
     so Lite must read the same object or every change waits for a
     reload. */
  liteSettings = settingsUi.settings;
  document.body.append(calibrateUi.root, settingsUi.root);

  say('loading the physics...');
  sim = await loadSim(await (await fetch(WASM_URL)).arrayBuffer());
  /* The module has to carry everything the flight touches
     (main.js:1422). */
  for (const name of ['sim_deflect', 'sim_contact', 'sim_set_ground', 'sim_set_crashflip', 'sim_set_pose', 'sim_ground_contacts', 'sim_set_realism', 'sim_set_flight_style', 'sim_set_air', 'sim_world_support', 'sim_world_report', 'sim_world_box_z']) {
    if (typeof sim.e[name] !== 'function') {
      throw new Error(`sim.wasm does not export ${name}`);
    }
  }

  say('composing the controller...');
  /* The one tune the 5 inch has (PLAN.md item 1): the diff, the pilot's
     rates, the pilot's PID adjustment, joined by composeConfig
     (main.js:1513). */
  tuneText = new TextDecoder().decode(await (await fetch(TUNE_URL)).arrayBuffer());
  ratesText = ratesDiff(liteSettings.rates);
  pidsText = pidsDiffFor(normalisePids(liteSettings.pids), configId);
  configText = composeConfig(tuneText, liteSettings.rates, RATES_KEEP, pidsText);
  if (sim.init(configText) !== SIM_OK) {
    throw new Error('sim_init failed on betaflight-default.diff');
  }
  publishPids();

  /* The stock 5 inch boot (PLAN.md item 1, main.js:6058 area): realistic
     physics on, freestyle unscored so the pack drains, the flight feel
     the settings hold (the tune defaults pilots sent at boot,
     TUNE_DEFAULTS in src/share/tune.js), and no gravity call, because
     realistic physics flies one real g and 1.0 is what the module starts
     holding (gravityScaleFor, ui.js:1079). */
  runVoltage = liteSettings.packVoltage;
  if (sim.e.sim_set_flight_style(0) !== SIM_OK) {
    throw new Error('sim_set_flight_style refused');
  }
  sim.e.sim_set_realism(REAL_ALL);
  runReal = REAL_ALL;
  if (pushTune('sim_set_air', airScaleFor(liteSettings.airGrip))) {
    runAirScale = airScaleFor(liteSettings.airGrip);
  }
  if (pushTune('sim_set_motor_kv', kvScaleFor(liteSettings.motorKv))) {
    runKvScale = kvScaleFor(liteSettings.motorKv);
  }

  /* Angle mode off, acro (PLAN.md item 1). */
  sim.setAngleMode(false);

  /* The lens and the mix the settings hold. */
  camTilt = clampCameraAngle(liteSettings.cameraAngle);
  audio.setLevel(liteSettings.volume / 10);
  audio.setMix({ motors: liteSettings.mixMotors, wind: liteSettings.mixWind });

  installAerialFog();
  say('building the town...');
  map = await buildMap(shell, (f) => say(`building the town... ${Math.round(f * 100)}%`), { quality: 'low' });
  applyViewDistance();
  applyVignette();
  applyLook(map.scene, shell.quad);
  applyPixelRatio(shell, 'low', 1);
  /* FPV hides the aircraft (PLAN.md item 2). */
  shell.quad.visible = false;

  /* The boot order is main.js's: the map's solids go to the plant first,
     then the spawn, then the reset that seats the craft on it
     (main.js:12247). The recogniser's obstacle field is rebuilt after
     the map, as main.js does at boot (main.js:4128). */
  uploadPlantWorld();
  adoptSpawn();
  rebuildObstacles();
  reset();
  applyRenderScaleLite();

  /* The wizard opens itself on first boot with a pad in and no stick map
     stored (PLAN.md item 10). A browser that will not say returns false
     and the page flies the guessed map, as the full sim does. */
  try {
    if (input.firstGamepad() && !localStorage.getItem('webfpv_stick_map_v1')) {
      calibrateUi.open();
    }
  } catch {
    /* No localStorage to ask. */
  }

  loading.hidden = true;
  hud.textContent = '';

  window.addEventListener('resize', () => {
    resizeDirty = true;
  });

  function frame(nowWall) {
    requestAnimationFrame(frame);
    runFrame(nowWall);
  }
  requestAnimationFrame(frame);
}

boot().catch(fail);
