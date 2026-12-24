// Kho ảnh: every photograph, findable without remembering a file name or a folder. Whole photographs
// in rows under plump years, one question a day, search and filters, choosing many at once; and the
// same photographs by the moments they were taken in and the folders they lie in.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, route, setQuery, go, cx, clamp } from '../lib/core.js';
import { db, patchPhotos, create, toast, person as getPerson, place as getPlace, event as getEvent, boot, indexing, firstName, dateLine } from '../lib/db.js';
import { justify, findPhotos } from '../lib/find.js';
import { moments as findMoments, mysteries, mysteryOfTheDay } from '../lib/curate.js';
import { fit } from '../lib/fit.js';
import { Photo, Portrait, Modal, PersonChip, describe } from '../components/ui.js';
import { Pieces, framing, useSize, NARROW } from '../components/pieces.js';
import { DateField, Picker } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { t, plural, fdate, longDate } from '../lib/i18n.js';
import { Rows, look, num, shown, useWidth } from './viewer.js';

const decadeLabel = (dec) => fdate(`${String(dec).slice(0, 3)}X`, { short: true });

const STATES = [
  ['undated', 'Undated'], ['guessed', 'Date guessed'], ['unidentified', 'Nobody named'], ['story', 'With a story'],
  ['voice', 'With a voice'], ['fav', 'Favourites'], ['missing', 'Original missing'], ['hidden', 'Hidden'],
];
const IS = {
  undated: (p) => !p.date,
  guessed: (p) => ['folder', 'filename', 'event'].includes(p.dateSrc),
  unidentified: (p) => !p.people.length,
  story: (p) => p.caption || p.voices,
  voice: (p) => p.voices,
  fav: (p) => p.favorite,
  missing: (p) => p.missing,
  hidden: (p) => p.hidden,
};

/** Two signs the shared set does not have. */
const Sign = ({ d }) => html`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg>`;
const SIFT = 'M4 7.5h7M17 7.5h3M4 16.5h3M13 16.5h7M14 4.8a2.7 2.7 0 1 0 0 5.4a2.7 2.7 0 0 0 0-5.4zM10 13.8a2.7 2.7 0 1 0 0 5.4a2.7 2.7 0 0 0 0-5.4z';
const UNSEEN = 'M4 4.5l16 15M9.5 6.2c.8-.2 1.6-.3 2.5-.3c4.6 0 7.7 3.4 9 6.1c-.6 1.2-1.5 2.5-2.7 3.6M6.2 7.8c-1.5 1.2-2.6 2.8-3.2 4.2c1.3 2.7 4.4 6.1 9 6.1c1.5 0 2.8-.4 4-.9M9.9 10a2.9 2.9 0 0 0 4.1 4.1';

function useFiltered(q) {
  const d = db();
  return useMemo(() => {
    let list = q.state === 'hidden' ? d.photos : d.visible;
    if (q.decade) list = list.filter((p) => p.year != null && Math.floor(p.year / 10) * 10 === Number(q.decade));
    if (q.year) list = list.filter((p) => p.year === Number(q.year));
    if (q.person) list = list.filter((p) => p.people.some((tg) => tg.id === q.person));
    if (q.place) list = list.filter((p) => p.placeId === q.place);
    if (q.event) list = list.filter((p) => p.eventId === q.event);
    if (q.src) list = list.filter((p) => p.src === q.src);
    if (q.folder != null) list = list.filter((p) => p.folder === q.folder);
    if (IS[q.state]) list = list.filter(IS[q.state]);
    return q.q ? findPhotos(q.q, list) : list;
  }, [d.rev, q.q, q.decade, q.year, q.person, q.place, q.event, q.src, q.folder, q.state]);
}

function activeFilters(q) {
  const out = [];
  if (q.q) out.push(['q', `“${q.q}”`]);
  if (q.decade) out.push(['decade', decadeLabel(q.decade)]);
  if (q.year) out.push(['year', q.year]);
  if (q.person) out.push(['person', firstName(getPerson(q.person)) || t('Someone')]);
  if (q.place) out.push(['place', getPlace(q.place)?.name || t('A place')]);
  if (q.event) out.push(['event', getEvent(q.event)?.title || t('An event')]);
  if (q.src && q.folder == null) out.push(['src', boot.value.library.sources.find((s) => s.id === q.src)?.label || t('A source')]);
  if (q.folder != null) out.push(['folder', q.folder || t('Top folder')]);
  if (q.state) out.push(['state', t(STATES.find((s) => s[0] === q.state)?.[1] || q.state)]);
  return out;
}

