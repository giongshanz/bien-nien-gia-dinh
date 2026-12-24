// Curation: deciding what to show. The memory of the day, echoes, mysteries, moments,
// and stories assembled automatically from what the family knows.

import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { db, firstName, lifeSpan, ageAt, isAlive, presentIn } from './db.js';
import { hashNum } from './core.js';
import { t, fdate, dayMonth, monthName } from './i18n.js';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const roman = (n) => ROMAN[n] || String(n);

export function score(p) {
  if (!p || p.missing || p.unsupported) return -10;
  const d = db();
  let s = 0;
  if (p.favorite) s += 6;
  if (p.caption) s += 3;
  if (p.title) s += 2;
  s += Math.min(3, p.people.length);
  if (p.voices) s += 3;
  if (p.eventId && d.events.get(p.eventId)?.cover === p.id) s += 4;
  if (p.precision === 'day') s += 0.5;
  return s;
}

const todayKey = () => new Date().toISOString().slice(0, 10);

/**
 * A solemn photograph: a farewell, or an old portrait of one person alone, which in a Vietnamese
 * home is the portrait on the altar. It belongs in every room, but it is not a morning greeting.
 */
function solemn(p) {
  if (p.eventId && db().events.get(p.eventId)?.kind === 'funeral') return true;
  return p.people.length === 1 && !!p.year && p.year < 1980;
}

/** Photographs to greet someone with, the memory of the day first: chosen among those the family has
 *  said something about, in another order every day. */
