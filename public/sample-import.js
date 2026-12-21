import { resultTags, searchPhrase } from './sample-filters.js';
import { readPcm16 } from './pcm.js';

export const MAX_BYTES = 25 * 1024 * 1024;
const MAX_DURATION = 60;
const FILE_LIMIT = 'Choose an audio file up to 25 MB.';
const NETWORK_ERROR = 'The browser could not reach the file. Check that the link is public and the host allows downloads from other sites.';
const streamingPlatforms = [
  ['YouTube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com', 'googlevideo.com']],
  ['Spotify', ['spotify.com', 'spotify.link', 'scdn.co']],
];

function withTimeout(parent, milliseconds) {
  if (AbortSignal.any && AbortSignal.timeout) return AbortSignal.any([parent, AbortSignal.timeout(milliseconds)]);
  const controller = new AbortController();
  if (parent.aborted) controller.abort();
  else {
    const stop = () => {
      clearTimeout(timer);
      parent.removeEventListener('abort', stop);
      controller.abort();
    };
    const timer = setTimeout(stop, milliseconds);
    parent.addEventListener('abort', stop, { once: true });
  }
  return controller.signal;
}

function fromOrigin(address, origin) {
  try {
    const url = new URL(address);
    return url.origin === origin ? url : undefined;
  } catch {
    return undefined;
  }
}

export function sampleUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Paste a full link starting with https:// or http://.');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use a public HTTP or HTTPS link without login details.');
  }
  const hostname = url.hostname.replace(/\.$/, '');
  for (const [platform, hosts] of streamingPlatforms) {
    if (hosts.some((host) => hostname === host || hostname.endsWith('.' + host))) {
      throw new Error(platform + ' links cannot be imported. Use a direct audio file link or search the sample library.');
    }
  }
  return url;
}

const android = () => globalThis.location?.origin === 'https://sajo.local';
const catalogEndpoint = (url) => android() ? '/__catalog?url=' + encodeURIComponent(url.href) : url;

