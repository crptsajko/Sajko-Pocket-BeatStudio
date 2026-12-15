import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoteRepeat, REPEAT_RATES } from '../public/note-repeat.js';
import { rhythmFor, tickTime } from '../public/rhythm.js';

test('Note Repeat follows the chosen division and swung clock even when a hit falls off the visible grid', () => {
  const pattern = 2;
  const hits = [];
  const repeat = createNoteRepeat((hit) => hits.push(hit));
  const rhythm = rhythmFor({ meter: '2/4', grid: 'straight' });
  repeat.press('keyboard', 2);
  for (const { tick } of rhythm.events) {
    repeat.schedule(tickTime(tick, 120, 60), tick, REPEAT_RATES['1/8T'], pattern, () => {});
  }
  repeat.flush(.99);
  assert.deepEqual(hits.map(({ tick }) => tick), [0, 4, 8, 12, 16, 20]);
  assert.deepEqual(hits.map(({ at }) => Math.round(at * 1000)), [0, 192, 358, 500, 692, 858]);
  assert.ok(hits.every((hit) => hit.pad === 2 && hit.pattern === pattern));
});

test('releasing a pad cancels hits that have not sounded, without cancelling other held pads', () => {
  const hits = [];
  const cancellations = [];
  const repeat = createNoteRepeat(({ tick, pad }) => hits.push([tick, pad]));
  const play = (pad) => ({ release: () => cancellations.push(pad) });
  repeat.press('first', 1);
  repeat.press('second', 1);
  repeat.press('third', 2);
  repeat.schedule(0, 0, 3, null, play);
  repeat.schedule(.1, 3, 3, null, play);
  repeat.release('first', .03);
  assert.deepEqual(cancellations, []);
  repeat.release('second', .05);
  assert.deepEqual(hits, [[0, 1], [0, 2]]);
  assert.deepEqual(cancellations, [1]);
  repeat.flush(.11);
  assert.deepEqual(hits, [[0, 1], [0, 2], [3, 2]]);
  repeat.schedule(.2, 6, 3, null, play);
  repeat.clear(.15);
  repeat.flush(.25);
  assert.deepEqual(cancellations, [1, 2]);
  assert.equal(repeat.active(), false);
});
