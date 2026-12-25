/* Lays a score out in rows and draws it as an SVG picture. Everything is measured in staff spaces. */
import { escapeHtml } from '../util.js';
import { SIGNS } from './signs.js';

const STEM = 3.4;
const HEAD = 1.28; // width of a note head
const LINE = 0.11;
const MARGIN = 2.5;

const num = (v) => Math.round(v * 100) / 100;
const yOf = (step) => -step / 2; // from the middle line

/* collects shapes and remembers how high and low they reach */
function sketch() {
  const parts = [];
  const pen = {
    top: -2.6,
    bottom: 2.6,
    reach(...ys) {
      pen.top = Math.min(pen.top, ...ys);
      pen.bottom = Math.max(pen.bottom, ...ys);
    },
    sign(name, x, y, { size = 1, flip = 1 } = {}) {
      const scale = size === 1 && flip === 1 ? '' : ` scale(${size} ${size * flip})`;
      parts.push(`<use href="#sg-${name}" transform="translate(${num(x)} ${num(y)})${scale}"/>`);
    },
    line(x1, y1, x2, y2, width) {
      parts.push(
        `<path d="M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}" stroke="currentColor" stroke-width="${width}"/>`,
      );
    },
    shape(d) {
      parts.push(`<path d="${d}"/>`);
    },
    text(words, x, y, size, more = '') {
      parts.push(`<text x="${num(x)}" y="${num(y)}" font-size="${size}" ${more}>${escapeHtml(words)}</text>`);
    },
    svg: () => parts.join(''),
  };
  return pen;
}

/* ---- widths ---- */

const roomFor = (ticks) => 2.5 + 1.25 * Math.log2(Math.max(3, ticks) / 3);

/* where everything in a bar goes. Notes that sound together stand above each other on all staves */
function placeBar(score, b) {
  const start = b * score.barTicks;
  const times = new Set();
  const signsAt = new Map();
  for (const staff of score.staves)
    for (const event of staff.bars[b].events) {
      if (event.wholeBar) continue;
      times.add(event.from);
      const count = signColumns(event).width;
      signsAt.set(event.from, Math.max(signsAt.get(event.from) ?? 0, count));
    }
  const sorted = [...times].sort((x, y) => x - y);
  const places = new Map();
  let x = 1.2;
  sorted.forEach((time, i) => {
    x += signsAt.get(time);
    places.set(time, x);
    x += roomFor((sorted[i + 1] ?? start + score.barTicks) - time);
  });
  return { places, width: Math.max(7, x) };
}

/* signs in front of a chord stand in columns so that they don't touch */
function signColumns(event) {
  const columns = [];
  const places = new Map();
  for (const note of [...(event.notes ?? [])].reverse()) {
    if (!note.sign) continue;
    let column = columns.findIndex((lowest) => lowest - note.step >= 6);
    if (column < 0) column = columns.push(0) - 1;
    columns[column] = note.step;
    places.set(note, column);
  }
  return { places, width: columns.length * 1.15 };
}

const openingWidth = (score, isFirst) => 4 + Math.abs(score.signs) * 0.95 + (isFirst ? 2.9 : 0.4);

/* fills each row with as many bars as fit, then spreads them out to the edge */
function breakRows(score, width, names) {
  const bars = Array.from({ length: score.bars }, (_, b) => ({ b, ...placeBar(score, b) }));
  const rows = [];
  let row = null;
  for (const bar of bars) {
    if (!row || row.used + bar.width > row.room) {
      const isFirst = !rows.length;
      const left = MARGIN + (score.staves.length > 1 || isFirst ? names : 0);
      const opening = openingWidth(score, isFirst);
      row = { bars: [], used: 0, left, opening, room: width - MARGIN - left - opening, isFirst };
      rows.push(row);
    }
    row.bars.push(bar);
    row.used += bar.width;
  }
  for (const r of rows) r.stretch = Math.min(r === rows[rows.length - 1] ? 1.35 : 9, r.room / r.used);
  return rows;
}

