/* Finds the staves (groups of five lines) in a picture of sheet music and cuts each one out as a straight strip of a
   standard size. Photos are never quite flat, so every line is followed from left to right instead of being taken for a
   straight one. */
import { median } from './numbers.js';

export const SPACE = 8; // pixels between two staff lines in a strip
export const STRIP_HEIGHT = 144;
const WORK_SPACE = 10; // and in the resized page the staves are looked for in
const SMALLEST_SPACE = 5; // below this the notes are only smudges
const MOST_PIXELS = 12e6;
const CLEAR = 0.16; // how much darker than the paper next to it a line has to be

/* a picture as numbers: { width, height, data }, one value per pixel. 0 is paper and 1 is ink */
const plane = (width, height) => ({ width, height, data: new Float32Array(width * height) });

/* averages the pixels that land on each new one, or blends between them when it gets bigger */
function resize(image, scale) {
  const out = plane(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
  const kx = image.width / out.width;
  const ky = image.height / out.height;
  const half = plane(out.width, image.height);
  const line = (from, to, count, k, length, step, jump) => {
    for (let i = 0; i < count; i++) {
      const middle = (i + 0.5) * k - 0.5;
      const reach = Math.max(1, k);
      const a = Math.max(0, Math.ceil(middle - reach));
      const b = Math.min(length - 1, Math.floor(middle + reach));
      let total = 0;
      let sum = 0;
      for (let j = a; j <= b; j++) {
        const share = 1 - Math.abs(j - middle) / reach;
        if (share <= 0) continue;
        total += share;
        sum += share * from[jump.a + j * step.a];
      }
      to[jump.b + i * step.b] = total ? sum / total : 0;
    }
  };
  for (let y = 0; y < image.height; y++)
    line(image.data, half.data, out.width, kx, image.width, { a: 1, b: 1 }, { a: y * image.width, b: y * out.width });
  for (let x = 0; x < out.width; x++)
    line(half.data, out.data, out.height, ky, image.height, { a: out.width, b: out.width }, { a: x, b: x });
  return out;
}

const share = (sorted, part) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];

/* turns the colors of a canvas into ink. Shadows and yellow paper are evened out by comparing each spot with how bright
   the paper around it is */
export function inkFromPixels({ width, height, data }) {
  const gray = plane(width, height);
  for (let i = 0; i < gray.data.length; i++)
    gray.data[i] = (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]) / 255;
  const page = width * height > MOST_PIXELS ? resize(gray, Math.sqrt(MOST_PIXELS / (width * height))) : gray;
  const some = page.data.filter((_, i) => i % 97 === 0).sort();
  /* white notes on a dark screen */
  if (share(some, 0.5) < 0.35) for (let i = 0; i < page.data.length; i++) page.data[i] = 1 - page.data[i];

  const size = Math.max(16, Math.round(Math.min(page.width, page.height) / 24));
  const columns = Math.ceil(page.width / size);
  const rows = Math.ceil(page.height / size);
  const paper = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) {
      const seen = [];
      for (let y = r * size; y < Math.min(page.height, (r + 1) * size); y += 2)
        for (let x = c * size; x < Math.min(page.width, (c + 1) * size); x += 2)
          seen.push(page.data[y * page.width + x]);
      seen.sort((a, b) => a - b);
      paper[r * columns + c] = Math.max(0.05, share(seen, 0.85));
    }
  const paperAt = (x, y) => {
    const u = Math.min(columns - 1, Math.max(0, x / size - 0.5));
    const v = Math.min(rows - 1, Math.max(0, y / size - 0.5));
    const c = Math.min(columns - 1, Math.floor(u));
    const r = Math.min(rows - 1, Math.floor(v));
    const right = Math.min(columns - 1, c + 1);
    const below = Math.min(rows - 1, r + 1);
    const top = paper[r * columns + c] * (1 - u + c) + paper[r * columns + right] * (u - c);
    const bottom = paper[below * columns + c] * (1 - u + c) + paper[below * columns + right] * (u - c);
    return top * (1 - v + r) + bottom * (v - r);
  };
  const ink = plane(page.width, page.height);
  for (let y = 0; y < page.height; y++)
    for (let x = 0; x < page.width; x++) {
      const i = y * page.width + x;
      ink.data[i] = Math.max(0, 1 - page.data[i] / paperAt(x, y));
    }
  /* the darkest ink counts as fully black */
  const dark = [];
  for (let i = 0; i < ink.data.length; i += 7) if (ink.data[i] > 0.2) dark.push(ink.data[i]);
  dark.sort((a, b) => a - b);
  const black = dark.length ? Math.max(0.3, share(dark, 0.8)) : 1;
  for (let i = 0; i < ink.data.length; i++) ink.data[i] = Math.min(1, ink.data[i] / black);
  return ink;
}

