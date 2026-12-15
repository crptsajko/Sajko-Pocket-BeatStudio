import test from 'node:test';
import assert from 'node:assert/strict';
import { rhythmFor } from '../public/rhythm.js';
import { beatBands, moveSongBlock, songBlocks } from '../public/sequence-grid.js';

test('ruler groups irregular meter and triplets using the playable grid', () => {
  assert.deepEqual(beatBands(rhythmFor({ meter: '7/8', grid: 'triplet' })), [
    { group: 0, start: 0, length: 3 }, { group: 1, start: 3, length: 3 }, { group: 2, start: 6, length: 5 },
  ]);
  assert.deepEqual(beatBands(rhythmFor({ meter: '6/8' })).map(({ length }) => length), [6, 6]);
});

test('arrangement presents adjacent copies as separate blocks and preserves partial bars', () => {
  assert.deepEqual(songBlocks([0,0,0,0,0,-1,1,1,1,1,1], (pattern) => pattern === 0 ? 2 : 4), [
    { start: 0, length: 2, pattern: 0 }, { start: 2, length: 2, pattern: 0 }, { start: 4, length: 1, pattern: 0 },
    { start: 6, length: 4, pattern: 1 }, { start: 10, length: 1, pattern: 1 },
  ]);
});

test('moving an arrangement block rejects overlap with another block without changing any lane', () => {
  const song = [[0,0,-1,2,-1], [-1,1,-1,-1,-1]];
  const source = { lane: 0, start: 0, length: 2, pattern: 0 };
  assert.equal(moveSongBlock(song, source, 1, 0), false);
  assert.equal(moveSongBlock(song, source, 0, 4), false);
  assert.deepEqual(song, [[0,0,-1,2,-1], [-1,1,-1,-1,-1]]);
  assert.equal(moveSongBlock(song, source, 0, 1), true);
  assert.deepEqual(song, [[-1,0,0,2,-1], [-1,1,-1,-1,-1]]);
});