export async function downloadSample(value, signal, pcm = false) {
  const url = sampleUrl(value);
  const native = android();
  if (native && url.protocol !== 'https:') throw new Error('On Android, use a public HTTPS link.');
  const endpoint = native ? '/__remote?url=' + encodeURIComponent(url.href) + (pcm ? '&decode=pcm' : '') : url;
  let response;
  try {
    response = await fetch(endpoint, {
      credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: withTimeout(signal, pcm ? 33_000 : 20_000),
    });
  } catch {
    throw new Error(NETWORK_ERROR);
  }
  if (!response.ok) {
    const nativeError = native && response.headers.get('X-Sajo-Error');
    await response.body?.cancel();
    if (nativeError) throw new Error(nativeError);
    throw new Error('The server returned HTTP ' + response.status + '. Check that the file is public.');
  }
  let finalUrl;
  try {
    finalUrl = sampleUrl((native ? response.headers.get('X-Sajo-Final-Url') : response.url) || url.href);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }
  if (/^(text\/html|application\/(?:xhtml\+xml|json))\b/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    throw new Error('This link opens a page. Paste the direct link to the audio file.');
  }
  if (Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    throw new Error(FILE_LIMIT);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The link did not return an audio file.');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      let result;
      try {
        result = await reader.read();
      } catch {
        throw new Error('The download was interrupted. Try again or import the file from your device.');
      }
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error(FILE_LIMIT);
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new Error('The audio file is empty.');
  let name = finalUrl.pathname.split('/').pop();
  try { name = decodeURIComponent(name); } catch { /* Keep the original filename. */ }
  return { bytes: await new Blob(chunks).arrayBuffer(), name, type: response.headers.get('content-type') ?? '' };
}

export async function decodeSample(bytes, filename) {
  if (bytes.byteLength > MAX_BYTES) throw new Error(FILE_LIMIT);
  const name = filename.replace(/\.(?:wav|wma|mp3|flac|ogg|oga|opus|aac|m4a|aiff?|webm|mp4)$/i, '').trim().slice(0, 60) || 'Imported sample';
  const pcm = readPcm16(bytes);
  if (pcm) return { name, ...pcm };
  let audio;
  try {
    audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
  } catch {
    throw new Error('This file could not be decoded. Try a WAV, MP3, or Ogg audio file.');
  }
  if (audio.duration > MAX_DURATION) throw new Error('Choose a sample up to 60 seconds long.');
  const channels = Array.from({ length: Math.min(audio.numberOfChannels, 2) }, (_, index) => audio.getChannelData(index).slice());
  return { name, channels, rate: audio.sampleRate };
}

export async function decodeRemote(bytes, name, media, signal) {
  try {
    return await decodeSample(bytes, name);
  } catch (error) {
    if (!media || !android() || signal.aborted || error.message.includes('60 seconds')) throw error;
    const compatible = await downloadSample(media, signal, true);
    return decodeSample(compatible.bytes, name);
  }
}

// Commons returns author credits as HTML; convert to plain text before display or storage.
export function plainCredit(value) {
  if (typeof value !== 'string') return '';
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/<[^>]*>/g, ' ').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => {
    if (key[0] !== '#') return entities[key.toLowerCase()] ?? '';
    const code = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim().slice(0, 200);
}

export const UNKNOWN_RIGHTS = 'Rights not stated';

export function licenseLabel(value) {
  const text = plainCredit(Array.isArray(value) ? value.find((item) => typeof item === 'string' && item.trim()) : value);
  if (!text || /^(unknown|unspecified|none)$/i.test(text)) return UNKNOWN_RIGHTS;
  try {
    const url = new URL(text);
    if (url.hostname.replace(/^www\./, '') === 'creativecommons.org') {
      const cc = /^\/licenses\/(by(?:-nc|-nd|-sa|-nc-sa|-nc-nd)?)\/([0-9.]+)(?:\/|$)/.exec(url.pathname);
      if (cc) return 'CC ' + cc[1].toUpperCase() + ' ' + cc[2];
      if (/^\/publicdomain\/zero\//.test(url.pathname)) return 'CC0';
      if (/^\/publicdomain\/mark\//.test(url.pathname)) return 'Public domain';
    }
  } catch { /* Plain text is a provider's description. */ }
  return text;
}

export function commercialRemixLabel(license) {
  return /^(CC0(?: 1\.0)?|Public domain(?: mark(?: 1\.0)?)?|CC BY(?:-SA)?(?: [1-4]\.0)?)$/i.test(license);
}

export async function searchCommonsPage(query, signal, cursor, terms = []) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    origin: '*', action: 'query', generator: 'search', gsrsearch: 'filetype:audio ' + searchPhrase(query, terms),
    gsrnamespace: '6', gsrlimit: '12', prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist', format: 'json', formatversion: '2',
  });
  if (cursor) {
    url.searchParams.set('gsrcontinue', cursor.gsrcontinue);
    url.searchParams.set('continue', cursor.continue);
  }
  const response = await fetch(catalogEndpoint(url), {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: withTimeout(signal, 12_000),
  });
  if (!response.ok) throw new Error('Library unavailable');
  const data = await response.json();
  if (data.error) throw new Error('Library unavailable');
  const continuation = data.continue;
  const validToken = (token) => typeof token === 'string' && token.length > 0 && token.length <= 1024;
  const next = validToken(continuation?.gsrcontinue) && validToken(continuation?.continue)
    ? { gsrcontinue: continuation.gsrcontinue, continue: continuation.continue } : null;
  const matches = (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      const license = licenseLabel(info?.extmetadata?.LicenseShortName?.value);
      if (!info || typeof page.title !== 'string' || info.size > MAX_BYTES || info.duration > MAX_DURATION ||
        !/^(audio\/(?!midi|x-midi)|application\/ogg$)/i.test(info.mime)) return [];
      const media = fromOrigin(info.url, 'https://upload.wikimedia.org');
      const source = fromOrigin(info.descriptionurl, 'https://commons.wikimedia.org');
      if (!media || !source) return [];
      const creator = plainCredit(info.extmetadata?.Artist?.value);
      return [{
        filename: page.title.replace(/^File:/, ''),
        media: media.href, source: { url: source.href, license, ...(creator && { creator }) },
      }];
    });
  return { matches, next };
}

export async function searchCommons(query, signal) {
  return (await searchCommonsPage(query, signal)).matches;
}

export async function searchOpenversePage(query, signal, page = 1, provider, terms = []) {
  const url = new URL('https://api.openverse.org/v1/audio/');
  url.search = new URLSearchParams({ q: searchPhrase(query, terms), page_size: '12', page: String(page) });
  if (provider === 'freesound') url.searchParams.set('source', provider);
  const response = await fetch(catalogEndpoint(url), {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: withTimeout(signal, 12_000),
  });
  if (!response.ok) throw new Error('Library unavailable');
  const data = await response.json();
  const matches = (data.results ?? []).flatMap((item) => {
    if (typeof item.title !== 'string' || item.duration > MAX_DURATION * 1000) return [];
    try {
      const media = sampleUrl(item.url);
      const source = sampleUrl(item.foreign_landing_url);
      if (media.protocol !== 'https:' || source.protocol !== 'https:') return [];
      const license = item.license === 'pdm' ? 'Public domain' : item.license === 'cc0' ? 'CC0' :
        /^by(?:-nc|-nd|-sa|-nc-sa|-nc-nd)?$/.test(item.license)
          ? 'CC ' + item.license.toUpperCase() + (/^[1-4]\.0$/.test(item.license_version) ? ' ' + item.license_version : '')
          : UNKNOWN_RIGHTS;
      const creator = plainCredit(item.creator);
      return [{ filename: item.title, media: media.href, source: { url: source.href, license, ...(creator && { creator }) }, ...(item.tags?.length && { tags: resultTags(item.tags) }) }];
    } catch {
      return [];
    }
  });
  const next = Number.isSafeInteger(page) && page > 0 &&
    ((Number.isSafeInteger(data.page_count) && page < data.page_count) ||
     (typeof data.next === 'string' && data.next.length > 0)) ? page + 1 : null;
  return { matches, next };
}

