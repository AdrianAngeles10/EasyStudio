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
  /* the start window */
  video: '<path d="M2 3.500h14v11H2z" /><path class="full" d="M7.300 6.500l4.200 2.500-4.200 2.500z" />',
  people:
    '<circle cx="6.500" cy="6" r="2.700" /><path d="M1.800 15c0-6 9.400-6 9.400 0M11.500 3.600a2.700 2.700 0 0 1 0 4.800M13.300 10.700c1.900.6 2.900 2.100 2.900 4.300" />',
  dice: '<path d="M3 3h12v12H3z" /><g class="full bare"><circle cx="6.200" cy="6.200" r="1.200" /><circle cx="11.800" cy="6.200" r="1.200" /><circle cx="9" cy="9" r="1.200" /><circle cx="6.200" cy="11.800" r="1.200" /><circle cx="11.800" cy="11.800" r="1.200" /></g>',
  empty: '<path d="M4 2h7l3 3v11H4zM9 7.500v5M6.500 10h5" />',
  cup: '<path d="M3 8h9v4a3.500 3.500 0 0 1-3.500 3.500h-2A3.500 3.500 0 0 1 3 12zM12 9h1.200a2 2 0 0 1 0 4H12M6 2.500c-.8 1 .8 2 0 3M9 2.500c-.8 1 .8 2 0 3" />',
  mountain: '<path d="M1.500 15L7 5l3 5.300L12 7l4.500 8zM5.300 8.100L7 9.300l1.600-1.400" />',
  skull:
    '<path d="M5.500 12.500C3.500 11.500 3 10 3 8.300 3 4.800 5.700 2.500 9 2.500s6 2.300 6 5.800c0 1.700-.5 3.200-2.500 4.200v3h-7zM8 15.500v-2M10 15.500v-2" /><g class="full bare"><circle cx="6.700" cy="8.500" r="1.400" /><circle cx="11.300" cy="8.500" r="1.400" /></g>',
  ghost:
    '<path d="M3.500 15.500V8a5.500 5.500 0 0 1 11 0v7.500l-1.900-1.700-1.800 1.700L9 13.800l-1.800 1.700-1.800-1.700z" /><g class="full bare"><circle cx="7" cy="8" r="1.200" /><circle cx="11" cy="8" r="1.200" /></g>',
  mask: '<path d="M1.500 6.500c2.500-1.300 5-1 7.500.3 2.500-1.300 5-1.600 7.500-.3 0 3.500-1.200 6-3.700 6-1.900 0-2.600-1.700-3.800-1.700s-1.900 1.700-3.800 1.700c-2.500 0-3.700-2.500-3.700-6zM4.500 8.600h2.200M11.300 8.600h2.200" />',
  balloon:
    '<path d="M9 11.500c-2.600 0-4.500-2.300-4.500-5A4.400 4.400 0 0 1 9 2a4.400 4.400 0 0 1 4.500 4.500c0 2.700-1.900 5-4.500 5zM8 13h2l-1-1.500zM9 13c0 1.500-1.500 1.500-1 3.500M11.300 6A2.300 2.300 0 0 0 9.500 4.200" />',
  gamepad:
    '<path d="M5.500 5h7c2.500 0 3.500 2.500 3.800 6.500.1 2.300-2 2.800-3 1.200L12 11H6l-1.300 1.700c-1 1.600-3.100 1.100-3-1.200C2 7.500 3 5 5.500 5zM6 6.700v2.600M4.700 8h2.600" /><g class="full bare"><circle cx="11.300" cy="8.800" r=".9" /><circle cx="13" cy="7.200" r=".9" /></g>',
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
