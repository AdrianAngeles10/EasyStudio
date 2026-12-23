export const DRUM_NAMES = ['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom', 'Crash'];

/* A kit is one list of layers per drum, in the order above.
   T: a tone from one pitch to another   (from, to, slide time, level, length, wave)
   H: filtered noise                     (filter, pitch, Q, level, length, start) */
const tone = (a, b, fall, l, d, ty = 'sine') => ({ a, b, fall, l, d, ty }),
  hiss = (ty, f, q, l, d, at = 0) => ({ hiss: 1, ty, f, q, l, d, at });

const clap = (f, l, d) => [0, 0.011, 0.024].map((a) => hiss('bandpass', f, 1.1, l, a > 0.02 ? d : 0.012, a)),
  shimmer = (l, d, ty) => [2310, 3170, 4090, 5230].map((f) => tone(f, f * 0.995, 1, l, d, ty));

export const DRUM_KITS = {
  punch: {
    name: 'Punchy kit',
    d: [
      [tone(160, 45, 0.07, 0.95, 0.3), hiss('highpass', 1500, 0.5, 0.18, 0.02)],
      [tone(230, 150, 0.05, 0.4, 0.12, 'triangle'), hiss('highpass', 1100, 0.5, 0.5, 0.17)],
      clap(1500, 0.7, 0.16),
      [hiss('highpass', 8000, 0.7, 0.3, 0.045)],
      [hiss('highpass', 7000, 0.7, 0.25, 0.28)],
      [tone(190, 85, 0.16, 0.75, 0.3)],
      [...shimmer(0.05, 1.1), hiss('highpass', 3500, 0.4, 0.34, 1.3)],
    ],
  },
  chip: {
    name: 'Chip kit',
    crunch: 1,
    d: [
      [tone(220, 45, 0.09, 0.95, 0.3, 'triangle'), hiss('highpass', 1500, 0.5, 0.18, 0.02)],
      [tone(230, 150, 0.05, 0.4, 0.12, 'triangle'), hiss('highpass', 600, 0.5, 0.32, 0.17)],
      clap(1500, 0.7, 0.16),
      [hiss('highpass', 6000, 0.7, 0.3, 0.045)],
      [hiss('highpass', 7000, 0.7, 0.25, 0.28)],
      [tone(190, 85, 0.16, 0.75, 0.3, 'triangle')],
      [...shimmer(0.05, 1.1, 'square'), hiss('highpass', 2500, 0.4, 0.34, 1.3)],
    ],
  },
  kitchen: {
    name: 'Kitchen kit',
    d: [
      [tone(130, 45, 0.07, 0.95, 0.18), hiss('highpass', 1500, 0.5, 0.3, 0.02)],
      [tone(420, 300, 0.03, 0.5, 0.09, 'triangle'), hiss('bandpass', 2600, 1, 0.6, 0.1)],
      [tone(1250, 950, 0.02, 0.6, 0.07, 'triangle')],
      [tone(3400, 3100, 0.02, 0.16, 0.05, 'triangle'), hiss('highpass', 8000, 0.7, 0.3, 0.045)],
      [tone(2100, 2080, 0.3, 0.16, 0.5), tone(3370, 3350, 0.3, 0.1, 0.35), hiss('highpass', 7000, 0.7, 0.25, 0.28)],
      [tone(300, 210, 0.16, 0.75, 0.3)],
      [...shimmer(0.05, 1.1), hiss('highpass', 3500, 0.4, 0.22, 1.3)],
    ],
  },
  rock: {
    name: 'Rock kit',
    d: [
      [tone(120, 52, 0.05, 0.95, 0.24), hiss('bandpass', 3200, 0.8, 0.4, 0.015), hiss('lowpass', 300, 0.5, 0.5, 0.06)],
      [
        tone(196, 170, 0.04, 0.55, 0.16, 'triangle'),
        tone(330, 300, 0.03, 0.2, 0.08),
        hiss('highpass', 700, 0.5, 0.6, 0.24),
      ],
      clap(1300, 0.7, 0.2),
      [tone(5200, 5150, 0.1, 0.03, 0.06, 'square'), hiss('highpass', 7000, 0.7, 0.34, 0.06)],
      [tone(5200, 5150, 0.3, 0.03, 0.3, 'square'), hiss('highpass', 6000, 0.7, 0.3, 0.42)],
      [tone(150, 88, 0.12, 0.85, 0.42), hiss('bandpass', 1200, 0.7, 0.2, 0.03)],
      [...shimmer(0.06, 1.6), hiss('highpass', 2800, 0.4, 0.42, 1.8)],
    ],
  },
  trap: {
    name: '808 kit',
    d: [
      [tone(150, 42, 0.06, 1, 0.75)],
      [tone(240, 190, 0.03, 0.45, 0.11), tone(480, 380, 0.03, 0.2, 0.06), hiss('highpass', 1800, 0.5, 0.4, 0.13)],
      clap(1200, 0.85, 0.22),
      [tone(8200, 8100, 0.1, 0.05, 0.04, 'square'), hiss('highpass', 9500, 0.8, 0.26, 0.03)],
      [tone(8200, 8100, 0.3, 0.05, 0.3, 'square'), hiss('highpass', 8500, 0.8, 0.22, 0.34)],
      [tone(140, 72, 0.1, 0.85, 0.5)],
      [...shimmer(0.05, 1.3, 'square'), hiss('highpass', 5000, 0.5, 0.24, 1.2)],
    ],
  },
  house: {
    name: 'Dance kit',
    d: [
      [tone(210, 50, 0.045, 1, 0.34), hiss('highpass', 3000, 0.5, 0.22, 0.008)],
      [tone(210, 170, 0.03, 0.4, 0.1, 'triangle'), hiss('highpass', 1500, 0.5, 0.5, 0.15)],
      clap(1700, 0.9, 0.26),
      [hiss('highpass', 9000, 0.8, 0.36, 0.04)],
      [hiss('highpass', 7500, 0.8, 0.36, 0.26)],
      [tone(230, 110, 0.1, 0.75, 0.26)],
      [...shimmer(0.04, 1.4), hiss('highpass', 4500, 0.4, 0.4, 1.6)],
    ],
  },
  lofi: {
    name: 'Dusty kit',
    d: [
      [tone(115, 50, 0.06, 0.9, 0.2), hiss('lowpass', 700, 0.5, 0.3, 0.04)],
      [tone(205, 160, 0.05, 0.4, 0.1, 'triangle'), hiss('bandpass', 1700, 0.6, 0.7, 0.13)],
      [hiss('bandpass', 1100, 0.9, 0.8, 0.09)],
      [hiss('bandpass', 5200, 1, 0.42, 0.035)],
      [hiss('bandpass', 4800, 0.9, 0.36, 0.2)],
      [tone(160, 90, 0.1, 0.7, 0.2)],
      [hiss('bandpass', 4200, 0.5, 0.45, 0.8)],
    ],
  },
  brush: {
    name: 'Jazz brushes',
    d: [
      [tone(95, 55, 0.04, 0.7, 0.22)],
      [hiss('bandpass', 2400, 0.5, 0.45, 0.22), hiss('highpass', 4000, 0.5, 0.14, 0.12)],
      [tone(1750, 1650, 0.02, 0.4, 0.04, 'triangle')],
      [hiss('highpass', 7500, 0.6, 0.2, 0.07)],
      [tone(4100, 4080, 0.5, 0.05, 0.6), hiss('highpass', 6500, 0.6, 0.16, 0.5)],
      [tone(135, 100, 0.1, 0.6, 0.35)],
      [...shimmer(0.05, 2), hiss('highpass', 5000, 0.4, 0.18, 1.8)],
    ],
  },
  epic: {
    name: 'Giant drums',
    d: [
      [tone(90, 38, 0.1, 1, 0.9), hiss('lowpass', 400, 0.5, 0.7, 0.12)],
      [tone(170, 120, 0.06, 0.7, 0.4), hiss('bandpass', 1400, 0.4, 0.6, 0.4)],
      clap(900, 0.9, 0.4),
      [tone(900, 850, 0.02, 0.3, 0.05, 'triangle'), hiss('highpass', 5000, 0.6, 0.2, 0.05)],
      [hiss('highpass', 4000, 0.5, 0.3, 0.6)],
      [tone(120, 62, 0.12, 1, 0.8), hiss('lowpass', 600, 0.5, 0.4, 0.08)],
      [...shimmer(0.07, 2.4), hiss('highpass', 1800, 0.3, 0.45, 2.6)],
    ],
  },
  bells: {
    name: 'Bell kit',
    d: [
      [tone(140, 55, 0.06, 0.9, 0.26), hiss('lowpass', 500, 0.5, 0.3, 0.04)],
      [tone(220, 180, 0.04, 0.3, 0.08, 'triangle'), hiss('highpass', 1800, 0.5, 0.4, 0.3)],
      [tone(1900, 1700, 0.02, 0.5, 0.06, 'triangle'), tone(2850, 2600, 0.02, 0.2, 0.04)],
      [tone(5300, 5290, 0.1, 0.07, 0.12), tone(6420, 6400, 0.1, 0.06, 0.1), tone(7600, 7590, 0.1, 0.05, 0.08)],
      [
        tone(5300, 5290, 0.4, 0.08, 0.5),
        tone(6420, 6400, 0.4, 0.07, 0.45),
        tone(7600, 7590, 0.4, 0.06, 0.4),
        hiss('highpass', 9000, 0.8, 0.1, 0.3),
      ],
      [tone(260, 170, 0.1, 0.7, 0.24)],
      [
        tone(2093, 2090, 1, 0.13, 1.8),
        tone(4186, 4180, 1, 0.07, 1.2),
        tone(5588, 5580, 1, 0.06, 1),
        hiss('highpass', 6000, 0.5, 0.16, 1.2),
      ],
    ],
  },
  toybox: {
    name: 'Toy box kit',
    d: [
      [tone(260, 110, 0.05, 0.8, 0.12, 'triangle')],
      [tone(600, 480, 0.02, 0.4, 0.06, 'square'), hiss('bandpass', 3800, 1.2, 0.4, 0.07)],
      [tone(900, 1500, 0.05, 0.4, 0.08)],
      [tone(6000, 5800, 0.02, 0.14, 0.03, 'triangle')],
      [tone(3000, 3000, 0.1, 0.16, 0.3), tone(4510, 4500, 0.1, 0.1, 0.22)],
      [tone(420, 280, 0.08, 0.6, 0.16, 'triangle')],
      [tone(1568, 1568, 1, 0.16, 0.7), tone(2350, 2350, 1, 0.12, 0.6), tone(3730, 3730, 1, 0.08, 0.5)],
    ],
  },
  robot: {
    name: 'Factory kit',
    crunch: 1,
    d: [
      [tone(180, 40, 0.05, 0.95, 0.26, 'square'), hiss('lowpass', 900, 0.5, 0.4, 0.05)],
      [tone(310, 120, 0.04, 0.4, 0.12, 'sawtooth'), hiss('bandpass', 1900, 0.8, 0.6, 0.2)],
      [tone(820, 810, 0.1, 0.3, 0.14, 'square'), tone(1230, 1220, 0.1, 0.2, 0.1, 'square')],
      [tone(4700, 2400, 0.02, 0.16, 0.03, 'square'), hiss('highpass', 7000, 0.8, 0.16, 0.03)],
      [hiss('bandpass', 6200, 2, 0.4, 0.3)],
      [tone(240, 60, 0.12, 0.6, 0.26, 'sawtooth')],
      [
        tone(1370, 1340, 1, 0.08, 0.9, 'square'),
        tone(2110, 2080, 1, 0.06, 0.8, 'square'),
        hiss('highpass', 3000, 0.5, 0.3, 1.2),
      ],
    ],
  },
};
