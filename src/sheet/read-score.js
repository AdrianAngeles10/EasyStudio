/* Turns the symbols seen on every staff into notes with a pitch and a place in time. */
import { SPACE, STRIP_HEIGHT } from './find-staves.js';
import { median, mostCommon } from './numbers.js';

const MIDDLE = STRIP_HEIGHT / 2; // where the third line of the staff is
const SAME_TIME = SPACE * 1.3; // notes closer than this are played together
const LENGTHS = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625]; // in beats, for the kinds of note the reader knows
const EPS = 1e-3;
/* the numbers and round letters of chord names look a little like notes, far outside the staff */
const DOUBTFUL = 0.55;
const FAR = 7; // steps from the middle line

/* white keys counted from the lowest C: how high the middle line is for each clef */
const MIDDLE_LINE = { G: 34, G8: 27, F: 22 };
const MIDDLE_C = 28;
const KEYS = [0, 2, 4, 5, 7, 9, 11]; // C D E F G A B
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const CHANGES = { s: 1, f: -1, n: 0, x: 2, ff: -2 };
const BEATS = { C: 4, cut: 4 };

/* 0 for the middle line, 1 for the space above it, and so on */
const stepOf = (symbol) => Math.round((MIDDLE - symbol.y) / (SPACE / 2));

const beatsIn = (time) => {
  if (BEATS[time]) return BEATS[time];
  const [top, bottom] = time.split('/').map(Number);
  return bottom ? (top * 4) / bottom : 0;
};

/* ---- one staff ---- */

function clefMiddle(symbol) {
  const clef = symbol.kind.slice(1);
  /* a C clef marks middle C, wherever it sits */
  return clef === 'C' ? MIDDLE_C - Math.round(stepOf(symbol) / 2) * 2 : MIDDLE_LINE[clef];
}

/* the sharps (above 0) or flats (below 0) at the start of a staff or after a key change */
function readKeys(symbols) {
  const signs = symbols.filter((s) => s.kind[0] === 'k').sort((a, b) => a.x - b.x);
  const groups = [];
  for (const sign of signs) {
    const group = groups[groups.length - 1];
    if (group && sign.x - group[group.length - 1].x < SPACE * 2.6) group.push(sign);
    else groups.push([sign]);
  }
  return groups.map((group) => {
    const count = (kind) => group.filter((s) => s.kind === kind).length;
    const sharps = count('ks');
    const flats = count('kf');
    return {
      x: group[0].x,
      end: group[group.length - 1].x,
      count: Math.min(7, Math.max(sharps, flats)) * (flats > sharps ? -1 : 1),
    };
  });
}

/* gives every sign in front of a note to the note it belongs to */
function pairSigns(signs, heads) {
  for (const sign of signs) {
    const step = stepOf(sign);
    const near = heads
      .filter((h) => h.x > sign.x + 2 && h.x - sign.x < SPACE * 5 && Math.abs(h.step - step) <= 1 && !h.sign)
      .sort((a, b) => Math.abs(a.step - step) * 40 + a.x - (Math.abs(b.step - step) * 40 + b.x));
    if (near.length) near[0].sign = CHANGES[sign.kind.slice(1)];
  }
}

/* notes and rests that stand above each other */
function columnsOf(events) {
  const columns = [];
  for (const event of [...events].sort((a, b) => a.x - b.x)) {
    const column = columns[columns.length - 1];
    if (column && event.x - column.x < SAME_TIME) column.events.push(event);
    else columns.push({ x: event.x, events: [event] });
  }
  return columns;
}

/* ---- time ---- */

/* the lengths a symbol could have, with how unlikely each is. The first is what the reader saw */
function choicesFor(event) {
  const cost = (p) => -Math.log(Math.max(p, 1e-4));
  const choices = [];
  event.lengths.forEach((p, i) => {
    event.dots.forEach((q, dots) => {
      event.tuplet.forEach((r, tuplet) => {
        if (tuplet === 2 || (dots === 2 && i > 3) || p * q * r < 1e-5) return;
        const l = LENGTHS[i] * (2 - 0.5 ** dots) * (tuplet ? 2 / 3 : 1);
        choices.push({ l, tuplet, cost: cost(p) + cost(q) + cost(r) });
      });
    });
  });
  choices.sort((a, b) => a.cost - b.cost);
  const [first] = choices;
  return choices.slice(0, 4).map((c) => ({ ...c, cost: c.cost - first.cost }));
}

