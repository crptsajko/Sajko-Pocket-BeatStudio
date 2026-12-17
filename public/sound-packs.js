import { decodeSample, MAX_BYTES } from './sample-import.js';
import { BANKS, BANK_SIZE, PAD_COUNT, bankOf, padLabel } from './banks.js';

function store() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sajo-sound-packs', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packs', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function useStore(mode, use) {
  const db = await store();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('packs', mode);
      const request = use(tx.objectStore('packs'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export function packTargets(start, count) {
  if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 1 || start + count > PAD_COUNT) return null;
  return Array.from({ length: count }, (_, i) => start + i);
}

export function connectSoundPacks({ $, factory, curated = [], preview, install, installPack, getSelected, padName }) {
  const dialog = $('sound-packs-dialog');
  const input = $('pack-files');
  const list = $('sound-packs-list');
  const status = $('packs-status');
  const bankSelect = $('pack-bank');
  const padSelect = $('pack-pad');
  const replaceDialog = $('pack-replace-confirm');
  let voice, previewController, loadController;
  let previewId = 0, loadId = 0;
  let added = [];
  let importing = false;

  BANKS.forEach((bank, index) => bankSelect.add(new Option(bank, index)));
  function updatePads(slot = Number(padSelect.value) || 0) {
    padSelect.replaceChildren(...Array.from({ length: BANK_SIZE }, (_, i) =>
      new Option(padLabel(Number(bankSelect.value) * BANK_SIZE + i), i)));
    padSelect.value = String(slot);
  }
  bankSelect.addEventListener('change', () => updatePads());
  function destination() { return Number(bankSelect.value) * BANK_SIZE + Number(padSelect.value); }
  function confirmAssignment(title, description, button) {
    $('pack-replace-title').textContent = title;
    $('pack-replace-description').textContent = description;
    $('pack-replace-accept').textContent = button;
    replaceDialog.returnValue = '';
    return new Promise((resolve) => {
      replaceDialog.addEventListener('close', () => resolve(replaceDialog.returnValue === 'replace'), { once: true });
      replaceDialog.showModal();
    });
  }
  function stopPreview() {
    previewId++;
    previewController?.abort();
    previewController = undefined;
    try { voice?.release(); } catch { /* It may have already ended. */ }
    voice = undefined;
  }
  $('pack-stop-preview').addEventListener('click', () => { stopPreview(); status.textContent = 'Preview stopped.'; });
  function sampleRow(item) {
    const row = document.createElement('div');
    row.className = 'pack-sample';
    const play = document.createElement('button');
    play.type = 'button'; play.className = 'pack-sample-name'; play.textContent = item.name;
    play.setAttribute('aria-label', 'Preview ' + item.name);
    play.title = 'Preview ' + item.name;
    play.addEventListener('click', async () => {
      stopPreview();
      const id = previewId;
      const controller = previewController = new AbortController();
      status.textContent = 'Preparing preview: ' + item.name + '…';
      try {
        const sample = await item.getSample(controller.signal);
        if (id !== previewId || !dialog.open) return;
        const next = await preview(sample);
        if (id !== previewId || !dialog.open) { try { next?.release(); } catch {} }
        else { voice = next; status.textContent = 'Previewing ' + item.name + '.'; }
      } catch (error) { if (id === previewId && error.name !== 'AbortError') status.textContent = error.message || 'Could not preview this sound.'; }
    });
    const send = document.createElement('button');
    send.type = 'button'; send.className = 'pack-send'; send.textContent = '→';
    send.setAttribute('aria-label', 'Send ' + item.name + ' to selected pad');
    send.addEventListener('click', async () => {
      if (loadController) return;
      stopPreview();
      const pad = destination();
      const id = ++loadId;
      const controller = loadController = new AbortController();
      send.disabled = true;
      status.textContent = 'Loading ' + item.name + ' to ' + padLabel(pad) + '…';
      try {
        const sample = await item.getSample(controller.signal);
        if (id !== loadId || !dialog.open) return;
        const existing = padName(pad);
        if (existing && !await confirmAssignment('Replace pad sound?', 'Replace ' + existing + ' on ' + padLabel(pad) + '?', 'Replace sound')) {
          if (id === loadId) status.textContent = 'Pad ' + padLabel(pad) + ' was left unchanged.';
          return;
        }
        if (id !== loadId || !dialog.open) return;
        install(sample, pad);
        status.textContent = 'Loaded ' + item.name + ' on ' + padLabel(pad) + '.';
      } catch (error) { if (id === loadId && error.name !== 'AbortError') status.textContent = error.message || 'Could not load this sound.'; }
      finally { if (id === loadId) loadController = undefined; send.disabled = false; }
    });
    row.append(play, send);
    return row;
  }
  function packCredits(items) {
    const credits = document.createElement('details');
    credits.className = 'pack-credits';
    const heading = document.createElement('summary');
    heading.textContent = 'Credits & licenses';
    credits.append(heading);
    const names = document.createElement('ul');
    for (const item of items) {
      const source = item.source;
      if (!source) continue;
      const entry = document.createElement('li');
      entry.append(document.createTextNode(item.name + ' · ' + [source.creator, source.license].filter(Boolean).join(' · ')));
      if (source.url) {
        try {
          const url = new URL(source.url);
          if (url.protocol === 'https:' || url.protocol === 'http:') {
            const link = document.createElement('a');
            link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Source';
            entry.append(' · ', link);
          }
        } catch { /* A missing or invalid source link is not navigable. */ }
      }
      names.append(entry);
    }
    if (names.childElementCount) credits.append(names);
    else {
      const note = document.createElement('p');
      note.textContent = 'Source information not provided.';
      credits.append(note);
    }
    return credits;
  }
  function packFolder(pack) {
    const folder = document.createElement('details');
    folder.className = 'pack-folder';
    const heading = document.createElement('summary');
    const items = pack.items ?? pack.samples.map((sample) => ({ name: sample.name, source: sample.source, getSample: () => sample }));
    heading.textContent = pack.name + '  /  ' + items.length + ' sounds';
    folder.append(heading);
    folder.addEventListener('toggle', () => {
      if (!folder.open || folder.dataset.ready) return;
      const contents = document.createElement('div');
      contents.className = 'pack-samples';
      const tools = document.createElement('div');
      tools.className = 'pack-folder-tools';
      const sendAll = document.createElement('button');
      sendAll.type = 'button'; sendAll.className = 'pack-send-all'; sendAll.textContent = '→ Send whole pack';
      sendAll.setAttribute('aria-label', 'Send whole pack ' + pack.name);
      sendAll.addEventListener('click', async () => {
        if (loadController) return;
        stopPreview();
        const targets = packTargets(destination(), items.length);
        if (!targets) {
          status.textContent = 'Not enough pads from ' + padLabel(destination()) + '. Choose an earlier starting pad.';
          return;
        }
        const id = ++loadId;
        const controller = loadController = new AbortController();
        sendAll.disabled = true;
        const occupied = targets.filter((pad) => padName(pad));
        try {
          const range = padLabel(targets[0]) + '–' + padLabel(targets[targets.length - 1]);
          const warning = occupied.length ? ' Existing sounds will be replaced on: ' + occupied.map(padLabel).join(', ') + '.' : ' All target pads are empty.';
          if (!await confirmAssignment('Send whole pack?', items.length + ' sounds will fill ' + range + ' in order, across banks when needed.' + warning, 'Send pack')) {
            if (id === loadId) status.textContent = 'Pack was not loaded.';
            return;
          }
          if (id !== loadId || !dialog.open) return;
          const samples = [];
          for (let i = 0; i < items.length; i++) {
            status.textContent = 'Preparing ' + (i + 1) + '/' + items.length + ': ' + items[i].name + '…';
            samples.push(await items[i].getSample(controller.signal));
            if (id !== loadId || !dialog.open) return;
          }
          installPack(samples.map((sample, i) => ({ sample, pad: targets[i] })));
          status.textContent = 'Loaded ' + items.length + ' sounds on ' + range + '.';
        } catch (error) {
          if (id === loadId && error.name !== 'AbortError') status.textContent = error.message || 'Could not load this pack.';
        } finally {
          if (id === loadId) loadController = undefined;
          sendAll.disabled = false;
        }
      });
      tools.append(sendAll, packCredits(items));
      contents.append(tools, ...items.map(sampleRow));
      if (added.includes(pack)) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'secondary pack-remove'; remove.textContent = 'Remove local pack';
        remove.addEventListener('click', async () => {
          try {
            await useStore('readwrite', (packs) => packs.delete(pack.id));
            added = added.filter(({ id }) => id !== pack.id);
            render();
            status.textContent = 'Local pack removed.';
          } catch { status.textContent = 'Could not remove the saved pack.'; }
        });
        contents.append(remove);
      }
      folder.append(contents);
      folder.dataset.ready = 'true';
    });
    return folder;
  }
  function group(name, packs) {
      const folder = document.createElement('details');
      folder.className = 'pack-category';
      const heading = document.createElement('summary');
      heading.textContent = name + '  /  ' + packs.length + ' folders';
      folder.append(heading, ...packs.map(packFolder));
      return folder;
  }
  function render() {
    const opened = new Set([...list.querySelectorAll('.pack-category[open] > summary')].map((summary) => summary.textContent));
    const sections = [group('Factory kits', factory), ...curated.map(({ category, packs }) => group(category, packs))];
    if (added.length) {
      const local = group('My packs', added);
      local.dataset.localPacks = 'true';
      sections.push(local);
    }
    for (const section of sections) section.open = opened.has(section.firstChild.textContent);
    list.replaceChildren(...sections);
  }
  $('kit-library').addEventListener('click', async () => {
    const selected = getSelected();
    bankSelect.value = String(bankOf(selected));
    updatePads(selected % BANK_SIZE);
    status.textContent = 'Choose a folder and a sound.';
    render();
    dialog.showModal();
    try {
      added = await useStore('readonly', (packs) => packs.getAll());
      if (dialog.open && added.length) {
        list.querySelector('[data-local-packs]')?.remove();
        const local = group('My packs', added);
        local.dataset.localPacks = 'true';
        list.append(local);
      }
    }
    catch { status.textContent = 'Local pack storage is unavailable. Built-in packs are still ready.'; }
  });
  dialog.addEventListener('close', () => {
    stopPreview(); loadId++; loadController?.abort(); loadController = undefined;
  });
  input.addEventListener('change', async () => {
    const files = [...input.files];
    input.value = '';
    if (!files.length || importing) return;
    if (files.length > 16 || files.reduce((size, file) => size + file.size, 0) > MAX_BYTES) {
      status.textContent = 'Choose up to 16 files totalling 25 MB.'; return;
    }
    importing = true;
    input.disabled = true;
    try {
      const samples = [];
      let bytes = 0;
      for (const file of files) {
        status.textContent = 'Preparing ' + file.name + '…';
        const sample = await decodeSample(await file.arrayBuffer(), file.name);
        bytes += sample.channels.reduce((size, data) => size + data.byteLength, 0);
        if (bytes > 25 * 1024 * 1024) throw new Error('Decoded pack exceeds 25 MB. Choose shorter audio files.');
        samples.push(sample);
      }
      const pack = { id: crypto.randomUUID(), name: samples[0].name + (samples.length > 1 ? ' pack' : ''), samples };
      await useStore('readwrite', (packs) => packs.add(pack));
      added.push(pack);
      render();
      status.textContent = 'Pack saved on this device.';
    } catch (error) { status.textContent = error.message || 'Could not import this pack.'; }
    finally { importing = false; input.disabled = false; }
  });
}
