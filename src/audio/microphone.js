/* Records the microphone as plain samples, so that it is known exactly when each one was heard. */
const BLOCK = 2048;

/* the browser's voice cleaning is made for phone calls and wipes out humming, so it stays off */
const PLAIN = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

export const canRecord = () => !!navigator.mediaDevices?.getUserMedia;

/**
 * Asks for the microphone. Throws what getUserMedia throws when it is refused or missing.
 * @param context  the audio context whose clock the recording is timed by
 */
export async function openMicrophone(context) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: PLAIN });
  let clock = context;
  let input;
  try {
    input = clock.createMediaStreamSource(stream);
  } catch {
    /* Firefox wants the context to run at the microphone's own rate */
    clock = new AudioContext();
    input = clock.createMediaStreamSource(stream);
  }
  const ahead = context.currentTime - clock.currentTime;
  const listener = clock.createScriptProcessor(BLOCK, 1, 1);
  const silent = clock.createGain();
  silent.gain.value = 0;
  let blocks = [];
  let start = null;
  let level = 0;
  listener.onaudioprocess = ({ inputBuffer }) => {
    const block = inputBuffer.getChannelData(0).slice();
    start ??= clock.currentTime + ahead - inputBuffer.duration;
    blocks.push(block);
    level = Math.sqrt(block.reduce((sum, v) => sum + v * v, 0) / BLOCK);
  };
  input.connect(listener).connect(silent).connect(clock.destination);
  return {
    level: () => level,
    /* stops, and returns { samples, rate, start }, with start on the clock of the context */
    stop() {
      listener.onaudioprocess = null;
      input.disconnect();
      listener.disconnect();
      for (const track of stream.getTracks()) track.stop();
      const samples = new Float32Array(blocks.length * BLOCK);
      blocks.forEach((block, i) => samples.set(block, i * BLOCK));
      blocks = [];
      const rate = clock.sampleRate;
      if (clock !== context) clock.close();
      return { samples, rate, start };
    },
  };
}
