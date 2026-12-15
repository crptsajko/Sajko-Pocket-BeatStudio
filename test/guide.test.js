import test from 'node:test';
import assert from 'node:assert/strict';
import { connectGuide } from '../public/guide.js';

class Element extends EventTarget {
  constructor() { super(); this.hidden = false; this.attributes = {}; this.sections = []; this.textContent = ''; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelectorAll() { return this.sections; }
  showModal() { this.open = true; }
}
function fixture(storage) {
  const ids = ['guide-en', 'guide-pl', 'guide-language-en', 'guide-language-pl',
    'tutorial-title', 'guide-close', 'guide-close-icon', 'tutorial-open', 'tutorial'];
  const elements = Object.fromEntries(ids.map((id) => [id, new Element()]));
  for (const id of ['guide-en', 'guide-pl']) elements[id].sections = [{ open: true }, { open: false }];
  connectGuide({ getElementById: (id) => elements[id] }, storage);
  return elements;
}
const click = (element) => element.dispatchEvent(new Event('click'));

test('guide defaults to English and switches all panels while retaining the topic', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const ui = fixture(storage);
  assert.equal(ui['guide-en'].hidden, false);
  assert.equal(ui['guide-pl'].hidden, true);
  assert.equal(ui['guide-language-en'].attributes['aria-pressed'], 'true');
  ui['guide-en'].sections[1].open = true;
  click(ui['guide-language-pl']);
  assert.equal(ui['guide-en'].hidden, true);
  assert.equal(ui['guide-pl'].hidden, false);
  assert.equal(ui['guide-language-pl'].attributes['aria-pressed'], 'true');
  assert.equal(ui['guide-pl'].sections[1].open, true);
  assert.equal(ui['guide-close'].textContent, 'Zamknij');
  assert.equal(values.get('sajo-guide-language'), 'pl');
  assert.equal(fixture(storage)['guide-pl'].hidden, false);
  click(ui['guide-language-en']);
  assert.equal(ui['guide-close'].textContent, 'Close');
  click(ui['tutorial-open']);
  assert.equal(ui.tutorial.open, true);
});

test('invalid or unavailable saved language falls back to English', () => {
  const invalid = fixture({ getItem: () => 'fr' });
  assert.equal(invalid['guide-en'].hidden, false);
  const blocked = fixture({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
  assert.equal(blocked['guide-en'].hidden, false);
  click(blocked['guide-language-pl']);
  assert.equal(blocked['guide-pl'].hidden, false);
});
