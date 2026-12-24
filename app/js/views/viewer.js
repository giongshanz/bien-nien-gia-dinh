// One photograph: whole, as large as the window allows, nothing drawn over it. The words lie beside it
// (under it on a phone), and every line is also the way to change it: tap it and say what you know.

import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, withQuery, api, cx, clamp } from '../lib/core.js';
import { boot, db, photo as getPhoto, person as getPerson, place as getPlace, event as getEvent, viewerList, patchPhoto, accession, dateLine, provenance, firstName, film, large, original, thumb, toast, openPhoto } from '../lib/db.js';
import { justify } from '../lib/find.js';
import { labelWidth } from '../lib/fit.js';
import { likelyPeople } from '../lib/curate.js';
import { Photo, Portrait, clock, describe } from '../components/ui.js';
import { useSize } from '../components/pieces.js';
import { DateField, Picker, Voices, Recorder } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { t, plural, locale } from '../lib/i18n.js';

/** What to ask first, 'who' or 'when': set just before a photograph is opened. */
export const asking = signal(null);
/** The photograph looked at last. Only this one has a name for the way in and out of the viewer. */
export const shown = signal(null);

/** Open a photograph from the page it is on: it grows out of its place there. */
export function look(p, list, ask = null) {
  shown.value = p.id;
  asking.value = ask;
  openPhoto(p.id, list);
}

const ZOOM = 2.6;
export const num = (n) => n.toLocaleString(locale());
const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);

// ---- parts that the rooms with photographs share -----------------------------------------------

export const useWidth = (ref) => useSize(ref)?.w || 0;

/** Whole photographs in rows of one height. More rows than `max` wait behind a button. */
export function Rows({ list, width, target, gap = 8, max = 99, more = true, onPhoto }) {
  const [all, setAll] = useState(false);
  if (!width) return null;
  const { rows } = justify(list, width, { target, gap });
  const some = all ? rows : rows.slice(0, max);
  return html`<div class="rows" style=${{ gap: `${gap}px` }}>
    ${some.map((r) => html`<div class="rows__row" key=${r.items[0].item.id} style=${{ gap: `${gap}px`, height: `${r.h}px` }}>
      ${r.items.map(({ item: p, w }) => html`<button key=${p.id} class="rows__open" style=${{ width: `${w}px` }} onClick=${() => onPhoto(p)} aria-label=${p.title || describe(p)}>
        <${Photo} p=${p} vt=${shown.value === p.id ? `photo-${p.id}` : undefined} /></button>`)}</div>`)}
    ${more && some.length < rows.length && html`<button class="btn btn--small rows__more" onClick=${() => setAll(true)}>${t('Show all {photos}', { photos: plural(list.length, 'photograph') })}</button>`}
  </div>`;
}

/** A button that turns into a list in its own place, so that nothing on the page is covered. */
export function Choose({ kind, label, icon = 'plus', onPick, exclude, suggestions }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);
  if (!open) return html`<button type="button" class="chip choose" onClick=${() => setOpen(true)} aria-expanded="false"><${Icon} name=${icon} />${label}</button>`;
  // the empty .modal tells a dialog around this list that Escape is meant for the list
  return html`<div class="choose__box on-card">
    <${Picker} kind=${kind} exclude=${exclude} suggestions=${suggestions} onPick=${(id) => { setOpen(false); onPick(id); }} />
    <button type="button" class="text-btn choose__close" onClick=${() => setOpen(false)}>${t('Close')}</button><i class="modal" hidden />
  </div>`;
}

/** Words that keep themselves: a moment after the last key, on leaving the field, on leaving the page. */
export function useDraft(value, save) {
  const [text, setText] = useState(value);
  const k = useRef({}).current;
  k.save = save;
  const flush = () => {
    clearTimeout(k.timer);
    if (k.next == null) return;
    const v = k.next;
    k.next = null;
    k.save(v);
  };
  useEffect(() => flush, []);
  useEffect(() => { if (!k.focused) setText(value); }, [value]); // somebody else in the family wrote
  return {
    value: text,
    onFocus: () => { k.focused = true; },
    onInput: (e) => { k.next = e.currentTarget.value; setText(k.next); clearTimeout(k.timer); k.timer = setTimeout(flush, 900); },
    onBlur: () => { k.focused = false; flush(); },
  };
}

