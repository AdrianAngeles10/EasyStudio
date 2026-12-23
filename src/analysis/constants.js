/* what the pitch model expects: 22050 samples a second, in overlapping windows of about two seconds */
export const MODEL_RATE = 22050,
  MODEL_HOP = 256,
  WINDOW = MODEL_RATE * 2 - MODEL_HOP,
  OVERLAP = 30 * MODEL_HOP,
  STEP = WINDOW - OVERLAP,
  PADDING = OVERLAP / 2;

export const FRAMES_PER_SECOND = MODEL_RATE / MODEL_HOP,
  BAND_COUNT = 13; // from boom to fizz, for drums

/* lets the browser update the page in the middle of long work */
export const nextTask = () => new Promise((r) => setTimeout(r));
