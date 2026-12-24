// An event: a wedding, a birth, a journey, a celebration. One of its photographs and its name as two
// pieces of one whole; then its story, the voices, and all of its photographs.

import { useRef, useState } from 'preact/hooks';
import { html, go } from '../lib/core.js';
import { db, event as getEvent, place as getPlace, person as getPerson, update, remove, toast } from '../lib/db.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { fit } from '../lib/fit.js';
import { t, plural, fdate } from '../lib/i18n.js';
import { PersonChip, Modal, describe } from '../components/ui.js';
import { Pieces, cell, framing, useSize, NARROW } from '../components/pieces.js';
import { DateField, Voices, Recorder } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { Choose, Grow, TitleField, look, shown, useDraft, useWidth } from './viewer.js';
import { Sheet } from './archive.js';

const KINDS = { wedding: 'Wedding', birth: 'Birth', tet: 'Tết', journey: 'Journey', birthday: 'Birthday', graduation: 'Graduation', home: 'House', milestone: 'Milestone', funeral: 'Farewell', other: 'Event' };

export function EventPage({ id }) {
  const ev = getEvent(id);
  if (!ev) return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('This event is not here any more')}</h1><a class="btn btn--primary" href="/journey">${t('Go to the Journey')}</a></div></div>`;
  return html`<${Occasion} ev=${ev} />`;
}

function Occasion({ ev }) {
  const d = db();
  const [editing, setEditing] = useState(false);
  const box = useRef();
  const W = useWidth(box);
  const set = (patch) => update('events', ev.id, patch);
  const story = useDraft(ev.story || '', (v) => set({ story: v }));
  const photos = d.byEvent.get(ev.id) || [];
  const ids = photos.map((p) => p.id);
  const cover = (ev.cover && d.byId.get(ev.cover)) || photos[0];
  const people = [...new Set([...(ev.people || []), ...photos.flatMap((p) => p.people.map((tg) => tg.id))])].filter(getPerson);
  const voices = d.recordings.filter((r) => r.eventId === ev.id || ids.includes(r.photoId));
  const open = (p) => look(p, ids);
  return html`<div class="page occasion">
    <div class="occasion__head" ref=${box}>${W > 0 && html`<${Head} ...${{ W, ev, set, cover, people, open }} count=${photos.length} onEdit=${() => setEditing(true)} />`}</div>
    <div class="occasion__told">
      <section>
        <h2 class="title">${t('The story')}</h2>
        <${Grow} class="occasion__story" aria-label=${t('The story')} placeholder=${t('What happened? Who was there? What do people still talk about?')} ...${story} />
      </section>
      <section class="occasion__voices">
        <h2 class="title">${t('Voices')}</h2>
        <${Voices} list=${voices} />
        <${Recorder} meta=${{ eventId: ev.id, title: ev.title }} label=${t('Record a memory')} />
      </section>
    </div>
    ${photos.length ? html`<h2 class="title">${plural(photos.length, 'photograph')}</h2><${Sheet} list=${photos} plain skip=${cover?.id} onPhoto=${open} />`
      : html`<div class="occasion__none"><p>${t('No photographs of this event yet. Select some in the photo room and choose “Event”.')}</p><a class="btn" href="/archive">${t('Go to the photographs')}</a></div>`}
    ${editing && html`<${Edit} ...${{ ev, set, people }} onClose=${() => setEditing(false)} />`}
  </div>`;
}

/** The name of the event beside its photograph. On a phone the photograph lies under it, and who was there under that. */
function Head({ W, ev, set, cover, people, open, count, onEdit }) {
  const say = useRef();
  const need = useSize(say)?.h || 0;
  const phone = window.innerWidth <= NARROW;
  const tall = window.innerHeight;
  const low = !phone && tall < 560 && W < 940; // a phone on its side: people and buttons under the pieces, so that the photograph stays whole
  const [gap, r, corner] = phone ? [5, 16, 14] : [7, 25, 20];
  const deep = Math.ceil(r * 2.18); // the knob of the photograph reaches this far into the words
  const high = Math.max(need, Math.min(620, Math.max(360, tall - 230)));
  const wide = cover ? Math.round(Math.min(high * cover.ratio, W * 0.6, W - gap - (low ? 340 : 410))) : 0; // of the photograph, beside the words
  let photo;
  let words;
  let pad; // around the words: above, right, below, left
  if (phone) {
    const y = Math.round(Math.max(need, 150) + gap) + gap / 2;
    const bleed = corner + 1; // so far beyond the edge of the page that the round corners do not show
    const end = y + (cover ? Math.round(Math.min((W + bleed * 2) / cover.ratio, Math.max(tall * 0.62, 420))) : 0);
    words = cell([0, 0, W, y], W, end + 99, { gap, bleed });
    photo = cover && cell([0, y, W, end], W, end + 99, { gap, bleed });
    pad = [0, 18, cover ? deep + 8 : 22, 18];
  } else if (cover && wide / cover.ratio >= (low ? 200 : 300)) {
    photo = { x: 0, y: 0, w: wide, h: Math.round(Math.max(need, Math.min(high, wide / cover.ratio))) };
    words = { x: wide + gap, y: 0, w: W - wide - gap, h: photo.h };
    pad = low ? [20, 20, 20, deep + 20] : [28, 34, 28, deep + 26];
  } else if (cover) { // a tablet held upright: one under the other
    photo = { x: 0, y: 0, w: W, h: Math.round(Math.min(W / cover.ratio, Math.max(tall * 0.5, 300))) };
    words = { x: 0, y: photo.h + gap, w: W, h: Math.max(need, 230) };
    pad = [deep + 14, 36, 32, 36];
  } else {
    words = { x: 0, y: 0, w: W, h: Math.max(need, 280) };
    pad = [36, 44, 36, 44];
  }
  const size = (text) => { // on two lines while its letters are still large
    const at = (lines) => fit(text, (phone ? W : words.w) - pad[1] - pad[3] - 4, phone ? 140 : 164, { max: phone ? 46 : 68, min: phone ? 27 : 30, lines, leading: 1.06 }).size;
    return at(2) >= (phone ? 34 : 40) ? at(2) : at(4);
  };
  const kind = t(KINDS[ev.kind] || KINDS.other);
  const says = kind !== t(KINDS.other) && !E.fold(ev.title).startsWith(E.fold(kind)); // not "Wedding" over "Wedding of …"
  const year = E.year(ev.date);
  const pl = ev.placeId ? getPlace(ev.placeId) : null;
  const most = phone ? 6 : 8;
  const rest = html`${people.length > 0 && html`<div class="occasion__who">${people.slice(0, people.length > most + 1 ? most : most + 1).map((pid) => html`<${PersonChip} id=${pid} key=${pid} />`)}
      ${people.length > most + 1 && html`<button class="chip" onClick=${onEdit}>${t('and {n} more', { n: people.length - most })}</button>`}</div>`}
    <div class="occasion__do">
      ${count >= 3 && html`<a class="btn btn--primary" href=${`/stories/auto:event:${ev.id}`}><${Icon} name="play" fill />${t('Play as a story')}</a>`}
      ${year != null && html`<a class="btn" href=${`/journey?y=${year}`}>${t('See it in the Journey')}</a>`}
      <button class="btn" onClick=${onEdit}><${Icon} name="edit" />${t('Edit')}</button>
    </div>`;
  const items = [{ key: 'say', ...words, color: 'var(--tile)', out: 1, children: html`<div class="occasion__in"><div class="occasion__say" ref=${say} style=${{ padding: pad.map((v) => `${v}px`).join(' ') }}>
    ${(phone || says) && html`<p class="occasion__kind">${kind}</p>`}
    <h1 class="sr">${ev.title}</h1>
    <${TitleField} class="occasion__title" value=${ev.title} need aria-label=${t('Event title')} size=${size} onSave=${(title) => set({ title })} />
    <div class="occasion__facts">
      ${ev.date ? html`<span>${fdate(ev.date)}</span>` : html`<button class="text-btn" onClick=${onEdit}>${t('Say when it was')}</button>`}
      ${pl ? html`<a href=${`/archive?place=${encodeURIComponent(pl.id)}`}><${Icon} name="pin" />${pl.name}</a>` : html`<button class="text-btn" onClick=${onEdit}>${t('Say where it was')}</button>`}
    </div>
    ${!phone && !low && rest}
  </div></div>` }];
  if (photo) {
    const view = framing(cover, photo.w, photo.h);
    items.push({ key: 'photo', ...photo, inset: undefined, photo: cover, size: 'l', position: view.position, faces: view.faces, out: 5, vt: shown.value === cover.id || shown.value == null ? `photo-${cover.id}` : undefined, label: `${t('Look closer')}: ${cover.title || describe(cover)}`, onClick: () => open(cover) });
  }
  return html`<${Pieces} gap=${gap} r=${r} corner=${corner} style=${{ height: `${Math.max(...[words, photo].filter(Boolean).map((o) => o.y + o.h))}px` }} items=${items} />
    ${(phone || low) && html`<div class="occasion__low">${rest}</div>`}`;
}

/** When, where, what kind of day, who was there; and taking the event away. */
function Edit({ ev, set, people, onClose }) {
  const pl = ev.placeId ? getPlace(ev.placeId) : null;
  const own = ev.people || [];
  const away = async () => {
    if (!confirm(t('Remove the event “{title}”? Its photographs stay.', { title: ev.title }))) return;
    await remove('events', ev.id);
    toast(t('Event removed'));
    go('/journey');
  };
  return html`<${Modal} title=${t('Edit the event')} onClose=${onClose} foot=${html`<button class="btn btn--primary" onClick=${onClose}>${t('Done')}</button><span class="spacer" /><button class="text-btn" onClick=${away}>${t('Remove this event')}</button>`}>
    <div class="occasion-edit">
      <${DateField} label=${t('When')} value=${ev.date} placeholder=${t('e.g. 1962, or summer 1975')} onSave=${(v) => set({ date: v })} />
      <div class="field"><span class="field__label">${t('Where')}</span><div class="occasion-edit__chips">
        ${pl ? html`<span class="chip">${pl.name}<button class="chip__x" onClick=${() => set({ placeId: null })} aria-label=${t('Remove place')}><${Icon} name="close" /></button></span>`
          : html`<${Choose} kind="place" label=${t('Add a place')} onPick=${(v) => set({ placeId: v })} />`}</div></div>
      <label class="field"><span class="field__label">${t('Kind')}</span>
        <select class="select" value=${ev.kind || 'other'} onChange=${(e) => set({ kind: e.currentTarget.value })}>${Object.entries(KINDS).map(([k, l]) => html`<option value=${k}>${t(l)}</option>`)}</select></label>
      <div class="field"><span class="field__label">${t('Who was there')}</span><div class="occasion-edit__chips">
        ${people.map((pid) => html`<${PersonChip} id=${pid} key=${pid} href=${false} onRemove=${own.includes(pid) ? () => set({ people: own.filter((x) => x !== pid) }) : undefined} />`)}
        <${Choose} kind="person" label=${t('Add a person')} exclude=${people} onPick=${(pid) => set({ people: [...own, pid] })} /></div></div>
    </div>
  </${Modal}>`;
}
