export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/* 60 is C4 */
export const pitchName = (p) => NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1);

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const TRACK_COLORS = ['#7aa2ff', '#ffb35c', '#ffd447', '#ff7f9f', '#5fd0e6', '#b79bff', '#ff8a5c', '#b9c4de'];

export const formatTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'),
  parseTime = (v) => {
    const p = String(v).split(':').map(Number);
    return p.some(isNaN) ? NaN : p.reduce((a, b) => a * 60 + b, 0);
  };