/* ---- notes ---- */

/* the x of every head: notes right next to each other go on different sides of the stem */
function headPlaces(notes, up) {
  const order = up ? notes : [...notes].reverse();
  const shifted = new Map();
  order.forEach((note, i) => {
    const before = order[i - 1];
    shifted.set(note, !!before && Math.abs(note.step - before.step) === 1 && !shifted.get(before));
  });
  return (note) => (shifted.get(note) ? (up ? HEAD - 0.12 : 0.12 - HEAD) : 0);
}

const pointsUp = (events, isDrums) => {
  if (isDrums) return true;
  const steps = events.flatMap((e) => e.notes.map((n) => n.step));
  return Math.max(...steps) + Math.min(...steps) < 0;
};

function drawHeads(pen, event, x, up) {
  const { notes, value } = event;
  const shift = headPlaces(notes, up);
  const signs = signColumns(event);
  const lean = Math.min(0, ...notes.map(shift));
  for (const note of notes) {
    const y = yOf(note.step);
    const hx = x + shift(note);
    for (let s = 6; s <= note.step; s += 2) pen.line(hx - 1.05, yOf(s), hx + 1.05, yOf(s), 0.15);
    for (let s = -6; s >= note.step; s -= 2) pen.line(hx - 1.05, yOf(s), hx + 1.05, yOf(s), 0.15);
    pen.sign(note.cross ? 'cross' : value === 0 ? 'whole' : value === 1 ? 'half' : 'black', hx, y);
    if (note.open)
      pen.shape(
        `M${num(hx - 0.3)} ${num(y - 1.2)}a.3 .3 0 1 0 .6 0a.3 .3 0 1 0 -.6 0Zm.12 0a.18 .18 0 1 1 .36 0a.18 .18 0 1 1 -.36 0Z`,
      );
    if (note.sign) {
      const sx = x + lean - 1.25 - signs.places.get(note) * 1.15;
      if (note.sign === 'ff') [0, -0.7].forEach((dx) => pen.sign('f', sx + dx, y));
      else pen.sign(note.sign, sx, y);
    }
    const widest = Math.max(0, ...notes.map(shift));
    /* a dot goes in a space, never on a line */
    for (let d = 0; d < event.dots; d++)
      pen.sign('dot', x + widest + 1.15 + d * 0.5, yOf(note.step + (note.step % 2 ? 0 : 1)));
    pen.reach(y - 1, y + 1);
  }
}

/* the end of a stem: long enough to look right and to reach the middle of the staff */
function stemEnd(event, up) {
  const steps = event.notes.map((n) => n.step);
  const y = up ? yOf(Math.max(...steps)) - STEM : yOf(Math.min(...steps)) + STEM;
  return up ? Math.min(0, y) : Math.max(0, y);
}
const stemStart = (event, up) =>
  yOf(up ? Math.min(...event.notes.map((n) => n.step)) : Math.max(...event.notes.map((n) => n.step)));
const stemX = (x, up) => x + (up ? HEAD / 2 - 0.05 : 0.05 - HEAD / 2);

function drawSingle(pen, event, x, isDrums) {
  const up = pointsUp([event], isDrums);
  drawHeads(pen, event, x, up);
  event.up = up;
  if (event.value === 0) return;
  const extra = Math.max(0, event.value - 4) * 0.7;
  const end = stemEnd(event, up) + (up ? -extra : extra);
  pen.line(stemX(x, up), stemStart(event, up), stemX(x, up), end, 0.13);
  for (let f = 3; f <= event.value; f++)
    pen.sign('flag', stemX(x, up), end + (f - 3) * (up ? 0.85 : -0.85), { flip: up ? 1 : -1 });
  pen.reach(end);
}

