// Big plump words that always fit the piece they stand on: finds the largest size, and where to
// break the lines, by measuring the real letters.

import { signal } from '@preact/signals';

const FAMILY = "'Banh Vong', 'Nunito Variable', 'Segoe UI', sans-serif";
const g = document.createElement('canvas').getContext('2d');
const widths = new Map();

/** 0 until the letters have arrived (or are too long in coming). Nothing is laid out before that, and
    components that measure words read it, so they measure again if the letters come later still. */
export const letters = signal(0);
const arrived = () => { widths.clear(); letters.value++; };
Promise.all([document.fonts?.load("40px 'Banh Vong'", 'Nhà ộ'), document.fonts?.load("800 16px 'Nunito Variable'", 'Nhà ộ')]).then(arrived, arrived);
setTimeout(() => { if (!letters.value) arrived(); }, 1500);

/** The width of a line of plump letters at a size of 1 px. */
export function widthOf(text) {
  if (!widths.has(text)) {
    g.font = `400 100px ${FAMILY}`;
    widths.set(text, g.measureText(text).width / 100);
  }
  return widths.get(text);
}

/** The width of a line of ordinary letters, such as the words on a button. */
export function labelWidth(text, size = 16) {
  letters.value;
  g.font = `800 ${size}px 'Nunito Variable', 'Segoe UI', sans-serif`;
  return g.measureText(text).width;
}

/** All ways to put words on n lines, keeping their order. */
function* breaks(words, n) {
  if (n === 1) { yield [words.join(' ')]; return; }
  for (let i = 1; i <= words.length - n + 1; i++) {
    for (const rest of breaks(words.slice(i), n - 1)) yield [words.slice(0, i).join(' '), ...rest];
  }
}

/**
 * The largest size at which `text` fits a box of w by h, and its lines.
 * Below `min` the words keep that size and the page wraps them as it can.
 */
export function fit(text, w, h, { max = 200, min = 18, lines = 3, leading = 1.06 } = {}) {
  letters.value; // measured again once the letters are there
  const words = String(text).trim().split(/\s+/);
  let best = null;
  for (let n = 1; n <= Math.min(lines, words.length); n++) {
    if (n > 1 && words.length > 14) break;
    for (const rows of breaks(words, n)) {
      const wide = Math.max(...rows.map(widthOf));
      const size = Math.min(max, w / wide, h / (n * leading));
      // one more line has to earn its place; among equals the more even lines win
      const wins = !best || size > best.size * (rows.length > best.rows.length ? 1.12 : 1.001) || (rows.length === best.rows.length && size > best.size * 0.999 && wide < best.wide);
      if (wins) best = { size, rows, wide };
    }
  }
  if (best.size >= min) return { size: Math.floor(best.size), rows: best.rows };
  return { size: min, rows: [words.join(' ')] };
}
