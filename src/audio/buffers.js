export async function toMono(buf, sr) {
  const o = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr),
    s = o.createBufferSource();
  s.buffer = buf;
  s.connect(o.destination);
  s.start();
  return (await o.startRendering()).getChannelData(0);
}

/* a copy of the part between two times in seconds */
export function trimBuffer(buffer, from, to) {
  if (from <= 0 && to >= buffer.duration - 0.01) return buffer;
  const { numberOfChannels, sampleRate } = buffer;
  const start = Math.floor(from * sampleRate);
  const length = Math.floor((to - from) * sampleRate);
  const part = new AudioBuffer({ numberOfChannels, length, sampleRate });
  for (let c = 0; c < numberOfChannels; c++)
    part.copyToChannel(buffer.getChannelData(c).subarray(start, start + length), c);
  return part;
}
