import { loadScript } from '../load-script.js';
import { MODEL_HOP, MODEL_RATE, PADDING, STEP, WINDOW, nextTask } from './constants.js';

const MODEL_FILES = ['vendor/tf.min.js', 'vendor/pitch-model.js'];
let modelPromise;

function loadModel() {
  return (modelPromise ||= (async () => {
    for (const file of MODEL_FILES) await loadScript(file);
    const { tf, PITCH_MODEL, PITCH_WEIGHTS } = window;
    const s = atob(PITCH_WEIGHTS),
      u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    await tf.ready();
    return tf.loadGraphModel(tf.io.fromMemory({ ...PITCH_MODEL, weightData: u.buffer }));
  })().catch((e) => {
    modelPromise = null;
    throw e;
  }));
}

/* mono 22050 Hz -> how strongly each of 88 keys sounds / starts in each frame */
export async function detectPitches(x, onProgress, stopped) {
  const model = await loadModel(),
    n = Math.max(1, Math.ceil((x.length + PADDING) / STEP));
  const { tf } = window;
  const F = [],
    O = [],
    T = [];
  for (let w = 0; w < n; w++) {
    if (stopped()) return null;
    const seg = new Float32Array(WINDOW),
      from = w * STEP - PADDING;
    for (let i = Math.max(0, -from); i < WINDOW && from + i < x.length; i++) seg[i] = x[from + i];
    const inp = tf.tensor3d(seg, [1, WINDOW, 1]);
    const out = model.execute(inp, ['Identity_1', 'Identity_2']);
    const [f, o] = await Promise.all(out.map((t) => t.data()));
    inp.dispose();
    out.forEach((t) => t.dispose());
    /* each window covers slightly more than one step, so stop where the next one takes over */
    for (let j = 15; j < 157; j++) {
      const at = from + j * MODEL_HOP;
      if (j > 15 && at >= from + STEP + 15 * MODEL_HOP) break;
      if (at >= x.length) break;
      F.push(f.slice(j * 88, j * 88 + 88));
      O.push(o.slice(j * 88, j * 88 + 88));
      T.push(Math.max(0, at / MODEL_RATE));
    }
    onProgress((w + 1) / n);
    await nextTask();
  }
  return { F, O, T };
}
