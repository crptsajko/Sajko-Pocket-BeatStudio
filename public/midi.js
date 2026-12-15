// Channel messages can be split across native callbacks or use running status.
export function midiDecoder(accept) {
  let status = 0;
  let pending = [];
  return (bytes, timestamp) => {
    for (const byte of bytes) {
      if (byte >= 0xf8) { accept(byte, 0, 0, timestamp); continue; }
      if (byte & 0x80) {
        status = byte < 0xf0 ? byte : 0;
        pending = [];
        continue;
      }
      if (!status) continue;
      pending.push(byte);
      if (pending.length === ((status & 0xe0) === 0xc0 ? 1 : 2)) {
        accept(status, pending[0], pending[1] ?? 0, timestamp);
        pending = [];
      }
    }
  };
}

export function makeMidiClock() {
  const intervals = [];
  let last;
  return (timestamp) => {
    const gap = timestamp - last;
    last = timestamp;
    if (!(gap > 6 && gap < 80)) { intervals.length = 0; return; }
    intervals.push(gap);
    if (intervals.length < 24) return;
    const window = intervals.splice(0);
    const average = window.reduce((sum, n) => sum + n, 0) / window.length;
    const bpm = Math.round(60000 / (24 * average));
    if (bpm >= 40 && bpm <= 240) return bpm;
  };
}

export function connectMidi({ $, onPad, onKey, onControl, onTempo }) {
  const $status = $('midi-status');
  const device = $('midi-device');
  const mode = $('midi-mode');
  const clock = $('midi-clock');
  const learn = $('midi-learn');
  const native = globalThis.SajoMidi;
  const held = new Map();
  let clockBpm = makeMidiClock();
  let access;
  let selectedPort;
  let learning = false;
  let map = {};
  try {
    const saved = JSON.parse(localStorage.getItem('sajo-midi') || '{}');
    if (saved.mode === 'keys') mode.value = 'keys';
    if (saved.clock === 'follow') clock.value = 'follow';
    if (saved.map && typeof saved.map === 'object') Object.assign(map, Object.fromEntries(
      Object.entries(saved.map).filter(([key, value]) => /^\d{1,2}:\d{1,3}$/.test(key) &&
        [...$('midi-learn-target').options].some((option) => option.value === value))));
  } catch { /* defaults */ }
  function save() {
    try { localStorage.setItem('sajo-midi', JSON.stringify({ mode: mode.value, clock: clock.value, map })); } catch { /* session only */ }
  }
  function release() {
    for (const end of held.values()) end?.();
    held.clear();
    clockBpm = makeMidiClock();
  }
  function arm(value) {
    learning = value;
    learn.setAttribute('aria-pressed', String(value));
    learn.textContent = value ? 'Cancel learn' : 'MIDI Learn';
  }
  let connected = false;
  function receive(status, a, b, time) {
    if (document.hidden) return;
    if (status === 0xf8 && clock.value === 'follow') {
      const bpm = clockBpm(time);
      if (bpm !== undefined) onTempo(bpm);
      return;
    }
    const channel = status & 15;
    const type = status & 0xf0;
    const key = channel + ':' + a;
    if (type === 0xb0) {
      if (a === 120 || a === 123) { release(); return; }
      if (learning) {
        const target = $('midi-learn-target').value;
        map[key] = target;
        arm(false);
        save();
        $status.textContent = 'Mapped channel ' + (channel + 1) + ' · CC ' + a + ' to ' + target + '.';
      } else if (map[key]) onControl(map[key], b / 127);
    } else if (type === 0x80 || (type === 0x90 && !b)) {
      held.get(key)?.();
      held.delete(key);
    } else if (type === 0x90) {
      if (document.querySelector('dialog[open]')) return;
      held.get(key)?.();
      held.delete(key);
      const velocity = Math.max(1, Math.round(b * 100 / 127));
      const end = mode.value === 'keys' ? onKey(a, velocity) : a >= 36 && a <= 51 ? onPad(a - 36, velocity) : null;
      if (end) held.set(key, end);
    }
  }
  let decode = midiDecoder(receive);
  function disconnectPort() {
    release();
    if (selectedPort) selectedPort.onmidimessage = null;
    selectedPort = undefined;
    decode = midiDecoder(receive);
  }
  function changePort() {
    disconnectPort();
    if (native) native.select(device.value);
    else {
      selectedPort = access?.inputs.get(device.value);
      if (selectedPort) selectedPort.onmidimessage = (event) => decode(event.data, event.timeStamp);
    }
  }
  function list(ports, bluetooth = []) {
    const previous = device.value;
    const devices = [...ports, ...bluetooth];
    device.replaceChildren(new Option('Choose input', ''), ...devices.map(({ id, name }) => new Option(name, id)));
    device.value = devices.some(({ id }) => id === previous) ? previous : '';
    $('midi-device-field').hidden = false;
    if (device.value !== previous) changePort();
  }
  function webPorts() {
    const ports = [...access.inputs.values()].filter((port) => port.state === 'connected');
    list(ports.map(({ id, name }) => ({ id, name: name || 'MIDI input' })));
    if (!ports.length) $status.textContent = 'No MIDI inputs connected.';
    else if (!device.value) { device.value = ports[0].id; changePort(); $status.textContent = 'MIDI connected.'; }
  }
  $('midi-controls').hidden = false;
  $('midi-bluetooth').hidden = !native;
  if (native) {
    globalThis.sajoMidiBytes = (bytes, timestamp) => {
      if (connected) decode(bytes, timestamp);
    };
    globalThis.sajoMidiDevices = (ports, bluetooth, message) => {
      if (!connected) return;
      list(ports, bluetooth);
      if (message) $status.textContent = message;
    };
    globalThis.sajoMidiLost = disconnectPort;
    $('midi-bluetooth').addEventListener('click', () => { connected = true; native.scan(); });
  }
  $('midi-connect').addEventListener('click', async () => {
    try {
      if (native) { connected = true; native.list(); return; }
      if (!navigator.requestMIDIAccess) throw new Error('MIDI is unavailable in this browser. Try the Android app or a browser that supports Web MIDI.');
      access ??= await navigator.requestMIDIAccess({ sysex: false });
      access.onstatechange = webPorts;
      webPorts();
    } catch (error) { $status.textContent = error.message || 'MIDI access was denied.'; }
  });
  device.addEventListener('change', changePort);
  learn.addEventListener('click', () => {
    arm(!learning);
    $status.textContent = learning ? 'Move a knob on your controller.' : 'Learn cancelled.';
  });
  $('midi-reset').addEventListener('click', () => { map = {}; save(); arm(false); $status.textContent = 'MIDI mapping cleared.'; });
  mode.addEventListener('change', () => { release(); save(); });
  clock.addEventListener('change', () => { clockBpm = makeMidiClock(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
}
