// Fuzzy dates, stored as a subset of the Library of Congress Extended Date/Time Format (EDTF).
// Shared by the core and the interface.
//
//   1962          a year                 1962-02       a month          1962-02-12   a day
//   1975-22       a season (21 spring, 22 summer, 23 autumn, 24 winter)
//   196X          a decade               19XX          a century
//   1962~         approximate            1962?         uncertain        1962%        both
//   1958/1962     an interval (either side may be any of the above, or ".." for open)
//
// Internally a date becomes a span of fractional years [lo, hi) used for sorting and placement.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
const SEASONS = { 21: 'Spring', 22: 'Summer', 23: 'Autumn', 24: 'Winter' };
// Month spans per season (northern hemisphere); winter runs December to February.
const SEASON_SPAN = { 21: [3, 6], 22: [6, 9], 23: [9, 12], 24: [12, 15] };

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysInYear = (y) => (isLeap(y) ? 366 : 365);
const daysInMonth = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

/** Fractional year at the start of the given day (month may exceed 12 to roll into the next year). */
export function frac(y, m = 1, d = 1) {
  while (m > 12) { m -= 12; y += 1; }
  let doy = d - 1;
  for (let i = 1; i < m; i++) doy += daysInMonth(y, i);
  return y + doy / daysInYear(y);
}

function parsePoint(input) {
  let s = input.trim();
  let approx = false;
  let uncertain = false;
  const q = s.slice(-1);
  if (q === '?' || q === '~' || q === '%') {
    approx = q !== '?';
    uncertain = q !== '~';
    s = s.slice(0, -1);
  }
  let m;
  if ((m = /^(\d{2})XX$/i.exec(s))) {
    const y = Number(m[1]) * 100;
    return { lo: y, hi: y + 100, precision: 'century', y, approx, uncertain };
  }
  if ((m = /^(\d{3})X$/i.exec(s))) {
    const y = Number(m[1]) * 10;
    return { lo: y, hi: y + 10, precision: 'decade', y, approx, uncertain };
  }
  if ((m = /^(\d{4})$/.exec(s))) {
    const y = Number(m[1]);
    return { lo: y, hi: y + 1, precision: 'year', y, approx, uncertain };
  }
  if ((m = /^(\d{4})-(\d{2})$/.exec(s))) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12) {
      return { lo: frac(y, mo), hi: frac(y, mo + 1), precision: 'month', y, m: mo, approx, uncertain };
    }
    if (SEASON_SPAN[mo]) {
      const [a, b] = SEASON_SPAN[mo];
      return { lo: frac(y, a), hi: frac(y, b), precision: 'season', y, season: mo, approx, uncertain };
    }
    return null;
  }
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    const lo = frac(y, mo, d);
    return { lo, hi: lo + 1 / daysInYear(y), precision: 'day', y, m: mo, d, approx, uncertain };
  }
  return null;
}

/**
 * Parse an EDTF string.
 * @returns {{edtf:string, lo:number, hi:number, precision:string, approx:boolean, uncertain:boolean,
 *            y?:number, m?:number, d?:number, season?:number, start?:object, end?:object} | null}
 */
export function parse(edtf) {
  if (typeof edtf !== 'string' || !edtf.trim()) return null;
  const s = edtf.trim();
  if (s.includes('/')) {
    const [a, b] = s.split('/');
    const start = a && a !== '..' ? parsePoint(a) : null;
    const end = b && b !== '..' ? parsePoint(b) : null;
    if ((a && a !== '..' && !start) || (b && b !== '..' && !end) || (!start && !end)) return null;
    const lo = start ? start.lo : end.lo - 10;
    const hi = end ? end.hi : start.hi + 10;
    if (hi < lo) return null;
    return {
      edtf: s, lo, hi, precision: 'range', start, end, open: !start || !end,
      approx: !!(start?.approx || end?.approx), uncertain: !!(start?.uncertain || end?.uncertain),
    };
  }
  const p = parsePoint(s);
  return p ? { edtf: s, ...p } : null;
}

export const isValid = (edtf) => parse(edtf) !== null;

/** [lo, hi) span in fractional years; approximate dates are widened to show their uncertainty. */
export function span(edtf) {
  const p = typeof edtf === 'object' && edtf ? edtf : parse(edtf);
  if (!p) return null;
  let { lo, hi } = p;
  if (p.approx || p.uncertain) {
    const pad = { day: 3 / 365, month: 1 / 12, season: 1 / 12, year: 1, decade: 2, century: 10, range: 0.5 }[p.precision] ?? 0;
    lo -= pad;
    hi += pad;
  }
  return [lo, hi];
}

/** A single sortable position (centre of the span). */
export function mid(edtf) {
  const p = typeof edtf === 'object' && edtf ? edtf : parse(edtf);
  return p ? (p.lo + p.hi) / 2 : null;
}

