// Stories told aloud: somebody who remembers and somebody who taps sit down together. One photograph
// at a time, large; who, when and where take one tap each, and the voice is kept with the photograph.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { html, cx, clamp, route } from '../lib/core.js';
import { db, isAlive, firstName, nameInside, patchPhoto, person as personOf, place as placeOf, large } from '../lib/db.js';
import { sessionPhotos, likelyPeople, mysteries } from '../lib/curate.js';
import { t, plural, fdate } from '../lib/i18n.js';
import { useSize, NARROW } from '../components/pieces.js';
import { Portrait } from '../components/ui.js';
import { DateField, PickButton, Recorder, Voices } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { Duo, Feature, cutting, knobOf } from './stories.js';

const MOST = 30; // photographs in one sitting
const WIDE = 960; // room for two things side by side
const once = (list) => [...new Set(list.filter(Boolean))];

// ---- things to choose from --------------------------------------------------------------------

/** People as large round faces with their names; the last one finds anybody else. */
function Faces({ ids, on, onPick, size, cols = 4 }) {
  return html`<div class="friends" style=${{ '--cols': cols, '--face': `${size}px` }}>
    ${ids.map(personOf).filter(Boolean).map((x) => html`<button type="button" class="friend" key=${x.id} aria-pressed=${on(x.id)} onClick=${() => onPick(x.id)}>
      <span class="friend__face"><${Portrait} person=${x} size=${size} round />${on(x.id) && html`<span class="friend__tick"><${Icon} name="check" /></span>`}</span>
      <span class="friend__name">${firstName(x)}</span></button>`)}
    <${PickButton} kind="person" class="friend" exclude=${ids} onPick=${onPick} label=${html`<span class="friend__name">${t('Others')}</span>`} />
  </div>`;
}

const tenOf = (year) => Math.floor(year / 10) * 10;
/** The years by their tens, as people speak of them: "the 60s", "những năm 60". */
const tens = (y) => t('{n}s', { n: y >= 1910 && y < 2000 ? y - 1900 : y });

const Digits = ({ title, list, name = String, on, onPick, children }) => html`<div class="digits" role="group" aria-label=${title}>
  <div class="digits__title">${title}</div>
  <div class="digits__all">${list.map((y) => html`<button type="button" class="digit" key=${y} style=${{ '--n': name(y).length }} aria-pressed=${on === y} onClick=${() => onPick(y)}>${name(y)}</button>`)}${children}</div>
</div>`;

const focusIn = (el) => el?.querySelector('input').focus();

// ---- before it begins -------------------------------------------------------------------------

export function KitchenTable() {
  const d = db();
  const asked = route.value.query.teller;
  const [teller, setTeller] = useState(() => (d.people.has(asked) ? asked : d.peopleList.find(isAlive)?.id || null));
  const [want, setWant] = useState({}); // which photographs: { kind, ten, person }
  const [ids, setIds] = useState(null);
  return ids
    ? html`<${Session} ids=${ids} teller=${teller} kind=${want.kind} onEnd=${() => setIds(null)} />`
    : html`<${Before} teller=${teller} setTeller=${setTeller} want=${want} setWant=${setWant} begin=${(kind, list) => { setWant({ ...want, kind }); setIds(list.slice(0, MOST).map((p) => p.id)); }} />`;
}

