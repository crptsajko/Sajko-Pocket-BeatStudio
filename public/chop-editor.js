import { icon } from './icons.js?v=sample-transport.1';
import { BANKS, BANK_SIZE, bankOf, padLabel, padSlots } from './banks.js';
import { duration } from './audio.js?v=creative.4';
import { analyzeSample, automaticCuts, barCuts, equalCuts, extractSlice, gridCuts, MAX_GRID_CUTS, MIN_SLICE_SECONDS, sliceRegions } from './sample-analysis.js?v=groove.1';

export function sliceDestinations(source, bank, first, count) {
  const slots = padSlots(bank);
  const start = slots.indexOf(first);
  if (start < 0 || count < 2) return [];
  const destinations = [...slots.slice(start), ...slots.slice(0, start)].filter((slot) => slot !== source);
  return count <= destinations.length ? destinations.slice(0, count) : [];
}

export function sliceChokeGroup(choice, destinations, settings) {
  if (choice !== 'auto') return { group: BANKS.includes(choice) ? choice : '', full: false };
  if (destinations.length < 2) return { group: '', full: false };
  const written = new Set(destinations);
  const occupied = new Set(settings.flatMap(({ choke }, index) =>
    choke && !written.has(index) ? [choke] : []));
  const group = BANKS.find((letter) => !occupied.has(letter)) ?? '';
  return { group, full: !group };
}

