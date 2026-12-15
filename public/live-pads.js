export const PAD_PLAY_MODES = Object.freeze({
  shot: 'Plays the selected sound once, even after you lift your finger.',
  hold: 'Plays while you hold the pad. Release it to cut the sound.',
  toggle: 'Tap to loop the selected sound. Tap the same pad again to stop.',
});

export const padPlayMode = (mode) => Object.hasOwn(PAD_PLAY_MODES, mode) ? mode : 'shot';

// Keep live presses separate from the sequencer's note durations.
export function createLivePads(play, onToggle = () => {}) {
  const held = new Map();
  const toggles = new Map();
  let generation = 0;

  function forget(entry, release = false) {
    entry.cancelled = true;
    if (entry.map?.get(entry.key) === entry) {
      entry.map.delete(entry.key);
      if (entry.map === toggles) onToggle(entry.pad, false);
    }
    if (release) entry.voice?.release();
  }

  function releaseHeld() {
    for (const entry of held.values()) forget(entry, true);
  }

  return {
    async press(pad, mode, token, note) {
      const toggle = mode === 'toggle';
      const map = toggle ? toggles : mode === 'hold' ? held : null;
      const key = toggle ? pad : token;
      const previous = map?.get(key);
      if (previous) {
        if (toggle) forget(previous, true);
        return;
      }
      const entry = { map, key, pad };
      if (map) map.set(key, entry);
      const currentGeneration = generation;
      const current = () => !entry.cancelled && generation === currentGeneration;
      try {
        const voice = await play(pad, toggle, current, note);
        if (!voice || !current()) {
          voice?.release();
          forget(entry);
        } else if (map) {
          entry.voice = voice;
          voice.onEnd(() => forget(entry));
          if (toggle) onToggle(pad, true);
        }
      } catch (error) {
        forget(entry);
        throw error;
      }
    },
    release(token) {
      const entry = held.get(token);
      if (entry) forget(entry, true);
    },
    releaseHeld,
    stopPad(pad) {
      const entry = toggles.get(pad);
      if (entry) forget(entry, true);
      for (const item of held.values()) if (item.pad === pad) forget(item, true);
    },
    stop() {
      generation++;
      releaseHeld();
      for (const entry of toggles.values()) forget(entry, true);
    },
    toggled: (pad) => toggles.has(pad),
  };
}
