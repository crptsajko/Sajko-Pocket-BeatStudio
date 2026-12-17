import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleType, groupBySampleType } from '../public/sound-packs.js';
import { curatedSoundPacks } from '../public/curated-library.js';

test('common drum filenames and loops are sorted into useful sound folders', () => {
  for (const [name, expected] of [['Kick01.wav', 'Kicks'], ['BD_02', 'Kicks'], ['Snare01.wav', 'Snares & rims'], ['HH Open', 'Hi-hats'], ['HiHat02', 'Hi-hats'], ['Clap01', 'Claps'], ['Drums 808 Cassette A.flac', 'Loops & breaks'], ['Bass Loop', 'Loops & breaks'], ['Deep Sub', 'Bass & 808'], ['Unknown', 'Other']]) assert.equal(sampleType(name), expected, name);
});

test('every curated sound appears once in type browsing, with source and true packaged format', () => {
  const all = curatedSoundPacks().flatMap((folder) => folder.packs.flatMap((pack) => pack.items));
  const grouped = groupBySampleType(all).flatMap(([, items]) => items);
  assert.equal(grouped.length, all.length);
  assert.deepEqual(new Set(grouped), new Set(all));
  assert.ok(grouped.every((item) => item.source?.url && item.filename.endsWith('.mp3')));
});
