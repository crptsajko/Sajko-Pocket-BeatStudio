import { BANK_SIZE, bankOf, padLabel } from './banks.js';
import { duration } from './audio.js?v=0.11.0';
import { analyzeSample, automaticCuts, extractSlice, MAX_CUTS, MIN_SLICE_SECONDS, sliceRegions } from './sample-analysis.js';
import { icon } from './icons.js';

export function connectChopper({ pad, trim, audition, stopAudition, transfer, applyTempo, inset, toView, waveformFraction }) {
  const $ = (id) => document.getElementById(id);
  const cache = new WeakMap();
  let sample;
  let cuts = [];
  let open = false;
  let target;
  let adding = false;
  let preview;

  function syncGuide() {
    const draw = adding || regions().length < 2;
    $('chop-draw').setAttribute('aria-pressed', draw);
    $('chop-draw').disabled = regions().length < 2;
    $('waveform').classList.toggle('is-adding-cuts', draw && open);
    $('chop-guide').textContent = (draw ? 'Tap the waveform to add a cut.' : 'Tap between markers to play a slice.') +
      ' Drag a marker to move it or tap it to remove it.';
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
    [...$('chop-pieces').children].forEach((button, index) => {
      button.setAttribute('aria-pressed', preview?.index === index);
    });
  }

  function stopPreview() {
    stopAudition();
    preview = undefined;
    paintPreview();
  }

  function previewRegion(region, index) {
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
    audition(region, loop, ended);
  }

  function analysis() {
    if (!cache.has(sample)) cache.set(sample, analyzeSample(sample));
    return cache.get(sample);
  }

  function regions() {
    return sliceRegions(sample, trim(), cuts);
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

  function render() {
    if (!sample) return;
    stopPreview();
    const length = duration(sample);
    const { start, end } = trim();
    const parts = regions();
    const markerLayer = $('chop-markers');
    markerLayer.replaceChildren();
    $('chop-pieces').replaceChildren();
    $('chop-assign').disabled = parts.length < 2;
    $('chop-reset').disabled = !cuts.length;
    $('chop-time').min = (start * length).toFixed(3);
    $('chop-time').max = (end * length).toFixed(3);
    if (!open) return;
    syncGuide();
    for (const region of parts.slice(1)) {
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
      marker.setAttribute('aria-label', 'Move or remove cut at ' + original.toFixed(3) + ' seconds');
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
        if (pointer?.moved) render();
        pointer = undefined;
      }
      marker.addEventListener('pointerup', finish);
      marker.addEventListener('pointercancel', finish);
      marker.addEventListener('click', () => {
        cuts = cuts.filter((time) => Math.abs(time / length - fraction) > 1e-8);
        render();
      });
      markerLayer.append(marker);
    }
    if (parts.length < 2) return;
    parts.forEach((region, index) => {
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'secondary';
      play.setAttribute('aria-label', 'Preview slice ' + (index + 1));
      play.innerHTML = icon('play') + String(index + 1).padStart(2, '0');
      play.setAttribute('aria-pressed', 'false');
      play.addEventListener('click', () => previewRegion(region, index));
      $('chop-pieces').append(play);
    });
  }

  function toggle(value) {
    open = value;
    adding = false;
    $('waveform').classList.remove('is-adding-cuts');
    $('chop-toggle').setAttribute('aria-expanded', open);
    $('chop-tools').hidden = !open;
    $('chop-markers').hidden = !open;
    $('waveform').classList.toggle('is-chopping', open);
    render();
  }

  function addCut(time) {
    const length = duration(sample);
    const range = trim();
    if (cuts.length >= MAX_CUTS) {
      $('chop-status').textContent = 'Limit reached: 15 slices.';
      return;
    }
    if (time - range.start * length < MIN_SLICE_SECONDS || range.end * length - time < MIN_SLICE_SECONDS ||
      cuts.some((other) => Math.abs(time - other) < MIN_SLICE_SECONDS)) {
      $('chop-status').textContent = 'Leave a little space between cuts and trim handles.';
      return;
    }
    cuts.push(time);
    $('chop-status').textContent = '';
    render();
  }

  $('chop-toggle').addEventListener('click', () => toggle(!open));
  $('wave').addEventListener('click', (event) => {
    if (!open) return;
    const fraction = waveformFraction(event.clientX);
    const parts = regions();
    if (adding || parts.length < 2) addCut(duration(sample) * fraction);
    else {
      const index = parts.findIndex(({ start, end }, i) =>
        fraction >= start && (fraction < end || (i === parts.length - 1 && fraction === end)));
      if (index >= 0) previewRegion(parts[index], index);
    }
  });
  $('chop-draw').addEventListener('click', () => {
    adding = !adding;
    if (adding) stopPreview();
    syncGuide();
  });
  $('chop-loop').addEventListener('change', stopPreview);
  $('chop-stop').addEventListener('click', stopPreview);
  $('chop-add').addEventListener('submit', (event) => {
    event.preventDefault();
    const at = $('chop-time').valueAsNumber;
    if (Number.isFinite(at)) addCut(at);
  });
  $('chop-reset').addEventListener('click', () => { cuts = []; $('chop-status').textContent = ''; render(); });
  $('chop-auto').addEventListener('click', () => {
    const length = duration(sample);
    const range = trim();
    adding = false;
    cuts = automaticCuts(analysis().hits, range.start * length, range.end * length);
    $('chop-status').textContent = cuts.length ? 'Found ' + (cuts.length + 1) + ' slices.' : 'No clear attacks found. Tap the waveform to add a cut.';
    render();
  });
  $('chop-assign').addEventListener('click', () => {
    const parts = regions();
    if (parts.length < 2) return;
    const origin = pad();
    const destinations = parts.map((_, index) => bankOf(origin) * BANK_SIZE + (origin + index + 1) % BANK_SIZE);
    target = { sample, parts, destinations, settings: { ...trim(), start: 0, end: 1 } };
    $('chop-targets').textContent = 'This replaces sounds on pads ' + destinations.map(padLabel).join(', ') +
      '. The original sample and all sequencer steps stay in place.';
    $('chop-confirm').returnValue = '';
    $('chop-confirm').showModal();
  });
  $('chop-confirm').addEventListener('close', () => {
    if (target && $('chop-confirm').returnValue === 'assign') {
      const { sample: original, parts, destinations, settings } = target;
      transfer(parts.map((region, index) => ({ pad: destinations[index], sample: extractSlice(original, region, index), settings: { ...settings } })));
      cuts = [];
      toggle(false);
    }
    target = undefined;
  });
  $('sample-tempo').addEventListener('click', () => {
    const bpm = sample?.bpm ?? analysis().bpm;
    if (bpm) applyTempo(bpm);
  });

  return {
    change(next) {
      if (sample === next) return;
      sample = next;
      cuts = [];
      $('chop-time').value = '';
      $('chop-status').textContent = '';
      toggle(false);
      const badge = $('sample-tempo');
      badge.disabled = true;
      badge.textContent = 'BPM …';
      const update = () => {
        if (sample !== next) return;
        const bpm = sample.bpm ?? analysis().bpm;
        badge.disabled = !bpm;
        badge.textContent = bpm ? '≈ ' + bpm + ' BPM' : 'BPM —';
        badge.title = bpm ? 'Use estimated sample tempo for the project' : 'No reliable tempo found in this sample';
      };
      if (cache.has(sample)) update();
      else if (typeof requestIdleCallback === 'function') requestIdleCallback(update, { timeout: 350 });
      else setTimeout(update, 0);
    },
    viewChanged, stopPreview,
    trimChanged() {
      if (!open || !sample) return;
      const { start, end } = trim();
      const length = duration(sample);
      cuts = cuts.filter((cut) => cut - start * length >= MIN_SLICE_SECONDS && end * length - cut >= MIN_SLICE_SECONDS);
      render();
    },
  };
}