function Before({ teller, setTeller, want, setWant, begin }) {
  const d = db();
  const ref = useRef();
  const W = useSize(ref)?.w || 0;
  const phone = W < NARROW;
  const wide = W >= WIDE;
  const who = personOf(teller);
  const oldest = d.peopleList.filter(isAlive).map((x) => x.id).slice(0, phone ? 3 : 5);
  const tellers = !teller || oldest.includes(teller) ? oldest : [teller, ...oldest.slice(0, -1)];

  const [unnamed, undated] = useMemo(() => {
    const all = mysteries();
    return ['who', 'when'].map((why) => all.filter((m) => m.reasons.includes(why)).length);
  }, [d.rev]);
  const kind = want.kind || (unnamed ? 'who' : undated ? 'when' : 'person');
  // the years somebody remembers best are the ones when they were young
  const young = (E.year(who?.born) ?? 1960) + 20;
  const ten = want.ten ?? [...d.dated].sort((a, b) => Math.abs(a.year - young) - Math.abs(b.year - young)).map((p) => tenOf(p.year))[0];
  const known = useMemo(() => d.peopleList.filter((x) => d.byPerson.has(x.id)).sort((a, b) => d.byPerson.get(b.id).length - d.byPerson.get(a.id).length).map((x) => x.id), [d.rev]);
  const person = want.person || (known.includes(teller) ? teller : known[0]);
  const photos = useMemo(() => sessionPhotos(kind, kind === 'ten' ? ten : person), [d.rev, kind, ten, person]);

  const sets = [
    ['who', t('Those we cannot name yet'), plural(unnamed, 'photograph'), unnamed],
    ['when', t('Those without a date'), plural(undated, 'photograph'), undated],
    ['ten', t('From the same years'), ten != null && `${t('In the')} ${tens(ten)}`, ten != null],
    ['person', t('Of one person'), person && firstName(personOf(person)), !!person],
  ];
  const start = { p: photos[0], n: Math.min(MOST, photos.length), who, begin: () => begin(kind, photos) };

  return html`<div class="page tell"><div class=${wide ? 'tell__wide' : ''} ref=${ref}>
    ${W > 0 && html`<div>
      <div class="page__head"><h1 class="display">${t('Telling stories')}</h1></div>
      <p class="lead">${t('Sit down together and look at the photographs one by one. One of you tells, the other one taps, and the voice stays with the photograph.')}</p>
      <section class="tell__step">
        <h2 class="title">${t('Who is telling?')}</h2>
        <${Faces} ids=${tellers} on=${(id) => id === teller} onPick=${setTeller} size=${phone ? 68 : 92} cols=${phone ? 4 : 6} />
      </section>
      <section class="tell__step">
        <h2 class="title">${t('Which photographs?')}</h2>
        <div class="tell__sets">
          ${sets.map(([id, name, note, some]) => html`<button type="button" class="tell__set" key=${id} aria-pressed=${kind === id} disabled=${!some} onClick=${() => setWant({ ...want, kind: id })}>
            <span class="tell__name">${name}</span><span class="tell__note">${note}</span></button>`)}
        </div>
        ${kind === 'ten' && html`<${Digits} title=${t('In the')} list=${once(d.dated.map((p) => tenOf(p.year)))} name=${tens} on=${ten} onPick=${(y) => setWant({ ...want, kind, ten: y })} />`}
        ${kind === 'person' && html`<${Faces} ids=${once([person, ...known]).slice(0, phone ? 3 : 5)} on=${(id) => id === person} onPick=${(id) => setWant({ ...want, kind, person: id })} size=${phone ? 60 : 72} cols=${phone ? 4 : 6} />`}
      </section>
    </div>
    <${Start} ...${start} W=${W} />`}
  </div></div>`;
}

/** The button that begins; where there is room it holds on to the first photograph. */
function Start({ p, n, who, begin, W: page }) {
  const mid = page >= NARROW && page < WIDE;
  const button = html`<button type="button" class="btn btn--primary btn--large" disabled=${!n} onClick=${begin}>${who && !mid ? t('Begin with {name}', { name: nameInside(who) }) : t('Begin')}<${Icon} name="right" /></button>`;
  const note = html`<p class="tell__mic">${n ? t('Allow the microphone if you are asked.') : t('There is no photograph of that kind. Choose other ones.')}</p>`;
  if (page < NARROW || !p) return html`<div class="tell__start">${button}${note}</div>`;
  if (mid) return html`<div class="tell__start"><${Feature} p=${p} W=${page} title=${plural(n, 'photograph')}>${button}</${Feature}>${note}</div>`;
  const W = Math.round(clamp(page * 0.36, 370, 660));
  const H = clamp(window.innerHeight - 190, 440, 760);
  const top = knobOf(cutting(W).r) + 14;
  const under = top + 46 + 16 + 58 + 28;
  return html`<div class="tell__start" style=${{ width: `${W}px` }}>
    <${Duo} p=${p} W=${W} H=${H} cut=${H - under} stack clear=${[[28, top, W - 28, under - 28]]}>
      <span class="tell__first" style=${{ paddingTop: `${top}px` }}><span class="big">${plural(n, 'photograph')}</span>${button}</span>
    </${Duo}>
    ${note}
  </div>`;
}

