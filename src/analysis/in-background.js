/* Runs the slow listening steps in a worker: a second thread, so that the page keeps moving. Where a browser can't do
   that, the same steps run on the page itself. */
import { toMono } from '../audio/buffers.js';
import { Cancelled, listen } from './analyse-sound.js';
import { MODEL_RATE } from './constants.js';
import { separateDrums } from './separation.js';
import { loadTrees } from './trees.js';

const FULL_RATE = 44100;
const LOOK_AGAIN = 100; // milliseconds between looks at whether someone pressed Cancel

let worker = null;
let isBusy = false;
let isMissing = false; // true once a worker turned out not to work here

const stop = () => {
  worker?.terminate();
  worker = null;
};

let graphics = null; // can the page use the graphics card? Asked once, because asking waits for whatever it is doing
const testGraphics = () => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // browsers allow only a few at a time
    return !!gl;
  } catch {
    return false;
  }
};

/* answers { done } or, when a worker can't do it here, null */
function ask(job, { tell, stopped }) {
  return new Promise((resolve, reject) => {
    isBusy = true;
    const finish = (settle, value) => {
      clearInterval(timer);
      isBusy = false;
      settle(value);
    };
    const timer = setInterval(() => {
      if (!stopped()) return;
      stop();
      finish(reject, new Cancelled());
    }, LOOK_AGAIN);
    const giveUp = () => {
      stop();
      isMissing = true;
      finish(resolve, null);
    };
    try {
      worker ??= new Worker('src/analysis/worker.js', { type: 'module' });
      worker.onerror = (e) => {
        e.preventDefault();
        giveUp();
      };
      worker.onmessage = ({ data }) => {
        if (data.progress) return tell(...data.progress);
        if (data.failed) console.warn('The worker stopped, so this runs on the page: ' + data.failed);
        if (data.failed) giveUp();
        else finish(resolve, { done: data.done });
      };
      worker.postMessage({ ...job, base: document.baseURI });
    } catch {
      giveUp();
    }
  });
}

const canAsk = () => !isMissing && !isBusy && typeof Worker !== 'undefined';

/* tell(message, 0..1) reports progress; stopped() is asked now and then whether to give up */
export async function analyseSound(buffer, hum, tell, stopped) {
  const full = await toMono(buffer, FULL_RATE);
  const half = await toMono(buffer, MODEL_RATE);
  const trees = hum ? null : loadTrees(); // writing the notes down later needs them on the page too
  let answer = null;
  if (canAsk()) {
    graphics ??= testGraphics();
    answer = await ask({ name: 'listen', full, half, hum, pageHasGraphics: graphics }, { tell, stopped });
  }
  await trees;
  return answer ? answer.done : listen({ full, half }, hum, tell, stopped);
}

/* the same as separateDrums(), for playing just the drums or everything but the drums */
export async function separateInBackground(x, rate, settings, tell) {
  const stopped = () => false;
  const answer = canAsk() && (await ask({ name: 'separate', x, rate, settings }, { tell, stopped }));
  return answer ? answer.done : separateDrums(x, rate, ...settings, tell, stopped);
}
