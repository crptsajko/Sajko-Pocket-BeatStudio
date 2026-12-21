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

export async function searchCommonsPage(query, signal, cursor) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    origin: '*', action: 'query', generator: 'search', gsrsearch: 'filetype:audio ' + query,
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
      const license = info?.extmetadata?.LicenseShortName?.value;
      if (!info || !license || info.size > MAX_BYTES || info.duration > MAX_DURATION ||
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

export async function searchOpenversePage(query, signal, page = 1) {
  const url = new URL('https://api.openverse.org/v1/audio/');
  url.search = new URLSearchParams({ q: query, page_size: '12', page: String(page) });
  const response = await fetch(catalogEndpoint(url), {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: withTimeout(signal, 12_000),
  });
  if (!response.ok) throw new Error('Library unavailable');
  const data = await response.json();
  const matches = (data.results ?? []).flatMap((item) => {
    if (typeof item.title !== 'string' || !item.license || item.duration > MAX_DURATION * 1000) return [];
    try {
      const media = sampleUrl(item.url);
      const source = sampleUrl(item.foreign_landing_url);
      if (media.protocol !== 'https:' || source.protocol !== 'https:') return [];
      const license = item.license === 'pdm' ? 'Public domain' :
        item.license === 'cc0' ? 'CC0' : 'CC ' + item.license.toUpperCase() + (item.license_version ? ' ' + item.license_version : '');
      const creator = plainCredit(item.creator);
      return [{ filename: item.title, media: media.href, source: { url: source.href, license, ...(creator && { creator }) } }];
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
