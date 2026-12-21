import { bankOf, BANKS, BANK_SIZE, padLabel, padSlots } from './banks.js';
import { listStudioItems, readStudioItem, writeStudioItem, deleteStudioItem, writeProject } from './storage.js?v=studio.1';
import { readProjectFile, writeProjectFile } from './project-file.js?v=studio.1';
import { newProjectId, projectAddress } from './project-menu.js?v=setup.1';

const localSample = ({ cutSource, ...sample }) => sample;

export function packBank(project, bank, sampleFor) {
  return padSlots(bank).flatMap((pad, slot) => {
    const sample = sampleFor(pad);
    if (!sample) return [];
    const settings = { ...project.settings[pad] };
    if (settings.layers) settings.layers = settings.layers.filter((layer) => bankOf(layer) === bank).map((layer) => layer % BANK_SIZE);
    return [{ slot, sample: localSample(sample), settings, fx: project.mix?.pads?.[pad] }];
  });
}

export function connectPersonalLibrary({ $, db, project, projectId, selected, bank, sampleFor, install, preview, beforeOpen, announce, save }) {
  const studio = $('personal-dialog');
  const versions = $('versions-dialog');
  let audition, previewRequest = 0;
  function stopAudition() {
    previewRequest++;
    audition?.release();
    audition = undefined;
  }
  studio.addEventListener('close', stopAudition);
  for (const id of ['personal-open', 'versions-open', 'clip-favorite']) $(id).disabled = !db;
  if (!db) return;
  const status = (id, message) => { $(id).textContent = message; };
  const run = (statusId, action) => async () => {
    try { await action(); }
    catch (error) { status(statusId, error.message || 'Could not access local storage.'); }
  };
  function button(label, handle) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'secondary';
    node.textContent = label;
    node.addEventListener('click', handle);
    return node;
  }
  async function persist(kind, name, payload) {
    const item = { id: newProjectId(), kind, name, updated: Date.now(), ...(kind === 'version' && { projectId }) };
    await writeStudioItem(db, item, payload);
  }
  async function favorite(sample) {
    await persist('favorite', sample.name || 'Sample', localSample(sample));
    announce('Added to favorite samples.');
  }
  async function render(dialog) {
    const isVersions = dialog === versions;
    const statusId = isVersions ? 'version-status' : 'personal-status';
    const items = await listStudioItems(db);
    const list = $(isVersions ? 'version-list' : 'personal-list');
    const rows = items.filter((item) => isVersions ? item.kind === 'version' && item.projectId === projectId : item.kind !== 'version');
    list.replaceChildren(...rows.map((item) => {
      const row = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = item.name + (item.kind === 'kit' ? ' · Kit' : '');
      row.append(title);
      if (item.kind === 'favorite') {
        row.append(button('Listen', run(statusId, async () => {
          stopAudition();
          const request = previewRequest;
          const sample = await readStudioItem(db, item.id);
          if (!sample || request !== previewRequest) return;
          const voice = await preview(sample);
          if (request === previewRequest) audition = voice;
          else voice.release();
        })));
      }
      row.append(button(item.kind === 'version' ? 'Open as copy' : item.kind === 'favorite' ? 'Load to pad' : 'Replace current bank', run(statusId, async () => {
        const pad = selected(), destination = bank();
        if (item.kind === 'kit' && !confirm('Replace all sounds in bank ' + BANKS[destination] + ' with ' + item.name + '?')) return;
        if (item.kind === 'favorite' && sampleFor(pad) && !confirm('Replace the sound on ' + padLabel(pad) + '?')) return;
        const data = await readStudioItem(db, item.id);
        if (!data) { status(statusId, 'This item was removed.'); return; }
        if (item.kind === 'version') {
          if (!await save()) throw new Error('Could not save the current project.');
          const copy = readProjectFile(await data.arrayBuffer());
          copy.name = (copy.name + ' · ' + item.name).slice(0, 48);
          const id = newProjectId();
          await writeProject(db, id, copy);
          location.assign(projectAddress(id));
          return;
        }
        if (item.kind === 'favorite') install([{ pad, sample: data }]);
        else install(data.map(({ slot, sample, settings, fx }) => ({
          pad: destination * BANK_SIZE + slot, sample, settings: { ...settings, layers: settings.layers?.map((i) => destination * BANK_SIZE + i) }, fx,
        })), destination);
        dialog.close();
        announce('Loaded ' + item.name + '.');
      })));
      row.append(button('Rename', run(statusId, async () => {
        const name = prompt('New name', item.name)?.trim().slice(0, 48);
        if (!name) return;
        await writeStudioItem(db, { ...item, name });
        await render(dialog);
      })), button('Remove', run(statusId, async () => {
        if (!confirm('Remove ' + item.name + '?')) return;
        stopAudition();
        await deleteStudioItem(db, item.id);
        await render(dialog);
      })));
      return row;
    }));
    if (!rows.length) {
      const row = document.createElement('li');
      row.textContent = isVersions ? 'No named versions for this project yet.' : 'No favorites or kits saved yet.';
      list.append(row);
    }
  }
  $('personal-open').addEventListener('click', run('personal-status', async () => {
    beforeOpen();
    $('favorite-current').disabled = !sampleFor(selected());
    status('personal-status', 'Target: ' + padLabel(selected()) + ' · Bank ' + BANKS[bank()]);
    studio.showModal();
    await render(studio);
  }));
  $('favorite-current').addEventListener('click', run('personal-status', async () => {
    const sample = sampleFor(selected());
    if (sample) await favorite(sample);
    await render(studio);
  }));
  $('kit-name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void run('personal-status', async () => {
      const name = $('kit-name').value.trim();
      const entries = packBank(project, bank(), sampleFor);
      if (!name || !entries.length) throw new Error('Name the kit and load at least one sound first.');
      await persist('kit', name, entries);
      $('kit-name').value = '';
      await render(studio);
    })();
  });
  $('versions-open').addEventListener('click', run('version-status', async () => {
    beforeOpen();
    versions.showModal();
    await render(versions);
  }));
  $('version-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void run('version-status', async () => {
      const name = $('version-name').value.trim();
      if (!name) throw new Error('Enter a version name.');
      await persist('version', name, writeProjectFile(project));
      $('version-name').value = '';
      status('version-status', 'Version saved.');
      await render(versions);
    })();
  });
  return favorite;
}
