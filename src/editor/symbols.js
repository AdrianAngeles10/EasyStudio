/* One little drawing for each part of a song, so that the same symbol means the same thing everywhere. */
import { INSTRUMENTS } from '../audio/instruments.js';

const SYMBOLS = {
  /* one note */
  melody:
    '<ellipse class="full" cx="6.500" cy="13.500" rx="2.700" ry="2.100" /><path d="M9.200 13.500V3c.4 2.600 4.300 2.700 4.300 6.300" />',
  /* three notes at once */
  chords:
    '<g class="full bare"><ellipse cx="6.600" cy="14.600" rx="3.200" ry="1.750" /><ellipse cx="6.600" cy="9.900" rx="3.200" ry="1.750" /><ellipse cx="6.600" cy="5.200" rx="3.200" ry="1.750" /></g><path d="M10.200 14.600V1.800" />',
  /* a bass guitar */
  bass: '<path d="M8 8.200C6.500 7 5.400 8 5 9.200c-.3 1-2.800 1-2.800 3.700 0 1.800 1.200 3 3 3 2.600 0 2.600-2.500 3.600-2.900C10 12.500 11 11.400 9.800 10zM8.900 9.100L14.500 3.500M13.300 2.500l2.200 2.200" />',
  /* a drum and its sticks */
  drums:
    '<ellipse cx="9" cy="9" rx="6" ry="2.200" /><path d="M3 9v4.500c0 1.200 2.700 2.200 6 2.200s6-1 6-2.200V9M8 8.500L3.500 2.500M10 8.500l4.500-6" />',
  /* long, slow waves */
  pad: '<path d="M2 6c2.300-3 4.700-3 7 0s4.700 3 7 0M2 12c2.300-3 4.700-3 7 0s4.700 3 7 0" />',
  sparkle:
    '<path d="M8 3c.6 4 2 5.400 6 6-4 .6-5.400 2-6 6-.6-4-2-5.400-6-6 4-.6 5.400-2 6-6zM14.500 2v3M13 3.500h3" />',
  /* piano keys */
  instrument:
    '<path d="M2.500 3.500h13v11h-13zM6.800 9.500v5M11.200 9.500v5" /><path class="full" d="M5.800 3.500h2v6h-2zM10.200 3.500h2v6h-2z" />',
  /* a recording */
  sound: '<path d="M2.500 7.500v3M5.700 4.500v9M9 2.500v13M12.300 5.500v7M15.500 7.500v3" />',
  voice:
    '<path d="M9 2.500a2.200 2.200 0 0 1 2.200 2.200v4a2.200 2.200 0 0 1-4.400 0v-4A2.200 2.200 0 0 1 9 2.500zM4 8.500a5 5 0 0 0 10 0M9 13.500V16" />',
  /* a voice with a note in it */
  hum: '<path d="M2.500 2.500h13v10H8.500l-3.500 3v-3H2.500z" /><circle class="full bare" cx="7.800" cy="9.300" r="1.700" /><path d="M9.300 9.300V5l2.200 1.200" />',
  /* a page of music */
  song: '<path d="M4 2.500h7l3 3v10H4zM11 2.500v3h3" /><circle class="full" cx="7.700" cy="12.200" r="1.300" /><path d="M9 12.200V7.500l2 1" />',
  mood: '<circle cx="9" cy="9" r="6.500" /><path d="M6 10.500c1.300 2.300 4.700 2.300 6 0M6.800 6.800v.4M11.200 6.800v.4" />',
};
const ALSO = { melody2: 'melody', beat: 'drums' };

export const symbol = (name) =>
  `<svg class="line symbol" viewBox="0 0 18 18" aria-hidden="true">${SYMBOLS[ALSO[name] ?? name]}</svg>`;

/* which symbol suits a track. source is where its sound came from, if it has one */
export function symbolFor(track, source) {
  if (track.type === 'drums' || track.part === 'drums') return 'drums';
  if (track.type === 'audio') return source?.kind === 'voice' ? 'voice' : 'sound';
  const role = ALSO[track.role] ?? track.role;
  if (SYMBOLS[role]) return role;
  return /bass$/i.test(INSTRUMENTS[track.inst]?.g) ? 'bass' : 'instrument';
}