// ---- one photograph at a time -----------------------------------------------------------------

/** The whole photograph, as large as its place allows. `near`: on an upright screen a wide one grows past the edges and can be moved. */
function Sight({ p, near, onClick }) {
  const ref = useRef();
  const room = useSize(ref);
  const whole = room ? Math.min(room.w / p.ratio, room.h) : 0;
  const h = near && whole < room?.h * 0.75 ? Math.min(room.h, whole * 1.9) : whole;
  useLayoutEffect(() => { // where people are is what it shows first
    const xs = p.people.map((tg) => tg.x).filter(Number.isFinite);
    ref.current.scrollLeft = (xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0.5) * ref.current.scrollWidth - ref.current.clientWidth / 2;
  }, [p.id, h]);
  return html`<div class="session__photo" ref=${ref} onClick=${onClick}>
    ${h > 0 && html`<img src=${large(p.id)} alt=${p.title || ''} key=${p.id} draggable=${false} style=${{ width: `${h * p.ratio}px`, height: `${h}px`, background: p.color }} />`}
  </div>`;
}

const GUESSED = ['folder', 'filename', 'event']; // dates nobody has said, only read from a name
const QUESTIONS = ['who', 'when', 'where'];

function Session({ ids, teller, kind, onEnd }) {
  const d = db();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState({}); // which question is open, for every photograph
  const [writing, setWriting] = useState(null); // the photograph whose date is being written in words
  const [near, setNear] = useState(false); // the photograph large, without the questions
  const [over, setOver] = useState(false);
  const gained = useRef({ named: new Set(), dated: new Set(), placed: new Set(), told: [] }).current;
  const bar = useRef();
  const p = d.byId.get(ids[i]);
  const who = personOf(teller);
  const phone = window.innerWidth < NARROW || window.innerHeight < 520; // also one that lies on its side

  const step = (n) => {
    bar.current?.querySelector('.recorder__light')?.closest('button').click(); // what is being told is kept before going on
    if (i + n >= ids.length) setOver(true); else if (i + n >= 0) setI(i + n);
  };
  useEffect(() => {
    const key = (e) => {
      if (over || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'Escape') { if (near) setNear(false); else step(ids.length); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [i, near, over]);
  useEffect(() => { if (ids[i + 1]) new Image().src = large(ids[i + 1]); }, [i]);
  useEffect(() => { // a telephone does not go dark in the middle of a story
    let lock = null;
    let gone = false;
    const hold = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then((l) => { if (gone) l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); lock?.release(); };
  }, []);

  // Suggestions stay in their places while somebody is tapping.
  const faces = useMemo(() => { const tagged = p?.people.map((tg) => tg.id) || []; return p ? [...tagged, ...likelyPeople(p, 7).map((x) => x.id)].slice(0, Math.max(7, tagged.length)) : []; }, [p?.id]);
  const spots = useMemo(() => {
    const seen = new Map();
    for (const x of d.visible) if (x.placeId) seen.set(x.placeId, (seen.get(x.placeId) || 0) + 1);
    return [...seen].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => id);
  }, []);
  const first = useMemo(() => {
    const missing = { who: !p?.people.length, when: !p?.date || GUESSED.includes(p.dateSrc), where: !p?.placeId };
    return missing[kind] ? kind : QUESTIONS.find((q) => missing[q]) || 'who';
  }, [p?.id]);

  if (over || !p) return html`<${After} who=${who} gained=${gained} ids=${ids} onBack=${i + 1 < ids.length ? () => setOver(false) : null} onEnd=${onEnd} />`;

  const change = (patch, opts, what, key, more) => patchPhoto(p.id, patch, opts).then(() => gained[what][more ? 'add' : 'delete'](key), () => {});
  const has = (id) => p.people.some((tg) => tg.id === id);
  const tag = (id) => change({}, has(id) ? { removePeople: [id] } : { addPeople: [id] }, 'named', `${p.id} ${id}`, !has(id));
  const setPlace = (id) => change({ placeId: id === p.placeId ? null : id }, {}, 'placed', p.id, id !== p.placeId);
  const setDate = (date) => change({ date }, {}, 'dated', p.id, !!date);

  const sure = p.date && !GUESSED.includes(p.dateSrc) ? p.date : '';
  const said = p.dateSrc === 'family' ? p.date : null;
  const ten = sure && p.precision !== 'century' ? tenOf(E.year(sure)) : null;
  const year = /^\d{4}(?![\d/])/.test(sure) ? Number(sure.slice(0, 4)) : null;
  const asTen = (y) => `${String(y).slice(0, 3)}X`;
  const from = Math.min(tenOf(new Date().getFullYear()) - 60, ...d.dated.slice(0, 1).map((x) => tenOf(x.year)), ...(who?.born ? [tenOf(E.year(who.born))] : []));
  const decades = Array.from({ length: (tenOf(new Date().getFullYear()) - from) / 10 + 1 }, (_, k) => from + k * 10);
  // a second tap takes an answer back; a date somebody knows better than that is left alone
  const pickTen = (y) => { if (y !== ten) setDate(asTen(y)); else if (said === asTen(y)) setDate(null); };
  const pickYear = (y) => { if (y !== year) setDate(String(y)); else if (said === String(y)) setDate(asTen(ten)); };

  const voices = d.recByPhoto.get(p.id) || [];
  const asks = [
    { id: 'who', q: t('Who?'), a: p.people.map((tg) => firstName(personOf(tg.id))).filter(Boolean).join(', '),
      body: () => html`<${Faces} ids=${once([...faces, ...p.people.map((tg) => tg.id)])} on=${has} onPick=${tag} size=${!phone ? 80 : window.innerHeight < 700 ? 54 : 62} />` },
    { id: 'when', q: t('When?'), a: p.date && `${fdate(p.date, { short: true })}${sure ? '' : '?'}`,
      body: () => html`<${Digits} title=${t('In the')} list=${decades} name=${tens} on=${ten} onPick=${pickTen}>
          <button type="button" class="digit digit--words" aria-expanded=${writing === p.id} onClick=${() => setWriting(writing === p.id ? null : p.id)}>${t('Write it')}</button>
        </${Digits}>
        ${writing === p.id
          ? html`<div ref=${focusIn}><${DateField} value=${said} onSave=${setDate} placeholder=${t('For example: summer 1962')} /></div>`
          : ten != null && html`<${Digits} title=${t('And the year, if you remember')} list=${Array.from({ length: 10 }, (_, k) => ten + k)} on=${year} onPick=${pickYear} />`}` },
    { id: 'where', q: t('Where?'), a: placeOf(p.placeId)?.name,
      body: () => html`<div class="spots">
        ${once([...spots, p.placeId]).map(placeOf).filter(Boolean).map((x) => html`<button type="button" class="btn spot" key=${x.id} aria-pressed=${p.placeId === x.id} onClick=${() => setPlace(x.id)}>${x.name}</button>`)}
        <${PickButton} kind="place" class="btn spot" onPick=${setPlace} label=${t('Somewhere else')} /></div>` },
    voices.length && { id: 'told', q: t('Told'), a: plural(voices.length, 'voice'), body: () => html`<${Voices} list=${voices} compact />` },
  ].filter(Boolean);
  const now = asks.find((q) => q.id === open[p.id]) || asks.find((q) => q.id === first);

  const lines = [t('What was that day like?'), t('What were they like back then?'), t('What does it remind you of?')];
  const nearer = near ? t('Show the questions') : t('Larger photograph');
  return html`<div class=${cx('session', near && 'session--near')}>
    <header class="session__top">
      <span class="big session__n" role="status">${t('{i} of {n}', { i: i + 1, n: ids.length })}</span>
      <span class="session__who">${who && t('with {name}', { name: nameInside(who) })}</span>
      <button type="button" class=${phone ? 'icon-btn' : 'btn btn--ghost'} aria-label=${nearer} onClick=${() => setNear(!near)}><${Icon} name=${near ? 'question' : 'expand'} />${!phone && nearer}</button>
      <button type="button" class="btn" onClick=${() => step(ids.length)}>${t('Finish')}</button>
    </header>
    <${Sight} p=${p} near=${near} onClick=${() => setNear(!near)} />
    <div class="session__panel on-card">
      <div class="asks" style=${{ '--asks': asks.length }}>
        ${asks.map((q) => html`<button type="button" class="asks__q" key=${q.id} aria-expanded=${q === now} onClick=${() => setOpen({ ...open, [p.id]: q.id })}>
            <span class="big">${q.q}</span><span class="asks__a">${q.a || t('not sure')}</span></button>
          ${q === now && html`<div class="asks__body" key=${`${q.id} ${p.id}`}>${q.body()}</div>`}`)}
      </div>
      <p class="big session__line">${lines[i % lines.length]}</p>
      <div class="session__bar" ref=${bar}>
        ${i > 0 && html`<button type="button" class="btn session__back" aria-label=${t('Previous photograph')} onClick=${() => step(-1)}><${Icon} name="left" /><span>${t('Previous photograph')}</span></button>`}
        <${Recorder} key=${p.id} large meta=${{ photoId: p.id, speaker: teller, eventId: p.eventId }} label=${who && !phone ? t('Record {name}', { name: nameInside(who) }) : t('Record')} onSaved=${(r) => gained.told.push(r.id)} />
        <button type="button" class="btn btn--primary btn--large" onClick=${() => step(1)}>${i + 1 === ids.length ? t('Done') : phone ? t('Next') : t('Next photograph')}<${Icon} name="right" /></button>
      </div>
    </div>
  </div>`;
}

// ---- afterwards -------------------------------------------------------------------------------

function After({ who, gained, ids, onBack, onEnd }) {
  const d = db();
  const ref = useRef();
  const W = useSize(ref)?.w || 0;
  const told = d.recordings.filter((r) => gained.told.includes(r.id));
  const found = [
    gained.named.size && plural(gained.named.size, 'name'),
    gained.dated.size && t('{n} with a date', { n: plural(gained.dated.size, 'photograph') }),
    gained.placed.size && t('{n} with a place', { n: plural(gained.placed.size, 'photograph') }),
    told.length && plural(told.length, 'told story', 'told stories'),
  ].filter(Boolean);
  const what = (found.length > 1 ? t('{some} and {last}', { some: found.slice(0, -1).join(', '), last: found.at(-1) }) : found[0])
    ?.replace(/(\d) /g, '$1\u00a0'); // a number stays with its word
  const seen = ids.map((id) => d.byId.get(id)).filter(Boolean);
  const p = seen.find((x) => told.some((r) => r.photoId === x.id)) || seen.find((x) => gained.dated.has(x.id) || gained.placed.has(x.id) || x.people.length) || seen[0];
  const acts = html`
    ${onBack && html`<button type="button" class="btn btn--primary btn--large" onClick=${onBack}>${t('Go on telling')}</button>`}
    <button type="button" class=${cx('btn btn--large', !onBack && 'btn--primary')} onClick=${onEnd}>${t('Other photographs')}</button>
    <a class="btn btn--large" href="/">${t('Back home')}</a>`;
  return html`<div class="page tell tell--after"><div class="page__head"><h1 class="display">${t('Telling stories')}</h1></div><div ref=${ref}>
    ${W > 0 && p && html`<${Feature} p=${p} W=${W} title=${who ? t('Thank you, {name}', { name: nameInside(who) }) : t('Thank you')} size=${18}
      line=${what ? t('Today the family gained {what}.', { what }) : t('Looking at photographs together is lovely in itself.')}>${W >= WIDE && acts}</${Feature}>`}
    ${W > 0 && W < WIDE && html`<div class="tell__acts">${acts}</div>`}
    ${told.length > 0 && html`<section class="tell__step"><h2 class="title">${t('Listen back')}</h2><${Voices} list=${told} /></section>`}
  </div></div>`;
}
