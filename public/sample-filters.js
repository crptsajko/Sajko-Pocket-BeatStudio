export const GENRES = {
  'hip-hop': 'hip hop', 'boom-bap': 'boom bap', trap: 'trap', 'lo-fi': 'lofi',
  house: 'house', techno: 'techno', jazz: 'jazz', soul: 'soul', funk: 'funk',
  'drum-and-bass': 'drum and bass', ambient: 'ambient', rock: 'rock', reggae: 'reggae',
};
export const SAMPLE_TYPES = {
  melodic: 'melodic loop', break: 'drum break', drums: 'drum loop', oneshot: 'one shot',
  piano: 'piano', keys: 'keys', guitar: 'guitar', bass: 'bass', synth: 'synth',
  kick: 'kick', snare: 'snare', hihat: 'hi hat', percussion: 'percussion',
  vocal: 'vocal', texture: 'texture', fx: 'sound effect',
};
export const TAGS = { dark: 'dark', dreamy: 'dreamy', warm: 'warm', vintage: 'vintage',
  dusty: 'dusty', vinyl: 'vinyl', acoustic: 'acoustic', jazzy: 'jazzy' };

export function searchTerms({ genre = '', type = '', drums = '', tags = [], custom = '' } = {}) {
  const terms = [GENRES[genre], SAMPLE_TYPES[type], drums === 'with' ? 'drums' : drums === 'without' ? 'drumless' : ''];
  for (const tag of tags) if (Object.hasOwn(TAGS, tag)) terms.push(TAGS[tag]);
  terms.push(...String(custom).split(',').map((item) => item.trim()).filter(Boolean).slice(0, 8));
  const seen = new Set();
  return terms.map((term) => (term || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40))
    .filter((term) => { const key = term.toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; });
}

export function searchPhrase(query, terms = []) {
  return [String(query).trim(), ...terms].filter(Boolean).join(' ');
}

export function resultTags(values) {
  if (!Array.isArray(values)) values = typeof values === 'string' ? values.split(/[;,]/) : [];
  const seen = new Set();
  return values.flatMap((value) => {
    const text = typeof value === 'string' ? value : value?.name;
    if (typeof text !== 'string') return [];
    const clean = text.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) return [];
    seen.add(key);
    return [clean];
  }).slice(0, 8);
}
