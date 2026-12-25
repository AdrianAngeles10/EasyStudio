/* Looks at a staff and says which symbols are on it and where. A small neural network does the looking. It was trained for
   this app on pages of made-up music, and it runs on this computer like everything else. */
import { loadScript } from '../load-script.js';
import { softmax } from './numbers.js';

/* what the network can see, in the order of its answers. c clefs, k signs of the key, a signs in front of a note,
   rs, re and rb repeats that start, end or do both */
const KINDS = ['note', 'rest', 'cG', 'cG8', 'cF', 'cC', 'ks', 'kf', 'kn', 'as', 'af', 'an', 'ax', 'aff', 'bar', 'rs', 're', 'rb', 'time']; // prettier-ignore
const TIMES = ['2/4', '3/4', '4/4', 'C', 'cut', '6/8', '3/8', '9/8', '12/8', '2/2', '5/4', '3/2', '6/4', 'other'];
/* the details it gives about each symbol: how many answers there are for each question */
const DETAILS = { lengths: 7, dots: 3, tuplet: 3, tie: 2, time: 14 };
const DETAIL_COUNT = 29;
const CELL = 2; // pixels of the strip for each place in the answer
const SURE = 0.4; // how sure it has to be that something is there

const sigmoid = (v) => 1 / (1 + Math.exp(-v));
const logit = (p) => Math.log(p / (1 - p));

/* symbols that can't both be in one place, and how far apart they have to be */
const RIVALS = [
  { is: (kind) => kind[0] === 'k' || kind[0] === 'a', x: 7, y: 6 },
  { is: (kind) => kind[0] === 'c', x: 14, y: 40 },
  { is: (kind) => ['bar', 'rs', 're', 'rb'].includes(kind), x: 8, y: 40 },
  { is: (kind) => kind === 'time', x: 20, y: 60 },
  { is: (kind) => kind === 'rest', x: 7, y: 12 },
  { is: (kind) => kind === 'note', x: 5, y: 3 },
];

/**
 * Turns the network's answer into symbols.
 * @param heat     how much each place looks like each kind of symbol: rows, then columns, then kinds
 * @param offsets  where inside its place the symbol is
 * @param details  the answers to the questions in DETAILS
 */
export function readAnswer({ heat, offsets, details, rows, columns }) {
  const kinds = KINDS.length;
  const least = logit(SURE);
  const found = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++)
      for (let k = 0; k < kinds; k++) {
        const here = heat[(r * columns + c) * kinds + k];
        if (here < least) continue;
        let isPeak = true;
        for (let dr = -1; dr <= 1 && isPeak; dr++)
          for (let dc = -1; dc <= 1; dc++) {
            const y = r + dr;
            const x = c + dc;
            if (y < 0 || x < 0 || y >= rows || x >= columns) continue;
            const other = heat[(y * columns + x) * kinds + k];
            if (other > here || (other === here && dr * 3 + dc < 0)) isPeak = false;
          }
        if (!isPeak) continue;
        const i = r * columns + c;
        found.push({
          kind: KINDS[k],
          x: (c + sigmoid(offsets[i * 2])) * CELL,
          y: (r + sigmoid(offsets[i * 2 + 1])) * CELL,
          sure: sigmoid(here),
          i,
        });
      }
  found.sort((a, b) => b.sure - a.sure);
  const kept = [];
  for (const symbol of found) {
    const rival = RIVALS.find(({ is }) => is(symbol.kind));
    if (kept.some((o) => rival.is(o.kind) && Math.abs(o.x - symbol.x) < rival.x && Math.abs(o.y - symbol.y) < rival.y))
      continue;
    kept.push(symbol);
  }
  return kept.map(({ i, ...symbol }) => {
    let at = i * DETAIL_COUNT;
    const answers = {};
    for (const [question, count] of Object.entries(DETAILS)) {
      answers[question] = softmax([...details.slice(at, at + count)]);
      at += count;
    }
    if (symbol.kind === 'time') return { ...symbol, time: TIMES[answers.time.indexOf(Math.max(...answers.time))] };
    if (symbol.kind !== 'note' && symbol.kind !== 'rest') return symbol;
    return {
      ...symbol,
      lengths: answers.lengths,
      dots: answers.dots,
      tuplet: answers.tuplet,
      tie: answers.tie[1] > 0.5,
    };
  });
}