function greetings(day) {
  const usable = db().visible.filter((p) => !p.missing && !p.unsupported);
  const known = usable.filter((p) => score(p) >= 4);
  const list = [known.filter((p) => !solemn(p)), known, usable].find((x) => x.length) || [];
  return list.map((p) => [score(p) + hashNum(day + p.id) * 8, p]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

export const memoryOfTheDay = (day = todayKey()) => greetings(day)[0] || null;

/** What the home page shows, one at a time: the memory of the day, then this day (or week, or month)
 *  in other years, then more. kind says which of these a photograph is. */
export function memories(day = todayKey(), limit = 24) {
  const list = greetings(day);
  if (!list.length) return [];
  const out = [{ photo: list[0], kind: 'today' }];
  const seen = new Set([list[0].id]);
  const add = (p, kind) => { if (!seen.has(p.id) && !p.unsupported) { seen.add(p.id); out.push({ photo: p, kind }); } };
  const ech = echoes();
  for (const p of ech?.photos.filter((x) => !solemn(x)).slice(0, 4) || []) add(p, ech.kind);
  for (const p of list) if (out.length < limit) add(p, 'other');
  return out;
}

/** Photographs from this day (or this week, or this month) in other years. */
export function echoes(now = new Date()) {
  const d = db();
  const m = now.getMonth() + 1;
  const day = now.getDate();
  const yearNow = now.getFullYear();
  const exact = [];
  const week = [];
  const month = [];
  for (const p of d.dated) {
    if (!p.date || p.missing) continue;
    const q = E.parse(p.date);
    if (!q || q.y >= yearNow) continue;
    if (q.precision === 'day' && q.m === m) {
      const diff = Math.abs(q.d - day);
      if (diff === 0) exact.push(p);
      else if (diff <= 7) week.push(p);
      else month.push(p);
    } else if (q.precision === 'month' && q.m === m) month.push(p);
  }
  const byYear = (list) => list.sort((a, b) => b.mid - a.mid);
  if (exact.length) return { title: t('On this day, {date}', { date: dayMonth(now) }), photos: byYear(exact), kind: 'day' };
  if (week.length) return { title: t('This week, in other years'), photos: byYear(week), kind: 'week' };
  if (month.length) return { title: t('In {month} of other years', { month: monthName(m) }), photos: byYear(month), kind: 'month' };
  return null;
}

/** What the archive does not know yet, oldest and most answerable first. */
export function mysteries() {
  const d = db();
  const out = [];
  for (const p of d.visible) {
    if (p.missing || p.unsupported) continue;
    const reasons = [];
    if (!p.people.length && (p.scan || (p.year != null && p.year < 2000) || p.year == null)) reasons.push('who');
    if (!p.date || p.dateSrc === 'folder' && ['decade', 'century'].includes(p.precision)) reasons.push('when');
    if (!reasons.length) continue;
    const age = p.year != null ? 2100 - p.year : 160;
    out.push({ photo: p, reasons, weight: age + (p.scan ? 20 : 0) + reasons.length * 10 });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

export function mysteryOfTheDay(day = todayKey()) {
  const list = mysteries().slice(0, 24);
  if (!list.length) return null;
  return list[Math.floor(hashNum(`mystery${day}`) * list.length)];
}

/** Bursts of photographs taken close together: an event waiting to be named. */
export function moments({ gapHours = 4, min = 3 } = {}) {
  const d = db();
  const timed = d.visible.filter((p) => p.taken || p.dateSrc === 'filename').map((p) => ({ p, t: Date.parse(p.taken || `${p.date}T12:00:00`) })).filter((x) => !Number.isNaN(x.t));
  timed.sort((a, b) => a.t - b.t);
  const groups = [];
  let cur = null;
  for (const x of timed) {
    if (!cur || x.t - cur.end > gapHours * 3600e3) {
      cur = { start: x.t, end: x.t, photos: [] };
      groups.push(cur);
    }
    cur.end = x.t;
    cur.photos.push(x.p);
  }
  return groups.filter((g) => g.photos.length >= min).map((g) => {
    const evs = new Set(g.photos.map((p) => p.eventId));
    return { ...g, id: `m${g.start}`, eventId: evs.size === 1 ? [...evs][0] : null };
  }).reverse();
}

// ---- stories --------------------------------------------------------------------------------

function pickBest(list, n) {
  if (list.length <= n) return list;
  const ranked = [...list].sort((a, b) => score(b) - score(a)).slice(0, n);
  return ranked.sort((a, b) => (a.mid ?? 0) - (b.mid ?? 0));
}

function capFor(p, fallback) {
  if (p.title) return p.title;
  if (p.caption) return p.caption.split(/(?<=[.!?])\s/)[0];
  return fallback;
}

function lifeStory(person) {
  const d = db();
  const photos = (d.byPerson.get(person.id) || []).filter((p) => p.mid != null && !p.missing && !p.unsupported);
  if (photos.length < 3) return null;
  // one photograph per age, the best one
  const perAge = new Map();
  for (const p of photos) {
    const age = ageAt(person, p.mid);
    const k = age == null ? `y${p.year}` : age;
    if (!perAge.has(k) || score(p) > score(perAge.get(k))) perAge.set(k, p);
  }
  const chosen = pickBest([...perAge.values()], 16).sort((a, b) => a.mid - b.mid);
  const name = firstName(person);
  const slides = [
    { type: 'title', title: person.name, subtitle: lifeSpan(person, { short: false }) },
    ...chosen.map((p) => {
      const age = ageAt(person, p.mid);
      return { type: 'photo', photoId: p.id, caption: capFor(p, age != null ? t('{name} at {age}', { name, age }) : fdate(p.date)), focus: person.id };
    }),
    { type: 'title', title: person.died ? t('Remembered') : t('The story continues'), subtitle: person.died ? `${name}, ${lifeSpan(person)}` : '' },
  ];
  // The poster shows the life's best moment rather than the portrait, so posters do not all look alike.
  const cover = [...chosen].sort((a, b) => score(b) + b.people.length * 0.3 - (score(a) + a.people.length * 0.3))[0];
  return { id: `auto:life:${person.id}`, kind: 'life', title: person.name, subtitle: `${t('A life')} · ${lifeSpan(person)}`, slides, cover: cover.id };
}

function chapterStory(ch, n) {
  const d = db();
  const photos = d.dated.filter((p) => p.year >= ch.from && p.year <= ch.to && !p.missing && !p.unsupported);
  if (photos.length < 3) return null;
  const chosen = pickBest(photos, 14);
  const slides = [
    { type: 'title', kicker: t('Chapter {n}', { n: roman(n) }), title: ch.title, subtitle: `${ch.from} – ${ch.to}` },
    ...(ch.intro ? [{ type: 'title', body: ch.intro }] : []),
    ...chosen.map((p) => ({ type: 'photo', photoId: p.id, caption: capFor(p, fdate(p.date)) })),
  ];
  return { id: `auto:chapter:${ch.id}`, kind: 'chapter', title: ch.title, subtitle: `${t('Chapter {n}', { n: roman(n) })} · ${ch.from}–${ch.to}`, slides, cover: ch.cover || chosen[0].id };
}

function eventStory(ev) {
  const d = db();
  const photos = (d.byEvent.get(ev.id) || []).filter((p) => !p.missing && !p.unsupported);
  if (photos.length < 3) return null;
  const chosen = pickBest(photos, 14);
  const place = ev.placeId ? d.places.get(ev.placeId) : null;
  const slides = [
    { type: 'title', title: ev.title, subtitle: [ev.date && fdate(ev.date), place?.name].filter(Boolean).join(' · ') },
    ...(ev.story ? [{ type: 'title', body: ev.story }] : []),
    ...chosen.map((p) => ({ type: 'photo', photoId: p.id, caption: p.title || '' })),
  ];
  return { id: `auto:event:${ev.id}`, kind: 'event', title: ev.title, subtitle: [ev.date && fdate(ev.date, { short: true }), place?.name].filter(Boolean).join(' · '), slides, cover: ev.cover || chosen[0].id };
}

function decadesStory() {
  const d = db();
  const byDecade = new Map();
  for (const p of d.dated) {
    if (p.missing || p.unsupported) continue;
    const k = Math.floor(p.year / 10) * 10;
    if (!byDecade.has(k) || score(p) > score(byDecade.get(k))) byDecade.set(k, p);
  }
  if (byDecade.size < 3) return null;
  const keys = [...byDecade.keys()].sort();
  const slides = [{ type: 'title', title: t('Through the decades'), subtitle: `${fdate(`${String(keys[0]).slice(0, 3)}X`, { short: true })} – ${fdate(`${String(keys[keys.length - 1]).slice(0, 3)}X`, { short: true })}` }];
  for (const k of keys) {
    const p = byDecade.get(k);
    slides.push({ type: 'photo', photoId: p.id, caption: `${fdate(`${String(k).slice(0, 3)}X`, { short: true })} · ${capFor(p, fdate(p.date))}` });
  }
  return { id: 'auto:decades', kind: 'collection', title: t('Through the decades'), subtitle: t('One photograph from every decade'), slides, cover: byDecade.get(keys[keys.length - 1]).id };
}

// ---- Tết -------------------------------------------------------------------------------------

const TET = /\btet\b|lunar new year/;

/** One photograph for each Tết the archive remembers, oldest first. */
export function tetByYear() {
  const d = db();
  const tetEvents = new Set(d.eventList.filter((e) => e.kind === 'tet' || TET.test(E.fold(e.title || ''))).map((e) => e.id));
  const best = new Map();
  for (const p of d.visible) {
    if (p.year == null || p.missing || p.unsupported) continue;
    const isTet = (p.eventId && tetEvents.has(p.eventId)) || TET.test(E.fold(`${p.title} ${p.caption} ${p.folder}`));
    if (!isTet) continue;
    if (!best.has(p.year) || score(p) > score(best.get(p.year))) best.set(p.year, p);
  }
  return [...best.values()].sort((a, b) => a.year - b.year);
}

function tetStory() {
  const list = tetByYear();
  if (list.length < 2) return null;
  const slides = [
    { type: 'title', kicker: t('The New Year'), title: t('Tết through the years'), subtitle: `${list[0].year} – ${list[list.length - 1].year}` },
    ...list.map((p) => ({ type: 'photo', photoId: p.id, caption: `${t('Tết {year}', { year: p.year })}${p.title ? ` · ${p.title}` : ''}` })),
    { type: 'title', title: t('Happy Lunar New Year') },
  ];
  return { id: 'auto:tet', kind: 'collection', title: t('Tết through the years'), subtitle: t('Every New Year the archive remembers'), slides, cover: list[list.length - 1].id };
}

/** All stories: the family's own first, then those assembled from the archive. */
export function allStories() {
  const d = db();
  const own = d.stories.map((s) => ({ ...s, kind: 'custom' }));
  const lives = d.peopleList.map(lifeStory).filter(Boolean).sort((a, b) => b.slides.length - a.slides.length);
  const chapters = d.chapters.map((c, i) => chapterStory(c, i + 1)).filter(Boolean);
  const events = d.eventList.map(eventStory).filter(Boolean).reverse();
  const collections = [tetStory(), decadesStory()].filter(Boolean);
  return { own, lives, chapters, events, collections };
}

export function storyById(id) {
  const d = db();
  if (!id.startsWith('auto:')) {
    const s = d.stories.find((x) => x.id === id);
    return s ? { ...s, kind: 'custom' } : null;
  }
  const [, kind, ref] = id.split(':');
  if (kind === 'life') return d.people.get(ref) ? lifeStory(d.people.get(ref)) : null;
  if (kind === 'chapter') {
    const i = d.chapters.findIndex((c) => c.id === ref);
    return i >= 0 ? chapterStory(d.chapters[i], i + 1) : null;
  }
  if (kind === 'event') return d.events.get(ref) ? eventStory(d.events.get(ref)) : null;
  if (kind === 'decades') return decadesStory();
  if (kind === 'tet') return tetStory();
  return null;
}

export function storyDuration(story) {
  const d = db();
  let secs = 0;
  for (const s of story.slides) {
    if (s.type === 'title') secs += s.body ? 8 : 4.5;
    else secs += Math.max(s.duration || 6, ((d.recByPhoto.get(s.photoId) || [])[0]?.durationSec || 0) + 1.5);
  }
  return secs;
}

// ---- telling stories ------------------------------------------------------------------------

/** People likely to be in a photograph: alive then, and often photographed together. */
export function likelyPeople(p, limit = 10) {
  const d = db();
  const year = p.year;
  let pool = year != null ? presentIn(year).map((x) => x.person) : d.peopleList.filter((x) => isAlive(x) || x.died);
  const counts = new Map();
  for (const tg of p.people) {
    for (const q of d.byPerson.get(tg.id) || []) for (const o of q.people) counts.set(o.id, (counts.get(o.id) || 0) + 1);
  }
  if (p.eventId) for (const id of d.events.get(p.eventId)?.people || []) counts.set(id, (counts.get(id) || 0) + 5);
  // photographs kept in the same box or folder tend to show the same people
  for (const q of d.visible) {
    if (q.id === p.id || q.src !== p.src || q.folder !== p.folder) continue;
    for (const tg of q.people) counts.set(tg.id, (counts.get(tg.id) || 0) + 1);
  }
  pool = pool.filter((x) => !p.people.some((tg) => tg.id === x.id));
  pool.sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || (d.byPerson.get(b.id)?.length || 0) - (d.byPerson.get(a.id)?.length || 0));
  return pool.slice(0, limit);
}

export function sessionPhotos(mode, arg) {
  const d = db();
  const ok = (p) => !p.missing && !p.unsupported;
  if (mode === 'who') return mysteries().filter((m) => m.reasons.includes('who')).map((m) => m.photo);
  if (mode === 'when') return mysteries().filter((m) => m.reasons.includes('when')).map((m) => m.photo);
  if (mode === 'ten') return d.visible.filter((p) => ok(p) && p.year != null && Math.floor(p.year / 10) * 10 === Number(arg));
  if (mode === 'person') return (d.byPerson.get(arg) || []).filter(ok);
  return mysteries().map((m) => m.photo);
}
