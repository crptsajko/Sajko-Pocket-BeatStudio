const RIFF = 0x52494646;
const WAVE = 0x57415645;
const FORMAT = 0x666d7420;
const DATA = 0x64617461;

// Read the ordinary PCM16 WAV produced by Android without depending on a WebView codec.
export function readPcm16(bytes) {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes);
  if (view.getUint32(0) !== RIFF || view.getUint32(8) !== WAVE) return null;
  let format;
  let audio;
  for (let at = 12; at + 8 <= view.byteLength;) {
    const id = view.getUint32(at);
    const size = view.getUint32(at + 4, true);
    const start = at + 8;
    if (size > view.byteLength - start) return null;
    if (id === FORMAT && size >= 16) {
      const encoding = view.getUint16(start, true);
      const channels = view.getUint16(start + 2, true);
      const rate = view.getUint32(start + 4, true);
      if (encoding !== 1 || channels < 1 || channels > 2 || rate < 8000 || rate > 192000 ||
        view.getUint16(start + 12, true) !== channels * 2 || view.getUint16(start + 14, true) !== 16) return null;
      format = { channels, rate };
    } else if (id === DATA) {
      audio = { start, size };
    }
    if (format && audio) break;
    at = start + size + (size % 2);
  }
  if (!format || !audio) return null;
  const frames = Math.floor(audio.size / (format.channels * 2));
  if (!frames) return null;
  if (frames / format.rate > 60) throw new Error('Choose a sample up to 60 seconds long.');
  const channels = Array.from({ length: format.channels }, () => new Float32Array(frames));
  for (let i = 0, offset = audio.start; i < frames; i++) {
    for (const samples of channels) {
      samples[i] = view.getInt16(offset, true) / 32768;
      offset += 2;
    }
  }
  return { channels, rate: format.rate };
}