/* what the distance between staff lines could be: the most common distance from one dark spot to the next one below it,
   or a half or a third of that, because faint lines can be missed */
function guessSpaces(ink) {
  const counts = new Float32Array(400);
  const { width, height, data } = ink;
  for (let x = 0; x < width; x += 3) {
    /* goes up and down with the ink. Only a clear rise and fall is a line, so that grain in a photo doesn't count */
    let before = -1;
    let top = 0;
    let topAt = 0;
    let low = 0;
    let isRising = false;
    for (let y = 0; y < height; y++) {
      const here = data[y * width + x];
      if (isRising) {
        if (here > top) [top, topAt] = [here, y];
        else if (here < top - CLEAR) {
          if (before >= 0 && topAt - before < counts.length) counts[topAt - before]++;
          before = topAt;
          low = here;
          isRising = false;
        }
      } else if (here < low) low = here;
      else if (here > low + CLEAR) {
        [top, topAt] = [here, y];
        isRising = true;
      }
    }
  }
  const around = (gap) => counts[gap - 1] * 0.7 + counts[gap] + counts[gap + 1] * 0.7;
  let best = 0;
  for (let gap = 4; gap < counts.length - 1; gap++) if (!best || around(gap) > around(best)) best = gap;
  if (!around(best)) return [];
  const exactly = (gap) => {
    const near = [gap - 1, gap, gap + 1];
    return near.reduce((sum, g) => sum + g * counts[g], 0) / near.reduce((sum, g) => sum + counts[g], 0);
  };
  return [1, 2, 3]
    .map((parts) => Math.round(best / parts))
    .filter((gap) => gap >= SMALLEST_SPACE && around(gap) > around(best) * 0.1)
    .map(exactly);
}

const STEP = 5; // pixels between two looks along a line
const SPREADS = [0.88, 0.94, 1, 1.06, 1.12]; // how much the size may differ across a photo

/* how much every spot looks like the middle of a thin level line */
function thinLines(page) {
  const { width, height, data } = page;
  const out = plane(width, height);
  const away = 4;
  for (let y = away; y < height - away; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const here = Math.max(data[i], (data[i] + data[i + width]) * 0.6, (data[i] + data[i - width]) * 0.6);
      const around = Math.max(data[i - away * width], data[i + away * width]);
      out.data[i] = Math.max(0, Math.min(1, here) - around);
    }
  /* a line goes on to the left and right */
  const smooth = plane(width, height);
  const reach = 7;
  for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = -reach; x < width; x++) {
      if (x + reach < width) sum += out.data[y * width + x + reach];
      if (x - reach - 1 >= 0) sum -= out.data[y * width + x - reach - 1];
      if (x >= 0) smooth.data[y * width + x] = sum / (2 * reach + 1);
    }
  }
  /* thin lines are faint in some pictures, so measure them against each other */
  const peaks = [];
  for (let y = 1; y < height - 1; y++)
    for (let x = 0; x < width; x += 9) {
      const i = y * width + x;
      const here = smooth.data[i];
      if (here > 0.05 && here >= smooth.data[i - width] && here > smooth.data[i + width]) peaks.push(here);
    }
  const typical = Math.max(0.08, median(peaks) ?? 1);
  for (let i = 0; i < smooth.data.length; i++) smooth.data[i] = Math.min(1, smooth.data[i] / typical);
  return smooth;
}

/* how well five lines fit at a height. The worst line counts double, so four lines and a gap don't pass. A sixth line
   means that this is one line too high or too low */
function fiveLines(lines, x, middle, space) {
  const at = (k) => {
    const row = Math.floor(middle + k * space);
    if (row < 0 || row + 1 >= lines.height) return 0;
    const i = row * lines.width + x;
    return Math.max(lines.data[i], lines.data[i + lines.width]);
  };
  let sum = 0;
  let worst = 1;
  for (let k = -2; k <= 2; k++) {
    const here = at(k);
    sum += here;
    worst = Math.min(worst, here);
  }
  return (sum + 2 * worst) / 7 - 0.2 * Math.max(at(-3), at(3));
}

/* the best height and size near a guess */
function settle(lines, x, middle, space, reach) {
  let best = { score: 0, middle, space };
  for (let dy = -reach; dy <= reach; dy += 0.5)
    for (const k of [0.97, 1, 1.03]) {
      const score = fiveLines(lines, x, middle + dy, space * k) - 0.03 * Math.abs(dy) - 0.02 * (k !== 1);
      if (score > best.score) best = { score, middle: middle + dy, space: space * k };
    }
  return best;
}

