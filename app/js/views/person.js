// One person: their picture and their name as two pieces, the family around them, their story, their
// face through the years, what happened, and every photograph they are in.

import { useMemo, useRef, useState } from 'preact/hooks';
import { html, go, clamp } from '../lib/core.js';
import { db, person as getPerson, place, firstName, nameInside, ageAt, isAlive, update, create, remove, toast, openPhoto, dateLine, thumb, large } from '../lib/db.js';
import { score } from '../lib/curate.js';
import { justify } from '../lib/find.js';
import { t, fdate, spoken } from '../lib/i18n.js';
import { fit } from '../lib/fit.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, Portrait, relationText, Modal, plural, faceCrop } from '../components/ui.js';
import { Pieces, cell, useSize, NARROW } from '../components/pieces.js';
import { DateField, PickButton, Voices, Recorder, Floating } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { kinText } from './people.js';

export function Person({ id }) {
  const d = db();
  const p = getPerson(id);
  const frame = useRef();
  const size = useSize(frame);
  const [editing, setEditing] = useState(false);
  const phone = window.innerWidth <= NARROW;
  const photos = d.byPerson.get(id) || [];
  const edit = () => setEditing(true);
  if (!p) {
    return html`<div class="page"><div class="person__frame" ref=${frame} /><div class="empty"><h1 class="empty__title">${t('This person is not here any more')}</h1><a class="btn btn--primary" href="/people">${t('Back to everyone')}</a></div></div>`;
  }
  const W = size?.w;
  return html`<div class="page person">
    <div class="person__frame" ref=${frame} aria-hidden="true" />
    ${W > 0 && html`<${Head} key=${phone ? 'phone' : 'wide'} p=${p} photos=${photos} W=${phone ? document.documentElement.clientWidth : W} H=${size.h} phone=${phone} onEdit=${edit} />
      <div class="person__pair">
        <${Family} p=${p} W=${W} phone=${phone} onEdit=${edit} />
        <div class="person__told">
          <${Story} p=${p} onEdit=${edit} />
          <${Heard} p=${p} />
        </div>
      </div>
      <${Years} p=${p} photos=${photos} W=${W} phone=${phone} />
      <${Moments} p=${p} phone=${phone} />
      <${Everything} p=${p} photos=${photos} W=${W} phone=${phone} />`}
    ${editing && html`<${PersonEditor} p=${p} onClose=${() => setEditing(false)} />`}
  </div>`;
}

// ---- faces ----------------------------------------------------------------------------------

const placed = (tg) => Number.isFinite(tg?.x) && Number.isFinite(tg?.y);

/** How close to come to somebody in a photograph: as near as the face beside theirs allows. */
function closeness(ph, tg) {
  if (!placed(tg)) return 1;
  const all = ph.people.filter(placed);
  const near = all.reduce((m, o) => (o.id === tg.id ? m : Math.min(m, Math.hypot((o.x - tg.x) * ph.ratio, o.y - tg.y))), Infinity);
  return clamp(0.65 / near, 1.9, 1.6 + 0.4 * all.length);
}
const pointOf = (ph, id) => {
  const tg = ph.people.find((x) => x.id === id);
  return placed(tg) ? { x: tg.x, y: tg.y, zoom: closeness(ph, tg) } : { x: 0.5, y: 0.4, zoom: 1 };
};

/** The photograph that stands for somebody: the portrait the family chose, or the best one there is. */
function portraitOf(p, photos) {
  const own = p.portrait?.photoId ? db().byId.get(p.portrait.photoId) : null;
  if (own && !own.unsupported) return { ph: own, pt: p.portrait };
  const rank = (x) => score(x) - 1.6 * x.people.length + (placed(x.people.find((tg) => tg.id === p.id)) ? 4 : 0);
  const best = photos.filter((x) => !x.unsupported && !x.missing).sort((a, b) => rank(b) - rank(a))[0];
  return best ? { ph: best, pt: pointOf(best, p.id) } : { ph: null, pt: null };
}

