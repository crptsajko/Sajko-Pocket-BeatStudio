import { encodeWav } from './audio.js?v=0.11.0';
import { padLabel } from './banks.js';
import { connectFinder } from './finder.js?v=sample-transport.1';
import { MAX_BYTES, decodeRemote, downloadSample, searchCommonsPage, searchOpenversePage } from './sample-import.js?v=search-pages.1';

export function connectImporter({ onOpen, currentTarget, selectedPad, folders, onLoad, onFavorite, announce }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('import-dialog');
  const results = $('import-results');
  const dialogTitle = $('import-title');
  const padButton = $('clip-pad');
  const editButton = $('clip-edit');
  const favoriteButton = $('clip-favorite');
  let target;
  let localTarget;
  let padTarget;
  let active;
  let search;
  let preview;
  let objectUrl;
  const player = $('clip-player');
  const clip = $('clip-preview');
  const status = $('clip-status');
  const spinner = $('clip-spinner');
  const more = $('import-more');

  function stopPreview() {
    preview?.controller.abort();
    preview?.button.setAttribute('aria-expanded', 'false');
    preview = undefined;
    padButton.disabled = editButton.disabled = favoriteButton.disabled = true;
    player.pause();
    if (objectUrl) {
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(objectUrl);
      objectUrl = undefined;
    }
    player.hidden = true;
    spinner.hidden = true;
    clip.hidden = true;
    if (clip.parentElement !== dialog) dialog.append(clip);
  }

  async function previewSound({ filename, getSample }, button, autoplay, destination) {
    stopPreview();
    const current = { controller: new AbortController(), button, destination };
    preview = current;
    button.setAttribute('aria-expanded', 'true');
    $('import-error').textContent = '';
    clip.setAttribute('aria-label', 'Preview: ' + filename);
    padButton.textContent = 'Send to pad ' + padLabel(padTarget);
    status.textContent = destination === undefined ? 'Preparing sample… Please wait.' : 'Loading sample… Please wait.';
    spinner.hidden = false;
    button.closest('.sample-result').append(clip);
    clip.hidden = false;
    clip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    try {
      const sample = await getSample(current.controller.signal);
      if (preview !== current) return;
      spinner.hidden = true;
      current.sample = sample;
      if (current.destination !== undefined) {
        sendPreview(current.destination);
        return;
      }
      const bytes = encodeWav(sample.channels, sample.rate);
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      player.src = objectUrl;
      player.hidden = false;
      padButton.disabled = editButton.disabled = false;
      favoriteButton.disabled = !onFavorite;
      status.textContent = '';
      if (autoplay) void player.play().catch(() => {
        if (preview === current && !player.error) status.textContent = 'Tap Play in the player to listen.';
      });
    } catch (error) {
      if (preview !== current) return;
      spinner.hidden = true;
      current.failed = true;
      status.textContent = error.message || 'Could not prepare this sample.';
    }
  }

  player.addEventListener('error', () => {
    if (preview?.sample && player.currentSrc === objectUrl) {
      status.textContent = 'The player could not start. You can still send the sample to the editor.';
    }
  });
  $('clip-close').addEventListener('click', () => {
    const origin = preview?.button;
    stopPreview();
    (origin ?? $('import-query')).focus();
  });
  function sendPreview(pad) {
    if (!preview?.sample) return;
    const { sample } = preview;
    dialog.close();
    stopPreview();
    onLoad(pad, sample, true);
  }
  padButton.addEventListener('click', () => sendPreview(padTarget));
  editButton.addEventListener('click', () => sendPreview(null));
  favoriteButton.addEventListener('click', async () => {
    const current = preview;
    if (!current?.sample || !onFavorite) return;
    favoriteButton.disabled = true;
    try {
      await onFavorite(current.sample);
      if (current === preview) status.textContent = 'Added to favorites.';
    } catch {
      if (current === preview) {
        favoriteButton.disabled = false;
        status.textContent = 'Could not save favorite on this device.';
      }
    }
  });

  function addResult(list, { filename, detail, source, local, getSample }) {
    const row = document.createElement('li');
    row.className = 'sample-result';
    const metadata = document.createElement('div');
    metadata.className = 'result-text';
    const name = document.createElement('strong');
    name.textContent = name.title = filename;
    metadata.append(name);
    if (source) {
      const reference = document.createElement('a');
      reference.className = 'sample-source';
      reference.href = source.url;
      reference.target = '_blank';
      reference.rel = 'noopener noreferrer';
      reference.textContent = [source.creator || 'Creator not provided', source.license, 'Source ↗'].join(' · ');
      reference.setAttribute('aria-label', 'Source and license for ' + filename + ': ' + reference.textContent);
      metadata.append(reference);
    }
    if (detail) {
      const info = document.createElement('small');
      info.textContent = detail;
      metadata.append(info);
    }
    const actions = document.createElement('span');
    actions.className = 'result-actions';
    const makeButton = (text, label, handler) => {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'secondary';
      action.textContent = text;
      action.setAttribute('aria-label', label + ' ' + filename);
      action.disabled = Boolean(active);
      action.addEventListener('click', handler);
      actions.append(action);
      return action;
    };
    const entry = { filename, getSample };
    const listen = makeButton('▶ Preview', 'Preview', () => {
      if (preview?.button === listen && !preview.failed) stopPreview();
      else void previewSound(entry, listen, true);
    });
    listen.setAttribute('aria-expanded', 'false');
    listen.setAttribute('aria-controls', clip.id);
    const online = source && !local;
    const action = online ? 'Send to editor' : 'Load';
    const loadButton = makeButton(action, action, () => {
      const destination = online ? null : target;
      if (preview?.button !== listen || preview.failed) {
        void previewSound(entry, listen, false, destination);
      } else if (preview.sample) {
        sendPreview(destination);
      } else {
        preview.destination = destination;
        status.textContent = 'Loading sample… Please wait.';
        clip.scrollIntoView({ block: 'nearest' });
      }
    });
    if (online) loadButton.classList.add('result-open-editor');
    row.append(metadata, actions);
    list.append(row);
  }

  function addFolder(parent, { title, entries, children }) {
    const folder = document.createElement('details');
    folder.className = 'find-folder';
    const summary = document.createElement('summary');
    summary.textContent = title;
    folder.append(summary);
    if (entries) {
      const list = document.createElement('ul');
      list.className = 'sample-results';
      list.setAttribute('aria-label', title);
      entries.forEach((entry) => addResult(list, entry));
      folder.append(list);
    }
    children?.forEach((group) => addFolder(folder, group));
    parent.append(folder);
  }
  folders.forEach((folder) => addFolder($('import-folders'), folder));
  $('import-factory').addEventListener('toggle', (event) => {
    if (!event.target.open && event.target.contains(clip)) stopPreview();
  }, true);

  function setBusy(busy) {
    $('import').disabled = busy;
    $('import-local').disabled = busy;
    $('import-download').disabled = busy;
    dialog.querySelectorAll('.sample-results button').forEach((button) => { button.disabled = busy; });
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
      const { bytes, name, media } = await supply(controller.signal);
      if (controller.signal.aborted) return;
      const sample = await decodeRemote(bytes, name, media, controller.signal);
      if (controller.signal.aborted) return;
      onLoad(pad, sample);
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
    padTarget = selectedPad();
    $('import-target').textContent = target === null ? 'Sample Editor · working sample' : 'PAD ' + padLabel(target);
    $('import-error').textContent = '';
    $('import-url').value = '';
    $('find-tools').hidden = !find;
    dialog.classList.toggle('find-dialog', find);
    $('import-factory').hidden = !find;
    $('import-link-options').open = !find;
    dialogTitle.textContent = find ? 'Import Sample' : target === null ? 'Import to editor' : 'Import to pad';
    finder.reset();
    if (find) dialog.querySelectorAll('details').forEach((section) => { section.open = false; });
    onOpen?.();
    dialog.showModal();
    dialog.scrollTop = 0;
    (find && !mic ? dialogTitle : $(mic ? 'live-start' : 'import-local')).focus({ preventScroll: true });
  }
  $('import').addEventListener('click', () => open(false));
  $('find-sample').addEventListener('click', () => { if (!active) open(true); });
  $('record-pad').addEventListener('click', () => { if (!active) open(true, true); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    finder.close();
    stopPreview();
    if (active?.remote) active.controller.abort();
    if (search?.loading) {
      search.controller.abort();
      search = undefined;
      more.hidden = true;
      $('import-search-status').textContent = results.children.length ? 'Search again to load more sounds.' : '';
    }
    if (!results.children.length) $('import-search-status').textContent = '';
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

  async function loadMore(session) {
    if (session.loading || search !== session) return;
    session.loading = true;
    more.disabled = true;
    more.hidden = false;
    $('import-search-status').textContent = session.seen.size ? 'Loading more sounds…' : 'Searching…';
    const providers = [
      ['Commons', searchCommonsPage],
      ['Openverse', searchOpenversePage],
    ].filter(([name]) => session.cursors[name] !== null);
    await Promise.all(providers.map(async ([name, searchCatalog]) => {
      try {
        const { matches, next } = await searchCatalog(session.query, session.controller.signal, session.cursors[name]);
        if (search !== session || session.controller.signal.aborted) return;
        session.cursors[name] = next;
        session.unavailable.delete(name);
        for (const { filename, media, source } of matches) {
          if (session.seen.has(media)) continue;
          session.seen.add(media);
          addResult(results, { filename, source, async getSample(signal) {
            const { bytes } = await downloadSample(media, signal);
            if (signal.aborted) throw signal.reason;
            const sample = await decodeRemote(bytes, filename, media, signal);
            return { ...sample, source };
          } });
        }
      } catch {
        if (search === session && !session.controller.signal.aborted) session.unavailable.add(name);
      }
    }));
    if (search !== session || session.controller.signal.aborted) return;
    session.loading = false;
    more.disabled = false;
    more.hidden = Object.values(session.cursors).every((cursor) => cursor === null);
    more.textContent = session.unavailable.size ? 'Load more / retry' : 'Load more';
    const unavailable = [...session.unavailable];
    const message = unavailable.length ? unavailable.join(' and ') +
      (unavailable.length === 1 ? ' is' : ' are') + ' unavailable. Try again.' : '';
    $('import-search-status').textContent = (session.seen.size
      ? session.seen.size + ' sounds · Preview or send to the editor.'
      : unavailable.length ? '' : 'No compatible sounds found.') + (message ? ' ' + message : '');
  }

  more.addEventListener('click', () => { if (search) void loadMore(search); });
  $('import-search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const query = $('import-query').value.trim();
    if (!query) return;
    search?.controller.abort();
    stopPreview();
    search = { query, controller: new AbortController(), seen: new Set(),
      cursors: { Commons: undefined, Openverse: 1 }, unavailable: new Set(), loading: false };
    $('import-error').textContent = '';
    results.replaceChildren();
    void loadMore(search);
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
