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

// Name-based grouping leaves unrecognized sounds in Other rather than guessing.
export function sampleType(name, category = '') {
  const text = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[_-]+/g, ' ').replace(/lo0p/g, 'loop');
  if (/\b(loop|groove|break|breakbeat|drum fill|drums? funk|drum beat)\b|\bdrums?\b.*\bcassette\b/.test(text)) return 'Loops & breaks';
  if (/\b(kick|bass drum|bd|kd)(?:\b|(?=\d))/.test(text)) return 'Kicks';
  if (/\b(snare(?:drum)?|snr|rimshot|sidestick)(?:\b|(?=\d))/.test(text)) return 'Snares & rims';
  if (/\b(claps?|clp)(?:\b|(?=\d))/.test(text)) return 'Claps';
  if (/\b(hi[ -]?hats?|hats?|hh)(?:\b|(?=\d))/.test(text)) return 'Hi-hats';
  if (/\b(808|bass|sub)\b/.test(text)) return 'Bass & 808';
  if (/\b(cymbal|ride|crash|shaker|tambourine|cowbell|[hlm]?tom|[hlm]?conga|maracas?|bell|snap|perc|percussion|prc|rim)\b/.test(text)) return 'Percussion';
  if (/\b(piano|keys?|guitar|chord|synth|epiano|melody|melodic|pluck)\b/.test(text)) return 'Instruments & melodies';
  if (category === 'Drum loops') return 'Loops & breaks';
  return 'Other';
}

export function groupBySampleType(items) {
  const groups = new Map();
  for (const item of items) {
    const type = sampleType(item.name, item.category);
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(item);
  }
  return [...groups].sort(([a], [b]) => a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b));
}

export function bankPackParts(pack) {
  const items = pack.items ?? pack.samples.map((sample) => ({ name: sample.name, getSample: () => sample }));
  return Array.from({ length: Math.ceil(items.length / BANK_SIZE) }, (_, index) => ({
    name: pack.name + (items.length > BANK_SIZE ? ' · ' + (index + 1) : ''),
    items: items.slice(index * BANK_SIZE, (index + 1) * BANK_SIZE),
  }));
}

