// Language and appearance. The interface is written in English; `t()` returns the Vietnamese
// version when the visitor has chosen Tiếng Việt. Reading `lang` during render subscribes a
// component, so switching language re-renders everything in place.

import { signal } from '@preact/signals';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { VI } from './vi.js';

/** The first theme is the one a new visitor sees. */
export const THEMES = [
  { id: 'tet', name: 'Tết', note: 'Ivory paper, lucky red and gold, peach and apricot blossoms. Bright, warm and festive.', swatch: ['#fff8ea', '#b8212a', '#f3b92f', '#f07a99'], bar: '#b81e25' },
  { id: 'darkroom', name: 'Darkroom', note: 'Dark rooms, glowing prints, brass labels. For quiet evenings.', swatch: ['#0b0a09', '#221f1b', '#c9a46a', '#ede6d8'], bar: '#0b0a09' },
];

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem('fc:prefs') || '{}');
  } catch {
    return {};
  }
}

const saved = readSaved();
export const lang = signal(saved.lang === 'vi' ? 'vi' : 'en');
// `chosen` marks a theme somebody picked; earlier versions also stored the default.
export const theme = signal(saved.chosen && THEMES.some((x) => x.id === saved.theme) ? saved.theme : THEMES[0].id);
let chosen = !!saved.chosen;

/** Apply preferences to the page (and remember them for the next first paint). */
export function applyPrefs(p = {}) {
  if (p.lang === 'vi' || p.lang === 'en') lang.value = p.lang;
  if (THEMES.some((x) => x.id === p.theme)) { theme.value = p.theme; chosen = true; }
  document.documentElement.lang = lang.value;
  document.documentElement.dataset.theme = theme.value;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find((x) => x.id === theme.value).bar);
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

// The sexagenary cycle used for Vietnamese years: Bính Ngọ (2026), Đinh Mùi (2027)…
const STEMS = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
const BRANCHES = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
// The Vietnamese zodiac has the Buffalo and the Cat where the Chinese one has the Ox and the Rabbit.
const ANIMALS = ['Rat', 'Buffalo', 'Tiger', 'Cat', 'Dragon', 'Snake', 'Horse', 'Goat', 'Monkey', 'Rooster', 'Dog', 'Pig'];

export function canChi(year) {
  const i = (((year - 4) % 60) + 60) % 60;
  return { name: `${STEMS[i % 10]} ${BRANCHES[i % 12]}`, animal: ANIMALS[i % 12] };
}

/** The spring being celebrated or awaited: this year's in January and February, next year's after. */
export function comingSpring(now = new Date()) {
  const year = now.getMonth() <= 1 ? now.getFullYear() : now.getFullYear() + 1;
  return { year, ...canChi(year) };
}
