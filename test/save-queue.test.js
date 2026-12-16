import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeSaves } from '../public/save-queue.js';

test('save operations wait for prior writes, including a failed write', async () => {
  const order = [];
  let release;
  let calls = 0;
  const save = serializeSaves(async () => {
    const number = ++calls;
    order.push('start ' + number);
    if (number === 1) await new Promise((resolve) => { release = resolve; });
    if (number === 2) throw new Error('storage error');
    order.push('end ' + number);
    return number;
  });
  const first = save();
  const second = save();
  const third = save();
  await Promise.resolve();
  assert.deepEqual(order, ['start 1']);
  release();
  assert.equal(await first, 1);
  await assert.rejects(second, /storage error/);
  assert.equal(await third, 3);
  assert.deepEqual(order, ['start 1', 'end 1', 'start 2', 'start 3', 'end 3']);
});
