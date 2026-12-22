// The Archive: every photograph, findable without remembering a file name or a folder.
// A contact sheet by year (proportions never cropped), lenses, search, selection, moments, folders.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, route, setQuery, go, cx } from '../lib/core.js';
import { db, viewerList, openPhoto, patchPhotos, create, toast, person as getPerson, place as getPlace, event as getEvent, boot, firstName } from '../lib/db.js';
import { justify, search } from '../lib/find.js';
import { moments as findMoments } from '../lib/curate.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, Modal, plural, PersonChip } from '../components/ui.js';
import { DateField, Picker, PickButton } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { t, fdate, longDate } from '../lib/i18n.js';

const decadeLabel = (dec) => fdate(`${String(dec).slice(0, 3)}X`, { short: true });

const STATES = [
  ['undated', 'Undated'], ['guessed', 'Date guessed'], ['unidentified', 'Nobody named'], ['story', 'With a story'],
  ['voice', 'With a voice'], ['fav', 'Favourites'], ['missing', 'Original missing'], ['hidden', 'Hidden'],
];

function useFiltered() {
  const d = db();
  const q = route.value.query;
  return useMemo(() => {
    let list = q.state === 'hidden' ? d.photos.filter((p) => p.hidden) : d.visible;
    if (q.q) {
      const res = search(q.q);
      const tokens = E.fold(q.q).split(/[\s,]+/).filter(Boolean);
      const text = new Map(d.search.photos.map((x) => [x.p.id, x.text]));
      list = res ? list.filter((p) => tokens.every((tg) => (text.get(p.id) || '').includes(tg))) : list;
    }
    if (q.decade) list = list.filter((p) => p.year != null && Math.floor(p.year / 10) * 10 === Number(q.decade));
    if (q.year) list = list.filter((p) => p.year === Number(q.year));
    if (q.person) list = list.filter((p) => p.people.some((tg) => tg.id === q.person));
    if (q.place) list = list.filter((p) => p.placeId === q.place);
    if (q.event) list = list.filter((p) => p.eventId === q.event);
    if (q.src) list = list.filter((p) => p.src === q.src);
    if (q.folder != null) list = list.filter((p) => p.folder === q.folder);
    const s = q.state;
    if (s === 'undated') list = list.filter((p) => !p.date);
    if (s === 'guessed') list = list.filter((p) => ['folder', 'filename', 'event'].includes(p.dateSrc));
    if (s === 'unidentified') list = list.filter((p) => !p.people.length);
    if (s === 'story') list = list.filter((p) => p.caption || p.voices);
    if (s === 'voice') list = list.filter((p) => p.voices);
    if (s === 'fav') list = list.filter((p) => p.favorite);
    if (s === 'missing') list = list.filter((p) => p.missing);
    return list;
  }, [d.rev, route.value.key]);
}

