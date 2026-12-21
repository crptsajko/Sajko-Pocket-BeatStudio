import { noteName, padKeys } from './studio-tools.js';
import { connectStudioTools, connectVelocity } from './tools-ui.js';
import { connectPersonalLibrary } from './personal-library.js';
import { bindHitCard, editHitDialog } from './creative-ui.js?v=studio.1';
import { beatEnd, distributedHits, loopSliceDetails, usedBeats, variantRow } from './creative.js?v=studio.1';
import { connectLooper } from './looper.js?v=studio.1';
import { connectSequenceZoom } from './sequence-zoom.js?v=scroll.1';
import { clearStepEvents, sliceNotesInStep, stepHasEvent } from './step-slices.js';
import { captureDuration, createFreeRecording, createNoteRecorder, recordingTarget } from './performance-recording.js?v=grow.1';
import { renderStretchedSample } from './time-stretch.js';
import { replacePatternGroove, setStepGroove, stepGroove } from './step-groove.js?v=studio.1';
import { cutSource, linkedUpdates } from './linked-cuts.js';
import { curatedFolders, curatedSoundPacks } from './curated-library.js?v=3';
import { makeDemoProject } from './demo-project.js?v=credits.1';
import { connectAppearance, padInk, themeColors } from './appearance.js?v=pixel.1';
import { connectMidi } from './midi.js';
import { connectSoundPacks } from './sound-packs.js?v=preview.2';
import { connectStems } from './stem-ui.js?v=preview.2';
import { connectPreferences } from './studio-preferences.js?v=performance.1';
import { connectGuide } from './guide.js?v=guide.1';
import { BANKS, BANK_SIZE, bankOf, padSlots, padLabel } from './banks.js';
import {
  PATTERNS, KEYS, DEFAULT_TRACKS, BUILTIN_SOURCE, clamp, duration, emptyPattern,
  defaultSettings, renderPattern, click, playbackBounds,
} from './audio.js?v=studio.1';
import { icon } from './icons.js?v=transport.1';
import { bindScrub } from './scrub.js';
import { makeProject, newProjectId, projectAddress, showProjectMenu } from './project-menu.js?v=setup.1';
import { connectProjectSetup } from './project-setup.js?v=sajko.1';
import { createProjectHistory } from './project-history.js?v=pad-tools.1';
import { serializeSaves } from './save-queue.js';
import { openStorage, migrateProject, readProject, writeProject } from './storage.js?v=studio.1';
import { createTransport } from './transport.js?v=studio.1';
import { createTapTempo } from './tap-tempo.js';
import { connectImporter } from './import-dialog.js?v=library.2';
import { connectChopper, sliceChokeGroup } from './chop-editor.js?v=studio.1';
import { analyzeSample, extractSlice } from './sample-analysis.js?v=groove.1';
import { freeSlicePads } from './slice-roll.js?v=studio.1';
import { connectArranger } from './arranger.js?v=studio.1';
import { appendBeatRuler, barsInView, bindGridArrows, fillSteps, revealCell, viewStepRange, viewStepWindow } from './sequence-grid.js?v=studio.1';
import { createKitLibrary, kits, sampleFolders } from './kits.js?v=credits.1';
import { bindDialogScroll } from './dialog-scroll.js?v=rail.1';
import { bindDialogDismiss } from './dialog-dismiss.js';
import { blankNotes, copyPattern, emptyBar, ensurePatternBars, enableExtraPatterns, hasEvents, hasHit, notesAt, patternHasData, patternLength, PATTERN_BARS, songEndTick, upgradeProject, writeHit } from './song.js?v=studio.1';
import { MAX_TRIPLET_STEPS, TICKS_PER_QUARTER, rhythmFor } from './rhythm.js';
import { createWaveView, editWave } from './wave-edit.js';
import { channelAudible } from './mix.js?v=studio.1';
import { PAD_PLAY_MODES, padPlayMode } from './live-pads.js';
import { REPEAT_RATES } from './note-repeat.js';
import { connectPadKnobs } from './pad-knobs.js?v=numeric.1';
import { connectMixer } from './mixer-ui.js?v=performance.1';
import { connectRangeReset } from './range-reset.js?v=mixer.2';
import { bindFileMenu, connectProjectFiles } from './file-ui.js?v=studio.1';
import { decodeSample } from './sample-import.js?v=credits.1';