const dayOf = (time) => new Date(time).toLocaleDateString('sv'); // 2026-12-24, by the clock of this place
const today = () => dayOf(Date.now());
const kept = { get: () => { try { return localStorage.getItem('fc:question'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('fc:question', v); } catch { /* private mode */ } } };

export const Archive = () => (db().photos.length ? html`<${Photographs} />` : html`<${NoPhotos} />`);

/** A family that has not put a photograph here yet (the home page says it in the same words). */
function NoPhotos() {
  const s = indexing.value;
  const { online, shared } = boot.value;
  return html`<div class="page photo-room">
    <h1 class="display">${t('Archive')}</h1>
    <div class="empty">
      <h2 class="empty__title">${s?.running ? t('Your photographs are coming') : t('No photographs yet')}</h2>
      <p class="empty__text">${s?.running ? t('{done} of {found} are ready. They appear here by themselves.', { done: s.done, found: s.found })
        : online || shared ? t('They appear here once somebody in the family puts them online.') : t('Choose the folders they are in. The photographs stay where they are; the app only reads them.')}</p>
      ${!s?.running && !online && html`<a class="btn btn--primary" href="/vault"><${Icon} name="folder" />${t('Add photographs')}</a>`}
    </div>
  </div>`;
}

function Photographs() {
  const d = db();
  const q = route.value.query;
  const view = q.view === 'moments' || q.view === 'folders' ? q.view : 'years';
  const list = useFiltered(q);
  const ids = useMemo(() => list.map((p) => p.id), [list]);
  const [choosing, setChoosing] = useState(false);
  const [sel, setSel] = useState(new Set());
  const [sifting, setSifting] = useState(false);
  const [later, setLater] = useState(() => kept.get() === today()); // the question of the day was put off
  const [text, setText] = useState(q.q || '');
  const anchor = useRef(null);
  const box = useRef();
  const width = useWidth(box);
  const phone = window.innerWidth <= NARROW;
  useEffect(() => { setText(q.q || ''); }, [q.q]);
  useEffect(() => {
    const timer = setTimeout(() => { if (text !== (q.q || '')) setQuery({ q: text || null, ...(text && { view: null }) }); }, 250);
    return () => clearTimeout(timer);
  }, [text]);

  const asked = useRef(null);
  const riddle = useMemo(() => {
    if (later) return null;
    const m = mysteries().find((x) => x.photo.id === asked.current) || mysteryOfTheDay(); // the same one until it is answered
    asked.current = m?.photo.id;
    return m;
  }, [later, d.rev]);
  const filters = activeFilters(q);
  const first = d.dated[0]?.year;
  const stop = () => { setChoosing(false); setSel(new Set()); };
  const toggle = (p, e) => {
    const next = new Set(sel);
    if (e?.shiftKey && anchor.current != null) {
      const [a, b] = [ids.indexOf(anchor.current), ids.indexOf(p.id)];
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (ids[i]) next.add(ids[i]);
    } else if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
    anchor.current = p.id;
    setChoosing(true);
    setSel(next);
  };
  const seeAll = () => go('/archive', { replace: true, transition: false });

  const years = view === 'years';
  const asks = years && riddle && width > 0; // whether today has a question decides the shape of the head, so that nothing jumps while somebody types
  const beside = asks && width >= 1080;
  const choose = years && list.length > 0 && html`<button class=${phone ? 'text-btn photos__choose' : 'btn photos__choose'} aria-pressed=${choosing} onClick=${() => (choosing ? stop() : setChoosing(true))}>${choosing ? t('Stop selecting') : t('Select')}</button>`;
  const side = sifting && !phone ? html`<${Sift} q=${q} />`
    : asks && !filters.length ? html`<${Question} key=${riddle.photo.id} m=${riddle} onLater=${() => { kept.set(today()); setLater(true); }} />` : null;

  return html`<div class="page photo-room">
    <div ref=${box}>
      <header class=${cx('page__head photos', beside && 'photos--beside')}>
        <div class="photos__say">
          <h1 class="display">${t('Archive')}</h1>
          <div class="row photos__sum"><p class="lead">${filters.length ? t('Showing {n} of {photos}', { n: num(list.length), photos: plural(d.visible.length, 'photograph') })
            : first ? t(phone ? '{photos}, {year} to today' : '{photos} of ours, from {year} to today', { photos: plural(d.visible.length, 'photograph'), year: first }) : plural(d.visible.length, 'photograph')}</p>${phone && choose}</div>
        </div>
        <div class="photos__find">
          <div class="row">
            <label class="seek"><${Icon} name="search" />
              <input class="input" type="search" enterkeyhint="search" value=${text} placeholder=${t('Name, place, year…')} onInput=${(e) => setText(e.currentTarget.value)} aria-label=${t('Search the photographs')} />
              ${text && html`<button type="button" class="icon-btn seek__x" onClick=${() => setText('')} aria-label=${t('Clear the search')}><${Icon} name="close" /></button>`}</label>
            ${years && html`<button class="btn photos__sift" aria-expanded=${sifting} aria-pressed=${sifting || filters.some(([k]) => k !== 'q')} onClick=${() => setSifting(!sifting)}><${Sign} d=${SIFT} />${t('Filter')}</button>`}
          </div>
          <div class="row">
            <div class="segmented" role="tablist">
              ${[['years', t('By year')], ['moments', t('Moments')], ['folders', t('Folders')]].map(([v, l]) => html`<button key=${v} role="tab" aria-selected=${view === v} onClick=${() => { stop(); setSifting(false); setQuery({ view: v === 'years' ? null : v }); }}>${l}</button>`)}
            </div>
            ${!phone && choose}
          </div>
        </div>
        ${side && html`<div class="photos__side">${side}</div>`}
      </header>

      ${years && filters.length > 0 && html`<div class="photos__on">
        ${filters.map(([key, label]) => html`<button class="chip chip--on" key=${key} onClick=${() => setQuery({ [key]: null, ...(key === 'folder' && { src: null }) })} aria-label=${t('Remove filter {name}', { name: label })}>${label}<${Icon} name="close" /></button>`)}
        ${filters.length > 1 && html`<button class="text-btn" onClick=${seeAll}>${t('Clear all')}</button>`}
      </div>`}

      ${view === 'moments' ? html`<${Moments} width=${width} />`
        : view === 'folders' ? html`<${Folders} />`
          : list.length ? html`<${Sheet} list=${list} skip=${side && asks && !filters.length ? riddle.photo.id : null} sel=${sel} choosing=${choosing} onPhoto=${(p, e) => (choosing ? toggle(p, e) : look(p, ids))} onPick=${toggle}
              onAll=${(some) => setSel(new Set([...sel, ...some]))} />`
            : html`<div class="empty"><h2 class="empty__title">${t('Nothing found')}</h2><p class="empty__text">${t('Try fewer words, or take a filter away.')}</p><button class="btn btn--primary" onClick=${seeAll}>${t('See all photographs')}</button></div>`}
    </div>

    ${sifting && phone && html`<${Modal} title=${t('Filter')} onClose=${() => setSifting(false)}
      foot=${html`<button class="btn btn--primary" onClick=${() => setSifting(false)}>${t('See {photos}', { photos: plural(list.length, 'photograph') })}</button><span class="spacer" />${filters.length > 0 && html`<button class="text-btn" onClick=${seeAll}>${t('Clear all')}</button>`}`}>
      <${Sift} q=${q} /></${Modal}>`}
    ${choosing && html`<${Chosen} ids=${ids} sel=${sel} setSel=${setSel} hidden=${q.state === 'hidden'} stop=${stop} />`}
  </div>`;
}

// ---- the question of the day ---------------------------------------------------------------------

/** One photograph the family knows too little about, once a day: the whole picture, and beside it what we would like to know. */
function Question(props) {
  const box = useRef();
  const W = useWidth(box);
  return html`<div class="ask" ref=${box}>${W > 0 && html`<${QuestionPieces} W=${W} ...${props} />`}</div>`;
}

function QuestionPieces({ W, m, onLater }) {
  const say = useRef();
  const need = useSize(say)?.h || 0;
  const p = m.photo;
  const who = m.reasons.includes('who');
  const list = useMemo(() => mysteries().map((x) => x.photo.id), [db().rev]);
  const phone = window.innerWidth <= NARROW;
  const [gap, r, corner] = phone ? [5, 13, 14] : [7, 21, 18];
  const deep = Math.ceil(r * 2.18); // the knob of the photograph reaches this far into the words
  const beside = W >= 560 || p.ratio <= 1.05;
  let photo;
  let words;
  let pad;
  if (beside) {
    const w = Math.round(Math.min((phone ? 262 : clamp(W * 0.36, 250, 320)) * p.ratio, phone ? W - gap - 168 : W * 0.58));
    const h = Math.round(Math.max(w / p.ratio, need, phone ? 0 : 230));
    photo = { x: 0, y: 0, w, h };
    words = { x: w + gap, y: 0, w: W - w - gap, h };
    pad = phone ? [14, 10, 14, deep + 8] : [22, 30, 22, deep + 24];
  } else {
    photo = { x: 0, y: 0, w: W, h: Math.round(Math.min(W / p.ratio, Math.max(200, window.innerHeight * 0.34))) }; // the question is in sight as well
    words = { x: 0, y: photo.h + gap, w: W, h: Math.max(need, 150) };
    pad = [deep + 8, 18, 16, 18];
  }
  const view = framing(p, photo.w, photo.h);
  const words_ = who ? t('Do you know who is in this photograph?') : t('When could this have been taken?');
  const big = fit(words_, words.w - pad[1] - pad[3], phone ? (beside ? 96 : 66) : 132, phone ? { max: beside ? 23 : 30, min: 16, lines: beside ? 4 : 2, leading: 1.1 } : { max: clamp(words.w * 0.075, 40, 62), min: 22, lines: 3, leading: 1.08 });
  const open = (ask) => { stay = true; look(p, list, ask); };
  return html`<${Pieces} gap=${gap} r=${r} corner=${corner} style=${{ height: `${words.y + words.h}px` }} items=${[
    { key: 'photo', ...photo, photo: p, size: 'l', position: view.position, faces: view.faces, out: 5, vt: shown.value === p.id ? `photo-${p.id}` : undefined, label: `${t('Look closer')}: ${p.title || describe(p)}`, onClick: () => open(null) },
    { key: 'say', ...words, color: who ? 'var(--c-people)' : 'var(--c-journey)', out: 1, children: html`<div class="ask__in"><div class="ask__say" ref=${say} style=${{ padding: pad.map((v) => `${v}px`).join(' ') }}>
      ${!phone && html`<p class="ask__why">${t('A question for the whole family')}</p>`}
      <h2 class="big" style=${{ fontSize: `${big.size}px` }}>${big.rows.map((row) => html`<span class="line">${row}</span>`)}</h2>
      ${!phone && p.folder && html`<p class="ask__where">${t('It was found in “{folder}”.', { folder: p.folder.split('/').pop() })}</p>`}
      <div class="ask__do"><button class="btn btn--primary" onClick=${() => open(who ? 'who' : 'when')}>${t('I know')}</button><button class="text-btn" onClick=${onLater}>${t('Another day')}</button></div>
    </div></div>` },
  ]} />`;
}

// ---- filters ---------------------------------------------------------------------------------------

/** What to look for, a row for each kind. Everything is one tap; a long list unfolds in its place. */
function Sift({ q }) {
  const d = db();
  const [whole, setWhole] = useState({}); // the lists that were unfolded
  const has = useMemo(() => {
    const often = (m) => [...m.entries()].sort((a, b) => b[1].length - a[1].length).map((x) => x[0]);
    const [person, place, event] = [often(d.byPerson), often(d.byPlace), often(d.byEvent)];
    return {
      decades: [...new Set(d.dated.map((p) => Math.floor(p.year / 10) * 10))].sort((a, b) => a - b),
      person: [person.slice(0, 5), person], place: [place.slice(0, 5), place],
      event: [event.slice(0, 3), d.eventList.map((e) => e.id).filter((id) => d.byEvent.has(id))], // all of them in the order of time
      states: STATES.filter(([id]) => d.photos.some(IS[id])),
    };
  }, [d.rev]);
  const chip = (key, v, label, face) => {
    const on = q[key] === String(v);
    return html`<button type="button" class=${cx('chip', face && 'chip--person')} key=${v} aria-pressed=${on} onClick=${() => setQuery({ [key]: on ? null : v, ...(key === 'decade' && { year: null }) })}>${face && html`<${Portrait} person=${face} size=${29} round />`}${label}</button>`;
  };
  const row = (name, chips, many) => html`<div class="sift__row" role="group" aria-label=${name}><span class="label">${name}</span><div class=${cx('sift__chips', many && 'sift__chips--many')}>${chips}</div></div>`;
  const list = (name, key, label, face = () => null) => {
    const [few, all] = has[key];
    const more = !whole[key] && all.length > few.length + 1;
    const some = !more ? all : few.includes(q[key]) || !all.includes(q[key]) ? few : [q[key], ...few]; // the one chosen stays in sight
    return all.length > 0 && row(name, [...some.map((id) => chip(key, id, label(id), face(id))),
      more && html`<button type="button" class="chip choose" key="more" aria-expanded="false" onClick=${() => setWhole({ ...whole, [key]: true })}>${t('Show all {n}', { n: num(all.length) })}</button>`], !more && all.length > 15);
  };
  return html`<div class="sift">
    ${has.decades.length > 1 && row(t('Decade'), has.decades.map((dec) => chip('decade', dec, dec)))}
    ${list(t('Person'), 'person', (id) => firstName(getPerson(id)), getPerson)}
    ${list(t('Place'), 'place', (id) => getPlace(id).name)}
    ${list(t('Event'), 'event', (id) => getEvent(id).title)}
    ${row(t('State'), has.states.map(([id, label]) => chip('state', id, t(label))))}
  </div>`;
}

// ---- rows of photographs under their years ---------------------------------------------------------

/** The photographs by year. Thin years of one decade are gathered (1952 to 1959), so that the early
 *  decades do not become a staircase of single photographs. */
function byYears(list) {
  const groups = [];
  let cur = null;
  for (const p of list) {
    // a photograph dated only to a decade is filed under that decade, never under its middle year
    const vague = p.precision === 'decade' || p.precision === 'century';
    const year = p.year == null ? null : vague ? Math.floor(p.lo / 10) * 10 : p.year;
    const decade = year == null ? 'u' : Math.floor(year / 10);
    if (!cur || cur.decade !== decade || cur.vague !== vague || (cur.items.length >= 10 && cur.last !== year)) {
      cur = { key: `${decade}${vague}${year}`, decade, vague, first: year, last: year, items: [] };
      groups.push(cur);
    }
    cur.items.push(p);
    cur.last = year;
  }
  return groups.reduce((out, g) => { // two or three left over at the end of a decade join the years before them
    const before = out[out.length - 1];
    if (before && before.decade === g.decade && before.vague === g.vague && g.items.length < 4) {
      before.items = [...before.items, ...g.items];
      before.last = g.last;
    } else out.push(g);
    return out;
  }, []);
}

const breadth = (items) => items.reduce((n, p) => n + clamp(p.ratio, 0.3, 4), 0);

/** Where everything lies, for a page of this width. */
function arrange(list, width, plain) {
  const phone = width < 700;
  const gap = phone ? 7 : 12;
  const target = phone ? 126 : width > 1500 ? 250 : 212;
  const gutter = plain || width < 860 ? 0 : 178; // room for the year beside its photographs
  const apart = phone ? 20 : 58;
  const head = plain || gutter ? 0 : 54;
  const sections = [];
  let y = 0;
  let shelf = []; // small groups that stand on one line, each with its year
  const wide = (g) => gutter + breadth(g.items) * target + gap * (g.items.length - 1);
  const put = () => {
    if (!shelf.length) return;
    const taken = shelf.reduce((n, g) => n + gutter + gap * (g.items.length - 1), 0) + apart * (shelf.length - 1);
    const h = Math.round(Math.min(target * (phone ? 1.6 : 1.3), (width - taken) / shelf.reduce((n, g) => n + breadth(g.items), 0)));
    let x = 0;
    for (const g of shelf) {
      let at = x + gutter;
      const items = g.items.map((item) => { const c = { item, x: at, w: Math.round(clamp(item.ratio, 0.3, 4) * h) }; at += c.w + gap; return c; });
      sections.push({ ...g, x, y, height: head + h, rows: [{ y: y + head, h, items }] });
      x = at - gap + apart;
    }
    y += head + h + apart;
    shelf = [];
  };
  for (const g of plain ? [{ key: 'all', items: list }] : byYears(list)) {
    if (wide(g) <= width) {
      if (shelf.length && (!gutter || [...shelf, g].reduce((n, q) => n + wide(q) + apart, -apart) > width)) put();
      shelf.push(g);
    } else {
      put();
      const j = justify(g.items, width - gutter, { target, gap });
      sections.push({ ...g, x: 0, y, height: head + j.height, rows: j.rows.map((r) => ({ y: y + head + r.y, h: r.h, items: r.items.map((c) => ({ ...c, x: gutter + c.x })) })) });
      y += head + j.height + apart;
    }
  }
  put();
  return { sections, gutter, height: Math.max(0, y - apart) };
}

let stay = false; // the photograph was opened from the question: afterwards the page is still at the question

const hint = (p) => [p.title, dateLine(p), p.dupes > 1 && t('{n} copies on disk', { n: p.dupes })].filter(Boolean).join(' · ');

/** Every photograph whole, in rows. Only what is near the window exists, so that tens of thousands of
 *  them stay quick. `plain`: rows without years. `skip`: shown elsewhere on this page already. */
export function Sheet({ list, plain = false, sel, choosing = false, skip, onPhoto, onPick, onAll }) {
  const box = useRef();
  const width = useWidth(box);
  const [[top, tall], setView] = useState([0, window.innerHeight]);
  const layout = useMemo(() => (width ? arrange(list, width, plain) : null), [list, width, plain]);
  useEffect(() => {
    let frame = 0;
    let last = [1e9, 0];
    const read = () => {
      frame = 0;
      if (!box.current) return;
      const now = [-box.current.getBoundingClientRect().top, window.innerHeight];
      if (Math.abs(now[0] - last[0]) < 250 && now[1] === last[1]) return; // enough lies ready above and below
      last = now;
      setView(now);
    };
    const soon = () => { frame ||= requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    return () => { window.removeEventListener('scroll', soon); window.removeEventListener('resize', soon); cancelAnimationFrame(frame); };
  }, []);

  // whoever went on from photograph to photograph comes back to the one they saw last
  const now = route.value.query.photo;
  useEffect(() => {
    if (!now) stay = false;
    if (!now || stay || !layout || !box.current) return;
    const row = layout.sections.flatMap((s) => s.rows).find((r) => r.items.some((c) => c.item.id === now));
    if (!row) return;
    const y = box.current.getBoundingClientRect().top + row.y;
    if (y < 90 || y + row.h > window.innerHeight - 70) window.scrollBy(0, y - (window.innerHeight - row.h) / 2);
  }, [now]);

  // a finger that stays on a photograph chooses it
  const g = useRef({}).current;
  const let_go = () => { clearTimeout(g.timer); g.timer = null; };
  const hold = onPick && {
    onPointerDown: (e) => {
      const id = e.target.closest('[data-id]')?.dataset.id;
      g.held = false;
      if (e.pointerType !== 'touch' || choosing || !id) return;
      Object.assign(g, { x: e.clientX, y: e.clientY });
      g.timer = setTimeout(() => { g.timer = null; g.held = true; navigator.vibrate?.(12); onPick(db().byId.get(id)); }, 460);
    },
    onPointerMove: (e) => { if (g.timer && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 9) let_go(); },
    onPointerUp: let_go,
    onPointerCancel: let_go,
    onContextMenu: (e) => { if (g.timer || g.held) e.preventDefault(); },
    onClickCapture: (e) => { if (g.held) { g.held = false; e.stopPropagation(); e.preventDefault(); } },
  };

  const [lo, hi] = [top - 900, top + tall + 900];
  const near = layout ? layout.sections.filter((s) => s.y + s.height > lo && s.y < hi) : [];
  return html`<div class=${cx('sheet', choosing && 'sheet--choosing')} ref=${box} style=${{ height: layout ? `${layout.height}px` : '70vh' }} ...${hold || {}}>
    ${near.flatMap((s) => [
      !plain && html`<${YearWord} key=${`y${s.key}`} s=${s} gutter=${layout.gutter} choosing=${choosing} onAll=${onAll} />`,
      ...s.rows.filter((r) => r.y + r.h > lo && r.y < hi).flatMap((r) => r.items.map(({ item: p, x, w }) => {
        const on = !!sel?.has(p.id);
        return html`<div class=${cx('shot', on && 'shot--on')} key=${p.id} data-id=${p.id} style=${{ top: `${r.y}px`, left: `${x}px`, width: `${w}px`, height: `${r.h}px` }}>
          <button class="shot__open" onClick=${(e) => onPhoto(p, e)} aria-label=${p.title || `${describe(p)}, ${dateLine(p)}`} aria-pressed=${choosing ? on : undefined} title=${hint(p)}>
            <${Photo} p=${p} vt=${shown.value === p.id && p.id !== skip ? `photo-${p.id}` : undefined} /></button>
          ${(p.favorite || p.voices > 0) && html`<span class="shot__marks">${p.favorite && html`<${Icon} name="heart" fill />`}${p.voices > 0 && html`<${Icon} name="mic" />`}</span>`}
          ${onPick && html`<button class="shot__pick" tabindex="-1" aria-hidden="true" onClick=${(e) => onPick(p, e)}><${Icon} name="check" /></button>`}
        </div>`;
      })),
    ])}
  </div>`;
}

/** The year beside its photographs (above them on a phone); it stays in sight while they pass. */
function YearWord({ s, gutter, choosing, onAll }) {
  const word = s.first == null ? t('Undated') : s.vague ? decadeLabel(s.first) : String(s.first);
  const to = !s.vague && s.last !== s.first ? s.last : null;
  const big = gutter ? fit(word, gutter - 30, 96, { max: 50, min: 22, lines: 3, leading: 1.02 }) : { size: 28, rows: [to ? `${word}–${to}` : word] };
  return html`<div class=${cx('years', gutter > 0 && 'years--beside')} style=${{ left: `${s.x}px`, top: `${s.y}px`, height: `${s.height}px`, width: gutter ? `${gutter}px` : '100%' }}><div class="years__in">
    <a class="big" style=${{ fontSize: `${big.size}px` }} href=${s.first == null ? '/archive?state=undated' : `/journey?y=${s.first}`} title=${s.first == null ? undefined : t('Go to {year} in the Journey', { year: s.first })}>${big.rows.map((row) => html`<span class="line">${row}</span>`)}</a>
    ${gutter > 0 && to && html`<span class="label">${t('to {year}', { year: to })}</span>`}
    ${choosing && onAll ? html`<button class="text-btn" onClick=${() => onAll(s.items.map((p) => p.id))}>${t('Select all {n}', { n: num(s.items.length) })}</button>`
      : html`<span class="label">${plural(s.items.length, 'photograph')}</span>`}
  </div></div>`;
}

// ---- many at once ----------------------------------------------------------------------------------

function Chosen({ ids, sel, setSel, hidden, stop }) {
  const [act, setAct] = useState(null);
  const [date, setDate] = useState(null);
  const n = sel.size;
  const some = plural(n, 'photograph');
  // with a keyboard at hand, one can type at once (a dialog puts the focus on its first button)
  useEffect(() => { if (act && matchMedia('(hover: hover)').matches) document.querySelector('.modal .input')?.focus(); }, [act]);
  const all = [...sel];
  const done = (text) => { toast(text); stop(); };
  const dateThem = async (v) => { await patchPhotos(all, { date: v }); done(t('Dated {date}', { date: fdate(v) })); };
  const story = async () => {
    const title = t('A new story');
    const rec = await create('stories', { title, subtitle: '', slides: [{ id: 's0', type: 'title', title, subtitle: '' }, ...ids.filter((id) => sel.has(id)).map((id, i) => ({ id: `s${i + 1}`, type: 'photo', photoId: id, caption: '' }))] });
    go(`/stories/${rec.id}/edit`);
  };
  const acts = [
    [html`<${Icon} name="calendar" />`, t('Date'), () => { setDate(null); setAct('date'); }],
    [html`<${Icon} name="people" />`, t('Who is in them'), () => setAct('person')],
    [html`<${Icon} name="pin" />`, t('Place'), () => setAct('place')],
    [html`<${Icon} name="star" />`, t('Event'), () => setAct('event')],
    [html`<${Icon} name="heart" />`, t('Favourite'), async () => { await patchPhotos(all, { favorite: true }); done(t('Marked as favourites')); }],
    [html`<${Icon} name="film" />`, t('Make a story'), story],
    [html`<${Sign} d=${UNSEEN} />`, hidden ? t('Show again') : t('Hide'), async () => { await patchPhotos(all, { hidden: !hidden }); done(hidden ? t('Shown again') : t('Hidden. They are still in their folders, and here under “Hidden”.')); }],
  ];
  return html`<div class="chosen" role="toolbar" aria-label=${t('Selected photographs')}>
      <span class="chosen__count">${n ? t('{photos} selected', { photos: some }) : t('Tap the photographs you want')}</span>
      <div class="chosen__row">
        <div class="chosen__acts">${n > 0 && acts.map(([icon, label, run]) => html`<button class="btn btn--small" key=${label} onClick=${run}>${icon}${label}</button>`)}</div>
        <div class="chosen__more">${n < ids.length && html`<button class="text-btn" onClick=${() => setSel(new Set(ids))}>${t('Select all {n}', { n: num(ids.length) })}</button>`}
          ${n > 0 && html`<button class="text-btn" onClick=${() => setSel(new Set())}>${t('Clear')}</button>`}</div>
      </div>
      <button class="icon-btn" onClick=${stop} aria-label=${t('Stop selecting')}><${Icon} name="close" /></button>
    </div>
    ${act === 'date' && html`<${Modal} title=${t('When was this?')} onClose=${() => setAct(null)} foot=${html`<button class="btn btn--primary" disabled=${!date} onClick=${() => dateThem(date)}>${t('Set the date')}</button>`}>
      <div class="stack"><p class="muted">${t('One date for {photos}: as exact or as vague as you know it.', { photos: some })}</p>
      <${DateField} placeholder=${t('e.g. 1962, or summer 1975')} onChange=${setDate} onSave=${dateThem} /></div>
    </${Modal}>`}
    ${act === 'person' && html`<${Modal} title=${t('Who is in these photographs?')} onClose=${() => setAct(null)}>
      <${Picker} kind="person" onPick=${async (id) => { await patchPhotos(all, {}, { addPeople: [id] }); done(t('{name} tagged in {photos}', { name: firstName(getPerson(id)), photos: some })); }} /></${Modal}>`}
    ${act === 'place' && html`<${Modal} title=${t('Where were they taken?')} onClose=${() => setAct(null)}>
      <${Picker} kind="place" onPick=${async (id) => { await patchPhotos(all, { placeId: id }); done(t('Place recorded')); }} /></${Modal}>`}
    ${act === 'event' && html`<${Modal} title=${t('Which event do they belong to?')} onClose=${() => setAct(null)}>
      <${Picker} kind="event" onPick=${async (id) => { await patchPhotos(all, { eventId: id }); done(t('Added to the event')); }} /></${Modal}>`}`;
}

// ---- moments ---------------------------------------------------------------------------------------

/** Long lists come a few at a time: more when the end comes near. */
function useMore(total, step) {
  const [n, setN] = useState(step);
  const end = useRef();
  useEffect(() => {
    if (n >= total || !end.current) return undefined;
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) setN((v) => v + step); }, { rootMargin: '900px' });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [n, total]);
  return [n, html`<div ref=${end} />`];
}

