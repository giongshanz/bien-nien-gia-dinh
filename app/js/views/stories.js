// Stories: the ones the family puts together itself, and the ones that come out of the photographs on
// their own: lives, chapters, days to remember. One of them, large, is today's; the rest lie below it.

import { useRef, useState } from 'preact/hooks';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { html, cx, clamp, hashNum, route, setQuery } from '../lib/core.js';
import { db } from '../lib/db.js';
import { allStories, storyDuration, score } from '../lib/curate.js';
import { t, plural } from '../lib/i18n.js';
import { fit, widthOf, labelWidth } from '../lib/fit.js';
import { Pieces, cell, framing, keepClear, useSize, NARROW } from '../components/pieces.js';
import { Photo } from '../components/ui.js';
import { Icon } from '../components/icons.js';

// ---- what a story says about itself -----------------------------------------------------------

export const photosOf = (s) => (s.slides || []).map((x) => db().byId.get(x.photoId)).filter((p) => p && !p.unsupported);

/** The photograph a story shows itself with; `wide` prefers one that lies on its side. */
export function faceOf(s, wide = false) {
  const cover = db().byId.get(s.cover);
  if (cover && !cover.unsupported && (!wide || cover.ratio >= 1)) return cover;
  const list = photosOf(s);
  return list.filter((p) => p.ratio >= 1).sort((a, b) => score(b) - score(a))[0] || cover || list[0] || null;
}

function minutes(secs) {
  const m = Math.round(secs / 60);
  return m < 1 ? t('under a minute') : t('{n} min', { n: m });
}

/** "9 photographs, 2 min, with voices" */
function lengthOf(s) {
  const heard = s.slides.some((x) => db().recByPhoto.has(x.photoId));
  return [plural(photosOf(s).length, 'photograph'), minutes(storyDuration(s)), heard && t('with voices')].filter(Boolean).join(', ');
}

function yearsOf(person) {
  const [from, to] = [E.year(person?.born), E.year(person?.died)];
  if (to != null) return from != null ? `${from} – ${to}` : String(to);
  return from != null ? t('born {year}', { year: from }) : '';
}

/** What kind of story it is, and when or where it happens. */
function about(s) {
  const [first, second] = (s.subtitle || '').split(' · ');
  switch (s.kind) {
    case 'custom': return [t('Made by us'), s.subtitle || ''];
    case 'life': return [t('A life'), yearsOf(db().people.get(s.id.split(':')[2]))];
    case 'chapter': return [first, second || ''];
    case 'event': return [t('A day to remember'), [first, second].filter(Boolean).join(', ')];
    default: return ['', s.subtitle || ''];
  }
}

const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const hrefOf = (s) => `/stories/${encodeURIComponent(s.id)}`;

/** Today's story: a new one from the family for its first week, after that another one every day. */
function todays(all) {
  const good = (s) => photosOf(s).length >= 3;
  const own = all.own.filter(good);
  const fresh = own.find((s) => Date.now() - Date.parse(s.createdAt) < 7 * 864e5);
  if (fresh) return fresh;
  const day = new Date().toISOString().slice(0, 10);
  const luck = (s) => hashNum(day + s.id) + (s.kind === 'custom' ? 0.4 : 0);
  return [...own, ...all.lives.slice(0, 6), ...all.chapters, ...all.collections].filter(good).sort((a, b) => luck(b) - luck(a))[0] || null;
}

// ---- a photograph and words that hold on to each other ----------------------------------------

/** How pieces are cut on a surface of this width. */
export const cutting = (W) => (W < NARROW ? { gap: 5, r: 14, corner: 20 } : { gap: 7, r: clamp(W / 52, 19, 27), corner: 26 });
/** How far a knob comes into the neighbour. */
export const knobOf = (r) => Math.round(r * 2.18);

/**
 * A photograph and a coloured piece with words, side by side or (stack) one below the other; the cut
 * is `cut` from the start. clear: where the words lie on their piece ([left, top, right, bottom]), so
 * that the knob stays away from them. photo: more properties for the photograph's piece.
 */