/* follows a staff from one place to both sides until its lines end */
function follow(lines, seed) {
  const points = [seed];
  for (const direction of [1, -1]) {
    let slope = 0;
    let last = seed;
    let missed = 0;
    const found = [];
    for (let x = seed.x + direction * STEP; x >= 0 && x < lines.width && missed < 12; x += direction * STEP) {
      const steps = (Math.abs(x - last.x) / STEP) * direction;
      const next = settle(lines, x, last.middle + slope * steps, last.space, 1.5);
      if (next.score < 0.3) {
        missed++;
        continue;
      }
      const isTrue = next.score > 0.45;
      const moved = (next.middle - last.middle) / steps;
      slope = slope * 0.8 + Math.max(-1.2, Math.min(1.2, moved)) * 0.2;
      if (isTrue) missed = 0;
      last = { x, middle: next.middle, space: last.space * 0.8 + next.space * 0.2, score: next.score };
      found.push(last);
    }
    while (found.length && found[found.length - 1].score < 0.45) found.pop();
    if (direction > 0) points.push(...found);
    else points.unshift(...found.reverse());
  }
  return points;
}

/* a gentle curve through the points, which pays less and less attention to the ones that stay far from it */
function gentleCurve(points) {
  const first = points[0].x;
  const half = (points[points.length - 1].x - first) / 2 || 1;
  const terms = (x) => {
    const t = (x - first) / half - 1;
    return [1, t, t * t, t ** 3];
  };
  let factors = [median(points.map((p) => p.middle)), 0, 0, 0];
  const at = (x) => terms(x).reduce((sum, term, i) => sum + term * factors[i], 0);
  for (let round = 0; round < 12; round++) {
    /* least squares, solved by elimination */
    const rows = Array.from({ length: 4 }, () => new Array(5).fill(0));
    const scale = Math.max(1, 12 / (round + 1));
    for (const p of points) {
      const weight = p.score / (1 + ((p.middle - at(p.x)) / scale) ** 2);
      const row = terms(p.x);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) rows[i][j] += weight * row[i] * row[j];
        rows[i][4] += weight * row[i] * p.middle;
      }
    }
    for (let i = 0; i < 4; i++) rows[i][i] += 1e-6 * points.length;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        if (i === j) continue;
        const k = rows[j][i] / rows[i][i];
        for (let c = i; c < 5; c++) rows[j][c] -= k * rows[i][c];
      }
    factors = rows.map((row, i) => row[4] / row[i]);
  }
  return at;
}

/* smooth height and size at every place along a staff */
function evenOut(all) {
  /* beams and ledger lines can pull a staff away from its place for a while */
  const curve = gentleCurve(all);
  const near = all.filter((p) => Math.abs(p.middle - curve(p.x)) < 3);
  const points = near.length > all.length * 0.4 ? near : all;
  /* a straight line through some points */
  const fit = (list, key) => {
    const mx = list.reduce((sum, p) => sum + p.x, 0) / list.length;
    const my = list.reduce((sum, p) => sum + p[key], 0) / list.length;
    let up = 0;
    let down = 1e-9;
    for (const p of list) {
      up += (p.x - mx) * (p[key] - my);
      down += (p.x - mx) ** 2;
    }
    return (v) => my + (up / down) * (v - mx);
  };
  /* the size changes slowly, so the whole staff has a say in it */
  const spaceAt = fit(points, 'space');
  const middleAt = (x) => {
    /* only the points nearby, ignoring the odd one out */
    let near = points.filter((p) => Math.abs(p.x - x) <= 45);
    if (near.length < 4) near = points;
    let line = fit(near, 'middle');
    const kept = near.filter((p) => Math.abs(p.middle - line(p.x)) < 1);
    if (kept.length > 3) line = fit(kept, 'middle');
    return line(x);
  };
  const first = points[0].x;
  const last = points[points.length - 1].x;
  const samples = [];
  for (let x = first; ; x = Math.min(last, x + 20)) {
    samples.push({ x, middle: middleAt(x), space: spaceAt(x) });
    if (x >= last) break;
  }
  return (x) => {
    const inside = Math.max(first, Math.min(last, x));
    const i = Math.min(samples.length - 2, Math.floor((inside - first) / 20));
    if (i < 0) return samples[0];
    const [a, b] = [samples[i], samples[i + 1]];
    const t = (inside - a.x) / (b.x - a.x || 1);
    const slope = (b.middle - a.middle) / (b.x - a.x || 1);
    return {
      middle: a.middle + (b.middle - a.middle) * t + (x - inside) * slope,
      space: a.space + (b.space - a.space) * t,
    };
  };
}