export function Archive() {
  const d = db();
  const q = route.value.query;
  const view = q.view || 'years';
  const list = useFiltered();
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState(new Set());
  const [action, setAction] = useState(null);
  const [text, setText] = useState(q.q || '');
  useEffect(() => { setText(q.q || ''); }, [q.q]);
  useEffect(() => { const tm = setTimeout(() => { if ((text || '') !== (q.q || '')) setQuery({ q: text || null }); }, 250); return () => clearTimeout(tm); }, [text]);
  const ids = list.map((p) => p.id);
  const anchor = useRef(null);

  const onPhoto = (p, e) => {
    if (!selecting) { openPhoto(p.id, ids); return; }
    const next = new Set(sel);
    if (e.shiftKey && anchor.current != null) {
      const a = ids.indexOf(anchor.current);
      const b = ids.indexOf(p.id);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(ids[i]);
    } else if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
    anchor.current = p.id;
    setSel(next);
  };
  const filters = activeFilters(q);
  const waiting = d.visible.filter((p) => !p.people.length || !p.date).length;
  const done = () => { setAction(null); setSel(new Set()); setSelecting(false); };

  return html`<div class="page archive">
    <div class="page__head">
      <div>
        <div class="label page__kicker">${t('The Archive')}</div>
        <h1 class="display">${plural(list.length, 'photograph')}</h1>
        <p class="lead" style=${{ margin: '14px 0 0' }}>${filters.length ? t('Filtered from {n}.', { n: d.visible.length.toLocaleString() }) : t('{n} still waiting for a name or a date.', { n: waiting.toLocaleString() })}</p>
      </div>
      <div class="archive__search">
        <${Icon} name="search" size=${18} />
        <input class="input input--quiet" value=${text} placeholder=${t('Search names, places, years, stories, folders…')} onInput=${(e) => setText(e.currentTarget.value)} aria-label=${t('Search the archive')} />
      </div>
    </div>

    <div class="lenses">
      <div class="segmented" role="tablist">
        ${[['years', t('By year')], ['moments', t('Moments')], ['folders', t('Folders')]].map(([v, l]) => html`<button role="tab" aria-selected=${view === v} onClick=${() => setQuery({ view: v === 'years' ? null : v })}>${l}</button>`)}
      </div>
      <select class="select select--chip" value=${q.decade || ''} onChange=${(e) => setQuery({ decade: e.currentTarget.value || null, year: null })} aria-label=${t('Decade')}>
        <option value="">${t('Any decade')}</option>
        ${decades(d).map(([dec, n]) => html`<option value=${dec}>${decadeLabel(dec)} (${n})</option>`)}
      </select>
      ${!q.person && html`<${PickButton} kind="person" label=${t('Person')} icon="people" onPick=${(id) => setQuery({ person: id })} />`}
      ${!q.place && html`<${PickButton} kind="place" label=${t('Place')} icon="pin" onPick=${(id) => setQuery({ place: id })} />`}
      ${!q.event && html`<${PickButton} kind="event" label=${t('Event')} icon="calendar" onPick=${(id) => setQuery({ event: id })} />`}
      <select class="select select--chip" value=${q.state || ''} onChange=${(e) => setQuery({ state: e.currentTarget.value || null })} aria-label=${t('State')}>
        <option value="">${t('Everything')}</option>
        ${STATES.map(([v, l]) => html`<option value=${v}>${t(l)}</option>`)}
      </select>
      <span class="spacer" />
      <button class=${cx('btn btn--small', selecting && 'btn--brass')} onClick=${() => { setSelecting(!selecting); setSel(new Set()); }}>
        <${Icon} name="check" size=${15} />${selecting ? t('Selecting') : t('Select')}</button>
    </div>
    ${filters.length > 0 && html`<div class="row row--wrap" style=${{ marginBottom: '22px' }}>
      ${filters.map((f) => html`<span class="chip chip--on" key=${f.key}>${f.label}<button class="chip__x" onClick=${() => setQuery({ [f.key]: null })} aria-label=${t('Remove filter {name}', { name: f.label })}><${Icon} name="close" size=${14} /></button></span>`)}
      <button class="text-btn" onClick=${() => go('/archive', { replace: true, transition: false })}>${t('Clear all')}</button>
    </div>`}

    ${view === 'moments' ? html`<${Moments} />`
      : view === 'folders' ? html`<${Folders} />`
        : list.length ? html`<${ContactSheet} list=${list} sel=${sel} selecting=${selecting} onPhoto=${onPhoto} />`
          : html`<div class="empty"><h2 class="empty__title">${t('No photographs here')}</h2><p class="empty__text">${t('Nothing matches these filters.')}</p></div>`}

    ${selecting && html`<div class="selbar" role="toolbar" aria-label=${t('Selected photographs')}>
      <span class="selbar__count">${sel.size ? plural(sel.size, 'photograph') : t('Click photographs to select them')}</span>
      ${sel.size > 0 && html`
        <button class="btn btn--small" onClick=${() => setAction('date')}><${Icon} name="calendar" size=${15} />${t('Date')}</button>
        <button class="btn btn--small" onClick=${() => setAction('person')}><${Icon} name="people" size=${15} />${t('Who is in them')}</button>
        <button class="btn btn--small" onClick=${() => setAction('place')}><${Icon} name="pin" size=${15} />${t('Place')}</button>
        <button class="btn btn--small" onClick=${() => setAction('event')}><${Icon} name="calendar" size=${15} />${t('Event')}</button>
        <button class="btn btn--small" onClick=${async () => { await patchPhotos([...sel], { favorite: true }); toast(t('Marked as favourites')); done(); }}><${Icon} name="star" size=${15} />${t('Favourite')}</button>
        <button class="btn btn--small" onClick=${async () => {
          const story = await create('stories', { title: t('A new story'), subtitle: '', slides: [{ id: 's0', type: 'title', title: t('A new story'), subtitle: '' }, ...ids.filter((id) => sel.has(id)).map((id, i) => ({ id: `s${i + 1}`, type: 'photo', photoId: id, caption: '' }))] });
          go(`/stories/${story.id}/edit`);
        }}><${Icon} name="film" size=${15} />${t('Make a story')}</button>
        <button class="btn btn--small btn--ghost" onClick=${async () => { const hide = q.state !== 'hidden'; await patchPhotos([...sel], { hidden: hide }); toast(hide ? t('Hidden from the museum (still in the archive)') : t('Shown again')); done(); }}>${q.state === 'hidden' ? t('Show again') : t('Hide')}</button>`}
      <span class="spacer" />
      ${sel.size > 0 && html`<button class="text-btn" onClick=${() => setSel(new Set())}>${t('Clear')}</button>`}
      <button class="text-btn" onClick=${() => setSel(new Set(ids))}>${t('Select all {n}', { n: ids.length })}</button>
      <button class="icon-btn" onClick=${() => { setSelecting(false); setSel(new Set()); }} aria-label=${t('Stop selecting')}><${Icon} name="close" /></button>
    </div>`}

    ${action === 'date' && html`<${Modal} title=${t('Date {photos}', { photos: plural(sel.size, 'photograph') })} onClose=${() => setAction(null)}>
      <p class="muted" style=${{ marginTop: 0 }}>${t('A box of prints from one summer, or a roll of film? Give them all the same date, as precise or as vague as you know it.')}</p>
      <${DateField} autoFocus label=${t('When')} onSave=${async (v) => { if (!v) return; await patchPhotos([...sel], { date: v }); toast(t('Dated {date}', { date: fdate(v) })); done(); }} />
      <p class="field__hint">${t('Press Enter to apply.')}</p>
    </${Modal}>`}
    ${action === 'person' && html`<${Modal} title=${t('Who is in these photographs?')} onClose=${() => setAction(null)}>
      <${Picker} kind="person" onPick=${async (id) => { await patchPhotos([...sel], {}, { addPeople: [id] }); toast(t('{name} tagged in {photos}', { name: firstName(getPerson(id)), photos: plural(sel.size, 'photograph') })); done(); }} />
    </${Modal}>`}
    ${action === 'place' && html`<${Modal} title=${t('Where were they taken?')} onClose=${() => setAction(null)}>
      <${Picker} kind="place" onPick=${async (id) => { await patchPhotos([...sel], { placeId: id }); toast(t('Place recorded')); done(); }} />
    </${Modal}>`}
    ${action === 'event' && html`<${Modal} title=${t('Which event do they belong to?')} onClose=${() => setAction(null)}>
      <${Picker} kind="event" onPick=${async (id) => { await patchPhotos([...sel], { eventId: id }); toast(t('Added to the event')); done(); }} />
    </${Modal}>`}
  </div>`;
}

