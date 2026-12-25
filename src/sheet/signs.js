/* Every sign of sheet music, drawn here as shapes so that no music font is needed. One unit is the space between two
   staff lines, and y grows downwards. */

const round = (v) => Math.round(v * 1000) / 1000;

/* a brush stroke through [x, y, width] points, thicker in some places than in others */
function brush(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  const left = [];
  const right = [];
  const PIECES = 10;
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < PIECES + (i === points.length - 2 ? 1 : 0); k++) {
      const t = k / PIECES;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const curve = (n) =>
        0.5 *
        (2 * b[n] +
          (c[n] - a[n]) * t +
          (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t +
          (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      const slope = (n) =>
        0.5 *
        (c[n] -
          a[n] +
          2 * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t +
          3 * (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t);
      const [dx, dy] = [slope(0), slope(1)];
      const length = Math.hypot(dx, dy) || 1;
      const half = curve(2) / 2;
      left.push([curve(0) - (dy / length) * half, curve(1) + (dx / length) * half]);
      right.push([curve(0) + (dy / length) * half, curve(1) - (dx / length) * half]);
    }
  return 'M' + [...left, ...right.reverse()].map(([x, y]) => `${round(x)} ${round(y)}`).join('L') + 'Z';
}

const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/* a leaning oval, with a hole for the longer notes */
function oval(rx, ry, angle, hole) {
  const ring = (a, b, turn, sweep) => {
    const x = a * Math.cos(turn);
    const y = a * Math.sin(turn);
    const degrees = (turn * 180) / Math.PI;
    const arc = (to) => `A${a} ${b} ${round(degrees)} 1 ${sweep} ${round(to * x)} ${round(to * y)}`;
    return `M${round(-x)} ${round(-y)}${arc(1)}${arc(-1)}Z`;
  };
  return ring(rx, ry, angle, 1) + (hole ? ring(hole[0], hole[1], hole[2], 0) : '');
}

const treble =
  brush([
    [-0.3, 0.42, 0.06],
    [-0.52, 0.02, 0.14],
    [-0.12, -0.56, 0.24],
    [0.52, -0.6, 0.3],
    [0.98, 0.0, 0.26],
    [0.66, 0.78, 0.2],
    [-0.1, 0.98, 0.2],
    [-0.98, 0.58, 0.34],
    [-1.2, -0.42, 0.36],
    [-0.62, -1.52, 0.32],
    [0.2, -2.4, 0.32],
    [0.72, -3.3, 0.3],
    [0.68, -4.12, 0.18],
    [0.42, -4.42, 0.08],
    [0.08, -3.9, 0.2],
    [0.0, -3.1, 0.24],
    [0.16, -1.9, 0.17],
    [0.42, -0.2, 0.15],
    [0.62, 1.2, 0.15],
    [0.56, 2.1, 0.14],
    [0.08, 2.52, 0.12],
    [-0.46, 2.34, 0.1],
  ]) + dot(-0.36, 2.0, 0.36);

const bass =
  brush([
    [-1.1, 2.62, 0.05],
    [-0.1, 2.0, 0.16],
    [0.72, 0.98, 0.34],
    [0.82, -0.12, 0.42],
    [0.36, -0.92, 0.22],
    [-0.32, -0.98, 0.12],
    [-0.94, -0.5, 0.14],
    [-0.98, 0.02, 0.16],
  ]) +
  dot(-0.68, 0.04, 0.38) +
  dot(1.48, -0.5, 0.21) +
  dot(1.48, 0.5, 0.21);

const flat =
  'M-0.42 -1.75H-0.3V-0.28C0.1 -0.62 0.52 -0.5 0.5 -0.08C0.48 0.36 0.02 0.52 -0.42 0.86ZM-0.3 -0.02V0.52C0 0.32 0.2 0.14 0.2 -0.1C0.2 -0.34 -0.12 -0.24 -0.3 -0.02Z';
const sharp =
  'M-0.26 -1.22h0.11v2.7h-0.11ZM0.17 -1.42h0.11v2.7h-0.11ZM-0.48 -0.38L0.5 -0.68V-0.36L-0.48 -0.06ZM-0.48 0.48L0.5 0.18V0.5L-0.48 0.8Z';
const natural =
  'M-0.34 -1.36h0.11V0.7H-0.34ZM0.23 -0.7h0.11V1.36H0.23ZM-0.34 -0.4L0.34 -0.62V-0.32L-0.34 -0.1ZM-0.34 0.4L0.34 0.18V0.48L-0.34 0.7Z';

const restHook = (x, y) =>
  dot(x - 0.42, y - 0.02, 0.24) +
  brush([
    [x - 0.5, y + 0.12, 0.08],
    [x - 0.1, y + 0.24, 0.13],
    [x + 0.42, y - 0.22, 0.05],
  ]);

export const SIGNS = {
  G: treble,
  F: bass,
  drums: 'M-0.6 -1h0.42v2h-0.42ZM0.18 -1h0.42v2h-0.42Z',
  s: sharp,
  f: flat,
  n: natural,
  x: brush([[-0.36, -0.36, 0.16], [0.36, 0.36, 0.16]]) + brush([[-0.36, 0.36, 0.16], [0.36, -0.36, 0.16]]), // prettier-ignore
  ff: null, // two flats next to each other; see draw-score.js
  black: oval(0.68, 0.45, -0.38),
  half: oval(0.7, 0.47, -0.38, [0.6, 0.23, -0.55]),
  whole: oval(0.88, 0.5, 0, [0.44, 0.34, 0.9]),
  cross:
    brush([[-0.5, -0.46, 0.17], [0.5, 0.46, 0.17]]) + brush([[-0.5, 0.46, 0.17], [0.5, -0.46, 0.17]]), // prettier-ignore
  restWhole: 'M-0.62 -1h1.24v0.52h-1.24Z',
  restHalf: 'M-0.62 -0.52h1.24V0h-1.24Z',
  restQuarter: brush([
    [-0.26, -1.42, 0.08],
    [0.3, -0.72, 0.26],
    [-0.12, -0.24, 0.42],
    [-0.16, -0.02, 0.3],
    [0.4, 0.66, 0.12],
    [-0.16, 0.5, 0.3],
    [-0.28, 0.86, 0.26],
    [0.08, 1.36, 0.05],
  ]),
  restEighth: restHook(0, -0.5) + brush([[0.42, -0.72, 0.1], [0.02, 0.98, 0.14]]), // prettier-ignore
  restSixteenth:
    restHook(0.12, -0.5) + restHook(-0.12, 0.5) + brush([[0.54, -0.72, 0.1], [-0.12, 1.98, 0.14]]), // prettier-ignore
  /* hangs from the top of a stem that points up. Upside down it fits a stem that points down */
  flag: brush([
    [0.02, 0.1, 0.12],
    [0.12, 0.62, 0.38],
    [0.58, 1.2, 0.3],
    [0.95, 1.85, 0.17],
    [0.76, 2.8, 0.04],
  ]),
};