export function Duo({ p, W, H, cut, stack, color = 'var(--tile)', clear = [], photo, children, class: cls }) {
  const { gap, r, corner } = cutting(W);
  const a = cell(stack ? [0, 0, W, cut] : [0, 0, cut, H], W, H, { gap, bleed: 0 });
  const b = cell(stack ? [0, cut, W, H] : [cut, 0, W, H], W, H, { gap, bleed: 0 });
  const view = framing(p, a.w, a.h);
  const items = [
    { key: 'photo', ...a, photo: p, size: 'l', position: view.position, faces: view.faces, out: 5, ...photo },
    { key: 'words', ...b, color, out: 1, faces: clear.flatMap((box) => keepClear(box, b.w, b.h)), children },
  ];
  return html`<${Pieces} items=${items} gap=${gap} r=${r} corner=${corner} class=${cx('duo', cls)} style=${{ height: `${H}px` }} />`;
}

/** Lines of plump letters that have been measured (lib/fit.js). */
export const Lines = ({ rows }) => rows.map((row) => html`<span class="line">${row}</span>`);

const HIGH = /(?![A-ZĐƯƠ])\p{Lu}/u; // capitals with an accent reach up into the line above

/** Lines from `measure(leading)`; further apart where a capital with an accent comes below another line. */
export function spaced(measure, least) {
  const set = measure(least);
  return set.rows.slice(1).some((row) => HIGH.test(row)) ? { ...measure(1.25), lead: 1.25 } : { ...set, lead: least };
}

/** The lines of a title: { size, rows, lead }. */
export const titled = (text, w, h, opts) => spaced((leading) => said(text, w, h, { ...opts, leading }), 1.06);

/** fit() with an ear for how a title is said: it breaks where the title pauses ("Bà Mai: | chín mươi
 *  năm"), and no word is left alone on the last line when slightly smaller letters can take it along. */
function said(text, w, h, opts) {
  const best = fit(text, w, h, opts);
  const n = best.rows.length;
  if (n < 2) return best;
  const pause = /^(.+?[:,–—])\s+(.+)$/.exec(String(text).trim());
  if (pause) {
    const rows = pause.slice(1);
    const size = Math.floor(Math.min(opts.max, h / (2 * opts.leading), w / Math.max(...rows.map(widthOf))));
    if (size >= Math.max(opts.min, best.size * 0.8)) return { size, rows };
  }
  if (!/\s/.test(best.rows[n - 1])) {
    const fewer = fit(text, w, h, { ...opts, lines: n - 1 });
    if (fewer.size > Math.max(opts.min, best.size * 0.64)) return fewer;
  }
  return best;
}

/**
 * A photograph and its words, as large as they can be: what it is (kind), a plump title, some words
 * about it (line, in letters of `size`), and what can be done (children, one row of buttons).
 */
export function Feature({ p, W, kind, title, line, size, photo, children }) {
  const phone = W < NARROW;
  const knob = knobOf(cutting(W).r);
  const H1 = clamp(window.innerHeight * 0.52, 330, 480);
  const cut = phone ? Math.round(W * 0.7) : Math.round(clamp(H1 * p.ratio, W * 0.44, W * 0.58));
  const w = phone ? W : W - cut;
  const pad = phone ? { t: knob + 11, r: 20, b: 20, l: 20 } : { t: 34, r: 34, b: 34, l: knob + 26 };
  const free = w - pad.l - pad.r - 4;
  const small = size || (phone ? 15 : 17);
  const rows = line ? Math.ceil((labelWidth(line, small) / free) * 1.07) : 0;
  const under = Math.ceil(rows * small * 1.3) + (rows ? 4 : 0) + (children ? (phone ? 16 + 50 : 24 + 58) : 0);
  const room = phone ? 122 : H1 - pad.t - pad.b - (kind ? 30 : 0) - under;
  const big = titled(title, free, room, { max: phone ? 40 : 96, min: phone ? 23 : 28, lines: 3 });
  const tall = big.rows.length * big.size * big.lead;
  const H = phone ? Math.ceil(cut + pad.t + (kind ? 26 : 0) + tall + under + pad.b) : H1;
  const words = Math.min(w - pad.r, pad.l + Math.max(...big.rows.map(widthOf)) * big.size);
  const h = phone ? H - cut : H;
  const clear = [[pad.l, pad.t, words, pad.t + (kind ? 28 : 0) + tall], [pad.l, h - pad.b - under, w - pad.r, h - pad.b]];
  return html`<${Duo} p=${p} W=${W} H=${H} cut=${cut} stack=${phone} clear=${clear} photo=${photo}>
    <span class="today" style=${{ padding: `${pad.t}px ${pad.r}px ${pad.b}px ${pad.l}px` }}>
      ${kind && html`<span class="today__kind">${kind}</span>`}
      <h2 class="big" style=${{ fontSize: `${big.size}px`, lineHeight: big.lead }}><${Lines} rows=${big.rows} /></h2>
      ${line && html`<span class="today__line" style=${{ fontSize: `${small}px` }}>${capital(line)}</span>`}
      ${children && html`<span class="today__act">${children}</span>`}
    </span>
  </${Duo}>`;
}

