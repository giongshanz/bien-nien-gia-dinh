// Search: one line to find a person, a year, a place or words from a story.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, clamp } from '../lib/core.js';
import { paletteOpen, db, firstName, lifeSpan, thumb, openPhoto } from '../lib/db.js';
import { search } from '../lib/find.js';
import { score } from '../lib/curate.js';
import { t, fdate, plural } from '../lib/i18n.js';
import { Portrait, relationText, describe } from '../components/ui.js';
import { NARROW } from '../components/pieces.js';
import { Icon } from '../components/icons.js';

/** The photograph that says most about a year, a place or an event. */
const best = (list = []) => list.filter((p) => !p.unsupported && !p.missing).sort((a, b) => score(b) - score(a))[0]?.id;

/** Everything that was found, in the order in which it is shown: [title, results] */
function found(q) {
  const d = db();
  const res = search(q);
  if (!res) return [];
  const ids = res.photos.map((p) => p.id);
  const decade = (y) => Array.from({ length: 10 }, (_, i) => d.byYear.get(y + i) || []).flat();
  return [
    [t('Time'), res.years.map((y) => ({
      key: y.decade ?? y.year, name: y.decade != null ? fdate(`${String(y.decade).slice(0, 3)}X`) : String(y.year),
      sub: t('{photos}, in the Journey', { photos: plural(y.count, 'photograph') }),
      photo: best(y.decade != null ? decade(y.decade) : d.byYear.get(y.year)), icon: 'journey', go: () => go(`/journey?y=${y.decade ?? y.year}`),
    }))],
    [t('People'), res.people.map((p) => ({ key: p.id, person: p, name: p.name, sub: [relationText(p.id), p.born && (p.died ? lifeSpan(p) : t('born {year}', { year: fdate(p.born, { short: true }) }))].filter(Boolean).join(', '), go: () => go(`/people/${p.id}`) }))],
    [t('Events'), res.events.map((e) => ({ key: e.id, name: e.title, sub: e.date ? fdate(e.date) : '', photo: d.byId.has(e.cover) ? e.cover : best(d.byEvent.get(e.id)), icon: 'calendar', go: () => go(`/events/${e.id}`) }))],
    [t('Places'), res.places.map((p) => ({ key: p.id, name: p.name, sub: [p.area !== p.name && p.area, plural((d.byPlace.get(p.id) || []).length, 'photograph')].filter(Boolean).join(', '), photo: best(d.byPlace.get(p.id)), icon: 'pin', go: () => go(`/archive?place=${p.id}`) }))],
    [t('Photographs'), res.photos.map((p) => ({ key: p.id, name: p.title || describe(p), sub: [p.date ? fdate(p.date) : t('Undated'), d.places.get(p.placeId)?.name].filter(Boolean).join(', '), photo: p.unsupported ? null : p.id, icon: 'grid', go: () => openPhoto(p.id, ids) }))],
  ].filter(([, list]) => list.length);
}

/** A few words to begin with, taken from this family's own photographs. */
function ideas() {
  const d = db();
  const most = (groups) => [...groups].filter(([key]) => key != null).sort((a, b) => b[1].length - a[1].length)[0]?.[0];
  return [firstName(d.people.get(most(d.byPerson))), most(d.byYear), d.places.get(most(d.byPlace))?.name, d.events.get(most(d.byEvent))?.title].filter(Boolean).map(String);
}

/** On a phone the keyboard covers half of the window: the list has to end above it. */
function useRoom() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    const see = () => setH(window.innerWidth <= NARROW ? v.height : 0);
    if (!v) return undefined;
    see();
    v.addEventListener('resize', see);
    return () => v.removeEventListener('resize', see);
  }, []);
  return h;
}

export function Palette() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef();
  const results = useRef();
  const room = useRoom();
  const close = () => { paletteOpen.value = false; };
  useEffect(() => {
    const before = document.activeElement;
    input.current?.focus();
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); before?.focus?.({ preventScroll: true }); };
  }, []);
  const rev = db().rev;
  const groups = useMemo(() => (q.trim() ? found(q) : []), [q, rev]);
  const start = useMemo(ideas, [rev]);
  const items = groups.flatMap(([, list]) => list);
  const ask = (text) => { setQ(text); setSel(0); if (results.current) results.current.scrollTop = 0; };
  const move = (to) => {
    const i = clamp(to, 0, Math.max(0, items.length - 1));
    setSel(i);
    results.current?.querySelectorAll('.palette__item')[i]?.scrollIntoView({ block: 'nearest' });
  };
  const pick = (it) => { if (it) { close(); it.go(); } };
  let n = -1;
  return html`<div class="scrim" onClick=${close} />
    <div class="palette" role="dialog" aria-label=${t('Search')} style=${{ maxHeight: room ? `${room - 20}px` : undefined }}>
      <div class="palette__head">
        <input ref=${input} class="palette__input" value=${q} placeholder=${t('Name, year or place')} aria-label=${t('Search')} enterkeyhint="search" autocomplete="off"
          onInput=${(e) => ask(e.currentTarget.value)}
          onKeyDown=${(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(sel + 1); }
            if (e.key === 'ArrowUp') { e.preventDefault(); move(sel - 1); }
            if (e.key === 'Enter') { e.preventDefault(); pick(items[sel]); }
          }} />
        <button type="button" class="icon-btn" onClick=${close} aria-label=${t('Close')}><${Icon} name="close" /></button>
      </div>
      <div class="palette__results" ref=${results}>
        ${!q.trim() && html`${start.length > 0 && html`<div class="palette__group label">${t('Try one of these')}</div>
          <div class="palette__ideas">${start.map((text) => html`<button type="button" class="chip" key=${text} onClick=${() => { ask(text); input.current?.focus(); }}>${text}</button>`)}</div>`}
          <p class="palette__say">${t('Accents are optional: “ha noi” finds Hà Nội.')}</p>`}
        ${q.trim() && !items.length && html`<p class="palette__say">${t('Nothing found for “{q}”.', { q: q.trim() })} ${t('Try fewer letters, or only the year.')}</p>`}
        ${groups.map(([title, list]) => html`<div class="palette__group label" key=${title}>${title}</div>${list.map((it) => {
          n += 1;
          const i = n;
          return html`<button type="button" class="palette__item" aria-selected=${i === sel} onMouseMove=${() => i !== sel && setSel(i)} onClick=${() => pick(it)} key=${title + it.key}>
            ${it.person ? html`<${Portrait} person=${it.person} size=${46} round />`
              : html`<span class="palette__thumb">${it.photo ? html`<img src=${thumb(it.photo)} alt="" loading="lazy" />` : html`<${Icon} name=${it.icon} />`}</span>`}
            <span><span class="palette__name">${it.name}</span><span class="palette__sub">${it.sub}</span></span>
          </button>`;
        })}`)}
        ${items.length > 0 && html`<div class="palette__hint palette__hint--keys"><span><span class="kbd">↑</span> <span class="kbd">↓</span> ${t('to move')}</span><span><span class="kbd">Enter</span> ${t('to open')}</span><span><span class="kbd">Esc</span> ${t('to close')}</span></div>`}
      </div>
    </div>`;
}
