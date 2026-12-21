import assert from 'node:assert/strict';
import test from 'node:test';
import { downloadSample, MAX_BYTES, sampleUrl, searchCommons, searchOpenverse, searchCommonsPage, searchOpenversePage, plainCredit } from '../public/sample-import.js';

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

test('catalog credits include creators as safe plain text', async (t) => {
  assert.equal(plainCredit('<a href="https://evil.example">Marta &amp; Jan</a>'), 'Marta & Jan');
  assert.equal(plainCredit('<script>alert(1)</script> Bob'), 'alert(1) Bob');
  assert.equal(plainCredit('&#x41;&#66; &nbsp; C'), 'AB C');
  const signal = new AbortController().signal;
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.searchParams.get('iiextmetadatafilter'), 'LicenseShortName|Artist');
    return Response.json({query:{pages:[{title:'File:Drum.wav', imageinfo:[{
      mime:'audio/wav', size:1000, duration:1,
      url:'https://upload.wikimedia.org/wikipedia/commons/a/a1/a.wav',
      descriptionurl:'https://commons.wikimedia.org/wiki/File:Drum.wav',
      extmetadata:{ LicenseShortName:{value:'CC BY 4.0'}, Artist:{value:'<a href="/wiki/User:A">Alice &amp; Bob</a>'} },
    }]}]}});
  });
  const commons = await searchCommons('drum', signal);
  assert.equal(commons[0].source.creator, 'Alice & Bob');
  fetchMock.mock.mockImplementation(async () => Response.json({results:[
    {title:'Loop',license:'by',license_version:'4.0',creator:'Taylor',duration:1000,
      url:'https://audio.example/loop.wav',foreign_landing_url:'https://example.com/original'},
    {title:'Anonymous',license:'cc0',creator:null,duration:1000,
      url:'https://audio.example/b.wav',foreign_landing_url:'https://example.com/b'},
  ]}));
  const openverse = await searchOpenverse('loop', signal);
  assert.deepEqual(openverse[0].source, {url:'https://example.com/original',license:'CC BY 4.0',creator:'Taylor'});
  assert.deepEqual(openverse[1].source, {url:'https://example.com/b',license:'CC0'});
});


test('Commons advances with the server continuation and retains every valid result', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    const second = url.searchParams.has('gsrcontinue');
    const id = second ? 2 : 1;
    return Response.json({
      ...(!second && { continue: { continue: 'gsrcontinue||', gsrcontinue: '12|offset' } }),
      query: { pages: [{ index: 1, title: `File:Sound ${id}.wav`, imageinfo: [{
        mime: 'audio/wav', size: 10, duration: 1,
        url: `https://upload.wikimedia.org/sound${id}.wav`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:Sound${id}.wav`,
        extmetadata: { LicenseShortName: { value: 'CC0' } },
      }] }] },
    });
  });
  const signal = new AbortController().signal;
  const first = await searchCommonsPage('kick', signal);
  const second = await searchCommonsPage('kick', signal, first.next);
  assert.deepEqual(first.matches.map((sound) => sound.filename), ['Sound 1.wav']);
  assert.deepEqual(second.matches.map((sound) => sound.filename), ['Sound 2.wav']);
  assert.equal(requests[0].searchParams.get('gsrlimit'), '12');
  assert.equal(requests[1].searchParams.get('gsrcontinue'), '12|offset');
  assert.equal(requests[1].searchParams.get('continue'), 'gsrcontinue||');
  assert.equal(second.next, null);
});

test('Openverse advances by page without following the returned URL', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    const page = Number(url.searchParams.get('page'));
    return Response.json({ page_count: 2, next: page === 1 ? 'https://untrusted.example/' : null,
      results: [{ title: `Sound ${page}`, url: `https://audio.example/${page}.wav`,
        foreign_landing_url: `https://example.com/${page}`, license: 'cc0', duration: 1000 }] });
  });
  const signal = new AbortController().signal;
  const first = await searchOpenversePage('snare', signal);
  const second = await searchOpenversePage('snare', signal, first.next);
  assert.equal(first.matches[0].filename, 'Sound 1');
  assert.equal(second.matches[0].filename, 'Sound 2');
  assert.equal(requests[0].searchParams.get('page_size'), '12');
  assert.equal(requests[1].hostname, 'api.openverse.org');
  assert.equal(requests[1].searchParams.get('page'), '2');
  assert.equal(second.next, null);
});