/** The crop for the large piece: the whole face with some of the room around it, and nobody beside it cut in half. */
function roomy(ph, pt, id, w, h) {
  const own = pt.zoom || 1.15;
  const sharp = Math.min(ph.h, 1600 / Math.max(1, ph.ratio)); // no larger than the picture really is
  const others = ph.people.filter((o) => o.id !== id && placed(o));
  let best = null;
  for (const near of [0.7, 0.6, 0.8, 0.5, 0.9]) {
    for (const dx of [0, -0.12, 0.12]) {
      for (const eye of [0.42, 0.36, 0.48]) {
        const c = faceCrop(ph.ratio, { x: pt.x, y: pt.y, zoom: own * near }, w, h, eye);
        c.left = Math.min(0, Math.max(w - c.width, c.left + dx * w));
        const r = (0.2 / own) * c.height; // about half a face
        const at = (o) => [c.left + o.x * c.width, c.top + o.y * c.height];
        const cut = others.filter((o) => {
          const [x, y] = at(o);
          return x > -r && x < w + r && y > -r && y < h + r && !(x > r && x < w - r && y > r && y < h - r);
        }).length;
        const cost = cut * 2 + Math.abs(near - 0.7) + Math.abs(dx) * 2 + Math.abs(eye - 0.42) * 2 + Math.max(0, c.height / sharp - 1.1);
        if (!best || cost < best.cost) best = { ...c, cost, faces: [at({ x: pt.x ?? 0.5, y: pt.y ?? 0.4 }), ...others.map(at)].flatMap(([x, y]) => [[x, y], [x - r, y], [x + r, y], [x, y - r]]).map(([x, y]) => [x / w, y / h]) };
      }
    }
  }
  return best;
}

const letter = (p) => p.name.trim().split(/\s+/).at(-1)[0] || '?';

/** One face cut out of a photograph, or a letter. */
function Face({ ph, pt, p, w, h, vt }) {
  const seen = ph && !ph.unsupported;
  const at = seen ? faceCrop(ph.ratio, pt, w, h, 0.43) : null;
  const fine = seen && at.height > (480 / Math.max(1, ph.ratio)) * 1.25;
  return html`<span class="person__face" style=${{ width: `${w}px`, height: `${h}px`, background: seen ? ph.color : undefined, viewTransitionName: vt }}>
    ${seen ? html`<img src=${fine ? large(ph.id) : thumb(ph.id)} alt="" loading="lazy" decoding="async" draggable=${false} style=${{ width: `${at.width}px`, height: `${at.height}px`, left: `${at.left}px`, top: `${at.top}px` }} />`
      : html`<span class="person__letter">${letter(p)}</span>`}
  </span>`;
}

const Part = ({ title, side, children }) => html`<section class="person__part">
  <div class="person__top"><h2 class="title">${title}</h2>${side}</div>${children}</section>`;

// English needs a pronoun; every phrase is written out so it can be translated whole.
const byGender = (p, her, his, their) => (p.gender === 'female' ? her : p.gender === 'male' ? his : their);

// ---- the two large pieces --------------------------------------------------------------------

