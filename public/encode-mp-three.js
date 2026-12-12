function makePcm(channels, offset, count) {
  return channels.map((channel) => {
    const pcm = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      const value = Math.max(-1, Math.min(1, channel[offset + i]));
      pcm[i] = Math.round(value * (value < 0 ? 32768 : 32767));
    }
    return pcm;
  });
}

export async function encodeMp3(channels, rate, kbps, progress = () => {}, cancelled = () => false) {
  const embedded = globalThis.SajoPortable?.mp3Url;
  const { Mp3Encoder } = embedded ? await import(embedded) : await import('./lame-encoder.js');
  const encoder = new Mp3Encoder(channels.length, rate, kbps);
  const parts = [];
  const frames = channels[0].length;
  for (let offset = 0; offset < frames; offset += 1152) {
    const [left, right] = makePcm(channels, offset, Math.min(1152, frames - offset));
    const data = right ? encoder.encodeBuffer(left, right) : encoder.encodeBuffer(left);
    if (data.length) parts.push(data);
    if (offset % (1152 * 32) === 0) {
      if (cancelled()) return null;
      progress(offset / frames);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  const end = encoder.flush();
  if (end.length) parts.push(end);
  return new Blob(parts, { type: 'audio/mpeg' });
}