/** True when `a` is more precise than `b` and lies within it: 1992-02-04 refines 199X. */
export function refines(a, b) {
  const p = parse(a);
  const q = parse(b);
  if (!p || !q) return false;
  return p.lo >= q.lo && p.hi <= q.hi && p.hi - p.lo < q.hi - q.lo;
}

export function year(edtf) {
  const m = mid(edtf);
  return m === null ? null : Math.floor(m);
}

function formatPoint(p, short) {
  const months = short ? MONTHS_SHORT : MONTHS;
  let out;
  switch (p.precision) {
    case 'day': out = `${p.d} ${months[p.m - 1]} ${p.y}`; break;
    case 'month': out = `${months[p.m - 1]} ${p.y}`; break;
    case 'season': out = `${SEASONS[p.season]} ${p.y}`; break;
    case 'year': out = String(p.y); break;
    case 'decade': out = short ? `${p.y}s` : `the ${p.y}s`; break;
    case 'century': out = short ? `${p.y}s` : `the ${p.y}s`; break;
    default: out = '';
  }
  if (p.approx) out = `c. ${out.replace(/^the /, '')}`;
  if (p.uncertain) out = `${out}?`;
  return out;
}

/**
 * Human-readable form: "12 February 1962", "Summer 1975", "c. 1962", "the 1960s", "1958–1962".
 * @param {string} edtf
 * @param {{short?: boolean}} [opts]
 */
export function format(edtf, opts = {}) {
  const p = parse(edtf);
  if (!p) return '';
  const short = !!opts.short;
  if (opts.lang === 'vi') return formatVi(p, short);
  if (p.precision !== 'range') return formatPoint(p, short);
  const { start, end } = p;
  if (!start) return `before ${formatPoint(end, true)}`;
  if (!end) return `after ${formatPoint(start, true)}`;
  if (start.precision === 'year' && end.precision === 'year' && !start.approx && !end.approx) {
    return `${start.y}–${end.y}`;
  }
  if (start.precision === 'month' && end.precision === 'month' && start.y === end.y) {
    return `${MONTHS_SHORT[start.m - 1]}–${MONTHS_SHORT[end.m - 1]} ${start.y}`;
  }
  return `${formatPoint(start, true)} – ${formatPoint(end, true)}`;
}

// Vietnamese: "12 tháng 2, 1962", "Tháng 2, 1962", "Mùa hè 1975", "Thập niên 1960", "Khoảng 1962".
const SEASONS_VI = { 21: 'mùa xuân', 22: 'mùa hè', 23: 'mùa thu', 24: 'mùa đông' };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
// Vietnamese writes centuries in Roman numerals: thế kỷ XX.
const roman = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  .reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, '');

function formatPointVi(p, short) {
  let out;
  switch (p.precision) {
    case 'day': out = short ? `${p.d}/${p.m}/${p.y}` : `${p.d} tháng ${p.m} năm ${p.y}`; break;
    case 'month': out = short ? `${p.m}/${p.y}` : `tháng ${p.m} năm ${p.y}`; break;
    case 'season': out = `${SEASONS_VI[p.season]} ${p.y}`; break;
    case 'year': out = p.approx && !short ? `năm ${p.y}` : String(p.y); break;
    case 'decade': out = `thập niên ${p.y}`; break;
    case 'century': out = `thế kỷ ${roman(Math.floor(p.y / 100) + 1)}`; break;
    default: out = '';
  }
  if (p.approx) out = `khoảng ${out}`;
  if (p.uncertain) out = `${out}?`;
  return out;
}

function formatVi(p, short) {
  if (p.precision !== 'range') return cap(formatPointVi(p, short));
  const { start, end } = p;
  const bare = (q) => (q.precision === 'year' && !q.approx && !q.uncertain ? `năm ${q.y}` : formatPointVi(q, true));
  if (!start) return `Trước ${bare(end)}`;
  if (!end) return `Sau ${bare(start)}`;
  if (start.precision === 'year' && end.precision === 'year' && !start.approx && !end.approx) return `${start.y}–${end.y}`;
  if (start.precision === 'month' && end.precision === 'month' && start.y === end.y) return `Tháng ${start.m}–${end.m} năm ${start.y}`;
  return cap(`${formatPointVi(start, true)} – ${formatPointVi(end, true)}`);
}