const GROWS = globalThis.CSS?.supports?.('field-sizing', 'content');
/** A field exactly as tall as its words. */
export function Grow({ class: cls, value, ...rest }) {
  const ref = useRef();
  useLayoutEffect(() => {
    if (GROWS) return;
    const el = ref.current;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [value]);
  return html`<textarea ref=${ref} rows="1" spellcheck="false" class=${cx('textarea grow', cls)} value=${value} ...${rest} />`;
}

/** A title that is changed where it stands: Enter keeps it, Escape puts the old one back.
 *  `need`: it cannot be empty. `size(text)`: how large its letters may be. */
export function TitleField({ value, onSave, class: cls, need = false, size, ...rest }) {
  const [text, setText] = useState(value);
  const k = useRef({}).current;
  k.keep = () => { const v = text.trim(); if (need && !v) setText(value); else if (v !== value) onSave(v); };
  useEffect(() => setText(value), [value]);
  useEffect(() => () => k.keep(), []); // gone while somebody was typing
  return html`<${Grow} class=${cx('title-field', cls)} value=${text} style=${size && { fontSize: `${size(text || rest.placeholder || ' ')}px` }} ...${rest}
    onInput=${(e) => setText(e.currentTarget.value.replace(/\n/g, ' '))}
    onBlur=${() => k.keep()}
    onKeyDown=${(e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const el = e.currentTarget; setText(value); setTimeout(() => el.blur(), 0); }
    }} />`;
}

// ---- the viewer --------------------------------------------------------------------------------

function useWindow() {
  const [size, setSize] = useState(() => [window.innerWidth, window.innerHeight]);
  useEffect(() => {
    const read = () => setSize((old) => {
      const [w, h] = [window.innerWidth, window.innerHeight];
      // the keyboard of a phone makes the window lower: the photograph keeps its size
      const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName);
      return w === old[0] && (h === old[1] || (typing && h < old[1])) ? old : [w, h];
    });
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return size;
}

export function Viewer({ id }) {
  const d = db();
  const p = getPhoto(id);
  const walk = useRef([]);
  const list = useMemo(() => {
    const now = viewerList.value?.includes(id) ? viewerList.value : d.visible.map((x) => x.id);
    if (now.includes(id) || !walk.current.includes(id)) walk.current = now; // one hidden just now keeps its place
    return walk.current;
  }, [id, viewerList.value, d.rev]);
  const idx = list.indexOf(id);
  const [W, H] = useWindow();
  const root = useRef();
  const words = useRef();
  const first = useRef({ id, ask: asking.peek() }).current; // what somebody came here to answer
  const [naming, setNaming] = useState(first.ask === 'who' ? {} : null); // { at: [x, y] } once a face was tapped, { who } to point somebody out
  const [names, setNames] = useState(false);
  const [near, setNear] = useState(null);
  const [zoom, setZoom] = useState(null);

  const close = () => go(withQuery({ photo: null }), { replace: true });
  const step = (dir) => {
    const next = list[idx + dir];
    if (next) go(withQuery({ photo: next }), { replace: true, transition: false });
    return !!next;
  };
  const back = () => {
    if (naming?.at || naming?.who) setNaming({});
    else if (naming) setNaming(null);
    else if (zoom) setZoom(null);
    else close();
  };
  const toTop = () => { words.current?.scrollTo(0, 0); root.current?.scrollTo(0, 0); };
  useEffect(() => { if (naming && !naming.at) toTop(); }, [naming]); // the next face to tap is in the photograph
  useEffect(() => {
    shown.value = id;
    setZoom(null);
    setNear(null);
    setNaming((n) => n && {}); // naming goes on with the next photograph
    toTop();
    for (const n of [list[idx + 1], list[idx - 1]]) if (n) new Image().src = large(n); // ready before anybody asks
  }, [id]);
  useEffect(() => {
    const key = (e) => {
      const el = document.activeElement?.tagName;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(el)) return;
      if (e.key === 'Escape') { e.preventDefault(); back(); }
      else if (el === 'VIDEO') return; // there the arrows move through the film
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key.toLowerCase() === 'f' && p) patchPhoto(id, { favorite: !p.favorite });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => { // the page behind stays where it is, and gets the focus back afterwards
    asking.value = null;
    const before = document.activeElement;
    const { style, clientWidth } = document.documentElement;
    const behind = [...document.querySelectorAll('#main, .bar')];
    if (window.innerWidth > clientWidth) style.scrollbarGutter = 'stable';
    style.overflow = 'hidden';
    behind.forEach((el) => { el.inert = true; });
    root.current?.focus({ preventScroll: true });
    return () => {
      style.overflow = '';
      style.scrollbarGutter = '';
      behind.forEach((el) => { el.inert = false; });
      (document.querySelector(`[data-id="${shown.peek()}"] button`) || before)?.focus?.({ preventScroll: true });
    };
  }, []);

  const shut = html`<button class="icon-btn viewer__close" onClick=${close} aria-label=${t('Close (Esc)')}><${Icon} name="close" /></button>`;
  if (!p) return html`<div class="viewer viewer--none" role="dialog" aria-modal="true" tabindex="-1" ref=${root}><p class="empty__title">${t('This photograph is no longer here')}</p>${shut}</div>`;

  // one below the other on a phone held upright, side by side everywhere else
  const stack = W < 640 || (W < 980 && H > W * 0.78);
  const tight = stack || W < 1000; // the way to the next one is up at the edge, not under the photograph
  const col = Math.round(clamp(W * 0.29, 300, 410));
  const side = stack ? (W < 640 ? 12 : 24) : W < 980 ? 14 : 26;
  const room = stack ? [W - side * 2, Math.round(H * 0.55)] : [W - col - side * 2, H - side - 70];
  const w = Math.min(room[0], room[1] * p.ratio, p.w > 60 ? p.w * 2 : 1e4);
  const frame = p.unsupported ? { w: Math.min(room[0], 460), h: Math.min(room[1], 240) } : { w: Math.round(w), h: Math.round(w / p.ratio) };

  const putName = (pid, at) => {
    const [x, y] = at.map((v) => Math.round(v * 1000) / 1000);
    setNaming({ last: pid });
    patchPhoto(p.id, { people: [...p.people.filter((tg) => tg.id !== pid), { id: pid, x, y }] }).catch(() => {});
  };
  const still = !p.video || p.missing || p.unsupported;
  const heart = p.favorite ? t('A favourite') : t('Mark as a favourite');
  const nav = html`<div class="viewer__nav">
    <button class="icon-btn" onClick=${() => step(-1)} disabled=${idx <= 0} aria-label=${t('Previous photograph')}><${Icon} name="chevronLeft" /></button>
    <span class="num">${idx >= 0 && `${num(idx + 1)} / ${num(list.length)}`}</span>
    <button class="icon-btn" onClick=${() => step(1)} disabled=${idx < 0 || idx >= list.length - 1} aria-label=${t('Next photograph')}><${Icon} name="chevronRight" /></button>
  </div>`;
  const closer = still && !p.unsupported && html`<button class=${W < 640 ? 'icon-btn viewer__closer' : 'btn btn--small'} aria-pressed=${!!zoom} aria-label=${zoom ? t('Smaller') : t('Closer')}
    onClick=${() => { setNaming(null); setZoom(zoom ? null : [0.5, 0.42]); }}><${Icon} name="search" />${W >= 640 && (zoom ? t('Smaller') : t('Closer'))}</button>`;

  return html`<div class=${cx('viewer', stack ? 'viewer--stack' : 'viewer--beside')} role="dialog" aria-modal="true" aria-label=${p.title || describe(p)} tabindex="-1" ref=${root}
      style=${{ '--col': `${col}px`, '--side': `${side}px` }}>
    <div class="viewer__top">
      ${tight && nav}<span class="spacer" />
      <button class="icon-btn viewer__heart" aria-pressed=${p.favorite} aria-label=${heart} title=${heart} onClick=${() => patchPhoto(p.id, { favorite: !p.favorite })}><${Icon} name="heart" fill=${p.favorite} /></button>
      ${shut}
    </div>
    <${Stage} key=${p.id} ...${{ p, frame, naming, setNaming, putName, names, near, setNear, zoom, setZoom, step }} />
    <div class="viewer__under">
      <div class="viewer__tools">
        ${!p.unsupported && html`<button class="btn btn--small" aria-pressed=${!!naming} onClick=${() => { setNaming(naming ? null : {}); setZoom(null); }}><${Icon} name="faces" />${t('Who is this?')}</button>`}
        ${still && !p.unsupported && !naming && p.people.some((tg) => tg.x != null) && html`<button class="btn btn--small" aria-pressed=${names} onClick=${() => { setNames(!names); setZoom(null); }}><${Icon} name="tag" />${names ? t('Hide names') : t('Show names')}</button>`}
        ${tight && closer}
      </div>
      ${!tight && nav}
      ${!tight && html`<div class="viewer__tools viewer__tools--end">${closer}</div>`}
    </div>
    <aside class="viewer__words" ref=${words}>
      ${naming && html`<${Naming} ...${{ p, naming, setNaming, putName }} />`}
      <${Words} key=${p.id} p=${p} setNear=${setNear} ask=${first.id === id ? first.ask : null} />
    </aside>
  </div>`;
}

/** About how far it is from the middle of a face to its chin: where people stand close, their faces are small. */
function chin(tags, w, h) {
  let near = h * (tags.length > 1 ? 0.3 : 0.4);
  tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => { near = Math.min(near, Math.hypot((a.x - b.x) * w, (a.y - b.y) * h)); }));
  return clamp(near * 0.34, 24, 92);
}

