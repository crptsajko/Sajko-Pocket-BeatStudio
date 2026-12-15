import test from 'node:test';
import assert from 'node:assert/strict';
import { createMixGraph } from '../public/mix.js';
import { starterProject } from '../public/audio.js';

class Node {
  constructor() { this.connections = new Set(); this.gain = { value: 0 }; this.pan = { value: 0 }; this.numberOfOutputs = 1; }
  connect(node) { this.connections.add(node); return node; }
  disconnect(node) { if (node) this.connections.delete(node); else this.connections.clear(); }
  getFloatTimeDomainData(buffer) { buffer.fill(.25); }
}

test('metering follows the selected bank and removes its taps without disconnecting audio', () => {
  const nodes = [];
  const node = () => { const value = new Node(); nodes.push(value); return value; };
  const context = { currentTime: 0, createGain: node, createStereoPanner: node, createChannelSplitter: node, createAnalyser: node };
  const destination = node();
  const graph = createMixGraph(context, destination, starterProject());
  graph.meter(true, [0]);
  graph.pad(0); graph.pad(16);
  assert.deepEqual(graph.levels(), { master: [.25, .25], pads: { 0: [.25, .25] } });
  graph.meter(true, [16]);
  assert.deepEqual(graph.levels(), { master: [.25, .25], pads: { 16: [.25, .25] } });
  graph.meter(false);
  assert.deepEqual(graph.levels(), { master: [0, 0], pads: {} });
  assert.ok(nodes.some((value) => value.connections.has(destination)), 'master audio remains connected');
});
