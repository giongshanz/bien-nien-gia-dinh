// Language and appearance. The interface is written in English; `t()` returns the Vietnamese
// version when the visitor has chosen Tiếng Việt. Reading `lang` during render subscribes a
// component, so switching language re-renders everything in place.

import { signal } from '@preact/signals';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { VI } from './vi.js';

/** The first theme is the one a new visitor sees. */
export const THEMES = [
  { id: 'spring', name: 'Spring morning', swatch: ['#ffb8a1', '#ffcb52', '#ff8a66', '#ffe3b0'] },
  { id: 'sunny', name: 'Full sun', swatch: ['#ffc94a', '#ff7f50', '#ffb59e', '#ffa63d'] },
  { id: 'evening', name: 'Evening', swatch: ['#6d2436', '#7d4a12', '#8a3426', '#3b1429'] },
];
/** What earlier versions of the app remembered. */
const FORMER = { tet: 'spring', darkroom: 'evening' };
const themeId = (id) => FORMER[id] || id;

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem('fc:prefs') || '{}');
  } catch {
    return {};
  }
}

const saved = readSaved();
// Nothing remembered: the language the page was written in (the family's website is in Vietnamese).
export const lang = signal((saved.lang || globalThis.document?.documentElement.lang) === 'vi' ? 'vi' : 'en');
// `chosen` marks a theme somebody picked; earlier versions also stored the default.
export const theme = signal(saved.chosen && THEMES.some((x) => x.id === themeId(saved.theme)) ? themeId(saved.theme) : THEMES[0].id);
let chosen = !!saved.chosen;

/** Apply preferences to the page (and remember them for the next first paint). */
export function applyPrefs(p = {}) {
  if (p.lang === 'vi' || p.lang === 'en') lang.value = p.lang;
  if (THEMES.some((x) => x.id === themeId(p.theme))) { theme.value = themeId(p.theme); chosen = true; }
  document.documentElement.lang = lang.value;
  document.documentElement.dataset.theme = theme.value;
  document.title = t('The Family Chronicles');
  try {
    localStorage.setItem('fc:prefs', JSON.stringify({ lang: lang.value, theme: theme.value, chosen }));
  } catch { /* private mode: nothing to remember */ }
}

/** Translate an interface string. `{name}` placeholders are filled from `params`. */
export function t(s, params) {
  let out = lang.value === 'vi' ? (VI[s] ?? s) : s;
  if (params) out = out.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  return out;
}

export const locale = () => (lang.value === 'vi' ? 'vi-VN' : 'en-GB');

/** "3 photographs" / "3 ảnh". Vietnamese nouns do not change in the plural. */
export function plural(n, one, many = `${one}s`) {
  const num = Number(n).toLocaleString(locale());
  if (lang.value === 'vi') return `${num} ${VI[one] ?? one}`;
  return `${num} ${n === 1 ? one : many}`;
}

/** A fuzzy date in the visitor's language. */
export const fdate = (edtf, opts = {}) => E.format(edtf, { ...opts, lang: lang.value });
/** A date as it is said inside a sentence: "12 February 1962", "năm 1962", "tháng 2 năm 1962". */
export function spoken(edtf) {
  const text = edtf ? fdate(edtf) : '';
  if (lang.value !== 'vi' || !text) return text;
  return /^\d{4}$/.test(text) ? `năm ${text}` : text[0].toLowerCase() + text.slice(1);
}
export const precisionText = (edtf) => E.describePrecision(edtf, lang.value);

/** "29 November" / "29 tháng 11". */
export function dayMonth(d = new Date()) {
  return lang.value === 'vi' ? `${d.getDate()} tháng ${d.getMonth() + 1}` : `${d.getDate()} ${E.MONTHS[d.getMonth()]}`;
}

export function monthName(m) {
  return lang.value === 'vi' ? `tháng ${m}` : E.MONTHS[m - 1];
}

/** A calendar date written out: "29 November 2025" / "29 tháng 11 năm 2025". */
export function longDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return lang.value === 'vi'
    ? `${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()}`
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function dateTime(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const hm = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return lang.value === 'vi' ? `${hm}, ${longDate(d)}` : `${longDate(d)} at ${hm}`;
}
