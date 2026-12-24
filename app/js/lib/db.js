// The interface's model of the archive: the photo catalog merged with the family's knowledge,
// plus derived indexes. Components read db() during render, which subscribes them to changes.

import { signal } from '@preact/signals';
import { api, go, withQuery } from './core.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { buildGraph, generations, relate } from '/bien-nien-gia-dinh/shared/kinship.js';
import { t, fdate, applyPrefs, lang } from './i18n.js';

export const boot = signal(null);
export const rev = signal(0);
export const loaded = signal(false);
export const indexing = signal(null);
export const verifying = signal(null);
export const demo = signal(null);
export const toasts = signal([]);
export const viewerList = signal(null);
export const paletteOpen = signal(false);

let catalog = [];
let K = { people: [], relations: [], places: [], events: [], chapters: [], stories: [], recordings: [], photos: {} };
const D = { rev: -1 };
const bump = () => { rev.value++; };

// ---- derived model ---------------------------------------------------------------------------

const group = (list, key) => {
  const m = new Map();
  for (const item of list) {
    const k = key(item);
    if (k == null) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(item);
  }
  return m;
};

function rebuild(r) {
  const places = new Map(K.places.map((p) => [p.id, p]));
  const events = new Map(K.events.map((e) => [e.id, e]));
  const people = new Map(K.people.map((p) => [p.id, p]));
  const recByPhoto = group(K.recordings, (x) => x.photoId);
  const photos = [];
  for (const c of catalog) {
    const ann = K.photos[c.id] || {};
    let date = null;
    let dateSrc = null;
    let dateClue = null;
    const ev = ann.eventId ? events.get(ann.eventId) : null;
    // A guess from a file or folder name yields to the event the family put the photograph in,
    // unless it is more precise and agrees with it (a folder "199x" says less than "Tết 1992").
    const guessWins = c.g && (!ev?.date || E.refines(c.g, ev.date));
    if (ann.date) { date = ann.date; dateSrc = 'family'; }
    else if (c.t) { date = c.t.slice(0, 10); dateSrc = 'camera'; }
    else if (guessWins) { date = c.g; dateSrc = c.gs; dateClue = c.gc || null; }
    else if (ev?.date) { date = ev.date; dateSrc = 'event'; dateClue = ev.title; }
    const p = date ? E.parse(date) : null;
    const mid = p ? (p.lo + p.hi) / 2 : null;
    const w = c.w || 4;
    const h = c.h || 3;
    photos.push({
      id: c.id, w, h, ratio: w / h, color: c.c || '#2a2622', taken: c.t || null, folder: c.f || '', name: c.n || '', src: c.src || null,
      scan: !!c.s, missing: !!c.m, unsupported: !!c.x, dupes: c.d || 1, video: c.v != null, dur: c.v || 0, lat: c.la ?? null, lon: c.lo ?? null,
      ann, title: ann.title || '', caption: ann.caption || '', favorite: !!ann.favorite, hidden: !!ann.hidden,
      people: (ann.people || []).filter((x) => people.has(x.id)), placeId: places.has(ann.placeId) ? ann.placeId : null,
      eventId: ev ? ev.id : null,
      date, dateSrc, dateClue, precision: p?.precision || null, fuzzy: !!(p && (p.approx || p.uncertain || ['decade', 'century', 'range'].includes(p.precision))),
      lo: p ? p.lo : null, hi: p ? p.hi : null, mid, year: mid != null ? Math.floor(mid) : null,
      voices: recByPhoto.get(c.id)?.length || 0,
    });
  }
  photos.sort((a, b) => (a.mid ?? 1e9) - (b.mid ?? 1e9) || (a.taken || '').localeCompare(b.taken || '') || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const visible = photos.filter((p) => !p.hidden);
  const byPerson = new Map();
  for (const p of visible) for (const tg of p.people) {
    if (!byPerson.has(tg.id)) byPerson.set(tg.id, []);
    byPerson.get(tg.id).push(p);
  }
  const graph = buildGraph(K.people, K.relations);
  const lib = boot.value?.library;
  Object.assign(D, {
    rev: r,
    photos,
    visible,
    byId: new Map(photos.map((p) => [p.id, p])),
    byPerson,
    byEvent: group(visible, (p) => p.eventId),
    byPlace: group(visible, (p) => p.placeId),
    byYear: group(visible, (p) => p.year),
    dated: visible.filter((p) => p.mid != null),
    undated: visible.filter((p) => p.mid == null),
    people,
    peopleList: [...K.people].sort((a, b) => (E.mid(a.born) ?? 9999) - (E.mid(b.born) ?? 9999)),
    places,
    placeList: [...K.places].sort((a, b) => a.name.localeCompare(b.name)),
    events,
    eventList: [...K.events].sort((a, b) => (E.mid(a.date) ?? 9999) - (E.mid(b.date) ?? 9999)),
    chapters: [...K.chapters].sort((a, b) => a.from - b.from),
    stories: K.stories,
    recordings: K.recordings,
    relations: K.relations,
    recByPhoto,
    graph,
    gens: generations(graph),
    perspective: lib?.perspective && people.has(lib.perspective) ? lib.perspective : null,
    settings: lib?.settings || {},
    relCache: new Map(),
    search: null,
  });
}

export function db() {
  const r = rev.value;
  if (D.rev !== r) rebuild(r);
  return D;
}

// ---- helpers ---------------------------------------------------------------------------------

export const photo = (id) => db().byId.get(id) || null;
export const person = (id) => db().people.get(id) || null;
export const place = (id) => db().places.get(id) || null;
export const event = (id) => db().events.get(id) || null;

/** How a person is related to the perspective person ("your grandmother · bà nội"). */
export function relationOf(id) {
  const d = db();
  if (!d.perspective) return null;
  if (d.relCache.has(id)) return d.relCache.get(id);
  const r = relate(d.graph, d.perspective, id);
  d.relCache.set(id, r);
  return r;
}

export function isAlive(p) {
  if (!p || p.died) return false;
  const b = E.mid(p.born);
  return b == null || E.fracFromDate() - b < 105;
}

export function ageAt(p, at) {
  if (!p?.born) return null;
  if (p.died && E.mid(p.died) < at) return null;
  return E.ageAt(p.born, at);
}

/** People alive in a given year, oldest first, with their age. */
export function presentIn(year) {
  const out = [];
  for (const p of db().peopleList) {
    const b = E.parse(p.born);
    if (!b || b.lo > year + 1) continue;
    const d = p.died ? E.parse(p.died) : null;
    if (d && d.hi < year) continue;
    out.push({ person: p, age: Math.max(0, Math.floor(year + 0.5 - (b.lo + b.hi) / 2)) });
  }
  return out;
}

/** The name people use day to day. Vietnamese names keep a two-word given name ("Minh Anh"),
 *  but the traditional middle names "Văn" and "Thị" are not used when addressing someone. */
export function firstName(p) {
  if (!p) return '';
  if (p.nickname) return p.nickname;
  const parts = p.name.trim().split(/\s+/);
  if (parts.length <= 2) return parts[parts.length - 1];
  const middle = parts[parts.length - 2].toLowerCase();
  return middle === 'văn' || middle === 'thị' ? parts[parts.length - 1] : parts.slice(-2).join(' ');
}

const TITLES = /^(Cụ|Kỵ|Ông|Bà|Bác|Cô|Chú|Cậu|Mợ|Dì|Dượng|Thím|Anh|Chị|Em|Bố|Ba|Mẹ|Má|Bé|Cu)(?=\s)/;

/** That name inside a sentence: in Vietnamese "Ông Khải" becomes "ông Khải". */
export function nameInside(p) {
  const name = firstName(p);
  return lang.value === 'vi' ? name.replace(TITLES, (w) => w.toLowerCase()) : name;
}

export function lifeSpan(p, { short = true } = {}) {
  if (!p) return '';
  const b = p.born ? fdate(p.born, { short }) : '?';
  if (p.died) return `${b} – ${fdate(p.died, { short })}`;
  return isAlive(p) ? `${b} –` : b;
}

export function accession(ph) {
  return `FC·${ph.year ?? 'N.D.'}·${ph.id.slice(0, 4).toUpperCase()}`;
}

export function dateLine(ph) {
  return ph.date ? fdate(ph.date) : t('Undated');
}

export function provenance(ph) {
  const clue = ph.dateClue ? ` “${ph.dateClue}”` : '';
  switch (ph.dateSrc) {
    case 'family': return { kind: 'family', text: t('Date confirmed by the family') };
    case 'camera': return { kind: 'camera', text: ph.taken?.length > 10 ? t('From the camera, {time}', { time: ph.taken.slice(11, 16) }) : t('From the camera') };
    case 'filename': return { kind: 'guess', text: t('Guessed from the file name') + clue };
    case 'folder': return { kind: 'guess', text: t('Guessed from the folder') + clue };
    case 'event': return { kind: 'guess', text: t('Taken from the event') + clue };
    default: return { kind: 'none', text: t('Nobody has dated this photograph yet') };
  }
}

/** Open a photograph in the viewer over the current page; `list` sets what ← and → walk through. */
export function openPhoto(id, list = null) {
  viewerList.value = list;
  go(withQuery({ photo: id }), { transition: true });
}

export const thumb = (id) => `/bien-nien-gia-dinh/media/s/${id}.webp`;
export const large = (id) => `/bien-nien-gia-dinh/media/l/${id}.webp`;
export const original = (id) => `/bien-nien-gia-dinh/media/full/${id}.webp`;
export const film = (id) => `/video/${id}`;

export function toast(text, kind = 'info') {
  const id = Math.random().toString(36).slice(2);
  toasts.value = [...toasts.value, { id, text: t(text), kind }];
  setTimeout(() => { toasts.value = toasts.value.filter((tg) => tg.id !== id); }, kind === 'error' ? 5000 : 2600);
}

// ---- loading ---------------------------------------------------------------------------------

export async function refreshBoot() {
  boot.value = await api.get('/api/bootstrap');
  if (boot.value.prefs?.theme || boot.value.prefs?.lang) applyPrefs(boot.value.prefs);
  if (boot.value.index) indexing.value = boot.value.index;
  bump();
  return boot.value;
}

export async function refreshCatalog() {
  if (!boot.value?.library) return;
  const res = await api.get('/api/catalog');
  catalog = res.photos;
  bump();
}

export async function refreshKnowledge() {
  if (!boot.value?.library) return;
  K = await api.get('/api/knowledge');
  bump();
}

export async function loadArchive() {
  loaded.value = false;
  await Promise.all([refreshCatalog(), refreshKnowledge()]);
  loaded.value = true;
}

function throttle(fn, ms) {
  let tm = null;
  let again = false;
  return () => {
    if (tm) { again = true; return; }
    fn().catch(() => {});
    tm = setTimeout(() => { tm = null; if (again) { again = false; fn().catch(() => {}); } }, ms);
  };
}

export function connect() {
  const es = new EventSource('/api/events');
  const json = (fn) => (e) => fn(JSON.parse(e.data));
  es.addEventListener('index', json((s) => { indexing.value = s; }));
  es.addEventListener('verify', json((s) => { verifying.value = s; }));
  es.addEventListener('demo', json((s) => { demo.value = s; }));
  es.addEventListener('catalog', throttle(refreshCatalog, 1500));
  es.addEventListener('knowledge', throttle(refreshKnowledge, 900));
  es.addEventListener('library', async () => {
    const before = boot.value?.library?.id;
    await refreshBoot();
    // a different archive, or the same folder rebuilt (the demo in another language)
    if (boot.value.library && boot.value.library.id !== before) await loadArchive();
  });
  // The family's website announces nothing: look for the others' changes when someone comes back to the page.
  document.addEventListener('visibilitychange', throttle(async () => {
    if (boot.value?.shared && !document.hidden) await Promise.all([refreshCatalog(), refreshKnowledge()]);
  }, 5000));
  return es;
}

// ---- changes ---------------------------------------------------------------------------------

function applyAnn(prev = {}, patch = {}, { addPeople = [], removePeople = [] } = {}) {
  const ann = { ...prev };
  for (const [k, v] of Object.entries(patch)) {
    if (v === '' || v === null || v === false || (Array.isArray(v) && !v.length)) delete ann[k];
    else ann[k] = v;
  }
  if (addPeople.length || removePeople.length) {
    let ppl = (ann.people || []).filter((p) => !removePeople.includes(p.id));
    for (const id of addPeople) if (!ppl.some((p) => p.id === id)) ppl.push({ id });
    if (ppl.length) ann.people = ppl; else delete ann.people;
  }
  return ann;
}

export async function patchPhoto(id, patch, opts = {}) {
  const prev = K.photos[id];
  K.photos[id] = applyAnn(prev, patch, opts);
  bump();
  try {
    const ann = await api.patch(`/api/photos/${id}`, { patch, ...opts });
    if (Object.keys(ann).length) K.photos[id] = ann; else delete K.photos[id];
    bump();
  } catch (e) {
    if (prev) K.photos[id] = prev; else delete K.photos[id];
    bump();
    toast(e.message, 'error');
    throw e;
  }
}

export async function patchPhotos(ids, patch, opts = {}) {
  const prev = new Map(ids.map((id) => [id, K.photos[id]]));
  for (const id of ids) K.photos[id] = applyAnn(K.photos[id], patch, opts);
  bump();
  try {
    const res = await api.patch('/api/photos', { ids, patch, ...opts });
    for (const [id, ann] of Object.entries(res.annotations)) {
      if (Object.keys(ann).length) K.photos[id] = ann; else delete K.photos[id];
    }
    bump();
    return res.updated;
  } catch (e) {
    for (const [id, a] of prev) { if (a) K.photos[id] = a; else delete K.photos[id]; }
    bump();
    toast(e.message, 'error');
    throw e;
  }
}

export async function create(collection, data) {
  try {
    const rec = await api.post(`/api/c/${collection}`, data);
    K[collection] = [...K[collection], rec];
    bump();
    return rec;
  } catch (e) {
    toast(e.message, 'error');
    throw e;
  }
}

export async function update(collection, id, patch) {
  const list = K[collection];
  const idx = list.findIndex((r) => r.id === id);
  const prev = list[idx];
  if (idx >= 0) {
    K[collection] = list.map((r) => (r.id === id ? { ...r, ...patch } : r));
    bump();
  }
  try {
    const rec = await api.patch(`/api/c/${collection}/${id}`, patch);
    K[collection] = K[collection].map((r) => (r.id === id ? rec : r));
    bump();
    return rec;
  } catch (e) {
    if (prev) { K[collection] = K[collection].map((r) => (r.id === id ? prev : r)); bump(); }
    toast(e.message, 'error');
    throw e;
  }
}

export async function remove(collection, id) {
  try {
    await api.del(`/api/c/${collection}/${id}`);
    await refreshKnowledge();
  } catch (e) {
    toast(e.message, 'error');
    throw e;
  }
}

/** Theme and language: applied at once, then remembered by the service for every window. */
export async function savePrefs(patch) {
  applyPrefs(patch);
  try {
    await api.patch('/api/prefs', patch);
  } catch { /* the choice still applies to this window */ }
}

export async function updateLibrary(patch) {
  const info = await api.patch('/api/library', patch);
  boot.value = { ...boot.value, library: info };
  bump();
  return info;
}

export async function uploadRecording(blob, meta) {
  const qs = new URLSearchParams(Object.entries(meta).filter(([, v]) => v != null && v !== ''));
  const rec = await api.upload(`/api/recordings?${qs}`, blob, (blob.type || 'audio/webm').split(';')[0]);
  K.recordings = [...K.recordings, rec];
  bump();
  return rec;
}
