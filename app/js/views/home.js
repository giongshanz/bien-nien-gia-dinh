// Home: one large photograph, the family's name, and the four rooms. All of it fits the window, as
// pieces that belong together. Another photograph is one tap away; the rest is in the rooms.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, cx, clamp } from '../lib/core.js';
import { db, boot, event, large, openPhoto, indexing, firstName } from '../lib/db.js';
import { memories, allStories } from '../lib/curate.js';
import { t, plural, spoken } from '../lib/i18n.js';
import { fit, widthOf, labelWidth } from '../lib/fit.js';
import { Pieces, cell, framing, keepClear, useSize, NARROW } from '../components/pieces.js';
import { describe } from '../components/ui.js';
import { Tools } from '../components/appearance.js';
import { Icon } from '../components/icons.js';

/** Where every piece lies, for a window of W by H showing a photograph of this ratio. */
function plan(W, H, ratio, sample) {
  if (W < NARROW || W / H < 1.12) { // a phone, or a tablet held upright: one below the other
    const phone = W < NARROW;
    const name = phone ? 74 : 104;
    const words = (phone ? 118 : 150) + (sample ? 26 : 0);
    const least = phone ? 164 : 250; // two rows of rooms
    const photo = clamp(W / ratio, H * 0.3, Math.max(H * 0.34, H - name - words - least));
    const a = Math.round(name + photo);
    const b = a + words;
    const mid = Math.round(b + (H - b) / 2);
    const c = Math.round(W / 2);
    return {
      stack: true, phone, gap: phone ? 5 : 7, r: phone ? clamp((H - b) * 0.05, 8, 14) : 22, corner: phone ? 12 : 18,
      name: [0, 0, W, name], photo: [0, name, W, a], words: [0, a, W, b],
      journey: [0, b, c, mid], people: [c, b, W, mid], stories: [0, mid, c, H], archive: [c, mid, W, H],
    };
  }
  const look = { gap: 7, r: clamp(W / 56, 19, 28), corner: 18 };
  if (ratio < 1.02) { // an upright photograph takes the full height
    const x = Math.round(clamp(H * ratio, W * 0.34, W * 0.47));
    const c = Math.round(x + (W - x) / 2);
    const [a, b] = [Math.round(H * 0.36), Math.round(H * 0.58)];
    const mid = Math.round(b + (H - b) / 2);
    return {
      ...look, upright: true,
      photo: [0, 0, x, H], name: [x, 0, W, a], words: [x, a, W, b],
      journey: [x, b, c, mid], people: [c, b, W, mid], stories: [x, mid, c, H], archive: [c, mid, W, H],
    };
  }
  const x = Math.round(W * 0.615);
  const c = Math.round(x + (W - x) / 2);
  const y = Math.round(clamp(x / ratio, H * 0.64, H - clamp(H * 0.2, 150, 200))); // the whole photograph, or very nearly
  const a = Math.round(H * 0.46);
  const mid = Math.round(a + (H - a) / 2);
  return {
    ...look,
    photo: [0, 0, x, y], words: [0, y, x, H], name: [x, 0, W, a],
    journey: [x, a, c, mid], people: [c, a, W, mid], stories: [x, mid, c, H], archive: [c, mid, W, H],
  };
}

const AGO = {
  day: ['A year ago today', '{n} years ago today'],
  week: ['A year ago this week', '{n} years ago this week'],
  month: ['A year ago this month', '{n} years ago this month'],
};

function why({ photo: p, kind }) {
  if (AGO[kind]) {
    const n = new Date().getFullYear() - p.year;
    return n === 1 ? t(AGO[kind][0]) : t(AGO[kind][1], { n });
  }
  const date = spoken(p.date);
  if (kind === 'today') return date ? t('A memory for today, {date}', { date }) : t('A memory for today');
  return date ? t('Another memory, {date}', { date }) : t('Another memory');
}

const names = (p) => p.people.map((tg) => firstName(db().people.get(tg.id))).filter(Boolean).slice(0, 6).join(', ');

export function Home() {
  const ref = useRef();
  const size = useSize(ref);
  return html`<div class="home" ref=${ref}>${size && html`<${Wall} W=${size.w} H=${size.h} />`}</div>`;
}