/** On a computer the picture stands beside the words; on a phone it lies under the name, and the rest of the words under it. */
function Head({ p, photos, W, H, phone, onEdit }) {
  const { id } = p;
  const [menu, setMenu] = useState(false);
  const more = useRef();
  const top = useRef();
  const low = useRef();
  const above = useSize(top);
  const below = useSize(low);
  const { ph, pt } = portraitOf(p, photos);

  // the words say how tall their piece has to be; the window says how tall it may be
  const [gap, r, corner] = phone ? [5, 16, 14] : [7, clamp(W / 50, 20, 27), 20];
  const pad = phone ? { t: 0, r: 18, b: 16, l: 18 } : { t: 34, r: 40, b: 36, l: Math.round(r * 2.18 + 24) };
  const words = (above?.h || (phone ? 120 : 200)) + pad.t + pad.b + (phone ? 0 : (below?.h || 130) + 34);
  const two = !phone || ph; // on a phone without a picture the name stands alone
  let tall;
  let said;
  let seen;
  if (phone) {
    const y = Math.round(words + gap) + gap / 2; // whole pixels: no pale line along the picture
    tall = two ? y + H : y;
    said = cell([0, 0, W, y], W, tall + 99, { gap });
    seen = cell([0, y, W, tall], W, tall + 99, { gap });
  } else {
    tall = Math.max(H, words);
    const x = Math.round(clamp(tall * 0.8, W * 0.3, W * 0.42));
    seen = { x: 0, y: 0, w: x, h: tall };
    said = { x: x + gap, y: 0, w: W - x - gap, h: tall };
  }

  const first = nameInside(p);
  const rel = relationText(id);
  const nick = p.nickname && !p.name.endsWith(p.nickname) ? t('Known as {name}', { name: first }) : '';
  const wide = (phone ? W : said.w) - pad.l - pad.r;
  const big = fit(p.name, wide, phone ? 118 : clamp(H * 0.5, 200, 400), { max: phone ? 62 : clamp(W * 0.098, 90, 176), min: 26, lines: phone ? 2 : 3, leading: 1.03 });
  const born = lifeLine('Born', p.born, p.bornPlace);
  const died = lifeLine('Died', p.died, p.diedPlace);
  const age = isAlive(p) ? ageAt(p, E.fracFromDate()) : null;
  const lived = p.died ? E.ageAt(p.born, E.mid(p.died)) : null;
  const film = photos.filter((x) => x.mid != null && !x.missing && !x.unsupported).length >= 3;
  const year = photos.find((x) => x.year != null)?.year ?? E.year(p.born);
  const view = ph && roomy(ph, pt, id, seen.w, seen.h);
  const list = photos.map((x) => x.id);

  const items = [];
  if (two) {
    items.push({
      key: 'face', ...seen, inset: undefined, faces: view ? view.faces : [[0.5, 0.5]], out: 1, vt: `face-${id}`, color: ph ? ph.color : 'var(--soft-2)',
      draw: view ? () => html`<img src=${large(ph.id)} alt="" decoding="async" draggable=${false} style=${{ width: `${view.width}px`, height: `${view.height}px`, left: `${view.left}px`, top: `${view.top}px` }} />` : undefined,
      onClick: ph ? () => openPhoto(ph.id, list.includes(ph.id) ? list : [ph.id]) : undefined, label: ph ? t('Open this photograph') : undefined,
      children: ph ? undefined : html`<span class="person__none"><span class="person__letter">${letter(p)}</span><span>${t('Name {name} in a photograph and it appears here.', { name: first })}</span></span>`,
    });
  }
  const facts = html`<div class="person__low" ref=${low}>
    <div class="person__facts">
      ${born ? html`<p>${born}${age != null ? `, ${rough(p.born) ? t('about {n} years old now', { n: age }) : t('{n} years old now', { n: age })}` : ''}</p>` : age == null && !died && html`<p>${t('Nobody has written down the birthday yet')}</p>`}
      ${died && html`<p>${died}${lived != null ? `, ${t('aged {n}', { n: lived })}` : ''}</p>`}
      ${!phone && html`<p>${kinText(id)}</p>`}
    </div>
    <div class="person__ways">
      ${film && html`<a class="btn btn--primary" href=${`/stories/auto:life:${id}`}><${Icon} name="play" fill />${byGender(p, t('Play her story'), t('Play his story'), t('Play their story'))}</a>`}
      ${year != null && html`<a class="btn" href=${`/journey?y=${year}`}>${byGender(p, t('Her years in the Journey'), t('His years in the Journey'), t('Their years in the Journey'))}</a>`}
      ${!film && year == null && html`<button type="button" class="btn btn--primary" onClick=${onEdit}><${Icon} name="edit" />${t('Change what is written here')}</button>`}
      <button type="button" class="icon-btn" ref=${more} onClick=${() => setMenu(!menu)} aria-expanded=${menu} aria-label=${t('More')} title=${t('More')}><${Icon} name="more" /></button>
    </div>
  </div>`;
  items.push({
    key: 'name', ...said, out: phone ? 2 : 0, color: 'var(--tile)',
    children: html`<div class="person__words" style=${{ padding: `${pad.t}px ${pad.r}px ${pad.b}px ${pad.l}px` }}>
      <div ref=${top}>
        <p class="person__rel">${rel || nick}</p>
        <h1 class="big" style=${{ fontSize: `${big.size}px`, lineHeight: 1.03 }}>${big.rows.map((row) => html`<span class="line">${row}</span>`)}</h1>
        ${rel && nick && html`<p class="person__nick">${nick}</p>`}
      </div>
      ${!phone && facts}
    </div>`,
  });
  return html`<section class="person__head">
    <${Pieces} items=${items} gap=${gap} r=${r} corner=${corner} style=${{ height: `${tall}px` }} />
    ${phone && facts}
    ${menu && html`<${Floating} at=${more} end onClose=${() => setMenu(false)}><div class="menu" onClick=${() => setMenu(false)}>
      <button type="button" class="menu__item" onClick=${onEdit}><${Icon} name="edit" />${t('Change what is written here')}</button>
      ${isAlive(p) && html`<a class="menu__item" href=${`/table?teller=${id}`}><${Icon} name="mic" />${t('Record {name} telling stories', { name: first })}</a>`}
      <a class="menu__item" href=${`/people?view=tree&focus=${id}`}><${Icon} name="tree" />${t('See {name} in the family tree', { name: first })}</a>
      ${photos.length > 0 && html`<a class="menu__item" href=${`/archive?person=${id}`}><${Icon} name="grid" />${t('All photographs of {name}', { name: first })}</a>`}
    </div></${Floating}>`}
  </section>`;
}