/* Goes through the columns from left to right. The next column starts when the first note that is still sounding ends.
   lengthOf says how long each event lasts. Returns the start of each column and when everything is over */
function walk(columns, lengthOf) {
  const starts = [];
  const ends = [];
  let now = 0;
  for (const column of columns) {
    starts.push(now);
    for (const event of column.events) ends.push(now + lengthOf(event));
    const later = ends.filter((end) => end > now + EPS);
    now = later.length ? Math.min(...later) : now;
  }
  return { starts, end: Math.max(0, ...ends) };
}

/* the columns of one staff in one bar, timed by themselves. If the lengths don't fill the bar, tries what else the
   least certain symbols could be */
function timeStaff(columns, expected) {
  if (!columns.length) return null;
  const only = columns.length === 1 && columns[0].events.every((e) => e.isRest && e.choices[0].l === 4);
  if (only) return { starts: [0], end: expected || 4, fits: true, isRest: true };
  const plain = walk(columns, (e) => e.choices[0].l);
  const fits = (result) => Math.abs(result.end - expected) < EPS;
  if (!expected || fits(plain)) return { ...plain, fits: !!expected };

  /* everything in a column that looks the same changes together */
  const groups = columns.flatMap((column) =>
    Object.values(Object.groupBy(column.events, (e) => `${e.isRest}|${e.choices[0].l}`)),
  );
  const swaps = groups.flatMap((group) =>
    group[0].choices.slice(1).map((choice) => ({ group, l: choice.l, cost: choice.cost + (group.length - 1) * 0.3 })),
  );
  /* three equal notes in a row can be a triplet whose small 3 was overlooked */
  for (let i = 0; i + 3 <= columns.length; i++) {
    const group = columns.slice(i, i + 3).flatMap((column) => column.events);
    const { l } = group[0].choices[0];
    if (l <= 1 && group.every((e) => e.choices[0].l === l && !e.choices[0].tuplet))
      swaps.push({ group, l: (l * 2) / 3, cost: 2.5 });
  }
  swaps.sort((a, b) => a.cost - b.cost);
  const attempt = (list) => walk(columns, (e) => list.find((s) => s.group.includes(e))?.l ?? e.choices[0].l);
  let best = null;
  const consider = (list) => {
    const cost = list.reduce((sum, s) => sum + s.cost, 0);
    if (cost > 14 || (best && cost >= best.cost)) return;
    const result = attempt(list);
    if (fits(result)) best = { ...result, cost, list };
  };
  const few = swaps.slice(0, 40);
  few.forEach((a, i) => {
    consider([a]);
    few.slice(i + 1).forEach((b) => !a.group.some((e) => b.group.includes(e)) && consider([a, b]));
  });
  if (!best) return { ...plain, fits: false };
  for (const { group, l } of best.list) for (const event of group) event.l = l;
  return { ...best, fits: true, isRepaired: true };
}

/* The staves of one bar as a single row of columns. A melody can wander from one staff to the other in the middle of a
   bar, and then neither staff adds up by itself. Returns true if the bar does add up like this, and times it */
function timeTogether(staves, alone, expected) {
  if (!expected || staves.length < 2) return false;
  const parts = staves.filter((_, i) => alone[i] && !alone[i].isRest);
  if (parts.length < 2) return false;
  const all = columnsOf(parts.flat().flatMap((column) => column.events));

  /* staves that add up by themselves, without guessing, and agree about the notes above each other are right already */
  const startOf = new Map();
  staves.forEach((columns, i) => {
    if (alone[i] && !alone[i].isRest) columns.forEach(({ events }, c) => events.forEach((e) => startOf.set(e, alone[i].starts[c]))); // prettier-ignore
  });
  const isAgreed = all.every(({ events }) =>
    events.every((e) => Math.abs(startOf.get(e) - startOf.get(events[0])) < EPS),
  );
  if (isAgreed && alone.every((t) => !t || t.isRest || (t.fits && !t.isRepaired))) return false;

  const events = all.flatMap((column) => column.events);
  const before = events.map((e) => e.l);
  for (const e of events) e.l = e.choices[0].l;
  const timed = timeStaff(all, expected);
  /* guessing is only better than what the staves say by themselves when they don't add up either */
  const isGuess = timed.isRepaired && isAgreed && alone.every((t) => !t || t.fits);
  if (!timed.fits || isGuess) {
    events.forEach((e, i) => (e.l = before[i]));
    return false;
  }
  all.forEach((column, c) => column.events.forEach((e) => (e.s = timed.starts[c])));
  staves.forEach((columns, i) => {
    if (alone[i]?.isRest) for (const { events } of columns) for (const e of events) e.s = 0;
  });
  return true;
}

