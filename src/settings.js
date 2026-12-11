/*
 * settings.js: the Lite settings overlay. One plain HTML panel over the
 * flight: graphics, rates with the curve graph, the Betaflight master
 * sliders with the air grip and motor power, the pack, the radio and the
 * audio. Native input and select elements, persisted under its own key
 * (PLAN.md item 10). Lite owns applying what the pilot changes; this file
 * owns the panel, the persistence and the two upstream panels the plan
 * mounts inside it.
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

import { mountRatesPanel } from '../upstream/src/ui/ratespanel.js';
import { mountPidsPanel } from '../upstream/src/ui/pidspanel.js';
import { normaliseRates } from '../upstream/configs/rates.js';
import { normalisePids, SLIDERS, SLIDER_KEYS } from '../upstream/configs/pids.js';
import { STICK_MODES, DEFAULT_STICK_MODE } from '../upstream/src/input/stickmode.js';
import { TUNE_DEFAULTS } from '../upstream/src/share/tune.js';

const STORE_KEY = 'fslite.settings.v1';
/* Keys of VIGNETTE_CURVES in lite.js; lite.js imports this file, so the
   list lives here rather than importing back. */
const VIGNETTE_CURVE_IDS = ['soft', 'lens', 'heavy', 'goggles'];

/* The stock 5 inch, the same numbers the full sim boots with
   (PLAN.md item 1). The tune defaults are what pilots sent
   (TUNE_DEFAULTS in src/share/tune.js). */
export const LITE_DEFAULTS = Object.freeze({
  quality: 'low',
  renderScale: 100,
  cameraFov: 85,
  cameraAngle: 30,
  fisheye: 0,
  /* Metres the town is drawn to, fog included; 0 is the quality's own
     (50, 58 or 70 m, src/render/quality.js). */
  viewDistance: 0,
  /* Distance colour fade and height haze (installAerialFog in lite.js). */
  atmosphere: true,
  /* The grade pass's vignette in percent; 15 is the town's own 0.15
     (src/maps/city/vendored/core/post.js). */
  vignette: 15,
  /* soft (the town's own), lens, heavy or goggles: VIGNETTE_CURVES in
     lite.js. */
  vignetteCurve: 'soft',
  rates: normaliseRates({}),
  pids: {},
  airGrip: TUNE_DEFAULTS['5inch'].airGrip,
  motorKv: TUNE_DEFAULTS['5inch'].motorKv,
  packVoltage: 4.2,
  stickMode: DEFAULT_STICK_MODE,
  volume: 5,
  mixMotors: 0.5,
  mixWind: 0.5,
});

function clamp(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(lo, Math.min(hi, n));
}

/* A stored blob from an older or hand edited browser is clamped onto what
   the panel and the module take, the same contract normaliseRates and
   normalisePids give the full sim. */
export function loadSettings() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  } catch {
    raw = null;
  }
  const s = raw && typeof raw === 'object' ? raw : {};
  const out = {
    quality: ['low', 'medium', 'high'].includes(s.quality) ? s.quality : LITE_DEFAULTS.quality,
    renderScale: clamp(s.renderScale, 50, 100, LITE_DEFAULTS.renderScale),
    cameraFov: clamp(s.cameraFov, 60, 120, LITE_DEFAULTS.cameraFov),
    cameraAngle: clamp(s.cameraAngle, 0, 70, LITE_DEFAULTS.cameraAngle),
    fisheye: clamp(s.fisheye, 0, 95, LITE_DEFAULTS.fisheye),
    viewDistance: clamp(s.viewDistance, 0, 400, LITE_DEFAULTS.viewDistance),
    vignette: clamp(s.vignette, 0, 100, LITE_DEFAULTS.vignette),
    vignetteCurve: VIGNETTE_CURVE_IDS.includes(s.vignetteCurve) ? s.vignetteCurve : LITE_DEFAULTS.vignetteCurve,
    atmosphere: typeof s.atmosphere === 'boolean' ? s.atmosphere : LITE_DEFAULTS.atmosphere,
    rates: normaliseRates(s.rates),
    pids: normalisePids(s.pids),
    airGrip: clamp(s.airGrip, 50, 175, LITE_DEFAULTS.airGrip),
    motorKv: clamp(s.motorKv, 50, 150, LITE_DEFAULTS.motorKv),
    packVoltage: clamp(s.packVoltage, 3.3, 4.2, LITE_DEFAULTS.packVoltage),
    stickMode: STICK_MODES.includes(s.stickMode) ? s.stickMode : LITE_DEFAULTS.stickMode,
    volume: clamp(s.volume, 0, 10, LITE_DEFAULTS.volume),
    mixMotors: clamp(s.mixMotors, 0, 1, LITE_DEFAULTS.mixMotors),
    mixWind: clamp(s.mixWind, 0, 1, LITE_DEFAULTS.mixWind),
  };
  return out;
}