/** "Born 2 September 1955 in Hanoi", with whatever of it is known. */
function lifeLine(what, edtf, placeId) {
  const date = spoken(edtf);
  const at = placeId ? place(placeId)?.name : '';
  if (what === 'Born') return date && at ? t('Born {date} in {place}', { date, place: at }) : date ? t('Born {date}', { date }) : at ? t('Born in {place}', { place: at }) : '';
  return date && at ? t('Died {date} in {place}', { date, place: at }) : date ? t('Died {date}', { date }) : at ? t('Died in {place}', { place: at }) : '';
}

// ---- the family -----------------------------------------------------------------------------

/** A date nobody is sure of, or one as wide as "the 1930s". */
const rough = (e) => { const q = E.parse(e); return Boolean(q && (q.approx || q.uncertain || ['decade', 'century', 'range'].includes(q.precision))); };

/** "1928 – 2004", or "born 1955" for the living. */
function yearsOf(p) {
  const y = (e) => (!E.parse(e) ? '' : rough(e) ? fdate(e, { short: true }) : String(E.year(e)));
  if (p.died) return `${y(p.born) || '?'} – ${y(p.died)}`;
  return p.born ? t('born {year}', { year: y(p.born) }) : '';
}

function Family({ p, W, phone, onEdit }) {
  const g = db().graph;
  const partners = g.partners(p.id);
  const one = partners.length === 1 ? g.gender(partners[0]) : '';
  const groups = [
    [t('Parents'), g.parents(p.id)],
    [one === 'female' ? t('Wife') : one === 'male' ? t('Husband') : t('Partner'), partners],
    [t('Brothers and sisters'), g.siblings(p.id)],
    [t('Children'), g.children(p.id)],
  ].filter(([, list]) => list.length);
  const w = phone ? Math.floor((W - 24) / 3) : 116;
  const h = Math.round(w * 1.2);
  return html`<${Part} title=${t('Family')}>
    ${groups.length ? html`<div class="person__kin">
      ${groups.map(([title, list]) => html`<div key=${title}><h3>${title}</h3><div class="person__faces">
        ${list.map((k) => {
          const kp = getPerson(k);
          const { ph, pt } = portraitOf(kp, db().byPerson.get(k) || []);
          return html`<a class="person__one" href=${`/people/${k}`} key=${k} style=${{ width: `${w}px` }}>
            <${Face} ph=${ph} pt=${pt} p=${kp} w=${w} h=${h} vt=${`face-${k}`} />
            <span class="person__first">${firstName(kp)}</span><span class="person__sub">${yearsOf(kp)}</span></a>`;
        })}</div></div>`)}
    </div>` : html`<p class="muted">${t('Nobody is joined to {name} yet.', { name: nameInside(p) })}</p><button type="button" class="btn" onClick=${onEdit}><${Icon} name="plus" />${t('Add parents, a partner or children')}</button>`}
  </${Part}>`;
}