/** Describe how precise a date is, in words, for labels and tooltips. */
export function describePrecision(edtf, lang = 'en') {
  const p = parse(edtf);
  const vi = lang === 'vi';
  if (!p) return vi ? 'Chưa có ngày' : 'Undated';
  const base = (vi ? {
    day: 'Biết chính xác ngày', month: 'Biết tháng', season: 'Biết mùa', year: 'Biết năm',
    decade: 'Chỉ biết thập niên', century: 'Chỉ biết thế kỷ', range: 'Trong khoảng thời gian này',
  } : {
    day: 'Exact day', month: 'Month known', season: 'Season known', year: 'Year known',
    decade: 'Decade only', century: 'Century only', range: 'Somewhere in this range',
  })[p.precision];
  if (p.approx && p.uncertain) return vi ? `${base}, ước chừng và chưa chắc` : `${base}, approximate and uncertain`;
  if (p.approx) return vi ? `${base}, ước chừng` : `${base}, approximate`;
  if (p.uncertain) return vi ? `${base}, chưa chắc chắn` : `${base}, uncertain`;
  return base;
}

// ---------------------------------------------------------------------------------------------
// Natural language → EDTF. Accepts the ways people actually describe dates, in English and
// Vietnamese: "1962", "Feb 1962", "12/2/1962" (day first), "1960s", "60s", "c. 1962",
// "about 1962", "1962?", "1958-1962", "summer 1975", "early 1960s", "Tết 1975",
// "khoảng 1962", "thập niên 60", "tháng 2 năm 1962", "mùa hè 1975".

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

const MONTH_WORDS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const SEASON_WORDS = {
  spring: 21, summer: 22, autumn: 23, fall: 23, winter: 24,
  xuan: 21, he: 22, ha: 22, thu: 23, dong: 24,
};
const pad2 = (n) => String(n).padStart(2, '0');
const validYear = (y) => y >= 1000 && y <= 2999;

