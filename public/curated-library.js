import { curatedSamples } from './curated-catalog.js?v=1';
import { decodeSample } from './sample-import.js?v=credits.1';

const groups = new Map();
for (const item of curatedSamples) {
  if (!groups.has(item.category)) groups.set(item.category, new Map());
  const packs = groups.get(item.category);
  if (!packs.has(item.pack)) packs.set(item.pack, []);
  packs.get(item.pack).push(item);
}

async function loadSample(item, signal) {
  signal?.throwIfAborted();
  const embedded = document.getElementById('portable-curated-audio');
  let bytes;
  if (embedded) {
    const audio = (embedded.samples ??= JSON.parse(embedded.textContent))[item.id];
    if (!audio) throw new Error('The bundled sample is missing.');
    bytes = Uint8Array.from(atob(audio), (value) => value.charCodeAt(0)).buffer;
  } else {
    const response = await fetch('./curated-audio/' + item.id + '.mp3', { signal });
    if (!response.ok) throw new Error('Could not open this library sample.');
    bytes = await response.arrayBuffer();
  }
  signal?.throwIfAborted();
  const decoded = await decodeSample(bytes, item.name);
  signal?.throwIfAborted();
  return { ...decoded, source: { ...item.source } };
}

export function curatedFolders() {
  return { title: 'Curated packs (' + curatedSamples.length + ')', children: [...groups].map(([category, packs]) => ({
    title: category,
    children: [...packs].map(([title, samples]) => ({
      title: title + ' (' + samples.length + ')',
      entries: samples.map((item) => ({
        filename: item.name, detail: item.seconds + ' s' + (item.excerpt ? ' · excerpt' : ''), source: item.source,
        local: true, getSample: (signal) => loadSample(item, signal),
      })),
    })),
  })) };
}

export function curatedBankPacks() {
  return [...groups].map(([category, packs]) => ({
    category,
    packs: [...packs].flatMap(([name, entries]) => Array.from({ length: Math.ceil(entries.length / 16) }, (_, i) => {
      const items = entries.slice(i * 16, (i + 1) * 16);
      return {
        name: name + (entries.length > 16 ? ' · ' + (i + 1) : ''), count: items.length,
        sample: () => loadSample(items[0]),
        getSamples: () => Promise.all(items.map((item) => loadSample(item))),
      };
    })),
  }));
}

// Keep the original collections intact so every sound can be browsed on its own.
export function curatedSoundPacks() {
  return [...groups].map(([category, packs]) => ({
    category,
    packs: [...packs].map(([name, samples]) => ({
      name,
      items: samples.map((item) => ({
        name: item.name, category: item.category, filename: item.name.replace(/\.(wav|flac|aiff?|mp3|ogg|m4a)$/i, '') + '.mp3', source: item.source,
        detail: item.seconds + ' s' + (item.excerpt ? ' · excerpt' : ''),
        getSample: (signal) => loadSample(item, signal),
      })),
    })),
  }));
}
