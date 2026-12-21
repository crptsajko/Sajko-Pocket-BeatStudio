import test from 'node:test';
import assert from 'node:assert/strict';
import { resultTags, searchPhrase, searchTerms } from '../public/sample-filters.js';
import { searchArchivePage, searchCommonsPage, searchOpenversePage } from '../public/sample-import.js';

test('genre, type, drum option and quick and custom tags form a searchable query without duplicates', () => {
  const terms = searchTerms({ genre: 'hip-hop', type: 'melodic', drums: 'without',
    tags: ['vintage', 'vintage', 'not-a-tag'], custom: ' Dusty, VINtage, 90 bpm, Rhodes ' });
  assert.deepEqual(terms, ['hip hop', 'melodic loop', 'drumless', 'vintage', 'Dusty', '90 bpm', 'Rhodes']);
  assert.equal(searchPhrase('piano', terms), 'piano hip hop melodic loop drumless vintage Dusty 90 bpm Rhodes');
  assert.deepEqual(searchTerms({ type: 'break', drums: 'with' }), ['drum break', 'drums']);
  assert.deepEqual(searchTerms({ genre: 'bad', type: 'bad', drums: 'bad' }), []);
});

test('provider queries preserve selected terms, source, existing text and pagination', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    if (url.hostname === 'archive.org') return Response.json({ response: { numFound: 0, docs: [] } });
    if (url.hostname === 'commons.wikimedia.org') return Response.json({ query: { pages: [] } });
    return Response.json({ results: [] });
  });
  const signal = new AbortController().signal;
  const terms = ['hip hop', 'drum break', 'drumless'];
  await searchCommonsPage('piano', signal, undefined, terms);
  await searchOpenversePage('piano', signal, 3, 'freesound', terms);
  await searchArchivePage('piano', signal, 2, terms);
  assert.equal(requests[0].searchParams.get('gsrsearch'), 'filetype:audio piano hip hop drum break drumless');
  assert.equal(requests[1].searchParams.get('q'), 'piano hip hop drum break drumless');
  assert.equal(requests[1].searchParams.get('page'), '3');
  assert.equal(requests[1].searchParams.get('source'), 'freesound');
  assert.equal(requests[2].searchParams.get('q'), 'mediatype:audio AND "piano" AND "hip hop" AND "drum break" AND "drumless"');
  assert.equal(requests[2].searchParams.get('page'), '2');
  await searchArchivePage('', signal, 1, ['melodic loop']);
  assert.equal(requests[3].searchParams.get('q'), 'mediatype:audio AND "melodic loop"');
});

test('result tags are short, deduplicated and safe text', () => {
  assert.deepEqual(resultTags([{ name: '  drum  ' }, { name: '<b>Jazz</b>' }, { name: 'jazz' }, null, 2]), ['drum', 'Jazz']);
  assert.deepEqual(resultTags('bass; mellow, guitar'), ['bass', 'mellow', 'guitar']);
});