function decades(d) {
  const m = new Map();
  for (const p of d.visible) if (p.year != null) { const k = Math.floor(p.year / 10) * 10; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}

function activeFilters(q) {
  const out = [];
  if (q.q) out.push({ key: 'q', label: `“${q.q}”` });
  if (q.decade) out.push({ key: 'decade', label: decadeLabel(q.decade) });
  if (q.year) out.push({ key: 'year', label: q.year });
  if (q.person) out.push({ key: 'person', label: getPerson(q.person)?.name || t('Someone') });
  if (q.place) out.push({ key: 'place', label: getPlace(q.place)?.name || t('A place') });
  if (q.event) out.push({ key: 'event', label: getEvent(q.event)?.title || t('An event') });
  if (q.src) out.push({ key: 'src', label: boot.value.library.sources.find((s) => s.id === q.src)?.label || t('A source') });
  if (q.folder != null) out.push({ key: 'folder', label: q.folder || t('Top folder') });
  if (q.state) out.push({ key: 'state', label: t(STATES.find((s) => s[0] === q.state)?.[1] || q.state) });
  return out;
}

// ---- contact sheet ----------------------------------------------------------------------------

function ContactSheet({ list, sel, selecting, onPhoto }) {
  const box = useRef(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState({ top: 0, height: window.innerHeight });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => setWidth(box.current?.clientWidth || 0));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const top = box.current ? -box.current.getBoundingClientRect().top : 0;
        setView({ top, height: window.innerHeight });
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(raf); };
  }, []);

  const layout = useMemo(() => {
    if (!width) return null;
    const sections = [];
    let y = 0;
    let cur = null;
    // Years with many photographs get their own section; thin years in the same decade are
    // gathered together (1956–59), so the early decades do not become a staircase of single photos.
    const groups = [];
    for (const p of list) {
      // a photograph dated only to a decade is filed under "the 1940s", never under its middle year
      const vague = p.precision === 'decade' || p.precision === 'century';
      const year = p.year == null ? 'undated' : vague ? `${Math.floor(p.lo / 10) * 10}s` : p.year;
      const decade = p.year != null ? Math.floor(p.year / 10) : 'u';
      if (!cur || cur.decade !== decade || cur.vague !== vague || (cur.items.length >= 10 && cur.last !== year)) {
        cur = { decade, vague, first: year, last: year, items: [] };
        groups.push(cur);
      }
      cur.items.push(p);
      cur.last = year;
    }
    for (const g of groups) g.key = g.first === g.last ? g.first : `${g.first}–${String(g.last).slice(2)}`;
    for (const g of groups) {
      if (!g.vague) continue;
      g.first = Number.parseInt(g.first, 10);
      g.label = decadeLabel(g.first);
    }
    const gutter = width > 900 ? 150 : 0;
    for (const g of groups) {
      const head = gutter ? 0 : 64;
      const j = justify(g.items, width - gutter, { target: width > 1400 ? 230 : 190, gap: 6 });
      sections.push({ key: g.key, label: g.label || g.key, first: g.first, y, head, gutter, rows: j.rows.map((r) => ({ ...r, y: r.y + y + head })), height: head + j.height, count: g.items.length });
      y += head + j.height + 56;
    }
    return { sections, height: y };
  }, [list, width]);

  const lo = view.top - 900;
  const hi = view.top + view.height + 900;
  return html`<div class="sheet" ref=${box} style=${{ height: layout ? `${layout.height}px` : '60vh' }}>
    ${layout && layout.sections.filter((s) => s.y + s.height > lo && s.y < hi).map((s) => html`
      <div class="sheet__year" key=${`h${s.key}`} style=${{ top: `${s.y}px`, height: `${s.height}px`, width: s.gutter ? `${s.gutter - 24}px` : '100%' }}>
        <div class="sheet__year-label">
          <a class="sheet__year-num" href=${s.first === 'undated' ? '/archive?state=undated' : `/journey?y=${s.first}`} title=${s.first === 'undated' ? '' : t('Walk to {year} in the Journey', { year: s.first })}>${s.first === 'undated' ? t('Undated') : s.label}</a>
          <span class="label">${s.count}</span>
        </div>
      </div>
      ${s.rows.filter((r) => r.y + r.h > lo && r.y < hi).map((r) => r.items.map((c) => html`<button key=${c.item.id}
          class=${cx('sheet__cell', sel.has(c.item.id) && 'sheet__cell--sel', selecting && 'sheet__cell--selecting')}
          style=${{ top: `${r.y}px`, left: `${s.gutter + c.x}px`, width: `${c.w}px`, height: `${r.h}px` }}
          onClick=${(e) => onPhoto(c.item, e)} aria-label=${c.item.title || `${t('Photograph')}${c.item.date ? `, ${fdate(c.item.date)}` : ''}`} aria-pressed=${selecting ? sel.has(c.item.id) : undefined}>
        <${Photo} p=${c.item} vt=${`photo-${c.item.id}`} style=${{ width: '100%', height: '100%' }} />
        <span class="sheet__badges">
          ${c.item.favorite && html`<${Icon} name="star" size=${13} fill />`}${c.item.voices > 0 && html`<${Icon} name="mic" size=${13} />`}${c.item.dupes > 1 && html`<span title=${t('{n} copies on disk', { n: c.item.dupes })}>×${c.item.dupes}</span>`}
        </span>
        ${selecting && html`<span class="sheet__check"><${Icon} name="check" size=${14} /></span>`}
      </button>`))}`)}
  </div>`;
}

