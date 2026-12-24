// Finding words the way a Vietnamese family types them: with or without their marks, and a whole word
// before a part of one. "hoa" is Hoa, and not "khoảng" or "điện thoại".

import { fold } from '/bien-nien-gia-dinh/shared/edtf.js';

const line = (s) => ` ${(s.match(/[\p{L}\p{N}]+/gu) || []).join(' ')} `;

/** A text, ready to be looked through. */
export const readable = (text) => ({ own: line(text.normalize('NFC').toLowerCase()), bare: line(fold(text)) });

/**
 * What somebody typed, as a function that says how well a readable text answers it: 3 word for word
 * with the marks they typed, 2 as whole words, 1 as the beginnings of words, 0 not at all.
 * Null when there is nothing to look for.
 */
export function asking(q) {
  const { own, bare } = readable(q);
  if (!bare.trim()) return null;
  const [typed, plain] = [own, bare].map((s) => s.trim().split(' '));
  const marked = own !== bare;
  return (text) => {
    if (marked && typed.every((w) => text.own.includes(` ${w} `))) return 3;
    if (plain.every((w) => text.bare.includes(` ${w} `))) return 2;
    return plain.every((w) => text.bare.includes(` ${w}`)) ? 1 : 0;
  };
}

/** The items that answer best, in their own order: beginnings of words only where no whole word is found. */
export function best(items, rate) {
  const rated = items.map(rate);
  const top = Math.max(1, ...new Set(rated));
  return items.filter((_, i) => rated[i] === top);
}

/** Everything that answers, the best first. */
export function ranked(items, rate) {
  return items.map((x) => [rate(x), x]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
}