function saveSettings(s) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
    return true;
  } catch {
    /* A browser out of quota or in private mode keeps the settings live
       for this visit and says so (input.js saveMap's rule). */
    return false;
  }
}

function row(label, input, unit) {
  const wrap = document.createElement('label');
  wrap.className = 'fsl-row';
  const name = document.createElement('span');
  name.className = 'fsl-row-name';
  name.textContent = label;
  const out = document.createElement('span');
  out.className = 'fsl-row-val';
  const paint = () => {
    out.textContent = typeof unit === 'function' ? unit(input.value) : `${input.value}${unit || ''}`;
  };
  input.addEventListener('input', paint);
  paint();
  wrap.append(name, input, out);
  return wrap;
}

function section(title) {
  const box = document.createElement('div');
  box.className = 'fsl-section';
  const head = document.createElement('h2');
  head.textContent = title;
  box.append(head);
  return box;
}

/*
 * THE PANEL. onApply(name) fires after every change, with the name of the
 * thing that moved; Lite owns what each name does. onCalibrate opens the
 * wizard screen. paintPids(live, caption) repaints the PID readback the
 * module was asked for.
 */
export function createSettingsPanel({ onApply, onCalibrate, channels }) {
  const settings = loadSettings();
  const root = document.createElement('div');
  root.id = 'settings';
  root.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'fsl-panel';
  root.append(panel);
  const head = document.createElement('div');
  head.className = 'fsl-head';
  const title = document.createElement('h1');
  title.textContent = 'Freestyle Lite settings';
  const close = document.createElement('button');
  close.className = 'fsl-btn';
  close.textContent = 'Close (Esc)';
  head.append(title, close);
  panel.append(head);

  const persist = () => {
    const stored = saveSettings(settings);
    if (!stored) {
      sayStored(root);
    }
  };

  /* GRAPHICS. Quality rebuilds the map; the rest are cheap. */
  {
    const box = section('Graphics');
    const q = document.createElement('select');
    for (const id of ['low', 'medium', 'high']) {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = id;
      q.append(o);
    }
    q.value = settings.quality;
    q.addEventListener('change', () => {
      settings.quality = q.value;
      persist();
      onApply('quality');
    });
    box.append(row('Quality', q));
    const rs = document.createElement('input');
    rs.type = 'range';
    rs.min = '50';
    rs.max = '100';
    rs.step = '5';
    rs.value = settings.renderScale;
    rs.addEventListener('change', () => {
      settings.renderScale = Number(rs.value);
      persist();
      onApply('renderScale');
    });
    box.append(row('Render scale', rs, '%'));
    const fov = document.createElement('input');
    fov.type = 'range';
    fov.min = '60';
    fov.max = '120';
    fov.step = '1';
    fov.value = settings.cameraFov;
    fov.addEventListener('change', () => {
      settings.cameraFov = Number(fov.value);
      persist();
      onApply('fov');
    });
    box.append(row('Camera FOV', fov, '\u00b0'));
    const tilt = document.createElement('input');
    tilt.type = 'range';
    tilt.min = '0';
    tilt.max = '70';
    tilt.step = '1';
    tilt.value = settings.cameraAngle;
    tilt.addEventListener('change', () => {
      settings.cameraAngle = Number(tilt.value);
      persist();
      onApply('uptilt');
    });
    box.append(row('Camera uptilt', tilt, '\u00b0'));
    const fish = document.createElement('input');
    fish.type = 'range';
    fish.min = '0';
    fish.max = '95';
    fish.step = '5';
    fish.value = settings.fisheye;
    fish.addEventListener('change', () => {
      settings.fisheye = Number(fish.value);
      persist();
      onApply('fisheye');
    });
    box.append(row('Fisheye', fish, '%'));
    const view = document.createElement('input');
    view.type = 'range';
    view.min = '0';
    view.max = '400';
    view.step = '10';
    view.value = settings.viewDistance;
    view.addEventListener('change', () => {
      settings.viewDistance = Number(view.value);
      persist();
      onApply('viewDistance');
    });
    box.append(row('View distance', view, (v) => (Number(v) ? `${v} m` : 'auto')));
    const atmo = document.createElement('input');
    atmo.type = 'checkbox';
    atmo.checked = settings.atmosphere;
    atmo.addEventListener('change', () => {
      settings.atmosphere = atmo.checked;
      persist();
      onApply('atmosphere');
    });
    box.append(row('Atmosphere', atmo, () => (atmo.checked ? 'on' : 'off')));
    const vig = document.createElement('input');
    vig.type = 'range';
    vig.min = '0';
    vig.max = '100';
    vig.step = '1';
    vig.value = settings.vignette;
    vig.addEventListener('input', () => {
      settings.vignette = Number(vig.value);
      onApply('vignette');
    });
    vig.addEventListener('change', persist);
    box.append(row('Vignette', vig, '%'));
    const curve = document.createElement('select');
    for (const id of VIGNETTE_CURVE_IDS) {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = id;
      curve.append(o);
    }
    curve.value = settings.vignetteCurve;
    curve.addEventListener('change', () => {
      settings.vignetteCurve = curve.value;
      persist();
      onApply('vignetteCurve');
    });
    box.append(row('Vignette curve', curve, () => ''));
    panel.append(box);
  }

  /* RATES, with the curve graph (PLAN.md item 10). */
  const ratesPanel = mountRatesPanel();
  {
    const box = section('Rates');
    box.append(ratesPanel.root);
    const axes = [
      ['roll', 'Roll'], ['pitch', 'Pitch'], ['yaw', 'Yaw'],
    ];
    for (const [axis, label] of axes) {
      const g = document.createElement('div');
      g.className = 'fsl-axis';
      g.append(Object.assign(document.createElement('h3'), { textContent: label }));
      const fields = [
        ['rcRate', 'Centre rate', 0, 200, 1],
        ['srate', 'Max rate', 10, 2000, 5],
        ['expo', 'Expo', -1, 1, 0.01],
      ];
      for (const [f, lab, min, max, step] of fields) {
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = settings.rates[axis][f];
        input.addEventListener('change', () => {
          settings.rates[axis][f] = Number(input.value);
          settings.rates = normaliseRates(settings.rates);
          persist();
          ratesPanel.paint(settings.rates, null, '5inch', settings.motorKv, true);
          onApply('rates');
        });
        g.append(row(`${lab} (${axis})`, input));
      }
      box.append(g);
    }
    const fields = [
      ['thrMid', 'Throttle mid', 0, 1, 0.01],
      ['thrExpo', 'Throttle expo', 0, 1, 0.01],
      ['throttleCap', 'Throttle cap %', 25, 100, 1],
    ];
    for (const [f, lab, min, max, step] of fields) {
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = settings.rates[f];
      input.addEventListener('change', () => {
        settings.rates[f] = Number(input.value);
        settings.rates = normaliseRates(settings.rates);
        persist();
        ratesPanel.paint(settings.rates, null, '5inch', settings.motorKv, true);
        onApply('rates');
      });
      box.append(row(lab, input));
    }
    panel.append(box);
  }

  /* TUNING: the master sliders, air grip, motor power, the pack. */
  const pidsPanel = mountPidsPanel();
  {
    const box = section('Tuning');
    box.append(pidsPanel.root);
    for (const k of SLIDER_KEYS) {
      const spec = SLIDERS[k];
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(spec.cliMin);
      input.max = String(spec.cliMax);
      input.step = '1';
      input.value = settings.pids['betaflight-default'] && settings.pids['betaflight-default'].sliders[k] != null
        ? settings.pids['betaflight-default'].sliders[k]
        : 100;
      input.dataset.key = k;
      input.addEventListener('change', () => {
        const e = settings.pids['betaflight-default'] || { sliders: {} };
        e.sliders = e.sliders || {};
        e.sliders[k] = Number(input.value);
        settings.pids = normalisePids({ 'betaflight-default': e });
        persist();
        onApply('pids');
      });
      box.append(row(spec.label, input, '%'));
    }
    const air = document.createElement('input');
    air.type = 'range';
    air.min = '50';
    air.max = '175';
    air.step = '5';
    air.value = settings.airGrip;
    air.addEventListener('change', () => {
      settings.airGrip = Number(air.value);
      persist();
      onApply('air');
    });
    box.append(row('Air grip', air, '%'));
    const kv = document.createElement('input');
    kv.type = 'range';
    kv.min = '50';
    kv.max = '150';
    kv.step = '5';
    kv.value = settings.motorKv;
    kv.addEventListener('change', () => {
      settings.motorKv = Number(kv.value);
      persist();
      onApply('kv');
    });
    box.append(row('Motor power', kv, '%'));
    const pack = document.createElement('input');
    pack.type = 'range';
    pack.min = '3.3';
    pack.max = '4.2';
    pack.step = '0.05';
    pack.value = settings.packVoltage;
    pack.addEventListener('change', () => {
      settings.packVoltage = Number(pack.value);
      persist();
      onApply('pack');
    });
    box.append(row('Pack charge per cell', pack, ' V'));
    panel.append(box);
  }

  /* RADIO. */
  {
    const box = section('Radio');
    const mode = document.createElement('select');
    for (const m of STICK_MODES) {
      const o = document.createElement('option');
      o.value = String(m);
      o.textContent = `Mode ${m}`;
      mode.append(o);
    }
    mode.value = String(settings.stickMode);
    mode.addEventListener('change', () => {
      settings.stickMode = Number(mode.value);
      persist();
      onApply('stickMode');
    });
    box.append(row('Stick mode', mode));
    const cal = document.createElement('button');
    cal.className = 'fsl-btn';
    cal.textContent = 'Calibrate sticks';
    cal.addEventListener('click', () => {
      root.hidden = true;
      onCalibrate();
    });
    box.append(cal);
    panel.append(box);
  }

  /* AUDIO. Music has no control; it is never started (PLAN.md item 10). */
  {
    const box = section('Audio');
    const vol = document.createElement('input');
    vol.type = 'range';
    vol.min = '0';
    vol.max = '10';
    vol.step = '1';
    vol.value = settings.volume;
    vol.addEventListener('change', () => {
      settings.volume = Number(vol.value);
      persist();
      onApply('volume');
    });
    box.append(row('Volume', vol));
    const motors = document.createElement('input');
    motors.type = 'range';
    motors.min = '0';
    motors.max = '1';
    motors.step = '0.05';
    motors.value = settings.mixMotors;
    motors.addEventListener('change', () => {
      settings.mixMotors = Number(motors.value);
      persist();
      onApply('mix');
    });
    box.append(row('Motors', motors));
    const wind = document.createElement('input');
    wind.type = 'range';
    wind.min = '0';
    wind.max = '1';
    wind.step = '0.05';
    wind.value = settings.mixWind;
    wind.addEventListener('change', () => {
      settings.mixWind = Number(wind.value);
      persist();
      onApply('mix');
    });
    box.append(row('Wind', wind));
    panel.append(box);
  }

  close.addEventListener('click', () => {
    root.hidden = true;
    onApply('closed');
  });

  let openNow = false;
  function open() {
    openNow = true;
    root.hidden = false;
    ratesPanel.paint(settings.rates, null, '5inch', settings.motorKv, true);
  }
  function closePanel() {
    openNow = false;
    root.hidden = true;
  }
  function toggle() {
    if (openNow) {
      closePanel();
    } else {
      open();
    }
  }

  return {
    root,
    settings,
    open,
    close: closePanel,
    toggle,
    isOpen: () => openNow,
    /* While the panel is up, the graph follows the sticks' own channels
       (main.js's paintStick, called from the frame loop while its screen
       is up). */
    frame() {
      if (openNow && channels) {
        const c = channels();
        ratesPanel.paintStick({
          roll: Math.abs(c.roll),
          pitch: Math.abs(c.pitch),
          yaw: Math.abs(c.yaw),
        });
      }
    },
    /* Called by Lite after every successful sim_init. */
    paintPids(live, caption) {
      if (openNow) {
        pidsPanel.paint(live, caption);
      }
    },
    repaintPids(live, caption) {
      pidsPanel.paint(live, caption);
    },
  };
}

function sayStored(root) {
  let note = root.querySelector('.fsl-stored-note');
  if (!note) {
    note = document.createElement('div');
    note.className = 'fsl-stored-note';
    root.append(note);
  }
  note.textContent = 'Settings live for this visit: the browser would not keep them.';
}
