// Layout and search helpers.

import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { db } from './db.js';
import { score } from './curate.js';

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

function buildIndex() {
  const d = db();
  const fold = E.fold;
  const personText = new Map(d.peopleList.map((p) => [p.id, fold(`${p.name} ${p.nickname || ''}`)]));
  const photos = d.visible.map((p) => {
    const place = p.placeId ? d.places.get(p.placeId) : null;
    const ev = p.eventId ? d.events.get(p.eventId) : null;
    const decade = p.year != null ? `${Math.floor(p.year / 10) * 10}s` : '';
    const text = fold([
      p.title, p.caption, ...p.people.map((tg) => personText.get(tg.id) || ''), place?.name, place?.area, ev?.title,
      p.folder, p.name, p.year, decade, p.date ? `${E.format(p.date)} ${E.format(p.date, { lang: 'vi' })}` : '',
    ].filter(Boolean).join(' '));
    return { p, text };
  });
  return {
    photos,
    people: d.peopleList.map((p) => ({ p, text: personText.get(p.id) })),
    places: d.placeList.map((p) => ({ p, text: fold(`${p.name} ${p.area || ''} ${p.country || ''}`) })),
    events: d.eventList.map((e) => ({ p: e, text: fold(`${e.title} ${e.date ? E.format(e.date) : ''} ${e.story || ''}`) })),
  };
}

/** Diacritic-insensitive search across people, places, events, years and photographs. */
export function search(q) {
  const d = db();
  if (!d.search) d.search = buildIndex();
  const idx = d.search;
  const tokens = E.fold(q).split(/[\s,]+/).filter(Boolean);
  if (!tokens.length) return null;
  const hit = (x) => tokens.every((tg) => x.text.includes(tg));
  const out = {
    people: idx.people.filter(hit).slice(0, 6).map((x) => x.p),
    places: idx.places.filter(hit).slice(0, 4).map((x) => x.p),
    events: idx.events.filter(hit).slice(0, 5).map((x) => x.p),
    years: [],
    photos: idx.photos.filter(hit).map((x) => x.p).sort((a, b) => score(b) - score(a)).slice(0, 18),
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