function Today({ s, W }) {
  const [kind, line] = about(s);
  return html`<${Feature} p=${faceOf(s, true)} W=${W} kind=${kind} title=${s.title} line=${line}
      photo=${{ href: hrefOf(s), label: s.title, tabIndex: -1, 'aria-hidden': 'true' }}>
    <a class=${cx('btn btn--primary', W >= NARROW && 'btn--large')} href=${hrefOf(s)}><${Icon} name="play" fill />${t('Watch')}</a>
    <span class="today__length">${lengthOf(s)}</span>
  </${Feature}>`;
}

// ---- the others -------------------------------------------------------------------------------

/**
 * A photograph for a story among others: its own cover, unless that one has been shown already (one
 * birthday would be the face of half the family). In a life it is one that shows this person well.
 */
function coverOf(s, used) {
  const who = s.kind === 'life' ? s.id.split(':')[2] : null;
  const seen = (p) => p.people.find((tg) => tg.id === who && tg.x != null);
  const rank = (p) => score(p) + (p.id === s.cover ? 4 : 0) + (who ? (seen(p) ? 4 : 0) - p.people.length * 1.5 : 0) - (used.has(p.id) ? 99 : 0);
  const p = photosOf(s).sort((a, b) => rank(b) - rank(a))[0] || null;
  if (p) used.add(p.id);
  return p && { p, at: framing(who && seen(p) ? { ...p, people: [seen(p)] } : p, 400, 300).position };
}

function Tale({ s, cover }) {
  const [kind, line] = about(s);
  const note = s.kind === 'custom' ? lengthOf(s) : s.kind === 'event' || !kind ? line : [line, plural(photosOf(s).length, 'photograph')].filter(Boolean).join(', ');
  return html`<a class="tale" href=${hrefOf(s)}>
    <${Photo} p=${cover.p} class="tale__photo" alt="" style=${{ '--at': cover.at }} />
    <span class="tale__title">${s.title || t('A new story')}</span>
    <span class="tale__note">${capital(note)}</span>
  </a>`;
}

/** A story that is still to be made: one line, which leads to the editor. */
const Todo = ({ href, icon, title, note }) => html`<a class="todo" href=${href}><${Icon} name=${icon} />
  <span class="todo__title">${title}</span>${note && html`<span class="todo__note">${note}</span>`}</a>`;

const shownOf = new Map(); // how far each group has been opened, for as long as the app is open

