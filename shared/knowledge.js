// The family's knowledge and the rules that keep it consistent, wherever it is kept: in files on this
// computer (server/store.js) or in the family's private website (cloud/archive.js).

import { isValid } from './edtf.js';

export const COLLECTIONS = ['people', 'relations', 'places', 'events', 'chapters', 'stories', 'recordings'];

// Fields each kind of record may contain. Unknown fields are ignored on input, which keeps the
// files clean and documented.
const FIELDS = {
  people: ['name', 'nickname', 'gender', 'born', 'bornPlace', 'died', 'diedPlace', 'bio', 'portrait', 'notes'],
  relations: ['type', 'a', 'b', 'from', 'to', 'kind'],
  places: ['name', 'area', 'country', 'lat', 'lon', 'notes'],
  events: ['title', 'kind', 'date', 'placeId', 'people', 'cover', 'story'],
  chapters: ['title', 'subtitle', 'from', 'to', 'intro', 'cover'],
  stories: ['title', 'subtitle', 'slides', 'music', 'cover'],
  recordings: ['file', 'mime', 'durationSec', 'speaker', 'photoId', 'personId', 'eventId', 'title', 'transcript', 'recordedAt'],
};
const PHOTO_FIELDS = ['title', 'caption', 'date', 'placeId', 'eventId', 'people', 'favorite', 'hidden', 'focus'];
const DATE_FIELDS = new Set(['born', 'died', 'date', 'from', 'to']);

function clean(collection, input) {
  const out = {};
  for (const k of FIELDS[collection]) {
    if (!(k in input)) continue;
    let v = input[k];
    if (typeof v === 'string') v = v.trim();
    if (DATE_FIELDS.has(k) && collection !== 'chapters' && v && !isValid(v)) throw new Error(`"${v}" is not a valid date.`);
    out[k] = v === undefined ? null : v;
  }
  return out;
}

export class Knowledge {
  constructor() {
    this.data = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
    this.photos = {};
  }

  /** Called with the name of whatever changed. Subclasses save it. */
  schedule() {}

  all() {
    return { ...this.data, photos: this.photos };
  }

  find(collection, id) {
    return this.data[collection].find((r) => r.id === id) || null;
  }

  // ---- records ------------------------------------------------------------------------------

  create(collection, input) {
    if (!FIELDS[collection]) throw new Error(`Unknown collection ${collection}`);
    const rec = clean(collection, input);
    if (collection === 'relations') this.validateRelation(rec);
    const label = rec.name || rec.title || (collection === 'relations' ? `${rec.type}-${rec.a}-${rec.b}` : collection);
    const taken = new Set(this.data[collection].map((r) => r.id));
    const id = input.id && !taken.has(input.id) ? String(input.id) : readableId(label, taken);
    const now = nowIso();
    const record = { id, ...rec, createdAt: now, updatedAt: now };
    this.data[collection].push(record);
    this.schedule(collection);
    return record;
  }

  update(collection, id, patch) {
    const rec = this.find(collection, id);
    if (!rec) throw new Error('Not found');
    const changes = clean(collection, patch);
    Object.assign(rec, changes, { updatedAt: nowIso() });
    if (collection === 'relations') this.validateRelation(rec);
    this.schedule(collection);
    return rec;
  }

  remove(collection, id) {
    const list = this.data[collection];
    const idx = list.findIndex((r) => r.id === id);
    if (idx < 0) throw new Error('Not found');
    const [removed] = list.splice(idx, 1);
    this.schedule(collection);
    this.cascade(collection, id);
    return removed;
  }

  validateRelation(r) {
    if (!['parent', 'partner'].includes(r.type)) throw new Error('A relation is either "parent" or "partner".');
    if (!this.find('people', r.a) || !this.find('people', r.b)) throw new Error('Both people must exist.');
    if (r.a === r.b) throw new Error('A person cannot be related to themselves.');
    const dup = this.data.relations.find((x) => x !== r && x.type === r.type
      && ((x.a === r.a && x.b === r.b) || (r.type === 'partner' && x.a === r.b && x.b === r.a)));
    if (dup) throw new Error('This relationship already exists.');
    if (r.type === 'parent') {
      const parents = this.data.relations.filter((x) => x !== r && x.type === 'parent' && x.b === r.b);
      if (parents.length >= 2) throw new Error('This person already has two parents recorded.');
    }
  }