export function connectChopper({ pad, padHasSound, destinationBank, chooseSliceGroup, trim, audition, stopAudition, transfer, applyTempo, inset, toView, waveformFraction, tempo, beatsPerBar, onAssignMode, playTrim, onAudioError, onCutsChange, onLinkChange, sendToRoll, sendLoopPad }) {
  const $ = (id) => document.getElementById(id);
  const cache = new WeakMap();
  let sample;
  let sourcePad;
  let cuts = [];
  let savedCuts = new Map();
  function rememberCuts(notify = false) {
    if (sourcePad === undefined || !sample) return;
    if (sample.cutSource) return;
    if (cuts.length) savedCuts.set(sourcePad, { sample, cuts: [...cuts] });
    else savedCuts.delete(sourcePad);
    if (notify) onCutsChange();
  }
  function restoreCuts() {
    const saved = savedCuts.get(sourcePad);
    const link = sample?.cutSource;
    cuts = link ? link.boundaries.slice(1, -1).map((point) => point * duration(sample)) :
      saved?.sample === sample ? [...saved.cuts] : [];
  }
  function sliceTrim() {
    const link = sample?.cutSource;
    return link ? { start: link.boundaries[0], end: link.boundaries.at(-1) } : trim();
  }
  let open = false;
  let target;
  let mode = 'cut';
  let picked = null;
  let preview;
  const actionButtons = [...document.querySelectorAll('[data-chop-mode]')];
  const hint = $('chop-hint');
  const descriptions = {
    cut: 'Tap the waveform to add a marker. Drag a marker to move it or tap to remove it.',
    listen: 'Tap the waveform between markers or a numbered marker to hear its slice.',
    assign: 'Drag a numbered marker onto a pad, or tap a marker and then a pad.',
    trim: 'Drag the IN / OUT handles to trim, or drag a zoomed waveform to pan.',
  };
  const markerHint = () => mode === 'cut' && style.value === 'tap' ?
    'During preview, tap the waveform or Drop marker to mark the current position.' : descriptions[mode];
  const style = $('chop-style');
  const tapPlay = $('chop-tap-play');
  const tapMark = $('chop-tap-mark');
  function setTapPlay(playing) {
    const label = playing ? 'Stop preview' : 'Play trim';
    tapPlay.title = label;
    tapPlay.setAttribute('aria-label', label);
    tapPlay.innerHTML = icon(playing ? 'stop' : 'play');
  }
  let tapVoice;
  let tapRequest = 0;
  function stopTap() {
    tapRequest++;
    tapVoice?.release();
    tapVoice = undefined;
    setTapPlay(false);
    tapPlay.disabled = false;
    tapMark.disabled = true;
  }
  function refreshStyle() {
    stopTap();
    const name = style.value;
    $('chop-division').hidden = name !== 'beat';
    $('chop-bars').hidden = name !== 'bars';
    $('chop-count').hidden = name !== 'equal';
    $('chop-auto').hidden = name === 'manual' || name === 'tap';
    tapPlay.hidden = tapMark.hidden = name !== 'tap';
    $('chop-style-hint').textContent = {
      attacks: 'Find strong attacks in the trimmed audio.',
      beat: 'Start at trim IN and follow the project BPM.',
      bars: 'Make loop-length slices using the project BPM and time signature.',
      equal: 'Split the trim into the selected number of equal pieces.',
      tap: 'Play the trim, then drop markers in time with the audio. Existing markers stay.',
      manual: 'Place or adjust markers yourself with the Mark tool.',
    }[name];
  }
  function dropTapMarker() {
    const fraction = tapVoice?.progress();
    if (fraction != null) addCut(fraction * duration(sample));
  }
  style.addEventListener('change', () => {
    refreshStyle();
    if (style.value === 'tap' || style.value === 'manual') setMode('cut');
    else if (mode === 'cut') $('chop-hint').textContent = descriptions.cut;
  });
  tapMark.addEventListener('click', dropTapMarker);
  tapPlay.addEventListener('click', async () => {
    if (tapVoice) { stopTap(); return; }
    stopPreview();
    const request = ++tapRequest;
    tapPlay.disabled = true;
    try {
      const voice = await playTrim();
      if (request !== tapRequest) { voice?.release(); return; }
      if (!voice) {
        $('chop-status').textContent = 'No sound from this pad. Check its level, mute and solo.';
        return;
      }
      tapVoice = voice;
      setTapPlay(true);
      tapMark.disabled = false;
      voice.onEnd(() => { if (tapVoice === voice) stopTap(); });
    } catch (error) {
      if (request === tapRequest) onAudioError(error);
    } finally {
      if (request === tapRequest) tapPlay.disabled = false;
    }
  });
  refreshStyle();

  const available = () => !$('sample-editor-page').hidden;

  function syncWaveMode() {
    $('chop-markers').hidden = !open || mode === 'trim';
    $('waveform').classList.toggle('is-chopping', open && mode !== 'trim');
    $('waveform').dataset.chopMode = mode;
  }

  function setMode(value) {
    if (value !== 'cut') stopTap();
    mode = value;
    if (picked) $('chop-status').textContent = '';
    picked = null;
    if (mode === 'assign') onAssignMode();
    actionButtons.forEach((node) => node.setAttribute('aria-pressed', node.dataset.chopMode === mode));
    syncWaveMode();
    hint.textContent = markerHint() + (mode === 'assign' && !available() ? ' Open Sample Editor to see destinations.' : '');
    render();
  }
  actionButtons.forEach((node) => node.addEventListener('click', () => setMode(node.dataset.chopMode)));

  function send(parts, destinations, indices, whole = false) {
    const { group } = whole ? { group: '' } : chooseSliceGroup($('slice-choke').value, destinations);
    const settings = whole
      ? { ...trim(), playMode: 'hold', choke: '' }
      : { ...trim(), start: 0, end: 1, playMode: 'shot', choke: group };
    const transferPlan = { sample, parts, destinations, indices, settings, whole };
    const occupied = destinations.filter(padHasSound);
    if (!occupied.length) {
      applyTransfer(transferPlan);
      return;
    }
    target = transferPlan;
    $('chop-confirm-title').textContent = whole ? 'Assign sample to pad?' : 'Send slices to pads?';
    $('chop-targets').textContent = 'This replaces sounds on ' + occupied.map(padLabel).join(', ') +
      '. The original sample and sequencer steps stay in place.';
    $('chop-confirm').returnValue = '';
    $('chop-confirm').showModal();
  }

  function applyTransfer({ sample: original, parts, destinations, indices, settings, whole }) {
    transfer(parts.map((region, index) => ({
      pad: destinations[index],
      sample: whole ? original : extractSlice(original, region, indices?.[index] ?? index),
      settings: { ...settings },
    })));
    renderRoute();
    $('chop-status').textContent = whole ? 'Sample assigned to ' + padLabel(destinations[0]) + ' · Gate.' : indices
      ? 'Slice ' + (indices[0] + 1) + ' sent to ' + padLabel(destinations[0]) + '.'
      : parts.length + ' slices sent to ' + padLabel(destinations[0]) + ' → ' + padLabel(destinations.at(-1)) +
        (settings.choke ? ' · Choke ' + settings.choke : '') + '.';
  }

  function assignOne(part, destination) {
    if (destination === pad()) {
      $('chop-status').textContent = 'Choose another pad to keep the original sample.';
      return;
    }
    picked = null;
    render();
    if (part.whole) send([null], [destination], undefined, true);
    else send([part.region], [destination], [part.index]);
  }

  function pick(part) {
    stopPreview();
    picked = part;
    $('assign-draft').setAttribute('aria-pressed', false);
    $('editor-pad-picker').open = true;
    $('chop-status').textContent = 'Slice ' + (part.index + 1) + ' selected. Tap a destination pad.';
    for (const button of document.querySelectorAll('[data-pick-slice]')) {
      const selected = Number(button.dataset.pickSlice) === part.index;
      button.setAttribute('aria-pressed', selected);
      button.classList.toggle('picked', selected);
    }
  }

  function paintPreview() {
    const highlight = $('chop-highlight');
    const from = preview ? Math.max(0, toView(preview.start)) : 0;
    const to = preview ? Math.min(1, toView(preview.end)) : 0;
    highlight.hidden = to <= from;
    const position = (fraction) => 'calc(' + fraction * 100 + '% + ' + (inset - 2 * inset * fraction) + 'px)';
    highlight.style.left = position(from);
    highlight.style.right = position(1 - to);
    $('chop-stop').disabled = !preview;
    if (mode !== 'assign') [...$('chop-pieces').children].forEach((button, index) => {
      button.setAttribute('aria-pressed', preview?.index === index);
    });
  }

  function stopPreview() {
    stopAudition();
    preview = undefined;
    paintPreview();
  }

  async function previewRegion(region, index) {
    stopTap();
    const loop = $('chop-loop').checked;
    if (loop && preview?.index === index) {
      stopPreview();
      return;
    }
    const request = { ...region, index };
    preview = request;
    paintPreview();
    const ended = () => {
      if (preview !== request) return;
      preview = undefined;
      paintPreview();
    };
    try { await audition(region, loop, ended); }
    catch (error) {
      if (preview === request) { ended(); onAudioError(error); }
    }
  }

  function stopPlayback() {
    stopTap();
    stopPreview();
  }

  function analysis() {
    if (!cache.has(sample)) cache.set(sample, analyzeSample(sample));
    return cache.get(sample);
  }

  function regions() {
    return sliceRegions(sample, sliceTrim(), cuts);
  }

  function positionMarker(marker, fraction) {
    const relative = toView(fraction);
    marker.hidden = relative < -1e-8 || relative > 1 + 1e-8;
    marker.style.left = 'calc(' + relative * 100 + '% + ' + (inset - 2 * inset * relative) + 'px)';
  }

  function viewChanged() {
    $('chop-markers').querySelectorAll('[data-fraction]').forEach((marker) => positionMarker(marker, Number(marker.dataset.fraction)));
    paintPreview();
  }

  const startPad = $('chop-start-pad');
  let routeKey;
  function renderRoute(parts = open && sample ? regions() : []) {
    const origin = pad();
    const bank = destinationBank();
    const hasSourcePad = origin !== null && origin !== undefined;
    const slots = padSlots(bank);
    const key = origin + ':' + bank;
    if (key !== routeKey) {
      routeKey = key;
      startPad.replaceChildren(...slots.filter((slot) => slot !== origin).map((slot) => {
        const option = document.createElement('option');
        option.value = slot;
        option.textContent = padLabel(slot);
        return option;
      }));
      startPad.value = hasSourcePad && bank === bankOf(origin) ? slots[(origin + 1) % BANK_SIZE] : slots[0];
    }
    const destinations = sliceDestinations(origin, bank, Number(startPad.value), parts.length);
    $('chop-assign').disabled = !destinations.length;
    const linked = Boolean(sample?.cutSource);
    $('chop-link-choice').hidden = linked;
    $('chop-unlink').hidden = !linked;
    $('chop-unlink').disabled = !open;
    $('chop-slice-roll').textContent = linked ? 'Open linked Slice Roll' : 'Send cuts to Slice Roll';
    $('chop-slice-roll').disabled = $('chop-loop-pad').disabled = parts.length < 2;
    $('chop-auto').disabled = $('chop-time').disabled = $('chop-add').querySelector('button').disabled = linked;
    startPad.disabled = !open;
    $('slice-choke-control').hidden = parts.length < 2;
    const route = $('chop-route');
    if (destinations.length) {
      const wraps = destinations.some((slot, index) => index && slot < destinations[index - 1]);
      const { group, full } = chooseSliceGroup($('slice-choke').value, destinations);
      route.textContent = parts.length + ' slices · ' + padLabel(destinations[0]) + ' → ' +
        padLabel(destinations.at(-1)) + (wraps ? ' (wraps to first pad)' : '') +
        (hasSourcePad && bank === bankOf(origin) ? ' · source pad kept' : '') +
        (group ? ' · Choke ' + group : full ? ' · Choke off (all groups in use)' : ' · Choke off');
    } else if (parts.length === BANK_SIZE) {
      route.textContent = 'Choose another bank to send all 16 slices and keep the source pad.';
    } else {
      route.textContent = parts.length > BANK_SIZE ? 'More than 16 slices: select and send them individually.' : '';
    }
  }
  startPad.addEventListener('change', () => renderRoute());
  $('slice-choke').addEventListener('change', () => renderRoute());
  $('assign-draft').addEventListener('click', () => {
    if (!open || pad() !== null) return;
    if (picked?.whole) {
      $('chop-status').textContent = '';
      setMode('assign');
      return;
    }
    setMode('assign');
    picked = { whole: true };
    $('assign-draft').setAttribute('aria-pressed', true);
    $('chop-status').textContent = 'Pick a destination pad for the trimmed sample.';
  });

  function render() {
    if (!sample) return;
    stopPreview();
    $('assign-draft').setAttribute('aria-pressed', Boolean(picked?.whole));
    const length = duration(sample);
    const { start, end } = sliceTrim();
    const parts = regions();
    const markerLayer = $('chop-markers');
    markerLayer.replaceChildren();
    $('chop-pieces').replaceChildren();
    renderRoute(open ? parts : []);
    $('chop-reset').disabled = !cuts.length || Boolean(sample.cutSource);
    $('chop-time').min = (start * length).toFixed(3);
    $('chop-time').max = (end * length).toFixed(3);
    if (!open) return;
    for (const [partIndex, region] of parts.entries()) {
      if (mode === 'trim' || (partIndex === 0 && mode === 'cut')) continue;
      const fraction = region.start;
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'chop-marker';
      marker.dataset.fraction = fraction;
      positionMarker(marker, fraction);
      const original = fraction * length;
      const index = cuts.findIndex((value) => Math.abs(value - original) < 1e-8);
      const current = cuts[index];
      let pointer;
      marker.textContent = String(partIndex + 1).padStart(2, '0');
      const part = { region, index: partIndex };
      marker.classList.toggle('picked', picked?.index === partIndex);
      if (mode === 'assign') {
        marker.dataset.pickSlice = partIndex;
        marker.setAttribute('aria-pressed', String(picked?.index === partIndex));
      }
      marker.setAttribute('aria-label', mode === 'cut' ? 'Move or remove cut at ' + original.toFixed(3) + ' seconds' :
        (mode === 'listen' ? 'Listen to slice ' : 'Assign slice ') + (partIndex + 1));
      if (mode !== 'cut') {
        marker.addEventListener('click', () => {
          if (mode === 'listen') void previewRegion(region, partIndex);
          else pick(part);
        });
        if (mode === 'assign') enableDrop(marker, part);
        markerLayer.append(marker);
        continue;
      }
      marker.addEventListener('pointerdown', (event) => {
        if (index < 0 || event.button !== 0) return;
        pointer = { id: event.pointerId, x: event.clientX, moved: false };
        marker.setPointerCapture(event.pointerId);
      });
      marker.addEventListener('pointermove', (event) => {
        if (pointer?.id !== event.pointerId) return;
        if (!pointer.moved && Math.abs(event.clientX - pointer.x) < 3) return;
        pointer.moved = true;
        const before = Math.max(start * length, ...cuts.filter((time, i) => i !== index && time < current));
        const after = Math.min(end * length, ...cuts.filter((time, i) => i !== index && time > current));
        cuts[index] = Math.max(before + MIN_SLICE_SECONDS, Math.min(after - MIN_SLICE_SECONDS, waveformFraction(event.clientX) * length));
        marker.dataset.fraction = cuts[index] / length;
        positionMarker(marker, cuts[index] / length);
      });
      function finish() {
        if (pointer?.moved) {
          if (sample.cutSource) {
            const { group, boundaries } = sample.cutSource;
            sample = onLinkChange(sample, { group, boundaries: [boundaries[0], ...cuts.map((time) => time / length), boundaries.at(-1)] });
            $('chop-status').textContent = 'Linked cuts updated.';
          } else rememberCuts(true);
          render();
        }
        pointer = undefined;
      }
      marker.addEventListener('pointerup', finish);
      marker.addEventListener('pointercancel', finish);
      marker.addEventListener('click', () => {
        if (sample.cutSource) return;
        cuts = cuts.filter((time) => Math.abs(time / length - fraction) > 1e-8);
        rememberCuts(true);
        render();
      });
      markerLayer.append(marker);
    }
    if (parts.length < 2 || (mode !== 'assign' && mode !== 'listen')) return;
    parts.forEach((region, index) => {
      const button = document.createElement('button');
      const assign = mode === 'assign';
      button.type = 'button';
      button.className = 'secondary';
      button.setAttribute('aria-label', (assign ? 'Select slice ' : 'Preview slice ') + (index + 1));
      button.textContent = String(index + 1).padStart(2, '0');
      button.setAttribute('aria-pressed', assign && picked?.index === index);
      if (assign) button.dataset.pickSlice = index;
      button.addEventListener('click', () => assign ? pick({ region, index }) : void previewRegion(region, index));
      $('chop-pieces').append(button);
    });
  }

  function toggle(value) {
    if (!value) stopPlayback();
    open = value;
    picked = null;
    hint.textContent = markerHint();
    syncWaveMode();
    render();
  }

  function addCut(time) {
    if (sample.cutSource) { $('chop-status').textContent = 'Drag a marker to update linked cuts, or unlink to add a marker.'; return; }
    const length = duration(sample);
    const range = trim();
    if (cuts.length >= MAX_GRID_CUTS) {
      $('chop-status').textContent = 'Limit reached: 32 slices.';
      return;
    }
    if (time - range.start * length < MIN_SLICE_SECONDS || range.end * length - time < MIN_SLICE_SECONDS ||
      cuts.some((other) => Math.abs(time - other) < MIN_SLICE_SECONDS)) {
      $('chop-status').textContent = 'Leave a little space between cuts and trim handles.';
      return;
    }
    picked = null;
    cuts.push(time);
    rememberCuts(true);
    $('chop-status').textContent = '';
    render();
  }

  $('wave').addEventListener('click', (event) => {
    if (!open || mode === 'assign' || mode === 'trim') return;
    const fraction = waveformFraction(event.clientX);
    if (mode === 'listen') {
      const parts = regions();
      const index = parts.findIndex(({ start, end }, i) =>
        fraction >= start && (fraction < end || (i === parts.length - 1 && fraction === end)));
      if (index >= 0) void previewRegion(parts[index], index);
    } else if (style.value === 'tap') dropTapMarker();
    else addCut(duration(sample) * fraction);
  });
  $('chop-loop').addEventListener('change', stopPreview);
  $('chop-stop').addEventListener('click', stopPreview);
  $('chop-add').addEventListener('submit', (event) => {
    event.preventDefault();
    const at = $('chop-time').valueAsNumber;
    if (Number.isFinite(at)) {
      if (mode === 'trim') setMode('cut');
      addCut(at);
    }
  });
  $('chop-reset').addEventListener('click', () => { cuts = []; picked = null; rememberCuts(true); $('chop-status').textContent = ''; render(); });
  $('chop-auto').addEventListener('click', () => {
    if (mode === 'trim') setMode('cut');
    const length = duration(sample);
    const range = trim();
    picked = null;
    const start = range.start * length;
    const end = range.end * length;
    const name = style.value;
    if (name === 'attacks') cuts = automaticCuts(analysis().hits, start, end);
    else if (name === 'beat') cuts = gridCuts(start, end, tempo(), Number($('chop-division').value));
    else if (name === 'bars') cuts = barCuts(start, end, tempo(), beatsPerBar(), Number($('chop-bars').value));
    else if (name === 'equal') cuts = equalCuts(start, end, Number($('chop-count').value));
    else return;
    rememberCuts(true);
    $('chop-status').textContent = cuts.length ? (cuts.length + 1) + ' slices.' :
      (name === 'attacks' ? 'No clear attacks found.' : 'The trim is too short for this setting.');
    render();
  });
  $('chop-assign').addEventListener('click', () => {
    if (!open) return;
    const parts = regions();
    const destinations = sliceDestinations(pad(), destinationBank(), Number(startPad.value), parts.length);
    if (destinations.length) {
      if (picked) {
        picked = null;
        render();
      }
      send(parts, destinations);
    }
  });
  $('chop-slice-roll').addEventListener('click', () => {
    if (!open || !sample) return;
    const parts = regions();
    if (parts.length >= 2) sendToRoll(sample, parts, trim(), pad(), $('chop-link').checked);
  });
  $('chop-loop-pad').addEventListener('click', () => {
    if (!open || !sample) return;
    const parts = regions();
    if (parts.length >= 2) sendLoopPad(sample, parts, pad(), analysis().bpm);
  });
  $('chop-unlink').addEventListener('click', () => {
    if (!sample?.cutSource) return;
    sample = onLinkChange(sample);
    rememberCuts();
    $('chop-status').textContent = 'Cuts on pads kept as independent copies.';
    render();
  });
  $('chop-confirm').addEventListener('close', () => {
    const plan = target;
    target = undefined;
    if (plan && $('chop-confirm').returnValue === 'assign') applyTransfer(plan);
  });
  $('sample-tempo').addEventListener('click', () => {
    const bpm = sample?.bpm ?? analysis().bpm;
    if (bpm) applyTempo(bpm);
  });

  function enableDrop(marker, part) {
    let drag;
    let frame;
    function highlight() {
      drag.over?.classList.remove('slice-drop');
      drag.over = document.elementFromPoint(drag.clientX, drag.clientY)?.closest('#editor-pads [data-destination]');
      drag.over?.classList.add('slice-drop');
    }
    function scrollNearEdge() {
      if (!drag?.moved) return;
      const y = drag.clientY;
      const margin = 56;
      const step = y > innerHeight - margin ? 9 : y < margin ? -9 : 0;
      if (step) { window.scrollBy(0, step); highlight(); }
      frame = requestAnimationFrame(scrollNearEdge);
    }
    marker.addEventListener('pointerdown', (event) => {
      if (!available() || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      marker.setPointerCapture(event.pointerId);
    });
    marker.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.moved = true;
      if (!drag.ghost) {
        drag.ghost = document.createElement('span');
        drag.ghost.className = 'slice-drag-ghost';
        drag.ghost.textContent = 'Slice ' + (part.index + 1);
        document.body.append(drag.ghost);
        frame = requestAnimationFrame(scrollNearEdge);
      }
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
      drag.ghost.style.left = event.clientX + 'px';
      drag.ghost.style.top = event.clientY + 'px';
      highlight();
    });
    function finish(event) {
      if (drag?.id !== event.pointerId) return;
      const { over, moved, ghost } = drag;
      drag = null;
      cancelAnimationFrame(frame);
      ghost?.remove();
      over?.classList.remove('slice-drop');
      if (!moved) return;
      if (event.type === 'pointerup' && over) assignOne(part, Number(over.dataset.destination));
      // Remove the marker after a drag so its synthesized click cannot arm a slice.
      render();
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) marker.addEventListener(type, finish);
  }

  return {
    stopPlayback,
    destinationChanged: () => renderRoute(),
    open() { if (!open && sample) toggle(true); },
    close() { if (open) toggle(false); else stopPlayback(); },
    assignTo(destination) {
      if (!open || mode !== 'assign' || !picked) return false;
      assignOne(picked, destination);
      return true;
    },
    change(next) {
      if (sample === next && sourcePad === pad()) return;
      rememberCuts();
      sample = next;
      sourcePad = pad();
      const saved = savedCuts.get(sourcePad);
      restoreCuts();
      if (saved && saved.sample !== sample) savedCuts.delete(sourcePad);
      $('chop-time').value = '';
      $('chop-status').textContent = '';
      toggle(false);
      const badge = $('sample-tempo');
      badge.disabled = true;
      badge.textContent = 'BPM …';
      const update = () => {
        if (sample !== next || sourcePad !== pad()) return;
        const bpm = sample.bpm ?? analysis().bpm;
        badge.disabled = !bpm;
        badge.textContent = bpm ? '≈ ' + bpm + ' BPM' : 'BPM —';
        badge.title = bpm ? 'Use estimated sample tempo for the project' : 'No reliable tempo found in this sample';
      };
      if (cache.has(sample)) update();
      else if (typeof requestIdleCallback === 'function') requestIdleCallback(update, { timeout: 350 });
      else setTimeout(update, 0);
    },
    historyState() {
      return [...savedCuts].map(([slot, entry]) => ({ slot, sample: entry.sample, cuts: [...entry.cuts] }));
    },
    restoreHistory(state) {
      savedCuts = new Map(state.map(({ slot, sample, cuts }) => [slot, { sample, cuts: [...cuts] }]));
      restoreCuts();
      picked = null;
      render();
    },
    viewChanged,
    trimChanged() {
      if (!open || !sample) return;
      stopTap();
      const { start, end } = sliceTrim();
      const length = duration(sample);
      picked = null;
      if (!sample.cutSource) cuts = cuts.filter((cut) => cut - start * length >= MIN_SLICE_SECONDS && end * length - cut >= MIN_SLICE_SECONDS);
      rememberCuts();
      render();
    },
  };
}