function Moments({ width }) {
  const d = db();
  const list = useMemo(() => findMoments(), [d.rev]);
  const [n, end] = useMore(list.length, 24);
  const [naming, setNaming] = useState(null);
  const [title, setTitle] = useState('');
  if (!list.length) return html`<div class="empty"><h2 class="empty__title">${t('No moments yet')}</h2><p class="empty__text">${t('Photographs taken within a few hours of each other gather here by themselves, once there are some from a camera or a phone.')}</p></div>`;
  const save = async () => {
    const m = naming;
    if (!m || !title.trim()) return;
    const ev = await create('events', { title: title.trim(), kind: 'other', date: dayOf(m.start), people: [] });
    await patchPhotos(m.photos.map((p) => p.id), { eventId: ev.id });
    toast(t('“{title}” is now an event', { title: title.trim() }));
    setNaming(null);
  };
  const beside = width >= 900;
  return html`<div class="moments-list">
    <p class="muted">${t('Photographs taken within a few hours of each other. Give a moment a name and it becomes an event.')}</p>
    ${list.slice(0, n).map((m) => {
      const ev = m.eventId ? d.events.get(m.eventId) : null;
      const days = Math.round((m.end - m.start) / 864e5);
      const people = [...new Set(m.photos.flatMap((p) => p.people.map((tg) => tg.id)))].slice(0, beside ? 4 : 6);
      return html`<section class=${cx('moment', beside && 'moment--beside')} key=${m.id}>
        <header>
          <h2 class="title">${ev ? html`<a href=${`/events/${ev.id}`}>${ev.title}</a>` : html`<span class="faint">${t('No name yet')}</span>`}</h2>
          <p class="label">${longDate(new Date(m.start))}${days ? `, ${plural(days + 1, 'day')}` : ''}, ${plural(m.photos.length, 'photograph')}</p>
          ${people.length > 0 && html`<div class="moment__who">${people.map((id) => html`<${PersonChip} id=${id} key=${id} />`)}</div>`}
          ${!ev && html`<button class="btn btn--small btn--warm" onClick=${() => { setTitle(''); setNaming(m); }}>${t('Name this moment')}</button>`}
        </header>
        <${Rows} list=${m.photos} width=${beside ? width - 330 : width} target=${beside ? 168 : 124} gap=${beside ? 10 : 7} max=${2} onPhoto=${(p) => look(p, m.photos.map((x) => x.id))} />
      </section>`;
    })}
    ${end}
    ${naming && html`<${Modal} title=${t('What was this moment?')} onClose=${() => setNaming(null)}
        foot=${html`<span class="spacer" /><button class="btn" onClick=${() => setNaming(null)}>${t('Cancel')}</button><button class="btn btn--primary" disabled=${!title.trim()} onClick=${save}>${t('Make it an event')}</button>`}>
      <p class="muted">${t('{photos} from {date} will then belong together.', { photos: plural(naming.photos.length, 'photograph'), date: longDate(naming.start) })}</p>
      <input class="input input--display" value=${title} placeholder=${t("Tết at Bà's house, a day at the beach…")} onInput=${(e) => setTitle(e.currentTarget.value)} onKeyDown=${(e) => e.key === 'Enter' && save()} />
    </${Modal}>`}
  </div>`;
}

