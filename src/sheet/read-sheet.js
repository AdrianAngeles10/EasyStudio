/* Reads a picture of sheet music, from pixels to the symbols on every staff. */
import { findStaves } from './find-staves.js';
import { spotSymbols } from './spot-symbols.js';

/**
 * @param pixels  what getImageData() returns
 * @param tell    gets a message and how far along it is, 0 to 1
 * @returns the staves of the page, each with its symbols, or null when it was stopped
 */
export async function readSheet(pixels, tell, stopped) {
  tell('Looking for the staff lines…', 0.05);
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the message appear
  const { staves } = findStaves(pixels);
  if (!staves.length) return [];
  tell('Reading the notes…', 0.15);
  const symbols = await spotSymbols(
    staves.map((staff) => staff.strip),
    (p) => tell('Reading the notes…', 0.15 + p * 0.85),
    stopped,
  );
  return symbols && staves.map(({ system, toPage }, i) => ({ system, toPage, symbols: symbols[i] }));
}
