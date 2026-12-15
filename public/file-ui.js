import { encodeWav, renderAudio } from './audio.js?v=0.11.0';
import { encodeMp3 } from './encode-mp-three.js';
import { MAX_PROJECT_FILE, readProjectFile, writeProjectFile } from './project-file.js?v=0.12.0';
import { newProjectId, projectAddress } from './project-menu.js?v=0.11.0';
import { writeProject } from './storage.js?v=0.11.0';

const $ = (id) => document.getElementById(id);
const bridge = globalThis.SajoFiles;
const defaults = { format: 'wav', rate: 44100, bits: 16, kbps: 192 };
const rates = [44100, 48000, 96000];
const bitrates = [128, 192, 256, 320];

export function outputOptions(data = {}) {
  data ??= {};
  const format = data.format === 'mp3' ? 'mp3' : 'wav';
  const rate = rates.includes(data.rate) && (data.rate !== 96000 || format === 'wav') ? data.rate : defaults.rate;
  return { format, rate, bits: data.bits === 24 ? 24 : 16, kbps: bitrates.includes(data.kbps) ? data.kbps : defaults.kbps };
}

function createFileTarget(dialog, link, nativeButton) {
  let url;
  let nativeGeneration = 0;
  function clear() {
    nativeGeneration++;
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    link.hidden = nativeButton.hidden = true;
    link.removeAttribute('href');
    nativeButton.onclick = null;
  }
  dialog.addEventListener('close', clear);
  function set(blob, filename, kind) {
    clear();
    if (!bridge?.saveFile && !(bridge && kind === 'wav')) {
      url = URL.createObjectURL(blob);
      link.href = url;
      link.download = filename;
      link.textContent = 'Download ' + filename;
      link.hidden = false;
      link.focus();
      return;
    }
    nativeButton.textContent = 'Save ' + filename;
    nativeButton.hidden = false;
    nativeButton.focus();
    nativeButton.onclick = async () => {
      nativeButton.disabled = true;
      const generation = nativeGeneration;
      try {
        const encoded = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        if (generation !== nativeGeneration) return;
        const opened = bridge.saveFile ? bridge.saveFile(filename, kind, encoded) : bridge.saveWav(filename, encoded);
        if (!opened) throw new Error('File is too large or another save is open.');
      } catch (error) {
        if (generation === nativeGeneration) $('notice').textContent = error.message || 'Could not prepare this file.';
      } finally {
        nativeButton.disabled = false;
      }
    };
  }
  return { set, clear };
}

function baseName(name) {
  return name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 44) || 'beat';
}