  /** Keep references consistent when something is removed. Photos and files are never touched. */
  cascade(collection, id) {
    const touch = new Set();
    if (collection === 'people') {
      const before = this.data.relations.length;
      this.data.relations = this.data.relations.filter((r) => r.a !== id && r.b !== id);
      if (this.data.relations.length !== before) touch.add('relations');
      for (const ann of Object.values(this.photos)) {
        if (ann.people?.some((p) => p.id === id)) {
          ann.people = ann.people.filter((p) => p.id !== id);
          touch.add('photos');
        }
      }
      for (const e of this.data.events) {
        if (e.people?.includes(id)) { e.people = e.people.filter((p) => p !== id); touch.add('events'); }
      }
      for (const r of this.data.recordings) {
        if (r.speaker === id) { r.speaker = null; touch.add('recordings'); }
        if (r.personId === id) { r.personId = null; touch.add('recordings'); }
      }
    }
    if (collection === 'places') {
      for (const ann of Object.values(this.photos)) if (ann.placeId === id) { ann.placeId = null; touch.add('photos'); }
      for (const e of this.data.events) if (e.placeId === id) { e.placeId = null; touch.add('events'); }
      for (const p of this.data.people) {
        if (p.bornPlace === id) { p.bornPlace = null; touch.add('people'); }
        if (p.diedPlace === id) { p.diedPlace = null; touch.add('people'); }
      }
    }
    if (collection === 'events') {
      for (const ann of Object.values(this.photos)) if (ann.eventId === id) { ann.eventId = null; touch.add('photos'); }
      for (const r of this.data.recordings) if (r.eventId === id) { r.eventId = null; touch.add('recordings'); }
    }
    for (const t of touch) this.schedule(t);
  }

  // ---- photo annotations --------------------------------------------------------------------

  patchPhoto(id, patch, { addPeople = [], removePeople = [] } = {}) {
    const ann = { ...(this.photos[id] || {}) };
    for (const k of PHOTO_FIELDS) {
      if (!(k in patch)) continue;
      let v = patch[k];
      if (typeof v === 'string') v = v.trim();
      if (k === 'date' && v && !isValid(v)) throw new Error(`"${v}" is not a valid date.`);
      if (k === 'people') v = normalizePeople(v);
      if (v === '' || v === null || v === false || (Array.isArray(v) && !v.length)) delete ann[k];
      else ann[k] = v;
    }
    if (addPeople.length || removePeople.length) {
      let people = normalizePeople(ann.people || []).filter((p) => !removePeople.includes(p.id));
      for (const pid of addPeople) if (!people.some((p) => p.id === pid)) people.push({ id: pid });
      if (people.length) ann.people = people; else delete ann.people;
    }
    const keys = Object.keys(ann).filter((k) => k !== 'updatedAt');
    if (keys.length) this.photos[id] = { ...ann, updatedAt: nowIso() };
    else delete this.photos[id];
    this.schedule('photos');
    return this.photos[id] || {};
  }
}

function normalizePeople(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const p of list) {
    const id = typeof p === 'string' ? p : p?.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const item = { id };
    if (typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      item.x = Math.round(Math.min(1, Math.max(0, p.x)) * 1000) / 1000;
      item.y = Math.round(Math.min(1, Math.max(0, p.y)) * 1000) / 1000;
    }
    out.push(item);
  }
  return out;
}

export function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'item';
}

/** A readable, stable identifier: "tran-van-khai", or "tran-van-khai-2" if taken. */
export function readableId(text, taken) {
  const base = slugify(text);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export const nowIso = () => new Date().toISOString();
