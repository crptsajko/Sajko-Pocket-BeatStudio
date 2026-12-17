import { icon } from './icons.js?v=sample-transport.1';
import { padLabel } from './banks.js';
import { encodeWav } from './audio.js?v=0.11.0';
import { takeRange } from './take-range.js';

export function youtubeId(value) {
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const path = url.pathname.split('/');
    const id = host === 'youtu.be' ? path[1] :
      /^(?:(?:www|m|music)\.)?youtube\.com$/.test(host) ?
        (['shorts', 'live', 'embed'].includes(path[1]) ? path[2] : url.searchParams.get('v')) : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

const targetLabel = (pad) => pad === null ? 'Sample Editor' : padLabel(pad);

export function connectFinder({ getPad, loadLive, onStopPreview }) {
  const $ = (id) => document.getElementById(id);
  const native = globalThis.SajoFiles;
  const status = $('live-status');
  const live = $('live-start');
  const liveLabel = $('live-label');
  const input = $('mic-input');
  const sourceType = $('record-source');
  const check = $('mic-check');
  const externalSearch = $('video-external-search');
  const meter = $('mic-level');
  let inputId = '';
  try { inputId = localStorage.getItem('sajo-mic-input') || ''; } catch { /* session only */ }
  function syncMic() {
    const visible = !videoMode && sourceType.value === 'mic';
    $('mic-input-field').hidden = check.hidden = !visible;
    if (!visible) meter.hidden = true;
    input.disabled = Boolean(session);
    check.disabled = Boolean(session && !session.check);
    check.textContent = session?.check ? 'Stop check' : 'Check level';
  }
  async function refreshInputs() {
    const devices = native?.micInputs ? JSON.parse(native.micInputs()) :
      (await navigator.mediaDevices?.enumerateDevices() ?? [])
        .filter((device) => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default')
        .map((device, i) => ({ id: device.deviceId, name: device.label || 'Microphone ' + (i + 1) }));
    input.replaceChildren(new Option('System default', ''), ...devices.map(({ id, name }) => new Option(name, id)));
    input.value = devices.some(({ id }) => id === inputId) ? inputId : '';
  }
  input.addEventListener('change', () => {
    inputId = input.value;
    try { localStorage.setItem('sajo-mic-input', inputId); } catch { /* session only */ }
  });
  const requestInputs = () => void refreshInputs().catch(() => {});
  navigator.mediaDevices?.addEventListener('devicechange', requestInputs);
  let session;
  let search;
  let videoPoll;
  let videoMode = false;
  let videoId;
  let webTake;
  const webControl = $('video-capture');
  const webStatus = $('video-take-status');
  const videoUrl = (id, startMs = 0) => 'https://www.youtube.com/watch?v=' + id + (startMs ? '&t=' + Math.floor(startMs / 1000) + 's' : '');
  const canShareTab = () => Boolean(navigator.mediaDevices?.getDisplayMedia && globalThis.AudioContext && globalThis.AudioWorkletNode);

  function resetWebTake(message = '') {
    const take = webTake;
    webTake = undefined;
    if (take) {
      clearTimeout(take.deadline);
      if (take.node) take.node.port.onmessage = null;
      if (take.stream) take.stream.getTracks().forEach((track) => track.stop());
      if (take.context.state !== 'closed') void take.context.close().catch(() => {});
    }
    webControl.textContent = 'Share tab & record';
    webControl.setAttribute('aria-pressed', 'false');
    $('video-in').disabled = $('video-out').disabled = false;
    webStatus.textContent = message;
  }

  function videoRange() {
    return takeRange($('video-in').value, $('video-out').value);
  }

  for (const key of ['video-in', 'video-out']) $(key).addEventListener('input', () => {
    if (videoId) $('video-at-in').href = videoUrl(videoId, videoRange()?.startMs);
  });
  $('video-at-in').addEventListener('click', (event) => {
    if (!videoRange()) {
      event.preventDefault();
      webStatus.textContent = 'Choose IN in whole seconds and OUT 0.25 to 59 seconds later.';
    } else {
      const player = $('video-player').querySelector('iframe');
      if (player) player.src = player.src;
    }
  });

  webControl.addEventListener('click', async () => {
    if (webTake) { resetWebTake('Recording cancelled.'); return; }
    const range = videoRange();
    if (!range) { webStatus.textContent = 'Choose IN in whole seconds and OUT 0.25 to 59 seconds later.'; return; }
    if (!canShareTab()) { webStatus.textContent = 'Tab capture is unavailable here. Open SAJKO Pocket BeatStudio directly in Chrome or Edge.'; return; }
    let context;
    try { context = new AudioContext(); } catch { webStatus.textContent = 'The browser audio engine is unavailable.'; return; }
    const take = { context };
    webTake = take;
    const pad = getPad();
    webControl.textContent = 'Cancel recording';
    webControl.setAttribute('aria-pressed', 'true');
    $('video-in').disabled = $('video-out').disabled = true;
    webStatus.textContent = 'Choose the video tab and enable Share tab audio.';
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' }, audio: { suppressLocalAudioPlayback: false },
        selfBrowserSurface: 'exclude', systemAudio: 'exclude', monitorTypeSurfaces: 'exclude',
      });
      if (webTake !== take) { stream.getTracks().forEach((track) => track.stop()); return; }
      take.stream = stream;
      const audio = stream.getAudioTracks()[0];
      const surface = stream.getVideoTracks()[0]?.getSettings().displaySurface;
      if (!audio || (surface && surface !== 'browser')) {
        resetWebTake('Choose a browser tab with Share tab audio enabled.');
        return;
      }
      stream.getTracks().forEach((track) => track.addEventListener('ended', () => {
        if (webTake === take) resetWebTake('Sharing stopped before the take finished.');
      }, { once: true }));
      await context.audioWorklet.addModule(globalThis.SajoPortable?.workletUrl ?? './take-worklet.js');
      if (webTake !== take) return;
      const node = new AudioWorkletNode(context, 'sajo-take', { processorOptions: { durationMs: range.durationMs } });
      take.node = node;
      const silent = context.createGain();
      silent.gain.value = 0;
      context.createMediaStreamSource(new MediaStream([audio])).connect(node).connect(silent).connect(context.destination);
      node.port.onmessage = ({ data }) => {
        if (webTake !== take) return;
        if (data.state === 'recording') {
          take.started = true;
          webStatus.textContent = 'Recording ' + range.durationMs / 1000 + ' s to ' + targetLabel(pad) + '…';
        }
        else if (data.state === 'ready') {
          resetWebTake('Loading take to ' + targetLabel(pad) + '…');
          void loadLive(pad, async () => ({ bytes: encodeWav(data.tracks, data.rate), name: 'Tab audio take' }));
        } else resetWebTake('No audio reached SAJKO Pocket BeatStudio. Check the tab audio setting and press Play in the shared tab.');
      };
      node.onprocessorerror = () => { if (webTake === take) resetWebTake('The audio recorder stopped unexpectedly.'); };
      take.deadline = setTimeout(() => {
        if (webTake === take) resetWebTake('The take timed out. Check the selected tab and try again.');
      }, 50000 + range.durationMs);
      await context.resume();
      if (webTake === take && !take.started) webStatus.textContent = 'Ready. Press Play in the shared tab.';
    } catch {
      if (webTake === take) resetWebTake('Could not share audio. Choose a tab with audio, or open SAJKO Pocket BeatStudio directly if Preview blocks sharing.');
    }
  });

  if (native?.deviceAudioAvailable()) $('record-source').add(new Option('Device audio · Android', 'device'));
  $('record-source').addEventListener('change', () => {
    syncMic();
    if (!session) status.textContent = $('record-source').value === 'device'
      ? 'Records audio from other Android apps that allow capture. The built-in YouTube player is for listening.'
      : takeStatus();
  });
  function takeStatus() {
    return getPad() === null ? 'Opens the recording in Sample Editor. Up to 60 seconds.' : 'Saves a recording to this pad. Up to 60 seconds.';
  }
  function changeView(youtube) {
    videoMode = youtube;
    onStopPreview();
    if (!youtube) {
      search?.abort();
      search = undefined;
      externalSearch.hidden = true;
      $('video-status').textContent = '';
      resetWebTake();
      videoId = undefined;
      $('video-take').hidden = true;
      $('video-fallback').hidden = true;
      $('video-player').replaceChildren();
      $('video-player').hidden = true;
    }
    $('find-recording').hidden = youtube;
    if (!session) {
      syncMic();
      if (!youtube) status.textContent = sourceType.value === 'device'
        ? 'Records device audio from Android apps that allow capture.'
        : takeStatus();
    }
    $('youtube-panel').hidden = !youtube;
    $('sample-library').hidden = youtube;
    $('find-youtube').setAttribute('aria-pressed', youtube);
    $('find-library').setAttribute('aria-pressed', !youtube);
  }
  $('find-library').addEventListener('click', () => changeView(false));
  $('find-youtube').addEventListener('click', () => {
    if (session) {
      status.textContent = 'Stop the recording or input check before switching to YouTube.';
      return;
    }
    changeView(true);
  });

  function showVideo(id) {
    search?.abort();
    search = undefined;
    externalSearch.hidden = true;
    resetWebTake();
    videoId = id;
    $('video-fallback').href = videoUrl(id);
    $('video-at-in').href = videoUrl(id, videoRange()?.startMs);
    $('video-fallback').hidden = false;
    $('video-status').textContent = '';
    $('video-player').replaceChildren();
    if (native) {
      if (session) return;
      const pad = getPad();
      native.playVideo(id, targetLabel(pad));
      clearInterval(videoPoll);
      videoPoll = setInterval(() => {
        const state = native.videoCaptureStatus();
        if (state === 'open') return;
        clearInterval(videoPoll);
        if (state === 'error') $('video-status').textContent = 'Could not open the video window.';
        if (state !== 'ready') return;
        $('video-status').textContent = 'Loading the device audio take…';
        void loadLive(pad, async (signal) => {
          const response = await fetch('/__video-recording', { signal });
          if (!response.ok) throw new Error('The device audio take could not be loaded.');
          return { bytes: await response.arrayBuffer(), name: 'Live device take' };
        });
      }, 250);
      return;
    }
    const frame = document.createElement('iframe');
    frame.title = 'YouTube player';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'encrypted-media; fullscreen';
    frame.sandbox = 'allow-scripts allow-same-origin allow-presentation';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + id;
    $('video-player').append(frame);
    $('video-player').hidden = false;
    $('video-take').hidden = false;
    webControl.disabled = !canShareTab();
    if (!canShareTab()) webStatus.textContent = 'Tab capture requires a compatible browser such as desktop Chrome or Edge.';
  }

  $('video-open').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = youtubeId($('video-url').value.trim());
    if (id) showVideo(id);
    else $('video-status').textContent = 'Paste a YouTube video link.';
  });

  $('video-search').addEventListener('submit', async (event) => {
    event.preventDefault();
    const term = $('video-query').value.trim();
    if (!term) return;
    search?.abort();
    search = undefined;
    $('video-results').replaceChildren();
    const id = youtubeId(term);
    if (id) { showVideo(id); return; }
    const key = $('video-key').value.trim();
    externalSearch.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(term);
    externalSearch.hidden = Boolean(key);
    if (!key) {
      $('video-status').textContent = 'Paste a video link to play it here, or add an API key in Search settings for in-app results.';
      return;
    }
    const controller = new AbortController();
    search = controller;
    $('video-status').textContent = 'Searching YouTube…';
    $('video-results').replaceChildren();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const endpoint = new URL('https://www.googleapis.com/youtube/v3/search');
      endpoint.search = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '8', q: term, key });
      const response = await fetch(endpoint, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' });
      if (!response.ok) throw new Error('Search unavailable');
      const result = await response.json();
      if (controller.signal.aborted || search !== controller) return;
      for (const item of result.items ?? []) {
        const id = youtubeId(item.id?.videoId ?? '');
        if (!id) continue;
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = item.snippet?.title ?? 'Video';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'icon-button';
        button.setAttribute('aria-label', 'Play ' + label.textContent);
        button.title = 'Play video';
        button.innerHTML = icon('play');
        button.addEventListener('click', () => showVideo(id));
        li.append(label, button);
        $('video-results').append(li);
      }
      $('video-status').textContent = $('video-results').children.length ? 'Choose a video.' : 'No playable results.';
    } catch {
      if (search === controller) {
        externalSearch.hidden = false;
        $('video-status').textContent = 'Search failed. Check the API key, paste a video link, or open results on YouTube.';
      }
    } finally {
      clearTimeout(timeout);
    }
  });

  function complete(current) {
    clearTimeout(current.timer);
    clearInterval(current.poll);
    if (current.stream) current.stream.getTracks().forEach((track) => track.stop());
    if (current.meterContext) void current.meterContext.close().catch(() => {});
    if (session !== current) return false;
    session = undefined;
    liveLabel.textContent = videoMode ? 'Device Record' : 'Live Record';
    $('record-source').disabled = videoMode;
    live.disabled = videoMode;
    live.setAttribute('aria-pressed', 'false');
    meter.hidden = true;
    syncMic();
    return !current.cancelled;
  }

  async function startMic(current) {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        ...(input.value ? { deviceId: { exact: input.value } } : {}) } });
      current.stream = stream;
      if (current.cancelled || session !== current) { complete(current); return; }
      requestInputs();
      if (current.check) {
        const context = current.meterContext = new AudioContext();
        await context.resume();
        if (session !== current) return;
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        const values = new Float32Array(analyser.fftSize);
        meter.hidden = false;
        current.poll = setInterval(() => {
          analyser.getFloatTimeDomainData(values);
          meter.value = values.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
        }, 70);
        status.textContent = 'Checking input level. No audio is being saved.';
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      current.recorder = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        current.cancelled = true;
        complete(current);
        status.textContent = 'Recording failed.';
      };
      recorder.onstop = () => {
        if (!complete(current)) return;
        if (!chunks.length) { status.textContent = 'No microphone audio was recorded.'; return; }
        status.textContent = 'Loading microphone take…';
        void loadLive(current.pad, async () => ({ bytes: await new Blob(chunks).arrayBuffer(), name: 'Live mic take' }));
      };
      recorder.start(500);
      liveLabel.textContent = 'Stop & load';
      status.textContent = 'Recording microphone…';
      current.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 59000);
    } catch {
      if (complete(current)) status.textContent = 'Microphone unavailable. Check the app or browser permission.';
    }
  }

  function startNative(current) {
    const mic = current.source === 'mic';
    if (mic && native.startMicInput) native.startMicInput(Number(input.value), Boolean(current.check));
    else if (mic) native.startMic();
    else native.startDeviceAudio();
    current.poll = setInterval(() => {
      const state = mic ? native.micStatus() : native.deviceAudioStatus();
      if (!mic && state === 'armed') {
        liveLabel.textContent = 'Stop waiting';
        status.textContent = 'Waiting for permitted audio. Start playback in the external app.';
      } else if (state === 'recording' && current.check) {
        meter.value = native.micPeak();
        meter.hidden = false;
        status.textContent = 'Checking input level. No audio is being saved.';
      } else if (state === 'recording') {
        liveLabel.textContent = 'Stop & load';
        status.textContent = mic ? 'Recording microphone…' : 'Recording permitted device audio. Return here to stop.';
      } else if (state === 'ready' && complete(current)) {
        status.textContent = 'Loading recording…';
        void loadLive(current.pad, async (signal) => {
          const response = await fetch(mic ? '/__microphone' : '/__recording', { signal });
          if (!response.ok) throw new Error('No audio was recorded.');
          return { bytes: await response.arrayBuffer(), name: mic ? 'Live mic take' : 'Live device take' };
        });
      } else if (state.startsWith('error:') && complete(current)) status.textContent = state.slice(6);
    }, 250);
  }

  check.addEventListener('click', () => {
    if (session?.check) {
      const current = session;
      current.cancelled = true;
      native?.stopMic(true);
      complete(current);
      status.textContent = 'Input check stopped.';
      return;
    }
    if (session) return;
    const current = { pad: getPad(), source: 'mic', check: true };
    session = current;
    sourceType.disabled = live.disabled = true;
    syncMic();
    status.textContent = 'Waiting for microphone…';
    if (native?.startMicInput) startNative(current);
    else void startMic(current);
  });

  live.addEventListener('click', () => {
    if (session) {
      if (session.recorder?.state === 'recording') session.recorder.stop();
      else if (session.source === 'device' && ['armed', 'recording'].includes(native.deviceAudioStatus())) native.stopDeviceAudio();
      else if (session.source === 'mic' && native?.micStatus() === 'recording') native.stopMic(false);
      return;
    }
    onStopPreview();
    const current = { pad: getPad(), source: $('record-source').value };
    session = current;
    $('record-source').disabled = true;
    syncMic();
    check.disabled = true;
    status.textContent = 'Waiting for permission…';
    live.setAttribute('aria-pressed', 'true');
    if (native) startNative(current);
    else void startMic(current);
  });

  return {
    reset() {
      changeView(false);
      $('record-source').value = 'mic';
      syncMic();
      requestInputs();
      status.textContent = takeStatus();
    },
    close() {
      resetWebTake();
      clearInterval(videoPoll);
      search?.abort();
      search = undefined;
      $('video-key').value = '';
      $('video-status').textContent = '';
      $('video-results').replaceChildren();
      externalSearch.hidden = true;
      $('input-settings').open = false;
      $('video-search-settings').open = false;
      $('video-player').replaceChildren();
      $('video-player').hidden = true;
      if (session) {
        const current = session;
        current.cancelled = true;
        if (current.recorder?.state === 'recording') current.recorder.stop();
        if (current.source === 'device') native.cancelDeviceAudio();
        else if (native) native.stopMic(true);
        complete(current);
      }
    },
  };
}
