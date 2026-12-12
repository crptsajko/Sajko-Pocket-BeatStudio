import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadSample, MAX_BYTES, sampleUrl, searchCommons } from '../public/sample-import.js';

test('public direct links are allowed, while streaming pages and URLs containing credentials are rejected', () => {
  assert.equal(sampleUrl('https://audio.example/loop.wav?download=1').pathname, '/loop.wav');
  assert.equal(sampleUrl('https://notyoutube.com/loop.wav').hostname, 'notyoutube.com');
  assert.throws(() => sampleUrl('https://music.youtube.com/watch?v=track'), /YouTube/);
  assert.throws(() => sampleUrl('https://open.spotify.com/track/track'), /Spotify/);
  assert.throws(() => sampleUrl('https://user:secret@example.com/file.wav'), /without login details/);
  assert.throws(() => sampleUrl('file:///tmp/file.wav'), /HTTP or HTTPS/);
});

test('download rejects pages and enforces the size limit even without a length header', async (t) => {
  const signal = new AbortController().signal;
  const makeBody = (size) => new Uint8Array(size);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));
  await assert.rejects(downloadSample('https://audio.example/page', signal), /opens a page/);
  let cancelled = false;
  fetchMock.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(makeBody(MAX_BYTES + 1)); },
    cancel() { cancelled = true; },
  })));
  await assert.rejects(downloadSample('https://audio.example/loop', signal), /up to 25 MB/);
  assert.equal(cancelled, true);
});

test('Commons search returns playable assets with their source and license', async (t) => {
  const commonsFile = {
    mime: 'audio/wav', size: 8000, duration: 5,
    url: 'https://upload.wikimedia.org/wikipedia/commons/1/12/loop.wav',
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Loop.wav',
    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } },
  };
  const variant = (title, overrides) => ({ title, imageinfo: [{ ...commonsFile, ...overrides }] });
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.searchParams.get('origin'), '*');
    assert.equal(url.searchParams.get('gsrsearch'), 'filetype:audio drum');
    return Response.json({ query: { pages: [
      variant('File:Too long.wav', { duration: 90 }),
      variant('File:Notes.mid', { mime: 'audio/midi' }),
      variant('File:Other source.wav', { url: 'https://invalid.example/loop.wav' }),
      variant('File:Loop.wav', {}),
    ] } });
  });
  assert.deepEqual(await searchCommons('drum', new AbortController().signal), [{
    filename: 'Loop.wav', media: commonsFile.url,
    source: { url: commonsFile.descriptionurl, license: 'CC BY 4.0' },
  }]);
});
