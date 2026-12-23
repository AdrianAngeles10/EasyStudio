export const SAMPLE_RATE = 44100;
export const quiet = () => {};
export const never = () => false;

/* eight seconds of a steady click, with a held tone underneath */
export function clicks(bpm) {
  const x = new Float32Array(SAMPLE_RATE * 8);
  let seed = 1;
  for (let i = 0; i < x.length; i++) x[i] = 0.1 * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE);
  for (let t = 0; t < 8; t += 60 / bpm) {
    const at = Math.round(t * SAMPLE_RATE);
    for (let i = 0; i < 2000 && at + i < x.length; i++) {
      seed = (seed * 16807) % 2147483647;
      x[at + i] += (seed / 1073741824 - 1) * 0.7 * Math.exp(-i / 400);
    }
  }
  return x;
}

/* what the pitch model would say about a tune: [[pitch, start frame, end frame], ...] */
export function fakePitches(tune, frames) {
  const table = () => Array.from({ length: frames }, () => new Float32Array(88));
  const F = table();
  const O = table();
  for (const [pitch, from, to] of tune) {
    for (let i = from; i < to; i++) F[i][pitch - 21] = 0.9;
    O[from][pitch - 21] = 0.95;
  }
  return { F, O, T: F.map((_, i) => (i * 256) / 22050) };
}