// ---- words and voices -----------------------------------------------------------------------

function Story({ p, onEdit }) {
  const name = nameInside(p);
  return html`<${Part} title=${t("{name}'s story", { name })} side=${p.bio && html`<button type="button" class="text-btn" onClick=${onEdit}>${t('Edit')}</button>`}>
    ${p.bio ? html`<div class="person__story">${p.bio.split(/\n{2,}/).map((para) => html`<p>${para}</p>`)}</div>`
      : html`<p class="muted">${t('Nobody has written about {name} yet. A few lines are enough to begin.', { name })}</p><button type="button" class="btn" onClick=${onEdit}><${Icon} name="edit" />${t('Write a few lines')}</button>`}
  </${Part}>`;
}

function Heard({ p }) {
  const [open, setOpen] = useState(false);
  const name = nameInside(p);
  const newest = [...db().recordings].sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || '')); // what was just recorded comes first
  const own = newest.filter((r) => r.speaker === p.id);
  const about = newest.filter((r) => r.personId === p.id && r.speaker !== p.id);
  const few = (list) => (open || list.length <= 4 ? list : list.slice(0, 3));
  const rest = own.length + about.length - few(own).length - few(about).length;
  return html`<${Part} title=${t('Voices')}>
    ${own.length > 0 && html`<h3>${byGender(p, t('In her own voice'), t('In his own voice'), t('In their own voice'))}</h3><${Voices} list=${few(own)} />`}
    ${about.length > 0 && html`<h3>${t('Memories of {name}', { name })}</h3><${Voices} list=${few(about)} />`}
    ${!own.length && !about.length && html`<p class="muted">${isAlive(p) ? t('Show {name} an old photograph, ask about it, and record the answer.', { name }) : t('Record somebody who remembers {name}.', { name })}</p>`}
    <div class="person__do">
      ${rest > 0 && html`<button type="button" class="btn" onClick=${() => setOpen(true)}>${t('Listen to the other {n}', { n: rest })}</button>`}
      <${Recorder} meta=${{ personId: p.id, title: t('About {name}', { name }) }} label=${t('Record a memory of {name}', { name })} />
    </div>
  </${Part}>`;
}

// ---- the years ------------------------------------------------------------------------------

/** n of them, evenly spread, always with the first and the last. */
const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]));

/** The same face, growing up: the best photograph for each age. */
function Years({ p, photos, W, phone }) {
  const all = useMemo(() => {
    const best = new Map();
    for (const ph of photos) {
      const age = ph.mid == null || ph.missing || ph.unsupported ? null : ageAt(p, ph.mid);
      if (age == null || !placed(ph.people.find((tg) => tg.id === p.id))) continue;
      if (!best.has(age) || score(ph) - ph.people.length > score(best.get(age)) - best.get(age).people.length) best.set(age, ph);
    }
    return [...best.entries()].sort((a, b) => a[0] - b[0]);
  }, [db().rev, p.id]);
  if (all.length < 2) return null;
  const gap = phone ? 10 : 14;
  const most = phone ? 16 : Math.max(3, Math.floor((W + gap) / (132 + gap)));
  const list = spread(all, most);
  const w = phone ? 118 : Math.min(172, Math.floor((W - gap * (list.length - 1)) / list.length));
  const ids = list.map(([, ph]) => ph.id);
  return html`<${Part} title=${t('Through the years')}>
    <div class="person__ages" style=${{ gap: `${gap}px` }}>
      ${list.map(([age, ph]) => html`<button type="button" key=${ph.id} onClick=${() => openPhoto(ph.id, ids)} style=${{ width: `${w}px` }}>
        <${Face} ph=${ph} pt=${pointOf(ph, p.id)} w=${w} h=${Math.round(w * 1.2)} />
        <span class="person__first">${age === 0 ? t('Newborn') : t('age {n}', { n: age })}</span><span class="person__sub">${ph.year}</span></button>`)}
    </div>
  </${Part}>`;
}