export function connectSoundPacks({ onOpen, $, factory, curated = [], preview, install, installPack, getSelected, getBank, resetKit, announce, padName, targetVersion }) {
  const dialog = $('sound-packs-dialog');
  const input = $('pack-files');
  const list = $('sound-packs-list');
  const status = $('packs-status');
  const viewSwitch = $('pack-view');
  const replaceDialog = $('pack-replace-confirm');
  let voice, previewController, loadController, activeRow;
  let previewId = 0, loadId = 0;
  let added = [];
  let importing = false;
  let mode = 'packs';
  let opening = false;
  const kitSelect = $('kit-select');
  const kitPacks = new Map();

  function refreshKitPacks() {
    kitSelect.querySelectorAll('[data-library-packs]').forEach((node) => node.remove());
    kitPacks.clear();
    const collections = [...curated, { category: 'My packs', packs: added }];
    let number = 0;
    for (const { category, packs } of collections) {
      if (!packs.length) continue;
      const group = document.createElement('optgroup');
      group.label = category;
      group.dataset.libraryPacks = '';
      for (const pack of packs) for (const part of bankPackParts(pack)) {
        const id = 'pack:' + number++;
        kitPacks.set(id, part);
        group.append(new Option(part.name + ' (' + part.items.length + ')', id));
      }
      kitSelect.append(group);
    }
  }
  refreshKitPacks();
  useStore('readonly', (packs) => packs.getAll()).then((packs) => {
    added = packs;
    refreshKitPacks();
  }).catch(() => {});
  kitSelect.addEventListener('change', async () => {
    const pack = kitPacks.get(kitSelect.value);
    if (!pack) return;
    resetKit();
    if (loadController) return;
    const targetBank = getBank();
    const targets = packTargets(targetBank * BANK_SIZE, pack.items.length);
    const occupied = targets.filter((pad) => padName(pad));
    const versions = targets.map(targetVersion);
    const range = padLabel(targets[0]) + '–' + padLabel(targets[targets.length - 1]);
    const id = ++loadId;
    const controller = loadController = new AbortController();
    kitSelect.disabled = true;
    try {
      const warning = occupied.length ? ' Existing sounds will be replaced on: ' + occupied.map(padLabel).join(', ') + '.' : ' All target pads are empty.';
      if (!await confirmAssignment('Load ' + pack.name + '?', pack.items.length + ' sounds will fill ' + range + '.' + warning, 'Load pack')) return;
      const samples = [];
      for (const item of pack.items) {
        samples.push(await item.getSample(controller.signal));
        if (id !== loadId || getBank() !== targetBank) { announce('Bank changed; pack was not loaded.'); return; }
      }
      if (targets.some((pad, index) => targetVersion(pad).some((value, i) => value !== versions[index][i]))) {
        announce('A target pad changed; pack was not loaded.');
        return;
      }
      installPack(samples.map((sample, index) => ({ sample, pad: targets[index] })));
      announce('Loaded ' + pack.name + ' on ' + range + '.');
    } catch (error) {
      if (error.name !== 'AbortError') announce(error.message || 'Could not load this pack.');
    } finally {
      if (id === loadId) loadController = undefined;
      kitSelect.disabled = false;
      resetKit();
    }
  });

  function targetControl(label) {
    const controls = document.createElement('span');
    controls.className = 'pack-destination';
    const selected = getSelected();
    const pad = document.createElement('select');
    pad.setAttribute('aria-label', 'Pad for ' + label);
    for (let i = 0; i < BANK_SIZE; i++) pad.add(new Option(String(i + 1).padStart(2, '0'), i));
    pad.value = String(selected % BANK_SIZE);
    const bank = document.createElement('select');
    bank.setAttribute('aria-label', 'Bank for ' + label);
    BANKS.forEach((letter, i) => bank.add(new Option(letter, i)));
    bank.value = String(bankOf(selected));
    const padLabelNode = document.createElement('label');
    padLabelNode.className = 'pack-dest-pad';
    padLabelNode.title = 'Choose pad';
    padLabelNode.append('▦', pad);
    const bankLabelNode = document.createElement('label');
    bankLabelNode.className = 'pack-dest-bank';
    bankLabelNode.title = 'Choose bank';
    bankLabelNode.append('▤', bank);
    controls.append(padLabelNode, bankLabelNode);
    return { controls, destination: () => Number(bank.value) * BANK_SIZE + Number(pad.value) };
  }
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
    activeRow?.classList.remove('is-previewing');
    activeRow = undefined;
    previewController?.abort();
    previewController = undefined;
    try { voice?.release(); } catch { /* It may have already ended. */ }
    voice = undefined;
  }
  $('pack-stop-preview').addEventListener('click', () => { stopPreview(); status.textContent = 'Preview stopped.'; });
  function sampleRow(item, showOrigin = false) {
    const row = document.createElement('div');
    row.className = 'pack-sample';
    const play = document.createElement('button');
    play.type = 'button'; play.className = 'pack-sample-name';
    play.append(document.createTextNode(item.filename ?? item.name));
    if (showOrigin && item.origin) {
      const origin = document.createElement('small');
      origin.textContent = item.origin;
      play.append(origin);
    }
    const itemLabel = item.name + (showOrigin && item.origin ? ' · ' + item.origin : '');
    play.setAttribute('aria-label', 'Preview ' + itemLabel);
    play.title = 'Preview ' + item.name;
    play.addEventListener('click', async () => {
      stopPreview();
      const id = previewId;
      const controller = previewController = new AbortController();
      status.textContent = 'Preparing preview: ' + item.name + '…';
      try {
        const sample = await item.getSample(controller.signal);
        if (id !== previewId || !dialog.open) return;
        const next = await preview(sample, () => {
          if (id === previewId) {
            activeRow?.classList.remove('is-previewing');
            activeRow = undefined;
            voice = undefined;
            status.textContent = 'Preview finished.';
          }
        });
        if (id !== previewId || !dialog.open) { try { next?.release(); } catch {} }
        else { voice = next; activeRow = row; row.classList.add('is-previewing'); status.textContent = 'Previewing ' + item.name + '.'; }
      } catch (error) { if (id === previewId && error.name !== 'AbortError') status.textContent = error.message || 'Could not preview this sound.'; }
    });
    const target = targetControl(itemLabel);
    const send = document.createElement('button');
    send.type = 'button'; send.className = 'pack-send'; send.textContent = '→';
    send.setAttribute('aria-label', 'Send ' + itemLabel + ' to selected pad');
    send.addEventListener('click', async () => {
      if (loadController) return;
      stopPreview();
      const pad = target.destination();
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
    row.append(play, target.controls, send);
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
    const items = pack.items ?? pack.samples.map((sample) => ({ name: sample.name, filename: sample.filename, source: sample.source, getSample: () => sample }));
    heading.textContent = pack.name + '  /  ' + items.length + ' sounds';
    folder.append(heading);
    folder.addEventListener('toggle', () => {
      if (!folder.open || folder.dataset.ready) return;
      const contents = document.createElement('div');
      contents.className = 'pack-samples';
      const tools = document.createElement('div');
      tools.className = 'pack-folder-tools';
      const target = targetControl(pack.name);
      const sendAll = document.createElement('button');
      sendAll.type = 'button'; sendAll.className = 'pack-send-all'; sendAll.textContent = '→ Send whole pack';
      sendAll.setAttribute('aria-label', 'Send whole pack ' + pack.name);
      sendAll.addEventListener('click', async () => {
        if (loadController) return;
        stopPreview();
        const start = target.destination();
        const targets = packTargets(start, items.length);
        if (!targets) {
          status.textContent = 'Not enough pads from ' + padLabel(start) + '. Choose an earlier starting pad.';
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
      if (!pack.typeGroup) {
        const batch = document.createElement('div');
        batch.className = 'pack-batch';
        batch.append(target.controls, sendAll);
        tools.append(batch);
      }
      tools.append(packCredits(items));
      contents.append(tools, ...items.map((item) => sampleRow(item, pack.typeGroup)));
      if (added.includes(pack)) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'secondary pack-remove'; remove.textContent = 'Remove local pack';
        remove.addEventListener('click', async () => {
          try {
            await useStore('readwrite', (packs) => packs.delete(pack.id));
            added = added.filter(({ id }) => id !== pack.id);
            refreshKitPacks();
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
    let sections;
    if (mode === 'types') {
      const collections = [...factory, ...curated.flatMap(({ packs }) => packs), ...added];
      const all = collections.flatMap((pack) => (pack.items ?? pack.samples.map((sample) => ({
        name: sample.name, filename: sample.filename, source: sample.source, getSample: () => sample,
      }))).map((item) => ({ ...item, origin: pack.name })));
      sections = groupBySampleType(all).map(([name, items]) => packFolder({ name, items, typeGroup: true }));
    } else {
      sections = [group('Factory kits', factory), ...curated.map(({ category, packs }) => group(category, packs))];
      if (added.length) sections.push(group('My packs', added));
      for (const section of sections) section.open = opened.has(section.firstChild.textContent);
    }
    list.replaceChildren(...sections);
  }
  viewSwitch.addEventListener('change', () => {
    mode = viewSwitch.value;
    dialog.querySelectorAll('[data-pack-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.packMode === mode)));
    render();
  });
  dialog.querySelectorAll('[data-pack-mode]').forEach((button) => button.addEventListener('click', () => {
    viewSwitch.value = button.dataset.packMode;
    viewSwitch.dispatchEvent(new Event('change'));
  }));
  $('kit-library').addEventListener('click', async () => {
    if (opening || dialog.open) return;
    opening = true;
    let message = 'Choose a folder and a sound.';
    try { added = await useStore('readonly', (packs) => packs.getAll()); refreshKitPacks(); }
    catch { message = 'Local pack storage is unavailable. Built-in packs are still ready.'; }
    finally { opening = false; }
    status.textContent = message;
    render();
    onOpen?.();
    dialog.showModal();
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
        sample.filename = file.name;
        bytes += sample.channels.reduce((size, data) => size + data.byteLength, 0);
        if (bytes > 25 * 1024 * 1024) throw new Error('Decoded pack exceeds 25 MB. Choose shorter audio files.');
        samples.push(sample);
      }
      const pack = { id: crypto.randomUUID(), name: samples[0].name + (samples.length > 1 ? ' pack' : ''), samples };
      await useStore('readwrite', (packs) => packs.add(pack));
      added.push(pack);
      refreshKitPacks();
      render();
      status.textContent = 'Pack saved on this device.';
    } catch (error) { status.textContent = error.message || 'Could not import this pack.'; }
    finally { importing = false; input.disabled = false; }
  });
}
