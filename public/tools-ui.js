import { padLabel, padSlots } from './banks.js';
import { BARS, songBars } from './song.js?v=studio.1';
import { rhythmFor } from './rhythm.js';
import { AUTOMATION, PITCH_NAMES, SCALES } from './studio-tools.js';

export function connectStudioTools({ $, project, selectedPad, bank, name, change, launch, stop, announce }) {
  const tools = () => project.tools ??= {};
  const open = (id, dialog, refresh) => $(id).addEventListener('click', () => {
    refresh?.();
    $(dialog).showModal();
  });
  function options(select, entries) {
    select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  }
  options($('scale-root'), PITCH_NAMES.map((name, root) => [root, name]));
  options($('scale-name'), Object.keys(SCALES).map((key) => [key, key === 'pentatonic' ? 'Minor pentatonic' : key[0].toUpperCase() + key.slice(1)]));
  const refreshKeys = () => {
    $('scale-root').value = project.tools?.keys?.root ?? 0;
    $('scale-name').value = project.tools?.keys?.scale ?? 'minor';
  };
  open('scale-open', 'scale-dialog', refreshKeys);
  $('scale-form').addEventListener('submit', (event) => {
    event.preventDefault();
    tools().keys = { root: +$('scale-root').value, scale: $('scale-name').value };
    $('scale-dialog').close();
    change();
  });
  open('human-open', 'human-dialog', () => {
    $('human-pad').textContent = padLabel(selectedPad()) + ' · ' + name(selectedPad());
    $('human-strength').value = project.tools?.human?.[selectedPad()] ?? 0;
    $('human-value').textContent = $('human-strength').value + '%';
  });
  $('human-strength').addEventListener('input', () => { $('human-value').textContent = $('human-strength').value + '%'; });
  $('human-form').addEventListener('submit', (event) => {
    event.preventDefault();
    (tools().human ??= {})[selectedPad()] = $('human-strength').valueAsNumber;
    $('human-dialog').close();
    change();
  });

  open('duck-open', 'duck-dialog', () => {
    const entries = Array.from({ length: project.settings.length }, (_, i) => [i, padLabel(i) + ' · ' + name(i)]);
    options($('duck-source'), entries);
    options($('duck-target'), entries);
    const duck = project.tools?.duck;
    $('duck-source').value = duck?.source ?? selectedPad();
    $('duck-target').value = duck?.target ?? ((selectedPad() + 1) % entries.length);
    $('duck-amount').value = duck?.amount ?? 0;
    $('duck-release').value = duck?.release ?? 140;
    $('duck-target').setCustomValidity('');
  });
  $('duck-form').addEventListener('input', () => $('duck-target').setCustomValidity(''));
  $('duck-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const source = +$('duck-source').value, target = +$('duck-target').value;
    if (source === target) {
      $('duck-target').setCustomValidity('Choose a different target pad.');
      $('duck-target').reportValidity();
      return;
    }
    const amount = $('duck-amount').valueAsNumber;
    if (amount) tools().duck = { source, target, amount, release: $('duck-release').valueAsNumber };
    else if (project.tools) delete project.tools.duck;
    $('duck-dialog').close();
    change();
  });

  let armed = false, performance = false, queued, current, part = 0, bars = [];
  const sceneStatus = (message) => { $('scene-status').textContent = message; };
  function sceneSlots() {
    for (const button of $('scene-launches').querySelectorAll('button')) {
      const saved = project.tools?.scenes?.[button.dataset.scene];
      button.textContent = saved?.name ?? 'Empty ' + (+button.dataset.scene + 1);
      button.disabled = !saved;
    }
    $('scene-record').setAttribute('aria-pressed', String(armed));
    $('scene-stop').disabled = !performance;
  }
  function sceneEditor() {
    const scene = project.tools?.scenes?.[$('scene-slot').value];
    $('scene-name').value = scene?.name ?? 'Scene ' + (+$('scene-slot').value + 1);
    $('scene-pattern').value = scene?.pattern ?? project.active;
    $('scene-pads').replaceChildren(...project.settings.map((_, pad) => {
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.name = 'pad';
      check.value = pad;
      check.checked = scene ? scene.pads.includes(pad) : padSlots(bank()).includes(pad) && !project.settings[pad].mute;
      label.append(check, ' ' + padLabel(pad) + ' ' + name(pad));
      return label;
    }));
  }
  $('scene-pattern').replaceChildren(...project.patterns.map((_, i) => new Option(String.fromCharCode(65 + i), i)));
  $('scene-open').addEventListener('click', () => {
    $('scene-panel').hidden = !$('scene-panel').hidden;
    if (!$('scene-panel').hidden) sceneSlots();
  });
  open('scene-edit', 'scene-dialog', sceneEditor);
  $('scene-slot').addEventListener('change', sceneEditor);
  $('scene-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const pads = [...$('scene-pads').querySelectorAll('input:checked')].map((button) => +button.value);
    (tools().scenes ??= {})[$('scene-slot').value] = {
      name: $('scene-name').value.trim() || ('Scene ' + (+$('scene-slot').value + 1)), pattern: +$('scene-pattern').value, pads,
    };
    $('scene-dialog').close();
    sceneSlots();
    change();
  });
  $('scene-launches').addEventListener('click', (event) => {
    const scene = project.tools?.scenes?.[event.target.dataset.scene];
    if (!scene) return;
    queued = scene;
    if (!performance) {
      performance = true;
      launch();
    }
    sceneStatus('Queued: ' + scene.name);
    sceneSlots();
  });
  $('scene-stop').addEventListener('click', stop);
  $('scene-record').addEventListener('click', () => {
    if (armed) finishTake();
    else {
      if (!$('scene-start').reportValidity()) return;
      armed = true;
      bars = [];
      takeStart = $('scene-start').valueAsNumber - 1;
      sceneSlots();
      sceneStatus('Recording from the next bar.');
    }
  });
  let takeStart = 0;
  function finishTake() {
    armed = false;
    if (bars.length) {
      const timeline = tools().sceneSong ??= {};
      bars.forEach((scene, index) => { timeline[takeStart + index] = scene; });
      change();
      sceneStatus('Saved ' + bars.length + ' bars to Song.');
    } else sceneStatus('No bars recorded.');
    bars = [];
    sceneSlots();
  }
  $('scene-clear').addEventListener('click', () => {
    if (!project.tools?.sceneSong) return;
    delete project.tools.sceneSong;
    change();
    announce('Scene take removed from Song. Use Undo to restore it.');
  });

  const lanes = () => project.tools?.automation;
  const lane = () => $('automation-lane').value;
  const svg = $('automation-graph');
  const width = 400, height = 100;
  const extent = () => Math.max(songBars(project) * rhythmFor(project).ticks,
    (lanes()?.[lane()]?.at(-1)?.[0] ?? 0) + 1, rhythmFor(project).ticks);
  function drawAutomation() {
    const points = lanes()?.[lane()] ?? [];
    $('automation-points').replaceChildren(...points.map(([tick, value], index) => {
      const bar = Math.floor(tick / rhythmFor(project).ticks) + 1;
      return new Option('Bar ' + bar + ' · tick ' + (tick % rhythmFor(project).ticks + 1) + ' · ' + value + '%', index);
    }));
    $('automation-delete').disabled = !points.length;
    const path = svg.querySelector('polyline');
    const fallback = AUTOMATION[lane()];
    const all = [[0, points[0]?.[0] === 0 ? points[0][1] : fallback]];
    if (points[0]?.[0] > 0) all.push([points[0][0], fallback]);
    all.push(...points, [extent(), points.at(-1)?.[1] ?? fallback]);
    path.setAttribute('points', all.map(([tick, value]) => (tick / extent() * width) + ',' + (height - value)).join(' '));
  }
  open('automation-open', 'automation-dialog', drawAutomation);
  $('automation-lane').addEventListener('change', drawAutomation);
  function setPoint(tick, value) {
    const map = tools().automation ??= {};
    const points = map[lane()] ??= [];
    const existing = points.find((point) => point[0] === tick);
    if (existing) existing[1] = value;
    else {
      if (points.length >= 512) { announce('This lane already has 512 points. Delete one first.'); return; }
      points.push([tick, value]);
      points.sort((a, b) => a[0] - b[0]);
    }
    drawAutomation();
    $('automation-points').value = points.findIndex((point) => point[0] === tick);
    change();
  }
  $('automation-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const rhythm = rhythmFor(project);
    const beat = $('automation-beat').valueAsNumber - 1;
    if (beat >= rhythm.pulses.length) {
      $('automation-beat').setCustomValidity('Choose a beat in the current time signature.');
      $('automation-beat').reportValidity();
      return;
    }
    setPoint(($('automation-bar').valueAsNumber - 1) * rhythm.ticks +
      rhythm.pulses.slice(0, beat).reduce((sum, n) => sum + n, 0), $('automation-value').valueAsNumber);
  });
  $('automation-beat').addEventListener('input', () => $('automation-beat').setCustomValidity(''));
  svg.addEventListener('click', (event) => {
    const box = svg.getBoundingClientRect();
    const tick = Math.max(0, Math.min(extent() - 1, Math.round((event.clientX - box.left) / box.width * extent())));
    const value = Math.max(0, Math.min(100, Math.round((1 - (event.clientY - box.top) / box.height) * 100)));
    setPoint(tick, value);
  });
  $('automation-delete').addEventListener('click', () => {
    lanes()?.[lane()]?.splice(+$('automation-points').value, 1);
    drawAutomation();
    change();
  });

  return {
    live: () => performance,
    nextScene() {
      if (queued) { current = queued; part = 0; queued = undefined; }
      return { ...current, part: part++ };
    },
    heard(scene) {
      if (armed) {
        bars.push(scene);
        if (takeStart + bars.length >= BARS) finishTake();
      }
      sceneStatus((armed ? 'Recording · ' : 'Playing · ') + scene.name);
    },
    stop() {
      if (armed) finishTake();
      else if (performance) sceneStatus('Stopped.');
      performance = false;
      queued = current = undefined;
      sceneSlots();
    },
  };
}

