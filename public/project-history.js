// Sample audio buffers are immutable after installation; snapshots share them to avoid
// copying large PCM data for every sequencer or mixer edit.
function snapshot(project, readAux) {
  const { samples, draft, bank, active, ...data } = project;
  const copy = structuredClone(data);
  const draftSettings = draft && structuredClone(draft.settings);
  return { data: copy, key: JSON.stringify([copy, draftSettings]), samples: { ...samples },
    draft: draft && { sample: draft.sample, settings: draftSettings }, aux: readAux() };
}
function same(a, b) {
  const keys = Object.keys(a.samples);
  const auxEqual = a.aux.length === b.aux.length && a.aux.every((entry, i) =>
    entry.slot === b.aux[i].slot && entry.sample === b.aux[i].sample && JSON.stringify(entry.cuts) === JSON.stringify(b.aux[i].cuts));
  return auxEqual && a.draft?.sample === b.draft?.sample && a.key === b.key && keys.length === Object.keys(b.samples).length && keys.every((key) => a.samples[key] === b.samples[key]);
}
function retainedBytes(entries) {
  const unique = new Set();
  for (const entry of entries) {
    for (const sample of [...Object.values(entry.samples), entry.draft?.sample, ...entry.aux.map((item) => item.sample)]) {
      for (const channel of sample?.channels ?? []) unique.add(channel.buffer);
    }
  }
  return [...unique].reduce((sum, buffer) => sum + buffer.byteLength, 0);
}

export function createProjectHistory(project, { limit = 30, maxAudioBytes = 128 * 1024 * 1024 } = {}) {
  let readAux = () => [];
  let entries = [snapshot(project, readAux)];
  let cursor = 0;
  let lastGroup;
  return {
    setAuxReader(reader) { readAux = reader; entries[cursor].aux = reader(); },
    aux: () => entries[cursor].aux,
    capture(group) {
      const next = snapshot(project, readAux);
      if (same(entries[cursor], next)) return false;
      entries = entries.slice(0, cursor + 1);
      if (group && group === lastGroup && cursor > 0) entries[cursor] = next;
      else { entries.push(next); cursor++; }
      lastGroup = group;
      while (entries.length > 2 && (entries.length > limit + 1 || retainedBytes(entries) > maxAudioBytes)) {
        entries.shift(); cursor--;
      }
      return true;
    },
    canUndo: () => cursor > 0,
    canRedo: () => cursor < entries.length - 1,
    restore(direction) {
      const next = cursor + direction;
      if (next < 0 || next >= entries.length) return false;
      cursor = next;
      lastGroup = undefined;
      const { data, samples, draft } = entries[cursor];
      const bank = project.bank;
      const active = project.active;
      const padClearNoConfirm = project.padClearNoConfirm;
      for (const key of Object.keys(project)) delete project[key];
      Object.assign(project, structuredClone(data), { samples: { ...samples }, bank, active },
        padClearNoConfirm === undefined ? {} : { padClearNoConfirm },
        draft && { draft: { sample: draft.sample, settings: structuredClone(draft.settings) } });
      return true;
    },
  };
}