const snap = (beat) => Math.round(beat * 8) / 8;

/* times a bar on all staves together. staves: the columns of each one */
function timeBar(staves, expected) {
  for (const columns of staves) for (const { events } of columns) for (const e of events) e.l = e.choices[0].l;
  const alone = staves.map((columns) => timeStaff(columns, expected));
  if (timeTogether(staves, alone, expected)) return { length: expected, fits: true, isAgreed: true };
  const sure = alone.filter((t) => t?.fits && !t.isRest);
  const all = columnsOf(staves.flat().flatMap((column) => column.events));
  const together = walk(all, (e) => e.l);

  if (!sure.length) {
    /* a short first bar, or a bar that couldn't be read */
    const others = alone.filter((t) => t && !t.isRest);
    const end = Math.max(together.end, ...others.map((t) => t.end));
    const isAgreed = others.length > 0 && others.every((t) => Math.abs(t.end - others[0].end) < EPS);
    /* old music has bars of any length. When two staves say so, believe them */
    const isLong = isAgreed && others.length > 1 && end > expected + EPS;
    /* too much for one bar: squeeze it in, so that the notes at least keep their order */
    const fit = !isLong && expected && end > expected + EPS ? expected / end : 1;
    for (const [i, columns] of staves.entries())
      columns.forEach((column, c) => {
        for (const e of column.events) {
          const start = isAgreed && alone[i] ? alone[i].starts[c] : startNear(all, together, e.x);
          e.s = fit < 1 ? snap(start * fit) : start;
          e.l *= fit;
        }
      });
    return { length: isAgreed ? others[0].end : together.end, fits: isLong, isLong, isAgreed };
  }
  /* known[]: places on the page whose time is certain */
  const known = [];
  staves.forEach((columns, i) => {
    if (alone[i]?.fits && !alone[i].isRest) columns.forEach((column, c) => known.push([column.x, alone[i].starts[c]]));
  });
  known.sort((a, b) => a[0] - b[0]);
  staves.forEach((columns, i) => {
    columns.forEach((column, c) => {
      const own = alone[i];
      /* a staff that has too much keeps its own rhythm, squeezed into the bar */
      const squeezed = own.end > expected + EPS && snap((own.starts[c] * expected) / own.end);
      const start = own.fits ? own.starts[c] : squeezed !== false ? squeezed : timeAt(known, column.x, expected);
      for (const e of column.events) e.s = start;
    });
  });
  return { length: expected, fits: alone.every((t) => !t || t.fits), isAgreed: true };
}

const startNear = (all, { starts }, x) => {
  let best = 0;
  all.forEach((column, i) => {
    if (Math.abs(column.x - x) < Math.abs(all[best].x - x)) best = i;
  });
  return starts[best];
};

/* the time at a place between two that are known */
function timeAt(known, x, end) {
  const same = known.find(([kx]) => Math.abs(kx - x) < SAME_TIME);
  if (same) return same[1];
  const before = known.findLast(([kx]) => kx < x);
  const after = known.find(([kx]) => kx > x);
  if (!before) return 0;
  if (!after) return Math.min(end - 0.125, snap((before[1] + end) / 2));
  return snap(before[1] + ((after[1] - before[1]) * (x - before[0])) / (after[0] - before[0]));
}

/* ---- a row of staves that are played together ---- */