/** Names under the faces, each as near as it can be without touching another name. */
function placeNames(tags, w, h, under) {
  const tall = 29;
  const out = [];
  for (const tg of [...tags].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const name = firstName(getPerson(tg.id));
    const wide = labelWidth(name, 14.5) + 24;
    const x = clamp(tg.x * w - wide / 2, 4, Math.max(4, w - wide - 4));
    let y = tg.y * h + under;
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      if (x < o.x + o.wide + 4 && o.x < x + wide + 4 && y < o.y + tall + 4 && o.y < y + tall + 4) { y = o.y + tall + 4; i = -1; }
    }
    if (y + tall > h - 4) y = Math.max(4, tg.y * h - under - tall);
    out.push({ id: tg.id, name, x, y, wide });
  }
  return out;
}

let turned = null; // which way the last finger turned the photograph

/** The photograph itself: faces, looking closer, and a finger that turns to the next one. */
function Stage({ p, frame: { w, h }, naming, setNaming, putName, names, near, setNear, zoom, setZoom, step }) {
  const [loaded, setLoaded] = useState(false);
  const [unplayable, setUnplayable] = useState(false);
  const pic = useRef();
  const g = useRef({}).current; // the finger, or the last click
  const from = useRef(turned).current; // it comes in from the side the finger pulled at
  useEffect(() => { turned = null; }, []);
  const playing = p.video && !p.missing && !p.unsupported && !naming && !unplayable; // faces are named on the still
  const tags = p.people.filter((tg) => tg.x != null);
  const under = chin(tags, w, h);

  const within = (e) => {
    const r = pic.current.parentElement.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
  };
  const lookAt = (at) => { g.at = at; pic.current.style.transformOrigin = `${at[0] * 100}% ${at[1] * 100}%`; };
  useLayoutEffect(() => { if (zoom) lookAt(zoom); }, [zoom]);
  const settle = () => { if (pic.current) { pic.current.style.transition = ''; pic.current.style.translate = ''; } };

  const click = (e) => {
    const at = within(e);
    if (naming) { if (naming.who) putName(naming.who, at); else setNaming({ at }); return; }
    if (g.touch) { // twice in a row
      const again = g.tapped && e.timeStamp - g.tapped.t < 340 && Math.hypot(e.clientX - g.tapped.x, e.clientY - g.tapped.y) < 40;
      g.tapped = again ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (again && !p.video) setZoom(zoom ? null : at);
    } else if (zoom) { setZoom(null); g.out = e.timeStamp; }
  };
  const twice = (e) => { if (!naming && !p.video && !g.touch && !zoom && !(e.timeStamp - g.out < 500)) setZoom(within(e)); };
  const down = (e) => {
    g.touch = e.pointerType === 'touch';
    if (!g.touch) return;
    if (!e.isPrimary) { settle(); g.x = null; return; } // a second finger: the page's own zoom
    Object.assign(g, { x: e.clientX, y: e.clientY, dx: 0, from: g.at, t: e.timeStamp });
  };
  const move = (e) => {
    if (e.pointerType !== 'touch') {
      const at = within(e);
      if (zoom) { lookAt(at); return; }
      if (e.target.closest('.mark__name')) return; // on its way to that page
      let best = null;
      if (!naming) for (const tg of tags) { const far = Math.hypot((tg.x - at[0]) * w, (tg.y - at[1]) * h); if (far < Math.max(34, under * 1.2) && (!best || far < best.far)) best = { far, id: tg.id }; }
      setNear(best?.id || null);
      return;
    }
    if (g.x == null) return;
    g.dx = e.clientX - g.x;
    if (zoom) { // the finger holds the photograph
      lookAt([clamp(g.from[0] - g.dx / (w * (ZOOM - 1)), 0, 1), clamp(g.from[1] - (e.clientY - g.y) / (h * (ZOOM - 1)), 0, 1)]);
    } else {
      pic.current.style.transition = 'none';
      pic.current.style.translate = `${g.dx}px`;
    }
  };
  const up = (e) => {
    if (!g.touch || g.x == null) return;
    const { dx } = g;
    const quick = Math.abs(dx) / Math.max(1, e.timeStamp - g.t) > 0.45;
    g.x = null;
    if (!zoom && e.type !== 'pointercancel' && (Math.abs(dx) > w * 0.24 || (quick && Math.abs(dx) > 26)) && step(dx < 0 ? 1 : -1)) turned = dx < 0 ? 'right' : 'left';
    else settle();
  };
  const hands = playing ? {} : { onClick: click, onDblClick: twice, onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onPointerLeave: () => setNear(null) };

  const marks = names || naming ? tags : tags.filter((tg) => tg.id === near);
  return html`<div class=${cx('viewer__stage', zoom && 'viewer__stage--zoom', naming && 'viewer__stage--naming')}>
    <div class=${cx('viewer__frame', from && `viewer__frame--${from}`)} style=${{ width: `${w}px`, height: `${h}px` }}>
      <div class="viewer__pic" ref=${pic} style=${{ transform: zoom ? `scale(${ZOOM})` : undefined, '--ring': `${Math.round(clamp(under * 1.25, 42, 104))}px` }} ...${hands}>
        <div class="viewer__img" style=${{ background: p.color, viewTransitionName: `photo-${p.id}` }}>
          ${!p.unsupported && html`<img class="viewer__first" src=${thumb(p.id)} alt="" aria-hidden="true" draggable=${false} />`}
          ${playing && html`<video class="viewer__film" src=${film(p.id)} poster=${large(p.id)} controls playsinline preload="metadata" onError=${() => setUnplayable(true)} />`}
          ${!playing && !p.unsupported && html`<img class=${cx('viewer__full', loaded && 'is-loaded')} src=${zoom && !p.missing ? original(p.id) : large(p.id)} alt=${p.title || describe(p)} onLoad=${() => setLoaded(true)} draggable=${false} />`}
          ${p.unsupported && html`<p class="viewer__note">${t('This {ext} file cannot be shown yet. The original is safe.', { ext: p.name.split('.').pop().toUpperCase() })}</p>`}
        </div>
        ${!zoom && !playing && marks.length > 0 && html`<div class=${cx('marks', naming && 'marks--still')}>
          ${marks.map((tg) => html`<span class="mark" key=${`m${tg.id}`} style=${{ left: `${tg.x * 100}%`, top: `${tg.y * 100}%` }} />`)}
          ${placeNames(marks, w, h, under).map((n) => html`<a class="mark__name" key=${n.id} href=${`/people/${n.id}`} style=${{ left: `${n.x}px`, top: `${n.y}px`, width: `${n.wide}px` }} onClick=${(e) => e.stopPropagation()}>${n.name}</a>`)}
        </div>`}
        ${naming?.at && html`<span class="mark mark--ask" style=${{ left: `${naming.at[0] * 100}%`, top: `${naming.at[1] * 100}%` }} />`}
      </div>
    </div>
    ${unplayable && !naming && html`<p class="viewer__notice">${t('This browser cannot play this video. The original is safe.')}</p>`}
  </div>`;
}

