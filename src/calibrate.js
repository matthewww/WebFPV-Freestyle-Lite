/*
 * calibrate.js: the stick calibration screen. The wizard's logic, titles,
 * prompts and hints live in InputManager (upstream src/input/input.js,
 * startCalibration :3932 through calibrationView :4401); the fork adds
 * only a thin screen over it: this file renders calibrationView() each
 * frame and wires the buttons the way main.js wires the actions
 * (main.js:11571 to 11632). The wizard zeroes the sticks while it runs,
 * so it is cancelled whenever the screen closes (the bug-97aa6ae3 rule,
 * main.js:14790); Lite holds that rule in its frame loop.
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

const CHANNEL_LABELS = [
  ['roll', 'Roll'],
  ['pitch', 'Pitch'],
  ['yaw', 'Yaw'],
  ['throttle', 'Throttle'],
];

export function createCalibrateScreen({ input, onDone }) {
  const root = document.createElement('div');
  root.id = 'calibrate';
  root.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'fsl-panel';
  root.append(panel);

  const title = document.createElement('h1');
  const prompt = document.createElement('p');
  prompt.className = 'fsl-cal-prompt';
  const hint = document.createElement('p');
  hint.className = 'fsl-cal-hint';
  const step = document.createElement('p');
  step.className = 'fsl-cal-step';
  panel.append(title, prompt, hint, step);

  /* Every raw axis this radio has, always, and it is the honest part of
     this screen (main.js and calibrationView's own note): a bar per axis
     with its rest marked and its range seen so far. */
  const axisStrip = document.createElement('div');
  axisStrip.className = 'fsl-cal-axes';
  const axisRows = [];
  panel.append(axisStrip);

  /* The four mapped channels, one bar each. */
  const chWrap = document.createElement('div');
  chWrap.className = 'fsl-cal-channels';
  const chRows = new Map();
  for (const [ch, label] of CHANNEL_LABELS) {
    const row = document.createElement('div');
    row.className = 'fsl-cal-ch';
    const name = document.createElement('span');
    name.textContent = label;
    const bar = document.createElement('div');
    bar.className = 'fsl-cal-bar';
    const fill = document.createElement('div');
    fill.className = 'fsl-cal-fill';
    bar.append(fill);
    const val = document.createElement('span');
    val.className = 'fsl-cal-val';
    row.append(name, bar, val);
    chWrap.append(row);
    chRows.set(ch, { fill, val });
  }
  panel.append(chWrap);

  const buttons = document.createElement('div');
  buttons.className = 'fsl-cal-actions';
  panel.append(buttons);

  const mk = (text, fn) => {
    const b = document.createElement('button');
    b.className = 'fsl-btn';
    b.textContent = text;
    b.addEventListener('click', fn);
    buttons.append(b);
    return b;
  };
  const cancelBtn = mk('Cancel (Esc)', () => {
    close('cancelled');
  });
  const skipBtn = mk('Skip this switch', () => {
    input.skipCalibrationSelect();
  });
  const reverseBtn = mk('Reverse it', () => {
    input.reverseMovingChannel();
  });
  const zeroBtn = mk('Throttle zero here', () => {
    input.zeroThrottleHere();
  });
  const saveBtn = mk('Save', () => {
    if (input.acceptCalibration()) {
      close(input.calResult || 'saved');
      input.calResult = null;
    }
  });

  /* Which channel is being picked by hand on the check step
     (calibrate-assign- in main.js:11600). Built per frame, since the
     buttons shown depend on the draft. */
  let assignWrap = null;
  function buildAssign(view) {
    if (assignWrap) {
      assignWrap.remove();
      assignWrap = null;
    }
    if (!view || view.step !== 'confirm' || !view.assigned) {
      return;
    }
    assignWrap = document.createElement('div');
    assignWrap.className = 'fsl-cal-assign';
    const head = document.createElement('p');
    head.className = 'fsl-cal-hint';
    head.textContent = 'Not the stick you wanted? Press a channel, then push that stick.';
    assignWrap.append(head);
    for (const [ch, label] of CHANNEL_LABELS) {
      const b = document.createElement('button');
      b.className = 'fsl-btn';
      b.textContent = `${label}: axis ${view.assigned[ch] ?? 'none'}${view.listening === ch ? ' (listening)' : ''}`;
      b.addEventListener('click', () => {
        input.listenForChannel(ch);
      });
      assignWrap.append(b);
    }
    panel.insertBefore(assignWrap, buttons);
  }

  function close(result) {
    /* The wizard holds the sticks only while its screen is up: the rule
       the fork's frame loop also holds (main.js:15115). */
    input.cancelCalibration();
    input.calResult = null;
    root.hidden = true;
    openNow = false;
    if (onDone) {
      onDone(result);
    }
  }

  let openNow = false;
  function open() {
    if (!input.firstGamepad()) {
      /* Nothing to look at with no radio behind it: same answer as
         main.js's calibrate action (main.js:11572). The caller says what
         it wants on its own screen. */
      return false;
    }
    openNow = true;
    root.hidden = false;
    input.startCalibration();
    return true;
  }
  function openCheck() {
    if (!input.startCalibrationCheck()) {
      return false;
    }
    openNow = true;
    root.hidden = false;
    return true;
  }

  /* One frame of the screen: render calibrationView(). The bars are DOM
     writes, done at the frame's rate while the screen is up, the way
     main.js drives ui.setCalibration. */
  function frame() {
    if (!openNow) {
      return;
    }
    const view = input.calibrationView();
    if (!view) {
      /* The wizard is over under us (accepted elsewhere): go home. */
      close(input.calResult || 'saved');
      input.calResult = null;
      return;
    }
    title.textContent = view.title || 'Calibrate the sticks';
    prompt.textContent = view.prompt || '';
    hint.textContent = view.hint || '';
    step.textContent = view.waiting
      ? 'No radio. Plug one in and reload; the screen does not hang.'
      : `Step ${view.stepIndex + 1} of ${view.stepCount}`;
    /* The raw axes. */
    while (axisRows.length < view.axes.length) {
      const row = document.createElement('div');
      row.className = 'fsl-cal-axis';
      const name = document.createElement('span');
      const bar = document.createElement('div');
      bar.className = 'fsl-cal-bar';
      const fill = document.createElement('div');
      fill.className = 'fsl-cal-fill';
      const mark = document.createElement('div');
      mark.className = 'fsl-cal-rest';
      bar.append(fill, mark);
      row.append(name, bar);
      axisStrip.append(row);
      axisRows.push({ name, fill, mark });
    }
    for (let i = 0; i < axisRows.length; i += 1) {
      const row = axisRows[i];
      if (i >= view.axes.length) {
        row.name.parentElement.hidden = true;
        continue;
      }
      const a = view.axes[i];
      row.name.parentElement.hidden = false;
      row.name.textContent = `${a.i}${a.mapped ? ' \u2713' : ''}`;
      /* The bar spans the axis's full range, -1 to 1, with the rest
         marked and the seen range as the fill. */
      const span = 2;
      const mid = ((a.rest + 1) / span) * 100;
      const lo = ((Math.min(a.lo, a.v) + 1) / span) * 100;
      const hi = ((Math.max(a.hi, a.v) + 1) / span) * 100;
      row.fill.style.left = `${lo}%`;
      row.fill.style.width = `${Math.max(0.5, hi - lo)}%`;
      row.mark.style.left = `${mid}%`;
    }
    /* The four channels. */
    for (const [ch, label] of CHANNEL_LABELS) {
      const cell = chRows.get(ch);
      const v = view.channels[ch] ?? 0;
      cell.fill.style.width = `${Math.max(0, Math.min(100, ((v + 1) / 2) * 100))}%`;
      cell.val.textContent = `${Math.round(v * 100)}%`;
      cell.fill.parentElement.dataset.hot = view.moving === ch ? '1' : '';
    }
    /* The buttons the view offers. */
    skipBtn.hidden = !view.canSkip;
    reverseBtn.hidden = !view.canReverse;
    reverseBtn.textContent = `Reverse ${view.moving}`;
    zeroBtn.hidden = !view.canZeroThrottle;
    saveBtn.hidden = !view.canSave;
    cancelBtn.textContent = view.canSave ? 'Leave without saving (Esc)' : 'Cancel (Esc)';
    buildAssign(view);
  }

  return {
    root,
    open,
    openCheck,
    frame,
    close: () => close('cancelled'),
    isOpen: () => openNow,
  };
}
