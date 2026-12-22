// The online sample has no local service behind it: this plain script, loaded before the app, stands
// in for it. It answers the app's /api requests from a snapshot of the sample family. A visitor can
// name, date, write and record; it all lives in this tab only and is gone when the page is reloaded.
(() => {
  const root = document.documentElement;
  const BASE = root.dataset.base || '';
  const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
  const write = (store, key, value) => { try { store.setItem(key, value); } catch { /* private mode */ } };
  const prefs = () => { try { return JSON.parse(read(localStorage, 'fc:prefs') || '{}'); } catch { return {}; } };

  // Visitors start in Vietnamese unless they have chosen a language here before.
  let lang = prefs().lang === 'en' ? 'en' : 'vi';
  if (!prefs().lang) write(localStorage, 'fc:prefs', JSON.stringify({ lang }));

  // The front page is the welcome; a link to any other page opens the sample family directly.
  const atFront = location.pathname.replace(/\/(index\.html)?$/, '') === BASE && !location.search;
  let open = !atFront || read(sessionStorage, 'fc:open') === '1';

  const snapshots = new Map();
  const realFetch = window.fetch.bind(window);
  function snapshot() {
    if (!snapshots.has(lang)) {
      snapshots.set(lang, realFetch(`${BASE}/data/${lang}.json`).then((r) => {
        if (!r.ok) throw new Error(`Request failed (${r.status})`);
        return r.json();
      }).catch((e) => { snapshots.delete(lang); throw e; }));
    }
    return snapshots.get(lang);
  }

  const listeners = {};
  window.EventSource = class {
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); }
    close() {}
  };
  const emit = (name, data = {}) => (listeners[name] || []).forEach((fn) => fn({ data: JSON.stringify(data) }));

  // Recordings stay in memory; the player asks for them by file name.
  const voices = new Map();
  const RealAudio = window.Audio;
  window.Audio = function Audio(src) {
    const name = /\/media\/recordings\/([^/]+)$/.exec(src || '')?.[1];
    return new RealAudio(name && voices.get(decodeURIComponent(name)) || src);
  };

  const now = () => new Date().toISOString();
  const empty = (v) => v === '' || v === null || v === false || (Array.isArray(v) && !v.length);
  const fail = (status, vi, en) => { throw Object.assign(new Error(lang === 'vi' ? vi : en), { status }); };

  function patchPhoto(photos, id, { patch = {}, addPeople = [], removePeople = [] }) {
    const ann = { ...photos[id] };
    for (const [k, v] of Object.entries(patch)) { if (empty(v)) delete ann[k]; else ann[k] = v; }
    const people = (ann.people || []).filter((p) => !removePeople.includes(p.id));
    for (const pid of addPeople) if (!people.some((p) => p.id === pid)) people.push({ id: pid });
    if (people.length) ann.people = people; else delete ann.people;
    if (Object.keys(ann).some((k) => k !== 'updatedAt')) photos[id] = { ...ann, updatedAt: now() }; else delete photos[id];
    return photos[id] || {};
  }

  function create(k, collection, input) {
    const id = `${collection}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const rec = { ...input, id, createdAt: now(), updatedAt: now() };
    k[collection].push(rec);
    return rec;
  }

  /** The same housekeeping as the service: nothing keeps pointing at something removed. */
  function remove(k, collection, id) {
    k[collection] = k[collection].filter((r) => r.id !== id);
    const clear = (list, ...fields) => list.forEach((r) => fields.forEach((f) => { if (r[f] === id) r[f] = null; }));
    const anns = Object.values(k.photos);
    if (collection === 'people') {
      k.relations = k.relations.filter((r) => r.a !== id && r.b !== id);
      anns.forEach((a) => { if (a.people) a.people = a.people.filter((p) => p.id !== id); });
      k.events.forEach((e) => { if (e.people) e.people = e.people.filter((p) => p !== id); });
      clear(k.recordings, 'speaker', 'personId');
    }
    if (collection === 'places') { clear(anns, 'placeId'); clear(k.events, 'placeId'); clear(k.people, 'bornPlace', 'diedPlace'); }
    if (collection === 'events') { clear(anns, 'eventId'); clear(k.recordings, 'eventId'); }
    return { removed: id };
  }

  async function answer(method, url, body, type) {
    const [, a, b, c] = url.pathname.split('/').filter(Boolean);
    const route = `${method} ${a}`;
    if (route === 'GET bootstrap') {
      const p = prefs();
      return {
        version: 'online', online: true, library: open ? (await snapshot()).library : null, recent: [],
        prefs: { lang, ...(p.chosen ? { theme: p.theme } : {}) },
        demo: { running: false, step: '', done: 0, total: 0, error: null, available: true }, index: null, platform: 'web',
      };
    }
    if (route === 'PATCH prefs') {
      const other = (body.lang === 'vi' || body.lang === 'en') && body.lang !== lang;
      if (other) { lang = body.lang; if (open) { await snapshot(); setTimeout(() => emit('library')); } }
      return body;
    }
    if (method === 'POST' && a === 'library' && b === 'demo') {
      await snapshot();
      open = true;
      write(sessionStorage, 'fc:open', '1');
      return { started: true };
    }
    const s = await snapshot();
    const k = s.knowledge;
    if (route === 'PATCH library') return Object.assign(s.library, body);
    if (route === 'GET catalog') return { version: 1, photos: s.catalog };
    if (route === 'GET knowledge') return structuredClone(k);
    if (route === 'GET photo' && s.details[b]) return { ...s.details[b], annotation: k.photos[b] || {} };
    if (route === 'GET music') return [];
    if (route === 'PATCH photos') {
      if (b) return patchPhoto(k.photos, b, body);
      return { updated: body.ids.length, annotations: Object.fromEntries(body.ids.map((id) => [id, patchPhoto(k.photos, id, body)])) };
    }
    if (a === 'c' && k[b]) {
      if (method === 'POST') return create(k, b, body);
      if (method === 'DELETE') return remove(k, b, c);
      const rec = k[b].find((r) => r.id === c);
      if (method === 'PATCH' && rec) return Object.assign(rec, body, { updatedAt: now() });
    }
    if (route === 'POST recordings') {
      const q = url.searchParams;
      const file = `voice-${Date.now().toString(36)}`;
      voices.set(file, URL.createObjectURL(body));
      return create(k, 'recordings', {
        file, mime: type, durationSec: Number(q.get('duration')) || null, speaker: q.get('speaker'),
        photoId: q.get('photoId') || q.get('photo'), personId: q.get('personId') || q.get('person'), eventId: q.get('eventId') || q.get('event'),
        title: q.get('title') || '', transcript: '', recordedAt: now(),
      });
    }
    return fail(404, 'Bản xem thử trên web không có chức năng này.', 'This is not available in the online sample.');
  }

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    const type = init.headers?.['content-type'] || '';
    const body = typeof init.body === 'string' && type === 'application/json' ? JSON.parse(init.body) : init.body;
    const reply = (data, status) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    try {
      return reply(await answer(init.method || 'GET', url, body, type), 200);
    } catch (e) {
      return reply({ error: e.message }, e.status || 500);
    }
  };
})();