function findBars(staves) {
  const lines = staves
    .flatMap((staff, i) =>
      staff.symbols.filter((s) => ['bar', 'rs', 're', 'rb'].includes(s.kind)).map((s) => ({ ...s, staff: i })),
    )
    .sort((a, b) => a.x - b.x);
  const groups = [];
  for (const line of lines) {
    const group = groups[groups.length - 1];
    if (group && line.x - group[0].x < SPACE * 2) group.push(line);
    else groups.push([line]);
  }
  return groups
    .filter((group) => new Set(group.map((line) => line.staff)).size * 2 >= staves.length)
    .map((group) => ({
      x: median(group.map((line) => line.x)),
      kind: mostCommon(group.map((line) => line.kind).filter((kind) => kind !== 'bar')) ?? 'bar',
    }));
}

/* sorts the symbols of one row by what they mean, and cuts the row into bars */
function readRow(staves) {
  for (const staff of staves) {
    const { symbols } = staff;
    staff.clefs = symbols.filter((s) => s.kind[0] === 'c').sort((a, b) => a.x - b.x);
    staff.keys = readKeys(symbols);
    staff.times = symbols.filter((s) => s.kind === 'time');
    /* the dots of a clef can look like notes */
    const start = staff.clefs[0]?.x < SPACE * 8 ? staff.clefs[0].x + SPACE * 1.4 : 0;
    staff.heads = symbols
      .filter((s) => s.kind === 'note' && s.x > start)
      .map((s) => ({ ...s, step: stepOf(s) }))
      .filter((s) => !(s.sure < DOUBTFUL && Math.abs(s.step) > FAR));
    pairSigns(
      symbols.filter((s) => s.kind[0] === 'a'),
      staff.heads,
    );
    staff.events = [...staff.heads, ...symbols.filter((s) => s.kind === 'rest').map((s) => ({ ...s, isRest: true }))];
    for (const event of staff.events) event.choices = choicesFor(event);
  }
  const lines = findBars(staves);
  const first = Math.min(...staves.flatMap((staff) => staff.events.map((e) => e.x)), Infinity);
  const bars = [];
  let from = -Infinity;
  for (const line of [...lines, { x: Infinity, kind: 'bar' }]) {
    const columns = staves.map((staff) => columnsOf(staff.events.filter((e) => e.x > from && e.x < line.x)));
    const isBefore = line.x < first;
    if (columns.some((list) => list.length)) bars.push({ columns, from, to: line.x, end: line.kind });
    else if (bars.length && !isBefore && line.kind !== 'bar') bars[bars.length - 1].end = line.kind;
    from = line.x;
  }
  bars.forEach((bar) => {
    bar.starts = lines.some((line) => line.x === bar.from && (line.kind === 'rs' || line.kind === 'rb'));
    bar.ends = bar.end === 're' || bar.end === 'rb';
  });
  return bars;
}

/* the pitch of a head, given the clef, the key and the signs earlier in the bar */
function pitchOf(head, middle, key, signs) {
  const white = middle + head.step;
  if (head.sign !== undefined) signs.set(white, head.sign);
  const letter = ((white % 7) + 7) % 7;
  const place = SHARP_ORDER.indexOf(letter);
  const fromKey = key > 0 ? +(place < key) : -(6 - place < -key);
  return 12 + Math.floor(white / 7) * 12 + KEYS[letter] + (signs.get(white) ?? fromKey);
}

/**
 * @param pages  one list per page of { system, symbols }, from top to bottom
 * @returns parts  one list of notes per staff: { s, l, p, x, y, staff }. s and l are in beats
 * @returns bars   { s, l, fits, starts, ends }. fits is false when the lengths in the bar don't add up
 * @returns key    sharps above 0, flats below
 */
