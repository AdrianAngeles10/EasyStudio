/* The second thread that in-background.js starts. It has no page, so it only gets sound and only gives back numbers. */
import { useScriptLoader } from '../load-script.js';
import { listen } from './analyse-sound.js';
import { separateDrums } from './separation.js';
import { loadTrees } from './trees.js';

/* the files in vendor/ put what they have to offer on window */
globalThis.window ??= globalThis;

async function run({ name, base, ...job }) {
  useScriptLoader(async (url) => {
    const address = new URL(url, base).href;
    try {
      importScripts(address);
    } catch {
      await import(address); // what a worker that is a module has instead
    }
  });
  const tell = (...progress) => postMessage({ progress });
  const never = () => false; // this thread is simply ended when someone presses Cancel
  if (name === 'separate') return separateDrums(job.x, job.rate, ...job.settings, tell, never);
  /* without the graphics card the model is many times slower, so then the page had better run it */
  if (job.pageHasGraphics && !new OffscreenCanvas(1, 1).getContext('webgl2')) throw new Error('no graphics card here');
  if (!job.hum) await loadTrees();
  return listen(job, job.hum, tell, never);
}

addEventListener('message', async ({ data }) => {
  try {
    postMessage({ done: await run(data) });
  } catch (error) {
    postMessage({ failed: String(error) });
  }
});
