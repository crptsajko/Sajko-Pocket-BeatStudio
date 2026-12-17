import test from 'node:test';
import assert from 'node:assert/strict';
import { packTargets } from '../public/sound-packs.js';
import { padLabel } from '../public/banks.js';

test('a whole pack fills pads in order and crosses bank boundaries without dropping sounds', () => {
  const targets = packTargets(0, 45);
  assert.equal(targets.length, 45);
  assert.deepEqual([targets[0], targets[15], targets[16], targets[44]].map(padLabel), ['A01', 'A16', 'B01', 'C13']);
  assert.deepEqual(packTargets(14, 3).map(padLabel), ['A15', 'A16', 'B01']);
});

test('a pack that cannot fit is rejected instead of partially assigning it', () => {
  assert.equal(packTargets(20, 45), null);
  assert.equal(packTargets(63, 2), null);
  assert.equal(packTargets(0, 0), null);
  assert.equal(packTargets(-1, 2), null);
  assert.equal(packTargets(1.5, 2), null);
});