/** What happened in somebody's life, oldest first, with a picture where there is one. */
function happened(p) {
  const d = db();
  const g = d.graph;
  const inIt = (ph) => ph.people.some((tg) => tg.id === p.id);
  const events = d.eventList.filter((e) => e.people?.includes(p.id) || (d.byEvent.get(e.id) || []).some(inIt));
  const told = new Set();
  // a birth or a wedding is told once, with the pictures of its event
  const event = (kind, date) => {
    const e = events.find((x) => x.kind === kind && x.date && date && !told.has(x.id) && Math.abs(E.mid(x.date) - E.mid(date)) < 0.6);
    if (e) told.add(e.id);
    return e;
  };
  const picture = (e) => {
    const all = (d.byEvent.get(e.id) || []).filter((ph) => !ph.unsupported);
    return d.byId.get(e.cover) || all.find(inIt) || all[0];
  };
  const out = [];
  const add = (date, text, icon, e, more) => { if (date) out.push({ at: E.mid(date), date, text, icon, photo: e && picture(e), href: e && `/events/${e.id}`, ...more }); };
  add(p.born, t('{name} is born', { name: firstName(p) }), 'heart', event('birth', p.born), { birth: true });
  for (const k of g.partners(p.id)) {
    const from = d.relations.find((r) => r.type === 'partner' && [r.a, r.b].includes(p.id) && [r.a, r.b].includes(k))?.from;
    const e = event('wedding', from);
    add(from, t('Married {name}', { name: nameInside(getPerson(k)) }), 'heart', e, e ? {} : { who: k, href: `/people/${k}` });
  }
  for (const k of g.children(p.id)) {
    const child = getPerson(k);
    const e = event('birth', child.born);
    add(child.born, t('{name} is born', { name: firstName(child) }), 'heart', e, e ? {} : { who: k, href: `/people/${k}` });
  }
  for (const e of events) if (!told.has(e.id)) add(e.date, e.title, 'calendar', e);
  add(p.died, t('{name} passes away', { name: firstName(p) }), 'star');
  return out.sort((a, b) => a.at - b.at);
}

function Moments({ p, phone }) {
  const all = useMemo(() => happened(p), [db().rev, p.id]);
  const [open, setOpen] = useState(false);
  const few = phone ? 6 : 12;
  if (all.length < 2) return null;
  const list = open || all.length <= few + 2 ? all : all.slice(0, few);
  return html`<${Part} title=${t('What happened')}>
    <ol class="person__moments">
      ${list.map((m) => {
        const age = m.birth ? null : ageAt(p, m.at);
        const body = html`<span class="person__pic">${m.photo ? html`<${Photo} p=${m.photo} alt="" />` : m.who ? html`<${Portrait} person=${getPerson(m.who)} size=${null} />` : html`<${Icon} name=${m.icon} />`}</span>
          <span><span class="person__what">${m.text}</span><span class="person__when">${fdate(m.date)}${age > 0 ? `, ${t('age {n}', { n: age })}` : ''}</span></span>`;
        return html`<li key=${`${m.at}${m.text}`}>${m.href ? html`<a href=${m.href}>${body}</a>` : html`<div>${body}</div>`}</li>`;
      })}
    </ol>
    ${list.length < all.length && html`<button type="button" class="btn" onClick=${() => setOpen(true)}>${t('Show the other {n}', { n: all.length - list.length })}</button>`}
  </${Part}>`;
}

// ---- every photograph -----------------------------------------------------------------------

const MOST = 36;
/** How full the last row is, 0 to 1. */
const full = ({ rows }, W) => { const c = rows[rows.length - 1].items.at(-1); return (c.x + c.w) / W; };