function Wall({ W, H }) {
  const d = db();
  const lib = boot.value.library;
  const list = memories();
  const [at, setAt] = useState(0);
  const now = list.length ? list[at % list.length] : null;
  const next = list.length > 1 ? list[(at + 1) % list.length] : null;
  useEffect(() => { // the next one is ready before anybody asks for it
    if (!next) return undefined;
    const tm = setTimeout(() => { new Image().src = large(next.photo.id); }, 900);
    return () => clearTimeout(tm);
  }, [next?.photo.id]);
  const turn = () => setAt((v) => v + 1);
  const swipe = useRef(null);

  const p = now?.photo;
  const g = plan(W, H, p?.ratio || 1.5, lib.isDemo);
  if (!p) g.photo = [g.photo[0], g.photo[1], g.words[2], g.words[3]]; // nothing to say about it yet
  const { gap, r, corner, stack, phone } = g;
  const put = (id) => cell(g[id], W, H, { gap });

  const stories = allStories();
  const storyCount = Object.values(stories).reduce((n, l) => n + l.length, 0);
  const gens = new Set(d.gens.values()).size;
  const people = plural(d.peopleList.length, 'person', 'people');
  const first = d.dated[0]?.year;
  const side = stack ? (phone ? 18 : 30) : 30;
  const roomW = Math.min(...['journey', 'people', 'stories', 'archive'].map((id) => g[id][2] - g[id][0])) - side - (phone ? 12 : 26);
  const all = `${people}, ${t('{n} generations', { n: gens })}`;
  const rooms = [
    ['journey', t('Journey'), first ? t('{year} to today', { year: first }) : t('Year by year')],
    ['people', t('People'), !d.peopleList.length ? t('No one yet') : gens > 1 && labelWidth(all, phone ? 14 : 16) < roomW - 4 ? all : people],
    ['stories', t('Stories'), storyCount ? plural(storyCount, 'story', 'stories') : t('No stories yet')],
    ['archive', t('Archive'), d.visible.length ? plural(d.visible.length, 'photograph') : t('No photographs yet')],
  ];
  const word = Math.floor(Math.min(phone ? 29 : 44, ...rooms.map(([, w]) => roomW / widthOf(w))));

  const items = [];
  // the photograph
  const ph = put('photo');
  if (p) {
    const view = framing(p, ph.w, ph.h);
    items.push({
      key: 'photo', ...ph, inset: undefined, photo: p, size: 'l', position: view.position, faces: view.faces, out: 5, vt: `photo-${p.id}`,
      label: `${t('Look closer')}: ${p.title || describe(p)}`,
      onClick: () => openPhoto(p.id, list.map((m) => m.photo.id)),
      onTouchStart: (e) => { swipe.current = e.touches[0].clientX; },
      onTouchEnd: (e) => { if (swipe.current != null && Math.abs(e.changedTouches[0].clientX - swipe.current) > 60) { if (e.cancelable) e.preventDefault(); turn(); } swipe.current = null; },
    });
  } else {
    items.push({ key: 'photo', ...ph, color: 'var(--c-people)', out: 5, children: html`<${NoPhotos} />` });
  }
  // the family's name
  const nm = put('name');
  const pad = stack ? { l: side, r: 112, t: 0, b: 0 } : { l: Math.round(r * 2.18 + 22), r: 40, t: 74, b: 74 };
  const title = fit(lib.name, g.name[2] - g.name[0] - pad.l - pad.r, g.name[3] - g.name[1] - pad.t - pad.b - (stack ? 14 : 0), { max: phone ? 46 : stack ? 62 : 136, min: 20, lines: phone ? 1 : 3, leading: 1.04 });
  items.push({
    key: 'name', ...nm, color: 'var(--c-home)', out: 4, faces: stack ? [] : [[0.02, 0.5], [0.02, 0.75], [0.1, 0.9]], class: 'home__name',
    children: html`<span class="home__name-in" style=${{ padding: `${pad.t}px ${pad.r}px ${stack ? 0 : 30}px ${pad.l}px`, justifyContent: stack ? 'center' : 'flex-end' }}>
      <h1 class="big" style=${{ fontSize: `${title.size}px`, lineHeight: 1.04 }}>${title.rows.map((row) => html`<span class="line">${row}</span>`)}</h1>
      ${!stack && d.visible.length > 0 && html`<span class="home__sum">${first ? t('{photos}, {people}, {year} to today', { photos: plural(d.visible.length, 'photograph'), people, year: first }) : plural(d.visible.length, 'photograph')}</span>`}
    </span>`,
  });
  // what the photograph is
  const wd = put('words');
  const wide = g.words[2] - g.words[0];
  const tall = g.words[3] - g.words[1];
  const ev = p?.eventId ? event(p.eventId) : null;
  const says = p ? p.title || ev?.title || names(p) || describe(p) : '';
  const wl = stack ? side : g.upright ? pad.l : 56;
  const knob = Math.round(r * 2.18); // a room reaches this far into the words
  const wr = stack ? side + 58 : knob + 44 + labelWidth(t('Another photograph')) + 94;
  const say = fit(says || ' ', wide - wl - wr, tall - (stack ? 48 : 84) - (lib.isDemo ? 24 : 0), { max: phone ? 31 : 58, min: phone ? 21 : 26, lines: 2, leading: 1.06 });
  const who = p && p.title && !stack ? names(p) : '';
  if (p) items.push({
    key: 'words', bare: true, ...wd, out: stack ? 3 : 0.5, class: 'home__words',
    style: { padding: `0 ${stack ? side - 6 : knob + 22}px 0 ${wl}px` },
    children: html`<div class="home__say" key=${p.id}>
      <p class="home__why">${why(now)}</p>
      <h2 class="big" style=${{ fontSize: `${say.size}px`, lineHeight: 1.06 }}>${say.rows.map((row) => html`<span class="line">${row}</span>`)}</h2>
      ${who && html`<p class="home__who">${who}</p>`}
    </div>
    ${next && html`<button class=${cx(stack ? 'icon-btn home__turn' : 'btn home__turn')} onClick=${turn} aria-label=${t('Another photograph')}><${Icon} name="shuffle" />${!stack && t('Another photograph')}</button>`}
    ${lib.isDemo && html`<p class="home__sample">${phone ? t('A fictional family; the photographs are illustrations.') : t('The Trần family is fictional. The people in the photographs have no connection to it.')}</p>`}`,
  });
  // the rooms
  rooms.forEach(([id, name, sub], i) => {
    const at = put(id);
    const [l, b] = [at.inset[3] + side, at.h - at.inset[2] - (phone ? 13 : 24)];
    const faces = keepClear([l, b - word - 26, l + Math.max(widthOf(name) * word, labelWidth(sub, phone ? 14 : 16)), b], at.w, at.h);
    items.push({ key: id, ...at, color: `var(--c-${id})`, out: i < 2 ? 2 : 1, faces, href: `/${id}`, class: `room piece--${id}`,
      children: html`<span class="room__in" style=${{ padding: `0 10px ${phone ? 13 : 24}px ${side}px` }}><span class="big" style=${{ fontSize: `${word}px` }}>${name}</span><span class="room__sub">${sub}</span></span>` });
  });

  const mate = (a, b) => ![a.key, b.key].includes('photo') || ![a.key, b.key].some((k) => k === 'words' || (stack && k === 'name'));
  return html`<${Pieces} items=${items} gap=${gap} r=${r} corner=${corner} mate=${mate} class=${cx('home__wall', phone && 'home__wall--phone')} />
    <div class="home__tools" style=${{ height: stack ? `${g.name[3]}px` : 'auto' }}><${Tools} /></div>`;
}

function NoPhotos() {
  const s = indexing.value;
  const { online, shared } = boot.value;
  return html`<span class="home__none">
    <span class="big">${s?.running ? t('Your photographs are coming') : t('No photographs yet')}</span>
    <span>${s?.running ? t('{done} of {found} are ready. They appear here by themselves.', { done: s.done, found: s.found })
      : online || shared ? t('They appear here once somebody in the family puts them online.') : t('Choose the folders they are in. The photographs stay where they are; the app only reads them.')}</span>
    ${!s?.running && !online && html`<a class="btn btn--primary btn--large" href="/vault"><${Icon} name="folder" />${t('Add photographs')}</a>`}
  </span>`;
}