/* Corrects the size and height of a whole staff at once. Following it from place to place leaves a small error, and a few
   percent put a note high above the staff on the wrong step. The right size is where its five lines are blackest. In a
   photo one end can be bigger than the other, so both ends are measured */
function measure(lines, { from, to, at }) {
  const places = [];
  for (let x = Math.ceil(from); x <= to; x += 3) {
    const { middle } = at(x);
    places.push({ x: Math.min(lines.width - 1, x), middle, t: (x - from) / (to - from) });
  }
  const [left, right] = [at(from).space, at(to).space];
  /* how much to change: the height at both ends in pixels, and the size at both ends in percent */
  const best = { up: [0, 0], size: [0, 0] };
  const spaceAt = (t, { size }) => left * (1 + size[0] / 100) * (1 - t) + right * (1 + size[1] / 100) * t;
  const blackness = (change) => {
    let sum = 0;
    for (const { x, middle, t } of places) {
      const space = spaceAt(t, change);
      for (let line = -2; line <= 2; line++) {
        const y = middle + change.up[0] * (1 - t) + change.up[1] * t + line * space;
        const row = Math.floor(y);
        if (row < 0 || row + 1 >= lines.height) continue;
        const i = row * lines.width + x;
        sum += lines.data[i] * (row + 1 - y) + lines.data[i + lines.width] * (y - row);
      }
    }
    return sum;
  };
  let most = blackness(best);
  for (const [key, step, reach] of [
    ['up', 0.25, 6],
    ['size', 1, 8],
    ['up', 0.25, 4],
    ['size', 0.5, 6],
    ['up', 0.125, 4],
    ['size', 0.5, 4],
  ]) {
    const [a, b] = best[key];
    for (let i = -reach; i <= reach; i++)
      for (let k = -reach; k <= reach; k++) {
        const change = { ...best, [key]: [a + i * step, b + k * step] };
        const sum = blackness(change);
        if (sum > most) [most, best[key]] = [sum, change[key]];
      }
  }
  return (x) => {
    const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
    return { middle: at(x).middle + best.up[0] * (1 - t) + best.up[1] * t, space: spaceAt(t, best) };
  };
}

function traceStaves(page) {
  const lines = thinLines(page);
  const seeds = [];
  for (let c = 1; c < 24; c++) {
    const x = Math.round((page.width * c) / 24);
    for (let y = 2 * WORK_SPACE; y < page.height - 2 * WORK_SPACE; y++) {
      let best = 0;
      let size = 1;
      for (const k of SPREADS) {
        const score = fiveLines(lines, x, y, WORK_SPACE * k);
        if (score > best) [best, size] = [score, k];
      }
      if (best > 0.55) seeds.push({ x, middle: y, space: WORK_SPACE * size, score: best });
    }
  }
  seeds.sort((a, b) => b.score - a.score);
  const staves = [];
  for (const seed of seeds) {
    const isKnown = staves.some((s) => {
      if (seed.x < s.from - 30 || seed.x > s.to + 30) return false;
      const here = s.at(seed.x);
      return Math.abs(here.middle - seed.middle) < here.space * 3.5;
    });
    if (isKnown) continue;
    const points = follow(lines, seed);
    const from = points[0].x;
    const to = points[points.length - 1].x;
    if (to - from < WORK_SPACE * 8) continue;
    const clear = points.filter((p) => p.score > 0.6).length / ((to - from) / STEP + 1);
    if (clear < 0.6) continue;
    staves.push({ from, to, at: measure(lines, { from, to, at: evenOut(points) }) });
  }
  /* leftovers inside a staff that was found twice, or text that looked like lines */
  const longest = Math.max(0, ...staves.map((s) => s.to - s.from));
  const isLeftover = (s) =>
    staves.some((other) => {
      if (other.to - other.from <= s.to - s.from) return false;
      const x = (Math.max(s.from, other.from) + Math.min(s.to, other.to)) / 2;
      if (x < s.from || x > s.to) return false;
      return Math.abs(s.at(x).middle - other.at(x).middle) < 6 * other.at(x).space;
    });
  return staves
    .filter((s) => s.to - s.from > longest * 0.12 && !isLeftover(s))
    .sort((a, b) => a.at((a.from + a.to) / 2).middle - b.at((b.from + b.to) / 2).middle);
}