function Everything({ p, photos, W, phone }) {
  if (!photos.length) return null;
  const name = nameInside(p);
  const list = photos.slice(0, MOST);
  const ids = photos.map((x) => x.id);
  const { rows, height } = (phone ? [128, 118, 140, 108, 150] : [210, 196, 224, 184, 238]).map((target) => justify(list, W, { target, gap: phone ? 6 : 10 }))
    .reduce((a, b) => (full(b, W) > full(a, W) + 0.12 ? b : a));
  const all = `/archive?person=${p.id}`;
  return html`<${Part} title=${t('{photos} of {name}', { photos: plural(photos.length, 'photograph'), name })} side=${html`<a class="text-btn" href=${all}>${t('See them in the photo room')}</a>`}>
    <div class="person__wall" style=${{ height: `${height}px` }}>
      ${rows.flatMap((row) => row.items.map(({ item: ph, x, w }) => html`<button type="button" key=${ph.id} onClick=${() => openPhoto(ph.id, ids)} aria-label=${ph.title || dateLine(ph)}
        style=${{ left: `${x}px`, top: `${row.y}px`, width: `${w}px`, height: `${row.h}px` }}><${Photo} p=${ph} vt=${`photo-${ph.id}`} /></button>`))}
    </div>
    ${photos.length > MOST && html`<a class="btn" href=${all}>${t('See all {n}', { n: photos.length })}</a>`}
  </${Part}>`;
}

// ---- changing what is written ---------------------------------------------------------------

function PersonEditor({ p, onClose }) {
  const d = db();
  const g = d.graph;
  const first = firstName(p);
  const [name, setName] = useState(p.name);
  const [nickname, setNick] = useState(p.nickname || '');
  const [bio, setBio] = useState(p.bio || '');
  const [choosing, setChoosing] = useState(false);
  // nothing is written when nothing was changed; when the service refuses, it has already said why
  const save = (patch) => {
    const news = Object.entries(patch).filter(([k, v]) => (v || '') !== (p[k] || ''));
    if (news.length) update('people', p.id, Object.fromEntries(news)).catch(() => {});
  };
  const done = () => { save({ name: name.trim() || p.name, nickname, bio }); onClose(); };
  const finish = useRef();
  finish.current = done; // Escape in a dialog calls what it was given first, so that has to stay current
  const photos = (d.byPerson.get(p.id) || []).filter((ph) => !ph.unsupported);
  const relation = (type, a, b) => d.relations.find((r) => r.type === type && ((r.a === a && r.b === b) || (type === 'partner' && r.a === b && r.b === a)));
  const part = (type, a, b) => { const r = relation(type, a, b); if (r) remove('relations', r.id).catch(() => {}); };
  const join = (rel) => create('relations', rel).then(() => toast(t('They are joined now')), () => {});
  const gone = async () => {
    if (!confirm(t('Remove {name}? Their name is also taken off the photographs. The photographs themselves stay as they are.', { name: p.name }))) return;
    if (!(await remove('people', p.id).then(() => true, () => false))) return;
    onClose();
    go('/people');
  };
  const where = (label, key) => html`<div class="field"><span class="field__label">${label}</span><div>
    ${p[key] ? html`<span class="chip">${place(p[key])?.name}<button type="button" class="chip__x" aria-label=${t('Remove')} onClick=${() => save({ [key]: null })}><${Icon} name="close" /></button></span>`
      : html`<${PickButton} kind="place" icon="pin" label=${t('Choose a place')} onPick=${(v) => save({ [key]: v })} />`}</div></div>`;
  const kin = [
    [t('Parents'), g.parents(p.id), (k) => ['parent', k, p.id], 2],
    [t('Partner'), g.partners(p.id), (k) => ['partner', p.id, k], 9],
    [t('Children'), g.children(p.id), (k) => ['parent', p.id, k], 99],
  ];
  return html`<${Modal} title=${first} onClose=${() => finish.current()} wide
      foot=${html`<button type="button" class="btn btn--ghost" onClick=${gone}><${Icon} name="trash" />${t('Remove this person')}</button>
        <span class="spacer" /><button type="button" class="btn btn--primary" onClick=${done}>${t('Done')}</button>`}>
    <div class="person-edit">
      <div class="person-edit__col">
        <div class="person-edit__who">
          <${Portrait} person=${p} size=${104} />
          <label class="field"><span class="field__label">${t('Full name')}</span><input class="input input--display" value=${name} onInput=${(e) => setName(e.currentTarget.value)} onBlur=${() => name.trim() && save({ name: name.trim() })} /></label>
        </div>
        <${PortraitPicker} p=${p} photos=${photos} open=${choosing} onToggle=${() => setChoosing(!choosing)} onPick=${(portrait) => save({ portrait })} />
        <div class="person-edit__two">
          <label class="field"><span class="field__label">${t('What the family calls them')}</span><input class="input" value=${nickname} placeholder=${t('Bà Mai, Uncle Tuấn…')} onInput=${(e) => setNick(e.currentTarget.value)} onBlur=${() => save({ nickname })} /></label>
          <label class="field"><span class="field__label">${t('Gender')}</span>
            <select class="select" value=${p.gender || ''} onChange=${(e) => save({ gender: e.currentTarget.value })}>
              <option value="">${t('Not specified')}</option><option value="female">${t('Female')}</option><option value="male">${t('Male')}</option></select></label>
          <${DateField} label=${t('Date of birth')} value=${p.born} onSave=${(v) => save({ born: v })} placeholder=${t('e.g. 1935 or c. 1930')} />
          ${where(t('Birthplace'), 'bornPlace')}
          <${DateField} label=${t('Date of death')} value=${p.died} onSave=${(v) => save({ died: v })} placeholder=${t('Leave empty if living')} />
          ${(p.died || p.diedPlace) && where(t('Place of death'), 'diedPlace')}
        </div>
      </div>
      <div class="person-edit__col">
        <label class="field"><span class="field__label">${t("{name}'s story", { name: nameInside(p) })}</span>
          <textarea class="textarea textarea--story" rows="8" value=${bio} placeholder=${t('Who were they? What did they love? What do people remember?')} onInput=${(e) => setBio(e.currentTarget.value)} onBlur=${() => save({ bio })} /></label>
        ${kin.map(([title, list, edge, most]) => html`<div class="field" key=${title}><span class="field__label">${title}</span>
          <div class="row row--wrap">
            ${list.map((k) => html`<span class="chip chip--person" key=${k}><${Portrait} person=${getPerson(k)} size=${29} round />${getPerson(k)?.name}
              <button type="button" class="chip__x" aria-label=${t('Remove {name}', { name: getPerson(k)?.name })} onClick=${() => part(...edge(k))}><${Icon} name="close" /></button></span>`)}
            ${list.length < most && html`<${PickButton} kind="person" label=${t('Add')} exclude=${[p.id, ...list]} onPick=${(k) => { const [type, a, b] = edge(k); join({ type, a, b, ...(type === 'partner' && { kind: 'married' }) }); }} />`}
          </div></div>`)}
        <span class="field__hint">${t('Brothers and sisters appear by themselves once they have the same parents.')}</span>
      </div>
    </div>
  </${Modal}>`;
}

