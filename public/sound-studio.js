import { NOTE_NAMES, SCALES, PROGRESSIONS, midiName, progressionNotes, renderTone } from './synth.js';

export function connectSoundStudio({ $, target, preview, install, onError }) {
  const inputs = Object.fromEntries(['shape', 'cutoff', 'attack', 'decay', 'sustain', 'key', 'scale', 'octave', 'progression']
    .map((id) => [id, $('synth-' + id)]));
  const dialog = $('synth-confirm');
  let pending;
  let request = 0;
  let stopVoices = () => {};
  inputs.key.replaceChildren(...NOTE_NAMES.map((name, key) => new Option(name, key)));
  const params = () => ({
    shape: inputs.shape.value, cutoff: Number(inputs.cutoff.value), attack: Number(inputs.attack.value) / 1000,
    decay: Number(inputs.decay.value) / 1000, sustain: Number(inputs.sustain.value) / 100,
  });
  const octave = () => Number(inputs.octave.value);
  const root = () => Number(inputs.key.value);
  const chords = () => progressionNotes(root(), inputs.scale.value, inputs.progression.value, octave());
  function stop() {
    request++;
    stopVoices();
    stopVoices = () => {};
    $('synth-stop').disabled = true;
  }
  async function audition(groups) {
    stop();
    const current = request;
    const tone = params();
    try {
      const release = await preview(groups.map((group) => group.map((key) => renderTone(tone, key, .72))), () => {
        if (request === current) $('synth-stop').disabled = true;
      });
      if (request !== current) release();
      else {
        stopVoices = release;
        $('synth-stop').disabled = false;
      }
    } catch (error) {
      if (request === current) onError(error);
    }
  }
  function refresh() {
    const selected = inputs.progression.value;
    inputs.progression.replaceChildren(...Object.entries(PROGRESSIONS).map(([id, progression]) =>
      new Option(progression[inputs.scale.value], id)));
    inputs.progression.value = selected || 'pop';
    $('synth-chords').value = chords().map((chord) => chord.map(midiName).join(' + ')).join('  /  ');
    $('synth-target').textContent = target().label;
    $('synth-keys').replaceChildren(...SCALES[inputs.scale.value].map((offset) => {
      const key = 12 * (octave() + 1) + root() + offset;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = midiName(key);
      button.addEventListener('click', () => void audition([[key]]));
      return button;
    }));
  }
  for (const id of ['key', 'scale', 'octave', 'progression']) inputs[id].addEventListener('change', refresh);
  for (const [id, unit] of [['cutoff',' Hz'], ['attack',' ms'], ['decay',' ms'], ['sustain','%']]) {
    const update = () => { $('synth-' + id + '-value').value = inputs[id].value + unit; };
    inputs[id].addEventListener('input', update);
    update();
  }
  $('synth-preview').addEventListener('click', () => void audition(chords()));
  $('synth-stop').addEventListener('click', stop);
  function apply({ selection, tone, notes }) {
    stop();
    install(selection, renderTone(tone), notes);
  }
  for (const [id, writeChords] of [['synth-load', false], ['synth-write', true]]) {
    $(id).addEventListener('click', () => {
      const selection = target();
      const action = { selection, tone: params(), notes: writeChords ? chords() : null };
      if (!selection.occupied) return apply(action);
      pending = action;
      $('synth-confirm-text').textContent = 'Replace the sound on ' + selection.label + '? Existing steps and notes stay. ' +
        (writeChords ? 'This also adds four chords to the current pattern.' : '');
      dialog.returnValue = '';
      dialog.showModal();
    });
  }
  dialog.addEventListener('close', () => {
    if (pending && dialog.returnValue === 'load') apply(pending);
    pending = undefined;
  });
  refresh();
  return { refresh, stop };
}
