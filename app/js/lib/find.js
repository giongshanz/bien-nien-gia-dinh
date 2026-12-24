// Layout and search helpers.

import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { db } from './db.js';
import { score } from './curate.js';
import { asking, best, ranked, readable } from './words.js';

/**
 * Justified rows: every photograph keeps its true proportions (nothing is cropped).
 * @returns {{rows: {y:number, h:number, items: {item:any, x:number, w:number}[]}[], height:number}}
 */
export function justify(items, width, { target = 210, gap = 6, last = 'left' } = {}) {
  const rows = [];
  let y = 0;
  let row = [];
  let sum = 0;
  const flush = (h, stretch) => {
    let x = 0;
    const out = row.map((item, i) => {
      const w = stretch && i === row.length - 1 ? width - x : Math.round(item.ratio * h);
      const cell = { item, x, w };
      x += w + gap;
      return cell;
    });
    rows.push({ y, h: Math.round(h), items: out });
    y += Math.round(h) + gap;
    row = [];
    sum = 0;
  };
  for (const item of items) {
    row.push(item);
    sum += Math.max(0.3, Math.min(item.ratio, 4));
    const h = (width - gap * (row.length - 1)) / sum;
    if (h <= target) flush(h, true);
  }
  if (row.length) flush(Math.min(target, (width - gap * (row.length - 1)) / sum), last === 'stretch');
  return { rows, height: Math.max(0, y - gap) };
}

/** A date as both languages say it. */
const said = (date) => (date ? `${E.format(date)} ${E.format(date, { lang: 'vi' })}` : '');

function buildIndex() {
  const d = db();
  const called = (p) => `${p.name} ${p.nickname || ''}`;
  const names = new Map(d.peopleList.map((p) => [p.id, called(p)]));
  const photos = d.photos.map((p) => {
    const place = p.placeId ? d.places.get(p.placeId) : null;
    const ev = p.eventId ? d.events.get(p.eventId) : null;
    const decade = p.year != null ? `${Math.floor(p.year / 10) * 10}s` : '';
    const text = readable([
      p.title, p.caption, ...p.people.map((tg) => names.get(tg.id) || ''), place?.name, place?.area, ev?.title,
      p.folder, p.name, p.year, decade, said(p.date),
    ].filter(Boolean).join(' '));
    return { p, text };
  });
  return {
    photos: new Map(photos.map((x) => [x.p.id, x])),
    people: d.peopleList.map((p) => ({ p, text: readable(called(p)) })),
    places: d.placeList.map((p) => ({ p, text: readable(`${p.name} ${p.area || ''} ${p.country || ''}`) })),
    events: d.eventList.map((e) => ({ p: e, text: readable(`${e.title} ${said(e.date)} ${e.story || ''}`) })),
  };
}

const index = () => { const d = db(); d.search ||= buildIndex(); return d.search; };

/** The photographs of a list that somebody asks for with words; all of them when nothing was typed. */
export function findPhotos(q, list) {
  const rate = asking(q);
  if (!rate) return list;
  const { photos } = index();
  return best(list, (p) => rate(photos.get(p.id).text));
}

/** People, places, events, years and photographs for the words somebody types. */
export function search(q) {
  const d = db();
  const rate = asking(q);
  if (!rate) return null;
  const idx = index();
  const tokens = E.fold(q).split(/[\s,]+/);
  const some = (list, most) => ranked(list, (x) => rate(x.text)).slice(0, most).map((x) => x.p);
  const out = {
    people: some(idx.people, 6),
    places: some(idx.places, 4),
    events: some(idx.events, 5),
    years: [],
    photos: findPhotos(q, d.visible).sort((a, b) => score(b) - score(a)).slice(0, 18),
  };
  const yearTok = tokens.find((tg) => /^(18|19|20)\d{2}$/.test(tg));
  if (yearTok) out.years.push({ year: Number(yearTok), count: (d.byYear.get(Number(yearTok)) || []).length });
  const decTok = tokens.find((tg) => /^(18|19|20)\d0s$/.test(tg));
  if (decTok) {
    const dec = Number(decTok.slice(0, 4));
    let n = 0;
    for (let y = dec; y < dec + 10; y++) n += (d.byYear.get(y) || []).length;
    out.years.push({ decade: dec, count: n });
  }
  return out;
}