function Group({ g, cols, alone, onAll, used }) {
  const [, draw] = useState(0);
  const list = g.list.filter((s) => photosOf(s).length);
  const drafts = g.list.filter((s) => !photosOf(s).length).slice(0, alone ? 99 : 3);
  const n = alone ? shownOf.get(g.id) || cols * 4 : cols === 2 ? 4 : cols;
  const more = () => { shownOf.set(g.id, n + cols * 4); draw((v) => v + 1); };
  return html`<section class="tales" aria-label=${g.name}>
    <div class="tales__head"><h2 class="title">${g.name}</h2>
      ${!alone && list.length > n && html`<button class="chip" onClick=${onAll}>${t('All {n} stories', { n: list.length })}</button>`}</div>
    ${alone && g.text && html`<p class="tales__text">${g.text}</p>`}
    ${list.length > 0 && html`<div class="tales__grid" style=${{ '--cols': cols }}>
      ${list.slice(0, n).map((s) => html`<${Tale} s=${s} cover=${coverOf(s, used)} key=${s.id} />`)}</div>`}
    ${alone && list.length > n && html`<button class="btn btn--large tales__more" onClick=${more}>${t('Show more')}</button>`}
    ${g.id === 'own' && html`<div class="todos" style=${{ '--cols': cols === 2 ? 1 : cols }}>
      ${drafts.map((s) => html`<${Todo} href=${`${hrefOf(s)}/edit`} icon="edit" title=${s.title || t('A new story')} note=${t('Not finished yet')} key=${s.id} />`)}
      ${cols === 2 && html`<${Todo} href="/stories/new" icon="plus" title=${t('Make a story')} />
        <${Todo} href="/table" icon="mic" title=${t('Record a story someone tells')} />`}
    </div>`}
  </section>`;
}

export function Stories() {
  const ref = useRef();
  const chips = useRef();
  const size = useSize(ref);
  const all = allStories();
  all.own.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const today = todays(all);
  const groups = [
    { id: 'own', name: t('Made by us'), list: all.own, text: t('Stories somebody in the family put together.') },
    { id: 'lives', name: t('Lives'), list: all.lives, text: t('A story for everybody seen in enough photographs, from the first one to the latest.') },
    { id: 'chapters', name: t('Chapters'), list: all.chapters, text: t('The years of the family, one stretch at a time.') },
    { id: 'events', name: t('Days to remember'), list: all.events, text: t('Weddings, births, journeys, New Years.') },
    { id: 'collections', name: t('Collections'), list: all.collections },
  ].filter((g) => g.list.length || g.id === 'own');
  const here = groups.find((g) => g.id === route.value.query.group);
  const W = size?.w || 0;
  const cols = W < NARROW ? 2 : W < 1480 ? 3 : 4;
  const pick = (id, jump) => {
    setQuery({ group: id });
    if (jump) setTimeout(() => chips.current?.scrollIntoView({ block: 'start' }), 0);
  };
  const some = groups.some((g) => g.list.length);
  const used = new Set(today ? [faceOf(today, true)?.id] : []); // the photographs this page already shows
  // the large one is not shown a second time among all the others
  const shown = here ? [here] : groups.map((g) => ({ ...g, list: g.list.filter((s) => s.id !== today?.id) })).filter((g) => g.list.length || (g.id === 'own' && cols === 2));
  return html`<div class="page stories">
    <div class="page__head">
      <h1 class="display">${t('Stories')}</h1>
      <div class="row stories__new">
        <a class="btn" href="/table"><${Icon} name="mic" />${t('Record a story someone tells')}</a>
        <a class="btn btn--primary" href="/stories/new"><${Icon} name="plus" />${t('Make a story')}</a>
      </div>
    </div>
    <div ref=${ref}>
      ${!some && html`<div class="empty"><p class="empty__text">${t('Once photographs have names and years, stories put themselves together here. You can also choose the photographs yourself.')}</p>
        <a class="btn btn--primary btn--large" href="/stories/new"><${Icon} name="plus" />${t('Make a story')}</a></div>`}
      ${W > 0 && some && html`
        ${today && html`<${Today} s=${today} W=${W} key=${today.id} />`}
        <div class="stories__chips" ref=${chips} role="group" aria-label=${t('Kinds of stories')}>
          <button class="chip" aria-pressed=${!here} onClick=${() => pick(null)}>${t('All')}</button>
          ${groups.filter((g) => g.list.length).map((g) => html`<button class="chip" key=${g.id} aria-pressed=${here?.id === g.id} onClick=${() => pick(g.id)}>${g.name}</button>`)}
        </div>
        ${shown.map((g) => html`<${Group} g=${g} cols=${cols} alone=${!!here} onAll=${() => pick(g.id, true)} used=${used} key=${g.id} />`)}`}
    </div>
  </div>`;
}
