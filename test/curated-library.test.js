import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { curatedSamples } from '../public/curated-catalog.js';
import { curatedFolders, curatedBankPacks, curatedSoundPacks } from '../public/curated-library.js';

test('every bundled sample has a licensed source and is included in both library views', () => {
  const ids = new Set();
  for (const sample of curatedSamples) {
    assert.match(sample.id, /^\d+$/);
    assert.ok(!ids.has(sample.id));
    ids.add(sample.id);
    assert.ok(sample.name && sample.source.creator && sample.seconds > 0);
    assert.match(sample.source.url, /^https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\/$/);
    assert.match(sample.source.license, /^(CC0 1\.0|CC BY [\d.]+)$/);
    assert.ok(statSync(new URL('../public/curated-audio/' + sample.id + '.mp3', import.meta.url)).size > 0);
  }
  const folders = curatedFolders().children;
  assert.ok(folders.length >= 5);
  assert.equal(folders.flatMap((folder) => folder.children).flatMap((pack) => pack.entries).length, ids.size);
  const packs = curatedBankPacks().flatMap((folder) => folder.packs);
  assert.ok(packs.every((pack) => pack.count >= 1 && pack.count <= 16));
  assert.equal(packs.reduce((sum, pack) => sum + pack.count, 0), ids.size);
});

test('sound browser retains each original collection and exposes every sound with its credit', () => {
  const folders = curatedSoundPacks();
  const originals = new Map();
  for (const item of curatedSamples) {
    const key = item.category + '\0' + item.pack;
    if (!originals.has(key)) originals.set(key, []);
    originals.get(key).push(item);
  }
  assert.equal(folders.flatMap((folder) => folder.packs).length, originals.size);
  for (const folder of folders) for (const pack of folder.packs) {
    const expected = originals.get(folder.category + '\0' + pack.name);
    assert.ok(expected);
    assert.equal(pack.items.length, expected.length);
    pack.items.forEach((item, i) => {
      assert.equal(item.name, expected[i].name);
      assert.deepEqual(item.source, expected[i].source);
      assert.equal(typeof item.getSample, 'function');
    });
  }
});
