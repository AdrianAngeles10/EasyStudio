import { TRACK_COLORS } from '../util.js';
import { createNote, createTrack } from './state.js';

export function createDemo() {
  const mel = [
    [0, 74, 0.5],
    [0.5, 77, 0.5],
    [1, 81, 0.5],
    [1.75, 80, 0.25],
    [2, 81, 1],
    [3, 77, 0.5],
    [3.5, 74, 0.5],
    [4, 76, 0.5],
    [4.5, 77, 0.5],
    [5, 79, 0.5],
    [5.75, 77, 0.25],
    [6, 76, 1],
    [7, 73, 0.5],
    [7.5, 69, 0.5],
    [8, 70, 0.5],
    [8.5, 74, 0.5],
    [9, 77, 0.5],
    [9.75, 76, 0.25],
    [10, 77, 1],
    [11, 74, 0.5],
    [11.5, 70, 0.5],
    [12, 73, 0.5],
    [12.5, 76, 0.5],
    [13, 79, 0.5],
    [13.5, 78, 0.25],
    [13.75, 79, 0.25],
    [14, 81, 1.5],
    [16, 86, 0.5],
    [16.5, 85, 0.25],
    [16.75, 86, 0.25],
    [17, 81, 0.5],
    [17.75, 77, 0.25],
    [18, 74, 1],
    [19, 77, 0.5],
    [19.5, 81, 0.5],
    [20, 82, 0.5],
    [20.5, 81, 0.25],
    [20.75, 82, 0.25],
    [21, 79, 0.5],
    [21.75, 74, 0.25],
    [22, 70, 1],
    [23, 74, 0.5],
    [23.5, 79, 0.5],
    [24, 81, 0.5],
    [24.5, 79, 0.5],
    [25, 76, 0.5],
    [25.5, 73, 0.5],
    [26, 76, 0.5],
    [26.5, 77, 0.25],
    [26.75, 76, 0.25],
    [27, 73, 1],
    [28, 74, 0.75],
    [29, 69, 0.75],
    [30, 74, 1.5],
  ];
  const ch = [
      [62, 65, 69],
      [61, 64, 69],
      [58, 62, 65],
      [61, 64, 67],
      [62, 65, 69],
      [58, 62, 67],
      [57, 61, 64],
      [57, 62, 65],
    ],
    rt = [38, 45, 34, 45, 38, 43, 45, 38],
    H = [],
    B = [],
    D = [];
  ch.forEach((c, b) => {
    for (const o of [1, 3]) c.forEach((p) => H.push(createNote(b * 4 + o, 0.4, p, 0.6)));
    for (let q = 0; q < 4; q++) {
      B.push(createNote(b * 4 + q, 0.45, rt[b] + (q % 2 ? 7 : 0), 0.85));
      if (q === 3) B.push(createNote(b * 4 + 3.5, 0.4, rt[b] + 12, 0.7));
    }
    for (let e = 0; e < 8; e++) D.push(createNote(b * 4 + e / 2, 0.25, e === 7 && b % 2 ? 4 : 3, e % 2 ? 0.5 : 0.7));
    for (const k of [0, 2, 2.5]) D.push(createNote(b * 4 + k, 0.25, 0, 0.9));
    for (const s of [1, 3]) D.push(createNote(b * 4 + s, 0.25, 1, 0.8));
  });
  return {
    name: 'Demo tune',
    bpm: 138,
    sources: [],
    bpb: 4,
    key: { root: 2, minor: true },
    loop: { on: false, a: 0, b: 16 },
    demo: true,
    tracks: [
      createTrack(
        'Melody',
        'synth',
        'chip25',
        TRACK_COLORS[0],
        mel.map(([s, p, l]) => createNote(s, l, p, 0.85)),
        { echo: 0.25, role: 'melody' },
      ),
      createTrack('Chords', 'synth', 'epiano', TRACK_COLORS[1], H, { space: 0.25, role: 'chords' }),
      createTrack('Bass', 'synth', 'tri', TRACK_COLORS[2], B, { vol: 0.75, role: 'bass' }),
      createTrack('Drums', 'drums', 'punch', TRACK_COLORS[3], D, { role: 'drums' }),
    ],
  };
}
