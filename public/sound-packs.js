import { decodeSample, MAX_BYTES } from './sample-import.js';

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

export function connectSoundPacks({ $, factory, preview, install, bankLabel }) {
  const dialog = $('sound-packs-dialog');
  const input = $('pack-files');
  const list = $('sound-packs-list');
  const status = $('packs-status');
  let voice;
  let previewId = 0;
  let added = [];
  let importing = false;

  function stopPreview() { previewId++; voice?.release(); voice = undefined; }
  function render() {
    list.replaceChildren(...[...factory, ...added].map((pack) => {
      const row = document.createElement('div');
      row.className = 'pack-row';
      const title = document.createElement('strong');
      title.textContent = pack.name + (pack.samples ? ' · ' + pack.samples.length + ' sounds' : pack.bpm ? ' · ' + pack.bpm + ' BPM' : '');
      const demo = document.createElement('button');
      demo.type = 'button'; demo.className = 'secondary'; demo.textContent = 'Preview'; demo.title = pack.desc || pack.name;
      demo.addEventListener('click', async () => {
        stopPreview();
        const id = previewId;
        try {
          const next = await preview(pack.samples?.[0] ?? pack.sample());
          if (id !== previewId) next?.release();
          else voice = next;
        } catch (error) { status.textContent = error.message; }
      });
      const apply = document.createElement('button');
      apply.type = 'button'; apply.className = 'secondary'; apply.textContent = 'Load into ' + bankLabel();
      apply.addEventListener('click', () => {
        const message = install(pack);
        if (message) status.textContent = message;
        else dialog.close();
      });
      row.append(title, demo, apply);
      if (pack.samples) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'secondary'; remove.textContent = 'Remove';
        remove.addEventListener('click', async () => {
          try {
            await useStore('readwrite', (packs) => packs.delete(pack.id));
            added = added.filter(({ id }) => id !== pack.id);
            render();
          } catch { status.textContent = 'Could not remove the saved pack.'; }
        });
        row.append(remove);
      }
      return row;
    }));
  }
  $('kit-library').addEventListener('click', async () => {
    status.textContent = 'Choose a pack for bank ' + bankLabel() + '. Existing project samples are kept.';
    render();
    dialog.showModal();
    try { added = await useStore('readonly', (packs) => packs.getAll()); render(); }
    catch { status.textContent = 'Local pack storage is unavailable. Factory packs are still ready.'; }
  });
  dialog.addEventListener('close', stopPreview);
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
