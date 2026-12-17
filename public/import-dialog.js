import { encodeWav } from './audio.js?v=0.11.0';
import { clipRange, cutPreview, MIN_PREVIEW_CLIP } from './preview-clip.js';
import { padLabel } from './banks.js';
import { connectFinder } from './finder.js?v=sample-workflow.1';
import { MAX_BYTES, decodeRemote, downloadSample, searchCommons, searchOpenverse } from './sample-import.js';

export function connectImporter({ currentTarget, onLoad, announce }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('import-dialog');
  const results = $('import-results');
  let target;
  let localTarget;
  let active;
  let search;
  let preview;
  let objectUrl;
  let clipFrame;
  const player = $('clip-player');
  const clipControls = ['clip-in', 'clip-out', 'clip-set-in', 'clip-set-out', 'clip-play', 'clip-use'];

  function stopPreview() {
    preview?.controller.abort();
    preview = undefined;
    cancelAnimationFrame(clipFrame);
    results.querySelectorAll('[data-preview]').forEach((button) => button.removeAttribute('aria-pressed'));
    player.pause();
    if (objectUrl) {
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(objectUrl);
    }
    objectUrl = undefined;
    $('clip-preview').hidden = true;
  }

  function sourceBytes(bytes, type) {
    const header = bytes.byteLength >= 12 ? new DataView(bytes) : null;
    const wav = header?.getUint32(0) === 0x52494646 && header?.getUint32(8) === 0x57415645;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(new Blob([bytes], { type: wav ? 'audio/wav' : /^audio\//i.test(type) ? type : '' }));
    player.src = objectUrl;
  }

  function tryPlay(current) {
    void player.play().catch(() => {
      if (preview === current && !player.error) $('clip-status').textContent = 'Tap Play to listen.';
    });
  }

  function previewSound(media, filename, source, button) {
    stopPreview();
    const current = { controller: new AbortController(), media, filename, source };
    preview = current;
    button.setAttribute('aria-pressed', 'true');
    $('import-error').textContent = '';
    $('clip-title').textContent = filename;
    $('clip-preview').hidden = false;
    $('clip-status').textContent = 'Loading preview…';
    $('clip-preview').scrollIntoView({ block: 'nearest' });
    clipControls.forEach((id) => { $(id).disabled = true; });
    void downloadSample(media, current.controller.signal).then(({ bytes, type }) => {
      if (current.controller.signal.aborted) return;
      current.bytes = bytes;
      sourceBytes(bytes, type);
      tryPlay(current);
    }).catch((error) => {
      if (current.controller.signal.aborted) return;
      stopPreview();
      $('import-error').textContent = error.message;
    });
  }

  player.addEventListener('error', async () => {
    const current = preview;
    if (!current?.bytes || (player.currentSrc && player.currentSrc !== objectUrl)) return;
    if (current.fallback) {
      stopPreview();
      $('import-error').textContent = 'Could not play this preview. Try another library result.';
      return;
    }
    current.fallback = true;
    $('clip-status').textContent = 'Preparing compatible preview…';
    try {
      const { channels, rate } = await decodeRemote(current.bytes.slice(0), current.filename, current.media, current.controller.signal);
      if (current.controller.signal.aborted) return;
      current.bytes = encodeWav(channels, rate);
      sourceBytes(current.bytes, 'audio/wav');
      tryPlay(current);
    } catch (error) {
      if (current.controller.signal.aborted) return;
      stopPreview();
      $('import-error').textContent = error.message;
    }
  });

  player.addEventListener('loadedmetadata', () => {
    if (!preview?.bytes || !Number.isFinite(player.duration)) return;
    $('clip-in').value = '0.000';
    $('clip-in').max = $('clip-out').max = player.duration.toFixed(3);
    $('clip-out').value = player.duration.toFixed(3);
    $('clip-use').textContent = target === null ? 'Open clip in editor' : 'Load clip to ' + padLabel(target);
    $('clip-status').textContent = 'Mark a fragment while listening, or enter In and Out in seconds.';
    clipControls.forEach((id) => { $(id).disabled = false; });
  });

  $('clip-set-in').addEventListener('click', () => {
    $('clip-in').value = player.currentTime.toFixed(3);
    if (Number($('clip-out').value) <= player.currentTime) $('clip-out').value = player.duration.toFixed(3);
  });
  $('clip-set-out').addEventListener('click', () => {
    $('clip-out').value = player.currentTime.toFixed(3);
    if (Number($('clip-in').value) >= player.currentTime) $('clip-in').value = '0.000';
  });
  $('clip-close').addEventListener('click', stopPreview);

  function markedClip() {
    if (!$('clip-in').value || !$('clip-out').value) return null;
    return clipRange(player.duration, Number($('clip-in').value), Number($('clip-out').value));
  }
  function rangeError() {
    $('clip-status').textContent = 'Set Out at least ' + MIN_PREVIEW_CLIP * 1000 + ' ms after In.';
  }

  $('clip-play').addEventListener('click', () => {
    const clip = markedClip();
    const current = preview;
    if (!clip) { rangeError(); return; }
    if (!current) return;
    player.currentTime = clip.start;
    cancelAnimationFrame(clipFrame);
    tryPlay(current);
    function endAtMarker() {
      if (preview !== current) return;
      if (player.currentTime >= clip.end) {
        player.pause();
        player.currentTime = clip.end;
      } else if (!player.paused) clipFrame = requestAnimationFrame(endAtMarker);
    }
    clipFrame = requestAnimationFrame(endAtMarker);
  });

  $('clip-use').addEventListener('click', () => {
    const range = markedClip();
    if (!range) { rangeError(); return; }
    const current = preview;
    if (!current?.bytes) return;
    void load(target, async () => ({
      bytes: current.bytes, name: current.filename, source: current.source, media: current.media, range,
    }), true);
  });

  function setBusy(busy) {
    $('import').disabled = busy;
    $('import-local').disabled = busy;
    $('import-download').disabled = busy;
    results.querySelectorAll('button').forEach((button) => { button.disabled = busy; });
  }

  async function load(pad, supply, remote = false) {
    if (active) return;
    const controller = new AbortController();
    stopPreview();
    active = { controller, remote };
    setBusy(true);
    if (remote) {
      $('import-error').textContent = '';
      $('import-progress').textContent = 'Loading audio…';
    }
    try {
      const { bytes, name, source, media, range } = await supply(controller.signal);
      if (controller.signal.aborted) return;
      let sample = await decodeRemote(bytes, name, media, controller.signal);
      if (controller.signal.aborted) return;
      if (range) {
        sample = cutPreview(sample, range.start, range.end);
        if (!sample) throw new Error('The selected clip is outside the decoded sample.');
      }
      onLoad(pad, source ? { ...sample, source } : sample);
      if (remote) dialog.close();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (remote) $('import-error').textContent = error.message;
      else announce(error.message);
    } finally {
      active = undefined;
      setBusy(false);
      $('import-progress').textContent = '';
    }
  }

  function loadFile(file, pad) {
    if (!file) return;
    if (file.size > MAX_BYTES) { announce('Choose an audio file up to 25 MB.'); return; }
    void load(pad, async () => {
      try {
        return { bytes: await file.arrayBuffer(), name: file.name };
      } catch {
        throw new Error('This file could not be read. Choose it again or try another file.');
      }
    });
  }

  const finder = connectFinder({ getPad: () => target, onStopPreview: stopPreview, loadLive: (pad, supply) => load(pad, supply, true) });
  function open(find, mic = false) {
    target = currentTarget();
    $('import-target').textContent = target === null ? 'Sample Editor · working sample' : 'PAD ' + padLabel(target);
    $('import-error').textContent = '';
    $('import-url').value = '';
    $('find-tools').hidden = !find;
    $('import-title').textContent = find ? 'Find Sample' : target === null ? 'Import to editor' : 'Import to pad';
    finder.reset();
    dialog.showModal();
    $(find ? (mic ? 'live-start' : 'import-query') : 'import-local').focus();
  }
  $('import').addEventListener('click', () => open(false));
  $('find-sample').addEventListener('click', () => { if (!active) open(true); });
  $('record-pad').addEventListener('click', () => { if (!active) open(true, true); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    finder.close();
    stopPreview();
    if (active?.remote) active.controller.abort();
    search?.abort();
  });
  $('import-local').addEventListener('click', () => {
    localTarget = target;
    dialog.close();
    $('file').click();
  });
  $('file').addEventListener('change', () => {
    loadFile($('file').files[0], localTarget === undefined ? currentTarget() : localTarget);
    localTarget = undefined;
    $('file').value = '';
  });
  $('file').addEventListener('cancel', () => { localTarget = undefined; });
  $('import-link-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const media = $('import-url').value.trim();
    void load(target, async (signal) => ({ ...await downloadSample(media, signal), media }), true);
  });

  $('import-search-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = $('import-query').value.trim();
    if (!query) return;
    search?.abort();
    stopPreview();
    const request = new AbortController();
    search = request;
    $('import-search-status').textContent = 'Searching…';
    $('import-error').textContent = '';
    results.replaceChildren();
    try {
      const providers = await Promise.allSettled([
        searchCommons(query, request.signal), searchOpenverse(query, request.signal),
      ]);
      if (providers.every((provider) => provider.status === 'rejected')) throw new Error('Libraries unavailable');
      const [commons, openverse] = providers.map((provider) => provider.status === 'fulfilled' ? provider.value : []);
      const matches = Array.from({ length: Math.max(commons.length, openverse.length) }, (_, index) => [commons[index], openverse[index]]).flat().filter(Boolean);
      if (request.signal.aborted) return;
      $('import-search-status').textContent = matches.length
        ? 'Select a sound to load. Open its source for license details.'
        : 'No compatible sounds found. Try another search.';
      for (const { filename, media, source } of matches) {
        const result = document.createElement('li');
        const metadata = document.createElement('div');
        metadata.className = 'result-text';
        const name = document.createElement('strong');
        name.textContent = filename;
        name.title = filename;
        const reference = document.createElement('a');
        reference.className = 'sample-source';
        reference.href = source.url;
        reference.target = '_blank';
        reference.rel = 'noopener noreferrer';
        reference.textContent = source.license;
        reference.setAttribute('aria-label', 'Source and license for ' + filename + ': ' + source.license);
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'secondary';
        use.textContent = 'Load';
        use.setAttribute('aria-label', 'Load ' + filename);
        use.disabled = Boolean(active);
        use.addEventListener('click', () => {
          void load(target, async (signal) => ({ ...await downloadSample(media, signal), name: filename, source, media }), true);
        });
        const actions = document.createElement('span');
        actions.className = 'result-actions';
        const previewButton = document.createElement('button');
        previewButton.type = 'button';
        previewButton.className = 'secondary';
        previewButton.textContent = '▶';
        previewButton.setAttribute('aria-label', 'Preview ' + filename);
        previewButton.addEventListener('click', () => {
          if (previewButton.getAttribute('aria-pressed') === 'true') stopPreview();
          else previewSound(media, filename, source, previewButton);
        });
        previewButton.dataset.preview = '';
        actions.append(previewButton, use);
        metadata.append(name, reference);
        result.append(metadata, actions);
        results.append(result);
      }
    } catch {
      if (!request.signal.aborted) $('import-search-status').textContent = 'The library is unavailable right now. Try a direct link or choose a file.';
    } finally {
      if (search === request) {
        search = undefined;
        if (request.signal.aborted) $('import-search-status').textContent = '';
      }
    }
  });

  $('waveform').addEventListener('dragover', (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    $('waveform').classList.add('drag-over');
  });
  $('waveform').addEventListener('dragleave', () => $('waveform').classList.remove('drag-over'));
  $('waveform').addEventListener('drop', (event) => {
    event.preventDefault();
    $('waveform').classList.remove('drag-over');
    loadFile(event.dataTransfer.files[0], currentTarget());
  });
}