async function initializeStudio() {
  connectRangeReset();
  bindDialogScroll();
  bindDialogDismiss();
  const $ = (id) => document.getElementById(id);
  for (const item of document.querySelectorAll('[data-icon]')) item.innerHTML = icon(item.dataset.icon);
  connectAppearance();
  const preferences = connectPreferences($);
  const androidApp = Boolean(window.SajoFiles);
  $('pref-stopOnHide').closest('label').hidden = androidApp;
  connectGuide();

  const projectId = new URLSearchParams(location.search).get('project');
  let db;
  try {
    db = await openStorage();
    await migrateProject(db);
  } catch {
    db?.close();
    db = undefined;
  }
  const files = bindFileMenu(db);
  const setup = connectProjectSetup();
  let beforeNewProject = async () => true;
  let stopDemo = () => {};
  const createProject = (template) => {
    stopDemo();
    files.closeMenu();
    const draft = makeProject(template);
    setup.open(draft, true, async (values) => {
      if (!await beforeNewProject()) throw new Error('Could not save the current project before switching.');
      Object.assign(draft, values);
      if (db) {
        const id = newProjectId();
        await writeProject(db, id, draft);
        location.assign(projectAddress(id));
      } else {
        sessionStorage.setItem('sajo-scratch-project', JSON.stringify(draft));
        location.assign(projectAddress('scratch'));
      }
    });
  };
  $('setup-cancel').addEventListener('click', () => $('project-setup').close());
  $('new-project').addEventListener('click', () => createProject());
  $('file-new-project').addEventListener('click', () => createProject());
  if (!projectId) {
    let previewTransport;
    let previewContext;
    let previewRequest = 0;
    const preview = $('demo-preview');
    stopDemo = () => {
      previewRequest++;
      previewTransport?.halt(true);
      previewTransport = undefined;
      if (previewContext && previewContext.state !== 'closed') void previewContext.close();
      previewContext = undefined;
      $('demo-status').textContent = '';
      preview.setAttribute('aria-pressed', 'false');
      preview.innerHTML = icon('play') + ' <span>Preview beat</span>';
    };
    preview.addEventListener('click', async () => {
      if (previewTransport) { stopDemo(); return; }
      const request = ++previewRequest;
      const demo = makeDemoProject();
      const demoLibrary = createKitLibrary();
      const player = createTransport(demo, (pad) => demo.samples[pad] ?? demoLibrary.sample(demo.kits[Math.floor(pad / 16)], pad % 16),
        () => {}, () => {}, { countIn: () => false });
      previewTransport = player;
      preview.setAttribute('aria-pressed', 'true');
      preview.innerHTML = icon('stop') + ' <span>Stop preview</span>';
      $('demo-status').textContent = 'Preparing audio…';
      try {
        const context = await player.ready();
        if (request !== previewRequest) { if (context.state !== 'closed') void context.close(); return; }
        previewContext = context;
        player.start(true);
        $('demo-status').textContent = 'Playing demo · 16 bars';
      } catch {
        if (request === previewRequest) {
          stopDemo();
          $('demo-status').textContent = 'Could not start preview. Check audio output and try again.';
        }
      }
    });
    $('demo-open').disabled = !db;
    $('demo-open').addEventListener('click', async () => {
      stopDemo();
      $('demo-open').disabled = true;
      try {
        const id = newProjectId();
        await writeProject(db, id, makeDemoProject());
        location.assign(projectAddress(id));
      } catch {
        $('demo-open').disabled = false;
        $('demo-status').textContent = 'Could not save the demo project on this device.';
      }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && previewTransport) stopDemo(); });
    if (androidApp) window.addEventListener('sajo-android-background', stopDemo);
    window.addEventListener('pagehide', stopDemo);
    await showProjectMenu(db, undefined, createProject);
    return;
  }
  let project;
  try {
    project = projectId === 'scratch' ? JSON.parse(sessionStorage.getItem('sajo-scratch-project') || 'null') ?? makeProject() : db ? await readProject(db, projectId) : null;
  } catch { project = null; }
  if (!project) {
    history.replaceState(null, '', projectAddress());
    await showProjectMenu(db, 'That project could not be opened. Choose a project below.', createProject);
    return;
  }
  if (projectId === 'scratch') {
    db?.close();
    db = undefined;
  }
  if (!db) $('save-status').textContent = 'Local storage unavailable';
  const library = createKitLibrary();
  $('studio-workspace').hidden = false;
  $('studio-actions').hidden = false;

  upgradeProject(project);
  enableExtraPatterns(project);
  const history = createProjectHistory(project);
  let historyGroup;
  document.addEventListener('pointerdown', () => { historyGroup = {}; }, true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => {
    const group = historyGroup;
    queueMicrotask(() => { if (historyGroup === group) historyGroup = undefined; });
  }, true);
  let bank = BANKS[project.bank] ? project.bank : 0;
  let editorBank = bank;
  const selectedSlots = BANKS.map(() => 0);
  let selected = bank * BANK_SIZE;
  let page = 'pads';
  let editingDraft = Boolean(project.draft);
  const empty = { name: 'Empty pad', rate: 32000, channels: [new Float32Array(3200)] };
  let showTracks = false;
  let recording = false;
  let takeGroup;
  let liveLooper;
  let xyWriting = false;
  let xyDirty = false;
  let freeTake;
  let takeTimer;
  const takeViews = ['steps-view', 'piano-view', 'slices-view'];
  const takeToggles = new Map();
  let recordingPaint;
  const quantize = $('record-quantize');
  quantize.addEventListener('click', () => quantize.setAttribute('aria-pressed', quantize.getAttribute('aria-pressed') !== 'true'));
  function updateTake() {
    queueSave({ take: true });
    if (Number($('pattern-length').value) !== patternLength(project, project.active)) renderBarControls();
  }
  const recordDestination = $('record-destination');
  const noteRecorder = createNoteRecorder(project, () => {
    updateTake();
    if (page !== 'sequence' || recordingPaint !== undefined) return;
    recordingPaint = requestAnimationFrame(() => {
      recordingPaint = undefined;
      if (page === 'sequence') { renderGrid(); arranger.render(); }
    });
  });
  let repeating = false;
  let levels = 'off';
  const harmonicMode = () => levels === 'scale' || levels === 'chords';
  let studioTools;
  let refreshVelocity = () => {};
  const levelKeys = (slot) => padKeys(project.tools?.keys?.root ?? 0, project.tools?.keys?.scale ?? 'minor', slot, levels === 'chords');
  let monoPads = false;
  try { monoPads = localStorage.getItem('sajko-mono-pads') === 'true'; } catch { /* Use the session setting. */ }
  let editBar = 0;
  let playingBar = 0;
  let running = false;
  let starting = false;
  let transportRequest = 0;
  let playhead = -1;
  let noticeTimer;
  let saveTimer;
  let saveVersion = 0;
  let savedVersion = 0;
  const flashes = new Map();
  const waveforms = new WeakMap();
  const hasSound = (pad) => project.samples[pad]?.empty ? false : Boolean(project.samples[pad]) || project.kits[bankOf(pad)] !== 'empty';
  const getSample = (pad) => hasSound(pad) ? project.samples[pad] ?? library.sample(project.kits[bankOf(pad)], pad % BANK_SIZE) : null;
  const getName = (pad) => project.samples[pad]?.name ?? (hasSound(pad) ? library.title(project.kits[bankOf(pad)], pad % BANK_SIZE) : 'Empty pad');
  const settings = () => project.settings[selected];
  const showingDraft = () => page === 'sample' && editingDraft && Boolean(project.draft);
  const editorSample = () => showingDraft() ? project.draft.sample : getSample(selected);
  const editorSettings = () => showingDraft() ? project.draft.settings : settings();
  const editorSource = () => showingDraft() ? null : selected;
  function auditionEditor(options, loop = false, bpm) {
    return showingDraft()
      ? transport.auditionDraft(project.draft.sample, options, loop, bpm)
      : transport.audition(selected, options, null, selected, loop, bpm);
  }
  const transport = createTransport(project, getSample, (step, bar, count, patternBar = 0) => {
    playhead = step;
    playingBar = patternBar;
    $('count-status').textContent = count ? 'Count-in · ' + count : '';
    if (page === 'sequence' && bar < 0 && step >= 0 && $('seq-follow').checked && !arranger.isSong() &&
        !($('steps-view').hidden ? barsInView(project, project.active, editBar,
          Number(document.querySelector('.seq-view:not([hidden]) [data-view-bars]')?.value) || 1) : stepBars()).includes(patternBar) &&
        patternBar < patternLength(project, project.active)) {
      editBar = patternBar;
      renderBarControls();
      renderGrid();
      arranger.render();
    }
    if (xyWriting && step >= 0 && bar < 0 && running) {
      const key = project.active + ':' + patternBar + ':' + rhythmFor(project).steps[step].tick;
      (project.xyAutomation ??= {})[key] = xyPoint();
      xyDirty = true;
    }
    markPlayhead();
    arranger.mark(bar, step, patternBar);
  }, (pad, active) => {
    if (bankOf(pad) === bank) padButtons[pad % BANK_SIZE].classList.toggle('sustaining', active);
  }, {
    nextScene: () => studioTools.nextScene(),
    onSceneBar: (scene) => studioTools.heard(scene),
    loop: () => $('transport-loop').getAttribute('aria-pressed') === 'true',
    loopRange: activeLoopRange,
    onEnd: () => { running = false; updatePlay(); if (recording) finishRecording(); flushXY(); },
    latency: preferences.latency,
    countIn: () => !preferences.recordCountIn,
    onVoice: trackVoice,
    onRepeat: ({ pad }, time) => {
      capturePerformance('pads', { pad, velocity: 100, ticks: rhythmFor(project).division, oneShot: true }, time);
      flashPad(pad);
    },
  });

  function announce(message) {
    $('notice').textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 3200);
  }

  function updateHistoryButtons() {
    $('history-undo').disabled = !history.canUndo();
    $('history-redo').disabled = !history.canRedo();
  }
  function queueSave(options) {
    transport.arrangementChanged();
    history.capture(options?.take === true ? takeGroup : historyGroup);
    updateHistoryButtons();
    if (!db) { saveVersion++; return; }
    saveVersion++;
    $('save-status').textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 150);
  }
  const saveQueued = serializeSaves(async () => {
    if (!db || saveVersion <= savedVersion) return true;
    const version = saveVersion;
    try {
      await writeProject(db, projectId, project);
      savedVersion = Math.max(savedVersion, version);
      if (version === saveVersion) $('save-status').textContent = 'Saved on this device';
      return true;
    } catch {
      if (version === saveVersion) $('save-status').textContent = 'Could not save on this device';
      return false;
    }
  });
  async function save() {
    clearTimeout(saveTimer);
    return saveQueued();
  }
  beforeNewProject = async () => {
    if (!db && saveVersion > 0 && !confirm('This project is not saved on this device. Start a new project anyway?')) return false;
    return save();
  };
  $('back-projects').addEventListener('click', async () => {
    if (await save()) location.assign(projectAddress());
    else announce('Could not save your changes. Free some storage and try again.');
  });
  $('file-save-now').disabled = !db;
  $('file-save-now').addEventListener('click', async () => {
    files.closeMenu();
    announce(await save() ? 'Project saved on this device.' : 'Could not save your changes on this device.');
  });
  function button(className, name, handle) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = className;
    node.setAttribute('aria-label', name);
    node.addEventListener('click', handle);
    return node;
  }
  const bankButtons = BANKS.map((letter, index) => {
    const node = button('bank-button', 'Bank ' + letter, () => selectBank(index));
    node.textContent = letter;
    $('banks').append(node);
    return node;
  });
  const performanceBankButtons = BANKS.map((letter, index) => {
    const node = button('bank-button', 'Bank ' + letter, () => selectBank(index));
    node.textContent = letter;
    $('pad-banks').append(node);
    return node;
  });
  $('pad-sound-packs').addEventListener('click', () => $('kit-library').click());
  $('pad-import-sample').addEventListener('click', () => $('find-sample').click());
  const pageButtons = [...document.querySelectorAll('[data-page]')];
  function showPage(next) {
    if (['pads', 'sequence'].includes(page) && !['pads', 'sequence'].includes(next)) {
      transport.releaseRepeat();
      stopSamplePreview();
    }
    if (next === 'sample' && page !== 'sample') stopForPreview();
    if (page === 'sample' && next !== page) {
      stopSamplePreview();
      chopper.close();
    }
    page = next;
    (page === 'sequence' ? $('sequence-pads-slot') : $('pads-home')).append($('pad-performance-surface'));
    const transportAnchor = page === 'pads' ? $('pads-home') : page === 'sequence' ? $('sequence-pads') : $('studio-controls');
    transportAnchor.before($('project-transport'), $('xy-panel'), $('looper-panel'));
    $('pads-page').hidden = page !== 'pads';
    $('sample-editor-page').hidden = page !== 'sample';
    $('sequence-page').hidden = page !== 'sequence';
    $('faders-page').hidden = page !== 'mixer';
    $('effects-page').hidden = page !== 'effects';
    pageButtons.forEach((node) => node.setAttribute('aria-pressed', node.dataset.page === page || (page === 'effects' && node.dataset.page === 'mixer')));
    $('sample-edit').hidden = $('wave-modes').hidden = $('sample-source-pad').hidden = page !== 'sample';
    $('sample-pad').hidden = page === 'sample';
    $('sample-timeline').dataset.previewMode = page === 'sample' ? 'editor' : 'pad';
    $('edit-pad').hidden = page !== 'pads';
    $('sample-transport-tools').hidden = $('sample-record').hidden = page !== 'sample';
    if (page === 'sample') $('sample-preview-bpm').value = samplePreviewBpm ?? project.bpm;
    $('import-label').textContent = page === 'sample' ? 'Import' : 'Import to pad';
    (page === 'sample' ? $('editor-timeline-slot') : $('sample-panel').querySelector('.sample-panel-body')).append($('sample-timeline'));
    if (page === 'pads' || page === 'sample' || page === 'sequence') {
      updatePads();
      if (page !== 'sequence') updateEditor();
      if (page === 'sample' && editorSample()) chopper.open();
      requestAnimationFrame(paintTrim);
    }
    syncPlaybackVisibility();
    if (page === 'sequence') {
      renderGrid();
      arranger.render();
    }
    mixer.show(page);
  }
  pageButtons.forEach((node) => node.addEventListener('click', () => showPage(node.dataset.page)));
  $('sequence-sample').addEventListener('click', () => showPage('sample'));
  $('sequence-chop').addEventListener('click', () => {
    showPage('sample');
    showSampleOptions('chop');
    $('sample-chop-toggle').focus({ preventScroll: true });
  });
  $('sequence-resample').addEventListener('click', () => openResample());
  $('effects-back').addEventListener('click', () => {
    showPage('mixer');
    document.querySelector('[data-page="mixer"]').focus({ preventScroll: true });
  });
  $('edit-pad').addEventListener('click', () => {
    showPage('sample');
    document.querySelector('[data-page="sample"]').focus({ preventScroll: true });
  });

  const repeatButton = $('note-repeat');
  const rateSelect = $('repeat-rate');
  const repeatHint = $('repeat-hint');
  function renderRepeat() {
    repeatButton.setAttribute('aria-pressed', repeating);
    repeatHint.hidden = !repeating;
    const offGrid = REPEAT_RATES[rateSelect.value] % rhythmFor(project).division !== 0;
    repeatHint.textContent = 'Hold a pad or its key to repeat. Arm Record to capture the hits.' +
      (offGrid ? ' Some hits play between the visible steps. Switch grids to edit them.' : '');
  }
  repeatButton.addEventListener('click', () => {
    if (levels !== 'off') {
      levels = 'off';
      $('levels-mode').value = 'off';
      updatePads();
    }
    repeating = !repeating;
    if (!repeating) transport.releaseRepeat();
    renderRepeat();
  });
  rateSelect.addEventListener('change', () => {
    transport.setRepeatRate(rateSelect.value);
    renderRepeat();
  });
  $('levels-mode').addEventListener('change', () => {
    levels = $('levels-mode').value;
    if (levels !== 'off' && repeating) {
      repeating = false;
      transport.releaseRepeat();
      renderRepeat();
    }
    updatePads();
    if (levels !== 'off') announce('16 Levels uses ' + padLabel(selected) + '. Choose another source with the pad display.');
  });
  const modeButtons = [...document.querySelectorAll('[data-pad-mode]')];
  const refreshPadKnobs = connectPadKnobs({
    container: $('pad-fx-knobs'), project, getPad: () => selected,
    onChange(pad, key) {
      if (key === 'pitch') renderPadPerformance();
      else transport.updateMix(pad);
      queueSave();
    },
  });
  function renderPadPerformance() {
    $('pad-fx-target').textContent = padLabel(selected);
    refreshPadKnobs();
    const mode = padPlayMode(settings().playMode);
    for (const node of modeButtons) node.setAttribute('aria-pressed', node.dataset.padMode === mode);
    $('pad-mono').setAttribute('aria-pressed', monoPads);
    $('pad-mono').disabled = levels !== 'off';
    $('pad-mode-hint').textContent = levels === 'off'
      ? (monoPads ? 'Cuts the previous pad. ' : '') + PAD_PLAY_MODES[mode] :
      '16 Levels plays one-shot variations of ' + padLabel(selected) + '. Use the pad display to choose the source.';
  }

  $('pad-mono').addEventListener('click', () => {
    monoPads = !monoPads;
    if (monoPads) transport.cutOtherLivePads(selected);
    try { localStorage.setItem('sajko-mono-pads', String(monoPads)); } catch { /* Keep the session setting. */ }
    renderPadPerformance();
  });
  for (const node of modeButtons) node.addEventListener('click', () => {
    const mode = node.dataset.padMode;
    if (mode === padPlayMode(settings().playMode)) return;
    transport.stopPad(selected);
    settings().playMode = mode;
    renderPadPerformance();
    queueSave();
  });

  $('pads').addEventListener('contextmenu', (event) => {
    if (event.target.closest('.pad')) event.preventDefault();
  });
  let eraseMode = false;
  let actionPad = null;
  let padClearTarget = null;
  const erasePointers = new Map();
  function openPadActions(pad) {
    selectPad(pad);
    actionPad = pad;
    $('pad-actions-title').textContent = 'Pad ' + padLabel(pad);
    $('pad-actions').showModal();
  }
  function requestClearPad(pad) {
    if (!hasSound(pad)) { announce('Pad ' + padLabel(pad) + ' is already empty.'); return; }
    if (project.padClearNoConfirm === true) { clearPad(pad); return; }
    padClearTarget = pad;
    $('pad-clear-title').textContent = 'Clear pad ' + padLabel(pad) + '?';
    $('pad-clear-description').textContent = 'Remove ' + getName(pad) + ' from this pad? Sequencer notes and mixer settings will remain. Undo can restore the sound.';
    $('pad-clear-skip').checked = false;
    $('pad-clear-confirm').returnValue = '';
    $('pad-clear-confirm').showModal();
  }
  function clearPad(pad) {
    transport.stopPad(pad);
    if (pad === selected) stopSamplePreview();
    if (lastEdit?.pad === pad) lastEdit = undefined;
    project.samples[pad] = { name: 'Empty pad', rate: 32000, channels: [new Float32Array(1)], empty: true };
    queueSave();
    updatePads();
    if (page === 'pads' || page === 'sample') updateEditor();
    renderGrid(true);
    arranger.render();
    if (page === 'mixer') mixer.renderFaders();
    if (page === 'effects') mixer.renderEffects();
    announce('Pad ' + padLabel(pad) + ' cleared. Undo restores its sound.');
  }
  $('pad-clear-confirm').addEventListener('close', () => {
    const pad = padClearTarget;
    padClearTarget = null;
    if (pad === null || $('pad-clear-confirm').returnValue !== 'clear') return;
    if ($('pad-clear-skip').checked) project.padClearNoConfirm = true;
    clearPad(pad);
  });
  $('pad-erase').addEventListener('click', () => {
    eraseMode = !eraseMode;
    $('pad-erase').setAttribute('aria-pressed', String(eraseMode));
    $('pad-tool-hint').textContent = eraseMode ? 'Tap a pad to clear its sound.' : 'Select a pad, then tap More for its options.';
  });
  const goPad = (pad, destination) => {
    selectPad(pad);
    if (destination === 'sample') editingDraft = false;
    showPage(destination);
    (destination === 'effects' ? $('effects-title') : document.querySelector('[data-page="' + destination + '"]')).focus({ preventScroll: true });
  };
  $('pad-tool-sample').addEventListener('click', () => goPad(selected, 'sample'));
  $('pad-tool-mixer').addEventListener('click', () => goPad(selected, 'mixer'));
  $('pad-tool-more').addEventListener('click', () => openPadActions(selected));
  for (const [id, destination] of [['pad-action-sample', 'sample'], ['pad-action-mixer', 'mixer'], ['pad-action-effects', 'effects']]) {
    $(id).addEventListener('click', () => {
      const pad = actionPad;
      $('pad-actions').close();
      if (pad !== null) { goPad(pad, destination); if (destination === 'effects') mixer.setScope('pad'); }
    });
  }
  for (const [id, control] of [['pad-action-import', 'import'], ['pad-action-record', 'record-pad']]) {
    $(id).addEventListener('click', () => {
      const pad = actionPad;
      $('pad-actions').close();
      if (pad !== null) { selectPad(pad); $(control).click(); }
    });
  }
  $('pad-action-clear').addEventListener('click', () => {
    const pad = actionPad;
    $('pad-actions').close();
    if (pad !== null) requestClearPad(pad);
  });
  const keyToken = (event) => 'key:' + (event.code || event.key);
  const padButtons = padSlots(0).map((slot) => {
    const node = document.createElement('button');
    node.className = 'pad';
    node.type = 'button';
    node.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      node.setPointerCapture(event.pointerId);
      const pad = bank * BANK_SIZE + slot;
      if (eraseMode) erasePointers.set(event.pointerId, pad);
      else strike(pad, event.pointerId);
    });
    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      node.addEventListener(eventName, (event) => {
        const pad = erasePointers.get(event.pointerId);
        erasePointers.delete(event.pointerId);
        releasePerformance(event.pointerId);
        if (eventName === 'pointerup' && pad !== undefined && (page === 'pads' || page === 'sequence')) requestClearPad(pad);
      });
    }
    node.addEventListener('keydown', (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) {
        if (eraseMode) requestClearPad(bank * BANK_SIZE + slot);
        else strike(bank * BANK_SIZE + slot, keyToken(event));
      }
    });
    node.addEventListener('keyup', (event) => {
      if (event.key === ' ' || event.key === 'Enter') event.preventDefault();
    });
    node.addEventListener('click', (event) => {
      if (event.detail !== 0) return;
      // Accessibility activation has no keyup; treat it as a brief tap.
      if (eraseMode) { requestClearPad(bank * BANK_SIZE + slot); return; }
      const token = Symbol();
      const mode = strike(bank * BANK_SIZE + slot, token);
      if (mode === 'hold' || mode === 'repeat') setTimeout(() => transport.release(token), 120);
    });
    node.style.setProperty('--pad-color', 'var(' + padInk(slot) + ')');
    node.innerHTML = '<span class="pad-top"><span></span><kbd>' + KEYS[slot].toUpperCase() + '</kbd></span><span class="pad-wave" aria-hidden="true"><svg viewBox="0 0 80 32" preserveAspectRatio="none"><path/></svg><span class="wave-cursor" hidden></span></span><span class="pad-name"></span>';
    $('pads').append(node);
    return node;
  });
  function showSampleOptions(active) {
    for (const name of ['edit', 'chop']) {
      const expanded = name === active;
      $('sample-' + name + '-toggle').setAttribute('aria-expanded', expanded);
      $('sample-' + name + '-options').hidden = !expanded;
    }
  }
  for (const name of ['edit', 'chop']) {
    const toggle = $('sample-' + name + '-toggle');
    toggle.addEventListener('click', () => showSampleOptions(toggle.getAttribute('aria-expanded') === 'true' ? null : name));
  }
  const editorBankButtons = BANKS.map((letter, index) => {
    const node = button('bank-button', 'Destination bank ' + letter, () => { editorBank = index; updatePads(); chopper.destinationChanged(); });
    node.textContent = letter;
    $('editor-banks').append(node);
    return node;
  });
  const editorPadButtons = padSlots(0).map((slot) => {
    const node = document.createElement('button');
    node.className = 'editor-pad';
    node.type = 'button';
    node.innerHTML = '<strong></strong><span></span>';
    node.addEventListener('click', () => {
      const destination = editorBank * BANK_SIZE + slot;
      if (!chopper.assignTo(destination)) selectPad(destination);
    });
    $('editor-pads').append(node);
    return node;
  });
  const padWavePaths = padButtons.map((node) => node.querySelector('.pad-wave path'));
  const padWaveSamples = [];
  const padCursors = padButtons.map((node) => node.querySelector('.wave-cursor'));
  const waveCursor = $('wave-play-position');

  function updatePadWaveforms() {
    if (!['pads', 'sequence'].includes(page) || !preferences.padWaveforms) return;
    const levelSample = levels === 'off' ? null : getSample(selected);
    for (const [slot, path] of padWavePaths.entries()) {
      const sample = levels === 'off' ? getSample(bank * BANK_SIZE + slot) : levelSample;
      if (padWaveSamples[slot] === sample) continue;
      padWaveSamples[slot] = sample;
      path.setAttribute('d', sample ? thumbnail(sample) : '');
    }
  }

  function updatePads() {
    updatePadWaveforms();
    $('kit-select').value = project.kits[bank];
    $('pad-display-id').textContent = padLabel(selected);
    $('pad-display-name').textContent = getName(selected);
    $('pad-display').setAttribute('aria-label', 'Select pad · ' + padLabel(selected) + ' · ' + getName(selected));
    for (const buttons of [bankButtons, performanceBankButtons]) buttons.forEach((node, index) => node.setAttribute('aria-pressed', index === bank));
    padButtons.forEach((node, slot) => {
      const pad = bank * BANK_SIZE + slot;
      const name = getName(pad);
      node.dataset.destination = pad;
      const levelLabel = harmonicMode() ? levelKeys(slot).map(noteName).join(' · ') : levels === 'velocity' ? Math.round(10 + slot * 6) + '%' :
        ((slot - 8 > 0 ? '+' : '') + (slot - 8) + ' st');
      node.firstElementChild.firstElementChild.textContent = levels === 'off' ? padLabel(pad) : String(slot + 1).padStart(2, '0');
      node.lastElementChild.textContent = levels === 'off' ? (hasSound(pad) ? name : 'Empty') : levelLabel;
      node.classList.toggle('unloaded', levels === 'off' ? !hasSound(pad) : !hasSound(selected));
      node.classList.toggle('sustaining', transport.live.toggled(pad));
      node.title = levels === 'off' ? name + ' · ' + KEYS[slot].toUpperCase() : getName(selected) + ' · ' + levelLabel;
      node.setAttribute('aria-label', levels === 'off' ? padLabel(pad) + ' · ' + name : getName(selected) + ' · ' + levelLabel);
      node.setAttribute('aria-pressed', levels === 'off' && pad === selected);
    });
    $('editor-pads-label').textContent = 'Bank ' + BANKS[editorBank] + ' pads';
    editorBankButtons.forEach((node, index) => node.setAttribute('aria-pressed', String(index === editorBank)));
    editorPadButtons.forEach((node, slot) => {
      const pad = editorBank * BANK_SIZE + slot;
      const name = hasSound(pad) ? getName(pad) : 'Empty';
      node.dataset.destination = pad;
      node.firstElementChild.textContent = padLabel(pad);
      node.lastElementChild.textContent = name;
      node.setAttribute('aria-label', padLabel(pad) + ' · ' + name);
      node.setAttribute('aria-pressed', String(pad === selected));
    });
    renderPadPerformance();
  }
  function selectBank(index) {
    if (index === bank) return;
    flashes.forEach((timer, node) => { clearTimeout(timer); node.classList.remove('hit'); });
    flashes.clear();
    bank = index;
    editorBank = index;
    project.bank = index;
    selectPad(index * BANK_SIZE + selectedSlots[index]);
    queueSave();
  }
  function selectPad(pad) {
    const draftWasShowing = showingDraft();
    if (page === 'sample') editingDraft = false;
    const nextBank = bankOf(pad);
    if (nextBank !== bank) {
      flashes.forEach((timer, node) => { clearTimeout(timer); node.classList.remove('hit'); });
      flashes.clear();
      bank = nextBank;
      editorBank = nextBank;
      project.bank = nextBank;
      queueSave();
    }
    if (selected === pad) {
      if (draftWasShowing) {
        stopSamplePreview();
        updateEditor();
      }
      return;
    }
    stopSamplePreview();
    selected = pad;
    selectedSlots[bank] = pad % BANK_SIZE;
    updatePads();
    if (page === 'pads' || page === 'sample') updateEditor();
    if (page === 'sequence') { renderGrid(); arranger.render(); }
    if (page === 'mixer') mixer.renderFaders();
    if (page === 'effects') mixer.renderEffects();
  }

  const picker = $('pad-picker');
  function renderPadPicker(pickerBank) {
    const bankChoices = BANKS.map((letter, index) => {
      const node = button('secondary', 'Show bank ' + letter, () => {
        renderPadPicker(index);
        $('picker-banks').children[index].focus();
      });
      node.textContent = letter;
      node.setAttribute('aria-pressed', index === pickerBank);
      return node;
    });
    const padChoices = padSlots(pickerBank).map((pad) => {
      const label = padLabel(pad);
      const name = getName(pad);
      const node = button('secondary', label + ' · ' + name, () => { selectPad(pad); if (page === 'effects') mixer.setScope('pad'); picker.close(); });
      node.setAttribute('aria-pressed', pad === selected);
      const title = document.createElement('strong');
      title.textContent = label;
      const sound = document.createElement('span');
      sound.textContent = name;
      node.append(title, sound);
      return node;
    });
    $('picker-banks').replaceChildren(...bankChoices);
    $('picker-pads').replaceChildren(...padChoices);
  }
  function openPadPicker() {
    renderPadPicker(bank);
    picker.showModal();
    $('picker-pads').querySelector('[aria-pressed="true"]')?.focus();
  }
  $('pad-display').addEventListener('click', openPadPicker);
  $('sample-source-pad').addEventListener('click', openPadPicker);
  $('sample-draft').addEventListener('click', () => {
    if (showingDraft()) return;
    stopSamplePreview();
    editingDraft = true;
    updateEditor();
  });
  $('discard-draft').addEventListener('click', () => {
    if (!showingDraft()) return;
    stopSamplePreview();
    delete project.draft;
    editingDraft = false;
    lastEdit = undefined;
    updateEditor();
    queueSave();
    announce('Working sample discarded. Use Undo to restore it.');
  });

  function strike(pad, token, midiVelocity) {
    if (chopper.assignTo(pad)) return;
    if (levels !== 'off') {
      const slot = pad % BANK_SIZE;
      if (!hasSound(selected)) { announce('Select a pad with a sound first.'); return; }
      if (harmonicMode()) {
        const sound = selected;
        const liveSettings = settings();
        for (const key of levelKeys(slot)) {
          const note = { pad: sound, key, velocity: midiVelocity || 85, ticks: 3, oneShot: true };
          capturePerformance('piano', note);
          void transport.audition(sound, liveSettings, note, pad).catch(audioError);
        }
        flashPad(pad);
        return 'shot';
      }
      const note = { pad: selected, key: levels === 'pitch' ? 52 + slot : 60,
        velocity: levels === 'velocity' ? Math.round(10 + slot * 6) : 100, ticks: 3, oneShot: true };
      capturePerformance('levels', { ...note, token });
      void transport.audition(selected, settings(), note, pad).catch(audioError);
      flashPad(pad);
      return 'shot';
    }
    selectPad(pad);
    if (!hasSound(pad)) {
      announce('Pad ' + padLabel(pad) + ' is empty. Open Sample or Import Sample to load it.');
      return;
    }
    if (monoPads) transport.cutOtherLivePads(pad);
    const mode = padPlayMode(settings().playMode);
    const stopping = mode === 'toggle' && transport.live.toggled(pad);
    if (stopping) {
      noteRecorder.release(takeToggles.get(pad));
      takeToggles.delete(pad);
    } else if (!repeating && recording) {
      const takeToken = mode === 'toggle' ? Symbol() : token;
      if (mode === 'toggle') takeToggles.set(pad, takeToken);
      const sample = getSample(pad);
      const playback = mode === 'shot' && sample ? playbackBounds(sample, { ...project.settings[pad], bpm: project.bpm }) : null;
      capturePerformance(midiVelocity ? 'midi-pads' : 'pads', {
        pad, token: takeToken, velocity: midiVelocity || 100, oneShot: mode === 'shot', loop: mode === 'toggle',
        ...(playback && { ticks: Math.ceil(playback.seconds * project.bpm * TICKS_PER_QUARTER / 60) }),
      });
    }
    const solo = project.settings.some((item) => item.solo);
    if (!channelAudible(project.settings, pad, solo) || project.master === 0 || project.settings[pad].volume === 0) {
      announce(padLabel(pad) + ' is muted, soloed out, or has its level at zero. Check Mixer.');
    }
    if (repeating) {
      void transport.pressRepeat(pad, token).catch(audioError);
      return 'repeat';
    }
    const note = midiVelocity ? { pad, key: 60, velocity: midiVelocity, oneShot: true } : undefined;
    void transport.live.press(pad, mode, token, note).catch(audioError);
    flashPad(pad);
    return mode;
  }

  function flashPad(pad) {
    if (bankOf(pad) !== bank || (page !== 'pads' && page !== 'sequence')) return;
    const node = padButtons[pad % BANK_SIZE];
    node.classList.add('hit');
    clearTimeout(flashes.get(node));
    flashes.set(node, setTimeout(() => {
      node.classList.remove('hit');
      flashes.delete(node);
    }, 105));
  }

  function audioError(error) {
    announce(error?.message || 'Audio could not start. Check device volume and try again.');
  }

  const controls = [
    ['volume', 'LEVEL', 0, 100, (value) => value + '%'],
    ['pitch', 'PITCH', -24, 24, (value) => (value > 0 ? '+' : '') + value + ' st'],
    ['pan', 'PAN', -100, 100, (value) => value === 0 ? 'Center' : Math.abs(value) + (value < 0 ? ' L' : ' R')],
  ].map(([key, title, min, max, format]) => {
    const label = document.createElement('label');
    label.className = 'sample-setting';
    label.innerHTML = '<span class="setting-meta"><span>' + title + '</span><output></output></span><input class="control-number" type="number" inputmode="numeric">';
    const input = label.querySelector('input');
    input.setAttribute('aria-label', 'Sample ' + key);
    input.min = min;
    input.max = max;
    input.step = 1;
    bindScrub(input, () => editorSettings()[key]);
    const output = label.querySelector('output');
    input.addEventListener('input', () => {
      if (!input.value || !input.validity.valid) return;
      editorSettings()[key] = Number(input.value);
      if (key !== 'pitch' && !showingDraft()) transport.updateMix(selected);
      paintRange(input, output, format);
      if (showingDraft()) stopSamplePreview();
      queueSave();
    });
    input.addEventListener('change', () => {
      if (input.value) editorSettings()[key] = clamp(Math.round(Number(input.value)), min, max);
      input.value = editorSettings()[key];
      if (key !== 'pitch' && !showingDraft()) transport.updateMix(selected);
      paintRange(input, output, format);
      if (showingDraft()) stopSamplePreview();
      queueSave();
    });
    $('sample-controls').append(label);
    return { key, input, output, format };
  });

  function paintRange(input, output, format) {
    const value = Number(input.value);
    input.style.setProperty('--fill', 100 * (value - Number(input.min)) / (Number(input.max) - Number(input.min)) + '%');
    output.textContent = format(value);
  }

  function updateEditor() {
    const sample = editorSample() ?? empty;
    $('sample-panel').style.setProperty('--pad-color', 'var(' + padInk(selected) + ')');
    $('sample-timeline').style.setProperty('--pad-color', 'var(' + padInk(selected) + ')');
    $('sample-pad').textContent = 'PAD ' + padLabel(selected);
    $('sample-source-pad').textContent = showingDraft() ? 'Choose pad ▾' : 'PAD ' + padLabel(selected) + ' ▾';
    $('sample-source-pad').setAttribute('aria-label', showingDraft() ? 'Choose source pad' : 'Choose source pad · ' + padLabel(selected));
    $('sample-draft').hidden = page !== 'sample' || !project.draft;
    $('sample-draft').setAttribute('aria-pressed', showingDraft());
    $('assign-draft').hidden = $('discard-draft').hidden = !showingDraft();
    $('sample-choke-control').hidden = showingDraft();
    $('sample-name').textContent = sample.name;
    const source = $('sample-source');
    source.hidden = sample === empty;
    if (sample.source) {
      source.href = sample.source.url;
      source.textContent = [sample.source.creator || 'Creator not provided', sample.source.license, 'Source ↗'].join(' · ');
    } else {
      source.removeAttribute('href');
      source.textContent = 'Source and creator not provided';
    }
    $('wave-duration').textContent = sample === empty ? 'Drop audio here' : duration(sample).toFixed(2) + ' s';
    $('audition').disabled = sample === empty;
    $('chop-tools').disabled = $('wave-modes').disabled = $('stem-open').disabled = sample === empty;
    $('trim-start').hidden = $('trim-end').hidden = sample === empty;
    for (const key of ['reverse', 'loop']) {
      $('sample-' + key).disabled = sample === empty;
      $('sample-' + key).setAttribute('aria-pressed', Boolean(editorSettings()[key]));
    }
    $('sample-fit').disabled = $('sample-choke').disabled = sample === empty;
    $('sample-fit').value = editorSettings().fitBeats ?? 0;
    $('sample-choke').value = editorSettings().choke ?? '';
    for (const { key, input, output, format } of controls) {
      input.value = editorSettings()[key];
      input.style.setProperty('--fill-color', 'var(' + padInk(selected) + ')');
      paintRange(input, output, format);
    }
    if (waveformSample !== sample || waveformPad !== editorSource()) {
      waveformSample = sample;
      $('stretch-bpm').value = sample.bpm ?? '';
      $('stretch-status').textContent = '';
      waveformPad = editorSource();
      waveView.reset();
      chopper.change(sample);
      if (page === 'sample' && sample !== empty) chopper.open();
    }
    syncWaveTools(sample);
    paintTrim();
  }

  for (const key of ['reverse', 'loop']) $('sample-' + key).addEventListener('click', () => {
    editorSettings()[key] = !editorSettings()[key];
    $('sample-' + key).setAttribute('aria-pressed', editorSettings()[key]);
    queueSave();
  });
  $('sample-fit').addEventListener('change', () => {
    editorSettings().fitBeats = Number($('sample-fit').value);
    queueSave();
  });
  $('sample-choke').addEventListener('change', () => {
    editorSettings().choke = $('sample-choke').value;
    queueSave();
  });

  const waveView = createWaveView();
  let waveformSample;
  let waveformPad;
  let waveFrame;
  let lastEdit;
  const editButtons = ['crop', 'normalize', 'fade-in', 'fade-out'];
  const WAVE_BINS = 720;
  const WAVE_INSET = 7;
  function peaksFor(sample) {
    if (!waveforms.has(sample)) {
      const peaks = new Float32Array(WAVE_BINS);
      const frames = sample.channels[0].length;
      for (let bin = 0; bin < WAVE_BINS; bin++) {
        const first = Math.floor(bin * frames / WAVE_BINS);
        const end = Math.max(first + 1, Math.floor((bin + 1) * frames / WAVE_BINS));
        for (const channel of sample.channels) {
          for (let i = first, stride = Math.max(1, Math.floor((end - first) / 32)); i < end; i += stride) peaks[bin] = Math.max(peaks[bin], Math.abs(channel[i]));
        }
      }
      waveforms.set(sample, peaks);
    }
    return waveforms.get(sample);
  }

  const miniWaves = new WeakMap();
  function thumbnail(sample) {
    if (!miniWaves.has(sample)) {
      const peaks = peaksFor(sample);
      const max = Math.max(.01, ...peaks);
      let path = '';
      for (let x = 0; x < 80; x++) {
        let value = 0;
        for (let j = x * 9; j < (x + 1) * 9; j++) value = Math.max(value, peaks[j]);
        const h = Math.max(.4, value / max * 15);
        path += 'M' + (x + .5) + ' ' + (16 - h).toFixed(1) + 'V' + (16 + h).toFixed(1);
      }
      miniWaves.set(sample, path);
    }
    return miniWaves.get(sample);
  }

  const playVoices = new Map();
  let playbackFrame;
  let activeCursors = new Set();
  const showWaveMotion = () => preferences.waveMotion && !document.hidden && (page === 'pads' || page === 'sample');

  function queuePlaybackPaint() {
    if (playbackFrame === undefined && playVoices.size && showWaveMotion()) {
      playbackFrame = requestAnimationFrame(paintPlayback);
    }
  }

  function trackVoice(pad, sample, voice, context, at) {
    const active = playVoices.get(pad) ?? [];
    if (active.length === 4) active.shift();
    active.push({ sample, voice, context, at });
    playVoices.set(pad, active);
    queuePlaybackPaint();
  }

  function putCursor(node, position, inset = 0) {
    const hidden = position == null || position < 0 || position > 1;
    if (node.hidden !== hidden) node.hidden = hidden;
    if (!hidden) node.style.left = 'calc(' + position * 100 + '% + ' + (inset * (1 - 2 * position)) + 'px)';
  }

  function syncPlaybackVisibility() {
    cancelAnimationFrame(playbackFrame);
    playbackFrame = undefined;
    for (const cursor of activeCursors) putCursor(cursor, null);
    activeCursors.clear();
    putCursor(waveCursor, null);
    queuePlaybackPaint();
  }

  function paintPlayback() {
    playbackFrame = undefined;
    if (!showWaveMotion()) return;
    let timeline, newestLevel;
    const source = editorSource();
    const isPads = page === 'pads';
    const showPadCursors = isPads && preferences.padWaveforms;
    const showLevels = isPads && levels !== 'off';
    const touched = new Set();
    for (const [pad, entries] of playVoices) {
      let remaining = 0;
      let position;
      const slot = pad != null && bankOf(pad) === bank ? pad % BANK_SIZE : -1;
      const onPad = slot >= 0 && (showPadCursors || showLevels);
      for (const entry of entries) {
        const now = entry.context.currentTime;
        if (now >= entry.voice.end) continue;
        entries[remaining++] = entry;
        if (onPad || pad === source) {
          const progress = entry.voice.progress(now);
          if (progress !== null) position = { entry, progress };
        }
      }
      entries.length = remaining;
      if (!remaining) playVoices.delete(pad);
      if (!position) continue;
      if (pad === source) timeline = position;
      if (!onPad || position.entry.sample !== (showPadCursors ? padWaveSamples[slot] : waveformSample)) continue;
      if (showPadCursors) {
        const cursor = padCursors[slot];
        putCursor(cursor, position.progress);
        touched.add(cursor);
      }
      if (showLevels && (!newestLevel || newestLevel.entry.at <= position.entry.at)) newestLevel = position;
    }
    for (const cursor of activeCursors) if (!touched.has(cursor)) putCursor(cursor, null);
    activeCursors = touched;
    timeline = newestLevel ?? timeline;
    putCursor(waveCursor, timeline?.entry.sample === waveformSample ? waveView.toView(timeline.progress) : null, WAVE_INSET);
    queuePlaybackPaint();
  }

  document.addEventListener('visibilitychange', syncPlaybackVisibility);
  document.addEventListener('sajo:preferences', ({ detail }) => {
    if (detail === 'performance' || detail === 'padWaveforms') updatePadWaveforms();
    if (['performance', 'padWaveforms', 'waveMotion'].includes(detail)) syncPlaybackVisibility();
  });

  function waveformFraction(clientX) {
    const { left, width } = $('wave').getBoundingClientRect();
    return waveView.toFraction((clientX - left - WAVE_INSET) / (width - WAVE_INSET * 2));
  }

  function syncWaveTools(sample = editorSample() ?? empty) {
    const { start, span, zoom } = waveView.state();
    $('wave-zoom').textContent = Number(zoom.toFixed(1)) + '×';
    const length = duration(sample);
    $('wave-window').textContent = sample === empty ? '—' : (start * length).toFixed(3) + '–' + ((start + span) * length).toFixed(3) + ' s';
    $('wave-minus').disabled = sample === empty || zoom <= 1;
    $('wave-plus').disabled = sample === empty || zoom >= 64;
    $('wave-fit').disabled = $('wave-full').disabled = sample === empty;
    $('wave-pan').disabled = span >= 1;
    $('wave-pan').value = span >= 1 ? 0 : Math.round(1000 * start / (1 - span));
    $('waveform').classList.toggle('zoomed', zoom > 1);
    if (page === 'pads' && sample !== empty) {
      canvas.tabIndex = 0;
      canvas.setAttribute('role', 'button');
      canvas.setAttribute('aria-label', 'Loop selected pad waveform');
      canvas.setAttribute('aria-pressed', String(samplePreviewPlaying));
    } else {
      for (const attr of ['tabindex', 'role', 'aria-pressed']) canvas.removeAttribute(attr);
      canvas.setAttribute('aria-label', 'Waveform of the selected sample');
    }
    editButtons.forEach((key) => { $('edit-' + key).disabled = sample === empty; });
    $('edit-undo').disabled = lastEdit?.pad !== editorSource();
    $('stretch-detect').disabled = sample === empty;
    $('stretch-render').disabled = sample === empty || stretching;
  }

  function changeView(mutator) {
    mutator();
    if (waveFrame !== undefined) return;
    waveFrame = requestAnimationFrame(() => {
      waveFrame = undefined;
      syncWaveTools();
      chopper.viewChanged();
      paintTrim();
    });
  }

  let waveDrag;
  let waveTap;
  let pinch;
  let pinched = false;
  const touches = new Map();
  const canvas = $('wave');
  function fingers() {
    const [one, two] = touches.values();
    const rect = canvas.getBoundingClientRect();
    return { midpoint: ((one.x + two.x) / 2 - rect.left - WAVE_INSET) / Math.max(1, rect.width - 2 * WAVE_INSET),
      distance: Math.max(1, Math.hypot(one.x - two.x, one.y - two.y)) };
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !editorSample()) return;
    if (page === 'pads') waveTap = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    if (event.pointerType === 'touch') {
      if (!touches.size) pinched = false;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      if (touches.size === 2) {
        const { midpoint, distance } = fingers();
        pinch = { distance, span: waveView.state().span, anchor: waveView.toFraction(midpoint) };
        pinched = true;
        waveDrag = undefined;
      }
    }
    if (pinched || waveView.state().span >= 1 || $('waveform').classList.contains('is-chopping')) return;
    waveDrag = { id: event.pointerId, x: event.clientX, ...waveView.state() };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (waveTap?.id === event.pointerId && Math.hypot(event.clientX - waveTap.x, event.clientY - waveTap.y) > 6) waveTap.moved = true;
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && touches.size === 2) {
        const { midpoint, distance } = fingers();
        changeView(() => waveView.pinch(pinch.span, pinch.distance, distance, pinch.anchor, midpoint));
        return;
      }
    }
    if (waveDrag?.id !== event.pointerId) return;
    const offset = (waveDrag.x - event.clientX) / Math.max(1, canvas.clientWidth - 2 * WAVE_INSET) * waveDrag.span;
    changeView(() => waveView.scroll((waveDrag.start + offset) / (1 - waveDrag.span)));
  });
  function finishWavePointer(event) {
    if (touches.delete(event.pointerId) && touches.size < 2) pinch = undefined;
    if (waveDrag?.id === event.pointerId) waveDrag = undefined;
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, finishWavePointer);
  canvas.addEventListener('click', (event) => {
    if (pinched && event.pointerType === 'touch') { event.stopImmediatePropagation(); return; }
    if (page === 'pads' && !waveTap?.moved) togglePadWave();
    waveTap = undefined;
  }, true);
  canvas.addEventListener('keydown', (event) => {
    if (page !== 'pads' || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) togglePadWave();
  });
  function togglePadWave() {
    if (samplePreviewPlaying) stopSamplePreview();
    else void playSamplePreview(true);
  }
  $('wave-minus').addEventListener('click', () => changeView(() => waveView.zoom(.5)));
  $('wave-plus').addEventListener('click', () => changeView(() => {
    if (waveView.state().span === 1) waveView.zoom(2, (editorSettings().start + editorSettings().end) / 2);
    else waveView.zoom(2);
  }));
  $('wave-fit').addEventListener('click', () => changeView(() => waveView.fit(editorSettings().start, editorSettings().end)));
  $('wave-full').addEventListener('click', () => changeView(waveView.reset));
  $('wave-pan').addEventListener('input', () => changeView(() => waveView.scroll(Number($('wave-pan').value) / 1000)));

  let lastWavePaint;
  function paintTrim() {
    const canvas = $('wave');
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const scale = window.devicePixelRatio || 1;
    const targetW = Math.round(width * scale);
    const targetH = Math.round(height * scale);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const sample = editorSample() ?? empty;
    const { start, end } = editorSettings();
    const length = duration(sample);
    const span = width - WAVE_INSET * 2;
    const view = waveView.state();
    const timeX = (fraction) => WAVE_INSET + waveView.toView(fraction) * span;
    const palette = themeColors();
    const ink = palette(padInk(selected).slice(2));
    const gridInk = palette('scope-grid');
    const paint = [sample, width, height, scale, view.start, view.span, start, end, ink, gridInk];
    if (!lastWavePaint || paint.some((value, i) => value !== lastWavePaint[i])) {
      lastWavePaint = paint;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const left = Math.max(start, view.start);
      const right = Math.min(end, view.end);
      if (right > left) {
        ctx.fillStyle = ink + '0b';
        ctx.fillRect(timeX(left), 0, timeX(right) - timeX(left), height);
      }
      ctx.strokeStyle = gridInk;
      ctx.lineWidth = .6;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const x = WAVE_INSET + i / 8 * span;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      const peaks = peaksFor(sample);
      const bars = Math.max(1, Math.floor(span / 3));
      const max = Math.max(.01, ...peaks);
      const frames = sample.channels[0].length;
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        if (view.zoom === 1) {
          const from = Math.floor(i * WAVE_BINS / bars);
          const to = Math.ceil((i + 1) * WAVE_BINS / bars);
          for (let bin = from; bin < to; bin++) peak = Math.max(peak, peaks[bin]);
        } else {
          const from = Math.floor(waveView.toFraction(i / bars) * frames);
          const to = Math.min(frames, Math.ceil(waveView.toFraction((i + 1) / bars) * frames));
          const stride = Math.max(1, Math.floor((to - from) / 18));
          for (const channel of sample.channels) {
            for (let frame = from; frame < to; frame += stride) peak = Math.max(peak, Math.abs(channel[frame]));
          }
        }
        const amplitude = (Math.min(1, peak / max)) ** .65 * height * .39 + .6;
        const cursor = waveView.toFraction((i + .5) / bars);
        ctx.fillStyle = ink + (cursor >= start && cursor <= end ? 'da' : '42');
        const pixels = Math.max(1, Math.round(amplitude / 2)) * 2;
        ctx.fillRect(Math.floor(timeX(cursor)), Math.round(height / 2) - pixels, 2, pixels * 2);
      }
    }
    for (const [edge, fraction] of [['start', start], ['end', end]]) {
      const handle = $('trim-' + edge);
      const minGap = trimGap(length);
      const label = (fraction * length).toFixed(3) + ' s';
      handle.hidden = sample === empty || fraction < view.start - 1e-8 || fraction > view.end + 1e-8;
      handle.style.left = timeX(fraction) + 'px';
      handle.setAttribute('aria-valuemin', (edge === 'start' ? 0 : (start + minGap) * length).toFixed(3));
      handle.setAttribute('aria-valuemax', (edge === 'start' ? (end - minGap) * length : length).toFixed(3));
      handle.setAttribute('aria-valuenow', (fraction * length).toFixed(3));
      handle.setAttribute('aria-valuetext', label);
      const time = $(edge + '-time');
      time.min = (edge === 'start' ? 0 : (start + minGap) * length).toFixed(3);
      time.max = (edge === 'start' ? (end - minGap) * length : length).toFixed(3);
      time.disabled = sample === empty;
      if (document.activeElement !== time || time.classList.contains('scrubbing')) time.value = (fraction * length).toFixed(3);
    }
  }

  let stretching = false;
  $('stretch-detect').addEventListener('click', () => {
    const sample = editorSample();
    if (!sample) return;
    const { start, end } = editorSettings();
    const bpm = sample.bpm ?? analyzeSample(extractSlice(sample, { start, end }, 0)).bpm;
    if (bpm) $('stretch-bpm').value = bpm;
    $('stretch-status').textContent = bpm ? 'Check the estimated BPM before rendering.' : 'No clear tempo found. Enter the original loop BPM.';
  });
  $('stretch-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const sample = editorSample();
    if (!sample || stretching) return;
    const timeField = $('stretch-bpm');
    const status = $('stretch-status');
    const bpm = project.bpm;
    const destinationBank = editorBank;
    const origin = editorSource();
    const toPad = () => freeSlicePads(project, destinationBank, origin, hasSound, 1)[0];
    const pad = toPad();
    if (pad === undefined) { status.textContent = 'No free pad. Clear an unused pad first.'; return; }
    stretching = true;
    $('stretch-render').disabled = true;
    status.textContent = 'Rendering at ' + bpm + ' BPM…';
    try {
      const rendered = await renderStretchedSample(sample, { ...editorSettings() }, timeField.valueAsNumber, bpm);
      const destination = toPad();
      if (destination === undefined) throw new Error('No free pad. Clear an unused pad and try again.');
      installSamples([{ pad: destination, sample: rendered }]);
      status.textContent = 'Saved on ' + padLabel(destination) + ' · ' + bpm + ' BPM. Original kept.';
      announce(status.textContent);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      stretching = false;
      $('stretch-render').disabled = !editorSample();
    }
  });

  for (const operation of editButtons) $('edit-' + operation).addEventListener('click', () => {
    const sample = editorSample();
    if (!sample) return;
    const { start, end } = editorSettings();
    const fade = clamp(Number($('edit-fade-ms').value) || 15, 1, 1000);
    const result = editWave(sample, start, end, operation, fade);
    if (!result) { announce('The selected range has no audio to normalize.'); return; }
    stopSamplePreview();
    if (showingDraft()) {
      lastEdit = { pad: null, stored: project.draft.sample, settings: { ...editorSettings() } };
      project.draft.sample = result;
    } else {
      lastEdit = { pad: selected, stored: project.samples[selected], settings: { ...editorSettings() } };
      project.samples[selected] = result;
    }
    if (operation === 'crop') { delete result.cutSource; editorSettings().start = 0; editorSettings().end = 1; }
    else refreshLinkedPads(result);
    updatePads();
    updateEditor();
    queueSave();
    const edited = { crop: sample.cutSource ? 'Cropped to trim. Previously linked pads kept their audio.' : 'Cropped to trim.', normalize: 'Normalized the trim range.', 'fade-in': 'Applied the fade-in.', 'fade-out': 'Applied the fade-out.' };
    announce(edited[operation]);
  });
  $('edit-undo').addEventListener('click', () => {
    if (lastEdit?.pad !== editorSource()) return;
    stopSamplePreview();
    if (showingDraft()) {
      project.draft = { sample: lastEdit.stored, settings: lastEdit.settings };
    } else {
      if (lastEdit.stored) project.samples[selected] = lastEdit.stored;
      else delete project.samples[selected];
      project.settings[selected] = lastEdit.settings;
    }
    lastEdit = undefined;
    refreshLinkedPads(editorSample() ?? {});
    updatePads();
    updateEditor();
    queueSave();
    announce('Last sample edit undone.');
  });

  function trimGap(length) {
    return Math.min(1, .001 / length);
  }
  function setTrim(edge, value) {
    const config = editorSettings();
    const gap = trimGap(duration(editorSample() ?? empty));
    stopSamplePreview();
    config[edge] = edge === 'start' ? clamp(value, 0, config.end - gap) : clamp(value, config.start + gap, 1);
    paintTrim();
    chopper.trimChanged();
    queueSave();
  }
  for (const edge of ['start', 'end']) {
    const handle = $('trim-' + edge);
    const time = $(edge + '-time');
    bindScrub(time, () => editorSettings()[edge] * duration(editorSample() ?? empty));
    function applyTime() {
      const length = duration(editorSample() ?? empty);
      if (time.value) setTrim(edge, Number(time.value) / length);
      time.value = (editorSettings()[edge] * length).toFixed(3);
    }
    time.addEventListener('input', () => { if (time.classList.contains('scrubbing')) applyTime(); });
    time.addEventListener('change', applyTime);
    const move = (event) => {
      setTrim(edge, waveformFraction(event.clientX));
    };
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      handle.setPointerCapture(event.pointerId);
      move(event);
    });
    handle.addEventListener('pointermove', (event) => {
      if (handle.hasPointerCapture(event.pointerId)) move(event);
    });
    handle.addEventListener('keydown', (event) => {
      const delta = (event.shiftKey ? .01 : .001) / duration(editorSample() ?? empty);
      const change = { ArrowRight: delta, ArrowUp: delta, ArrowLeft: -delta, ArrowDown: -delta, Home: -1, End: 1 }[event.key];
      if (change === undefined) return;
      event.preventDefault();
      setTrim(edge, editorSettings()[edge] + change);
    });
  }
  document.addEventListener('sajo:appearance', paintTrim);
  new ResizeObserver(paintTrim).observe($('waveform'));

  const grid = $('step-grid');
  bindGridArrows(grid, 'pad', 'step');
  let renderedTracks = [];
  let renderedBars = [];
  let renderedColumns;
  let gridNeedsRebuild = true;
  let paintSteps = false;
  let grooveMode = false;
  let grooveHit;
  function showGrooveHit() {
    grooveHit = grooveHit?.pattern === project.active && grooveHit.bar === editBar &&
      rhythmFor(project).steps.some(({ tick }) => tick === grooveHit.tick) &&
      hasHit(project, project.active, grooveHit.pad, grooveHit.tick, editBar) ? grooveHit : undefined;
    const groove = grooveHit && stepGroove(project, grooveHit.pattern, grooveHit.bar, grooveHit.tick, grooveHit.pad);
    $('groove-hit').textContent = grooveHit ? padLabel(grooveHit.pad) + ' · Step ' +
      (rhythmFor(project).steps.findIndex(({ tick }) => tick === grooveHit.tick) + 1) : 'Select a step with a hit.';
    $('groove-card').disabled = !grooveHit;
    $('groove-velocity').disabled = $('groove-offset').disabled = $('groove-repeats').disabled = $('groove-apply').disabled = !grooveHit;
    $('groove-offset').value = groove?.offset ?? 0;
    $('groove-velocity').value = groove?.velocity ?? 100;
    $('groove-hit').textContent += groove?.delay ? ' · Live timing' : '';
    $('groove-snap').disabled = !groove?.delay;
    $('groove-repeats').value = groove?.repeats ?? 1;
  }
  $('step-groove-controls').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!grooveHit) return;
    const { pattern, bar, tick, pad } = grooveHit;
    const previous = stepGroove(project, pattern, bar, tick, pad);
    const offset = $('groove-offset').valueAsNumber;
    setStepGroove(project, pattern, bar, tick, pad, offset, Number($('groove-repeats').value),
      $('groove-velocity').valueAsNumber, offset === (previous?.offset ?? 0) ? previous?.delay : 0, previous?.gate, previous?.loop, previous);
    queueSave();
    renderGrid();
    announce('Step groove updated.');
  });
  $('groove-snap').addEventListener('click', () => {
    if (!grooveHit) return;
    const { pattern, bar, tick, pad } = grooveHit;
    const groove = stepGroove(project, pattern, bar, tick, pad);
    if (!groove?.delay) return;
    setStepGroove(project, pattern, bar, tick, pad, 0, groove.repeats, groove.velocity, 0, groove.gate, groove.loop, groove);
    queueSave();
    renderGrid();
  });
  let stroke;
  let ignoreStepClick = false;

  function editCell(pad, step, on, bar = editBar) {
    const tick = rhythmFor(project).steps[step]?.tick;
    if (tick === undefined || stepHasEvent(project, project.active, bar, pad, tick) === on) return;
    if (on) setHitAt(project.active, pad, tick, true, bar);
    else if (clearStepEvents(project, project.active, bar, pad, tick)) {
      queueSave();
      renderGrid();
    }
    if (on && preferences.previewSteps && !running && !starting && hasSound(pad)) void transport.audition(pad).catch(audioError);
  }

  function selectStepTool(mode) {
    const paint = mode === 'paint';
    grooveMode = mode === 'groove';
    paintSteps = paint;
    grooveHit = undefined;
    $('step-groove-controls').hidden = !grooveMode;
    $('step-groove').setAttribute('aria-pressed', grooveMode);
    renderGrid();
    stroke = undefined;
    grid.classList.toggle('seq-painting', paint);
    $('step-tap').setAttribute('aria-pressed', !paint && !grooveMode);
    $('step-paint').setAttribute('aria-pressed', paint);
    $('step-hint').textContent = grooveMode ? 'Tap a filled cell. Negative shift plays earlier; positive plays later.' : paint ? 'Drag along a row. Start on a filled cell to erase.' : 'Tap a cell to toggle a hit. Slice notes also appear here; clearing a cell removes its slice notes.';
  }
  $('step-tap').addEventListener('click', () => selectStepTool('tap'));
  $('step-paint').addEventListener('click', () => selectStepTool('paint'));
  $('step-groove').addEventListener('click', () => selectStepTool('groove'));
  grid.addEventListener('pointerdown', (event) => {
    ignoreStepClick = false;
    const cell = event.target.closest('button[data-pad][data-step]');
    if (!paintSteps || stroke || event.button !== 0 || !cell) return;
    const pad = Number(cell.dataset.pad);
    const step = Number(cell.dataset.step);
    stroke = { id: event.pointerId, pad, step, pattern: project.active, bar: Number(cell.dataset.bar),
      on: cell.getAttribute('aria-pressed') !== 'true', deferred: event.pointerType === 'touch',
      x: event.clientX, y: event.clientY };
    ignoreStepClick = true;
    grid.setPointerCapture(event.pointerId);
    cell.focus({ preventScroll: true });
    if (!stroke.deferred) editCell(pad, step, stroke.on, stroke.bar);
  });
  grid.addEventListener('pointermove', (event) => {
    if (stroke?.id !== event.pointerId || stroke.pattern !== project.active) return;
    if (stroke.deferred) {
      if (Math.hypot(event.clientX - stroke.x, event.clientY - stroke.y) < 6) return;
      stroke.deferred = false;
      editCell(stroke.pad, stroke.step, stroke.on, stroke.bar);
    }
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('#step-grid button[data-pad][data-step]');
    if (!cell || Number(cell.dataset.pad) !== stroke.pad) return;
    const step = Number(cell.dataset.step);
    const bar = Number(cell.dataset.bar);
    const steps = rhythmFor(project).steps.length;
    const old = stroke.bar * steps + stroke.step;
    const target = bar * steps + step;
    if (target === old) return;
    for (let index = Math.min(old, target); index <= Math.max(old, target); index++) {
      editCell(stroke.pad, index % steps, stroke.on, Math.floor(index / steps));
    }
    stroke.bar = bar;
    stroke.step = step;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) grid.addEventListener(type, (event) => {
    if (stroke?.id !== event.pointerId) return;
    if (event.type === 'pointerup' && stroke.deferred && stroke.pattern === project.active) {
      editCell(stroke.pad, stroke.step, stroke.on, stroke.bar);
    }
    stroke = undefined;
  });
  grid.addEventListener('sequence-zoom-cancel', () => { stroke = undefined; });
  function visibleStepWindow() {
    return viewStepWindow(project, project.active, editBar, rhythmFor(project), $('steps-view'));
  }
  function stepBars() {
    const rhythm = rhythmFor(project);
    const { bars, beats } = viewStepRange(editBar, rhythm, $('steps-view'));
    return barsInView(project, project.active, editBar, beats ? Math.ceil(beats / rhythm.pulses.length) : bars);
  }
  for (const fill of document.querySelectorAll('[data-step-fill]')) fill.addEventListener('click', () => {
    let count = 0;
    for (const { bar, tick } of fillSteps(visibleStepWindow().columns, fill.dataset.stepFill)) {
      if (stepHasEvent(project, project.active, bar, selected, tick)) continue;
      writeHit(project, project.active, selected, tick, true, bar);
      count++;
    }
    if (count) { queueSave(); renderGrid(); }
    fill.closest('details').open = false;
    fill.closest('details').querySelector('summary').focus();
    announce(count ? 'Added ' + count + ' hits to ' + padLabel(selected) + '.' : 'Those steps are already filled.');
  });
  grid.addEventListener('sequence-bars-change', () => renderGrid(true));
  function visibleTracks() {
    const pads = padSlots(bank);
    return showTracks ? pads : pads.filter((pad) =>
      DEFAULT_TRACKS.includes(pad % BANK_SIZE) || stepBars().some((bar) => rhythmFor(project).events.some(({ tick }) =>
        hasHit(project, project.active, pad, tick, bar) || notesAt(project, project.active, tick, bar).some((note) => note.pad === pad))) || pad === selected);
  }
  function markPlayhead() {
    if ($('sequence-page').hidden || $('steps-view').hidden) return;
    grid.querySelectorAll('.current').forEach((cell) => cell.classList.remove('current'));
    if (playhead >= 0 && stepBars().includes(playingBar)) {
      const cells = grid.querySelectorAll('[data-bar="' + playingBar + '"][data-step="' + playhead + '"]');
      cells.forEach((cell) => cell.classList.add('current'));
      if ($('seq-follow').checked) revealCell($('step-scroll'), cells[0]);
    }
  }
  function setHitAt(pattern, pad, tick, on, bar = editBar) {
    if (hasHit(project, pattern, pad, tick, bar) === on) return;
    writeHit(project, pattern, pad, tick, on, bar);
    if (pattern === project.active && stepBars().includes(bar)) {
      const step = rhythmFor(project).steps.findIndex((cell) => cell.tick === tick);
      const cell = grid.querySelector('[data-pad="' + pad + '"][data-bar="' + bar + '"][data-step="' + step + '"]');
      cell?.setAttribute('aria-pressed', on);
      if (!on && cell) { cell.classList.remove('step-grooved'); delete cell.dataset.groove; }
    }
    queueSave();
  }
  function setStepAttribute(cell, name, value) {
    if (cell.getAttribute(name) === value) return;
    if (value === null) cell.removeAttribute(name);
    else cell.setAttribute(name, value);
  }

  function paintStep(cell, pad, tick, bar = Number(cell.dataset.bar)) {
    const slice = sliceNotesInStep(project, project.active, bar, pad, tick).length > 0;
    const hit = hasHit(project, project.active, pad, tick, bar);
    const on = hit || slice;
    const groove = hit && stepGroove(project, project.active, bar, tick, pad);
    setStepAttribute(cell, 'aria-pressed', String(on));
    cell.classList.toggle('step-slice', slice);
    setStepAttribute(cell, 'title', slice ? 'Slice Roll note. Turn off to remove this step and its slice notes.' : null);
    cell.classList.toggle('step-grooved', Boolean(groove));
    cell.classList.toggle('step-groove-selected', grooveMode && grooveHit?.pad === pad && grooveHit?.tick === tick && grooveHit?.bar === bar);
    setStepAttribute(cell, 'data-groove', groove ? (groove.repeats > 1 ? '×' + groove.repeats : groove.offset > 0 || groove.delay ? '+' : groove.offset < 0 ? '−' : groove.chance !== undefined ? groove.chance + '%' : String(groove.velocity ?? '•')) : null);
  }

  function renderGrid(force = false) {
    gridNeedsRebuild ||= force;
    if (page !== 'sequence') return;
    const tracks = visibleTracks();
    if (grooveMode) showGrooveHit();
    const rhythm = rhythmFor(project);
    refreshVelocity();
    const { bars, columns } = visibleStepWindow();
    grid.style.setProperty('--step-count', columns.length);
    if (!gridNeedsRebuild && renderedColumns === columns.length && String(tracks) === String(renderedTracks) && String(bars) === String(renderedBars)) {
      grid.querySelectorAll('.step').forEach((cell) => {
        paintStep(cell, Number(cell.dataset.pad), rhythm.steps[Number(cell.dataset.step)].tick);
      });
      grid.querySelectorAll('[data-track]').forEach((node) => setStepAttribute(node, 'aria-pressed', String(Number(node.dataset.track) === selected)));
      markPlayhead();
      return;
    }
    const focusedTrack = document.activeElement?.dataset.track;
    renderedTracks = tracks;
    renderedBars = bars;
    renderedColumns = columns.length;
    gridNeedsRebuild = false;
    const content = document.createDocumentFragment();
    appendBeatRuler(content, rhythm, 'Pad / beat', 'step', bars, columns.length);
    for (const pad of tracks) {
      const label = button('track-label seq-track', 'Select ' + getName(pad), () => selectPad(pad));
      label.dataset.track = pad;
      label.setAttribute('aria-pressed', pad === selected);
      label.style.setProperty('--pad-color', 'var(' + padInk(pad) + ')');
      label.innerHTML = '<span class="seq-pad-id"></span><span></span>';
      label.firstElementChild.textContent = padLabel(pad);
      label.lastElementChild.textContent = getName(pad);
      content.append(label);
      for (const { bar, step } of columns) {
        const stepButton = button('step' + (rhythm.steps[step].group % 2 ? ' alt' : ''), getName(pad) + ', bar ' + (bar + 1) + ', step ' + (step + 1), (event) => {
          if (ignoreStepClick && event.detail !== 0) return;
          if (grooveMode) {
            const { tick } = rhythm.steps[step];
            if (!hasHit(project, project.active, pad, tick, bar)) return;
            if (bar !== editBar) { goToBar(bar); }
            grooveHit = { pad, tick, pattern: project.active, bar };
            renderGrid();
          } else editCell(pad, step, stepButton.getAttribute('aria-pressed') !== 'true', bar);
        });
        stepButton.dataset.step = step;
        stepButton.dataset.bar = bar;
        if (step === 0) stepButton.classList.add('seq-bar-start');
        stepButton.dataset.pad = pad;
        stepButton.style.setProperty('--pad-color', 'var(' + padInk(pad) + ')');
        paintStep(stepButton, pad, rhythm.steps[step].tick);
        content.append(stepButton);
      }
    }
    grid.replaceChildren(content);
    if (focusedTrack !== undefined) grid.querySelector('[data-track="' + focusedTrack + '"]')?.focus();
    markPlayhead();
  }

  function selectPattern(index) {
    if (recording && index !== project.active) finishRecording();
    if (project.active !== index) for (const id of takeViews) delete $(id).dataset.takeThrough;
    project.active = index;
    editBar = Math.min(editBar, patternLength(project, index) - 1);
    renderPatterns();
    renderBarControls();
    renderGrid();
    arranger.render();
    queueSave();
  }
  const patternButtons = PATTERNS.map((name, index) => {
    const node = button('pattern', 'Pattern ' + name, () => selectPattern(index));
    node.dataset.pattern = index;
    node.textContent = name;
    $('patterns').append(node);
    return node;
  });
  function renderPatterns() {
    patternButtons.forEach((node) => node.setAttribute('aria-pressed', Number(node.dataset.pattern) === project.active));
  }
  function goToBar(index) {
    editBar = index;
    renderBarControls();
    renderGrid();
    arranger.render();
  }

  function renderBarControls() {
    const length = patternLength(project, project.active);
    const lengthPicker = $('pattern-length');
    if (lengthPicker.options.length !== PATTERN_BARS) {
      lengthPicker.replaceChildren(...Array.from({ length: PATTERN_BARS }, (_, i) => new Option(i === 0 ? '1 bar' : (i + 1) + ' bars', i + 1)));
    }
    lengthPicker.value = length;
    const jump = $('pattern-bar-jump');
    const short = length <= 8;
    $('pattern-bars').hidden = !short;
    jump.hidden = short;
    if (short) {
      $('pattern-bars').replaceChildren(...Array.from({ length }, (_, index) => {
        const node = button('secondary', 'Edit bar ' + (index + 1), () => goToBar(index));
        node.textContent = 'Bar ' + (index + 1);
        node.setAttribute('aria-pressed', index === editBar);
        return node;
      }));
    } else {
      if (jump.options.length !== length) jump.replaceChildren(...Array.from({ length }, (_, i) => new Option('Bar ' + (i + 1), i)));
      jump.value = editBar;
    }
  }
  $('pattern-bar-jump').addEventListener('change', () => goToBar(Number($('pattern-bar-jump').value)));
  $('pattern-length').addEventListener('change', () => {
    halt(true);
    const length = Number($('pattern-length').value);
    if (!Number.isInteger(length) || length < 1 || length > PATTERN_BARS) return;
    ensurePatternBars(project, project.active, length);
    project.patternLengths[project.active] = length;
    goToBar(Math.min(editBar, length - 1));
    queueSave();
  });
  const copyDialog = $('copy-pattern-dialog');
  const copyTarget = $('copy-pattern-target');
  let copySource;
  function describeCopy() {
    const occupied = patternHasData(project, Number(copyTarget.value));
    $('copy-pattern-description').textContent = occupied
      ? 'Replace the steps and Piano Roll notes in pattern ' + PATTERNS[Number(copyTarget.value)] + ' across all banks. Song clips using it will play the copy.'
      : 'Copy steps and Piano Roll notes across all banks. Any Song clips using this pattern will play the copy.';
    $('confirm-copy-pattern').textContent = occupied ? 'Replace pattern' : 'Copy pattern';
  }
  $('copy-pattern').addEventListener('click', () => {
    copySource = project.active;
    $('copy-pattern-source').textContent = PATTERNS[copySource];
    const options = PATTERNS.flatMap((name, index) => index === copySource ? [] : [new Option(
      'Pattern ' + name + (patternHasData(project, index) ? ' · has events' : ' · empty'), index,
    )]);
    copyTarget.replaceChildren(...options);
    copyTarget.value = (options.find(({ value }) => !patternHasData(project, Number(value))) ?? options[0]).value;
    describeCopy();
    copyDialog.returnValue = '';
    copyDialog.showModal();
    copyTarget.focus();
  });
  copyTarget.addEventListener('change', describeCopy);
  copyDialog.addEventListener('close', () => {
    if (copyDialog.returnValue !== 'copy') return;
    const target = Number(copyTarget.value);
    copyPattern(project, copySource, target);
    selectPattern(target);
    announce('Pattern ' + PATTERNS[copySource] + ' copied to ' + PATTERNS[target] + '.');
  });
  $('show-tracks').addEventListener('click', () => {
    showTracks = !showTracks;
    $('show-tracks').setAttribute('aria-pressed', showTracks);
    $('show-tracks').textContent = showTracks ? 'Show used pads' : 'Show all 16 pads';
    renderGrid();
  });

  let clearTarget;
  $('clear').addEventListener('click', () => {
    clearTarget = project.active;
    $('clear-pattern').textContent = PATTERNS[clearTarget];
    $('clear-dialog').returnValue = '';
    $('clear-dialog').showModal();
  });
  $('clear-dialog').addEventListener('close', () => {
    if ($('clear-dialog').returnValue !== 'clear') return;
    replacePatternGroove(project, clearTarget);
    for (const field of ['rowBars', 'xyAutomation']) {
      for (const key of Object.keys(project[field] ?? {})) if (key.startsWith(clearTarget + ':')) delete project[field][key];
    }
    project.patterns[clearTarget] = emptyPattern();
    project.tripletPatterns[clearTarget] = emptyPattern();
    project.tripletNotes[clearTarget] = blankNotes(MAX_TRIPLET_STEPS);
    project.extraBars[clearTarget] = project.extraBars[clearTarget].map(() => emptyBar());
    arranger.clearNotes(clearTarget);
    renderGrid();
    queueSave();
    announce('Pattern ' + PATTERNS[clearTarget] + ' cleared.');
  });

  function updatePlay() {
    const play = $('play');
    const label = running ? 'Pause' : 'Play';
    play.querySelector('[data-icon]').innerHTML = icon(running ? 'pause' : 'play');
    $('play-label').textContent = label;
    play.setAttribute('aria-label', label);
  }
  async function start() {
    if (starting || running) return;
    const request = ++transportRequest;
    starting = true;
    try {
      await transport.ready();
      if (request !== transportRequest) return;
      transport.start(arranger.isSong() && !studioTools?.live(), studioTools?.live());
      running = true;
      updatePlay();
    } catch {
      if (request === transportRequest) audioError();
    } finally {
      if (request === transportRequest) starting = false;
    }
  }
  function halt(reset) {
    noteRecorder.finish();
    transportRequest++;
    starting = false;
    chopper.stopPlayback();
    stopSamplePreview();
    transport.halt(reset || studioTools?.live());
    studioTools?.stop();
    running = false;
    updatePlay();
    if (reset && recording) finishRecording();
    flushXY();
  }
  function stopForPreview() {
    if (running || starting || recording) halt(true);
    liveLooper?.stop();
  }
  $('transport-loop').addEventListener('click', (event) => {
    const button = event.currentTarget;
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
  });
  function finishRecording() {
    noteRecorder.finish();
    clearInterval(takeTimer);
    takeTimer = undefined;
    recording = false;
    freeTake = undefined;
    takeToggles.clear();
    takeGroup = undefined;
    $('record').setAttribute('aria-pressed', 'false');
  }
  function activeLoopRange(song) {
    if (!$('loop-range-on').checked) return;
    const rhythm = rhythmFor(project);
    const total = song ? songEndTick(project) : rhythm.ticks * patternLength(project, project.active);
    const first = $('loop-first').valueAsNumber;
    const last = $('loop-last').valueAsNumber;
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last) return;
    const start = beatEnd(rhythm, Math.min(first - 1, PATTERN_BARS * 5));
    const end = Math.min(total, beatEnd(rhythm, Math.min(last, PATTERN_BARS * 5)));
    if (start < end) return { start, end };
  }
  function highlightRange() {
    const first = $('loop-first').valueAsNumber;
    const last = $('loop-last').valueAsNumber;
    const enabled = $('loop-range-on').checked;
    $('sequence-page').classList.toggle('picking-loop', enabled);
    for (const band of document.querySelectorAll('[data-loop-beat]')) {
      const beat = Number(band.dataset.loopBeat);
      band.classList.toggle('loop-beat-mark', enabled && beat >= first && beat <= last);
    }
  }
  const loopObserver = new MutationObserver(highlightRange);
  for (const id of ['step-grid', 'piano-grid', 'slice-roll-grid']) loopObserver.observe($(id), { childList: true });
  let rangeDrag;
  const sequence = $('sequence-page');
  sequence.addEventListener('pointerdown', (event) => {
    const band = event.target.closest('[data-loop-beat]');
    if (!band || !$('loop-range-on').checked || event.button !== 0) return;
    rangeDrag = { id: event.pointerId, first: Number(band.dataset.loopBeat) };
    if (running || starting) halt(true);
    sequence.setPointerCapture(event.pointerId);
    $('loop-first').value = $('loop-last').value = rangeDrag.first;
    highlightRange();
  });
  sequence.addEventListener('pointermove', (event) => {
    if (rangeDrag?.id !== event.pointerId) return;
    const band = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-loop-beat]');
    if (!band) return;
    const beat = Number(band.dataset.loopBeat);
    $('loop-first').value = Math.min(rangeDrag.first, beat);
    $('loop-last').value = Math.max(rangeDrag.first, beat);
    highlightRange();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) sequence.addEventListener(name, (event) => {
    if (rangeDrag?.id === event.pointerId) rangeDrag = undefined;
  });
  for (const id of ['loop-range-on', 'loop-first', 'loop-last']) $(id).addEventListener('change', () => {
    if (running || starting) halt(true);
    highlightRange();
    if ($('loop-range-on').checked && !activeLoopRange(arranger.isSong())) announce('Choose a loop range inside the pattern or Song.');
  });

  function togglePlay() {
    if (recording) finishRecording();
    if (running || starting) halt(false);
    else void start();
  }
  function toggleRecord() {
    if (recording) { finishRecording(); return; }
    if (arranger.isSong()) { announce('Leave Song to record into a pattern.'); return; }
    halt(true);
    recording = true;
    takeGroup = {};
    freeTake = createFreeRecording(project, project.active, editBar);
    $('record').setAttribute('aria-pressed', 'true');
    announce('Recording armed · play the pads to begin.');
  }
  $('play').addEventListener('click', togglePlay);
  $('stop').addEventListener('click', () => { halt(true); liveLooper?.stop(); });
  $('record').addEventListener('click', toggleRecord);
  let samplePreviewVoice;
  let samplePreviewPosition;
  let samplePreviewRequest = 0;
  let samplePreviewPlaying = false;
  let samplePreviewBpm;
  let samplePreviewSwing = 0;
  let samplePreviewContext;
  let sampleClockTimer;
  const sampleClicks = new Set();
  const sampleTap = createTapTempo(40, 240);
  const sampleBpmInput = $('sample-preview-bpm');
  const metronomeButton = $('sample-metronome');
  function stopSampleClock() {
    clearInterval(sampleClockTimer);
    for (const source of sampleClicks) source.stop();
    sampleClicks.clear();
  }
  function syncSampleClock() {
    stopSampleClock();
    const context = samplePreviewContext;
    if (page !== 'sample' || !context || !samplePreviewVoice || metronomeButton.getAttribute('aria-pressed') !== 'true') return;
    const beat = 60 / (samplePreviewBpm ?? project.bpm);
    const swing = .5 + samplePreviewSwing / 400;
    let beatAt = context.currentTime + .015;
    let offbeat = false;
    function schedule() {
      if (beatAt < context.currentTime - beat) {
        beatAt = context.currentTime + .015;
        offbeat = false;
      }
      while (beatAt + (offbeat ? swing * beat : 0) < context.currentTime + .085) {
        const at = beatAt + (offbeat ? swing * beat : 0);
        if (at >= context.currentTime) {
          const source = click(context, context.destination, at, !offbeat, offbeat ? 18 : 36);
          sampleClicks.add(source);
          source.addEventListener('ended', () => sampleClicks.delete(source));
        }
        if (offbeat) beatAt += beat;
        offbeat = !offbeat;
      }
    }
    schedule();
    sampleClockTimer = setInterval(schedule, 25);
  }
  function setSampleBpm(bpm) {
    samplePreviewBpm = bpm;
    sampleBpmInput.value = bpm;
    syncSampleClock();
  }
  sampleBpmInput.addEventListener('change', () => {
    sampleTap.reset();
    setSampleBpm(clamp(Math.round(sampleBpmInput.valueAsNumber || samplePreviewBpm || project.bpm), 40, 240));
  });
  $('sample-preview-swing').addEventListener('change', ({ target }) => {
    samplePreviewSwing = clamp(Math.round(target.valueAsNumber || 0), 0, 75);
    target.value = samplePreviewSwing;
    syncSampleClock();
  });
  $('sample-tap-tempo').addEventListener('click', () => {
    const { bpm, ignored } = sampleTap.tap(performance.now());
    if (ignored) return;
    if (bpm === null) announce('Tap in time at least three times to estimate sample BPM.');
    else {
      setSampleBpm(bpm);
      announce('Sample preview set to ' + bpm + ' BPM.');
    }
  });
  $('sample-apply-tempo').addEventListener('click', () => applyProjectTempo(samplePreviewBpm ?? project.bpm));
  metronomeButton.addEventListener('click', () => {
    metronomeButton.setAttribute('aria-pressed', metronomeButton.getAttribute('aria-pressed') !== 'true');
    syncSampleClock();
  });
  $('sample-record').addEventListener('click', () => {
    stopSamplePreview();
    chopper.stopPlayback();
    $('record-pad').click();
  });
  function updateSamplePreview() {
    if (canvas.hasAttribute('aria-pressed')) canvas.setAttribute('aria-pressed', String(page === 'pads' && samplePreviewPlaying));
    $('pad-wave-state').hidden = page !== 'pads' || !samplePreviewPlaying;
    $('audition-pause').disabled = !samplePreviewPlaying;
    $('audition-stop').disabled = !samplePreviewPlaying && samplePreviewPosition == null;
  }
  function stopSamplePreview() {
    samplePreviewRequest++;
    stopSampleClock();
    samplePreviewContext = undefined;
    samplePreviewVoice?.release();
    samplePreviewVoice = undefined;
    samplePreviewPlaying = false;
    samplePreviewPosition = undefined;
    updateSamplePreview();
  }
  async function playSamplePreview(once = false) {
    if (!editorSample()) return;
    if (page === 'sample') stopForPreview();
    if (samplePreviewPlaying) return;
    chopper.stopPlayback();
    const request = ++samplePreviewRequest;
    samplePreviewPlaying = true;
    updateSamplePreview();
    try {
      const previewSettings = { ...editorSettings(), previewStart: samplePreviewPosition };
      const context = await transport.ready();
      if (request !== samplePreviewRequest) return;
      const voice = await auditionEditor(previewSettings, !once && (page === 'pads' || $('audition-loop').getAttribute('aria-pressed') === 'true'),
        page === 'sample' ? samplePreviewBpm : undefined);
      if (request !== samplePreviewRequest) { voice?.release(); return; }
      if (!voice) { stopSamplePreview(); announce('No sound from this pad. Check its level, mute and solo.'); return; }
      samplePreviewVoice = voice;
      samplePreviewContext = context;
      syncSampleClock();
      voice.onEnd(() => { if (request === samplePreviewRequest) stopSamplePreview(); });
    } catch (error) { if (request === samplePreviewRequest) { stopSamplePreview(); audioError(error); } }
  }
  $('audition').addEventListener('click', () => void playSamplePreview());
  $('audition-pause').addEventListener('click', () => {
    if (!samplePreviewPlaying) return;
    samplePreviewPosition = samplePreviewVoice?.progress() ?? samplePreviewPosition ?? (editorSettings().reverse ? editorSettings().end : editorSettings().start);
    samplePreviewRequest++;
    stopSampleClock();
    samplePreviewContext = undefined;
    samplePreviewVoice?.release();
    samplePreviewVoice = undefined;
    samplePreviewPlaying = false;
    updateSamplePreview();
  });
  $('audition-stop').addEventListener('click', stopSamplePreview);
  $('audition-loop').addEventListener('click', () => {
    const loop = $('audition-loop');
    loop.setAttribute('aria-pressed', loop.getAttribute('aria-pressed') !== 'true');
    if (samplePreviewPlaying) {
      $('audition-pause').click();
      void playSamplePreview();
    }
  });
  $('metronome').setAttribute('aria-pressed', project.metronome);
  $('metronome').addEventListener('click', () => {
    project.metronome = !project.metronome;
    $('metronome').setAttribute('aria-pressed', project.metronome);
    queueSave();
  });
  const rhythmLabel = $('rhythm-settings');
  const pullRhythm = () => {
    const rhythm = rhythmFor(project);
    $('rhythm-meter').value = rhythm.meter;
    $('rhythm-grid').value = project.grid ?? 'straight';
    $('click-volume').value = project.clickVolume ?? 80;
    $('count-in').value = project.countIn ?? 0;
    rhythmLabel.textContent = rhythm.meter;
  };
  pullRhythm();
  transport.setRepeatRate(rateSelect.value);
  renderRepeat();
  rhythmLabel.addEventListener('click', () => $('rhythm-dialog').showModal());
  $('settings-rhythm').addEventListener('click', () => { $('settings-menu').open = false; rhythmLabel.click(); });
  for (const [id, field] of [['rhythm-meter', 'meter'], ['rhythm-grid', 'grid']]) {
    $(id).addEventListener('change', () => {
      halt(true);
      project[field] = $(id).value;
      pullRhythm();
      renderRepeat();
      renderGrid(true);
      arranger.render();
      queueSave();
      announce(field === 'meter' ? 'Meter set to ' + project.meter + '.' : 'Grid changed. Notes keep their rhythmic positions.');
    });
  }
  $('count-in').addEventListener('change', () => { project.countIn = Number($('count-in').value); queueSave(); });
  bindScrub($('click-volume'), () => project.clickVolume ?? 80);
  $('click-volume').addEventListener('input', () => {
    if ($('click-volume').value && $('click-volume').validity.valid) {
      project.clickVolume = Number($('click-volume').value);
      queueSave();
    }
  });
  $('click-volume').addEventListener('change', () => {
    if ($('click-volume').value) project.clickVolume = clamp(Math.round(Number($('click-volume').value)), 0, 100);
    $('click-volume').value = project.clickVolume ?? 80;
    queueSave();
  });

  const bpmInput = $('bpm');
  const tapTempo = createTapTempo(Number(bpmInput.min), Number(bpmInput.max));
  function applyProjectTempo(bpm) {
    project.bpm = bpm;
    bpmInput.value = bpm;
    transport.updateMix('tempo');
    if (page === 'effects') mixer.renderEffects();
    queueSave();
    announce('Project tempo set to ' + bpm + ' BPM.');
  }

  $('tap-tempo').addEventListener('click', () => {
    const { bpm, ignored } = tapTempo.tap(performance.now());
    if (ignored) return;
    if (bpm === null) announce('Tap a few times in rhythm to set the tempo.');
    else applyProjectTempo(bpm);
  });

  for (const [key, min, max] of [['bpm', 40, 240], ['swing', 0, 75]]) {
    const node = $(key);
    node.value = project[key];
    node.inputMode = 'numeric';
    bindScrub(node, () => project[key], key === 'bpm' ? 4 : 5);
    node.addEventListener('input', () => {
      if (key === 'bpm') tapTempo.reset();
      if (!node.validity.valid || !node.value) return;
      project[key] = Number(node.value);
      if (key === 'bpm') transport.updateMix('tempo');
      queueSave();
    });
    node.addEventListener('change', () => {
      project[key] = node.value ? clamp(Math.round(Number(node.value)), min, max) : project[key];
      node.value = project[key];
      if (key === 'bpm') { transport.updateMix('tempo'); if (page === 'effects') mixer.renderEffects(); }
      queueSave();
    });
  }
  const formatPercent = (value) => value + '%';
  $('master').value = project.master;
  bindScrub($('master'), () => project.master);
  bindScrub($('piano-velocity'), () => Number($('piano-velocity').value) || 85);
  paintRange($('master'), $('master-value'), formatPercent);
  $('master').addEventListener('input', () => {
    if (!$('master').value || !$('master').validity.valid) return;
    project.master = Number($('master').value);
    transport.setMaster();
    mixer.setMasterValue();
    paintRange($('master'), $('master-value'), formatPercent);
    queueSave();
  });
  $('master').addEventListener('change', () => {
    if ($('master').value) project.master = clamp(Math.round(Number($('master').value)), 0, 100);
    $('master').value = project.master;
    transport.setMaster();
    mixer.setMasterValue();
    paintRange($('master'), $('master-value'), formatPercent);
    queueSave();
  });
  $('project-name').value = project.name;
  $('project-name').addEventListener('input', () => {
    project.name = $('project-name').value.trim() || 'Untitled beat';
    queueSave();
  });
  $('project-name').addEventListener('change', () => { $('project-name').value = project.name; });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.repeat || event.metaKey || event.altKey || event.ctrlKey ||
      event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
    if (event.code === 'Space') {
      if (event.target.closest?.('button, summary')) return;
      event.preventDefault();
      if (page === 'sample' && !event.target.closest?.('#studio-controls')) {
        if (samplePreviewPlaying) $('audition-pause').click();
        else void playSamplePreview();
      } else togglePlay();
    } else if (!event.shiftKey && preferences.keyboardPads) {
      const key = event.key.toLowerCase();
      const pad = key.length === 1 ? KEYS.indexOf(key) : -1;
      if (pad >= 0 && (page === 'pads' || page === 'sequence')) {
        if (eraseMode) requestClearPad(bank * BANK_SIZE + pad);
        else strike(bank * BANK_SIZE + pad, keyToken(event));
      }
    }
  });

  document.addEventListener('keyup', (event) => releasePerformance(keyToken(event)));
  window.addEventListener('blur', () => {
    noteRecorder.finish();
    transport.releaseHeld();
  });
  function stopInBackground() {
    halt(true);
    void save();
  }
  if (androidApp) window.addEventListener('sajo-android-background', stopInBackground);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (androidApp || preferences.stopOnHide) {
      stopInBackground();
    } else {
      stopSamplePreview();
      noteRecorder.finish();
      transport.releaseHeld();
      void save();
    }
  });

  connectSequenceZoom();

  const editHit = editHitDialog(getName, () => { queueSave(); renderGrid(); });
  const arranger = connectArranger({
    project,
    getName, hasSound, getSample, peaksFor,
    selectedPad: () => selected,
    activeBank: () => bank,
    selectPad,
    onChange: queueSave,
    editBar: () => editBar, goToBar,
    announce, editHit,
    openSliceSource: (pad) => {
      if (pad !== null) selectPad(pad);
      editingDraft = pad === null;
      showPage('sample');
      showSampleOptions('chop');
      $('sample-chop-toggle').focus({ preventScroll: true });
    },
    onMode: (next, previous) => {
      if (next === 'song' || previous === 'song') halt(true);
      if (next === 'steps') { renderGrid(); requestAnimationFrame(markPlayhead); }
      requestAnimationFrame(highlightRange);
    },
    listen: (note) => void transport.audition(note.pad, project.settings[note.pad], note).catch(audioError),
    perform: playRollInput,
  });

  const mixer = connectMixer({
    project, transport, getName, preferences,
    getBank: () => bank,
    getPad: () => selected, selectPad,
    openEffects: (target, effect) => {
      if (target !== 'master') selectPad(target);
      mixer.setScope(target === 'master' ? 'master' : 'pad');
      showPage('effects');
      $('effects-title').focus({ preventScroll: true });
      if (effect) mixer.openEffect(effect);
    },
    onchange: (scope) => {
      if (scope === 'master') {
        $('master').value = project.master;
        paintRange($('master'), $('master-value'), formatPercent);
      }
      queueSave();
    },
  });

  $('kit-select').replaceChildren(new Option('Empty bank', 'empty'), ...kits.map((kit) => new Option(kit.name, kit.id)));
  $('kit-select').addEventListener('change', () => {
    if ($('kit-select').value.startsWith('pack:')) return;
    for (const pad of padSlots(bank)) if (!project.samples[pad]) transport.stopPad(pad);
    project.kits[bank] = $('kit-select').value;
    if (lastEdit && lastEdit.pad !== null && bankOf(lastEdit.pad) === bank && !lastEdit.stored) lastEdit = undefined;
    updatePads();
    if (page === 'pads' || page === 'sample') updateEditor();
    renderGrid(true);
    arranger.render();
    queueSave();
    if (page === 'mixer') mixer.renderFaders();
    if (page === 'effects') mixer.renderEffects();
    const kit = kits.find((item) => item.id === project.kits[bank]);
    if (kit) announce(kit.desc + (kit.bpm ? ' · loops at ' + kit.bpm + ' BPM.' : '.'));
  });

  const chopper = connectChopper({
    pad: editorSource,
    padHasSound: hasSound,
    destinationBank: () => editorBank,
    chooseSliceGroup: (choice, destinations) => sliceChokeGroup(choice, destinations, project.settings),
    onCutsChange: queueSave,
    onLinkChange: (sample, link) => replaceCutSource(sample, link),
    trim: editorSettings,
    inset: WAVE_INSET,
    toView: waveView.toView,
    waveformFraction,
    tempo: () => project.bpm,
    beatsPerBar: () => rhythmFor(project).ticks / TICKS_PER_QUARTER,
    playTrim: () => { stopForPreview(); stopSamplePreview(); return auditionEditor({ ...editorSettings(), reverse: false, pitch: 0, fitBeats: 0 }); },
    onAudioError: audioError,
    onAssignMode: () => {
      $('editor-pad-picker').open = true;
      showSampleOptions(null);
      if (levels === 'off') return;
      levels = 'off';
      $('levels-mode').value = 'off';
      updatePads();
    },
    audition: (region, loop, ended) => { stopForPreview(); stopSamplePreview(); return transport.auditionSlice(selected, region, loop, ended, showingDraft() ? project.draft : undefined); },
    stopAudition: transport.stopSlice,
    applyTempo: (bpm) => {
      tapTempo.reset();
      applyProjectTempo(bpm);
    },
    transfer: (slices) => {
      installSamples(slices);
      announce('Loaded ' + slices.length + ' slices onto pads.');
    },
    sendLoopPad: (sample, parts, sourcePad, estimate) => {
      const [pad] = freeSlicePads(project, editorBank, sourcePad, hasSound, 1);
      if (pad === undefined) { $('chop-status').textContent = 'Free one unused pad in the bank.'; return; }
      const sourceBpm = $('stretch-bpm').valueAsNumber;
      const loopSlices = loopSliceDetails({ bpm: sample.bpm || sourceBpm || estimate || project.bpm,
        bounds: [parts[0].start, ...parts.map((part) => part.end)] });
      if (!loopSlices) { $('chop-status').textContent = 'The slice markers cannot be used for a loop.'; return; }
      installSamples([{ pad, sample: { ...sample, name: sample.name.slice(0, 380) + ' · Loop', loopSlices },
        settings: { ...defaultSettings(), playMode: 'shot' } }]);
      $('chop-status').textContent = parts.length + ' slices on ' + padLabel(pad) + ' · source ' + Math.round(loopSlices.bpm) + ' BPM.';
      announce('Loop assigned to ' + padLabel(pad) + '. Use Hit settings to select individual slices.');
    },
    sendToRoll: (sample, parts, settings, sourcePad, linked) => {
      if (sample.cutSource) {
        const firstCut = Object.entries(project.samples).find(([, entry]) => entry.slice?.group === sample.cutSource.group);
        if (firstCut) selectBank(bankOf(Number(firstCut[0])));
        arranger.openSlices(sample.cutSource.group);
        showPage('sequence');
        return;
      }
      const destinations = freeSlicePads(project, editorBank, sourcePad, hasSound, parts.length);
      if (!destinations.length) {
        $('chop-status').textContent = 'Not enough free pads for ' + parts.length + ' cuts. Try fewer cuts or free some unused pads.';
        return;
      }
      const group = newProjectId();
      if (linked) replaceCutSource(sample, cutSource(group, parts), false);
      installSamples(parts.map((region, index) => ({
        pad: destinations[index],
        sample: { ...extractSlice(sample, region, index), slice: { group, index, name: sample.name } },
        settings: { ...settings, start: 0, end: 1, playMode: 'shot', choke: '' },
      })));
      selectBank(bankOf(destinations[0]));
      arranger.openSlices(group);
      showPage('sequence');
      document.querySelector('[data-mode="slices"]').focus({ preventScroll: true });
      announce((linked ? 'Linked ' : 'Copied ') + parts.length + ' cuts to free pads. Tap a cell to place a note.');
    },
  });

  function refreshLinkedPads(sample, previous) {
    if (!sample.cutSource) return;
    for (const entry of linkedUpdates(project.samples, sample, previous)) {
      project.samples[entry.pad] = entry.sample;
      transport.stopPad(entry.pad);
    }
  }

  function replaceCutSource(sample, link, save = true) {
    const { cutSource: oldLink, ...original } = sample;
    const updated = link ? { ...original, cutSource: link } : original;
    if (showingDraft()) project.draft.sample = updated;
    else project.samples[selected] = updated;
    if (save) {
      refreshLinkedPads(updated, oldLink?.boundaries);
      // The editor owns its active marker drag; don't rebuild or reset the zoom here.
      waveformSample = updated;
      updatePads();
      queueSave();
    }
    return updated;
  }

  function installSamples(entries) {
    for (const { pad, sample, settings } of entries) {
      if (lastEdit?.pad === pad) lastEdit = undefined;
      transport.stopPad(pad);
      const { mute, solo, playMode } = project.settings[pad];
      const { cutSource: _link, ...unlinked } = sample;
      project.samples[pad] = _link ? unlinked : sample;
      project.settings[pad] = { ...(settings ?? { ...defaultSettings(), playMode }), mute, solo };
      transport.updateMix(pad);
    }
    queueSave();
    updatePads();
    if (page === 'pads' || page === 'sample') updateEditor();
    renderGrid(true);
    arranger.render();
    if (page === 'mixer') mixer.renderFaders();
    if (page === 'effects') mixer.renderEffects();
  }

  function loadOnPad(pad, sample) {
    installSamples([{ pad, sample }]);
    announce('Loaded ' + sample.name + ' on pad ' + padLabel(pad) + '.');
  }

  async function previewSample(sample, onEnded) {
    const context = await transport.ready();
    const buffer = context.createBuffer(sample.channels.length, sample.channels[0].length, sample.rate);
    sample.channels.forEach((channel, index) => buffer.copyToChannel(channel, index));
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = project.master / 160;
    source.connect(gain).connect(context.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); onEnded?.(); };
    source.start();
    return { release() { source.stop(); } };
  }

  connectStems({ $, onOpen: stopForPreview, getSample: editorSample, getPad: editorSource, getTrim: editorSettings, preview: previewSample,
    emptyPads: (source) => [bankOf(source), ...BANKS.map((_, i) => i).filter((i) => i !== bankOf(source))]
      .flatMap(padSlots).filter((pad) => !hasSound(pad)),
    install(entries) {
      installSamples(entries);
      announce('Loaded stems onto ' + entries.map(({ pad }) => padLabel(pad)).join(', ') + '.');
    },
  });
  connectSoundPacks({ $, onOpen: stopForPreview, preview: previewSample, getSelected: () => selected, getBank: () => bank,
    resetKit: () => { $('kit-select').value = project.kits[bank]; }, announce,
    targetVersion: (pad) => [project.samples[pad], project.kits[bankOf(pad)], JSON.stringify(project.settings[pad])],
    curated: curatedSoundPacks(),
    factory: kits.map((kit) => ({ ...kit, items: Array.from({ length: BANK_SIZE }, (_, slot) => ({
      name: library.title(kit.id, slot), filename: library.title(kit.id, slot) + ' (synth)', source: BUILTIN_SOURCE,
      getSample: () => library.sample(kit.id, slot),
    })) })),
    padName: (pad) => hasSound(pad) ? getName(pad) : '',
    installPack(entries) {
      installSamples(entries);
      selectPad(entries[0].pad);
      announce('Loaded ' + entries.length + ' sounds.');
    },
    install(sample, pad) {
      loadOnPad(pad, sample);
      selectPad(pad);
    },
  });

  function writePerformance(source, { pad, key = 60, velocity = 100, pattern, bar, tick, token, oneShot, ticks, delay, loop }) {
    const view = document.querySelector('[data-mode][aria-pressed="true"]')?.dataset.mode;
    const followView = recordDestination.value === 'auto' && page === 'sequence' &&
      ['pads', 'midi-pads'].includes(source) && ['steps', 'piano', 'slices'].includes(view);
    const target = followView ? view : recordingTarget(recordDestination.value, source);
    if (target === 'steps') {
      if (token !== undefined) noteRecorder.release(token);
      const length = captureDuration(project, pattern, bar, tick, ticks ?? 1);
      const held = token !== undefined && !oneShot;
      writeHit(project, pattern, pad, tick, true, bar);
      setStepGroove(project, pattern, bar, tick, pad, 0, 1, velocity, delay, held ? length : 0, loop);
      if (held) {
        const groove = stepGroove(project, pattern, bar, tick, pad);
        noteRecorder.track(token, (duration) => {
          if (stepGroove(project, pattern, bar, tick, pad) !== groove) return;
          groove.gate = captureDuration(project, pattern, bar, tick, duration);
          updateTake();
        });
      }
      updateTake();
      if (page === 'sequence') renderGrid();
    } else noteRecorder.press({ target, pad, key, velocity, pattern, bar, tick, token, ticks, delay, loop, oneShot });
  }

  function showTakeThrough(bar, tick) {
    const rhythm = rhythmFor(project);
    let beat = 0, boundary = 0;
    for (const pulse of rhythm.pulses) {
      boundary += pulse;
      beat++;
      if (tick < boundary) break;
    }
    const through = bar * rhythm.pulses.length + beat;
    let changed = false;
    for (const id of takeViews) {
      const view = $(id);
      if (through <= Number(view.dataset.takeThrough || 0)) continue;
      view.dataset.takeThrough = through;
      changed = true;
    }
    if (!changed) return;
    if (bar >= patternLength(project, project.active)) {
      ensurePatternBars(project, project.active, bar + 1);
      updateTake();
    }
    if (page === 'sequence') { renderGrid(); arranger.render(); }
  }

  function capturePerformance(source, note, time = performance.now()) {
    if (!freeTake) return;
    const point = freeTake.position(time, quantize.getAttribute('aria-pressed') === 'true');
    if (!point) {
      finishRecording();
      announce('Recording reached the ' + PATTERN_BARS + '-bar limit. Your take is saved.');
      return;
    }
    writePerformance(source, { ...note, pattern: freeTake.pattern, ...point });
    showTakeThrough(point.bar, point.tick);
    takeTimer ??= setInterval(() => {
      const cursor = freeTake?.cursor(performance.now());
      if (cursor) showTakeThrough(cursor.bar, cursor.tick);
      else {
        finishRecording();
        announce('Recording reached the ' + PATTERN_BARS + '-bar limit. Your take is saved.');
      }
    }, 80);
  }

  function releasePerformance(token) {
    noteRecorder.release(token);
    transport.release(token);
  }

  function playRollInput(note, source) {
    if (!recording || recordingTarget(recordDestination.value, source) !== source || !hasSound(note.pad)) return;
    const token = Symbol();
    capturePerformance(source, { ...note, token });
    void transport.live.press(note.pad, 'hold', token, { ...note, oneShot: true }).catch(audioError);
    return () => releasePerformance(token);
  }

  connectMidi({ $,
    onPad(slot, velocity) {
      const token = Symbol();
      strike(bank * BANK_SIZE + slot, token, velocity);
      return () => releasePerformance(token);
    },
    onKey(key, velocity) {
      const pad = selected;
      if (!hasSound(pad)) return;
      const token = Symbol();
      capturePerformance('piano', { pad, key, velocity, token });
      void transport.live.press(pad, 'hold', token, { pad, key, velocity, oneShot: true }).catch(audioError);
      flashPad(pad);
      return () => releasePerformance(token);
    },
    onControl(name, fraction) {
      const input = name === 'master' ? $('master') : $('pad-fx-knobs').querySelector('input[name="' + name + '"]');
      if (!input) return;
      input.value = Math.round(Number(input.min) + fraction * (Number(input.max) - Number(input.min)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    },
    onTempo(bpm) {
      if (project.bpm !== bpm) applyProjectTempo(bpm);
    },
  });

  const favorite = connectPersonalLibrary({
    $, db, project, projectId, selected: () => selected, bank: () => bank, sampleFor: getSample,
    preview: previewSample, beforeOpen: () => { files.closeMenu(); stopForPreview(); }, announce, save,
    install(entries, replaceBank) {
      if (replaceBank !== undefined) {
        project.kits[replaceBank] = 'empty';
        for (const pad of padSlots(replaceBank)) {
          transport.stopPad(pad);
          delete project.samples[pad];
          if (project.mix?.pads) delete project.mix.pads[pad];
          project.settings[pad] = defaultSettings();
          transport.updateMix(pad);
        }
        for (const { pad, fx } of entries) if (fx) ((project.mix ??= {}).pads ??= {})[pad] = fx;
        transport.updateMix('routing');
      } else if (project.mix?.pads) {
        for (const { pad } of entries) delete project.mix.pads[pad];
      }
      installSamples(entries);
    },
  });

  connectImporter({
    onFavorite: favorite,
    onOpen: stopForPreview,
    currentTarget: () => page === 'sample' ? null : selected,
    selectedPad: () => selected,
    folders: [curatedFolders(), ...sampleFolders(library)],
    announce,
    onLoad(pad, sample, openPads = false) {
      if (pad !== null) {
        if (openPads) {
          showPage('pads');
          selectPad(pad);
        }
        loadOnPad(pad, sample);
        return;
      }
      stopSamplePreview();
      project.draft = { sample, settings: defaultSettings() };
      lastEdit = undefined;
      editingDraft = true;
      showPage('sample');
      queueSave();
      announce('Sample opened in the editor. Trim or chop it, then assign it to pads.');
    },
  });

  function openStepCard(hit) {
    if (!hit) return false;
    const { pad, tick, bar, pattern } = hit;
    if (!hasHit(project, pattern, pad, tick, bar)) {
      const [{ note } = {}] = sliceNotesInStep(project, pattern, bar, pad, tick);
      if (!note) return false;
      editHit(pad, note, (options) => {
        for (const field of ['chance', 'tune', 'pan', 'cutoff', 'sliceIndex', 'every', 'cycle']) delete note[field];
        Object.assign(note, options);
      }, (getSample(pad)?.loopSlices?.bounds.length ?? 1) - 1);
      return true;
    }
    const groove = stepGroove(project, pattern, bar, tick, pad);
    editHit(pad, groove, (options) => setStepGroove(project, pattern, bar, tick, pad,
      groove?.offset ?? 0, options.repeats, options.velocity, groove?.delay, groove?.gate, groove?.loop, options),
    (getSample(pad)?.loopSlices?.bounds.length ?? 1) - 1);
    return true;
  }
  $('groove-card').addEventListener('click', () => openStepCard(grooveHit));
  bindHitCard(grid, '.step[aria-pressed=true]', (cell) => {
    const tick = rhythmFor(project).steps[Number(cell.dataset.step)]?.tick;
    if (paintSteps || tick === undefined) return false;
    return openStepCard({ pattern: project.active, pad: Number(cell.dataset.pad), bar: Number(cell.dataset.bar), tick });
  });

  let variant;
  const toolStatus = (message) => { $('pattern-tool-status').textContent = message; };
  $('pattern-tools-open').addEventListener('click', () => {
    $('pattern-tools-pad').textContent = padLabel(selected) + ' · ' + getName(selected);
    $('row-bars').value = project.rowBars?.[project.active + ':' + selected] ?? 0;
    $('row-bars').max = patternLength(project, project.active);
    $('duplicate-to').value = rhythmFor(project).steps.length;
    $('duplicate-from').value = 1;
    toolStatus('');
    $('pattern-tools').showModal();
  });
  $('row-bars-apply').addEventListener('click', () => {
    if (!$('row-bars').checkValidity()) return;
    const value = $('row-bars').valueAsNumber;
    const rows = project.rowBars ??= {};
    const key = project.active + ':' + selected;
    if (value) rows[key] = value; else delete rows[key];
    queueSave();
    toolStatus(value ? 'This pad repeats its first ' + value + ' bar(s). Later notes are kept.' : 'This pad uses the full pattern.');
  });

  function writeSelection(op) {
    const size = rhythmFor(project).steps.length;
    const steps = rhythmFor(project).steps;
    const limit = PATTERN_BARS * size;
    const pattern = project.active;
    const pad = selected;
    function data(index) {
      return { bar: Math.floor(index / size), tick: steps[index % size].tick };
    }
    const from = editBar * size;
    if (op === 'euclid') {
      const length = Math.min(limit - from, $('euclid-steps').valueAsNumber);
      const count = $('euclid-count').valueAsNumber;
      const rotate = $('euclid-rotate').valueAsNumber;
      if (![length, count, rotate].every(Number.isInteger) || length < 1 || length > 64 || count < 1 || count > length || rotate < 0) {
        toolStatus('Choose 1 to 64 steps and no more hits than steps.'); return;
      }
      ensurePatternBars(project, pattern, data(from + length - 1).bar + 1);
      distributedHits(length, count, rotate).forEach((on, index) => {
        if (!on) return;
        const { bar, tick } = data(from + index);
        writeHit(project, pattern, pad, tick, true, bar);
      });
      toolStatus('Rhythm added to the selected pad.');
    } else {
      const start = from + $('duplicate-from').valueAsNumber - 1;
      const end = from + $('duplicate-to').valueAsNumber - 1;
      const length = end - start + 1;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < from || length < 1 || end + length >= limit ||
          end >= patternLength(project, pattern) * size) { toolStatus('Choose a valid source and leave space for the copy.'); return; }
      const entries = Array.from({ length }, (_, index) => {
        const { bar, tick } = data(start + index);
        return { hit: hasHit(project, pattern, pad, tick, bar), groove: stepGroove(project, pattern, bar, tick, pad),
          notes: notesAt(project, pattern, tick, bar).filter((note) => note.pad === pad).map((note) => ({ ...note })) };
      });
      if (!entries.some(({ hit, notes }) => hit || notes.length)) { toolStatus('No notes for this pad in that range.'); return; }
      ensurePatternBars(project, pattern, data(end + length).bar + 1);
      entries.forEach(({ hit, groove, notes }, index) => {
        const { bar, tick } = data(end + index + 1);
        if (hit && !hasHit(project, pattern, pad, tick, bar)) {
          writeHit(project, pattern, pad, tick, true, bar);
          if (groove) setStepGroove(project, pattern, bar, tick, pad, groove.offset, groove.repeats, groove.velocity, groove.delay, groove.gate, groove.loop, groove);
        }
        const target = notesAt(project, pattern, tick, bar);
        for (const note of notes) if (!target.some((old) => old.pad === pad && old.key === note.key && !!old.sliceRoll === !!note.sliceRoll)) target.push(note);
      });
      toolStatus('Selection copied without replacing existing notes.');
    }
    queueSave();
    renderBarControls();
    renderGrid(true);
    arranger.render();
  }

  $('duplicate-selection').addEventListener('click', () => writeSelection('duplicate'));
  $('euclid-apply').addEventListener('click', () => writeSelection('euclid'));
  $('make-variant').addEventListener('click', () => {
    const source = project.active;
    const target = PATTERNS.findIndex((_, index) => index !== source && !patternHasData(project, index) &&
      !project.song.some((lane) => lane.includes(index)));
    if (target < 0) { toolStatus('No free pattern.'); return; }
    if (!patternHasData(project, source)) { toolStatus('Add notes to the pattern first.'); return; }
    copyPattern(project, source, target);
    variant = { source, target };
    const hits = variantRow(project, target, selected, hasHit, writeHit, stepGroove, setStepGroove);
    if (!hits) {
      let number = 0;
      for (let bar = 0; bar < patternLength(project, target); bar++) {
        for (const { tick } of rhythmFor(project).events) for (const note of notesAt(project, target, tick, bar)) {
          if (note.pad === selected) note.velocity = clamp(note.velocity + (number++ % 2 ? 5 : -7), 1, 100);
        }
      }
      if (!number) toolStatus('The chosen pad has no notes. The new pattern is an exact copy.');
    }
    queueSave();
    $('variant-a').disabled = $('variant-b').disabled = false;
    toolStatus((!hits ? 'Copied pattern. Pitched notes on the selected pad get a velocity variation. ' : '') + 'Compare ' + PATTERNS[source] + ' and ' + PATTERNS[target] + '.');
  });
  for (const [id, key] of [['variant-a', 'source'], ['variant-b', 'target']]) $(id).addEventListener('click', () => {
    if (!variant) return;
    halt(true);
    selectPattern(variant[key]);
    void start();
  });

  let layerPad;
  const layerFields = [...document.querySelectorAll('.layer-source')];
  $('pad-layers').addEventListener('click', () => {
    layerPad = selected;
    if (!hasSound(layerPad)) { announce('Load a sound onto this pad first.'); return; }
    const settings = project.settings[layerPad];
    $('layer-mode').value = settings.layerMode ?? 'round';
    const choices = BANKS.flatMap((_, bank) => padSlots(bank)).filter((pad) => pad !== layerPad && hasSound(pad));
    layerFields.forEach((field, index) => {
      field.replaceChildren(new Option('None', ''), ...choices.map((pad) => new Option(padLabel(pad) + ' · ' + getName(pad), pad)));
      field.value = settings.layers?.[index] ?? '';
    });
    $('pad-layers-dialog').showModal();
  });
  $('pad-layers-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const layers = [...new Set(layerFields.map((field) => field.value).filter((value) => value !== '').map(Number))];
    const settings = project.settings[layerPad];
    if (layers.length) { settings.layers = layers; settings.layerMode = $('layer-mode').value; }
    else { delete settings.layers; delete settings.layerMode; }
    queueSave();
    $('pad-layers-dialog').close();
  });

  // The panels follow the transport when it moves between the main views.
  for (const [id, panelId] of [['xy-open', 'xy-panel'], ['looper-open', 'looper-panel']]) {
    $(id).addEventListener('click', () => {
      const panel = $(panelId);
      $('project-transport').after(panel);
      panel.hidden = !panel.hidden;
    });
  }

  const xyPoint = () => [$('xy-filter').valueAsNumber, $('xy-reverb').valueAsNumber];
  function flushXY() {
    if (xyDirty) { xyDirty = false; queueSave(); }
  }
  const xy = $('xy-surface');
  function paintXY() {
    const [x, y] = xyPoint();
    xy.style.setProperty('--xy-x', x + '%');
    xy.style.setProperty('--xy-y', 100 - y + '%');
    void transport.ready().then(() => transport.performanceFx(xyPoint())).catch(audioError);
  }
  function moveXY(event) {
    const rect = xy.getBoundingClientRect();
    $('xy-filter').value = Math.round(clamp((event.clientX - rect.left) / rect.width, 0, 1) * 100);
    $('xy-reverb').value = Math.round(clamp((rect.bottom - event.clientY) / rect.height, 0, 1) * 100);
    paintXY();
  }
  xy.addEventListener('pointerdown', (event) => { xy.setPointerCapture(event.pointerId); moveXY(event); });
  xy.addEventListener('pointermove', (event) => { if (xy.hasPointerCapture(event.pointerId)) moveXY(event); });
  for (const id of ['xy-filter', 'xy-reverb']) $(id).addEventListener('input', paintXY);
  $('xy-capture').addEventListener('click', () => {
    xyWriting = !xyWriting;
    $('xy-capture').setAttribute('aria-pressed', xyWriting);
    if (!xyWriting) flushXY();
  });
  $('xy-clear').addEventListener('click', () => {
    xyDirty = false;
    xyWriting = false;
    $('xy-capture').setAttribute('aria-pressed', 'false');
    for (const key of Object.keys(project.xyAutomation ?? {})) if (key.startsWith(project.active + ':')) delete project.xyAutomation[key];
    transport.performanceFx(null);
    queueSave();
  });
  function sendLoopToPad(sample) {
    const [pad] = freeSlicePads(project, bank, null, hasSound, 1);
    if (pad === undefined) { announce('Free one unused pad first.'); return false; }
    loadOnPad(pad, sample);
    announce('Loop saved on ' + padLabel(pad) + '.');
    return true;
  }
  liveLooper = connectLooper({ $, ready: transport.ready, input: transport.mixOutput, project, sendToPad: sendLoopToPad });
  document.addEventListener('visibilitychange', () => { if (document.hidden) liveLooper.stop(); });
  if (androidApp) window.addEventListener('sajo-android-background', liveLooper.stop);

  function mixHasAudio(song) {
    const solo = project.settings.some((settings) => settings.solo);
    return hasEvents(project, song, (pad) => hasSound(pad) && channelAudible(project.settings, pad, solo));
  }

  let resamplePad;
  function openResample() {
    resamplePad = selected;
    $('resample-target').textContent = 'This replaces the sound on ' + padLabel(resamplePad) + ' · ' + getName(resamplePad) + '.';
    $('resample-source').value = arranger.isSong() ? 'song' : 'pattern';
    $('resample-pre-master').checked = true;
    $('resample-dialog').returnValue = '';
    $('resample-dialog').showModal();
  }
  for (const id of ['resample', 'fader-resample']) $(id).addEventListener('click', openResample);
  $('resample-dialog').addEventListener('close', async () => {
    if ($('resample-dialog').returnValue !== 'render') return;
    const song = $('resample-source').value === 'song';
    if (!mixHasAudio(song)) { announce('Add an audible hit or note before resampling.'); return; }
    const pad = resamplePad;
    const preMaster = $('resample-pre-master').checked;
    const bpm = project.bpm;
    $('resample').disabled = $('fader-resample').disabled = true;
    try {
      const wav = await renderPattern(project, getSample, song, preMaster);
      const sample = await decodeSample(await wav.arrayBuffer(), song ? 'Resampled song' : 'Resampled pattern ' + PATTERNS[project.active]);
      if (project.mix?.pads) delete project.mix.pads[pad];
      loadOnPad(pad, { ...sample, bpm });
    } catch {
      announce('Resampling failed. Try again.');
    } finally {
      $('resample').disabled = $('fader-resample').disabled = false;
    }
  });

  connectProjectFiles({
    project, getSample, getName, files, mixHasAudio, isSong: arranger.isSong, onchange: { queue: queueSave, flush: save },
  });

  refreshVelocity = connectVelocity({
    $,
    read() {
      $('velocity-caption').textContent = padLabel(selected) + ' · ' + getName(selected) + ' · Bar ' + (editBar + 1);
      return rhythmFor(project).steps.map(({ tick }, step) => {
        const hit = hasHit(project, project.active, selected, tick, editBar);
        const notes = sliceNotesInStep(project, project.active, editBar, selected, tick);
        const velocity = hit ? stepGroove(project, project.active, editBar, tick, selected)?.velocity ?? 100 : notes[0]?.note.velocity;
        return { tick, velocity, label: 'Step ' + (step + 1) + ' velocity' };
      });
    },
    write({ tick }, velocity) {
      const { active } = project;
      if (hasHit(project, active, selected, tick, editBar)) {
        const groove = stepGroove(project, active, editBar, tick, selected);
        setStepGroove(project, active, editBar, tick, selected, groove?.offset ?? 0, groove?.repeats ?? 1,
          velocity, groove?.delay, groove?.gate, groove?.loop, groove);
      }
      for (const { note } of sliceNotesInStep(project, active, editBar, selected, tick)) note.velocity = velocity;
    },
    commit() { queueSave(); renderGrid(); arranger.render(); },
  });
  studioTools = connectStudioTools({
    $, project, selectedPad: () => selected, bank: () => bank, name: getName, announce,
    change() { queueSave(); updatePads(); arranger.render(); },
    launch() {
      if (running || starting) {
        transportRequest++;
        starting = running = false;
        transport.halt(true);
        updatePlay();
      } else transport.halt(true);
      finishRecording();
      void start();
    },
    stop: () => halt(true),
  });

  function refreshProjectView() {
    $('project-name').value = project.name;
    $('bpm').value = project.bpm;
    $('swing').value = project.swing;
    $('master').value = project.master;
    paintRange($('master'), $('master-value'), formatPercent);
    $('metronome').setAttribute('aria-pressed', String(Boolean(project.metronome)));
    pullRhythm();
    editBar = Math.min(editBar, patternLength(project, project.active) - 1);
    renderRepeat();
    updatePads();
    updateEditor();
    chopper.trimChanged();
    renderPatterns();
    renderBarControls();
    renderGrid(true);
    arranger.render();
    transport.updateMix('routing');
    for (let pad = 0; pad < BANK_SIZE * BANKS.length; pad++) transport.updateMix(pad);
    transport.setMaster();
    mixer.renderFaders();
    mixer.renderEffects();
  }
  function stepHistory(direction) {
    if (direction < 0 ? !history.canUndo() : !history.canRedo()) return;
    halt(true);
    historyGroup = undefined;
    const previousDraft = project.draft;
    if (!history.restore(direction)) return;
    if (!previousDraft && project.draft && page === 'sample') editingDraft = true;
    lastEdit = undefined;
    refreshProjectView();
    chopper.restoreHistory(history.aux());
    updateHistoryButtons();
    if (db) {
      saveVersion++;
      $('save-status').textContent = 'Saving…';
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 150);
    } else saveVersion++;
    announce(direction < 0 ? 'Undone.' : 'Redone.');
  }
  $('history-undo').addEventListener('click', () => stepHistory(-1));
  $('history-redo').addEventListener('click', () => stepHistory(1));
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return;
    const target = event.target;
    if (target?.isContentEditable || target?.matches?.('textarea, input:not([type="range"])')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    stepHistory(key === 'y' || event.shiftKey ? 1 : -1);
  });
  $('settings-project').addEventListener('click', () => {
    $('settings-menu').open = false;
    setup.open(project, false, async (values) => {
      halt(true);
      Object.assign(project, values);
      refreshProjectView();
      queueSave();
      announce('Project settings saved.');
    });
  });

  updateHistoryButtons();
  updatePads();
  updateEditor();
  history.setAuxReader(() => chopper.historyState());
  renderPatterns();
  renderBarControls();
  renderGrid();
  arranger.render();
  if (project.demoSong) document.querySelector('[data-mode="song"]').click();
}

void initializeStudio();