function naturalPoint(t) {
  let s = t.trim();
  let approx = false;
  let uncertain = false;
  // qualifiers ("c." must not swallow the start of words such as "co le")
  const APPROX = /^(?:(?:c|ca|circa|about|around|approx|approximately|khoang|tam|chung)\.?(?=[\s\d])|~)\s*/;
  if (APPROX.test(s)) {
    approx = true;
    s = s.replace(APPROX, '');
  }
  if (/^(maybe|perhaps|probably|co le|co the)\s+/.test(s)) {
    uncertain = true;
    s = s.replace(/^(maybe|perhaps|probably|co le|co the)\s+/, '');
  }
  if (/\?$/.test(s)) { uncertain = true; s = s.slice(0, -1).trim(); }
  if (/~$/.test(s)) { approx = true; s = s.slice(0, -1).trim(); }
  s = s.replace(/^(nam|in|the|years?)\s+/, '').replace(/^(nam)\s+/, '').trim();
  const q = approx && uncertain ? '%' : approx ? '~' : uncertain ? '?' : '';
  let m;

  // Already EDTF
  if (isValid(s) && !s.includes('/')) return s.replace(/x/g, 'X') + q;

  // Early / mid / late decade: "early 1960s", "dau thap nien 60", "cuoi nhung nam 70"
  if ((m = /^(early|mid|middle|late|dau|giua|cuoi)\s+(?:(?:thap nien|nhung nam|the)\s+)?(?:(\d{2})(\d0)|'?(\d0))\s*'?s?$/.exec(s))) {
    const decade = m[2] ? Number(m[2] + m[3]) : 1900 + Number(m[4]);
    const part = { early: [0, 3], dau: [0, 3], mid: [3, 6], middle: [3, 6], giua: [3, 6], late: [6, 9], cuoi: [6, 9] }[m[1]];
    return `${decade + part[0]}/${decade + part[1]}${approx ? '~' : ''}`;
  }
  // Decades: "1960s", "the 60s", "'60s", "196x", "thap nien 60", "nhung nam 1960"
  if ((m = /^(?:thap nien|nhung nam)\s+(?:(\d{2})(\d)0|(\d)0)$/.exec(s))) {
    const d = m[1] ? `${m[1]}${m[2]}` : `19${m[3]}`;
    return `${d}X${q}`;
  }
  if ((m = /^(\d{3})0\s*'?s$/.exec(s)) || (m = /^(\d{3})x$/.exec(s))) return `${m[1]}X${q}`;
  if ((m = /^'?(\d)0\s*'?s$/.exec(s))) return `19${m[1]}X${q}`;

  // Tết (lunar new year falls between late January and mid February)
  if ((m = /^tet\s+(\d{4})$/.exec(s))) return `${m[1]}-01/${m[1]}-02${approx ? '~' : ''}`;

  // Seasons: "summer 1975", "mua he 1975"
  if ((m = /^(?:mua\s+)?(spring|summer|autumn|fall|winter|xuan|he|ha|thu|dong)\s+(?:nam\s+)?(\d{4})$/.exec(s))) {
    return `${m[2]}-${SEASON_WORDS[m[1]]}${q}`;
  }
  // Year
  if ((m = /^(\d{4})$/.exec(s)) && validYear(Number(m[1]))) return `${m[1]}${q}`;
  // ISO-like day or month
  if ((m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(s))) {
    const edtf = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    return isValid(edtf) ? edtf + q : null;
  }
  if ((m = /^(\d{4})[-./](\d{1,2})$/.exec(s))) {
    const edtf = `${m[1]}-${pad2(m[2])}`;
    return isValid(edtf) ? edtf + q : null;
  }
  // Day-first numeric: 12/2/1962, 12.02.1962, 12-2-1962 (if the first number is a valid month and
  // the second is not, read it month-first)
  if ((m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(s))) {
    let d = Number(m[1]);
    let mo = Number(m[2]);
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    const edtf = `${m[3]}-${pad2(mo)}-${pad2(d)}`;
    return isValid(edtf) ? edtf + q : null;
  }
  // Month/year: 2/1962, 02-1962, "thang 2 1962", "thang 2 nam 1962", "thang 2/1962"
  if ((m = /^(?:thang\s+)?(\d{1,2})(?:\s*[-./]\s*|\s+(?:nam\s+)?)(\d{4})$/.exec(s))) {
    const edtf = `${m[2]}-${pad2(m[1])}`;
    return isValid(edtf) ? edtf + q : null;
  }
  // Day thang month nam year: "12 thang 2 nam 1962"
  if ((m = /^(?:ngay\s+)?(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam)?\s+(\d{4})$/.exec(s))) {
    const edtf = `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
    return isValid(edtf) ? edtf + q : null;
  }
  // Words: "Feb 1962", "February 12, 1962", "12 February 1962"
  const words = s.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length >= 2 && words.length <= 3) {
    let mo = null;
    let d = null;
    let y = null;
    for (const w of words) {
      const clean = w.replace(/(st|nd|rd|th)$/, '');
      if (MONTH_WORDS[w.replace(/\.$/, '')]) mo = MONTH_WORDS[w.replace(/\.$/, '')];
      else if (/^\d{4}$/.test(clean)) y = Number(clean);
      else if (/^\d{1,2}$/.test(clean)) d = Number(clean);
      else return null;
    }
    if (y && mo && d) {
      const edtf = `${y}-${pad2(mo)}-${pad2(d)}`;
      return isValid(edtf) ? edtf + q : null;
    }
    if (y && mo && !d) return `${y}-${pad2(mo)}${q}`;
  }
  return null;
}

/**
 * Convert natural input to EDTF. Returns '' for empty input and null when it cannot be understood.
 * @param {string} input
 * @returns {string|null}
 */
export function fromNatural(input) {
  if (input == null) return '';
  const s = fold(String(input)).replace(/\s+/g, ' ').trim();
  if (!s || s === 'unknown' || s === 'undated' || s === 'khong ro') return '';
  // Intervals: "1958-1962", "1958 – 1962", "1958 to 1962", "between 1958 and 1962", "tu 1958 den 1962"
  let m = /^(?:between|tu|khoang tu)\s+(.+?)\s+(?:and|den|toi)\s+(.+)$/.exec(s)
    || /^(.+?)\s*(?:–|—|\.\.|\bto\b|\bden\b|\btoi\b)\s*(.+)$/.exec(s)
    || /^(\d{4})\s*-\s*(\d{4})$/.exec(s)
    || /^(\d{4}(?:-\d{2})?)\/(\d{4}(?:-\d{2})?)$/.exec(s);
  if (m) {
    const a = naturalPoint(m[1]);
    const b = naturalPoint(m[2]);
    if (a && b && !a.includes('/') && !b.includes('/')) {
      const res = `${a}/${b}`;
      return isValid(res) ? res : null;
    }
  }
  return naturalPoint(s);
}

// ---------------------------------------------------------------------------------------------

/** EXIF "2012:08:14 09:30:11" → { edtf: '2012-08-14', time: '09:30:11', iso: '2012-08-14T09:30:11' } */
export function fromExif(value) {
  if (!value || typeof value !== 'string') return null;
  const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value.trim());
  if (!m || m[1] === '0000') return null;
  const edtf = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isValid(edtf)) return null;
  const time = m[4] ? `${m[4]}:${m[5]}:${m[6] || '00'}` : null;
  return { edtf, time, iso: time ? `${edtf}T${time}` : edtf };
}

/** Age in whole years at a fractional-year moment, or null if unknown or before birth. */
export function ageAt(bornEdtf, at) {
  const b = parse(bornEdtf);
  if (!b || at == null) return null;
  const age = Math.floor(at - (b.precision === 'day' || b.precision === 'month' ? b.lo : mid(b)));
  return age >= 0 ? age : null;
}

/** Today's date as EDTF day. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Fractional year for a JS Date (local time). */
export function fracFromDate(date = new Date()) {
  return frac(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export { MONTHS, MONTHS_SHORT, fold };