function drawBeam(pen, events, xs, isDrums) {
  const up = pointsUp(events, isDrums);
  const ends = events.map((e) => stemEnd(e, up));
  const at = xs.map((x) => stemX(x, up));
  const last = events.length - 1;
  const span = at[last] - at[0];
  /* leans with the notes, but only a little */
  const lean = Math.max(-1, Math.min(1, (ends[last] - ends[0]) * 0.5)) / span;
  const side = up ? Math.min : Math.max;
  const deepest = Math.max(...events.map((e) => e.value)) - 3;
  let base = side(...ends.map((end, i) => end - lean * (at[i] - at[0])));
  if (deepest > 0) base += (up ? -0.55 : 0.55) * deepest;
  const y = (x) => base + lean * (x - at[0]);
  const thick = up ? 0.5 : -0.5;
  const bar = (x1, x2, level) => {
    const drop = (up ? 0.78 : -0.78) * level;
    pen.shape(
      `M${num(x1 - 0.06)} ${num(y(x1) + drop)}L${num(x2 + 0.06)} ${num(y(x2) + drop)}V${num(y(x2) + drop + thick)}L${num(x1 - 0.06)} ${num(y(x1) + drop + thick)}Z`,
    );
  };
  events.forEach((event, i) => {
    event.up = up;
    drawHeads(pen, event, xs[i], up);
    pen.line(at[i], stemStart(event, up), at[i], y(at[i]) + thick / 4, 0.13);
    pen.reach(y(at[i]) + (up ? -0.3 : 0.3));
  });
  bar(at[0], at[last], 0);
  for (let level = 1; level <= deepest; level++) {
    const has = (i) => events[i] && events[i].value - 3 >= level;
    for (let i = 0; i <= last; i++) {
      if (!has(i)) continue;
      if (has(i + 1)) bar(at[i], at[i + 1], level);
      else if (!has(i - 1)) i ? bar(at[i] - 1.1, at[i], level) : bar(at[i], at[i] + 1.1, level);
    }
  }
  return { up, y };
}

const RESTS = ['restWhole', 'restHalf', 'restQuarter', 'restEighth', 'restSixteenth'];

/* the bow between two halves of a longer note */
function drawTies(pen, event, x1, x2) {
  const { notes } = event;
  notes.forEach((note, i) => {
    const over = notes.length > 1 ? i >= notes.length / 2 : !event.up;
    const d = over ? -1 : 1;
    const y = yOf(note.step) + d * 0.62;
    const [a, b] = [x1 + 0.45, x2 - 0.45];
    const bend = Math.min(1.1, 0.4 + (b - a) * 0.07);
    const [p, q] = [a + (b - a) * 0.25, b - (b - a) * 0.25];
    pen.shape(
      `M${num(a)} ${num(y)}C${num(p)} ${num(y + d * bend)} ${num(q)} ${num(y + d * bend)} ${num(b)} ${num(y)}C${num(q)} ${num(y + d * (bend + 0.22))} ${num(p)} ${num(y + d * (bend + 0.22))} ${num(a)} ${num(y)}Z`,
    );
    pen.reach(y + d * bend);
  });
}

/* ---- rows ---- */

/* where the sharps and flats at the start of a row go, on the staff with a G clef. Lower clefs move them down */
const KEY_PLACES = { s: [4, 1, 5, 2, -1, 3, 0], f: [0, 3, -1, 2, -2, 1, -3] };

function drawOpening(pen, score, staff, row) {
  const { clef } = staff;
  const x = row.left + 2;
  const clefY = { G: 1, F: -1, drums: 0 }[clef.sign];
  pen.sign(clef.sign, x, clefY);
  if (clef.sign === 'G') pen.reach(-3.6, 3.8);
  if (clef.up) {
    pen.text(
      '8',
      x + (clef.up < 0 ? 0.4 : -0.1),
      clef.up < 0 ? -3.7 : 4,
      1.7,
      'text-anchor="middle" font-style="italic"',
    );
    pen.reach(clef.up < 0 ? -5 : 4.2);
  }
  if (clef.sign !== 'drums') {
    const kind = score.signs > 0 ? 's' : 'f';
    const lower = clef.sign === 'F' ? 2 : 0;
    for (let i = 0; i < Math.abs(score.signs); i++)
      pen.sign(kind, x + 2.3 + i * 0.95, yOf(KEY_PLACES[kind][i] - lower));
  }
  if (!row.isFirst) return;
  const [top, bottom] = score.time;
  const tx = x + 3.2 + Math.abs(score.signs) * 0.95;
  const style = 'text-anchor="middle" font-family="serif" font-weight="700"';
  pen.text(top, tx, -0.06, 2.85, style);
  pen.text(bottom, tx, 1.94, 2.85, style);
}