/** Which photograph stands for somebody, and how close it comes to the face. */
function PortraitPicker({ p, photos, open, onToggle, onPick }) {
  const now = p.portrait;
  const ph = now?.photoId ? db().byId.get(now.photoId) : null;
  const [near, setNear] = useState(null); // while the slider moves
  const zoom = near ?? now?.zoom ?? 1.15;
  if (!photos.length) return html`<span class="field__hint">${t('To choose a portrait, first name them in a photograph.')}</span>`;
  return html`<div class="person-edit__portrait">
    <button type="button" class="btn" onClick=${onToggle} aria-expanded=${open}>${t('Choose another portrait')}</button>
    ${ph && html`<label class="person-edit__near"><span>${t('Closer to the face')}</span>
      <input type="range" min="1" max="8" step="0.1" value=${zoom} onInput=${(e) => setNear(Number(e.currentTarget.value))} onChange=${(e) => { onPick({ ...now, zoom: Number(e.currentTarget.value) }); setNear(null); }} /></label>`}
    ${open && html`<div class="person-edit__faces">${photos.map((x) => html`<button type="button" key=${x.id} aria-pressed=${x.id === now?.photoId} aria-label=${x.title || dateLine(x)}
      onClick=${() => { const { x: px, y, zoom: z } = pointOf(x, p.id); onPick({ photoId: x.id, x: px, y, zoom: Math.round(z * 100) / 100 }); onToggle(); }}><${Face} ph=${x} pt=${pointOf(x, p.id)} w=${76} h=${95} /></button>`)}</div>`}
  </div>`;
}