/** Naming faces: tap one, say who it is, go on with the next. */
function Naming({ p, naming, setNaming, putName }) {
  const loose = p.people.filter((tg) => tg.x == null).map((tg) => tg.id);
  const name = (id) => firstName(getPerson(id));
  const at = naming.at?.join();
  const title = naming.at ? t('Who is this?') : naming.who ? t('Where is {name}?', { name: name(naming.who) }) : naming.last ? t('There is {name}', { name: name(naming.last) }) : t('Who is in this photograph?');
  const next = naming.who ? t('Tap {name} in the photograph.', { name: name(naming.who) }) : naming.last ? t('Somebody else? Tap the next face.') : t('Tap a face in the photograph.');
  return html`<section class="naming on-card" aria-live="polite">
    <h2 class="title">${title}</h2>
    ${naming.at
      ? html`<${Picker} key=${at} kind="person" suggestions=${[...loose, ...likelyPeople(p).map((x) => x.id)]} exclude=${p.people.filter((tg) => tg.x != null).map((tg) => tg.id)} onPick=${(pid) => putName(pid, naming.at)} />`
      : html`<p>${next}</p>
        ${loose.length > 0 && !naming.who && html`<div class="naming__loose"><span class="label">${t('Named, but not pointed out yet:')}</span>
          ${loose.map((id) => html`<button class="chip chip--person" key=${id} onClick=${() => setNaming({ who: id })}><${Portrait} person=${getPerson(id)} size=${29} round />${name(id)}</button>`)}</div>`}`}
    <button class="btn btn--small" onClick=${() => setNaming(naming.at || naming.who ? {} : null)}>${naming.at || naming.who ? t('Another face') : t('Done')}</button>
  </section>`;
}