function drawStaffRow(score, staff, row, open) {
  const pen = sketch();
  const isDrums = staff.clef.sign === 'drums';
  let x = row.left + row.opening;
  const right = x + row.used * row.stretch;
  for (let k = -2; k <= 2; k++) pen.line(row.left, k, right, k, LINE);
  drawOpening(pen, score, staff, row);
  /* a tie that started in the row above */
  let tie = open.get(staff);
  for (const bar of row.bars) {
    const { events, beams } = staff.bars[bar.b];
    const place = (event) => x + bar.places.get(event.from) * row.stretch;
    const beamed = new Set(beams.flat());
    for (const event of events) {
      if (event.wholeBar) pen.sign('restWhole', x + (bar.width * row.stretch) / 2, 0);
      else if (!event.notes) {
        pen.sign(RESTS[event.value], place(event), 0);
        for (let d = 0; d < event.dots; d++) pen.sign('dot', place(event) + 1 + d * 0.5, -0.5);
      } else if (!beamed.has(event)) drawSingle(pen, event, place(event), isDrums);
    }
    const drawn = beams.map((beam) => ({ beam, ...drawBeam(pen, beam, beam.map(place), isDrums) }));
    drawTriplets(pen, events, place, drawn);
    for (const event of events) {
      if (tie)
        drawTies(pen, tie.event, tie.x ?? row.left + row.opening - 1.6, event.notes ? place(event) : place(event) - 1);
      tie = event.tied ? { event, x: place(event) } : null;
    }
    x += bar.width * row.stretch;
  }
  if (tie) {
    drawTies(pen, tie.event, tie.x, right + 0.6);
    tie = { event: tie.event };
  }
  open.set(staff, tie);
  return pen;
}

function drawTriplets(pen, events, place, drawn) {
  const groups = Object.values(
    Object.groupBy(
      events.filter((e) => e.triplet !== undefined),
      (e) => e.triplet,
    ),
  );
  for (const group of groups) {
    const beam = drawn.find((d) => d.beam.length === group.length && d.beam[0] === group[0]);
    const middle = (place(group[0]) + place(group[group.length - 1])) / 2;
    const up = beam ? beam.up : (group.find((e) => e.notes)?.up ?? true);
    let y = beam ? beam.y(middle) + (up ? -0.5 : 1.7) : up ? pen.top - 0.3 : pen.bottom + 1.3;
    y = up ? Math.min(y, -2.6) : Math.max(y, 3.9);
    pen.text('3', middle, y, 1.6, 'text-anchor="middle" font-style="italic" font-weight="700" font-family="serif"');
    if (!beam) {
      const [a, b] = [place(group[0]) - 0.7, place(group[group.length - 1]) + 0.9];
      const h = up ? 0.6 : -0.6;
      const m = y - 0.55;
      pen.shape(
        `M${num(a)} ${num(m + h)}V${num(m)}H${num(middle - 0.8)}v.12H${num(a + 0.12)}V${num(m + h)}ZM${num(b)} ${num(m + h)}V${num(m)}H${num(middle + 0.8)}v.12H${num(b - 0.12)}V${num(m + h)}Z`,
      );
    }
    pen.reach(y - 1.3, y + 0.3);
  }
}

