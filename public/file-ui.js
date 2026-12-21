import { encodeAiff, encodeMidi, audioEvents } from './export-formats.js?v=creative.4';
import { channelAudible } from './mix.js?v=creative.4';
import { padLabel } from './banks.js';
import { TICKS_PER_QUARTER } from './rhythm.js';
import { zipTracks } from './track-zip.js';
import { encodeWav, renderAudio } from './audio.js?v=creative.4';
import { encodeMp3 } from './encode-mp-three.js';
import { MAX_PROJECT_FILE, readProjectFile, writeProjectFile } from './project-file.js?v=creative.4';
import { newProjectId, projectAddress } from './project-menu.js?v=0.11.0';
import { writeProject } from './storage.js?v=sample-workflow.1';
import { icon } from './icons.js?v=menu.1';

const $ = (id) => document.getElementById(id);
const bridge = globalThis.SajoFiles;
const defaults = { format: 'wav', rate: 44100, bits: 16, kbps: 192 };
const rates = [44100, 48000, 96000];
const bitrates = [128, 192, 256, 320];

export function outputOptions(data = {}) {
  data ??= {};
  const format = ['mp3', 'aiff', 'midi'].includes(data.format) ? data.format : 'wav';
  const rate = rates.includes(data.rate) && (data.rate !== 96000 || format !== 'mp3') ? data.rate : defaults.rate;
  return { format, rate, bits: data.bits === 32 && format === 'wav' ? 32 : data.bits === 24 ? 24 : 16, kbps: bitrates.includes(data.kbps) ? data.kbps : defaults.kbps };
}

export function createFileTarget(dialog, link, nativeButton) {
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
      if (file.size > MAX_PROJECT_FILE) throw new Error('A SAJKO Pocket BeatStudio project file can be up to 64 MB.');
      if (!db) throw new Error('Project storage is unavailable in this browser. Open SAJKO Pocket BeatStudio directly in Chrome.');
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
      const message = 'For full screen, open SAJKO Pocket BeatStudio in your Chrome and press F11.';
      if ($('studio-workspace').hidden) $('menu-status').textContent = message;
      else $('notice').textContent = message;
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
    $('fullscreen').innerHTML = icon(document.fullscreenElement ? 'unfullscreen' : 'fullscreen');
    $('fullscreen').setAttribute('aria-label', label);
    $('fullscreen').title = label;
  });
  return {
    closeMenu,
    attachSave(save) { beforeOpen = save; },
  };
}

export function connectProjectFiles({ project, getSample, getName, isSong, mixHasAudio, onchange, files }) {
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
  const track = $('output-track');

  function values() {
    return outputOptions({ format: format.value, rate: +rate.value, bits: +bits.value, kbps: +kbps.value });
  }
  function sync(reset = false) {
    const options = values();
    $('output-rate-96').disabled = options.format === 'mp3';
    rate.value = options.rate;
    bits.value = options.bits;
    $('output-float').disabled = options.format !== 'wav';
    $('output-rate-field').hidden = options.format === 'midi';
    $('output-track-field').hidden = mode === 'settings' || !['wav', 'aiff'].includes(options.format);
    $('output-bit-field').hidden = !['wav', 'aiff'].includes(options.format);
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
    track.value = 'mix';
    exportButton.textContent = next === 'settings' ? 'Save settings' : 'Render audio';
    sync(true);
    dialog.showModal();
  }
  for (const node of [format, rate, bits, kbps, track, $('output-scope')]) node.addEventListener('change', () => sync(true));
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
    const sequence = structuredClone({ ...project, samples: {} });
    const pads = new Set();
    const solo = sequence.settings.some((settings) => settings.solo);
    let hasNotes = false;
    const duration = audioEvents(sequence, song, (pad) => {
      hasNotes = true;
      if (getSample(pad) && channelAudible(sequence.settings, pad, solo)) pads.add(pad);
    });
    if (options.format === 'midi' ? !hasNotes : !mixHasAudio(song) && !(track.value === 'tracks' && pads.size)) {
      outputStatus.textContent = song ? 'Add audible clips in Sequence → Song, or choose Current pattern.'
        : 'Add a hit in Sequence → Steps, or open a template to export a beat.';
      return;
    }
    const scope = song ? 'song' : 'pattern-' + 'ABCD'[project.active];
    const filename = baseName(project.name) + '-' + scope;
    const ext = options.format === 'midi' ? 'mid' : options.format;
    const encodePcm = options.format === 'aiff' ? encodeAiff : encodeWav;
    const token = {};
    renderToken = token;
    exportButton.disabled = true;
    out.clear();
    outputStatus.textContent = 'Rendering audio…';
    try {
      if (options.format === 'midi') {
        out.set(new Blob([encodeMidi(sequence, song, getName)], { type: 'audio/midi' }), filename + '.mid', 'midi');
        outputStatus.textContent = 'MIDI ready · tempo, meter and pad tracks.';
        return;
      }
      const samples = Array.from({ length: sequence.settings.length }, (_, pad) => getSample(pad));
      if (['wav', 'aiff'].includes(options.format) && track.value === 'tracks') {
        const bytes = Math.ceil(duration / TICKS_PER_QUARTER * 60 / sequence.bpm * options.rate) * 2 * (options.bits / 8);
        if (!pads.size || (bytes + 1024) * pads.size > 60 * 1024 * 1024) {
          outputStatus.textContent = 'Use a shorter range or a lower sample rate to keep the track ZIP below 60 MB.';
          return;
        }
        const entries = [];
        for (const pad of [...pads].sort((a, b) => a - b)) {
          outputStatus.textContent = 'Rendering track ' + (entries.length + 1) + ' of ' + pads.size + '…';
          const audio = await renderAudio(sequence, samples, { song, rate: options.rate, preMaster: true, isolatedPad: pad });
          if (renderToken !== token) return;
          entries.push({ name: padLabel(pad) + '-' + baseName(getName(pad)) + '.' + ext, buffer: encodePcm(audio.channels, audio.rate, options.bits) });
        }
        out.set(zipTracks(entries), filename + '-tracks.zip', 'zip');
        outputStatus.textContent = entries.length + ' aligned stereo tracks · pad FX included · before Master.';
        return;
      }
      const audio = await renderAudio(sequence, samples, { song, rate: options.rate });
      if (renderToken !== token) return;
      const blob = options.format === 'mp3'
        ? await encodeMp3(audio.channels, audio.rate, options.kbps, (fraction) => {
          if (renderToken === token) outputStatus.textContent = 'Encoding MP3… ' + Math.round(fraction * 100) + '%';
        }, () => renderToken !== token)
        : new Blob([encodePcm(audio.channels, audio.rate, options.bits)], { type: 'audio/' + ext });
      if (renderToken !== token) return;
      outputStatus.textContent = 'Ready to save · ' + options.rate.toLocaleString() + ' Hz · ' +
        (options.format === 'mp3' ? options.kbps + ' kbps MP3' : options.bits + ' bit ' + ext.toUpperCase()) + ' · Stereo';
      out.set(blob, filename + '.' + ext, options.format);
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
      saveTarget.set(blob, baseName(project.name) + '.spbm', 'project');
      message.textContent = 'Includes the beat, settings and imported samples. Saved files require this version of SAJKO Pocket BeatStudio or newer.';
    } catch (error) {
      message.textContent = error.message || 'Could not prepare the project file.';
    }
  });
}