export async function searchOpenverse(query, signal) {
  return (await searchOpenversePage(query, signal)).matches;
}

const archiveOrigin = 'https://archive.org';
const archiveIdentifier = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,127}$/.test(id);

async function archiveJson(path, params, signal) {
  const url = new URL(path, archiveOrigin);
  if (params) url.search = new URLSearchParams(params);
  const response = await fetch(catalogEndpoint(url), {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: withTimeout(signal, 12_000),
  });
  if (!response.ok) throw new Error('Internet Archive unavailable');
  const data = await response.json();
  if (!data || typeof data !== 'object' || data.error) throw new Error('Internet Archive unavailable');
  return data;
}

function archiveSource(id, metadata) {
  const creator = plainCredit(Array.isArray(metadata.creator) ? metadata.creator[0] : metadata.creator);
  return { url: archiveOrigin + '/details/' + id, license: licenseLabel(metadata.licenseurl || metadata.rights), ...(creator && { creator }) };
}

export async function searchArchivePage(query, signal, page = 1, terms = []) {
  const phrase = query.trim().replace(/["\\]/g, ' ').replace(/\s+/g, ' ');
  const parts = [phrase, ...terms.map((term) => term.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim())].filter(Boolean);
  if (!parts.length) return { matches: [], next: null };
  const limit = 10;
  const data = await archiveJson('/advancedsearch.php', [
    ['q', 'mediatype:audio AND ' + parts.map((part) => '"' + part + '"').join(' AND ')], ['rows', String(limit)], ['page', String(page)], ['output', 'json'],
    ...['identifier', 'title', 'creator', 'licenseurl', 'rights', 'access-restricted-item', 'subject'].map((key) => ['fl[]', key]),
  ], signal);
  const docs = data.response?.docs;
  if (!Array.isArray(docs)) throw new Error('Internet Archive unavailable');
  const matches = docs.flatMap((item) => {
    const id = item.identifier;
    if (!archiveIdentifier(id)) return [];
    const filename = plainCredit(item.title) || id;
    const source = archiveSource(id, item);
    const restricted = [true, 'true', '1', 1].includes(item['access-restricted-item']);
    return [{ filename, source, ...(item.subject && { tags: resultTags(item.subject) }), detail: restricted ? 'Open at Internet Archive · access restricted' : 'Audio item · file checked on preview',
      ...(restricted ? { external: true } : { resolve: (signal) => resolveArchiveAudio(id, source, signal) }) }];
  });
  return { matches, next: page * limit < Number(data.response.numFound) && docs.length > 0 ? page + 1 : null };
}

function archiveDuration(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?::\d+){0,2}(?:\.\d+)?$/.test(value))) return undefined;
  const duration = String(value).split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(duration) && duration > 0 ? duration : undefined;
}

export async function resolveArchiveAudio(id, fallback, signal) {
  if (!archiveIdentifier(id)) throw new Error('Invalid Internet Archive item.');
  const data = await archiveJson('/metadata/' + id, undefined, signal);
  const metadata = data.metadata ?? {};
  if ([true, 'true', '1', 1].includes(metadata['access-restricted-item']) || data.is_dark) {
    throw new Error('This item is restricted. Check the source page for access.');
  }
  const entries = (Array.isArray(data.files) ? data.files : []).filter((file) => {
    if (!file || typeof file.name !== 'string' || file.name.length > 1000 ||
      file.name.split('/').some((part) => !part || part === '.' || part === '..' || /[\\\u0000-\u001f?#]/.test(part)) ||
      !/\.(wav|mp3|flac|ogg|oga|opus|m4a|aiff?)$/i.test(file.name) ||
      (file.private !== undefined && ![false, 'false', 0, '0'].includes(file.private))) return false;
    const seconds = archiveDuration(file.length);
    return Number(file.size) > 0 && Number(file.size) <= MAX_BYTES && (seconds === undefined || seconds <= MAX_DURATION);
  }).sort((a, b) => (Number(archiveDuration(b.length) !== undefined) - Number(archiveDuration(a.length) !== undefined)) ||
    (Number(b.source === 'original') - Number(a.source === 'original')) || Number(a.size) - Number(b.size));
  const chosen = entries[0];
  if (!chosen) throw new Error('No public audio file within the sample limits. Open the source to see the item.');
  const source = archiveSource(id, metadata);
  if (source.license === UNKNOWN_RIGHTS && fallback?.license && !metadata.licenseurl && !metadata.rights) source.license = fallback.license;
  if (!source.creator && fallback?.creator) source.creator = fallback.creator;
  return { media: archiveOrigin + '/download/' + id + '/' + chosen.name.split('/').map(encodeURIComponent).join('/'), source };
}