const DEFS = Object.entries({ ...SIGNS, dot: 'M-0.2 0a.2 .2 0 1 0 .4 0a.2 .2 0 1 0 -.4 0Z' })
  .filter(([, d]) => d)
  .map(
    ([name, d]) =>
      `<path id="sg-${name}" d="${d}" fill-rule="${['half', 'whole', 'f'].includes(name) ? 'evenodd' : 'nonzero'}"/>`,
  )
  .join('');

/**
 * Draws the whole score.
 * @param width  of the paper, in staff spaces. A smaller number makes everything bigger
 * @returns strips  the title and then every row: { height, svg }. The svg text is only the inside of a picture
 */
function drawStrips(score, width) {
  const names = Math.min(11, 1.5 + Math.max(...score.staves.map((s) => s.name.length)) * 0.75);
  const open = new Map();
  const title = `<text x="${num(width / 2)}" y="3" font-size="2.6" font-weight="700" text-anchor="middle">${escapeHtml(score.title)}</text>
    <text x="${MARGIN}" y="5.6" font-size="1.5">${Math.round(score.bpm)} beats per minute</text>`;
  const strips = [{ height: 6.4, svg: title }];
  for (const row of breakRows(score, width, names)) {
    const pens = score.staves.map((staff) => drawStaffRow(score, staff, row, open));
    const middles = [];
    let y = 0;
    let svg = '';
    pens.forEach((pen, i) => {
      y += -pen.top + (i ? 1.6 : 1.8);
      middles.push(y);
      if (row.isFirst || score.staves.length > 1)
        svg += `<text x="${num(row.left - 1)}" y="${num(y + 0.5)}" font-size="1.4" text-anchor="end">${escapeHtml(shorten(score.staves[i].name))}</text>`;
      svg += `<g transform="translate(0 ${num(y)})">${pen.svg()}</g>`;
      y += pen.bottom;
    });
    const [top, bottom] = [middles[0] - 2, middles[middles.length - 1] + 2];
    const upright = (x, w) =>
      `<path d="M${num(x)} ${num(top)}V${num(bottom)}" stroke="currentColor" stroke-width="${w}"/>`;
    if (pens.length > 1) svg += upright(row.left, 0.16);
    let x = row.left + row.opening;
    for (const bar of row.bars) {
      x += bar.width * row.stretch;
      if (bar.b === score.bars - 1) svg += upright(x - 0.25, 0.5) + upright(x - 0.95, 0.16);
      else svg += upright(x, 0.16);
    }
    svg += `<text x="${num(row.left)}" y="${num(top - (pens[0].top < -3.4 ? 1.9 : 0.8))}" font-size="1.2">${row.bars[0].b + 1}</text>`;
    strips.push({ height: y + 1.4, svg });
  }
  return strips;
}

const shorten = (name) => (name.length > 13 ? name.slice(0, 12) + '…' : name);

const picture = (width, height, inside, more = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(height)}" fill="currentColor" font-family="system-ui, sans-serif" ${more}>${inside}</svg>`;

/* one picture per row, so that a page can break between them. The first one holds the shapes that all of them use */
export function drawScoreRows(score, width) {
  const label = `role="img" aria-label="Sheet music for ${escapeHtml(score.title)}"`;
  return drawStrips(score, width)
    .map(({ height, svg }, i) =>
      picture(width, height, i ? svg : `<defs>${DEFS}</defs>${svg}`, i ? 'aria-hidden="true"' : label),
    )
    .join('');
}

/* the whole score as a single picture on white paper, with its size in staff spaces */
export function drawPicture(score, width) {
  let y = 1;
  let inside = `<defs>${DEFS}</defs>`;
  for (const strip of drawStrips(score, width)) {
    inside += `<g transform="translate(0 ${num(y)})">${strip.svg}</g>`;
    y += strip.height;
  }
  const height = y + 2;
  const paper = `<rect width="${num(width)}" height="${num(height)}" fill="#fff"/>`;
  return { width, height, svg: (scale) => picture(width, height, paper + inside, `color="#111" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}"`) }; // prettier-ignore
}
