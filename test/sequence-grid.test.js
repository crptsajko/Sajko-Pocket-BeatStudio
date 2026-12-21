import test from 'node:test';
import assert from 'node:assert/strict';
import { rhythmFor } from '../public/rhythm.js';
import { barsInView, beatBands, fillSteps, stepWindow, moveSongBlock, songBlocks } from '../public/sequence-grid.js';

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

test('the view starts at the edit bar and ends at the pattern boundary', () => {
  const project = { patternLengths: [4, 1, 16, 2] };
  assert.deepEqual(barsInView(project, 0, 0, 4), [0, 1, 2, 3]);
  assert.deepEqual(barsInView(project, 0, 2, 4), [2, 3]);
  assert.deepEqual(barsInView(project, 1, 0, 8), [0]);
  assert.deepEqual(barsInView(project, 2, 8, 8), [8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual(barsInView({}, 0, 0, 4), [0]);
});

test('beat window cuts the final bar and fill stays inside it', () => {
  const project = { patternLengths: [8] };
  const { columns } = stepWindow(project, 0, 1, rhythmFor(project), 1, 18);
  assert.equal(columns.length, 72);
  assert.deepEqual(columns.at(-1), { group: 1, tick: 21, beat: false, bar: 5, step: 7 });
  assert.equal(fillSteps(columns, '2').length, 36);
  assert.deepEqual(fillSteps(columns, 'alternate-bar').map(({ bar, tick }) => [bar, tick]), [[1, 0], [3, 0], [5, 0]]);
  const triplets = stepWindow(project, 0, 0, rhythmFor({ meter: '6/8', grid: 'triplet' }), 1, 2);
  assert.deepEqual(fillSteps(triplets.columns, 'beat').map(({ tick }) => tick), [0, 20]);
});


test('64 beat views reach 16 bars in 4/4 without extending the pattern', () => {
  const project = { patternLengths: [16] };
  const rhythm = rhythmFor(project);
  const full = stepWindow(project, 0, 0, rhythm, 1, 64);
  assert.equal(full.bars.length, 16);
  assert.equal(full.columns.length, 256);
  assert.equal(full.columns.at(-1).bar, 15);
  assert.equal(full.columns.at(-1).step, 15);
  const end = stepWindow(project, 0, 14, rhythm, 1, 64);
  assert.equal(end.bars.length, 2);
  assert.equal(end.columns.length, 32);
  assert.equal(project.patternLengths[0], 16);
});

test('beat windows end at the requested beat in irregular and compound meters', () => {
  const project = { patternLengths: [40] };
  const irregular = stepWindow(project, 0, 0, rhythmFor({ meter: '7/8' }), 1, 4);
  assert.equal(irregular.bars.length, 2);
  assert.equal(irregular.columns.length, 18);
  assert.deepEqual([irregular.columns.at(-1).bar, irregular.columns.at(-1).step], [1, 3]);
  const compound = stepWindow(project, 0, 0, rhythmFor({ meter: '6/8' }), 1, 64);
  assert.equal(compound.bars.length, 32);
  assert.equal(compound.columns.length, 384);
});