/* ---- the network ---- */

let networkPromise;

/* the numbers are stored as whole steps between -127 and 127, with the size of a step for every filter */
function unpack(tf, { layers, data }) {
  const text = atob(data);
  const bytes = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  const out = {};
  for (const [name, shape, options] of layers) {
    const filters = shape[3];
    const read = () => Float32Array.from({ length: filters }, () => view.getFloat32((at += 4) - 4, true));
    const steps = read();
    const bias = read();
    const size = shape.reduce((a, b) => a * b, 1);
    const values = new Float32Array(size);
    for (let i = 0; i < size; i++) values[i] = view.getInt8(at++) * steps[i % filters];
    out[name] = { filter: tf.tensor4d(values, shape), bias: tf.tensor1d(bias), ...options };
  }
  return out;
}

function loadNetwork() {
  return (networkPromise ||= (async () => {
    await loadScript('vendor/tf.min.js');
    const { tf } = window;
    await tf.ready();
    return { tf, layers: unpack(tf, (await import('./network.js')).default) };
  })().catch((error) => {
    networkPromise = null;
    throw error;
  }));
}

/* zooms out in four steps to see how things belong together, then back in to see where they are */
function look({ tf, layers }, strip) {
  const apply = (x, name) => {
    const { filter, bias, stride = 1, spread = 1, isLast } = layers[name];
    const pad = Math.floor(filter.shape[0] / 2) * spread;
    const y = tf.add(tf.conv2d(x, filter, stride, pad, 'NHWC', spread, 'floor'), bias);
    return isLast ? y : tf.relu(y);
  };
  const run = (x, ...names) => names.reduce(apply, x);
  const bigger = (x) => tf.image.resizeNearestNeighbor(x, [x.shape[1] * 2, x.shape[2] * 2]);
  const a = run(strip, 's1');
  const b = run(a, 's2.0', 's2.1');
  const c = run(b, 's3.0', 's3.1', 's3.2');
  const d = run(c, 's4.0', 's4.1', 's4.2', 's4.3');
  const c2 = run(tf.add(bigger(run(d, 'u3')), c), 'f3');
  const b2 = run(tf.add(bigger(run(c2, 'u2')), b), 'f2', 'g2');
  const a2 = run(tf.add(bigger(run(b2, 'u1')), run(a, 'k1')), 'f1', 'g1');
  return [run(a2, 'hm'), run(a2, 'of'), run(tf.concat([bigger(b2), a2], 3), 'at')];
}

/**
 * @param strips      pictures of single staves, from findStaves()
 * @param onProgress  gets 0 to 1
 * @param stopped     asked now and then whether to give up
 * @returns the symbols on each strip, or null when it was stopped
 */
export async function spotSymbols(strips, onProgress, stopped) {
  const network = await loadNetwork();
  const { tf } = network;
  /* the same size for all of them, because getting ready for a new size takes longer than the looking */
  const width = Math.max(...strips.map((strip) => strip.width));
  const { height } = strips[0];
  const out = [];
  for (const strip of strips) {
    if (stopped()) return null;
    const answers = tf.tidy(() => {
      const picture = tf.tensor4d(strip.data, [1, height, strip.width, 1]);
      return look(network, strip.width < width ? tf.pad(picture, [[0, 0], [0, 0], [0, width - strip.width], [0, 0]]) : picture); // prettier-ignore
    });
    const [heat, offsets, details] = await Promise.all(answers.map((t) => t.data()));
    answers.forEach((t) => t.dispose());
    out.push(readAnswer({ heat, offsets, details, rows: height / CELL, columns: width / CELL }));
    onProgress(out.length / strips.length);
    await new Promise((resolve) => setTimeout(resolve));
  }
  return out;
}