// ---- moments ---------------------------------------------------------------------------------

function Moments() {
  const d = db();
  const list = useMemo(() => findMoments(), [d.rev]);
  const [naming, setNaming] = useState(null);
  const [title, setTitle] = useState('');
  if (!list.length) return html`<div class="empty"><h2 class="empty__title">${t('No moments found')}</h2><p class="empty__text">${t('Moments are bursts of photographs taken within a few hours of each other. They appear once photographs with camera dates are in the archive.')}</p></div>`;
  const save = async () => {
    const m = naming;
    if (!m || !title.trim()) return;
    const day = new Date(m.start).toISOString().slice(0, 10);
    const ev = await create('events', { title: title.trim(), kind: 'other', date: day, people: [] });
    await patchPhotos(m.photos.map((p) => p.id), { eventId: ev.id });
    toast(t('“{title}” is now an event', { title: title.trim() }));
    setNaming(null);
    setTitle('');
  };
  const name = (m) => { setTitle(''); setNaming(m); };
  return html`<div class="moments-list">
    <p class="muted" style=${{ marginTop: 0 }}>${t('Photographs taken close together, found from their camera times. Unnamed ones are often an event waiting for a name.')}</p>
    ${list.map((m) => {
      const ev = m.eventId ? d.events.get(m.eventId) : null;
      const start = new Date(m.start);
      const days = Math.round((m.end - m.start) / 864e5);
      const people = [...new Set(m.photos.flatMap((p) => p.people.map((tg) => tg.id)))].slice(0, 6);
      return html`<section class="moment" key=${m.id}>
        <header class="moment__head">
          <div>
            <div class="label">${longDate(start)}${days ? ` · ${plural(days + 1, 'day')}` : ''} · ${plural(m.photos.length, 'photograph')}</div>
            <h3 class="title">${ev ? html`<a href=${`/events/${ev.id}`}>${ev.title}</a>` : html`<span class="faint">${t('An unnamed moment')}</span>`}</h3>
          </div>
          <span class="spacer" />
          <div class="row">${people.map((id) => html`<${PersonChip} id=${id} key=${id} />`)}</div>
          ${!ev && html`<button class="btn btn--brass btn--small" onClick=${() => name(m)}>${t('Name this moment')}</button>`}
        </header>
        <div class="moment__strip">
          ${m.photos.slice(0, 14).map((p) => html`<button key=${p.id} onClick=${() => openPhoto(p.id, m.photos.map((x) => x.id))}>
            <${Photo} p=${p} vt=${`photo-${p.id}`} style=${{ aspectRatio: String(p.ratio) }} /></button>`)}
          ${m.photos.length > 14 && html`<span class="label" style=${{ alignSelf: 'center' }}>+${m.photos.length - 14}</span>`}
        </div>
      </section>`;
    })}
    ${naming && html`<${Modal} title=${t('What was this moment?')} onClose=${() => setNaming(null)}
        foot=${html`<span class="spacer" /><button class="btn" onClick=${() => setNaming(null)}>${t('Cancel')}</button><button class="btn btn--primary" disabled=${!title.trim()} onClick=${save}>${t('Make it an event')}</button>`}>
      <p class="muted" style=${{ marginTop: 0 }}>${t('{photos} taken on {date}. Give the moment a name and they become one event.', { photos: plural(naming.photos.length, 'photograph'), date: longDate(naming.start) })}</p>
      <input class="input input--display" value=${title} placeholder=${t("Tết at Bà's house, a day at the beach…")} onInput=${(e) => setTitle(e.currentTarget.value)} onKeyDown=${(e) => e.key === 'Enter' && save()} />
    </${Modal}>`}
  </div>`;
}