/** Who took it, where somebody wrote that down: { text, url }. */
function credit(p) {
  const c = p.ann?.credit;
  if (!c) return null;
  const written = typeof c === 'string' ? c : c.text;
  const by = written || [c.name || c.by, c.site || c.source].filter(Boolean).join(' / ');
  return by ? { text: written || t('Photograph: {name}', { name: by }), url: /^https:\/\//.test(c.url || '') ? c.url : null } : null;
}
const Credit = ({ c }) => (c.url ? html`<a href=${c.url} target="_blank" rel="noopener noreferrer">${c.text}</a>` : c.text);

/** Everything the family knows about a photograph. */
function Words({ p, setNear, ask }) {
  const d = db();
  const box = useRef();
  const width = useWidth(box);
  const story = useDraft(p.caption, (v) => patchPhoto(p.id, { caption: v }));
  const pl = p.placeId ? getPlace(p.placeId) : null;
  const ev = p.eventId ? getEvent(p.eventId) : null;
  const voices = d.recByPhoto.get(p.id) || [];
  const by = credit(p);
  const related = useMemo(() => {
    const out = [];
    const others = (l) => l.filter((x) => x.id !== p.id);
    if (ev) out.push([t('From the same event'), others(d.byEvent.get(ev.id) || []), `/events/${ev.id}`]);
    else if (p.precision === 'day') out.push([t('The same day'), others(d.visible).filter((x) => x.date === p.date)]);
    if (p.people.length) {
      const ids = new Set(p.people.map((tg) => tg.id));
      out.push([t('With the same people'), others(d.visible).filter((x) => (!ev || x.eventId !== ev.id) && x.people.filter((tg) => ids.has(tg.id)).length >= Math.min(2, ids.size))]);
    }
    if (pl) out.push([t('Also at {place}', { place: pl.name }), others(d.byPlace.get(pl.id) || []).filter((x) => !ev || x.eventId !== ev.id), `/archive?place=${encodeURIComponent(pl.id)}`]);
    return out.filter(([, l]) => l.length);
  }, [d.rev, p.id]);

  return html`<div class="words" ref=${box}>
    ${p.hidden && html`<p class="viewer__notice">${t('This photograph is hidden.')} <button class="link" onClick=${() => patchPhoto(p.id, { hidden: false })}>${t('Show it again')}</button></p>`}
    ${p.missing && html`<p class="viewer__notice">${t('The original file is not in its folder any more. Everything the family said about it is still here.')}</p>`}
    <div>
      <${TitleField} class="words__title" value=${p.title} placeholder=${t('Give it a title…')} aria-label=${t('Title')} onSave=${(title) => patchPhoto(p.id, { title })} />
      ${by && boot.value.library.isDemo && html`<p class="words__by"><${Credit} c=${by} /></p>`}
    </div>
    <div class="facts">
      <${When} p=${p} start=${ask === 'when'} />
      <div class="fact"><${Icon} name="people" /><div class="fact__chips">
        ${p.people.map((tg) => {
          const who = getPerson(tg.id);
          return html`<span class="chip chip--person" key=${tg.id} onMouseEnter=${() => setNear(tg.id)} onMouseLeave=${() => setNear(null)}>
            <a class="chip__name" href=${`/people/${tg.id}`}><${Portrait} person=${who} size=${29} round />${firstName(who)}</a>
            <button class="chip__x" onClick=${() => { setNear(null); patchPhoto(p.id, {}, { removePeople: [tg.id] }); }} aria-label=${t('Remove {name}', { name: who.name })}><${Icon} name="close" /></button></span>`;
        })}
        <${Choose} kind="person" label=${p.people.length ? t('Someone else') : t('Say who is in it')} exclude=${p.people.map((tg) => tg.id)} suggestions=${likelyPeople(p).map((x) => x.id)} onPick=${(pid) => patchPhoto(p.id, {}, { addPeople: [pid] })} />
      </div></div>
      <div class="fact"><${Icon} name="pin" /><div class="fact__chips">
        ${pl ? html`<span class="chip"><a class="chip__name" href=${`/archive?place=${encodeURIComponent(pl.id)}`}>${pl.name}</a><button class="chip__x" aria-label=${t('Remove place')} onClick=${() => patchPhoto(p.id, { placeId: null })}><${Icon} name="close" /></button></span>`
          : html`<${Choose} kind="place" label=${t('Say where it was taken')} onPick=${(v) => patchPhoto(p.id, { placeId: v })} />`}
      </div></div>
      <div class="fact"><${Icon} name="star" /><div class="fact__chips">
        ${ev ? html`<span class="chip"><a class="chip__name" href=${`/events/${ev.id}`}>${ev.title}</a><button class="chip__x" aria-label=${t('Remove from event')} onClick=${() => patchPhoto(p.id, { eventId: null })}><${Icon} name="close" /></button></span>`
          : html`<${Choose} kind="event" label=${t('Put it with an event')} onPick=${(v) => patchPhoto(p.id, { eventId: v })} />`}
      </div></div>
    </div>
    <${Grow} class="words__story" aria-label=${t('The story behind this photograph')} placeholder=${t('What is happening here? Who took it? What happened next?')} ...${story} />
    <div class="words__voices">
      <${Voices} list=${voices} />
      <${Recorder} meta=${{ photoId: p.id, eventId: p.eventId || '' }} label=${t('Record someone telling it')} />
      ${!voices.length && html`<p class="faint">${t('Their voice then goes with this photograph in Stories.')}</p>`}
    </div>
    ${related.map(([label, l, all]) => html`<section class="words__more" key=${label}>
      <h3>${all ? html`<a href=${all}>${label}<${Icon} name="chevronRight" /></a>` : label}</h3>
      <${Rows} list=${l.slice(0, 12)} width=${width} target=${88} gap=${7} max=${2} more=${false} onPhoto=${(x) => { viewerList.value = null; go(withQuery({ photo: x.id }), { replace: true, transition: false }); }} />
    </section>`)}
    <${TheFile} p=${p} by=${by} />
  </div>`;
}

/** The day it was taken: read it, tap it, say it the way people do ("mùa hè 1975"). */
function When({ p, start }) {
  const [edit, setEdit] = useState(start);
  const box = useRef();
  useEffect(() => { if (edit) box.current.querySelector('input')?.focus({ preventScroll: true }); }, [edit]);
  const prov = provenance(p);
  return html`<div class="fact"><${Icon} name="calendar" /><div class="fact__when" ref=${box}>
    ${edit ? html`<div onFocusOut=${() => setTimeout(() => setEdit(false), 0)}><${DateField} value=${p.dateSrc === 'family' ? p.date : null}
        placeholder=${p.date ? dateLine(p) : t('e.g. 1962, or summer 1975')} onSave=${(v) => patchPhoto(p.id, { date: v })} /></div>`
      : p.date ? html`<button class="fact__say" onClick=${() => setEdit(true)} title=${t('Change the date')}>${dateLine(p)}<${Icon} name="edit" /></button>`
        : html`<button class="chip choose" onClick=${() => setEdit(true)}><${Icon} name="plus" />${t('Say when it was taken')}</button>`}
    ${p.date && !edit && html`<p class=${`provenance provenance--${prov.kind}`}><span class="provenance__dot" /><span>${prov.text}</span>
      ${prov.kind === 'guess' && html`<button class="link" onClick=${() => patchPhoto(p.id, { date: p.date })}>${t('That is right')}</button>`}</p>`}
  </div></div>`;
}

/** The file itself, for whoever wants to know; and putting the photograph out of sight. */
function TheFile({ p, by }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  useEffect(() => { if (open && !file) api.get(`/api/photo/${p.id}`).then(setFile).catch((e) => toast(e.message, 'error')); }, [open]);
  return html`<div class="words__file">
    <div class="row row--wrap">
      <button class="text-btn" aria-expanded=${open} onClick=${() => setOpen(!open)}>${open ? t('Hide the file details') : t('The file')}</button>
      ${!p.hidden && html`<button class="text-btn" onClick=${() => { patchPhoto(p.id, { hidden: true }); toast(t('Hidden. It is still in its folder, and in Photos under “Hidden”.')); }}>${t('Hide this photograph')}</button>`}
    </div>
    ${open && file && html`<dl class="details">
      ${file.files.map((f) => html`<dt>${t('File')}</dt><dd>${f.rel}<span class="faint">, ${f.source}</span></dd>`)}
      ${file.files.length > 1 && html`<dt>${t('Copies')}</dt><dd>${t('{copies}, shown once here', { copies: plural(file.files.length, 'identical copy', 'identical copies') })}</dd>`}
      ${by && html`<dt>${t('Taken by')}</dt><dd><${Credit} c=${by} /></dd>`}
      <dt>${t('Size')}</dt><dd>${file.w} × ${file.h}, ${kb(file.size)}${p.video ? `, ${clock(p.dur)}` : ''}</dd>
      ${file.make && html`<dt>${file.scan ? t('Scanner') : t('Camera')}</dt><dd>${[file.make, file.model].filter(Boolean).join(' ').replace(/^(\w+) \1/i, '$1')}</dd>`}
      ${file.taken && html`<dt>${t('Camera time')}</dt><dd>${file.taken.replace('T', ' ')}</dd>`}
      ${file.lat != null && html`<dt>${t('Location')}</dt><dd>${file.lat.toFixed(4)}, ${file.lon.toFixed(4)}</dd>`}
      <dt>${t('Number')}</dt><dd>${accession(p)}</dd>
      <dt>${t('Checksum')}</dt><dd class="faint">SHA-256 ${file.sha.slice(0, 16)}…</dd>
    </dl>
    ${!boot.value.online && !p.missing && html`<button class="btn btn--small" onClick=${() => api.post(`/api/reveal/${p.id}`).catch((e) => toast(e.message, 'error'))}><${Icon} name="external" />${t('Show in File Explorer')}</button>`}`}
  </div>`;
}