/* staves that are played together are joined by a line at the left. In a photo it can lean a little */
function isJoined(page, upper, lower) {
  if (Math.abs(upper.from - lower.from) > WORK_SPACE * 4) return false;
  const middle = (upper.from + lower.from) / 2;
  const reach = 2 * WORK_SPACE;
  for (let dx = -reach; dx <= reach; dx++)
    for (let lean = -8; lean <= 8; lean += 2) {
      const from = Math.round(middle + dx - lean / 2);
      const to = Math.round(middle + dx + lean / 2);
      if (Math.min(from, to) < 1 || Math.max(from, to) >= page.width - 1) continue;
      const a = upper.at(from);
      const b = lower.at(to);
      const top = Math.round(a.middle + 2.3 * a.space);
      const bottom = Math.round(b.middle - 2.3 * b.space);
      if (bottom <= top) return false;
      let black = 0;
      for (let y = top; y <= bottom; y++) {
        const x = Math.round(from + ((to - from) * (y - top)) / (bottom - top));
        const i = y * page.width + x;
        if (Math.max(page.data[i - 1], page.data[i], page.data[i + 1]) > 0.25) black++;
      }
      if (black / (bottom - top + 1) > 0.93) return true;
    }
  return false;
}

/* Staves that are played together are cut out with the same start and the same scale from left to right. Measuring each
   by itself is never exact, and a few percent are enough to move a note into another bar. */
function cutStrip(page, staff, together) {
  const from = Math.min(...together.map((s) => s.from));
  const to = Math.max(...together.map((s) => s.to));
  const first = from - WORK_SPACE * 2.5;
  const length = to - from + WORK_SPACE * 4;
  const space = median(together.map((s) => s.at((s.from + s.to) / 2).space));
  const width = Math.ceil(((length / space) * SPACE) / 16) * 16;
  const strip = plane(width, STRIP_HEIGHT);
  for (let x = 0; x < width; x++) {
    const px = first + (x * space) / SPACE;
    const here = staff.at(px);
    const left = Math.floor(px);
    const u = px - left;
    if (left < 0 || left + 1 >= page.width) continue;
    for (let y = 0; y < STRIP_HEIGHT; y++) {
      const py = here.middle + ((y - STRIP_HEIGHT / 2) * here.space) / SPACE;
      const row = Math.floor(py);
      if (row < 0 || row + 1 >= page.height) continue;
      const v = py - row;
      const i = row * page.width + left;
      const { data } = page;
      strip.data[y * width + x] =
        (data[i] * (1 - u) + data[i + 1] * u) * (1 - v) +
        (data[i + page.width] * (1 - u) + data[i + page.width + 1] * u) * v;
    }
  }
  /* where a spot in the strip is on the page */
  const toPage = (x, y) => {
    const px = first + (x * space) / SPACE;
    const here = staff.at(px);
    return [px, here.middle + ((y - STRIP_HEIGHT / 2) * here.space) / SPACE];
  };
  return { strip, toPage };
}

/**
 * @param pixels  what getImageData() returns
 * @returns staves   from top to bottom: { system, strip, toPage }. Staves with the same system number play together.
 *                   toPage gives a place as a share of the picture's width and height
 * @returns space    how many pixels of the original picture lie between two staff lines
 */
export function findStaves(pixels) {
  const ink = inkFromPixels(pixels);
  let best = { total: 0, space: 0, traced: [] };
  for (const space of guessSpaces(ink)) {
    const page = resize(ink, WORK_SPACE / space);
    const traced = traceStaves(page);
    const total = traced.reduce((sum, s) => sum + (s.to - s.from) / page.width, 0);
    if (total > best.total) best = { total, space, page, traced };
  }
  const { page, space, traced } = best;
  const size = median(traced.map((s) => s.at((s.from + s.to) / 2).space)) || 0;
  let system = 0;
  const found = traced
    .filter((s) => Math.abs(s.at((s.from + s.to) / 2).space / size - 1) < 0.3)
    .map((staff, i, all) => {
      if (i && !isJoined(page, all[i - 1], staff)) system++;
      return { staff, system };
    });
  const staves = found.map(({ staff, system }) => {
    const together = found.filter((other) => other.system === system).map((other) => other.staff);
    const { strip, toPage } = cutStrip(page, staff, together);
    return {
      system,
      strip,
      toPage: (x, y) => {
        const [px, py] = toPage(x, y);
        return [px / page.width, py / page.height];
      },
    };
  });
  return { staves, space: (space * pixels.width) / ink.width };
}