// ---- folders ---------------------------------------------------------------------------------

function Folders() {
  const d = db();
  const sources = boot.value.library.sources;
  const groups = useMemo(() => {
    const m = new Map();
    for (const p of d.photos) {
      const k = `${p.src}\u0000${p.folder}`;
      if (!m.has(k)) m.set(k, { src: p.src, folder: p.folder, photos: [] });
      m.get(k).photos.push(p);
    }
    return [...m.values()].sort((a, b) => a.folder.localeCompare(b.folder, undefined, { numeric: true }));
  }, [d.rev]);
  return html`<div class="folders-view">
    <p class="muted" style=${{ marginTop: 0 }}>${t('The folders exactly as they are on disk. The archive reads them and never changes them.')}</p>
    ${groups.map((g) => {
      const src = sources.find((s) => s.id === g.src);
      const dated = g.photos.filter((p) => p.date);
      const range = dated.length ? [...new Set([dated[0].year, dated[dated.length - 1].year])].join('–') : t('Undated');
      return html`<a class="folder-row" key=${g.src + g.folder} href=${`/archive?src=${g.src}&folder=${encodeURIComponent(g.folder)}`}>
        <div class="folder-row__name"><${Icon} name="folder" size=${16} /><span>${g.folder || src?.label || t('Top folder')}</span></div>
        <div class="folder-row__meta label">${plural(g.photos.length, 'photograph')} · ${range}</div>
        <div class="folder-row__thumbs">${g.photos.slice(0, 6).map((p) => html`<${Photo} p=${p} key=${p.id} />`)}</div>
      </a>`;
    })}
  </div>`;
}