test('search exposes unknown rights without treating them as a commercial remix license', async (t) => {
  const { commercialRemixLabel, licenseLabel } = await import('../public/sample-import.js');
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.searchParams.get('source'), 'freesound');
    return Response.json({ results: [undefined, 'by-nc', 'by-sa'].map((license, i) => ({
      title: 'Sound ' + i, license, license_version: '4.0',
      url: 'https://audio.example/' + i + '.wav', foreign_landing_url: 'https://example.com/' + i,
    })) });
  });
  const { matches } = await searchOpenversePage('drum', signal, 1, 'freesound');
  assert.deepEqual(matches.map(({ source }) => source.license), ['Rights not stated', 'CC BY-NC 4.0', 'CC BY-SA 4.0']);
  assert.deepEqual(matches.map(({ source }) => commercialRemixLabel(source.license)), [false, false, true]);
  assert.equal(licenseLabel('https://creativecommons.org/publicdomain/zero/1.0/'), 'CC0');
  assert.equal(licenseLabel('https://unrelated.example/licenses/by/4.0/'), 'https://unrelated.example/licenses/by/4.0/');
  assert.equal(commercialRemixLabel('CC BY-ND 4.0'), false);
  assert.equal(commercialRemixLabel('CC BY 4.0 or all rights reserved'), false);
});

test('Archive pages keep rights and restricted results, and resolve only public compatible audio', async (t) => {
  const { searchArchivePage, resolveArchiveAudio } = await import('../public/sample-import.js');
  const signal = new AbortController().signal;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    if (url.pathname === '/advancedsearch.php') return Response.json({ response: {
      numFound: 12, docs: [
        { identifier: 'demo-loop', title: 'Test loop', rights: 'All rights reserved' },
        { identifier: 'restricted-loop', title: 'Restricted', 'access-restricted-item': 'true' },
        { identifier: '../wrong' },
      ],
    } });
    if (url.pathname === '/metadata/restricted-loop') return Response.json({ metadata: { 'access-restricted-item': 'true' } });
    assert.equal(url.pathname, '/metadata/demo-loop');
    return Response.json({
      metadata: { creator: ['Test artist'], licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' },
      files: [
        { name: '*.png', size: '1' },
        { name: '../unsafe.wav', size: '1' },
        { name: 'private.wav', size: '1', private: 'true' },
        { name: 'long.wav', size: '1', length: '1:01' },
        { name: 'raw.wav', size: String(MAX_BYTES + 1) },
        { name: 'Audio/clip one.mp3', length: '0:15', size: '1000' },
      ],
    });
  });
  const first = await searchArchivePage('drum', signal);
  assert.equal(first.next, 2);
  assert.equal(first.matches[1].external, true);
  assert.equal(first.matches[1].resolve, undefined);
  assert.equal(first.matches[0].source.license, 'All rights reserved');
  assert.deepEqual(await first.matches[0].resolve(signal), {
    media: 'https://archive.org/download/demo-loop/Audio/clip%20one.mp3',
    source: { url: 'https://archive.org/details/demo-loop', license: 'CC BY-NC 4.0', creator: 'Test artist' },
  });
  assert.equal((await searchArchivePage('drum', signal, first.next)).next, null);
  assert.equal(calls[2].searchParams.get('page'), '2');
  await assert.rejects(resolveArchiveAudio('restricted-loop', undefined, signal), /restricted/);
  await assert.rejects(resolveArchiveAudio('../unsafe', undefined, signal), /Invalid/);
});