// ---- folders ---------------------------------------------------------------------------------------

function Folders() {
  const d = db();
  const { sources } = boot.value.library;
  const groups = useMemo(() => {
    const m = new Map();
    for (const p of d.photos) {
      const k = `${p.src}\u0000${p.folder}`;
      if (!m.has(k)) m.set(k, { src: p.src, folder: p.folder, photos: [] });
      m.get(k).photos.push(p);
    }
    return [...m.values()].sort((a, b) => a.folder.localeCompare(b.folder, undefined, { numeric: true }));
  }, [d.rev]);
  const [n, end] = useMore(groups.length, 36);
  return html`<div class="boxes">
    <p class="muted">${t('The folders just as they are. This app only reads them.')}</p>
    <div class="boxes__list">${groups.slice(0, n).map((g) => {
      const parts = g.folder.split('/').filter(Boolean);
      const dated = g.photos.filter((p) => p.date);
      const span = dated.length ? [...new Set([dated[0].year, dated[dated.length - 1].year])].join('–') : t('Undated');
      const some = [];
      let wide = 0;
      for (const p of g.photos) { if (some.length >= 6 || (some.length && wide + p.ratio > 6.2)) break; some.push(p); wide += p.ratio; }
      return html`<a class="box" key=${g.src + g.folder} href=${`/archive?src=${encodeURIComponent(g.src || '')}&folder=${encodeURIComponent(g.folder)}`}>
        <span class="box__name">${parts.length > 1 && html`<span class="label">${parts.slice(0, -1).join(' / ')}</span>`}<span class="title">${parts[parts.length - 1] || sources.find((s) => s.id === g.src)?.label || t('Top folder')}</span></span>
        <span class="box__some">${some.map((p) => html`<${Photo} p=${p} key=${p.id} style=${{ flex: `${p.ratio} 1 0`, aspectRatio: String(p.ratio) }} />`)}${wide < 5.4 && html`<span style=${{ flex: `${5.4 - wide} 1 0` }} />`}</span>
        <span class="label">${plural(g.photos.length, 'photograph')}, ${span}</span>
      </a>`;
    })}</div>
    ${end}
  </div>`;
}
