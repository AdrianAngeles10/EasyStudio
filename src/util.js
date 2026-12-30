export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/* 60 is C4 */
export const pitchName = (p) => NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1);

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const TRACK_COLORS = ['#74b9e8', '#f2b64c', '#8fce7e', '#f07f6e', '#5fcbb8', '#b9a1ec', '#ee9abb', '#b9b6b1'];

export const formatTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'),
  /* to a tenth of a second, or a hundredth where that matters: 1:05.3 */
  formatCut = (s) => {
    const hundredths = Math.round(s * 100);
    const seconds = ((hundredths % 6000) / 100).toFixed(hundredths % 10 ? 2 : 1);
    return Math.floor(hundredths / 6000) + ':' + seconds.padStart(hundredths % 10 ? 5 : 4, '0');
  },
  parseTime = (v) => {
    const p = String(v).split(':').map(Number);
    return p.some(isNaN) ? NaN : p.reduce((a, b) => a * 60 + b, 0);
  };

/* the name of a file without .mp3 or the like */
export const withoutEnding = (fileName) => fileName.replace(/(.)\.[^.]+$/, '$1');
