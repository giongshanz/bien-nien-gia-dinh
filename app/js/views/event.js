// An event: a wedding, a birth, a journey, a celebration. Its photographs, its people, its story.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { html, go, debounce } from '../lib/core.js';
import { db, event as getEvent, place as getPlace, update, remove, openPhoto, dateLine, toast } from '../lib/db.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { t, fdate } from '../lib/i18n.js';
import { Photo, PersonChip, plural } from '../components/ui.js';
import { DateField, PickButton, Voices, Recorder } from '../components/fields.js';
import { Icon } from '../components/icons.js';

const KINDS = { wedding: 'Wedding', birth: 'Birth', tet: 'Tết', journey: 'Journey', birthday: 'Birthday', graduation: 'Graduation', home: 'Home', milestone: 'Milestone', funeral: 'Farewell', other: 'Event' };

export function EventPage({ id }) {
  const d = db();
  const ev = getEvent(id);
  const [title, setTitle] = useState(ev?.title || '');
  const [story, setStory] = useState(ev?.story || '');
  const saveStory = useMemo(() => debounce((v) => update('events', id, { story: v }), 900), [id]);
  useEffect(() => () => saveStory.cancel(), [saveStory]);
  if (!ev) return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('This event is not in the archive')}</h1><a class="btn" href="/archive">${t('Back to the Archive')}</a></div></div>`;
  const photos = d.byEvent.get(id) || [];
  const ids = photos.map((p) => p.id);
  const pl = ev.placeId ? getPlace(ev.placeId) : null;
  const tagged = [...new Set(photos.flatMap((p) => p.people.map((tg) => tg.id)))];
  const people = [...new Set([...(ev.people || []), ...tagged])];
  const voices = d.recordings.filter((r) => r.eventId === id || ids.includes(r.photoId));
  const cover = ev.cover ? d.byId.get(ev.cover) : photos[0];
  const year = E.year(ev.date);
  return html`<div class="event">
    <section class="event__hero" style=${{ '--ambient': cover?.color || '#1a1612' }}>
      ${cover && html`<div class="event__cover"><${Photo} p=${cover} size="l" develop /></div>`}
      <div class="event__intro">
        <div class="label label--brass">${t(KINDS[ev.kind] || 'Event')}${ev.date ? ` · ${fdate(ev.date)}` : ''}${pl ? ` · ${pl.name}` : ''}</div>
        <input class="input input--quiet event__title" value=${title} aria-label=${t('Event title')} onInput=${(e) => setTitle(e.currentTarget.value)} onBlur=${() => title.trim() && title !== ev.title && update('events', id, { title: title.trim() })} />
        <div class="row row--wrap">
          ${photos.length >= 3 && html`<a class="btn btn--primary" href=${`/stories/auto:event:${id}`}><${Icon} name="play" size=${15} fill />${t('Play as a story')}</a>`}
          ${year != null && html`<a class="btn" href=${`/journey?y=${year}`}><${Icon} name="journey" size=${16} />${t('See it in the Journey')}</a>`}
        </div>
      </div>
    </section>
    <section class="event__body">
      <div class="event__main">
        <label class="field"><span class="field__label">${t('The story')}</span>
          <textarea class="textarea textarea--quiet textarea--story" rows="5" value=${story} placeholder=${t('What happened? Who was there? What do people still talk about?')}
            onInput=${(e) => { setStory(e.currentTarget.value); saveStory(e.currentTarget.value); }} onBlur=${() => saveStory.flush(story)} /></label>
        ${photos.length > 0 ? html`<div class="mini-grid" style=${{ marginTop: '28px' }}>
          ${photos.map((p) => html`<button class="mini-grid__item" key=${p.id} onClick=${() => openPhoto(p.id, ids)} title=${p.title || dateLine(p)}>
            <${Photo} p=${p} vt=${`photo-${p.id}`} style=${{ aspectRatio: String(p.ratio), height: '200px' }} /></button>`)}
        </div>` : html`<p class="muted">${t('No photographs belong to this event yet. In the Archive, select photographs and choose “Event”.')}</p>`}
      </div>
      <aside class="event__side">
        <${DateField} label=${t('When')} value=${ev.date} onSave=${(v) => update('events', id, { date: v })} />
        <div class="field"><span class="field__label">${t('Where')}</span>
          ${pl ? html`<span class="chip">${pl.name}<button class="chip__x" onClick=${() => update('events', id, { placeId: null })} aria-label=${t('Remove place')}><${Icon} name="close" size=${14} /></button></span>`
            : html`<${PickButton} kind="place" label=${t('Add a place')} onPick=${(v) => update('events', id, { placeId: v })} />`}</div>
        <div class="field"><span class="field__label">${t('Kind')}</span>
          <select class="select" value=${ev.kind || 'other'} onChange=${(e) => update('events', id, { kind: e.currentTarget.value })}>
            ${Object.entries(KINDS).map(([k, l]) => html`<option value=${k}>${t(l)}</option>`)}</select></div>
        <div class="field"><span class="field__label">${plural(people.length, 'person', 'people')}</span>
          <div class="plate__people">${people.map((pid) => html`<${PersonChip} id=${pid} key=${pid} onRemove=${(ev.people || []).includes(pid) ? () => update('events', id, { people: ev.people.filter((x) => x !== pid) }) : undefined} />`)}
            <${PickButton} kind="person" label=${t('Add')} exclude=${people} onPick=${(pid) => update('events', id, { people: [...(ev.people || []), pid] })} /></div></div>
        <div class="field"><div class="row"><span class="field__label">${t('Voices')}</span><span class="spacer" /><${Recorder} meta=${{ eventId: id, title: ev.title }} label=${t('Record a memory')} /></div>
          <${Voices} list=${voices} /></div>
        <button class="text-btn" style=${{ alignSelf: 'flex-start', marginTop: '20px' }} onClick=${async () => { if (confirm(t('Remove the event “{title}”? Its photographs stay in the archive.', { title: ev.title }))) { await remove('events', id); toast(t('Event removed')); go('/archive'); } }}>${t('Remove this event')}</button>
      </aside>
    </section>
  </div>`;
}