export function readScore(pages) {
  const rows = pages.flatMap((staves) => Object.values(Object.groupBy(staves, (staff) => staff.system)));
  const parts = Array.from({ length: Math.max(0, ...rows.map((row) => row.length)) }, () => []);
  const read = rows.map((staves) => ({ staves, bars: readRow(staves) })).filter((row) => row.bars.length);

  const time = mostCommon(read[0]?.staves.map((staff) => staff.times[0]?.time).filter(Boolean) ?? []);
  let expected = time ? beatsIn(time) : 0;
  if (!expected) {
    /* no time signature: most bars should have the same length */
    const lengths = read.flatMap((row) =>
      row.bars.flatMap(({ columns }) => columns.filter((c) => c.length).map((c) => walk(c, (e) => e.choices[0].l).end)),
    );
    expected = mostCommon(lengths.filter((l) => l >= 1)) ?? 4;
  }
  const firstExpected = expected;

  /* first the time in every bar by itself, then what that means for its neighbours */
  const found = [];
  const keys = [];
  for (const { staves, bars } of read) {
    const opening = staves.map((staff) =>
      staff.keys.find((k) => k.x < (staff.heads[0]?.x ?? Infinity) && k.x < SPACE * 25),
    );
    let key = mostCommon(opening.map((k) => k?.count ?? 0)) ?? 0;
    keys.push(key);
    for (const bar of bars) {
      /* a new key or time in the middle of a row */
      if (bar.from > 0) {
        const near = (x) => x > bar.from - SPACE && x < bar.from + SPACE * 14;
        const changes = staves
          .map((staff) => staff.keys.find((k) => near(k.x) && !opening.includes(k)))
          .filter(Boolean);
        if (changes.length * 2 > staves.length) key = mostCommon(changes.map((k) => k.count));
      }
      const newTime = mostCommon(
        staves.flatMap((staff) => staff.times.filter((t) => t.x > bar.from && t.x < bar.to).map((t) => t.time)),
      );
      if (newTime && beatsIn(newTime)) expected = beatsIn(newTime);
      const timed = timeBar(bar.columns, expected);
      found.push({ ...bar, staves, key, timed, expected, isShort: timed.isAgreed && timed.length < expected - EPS });
    }
  }

  const bars = [];
  const middles = parts.map((_, i) => (i && parts.length > 1 ? MIDDLE_LINE.F : MIDDLE_LINE.G));
  let now = 0;
  found.forEach((bar, b) => {
    const { staves, key, timed, isShort } = bar;
    /* a short first bar leads into the second one, so it goes at the end of its own */
    const wait = !b && isShort ? bar.expected - timed.length : 0;
    /* a bar can be split in two, by a repeat sign for example */
    const [before, after] = [found[b - 1], found[b + 1]];
    const isHalf = [before, after].some(
      (other) => other?.isShort && Math.abs(other.timed.length + timed.length - bar.expected) < EPS,
    );
    const isShortened = isShort && b > 0 && (isHalf || bar.starts || bar.ends || before.ends);
    const length = timed.isLong || isShortened ? timed.length : Math.max(bar.expected, 0.25);
    staves.forEach((staff, i) => {
      const signs = new Map();
      const events = bar.columns[i].flatMap((column) => column.events);
      for (const e of events.sort((x, y) => x.x - y.x)) {
        for (const clef of staff.clefs) if (clef.x < e.x) middles[i] = clefMiddle(clef);
        if (e.isRest) continue;
        const p = pitchOf(e, middles[i], key, signs);
        const s = Math.min(e.s + wait, length - 0.0625);
        const l = Math.max(0.0625, Math.min(e.l, length - s));
        if (p >= 21 && p <= 108) parts[i].push({ s: now + s, l, p, tie: e.tie, x: e.x, y: e.y, staff });
      }
    });
    bars.push({
      s: now,
      l: length,
      fits: timed.fits || isShortened || (isShort && !b),
      isShort,
      starts: bar.starts,
      ends: bar.ends,
      place: { staves, from: bar.from, to: bar.to },
    });
    now += length;
  });
  /* the last bar is often short to make up for the first */
  const last = bars[bars.length - 1];
  if (last && bars[0]?.fits && !last.fits && last.isShort) last.fits = true;
  return { parts: parts.map(joinTies), bars, key: mostCommon(keys) ?? 0, beatsPerBar: firstExpected };
}

/* two notes joined by a tie are one long note. The bow could also be a slur, so the pitch has to be the same */
function joinTies(notes) {
  const sorted = [...notes].sort((a, b) => a.s - b.s);
  const gone = new Set();
  for (const note of sorted) {
    if (gone.has(note)) continue;
    let end = note;
    while (end?.tie) {
      const at = note.s + note.l;
      end = sorted.find((n) => n !== note && !gone.has(n) && n.p === note.p && Math.abs(n.s - at) < 0.02);
      if (!end) break;
      gone.add(end);
      (note.also ??= []).push(end);
      note.l += end.l;
    }
  }
  return sorted.filter((note) => !gone.has(note));
}