export function connectVelocity({ $, read, write, commit }) {
  const area = $('velocity-bars');
  let cells = [], pointer;
  function paint(input, velocity) {
    input.value = velocity;
    input.style.setProperty('--velocity', velocity + '%');
  }
  function refresh() {
    if (pointer !== undefined || $('velocity-panel').hidden) return;
    cells = read();
    const focused = area.contains(document.activeElement) && document.activeElement.dataset.index;
    area.replaceChildren(...cells.map(({ label, velocity }, index) => {
      const input = document.createElement('input');
      input.type = 'range';
      input.min = 1;
      input.max = 100;
      input.dataset.index = index;
      input.disabled = velocity === undefined;
      input.setAttribute('aria-label', label);
      paint(input, velocity ?? 0);
      input.addEventListener('input', () => { write(cells[index], input.valueAsNumber); paint(input, input.valueAsNumber); });
      input.addEventListener('change', commit);
      return input;
    }));
    if (focused !== false) area.querySelector('[data-index="' + focused + '"]')?.focus({ preventScroll: true });
  }
  function move(event) {
    const input = document.elementFromPoint(event.clientX, event.clientY)?.closest('input[data-index]');
    if (!input || !area.contains(input) || input.disabled) return;
    const box = area.getBoundingClientRect();
    const velocity = Math.round(Math.max(1, Math.min(100, (1 - (event.clientY - box.top) / box.height) * 100)));
    write(cells[+input.dataset.index], velocity);
    paint(input, velocity);
  }
  area.addEventListener('pointerdown', (event) => {
    if (pointer !== undefined || event.button !== 0 || !event.target.matches('input[data-index]:enabled')) return;
    pointer = event.pointerId;
    event.preventDefault();
    area.setPointerCapture(pointer);
    move(event);
  });
  area.addEventListener('pointermove', (event) => { if (pointer === event.pointerId) move(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) area.addEventListener(type, (event) => {
    if (pointer !== event.pointerId) return;
    pointer = undefined;
    commit();
  });
  $('velocity-open').addEventListener('click', () => {
    const panel = $('velocity-panel');
    panel.hidden = !panel.hidden;
    $('velocity-open').setAttribute('aria-pressed', String(!panel.hidden));
    refresh();
  });
  return refresh;
}