export function bindFileMenu(db) {
  const menu = $('file-menu');
  const closeMenu = () => { menu.open = false; };
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeMenu(); menu.querySelector('summary').focus(); }
  });
  document.addEventListener('click', (event) => { if (menu.open && !menu.contains(event.target)) closeMenu(); });
  $('open-project-file').addEventListener('click', () => {
    closeMenu();
    $('project-file-input').click();
  });
  $('menu-open-file').addEventListener('click', () => $('project-file-input').click());
  let beforeOpen = async () => true;
  let importing = false;
  $('project-file-input').addEventListener('change', async () => {
    const input = $('project-file-input');
    const file = input.files?.[0];
    input.value = '';
    if (!file || importing) return;
    const dialog = $('project-read');
    const message = $('project-read-message');
    importing = true;
    dialog.showModal();
    message.textContent = 'Reading project…';
    try {
      if (file.size > MAX_PROJECT_FILE) throw new Error('A SAJO project file can be up to 64 MB.');
      if (!db) throw new Error('Project storage is unavailable in this browser. Open SAJO directly in Chrome.');
      const imported = readProjectFile(await file.arrayBuffer());
      if (!dialog.open) return;
      if (!await beforeOpen()) throw new Error('Could not save the current project before switching.');
      if (!dialog.open) return;
      const id = newProjectId();
      await writeProject(db, id, imported);
      if (dialog.open) location.assign(projectAddress(id));
    } catch (error) {
      message.textContent = error.message || 'Could not open this project.';
    } finally { importing = false; }
  });
  $('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      const message = 'For full screen, open SAJO in your Chrome and press F11.';
      if ($('studio-workspace').hidden) $('menu-status').textContent = message;
      else $('notice').textContent = message;
    }
  });
  document.addEventListener('fullscreenchange', () => {
    $('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });
  return {
    closeMenu,
    attachSave(save) { beforeOpen = save; },
  };
}

export function connectProjectFiles({ project, getSample, isSong, mixHasAudio, onchange, files }) {
  files.attachSave(onchange.flush);
  for (const node of document.querySelectorAll('[data-project-file-action]')) node.hidden = false;
  const dialog = $('output-dialog');
  const saveDialog = $('project-file-save');
  const outputStatus = $('output-status');
  const exportButton = $('output-render');
  const out = createFileTarget(dialog, $('output-download'), $('output-native'));
  const saveTarget = createFileTarget(saveDialog, $('project-download'), $('project-native'));
  let renderToken = null;
  let mode;
  const format = $('output-format');
  const rate = $('output-rate');
  const bits = $('output-bits');
  const kbps = $('output-kbps');

  function values() {
    return outputOptions({ format: format.value, rate: +rate.value, bits: +bits.value, kbps: +kbps.value });
  }
  function sync(reset = false) {
    const options = values();
    $('output-rate-96').disabled = options.format === 'mp3';
    rate.value = options.rate;
    $('output-bit-field').hidden = options.format === 'mp3';
    $('output-kbps-field').hidden = options.format !== 'mp3';
    if (reset) {
      renderToken = null;
      exportButton.disabled = false;
      out.clear();
      outputStatus.textContent = '';
    }
  }
  function openOutput(next) {
    files.closeMenu();
    mode = next;
    const song = isSong();
    const settings = outputOptions(project.output);
    format.value = settings.format;
    rate.value = settings.rate;
    bits.value = settings.bits;
    kbps.value = settings.kbps;
    $('output-title').textContent = next === 'settings' ? 'Project settings' : 'Export audio';
    $('output-scope-field').hidden = next === 'settings';
    $('output-scope').value = song ? 'song' : 'pattern';
    exportButton.textContent = next === 'settings' ? 'Save settings' : 'Render audio';
    sync(true);
    dialog.showModal();
  }
  for (const node of [format, rate, bits, kbps, $('output-scope')]) node.addEventListener('change', () => sync(true));
  $('file-project-settings').addEventListener('click', () => openOutput('settings'));
  $('file-export').addEventListener('click', () => openOutput('export'));
  $('export').addEventListener('click', () => openOutput('export'));
  dialog.addEventListener('close', () => { renderToken = null; exportButton.disabled = false; });

  exportButton.addEventListener('click', async () => {
    if (renderToken) return;
    const options = values();
    project.output = options;
    onchange.queue();
    if (mode === 'settings') {
      outputStatus.textContent = 'Project export settings saved.';
      return;
    }
    const song = $('output-scope').value === 'song';
    if (!mixHasAudio(song)) {
      outputStatus.textContent = song ? 'Add audible clips in Sequence → Song, or choose Current pattern.'
        : 'Add a hit in Sequence → Steps, or open a template to export a beat.';
      return;
    }
    const scope = song ? 'song' : 'pattern-' + 'ABCD'[project.active];
    const filename = baseName(project.name) + '-' + scope + '.' + options.format;
    const token = {};
    renderToken = token;
    exportButton.disabled = true;
    out.clear();
    outputStatus.textContent = 'Rendering audio…';
    try {
      const audio = await renderAudio(project, getSample, { song, rate: options.rate });
      if (renderToken !== token) return;
      const blob = options.format === 'mp3'
        ? await encodeMp3(audio.channels, audio.rate, options.kbps, (fraction) => {
          if (renderToken === token) outputStatus.textContent = 'Encoding MP3… ' + Math.round(fraction * 100) + '%';
        }, () => renderToken !== token)
        : new Blob([encodeWav(audio.channels, audio.rate, options.bits)], { type: 'audio/wav' });
      if (renderToken !== token) return;
      outputStatus.textContent = 'Ready to save · ' + options.rate.toLocaleString() + ' Hz · ' +
        (options.format === 'mp3' ? options.kbps + ' kbps MP3' : options.bits + ' bit WAV') + ' · Stereo';
      out.set(blob, filename, options.format);
    } catch (error) {
      if (renderToken === token) outputStatus.textContent = 'Audio export failed. ' + (error.message || 'Try again.');
    } finally {
      if (renderToken === token) {
        renderToken = null;
        exportButton.disabled = false;
      }
    }
  });

  $('save-project-file').addEventListener('click', () => {
    files.closeMenu();
    saveDialog.showModal();
    const message = $('project-write-message');
    try {
      const blob = writeProjectFile(project);
      saveTarget.set(blob, baseName(project.name) + '.sajo', 'project');
      message.textContent = 'Includes the beat, settings and imported samples. Saved files require this version of SAJO or newer.';
    } catch (error) {
      message.textContent = error.message || 'Could not prepare the project file.';
    }
  });
}
