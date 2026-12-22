// The viewer: a photograph on its own, with its museum label. The label is also the form:
// click any line to tell the archive what you know.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, withQuery, api, cx, debounce } from '../lib/core.js';
import { boot, db, photo as getPhoto, person as getPerson, place as getPlace, event as getEvent, viewerList, patchPhoto, accession, dateLine, provenance, firstName, large, original, thumb, toast } from '../lib/db.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, PersonChip, describe, plural } from '../components/ui.js';
import { DateField, Picker, PickButton, Voices, Recorder } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { likelyPeople } from '../lib/curate.js';
import { t } from '../lib/i18n.js';

const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);

export function Viewer({ id }) {
  const d = db();
  const p = getPhoto(id);
  const list = viewerList.value?.includes(id) ? viewerList.value : d.visible.map((x) => x.id);
  const idx = list.indexOf(id);
  const close = () => go(withQuery({ photo: null }), { transition: true });
  const step = (dir) => {
    const next = list[idx + dir];
    if (next) go(withQuery({ photo: next }), { replace: true, transition: false });
  };
  useEffect(() => {
    const key = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    document.documentElement.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.documentElement.style.overflow = ''; };
  }, [id, list]);
  // preload neighbours
  useEffect(() => {
    for (const n of [list[idx + 1], list[idx - 1]]) if (n) { const im = new Image(); im.src = large(n); }
  }, [id]);

  if (!p) return html`<div class="viewer" role="dialog"><div class="viewer__stage"><p class="muted">${t('This photograph is no longer in the archive.')}</p></div><button class="icon-btn viewer__close" onClick=${close}><${Icon} name="close" /></button></div>`;
  return html`<div class="viewer" role="dialog" aria-modal="true" aria-label=${p.title || describe(p)}>
    <${Stage} p=${p} key=${p.id} />
    <${LabelPanel} p=${p} key=${`l${p.id}`} />
    <div class="viewer__nav">
      <button class="icon-btn" onClick=${() => step(-1)} disabled=${idx <= 0} aria-label=${t('Previous photograph')}><${Icon} name="chevronLeft" /></button>
      <span class="label num">${idx + 1} / ${list.length}</span>
      <button class="icon-btn" onClick=${() => step(1)} disabled=${idx >= list.length - 1} aria-label=${t('Next photograph')}><${Icon} name="chevronRight" /></button>
    </div>
    <button class="icon-btn viewer__close" onClick=${close} aria-label=${t('Close (Esc)')}><${Icon} name="close" /></button>
  </div>`;
}

function Stage({ p }) {
  const stage = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [loaded, setLoaded] = useState(false);
  const [tagging, setTagging] = useState(null);
  const [pick, setPick] = useState(null);
  const [zoom, setZoom] = useState(null);
  const [showNames, setShowNames] = useState(false);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height })); // inside the padding
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, []);
  const w = Math.min(box.w, box.h * p.ratio);
  const h = w / p.ratio;
  const tags = p.people.filter((tg) => tg.x != null);
  const placeTag = async (personId, x, y) => {
    const people = [...p.people.filter((tg) => tg.id !== personId), { id: personId, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }];
    await patchPhoto(p.id, { people });
    toast(t('{name} is here', { name: firstName(getPerson(personId)) }));
  };
  const onClick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    if (tagging) {
      if (tagging === true) setPick({ x, y });
      else { placeTag(tagging, x, y); setTagging(null); }
      return;
    }
    if (zoom) setZoom(null);
  };
  const onDbl = (e) => {
    if (tagging) return;
    const r = e.currentTarget.getBoundingClientRect();
    setZoom(zoom ? null : { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  return html`<div class=${cx('viewer__stage', tagging && 'viewer__stage--tagging')} ref=${stage}>
    ${box.w > 0 && html`<div class=${cx('viewer__frame', showNames && 'viewer__frame--names')} style=${{ width: `${w}px`, height: `${h}px` }}>
      <div class="viewer__zoom" style=${zoom ? { transform: `scale(2.6)`, transformOrigin: `${zoom.x * 100}% ${zoom.y * 100}%` } : {}}
          onClick=${onClick} onDblClick=${onDbl}>
        <div class="viewer__img" style=${{ background: p.color, viewTransitionName: `photo-${p.id}` }}>
          ${!p.unsupported && html`<img class="viewer__lqip" src=${thumb(p.id)} alt="" aria-hidden="true" />`}
          ${!p.unsupported && html`<img class=${cx('viewer__full', loaded && 'is-loaded')} src=${zoom ? original(p.id) : large(p.id)} alt=${p.title || describe(p)} onLoad=${() => setLoaded(true)} draggable="false" />`}
          ${p.unsupported && html`<div class="viewer__note label">${t('A preview of this {ext} file is not available yet. The original is safe on disk.', { ext: p.name.split('.').pop().toUpperCase() })}</div>`}
          ${p.missing && html`<div class="viewer__note label">${t('The original file is missing from its folder. Everything the family knows about it is still kept.')}</div>`}
        </div>
        ${!zoom && tags.map((tg) => {
          const who = getPerson(tg.id);
          return who && html`<a class="tag" href=${`/people/${tg.id}`} style=${{ left: `${tg.x * 100}%`, top: `${tg.y * 100}%` }} key=${tg.id} onClick=${(e) => e.stopPropagation()}>
            <span class="tag__dot" /><span class="tag__name">${firstName(who)}</span></a>`;
        })}
        ${pick && html`<div class="popover tag-pick" style=${{ left: `${pick.x * 100}%`, top: `${pick.y * 100}%` }} onClick=${(e) => e.stopPropagation()}>
          <div class="label" style=${{ margin: '4px 4px 8px' }}>${t('Who is this?')}</div>
          <${Picker} kind="person" suggestions=${likelyPeople(p).map((x) => x.id)} exclude=${tags.map((tg) => tg.id)}
            onPick=${(pid) => { placeTag(pid, pick.x, pick.y); setPick(null); setTagging(null); }} />
          <button class="text-btn" style=${{ margin: '8px 4px 2px' }} onClick=${() => { setPick(null); setTagging(null); }}>${t('Cancel')}</button>
        </div>`}
      </div>
    </div>`}
    <div class="viewer__tools">
      <button class=${cx('btn btn--small', tagging && 'btn--brass')} onClick=${() => { setTagging(tagging ? null : true); setPick(null); setZoom(null); }}>
        <${Icon} name="tag" size=${15} />${tagging ? (tagging === true ? t('Click on a face…') : t('Click where {name} is…', { name: firstName(getPerson(tagging)) })) : t('Who is this?')}</button>
      ${tags.length > 0 && html`<button class="btn btn--small btn--ghost" aria-pressed=${showNames} onClick=${() => setShowNames(!showNames)}>${showNames ? t('Names on hover only') : t('Always show names')}</button>`}
      ${p.people.filter((tg) => tg.x == null).map((tg) => html`<button class="btn btn--small btn--ghost" key=${tg.id} onClick=${() => { setTagging(tg.id); setZoom(null); }}>${t('Place {name}', { name: firstName(getPerson(tg.id)) })}</button>`)}
      <span class="faint" style=${{ fontSize: '12px' }}>${zoom ? t('Click to zoom out') : t('Double-click to look closer')}</span>
    </div>
  </div>`;
}

function LabelPanel({ p }) {
  const d = db();
  const [detail, setDetail] = useState(null);
  const [title, setTitle] = useState(p.title);
  const [caption, setCaption] = useState(p.caption);
  const [more, setMore] = useState(false);
  useEffect(() => { api.get(`/api/photo/${p.id}`).then(setDetail).catch(() => {}); }, [p.id]);
  useEffect(() => { setTitle(p.title); setCaption(p.caption); }, [p.id]);
  const saveCaption = useMemo(() => debounce((v) => patchPhoto(p.id, { caption: v }), 900), [p.id]);
  useEffect(() => () => saveCaption.cancel(), [saveCaption]);
  const prov = provenance(p);
  const pl = p.placeId ? getPlace(p.placeId) : null;
  const ev = p.eventId ? getEvent(p.eventId) : null;
  const voices = d.recByPhoto.get(p.id) || [];
  const related = useMemo(() => {
    const out = [];
    if (ev) out.push([t('From the same event'), (d.byEvent.get(ev.id) || []).filter((x) => x.id !== p.id)]);
    else if (p.precision === 'day') out.push([t('The same day'), d.visible.filter((x) => x.id !== p.id && x.date === p.date)]);
    if (p.people.length) {
      const ids = new Set(p.people.map((tg) => tg.id));
      out.push([t('With the same people'), d.visible.filter((x) => x.id !== p.id && x.eventId !== p.eventId && x.people.filter((tg) => ids.has(tg.id)).length >= Math.min(2, ids.size))]);
    }
    if (pl) out.push([t('Also at {place}', { place: pl.name }), (d.byPlace.get(pl.id) || []).filter((x) => x.id !== p.id && x.eventId !== p.eventId)]);
    return out.filter(([, l]) => l.length).map(([label, l]) => [label, l.slice(0, 8)]);
  }, [d.rev, p.id]);

  return html`<aside class="viewer__label">
    <div class="plate">
      <div class="plate__acc"><span class="label">${accession(p)}</span><span class="spacer" />
        <button class="icon-btn" aria-pressed=${p.favorite} title=${p.favorite ? t('A favourite') : t('Mark as a favourite')} onClick=${() => patchPhoto(p.id, { favorite: !p.favorite })}><${Icon} name="star" fill=${p.favorite} /></button></div>
      <input class="input input--quiet input--display" value=${title} placeholder=${t('Give it a title…')} aria-label=${t('Title')}
        onInput=${(e) => setTitle(e.currentTarget.value)} onBlur=${() => title !== p.title && patchPhoto(p.id, { title })}
        onKeyDown=${(e) => e.key === 'Enter' && e.currentTarget.blur()} />

      <div class="vfield">
        <div class="vfield__label"><${Icon} name="calendar" size=${15} />${t('When')}</div>
        <${DateField} value=${p.dateSrc === 'family' ? p.date : null} placeholder=${p.date ? `${dateLine(p)} · ${t('type to correct')}` : t('e.g. 1962, c. 1960, summer 1975, the 1960s')}
          onSave=${(v) => patchPhoto(p.id, { date: v })} />
        <div class=${`provenance provenance--${prov.kind}`}><span class="provenance__dot" /><span>${p.date ? `${dateLine(p)} · ` : ''}${prov.text}</span>
          ${prov.kind === 'guess' && html`<button class="link" onClick=${() => patchPhoto(p.id, { date: p.date })}>${t('Confirm')}</button>`}</div>
      </div>

      <div class="vfield">
        <div class="vfield__label"><${Icon} name="people" size=${15} />${t('Who')}</div>
        <div class="plate__people">
          ${p.people.map((tg) => html`<${PersonChip} id=${tg.id} key=${tg.id} onRemove=${() => patchPhoto(p.id, {}, { removePeople: [tg.id] })} />`)}
          <${PickButton} kind="person" label=${p.people.length ? t('Someone else') : t('Name someone')} exclude=${p.people.map((tg) => tg.id)}
            suggestions=${likelyPeople(p).map((x) => x.id)} onPick=${(pid) => patchPhoto(p.id, {}, { addPeople: [pid] })} />
        </div>
      </div>

      <div class="row row--wrap" style=${{ gap: '28px' }}>
        <div class="vfield">
          <div class="vfield__label"><${Icon} name="pin" size=${15} />${t('Where')}</div>
          ${pl ? html`<span class="chip">${pl.name}<button class="chip__x" aria-label=${t('Remove place')} onClick=${() => patchPhoto(p.id, { placeId: null })}><${Icon} name="close" size=${14} /></button></span>`
            : html`<${PickButton} kind="place" label=${t('Add a place')} onPick=${(v) => patchPhoto(p.id, { placeId: v })} />`}
        </div>
        <div class="vfield">
          <div class="vfield__label"><${Icon} name="calendar" size=${15} />${t('Event')}</div>
          ${ev ? html`<span class="chip"><a href=${`/events/${ev.id}`}>${ev.title}</a><button class="chip__x" aria-label=${t('Remove from event')} onClick=${() => patchPhoto(p.id, { eventId: null })}><${Icon} name="close" size=${14} /></button></span>`
            : html`<${PickButton} kind="event" label=${t('Part of an event')} onPick=${(v) => patchPhoto(p.id, { eventId: v })} />`}
        </div>
      </div>

      <div class="vfield">
        <div class="vfield__label"><${Icon} name="book" size=${15} />${t('The story')}</div>
        <textarea class="textarea textarea--quiet textarea--story" rows="4" value=${caption} aria-label=${t('The story behind this photograph')}
          placeholder=${t('What is happening here? Who took it? What happened next?')}
          onInput=${(e) => { setCaption(e.currentTarget.value); saveCaption(e.currentTarget.value); }}
          onBlur=${() => saveCaption.flush(caption)} />
      </div>

      <div class="vfield">
        <div class="row"><div class="vfield__label"><${Icon} name="mic" size=${15} />${t('Voices')}</div><span class="spacer" />
          <${Recorder} meta=${{ photoId: p.id, eventId: p.eventId || '' }} label=${t('Record the story')} /></div>
        <${Voices} list=${voices} />
        ${!voices.length && html`<p class="faint" style=${{ margin: '4px 0 0', fontSize: '12.5px' }}>${t('Ask someone who was there and record their answer. Their voice will narrate this photograph in Stories.')}</p>`}
      </div>

      ${related.map(([label, l]) => html`<div class="vfield" key=${label}>
        <div class="vfield__label">${label}</div>
        <div class="related">${l.map((x) => html`<a href=${withQuery({ photo: x.id })} key=${x.id} onClick=${(e) => { e.preventDefault(); viewerList.value = null; go(withQuery({ photo: x.id }), { replace: true, transition: false }); }}>
          <${Photo} p=${x} style=${{ aspectRatio: String(x.ratio) }} /></a>`)}</div>
      </div>`)}

      <div class="vfield">
        <button class="text-btn" onClick=${() => setMore(!more)}>${more ? t('Hide the file details') : t('The file')}</button>
        ${more && detail && html`<dl class="details">
          ${detail.files.map((f) => html`<dt>${t('File')}</dt><dd>${f.rel}<span class="faint"> · ${f.source}</span></dd>`)}
          ${detail.files.length > 1 && html`<dt>${t('Copies')}</dt><dd>${t('{copies} on disk, shown once here', { copies: plural(detail.files.length, 'identical copy', 'identical copies') })}</dd>`}
          <dt>${t('Size')}</dt><dd>${detail.w} × ${detail.h} px · ${kb(detail.size)}</dd>
          ${detail.make && html`<dt>${detail.scan ? t('Scanner') : t('Camera')}</dt><dd>${[detail.make, detail.model].filter(Boolean).join(' ').replace(/^(\w+) \1/i, '$1')}</dd>`}
          ${detail.taken && html`<dt>${t('Camera time')}</dt><dd>${detail.taken.replace('T', ' ')}</dd>`}
          ${detail.lat != null && html`<dt>${t('Location')}</dt><dd>${detail.lat.toFixed(4)}, ${detail.lon.toFixed(4)}</dd>`}
          <dt>${t('Checksum')}</dt><dd class="faint">SHA-256 ${detail.sha.slice(0, 16)}…</dd>
        </dl>
        ${!boot.value.online && html`<button class="btn btn--small" onClick=${() => api.post(`/api/reveal/${p.id}`).catch((e) => toast(e.message, 'error'))}><${Icon} name="external" size=${14} />${t('Show in File Explorer')}</button>`}`}
      </div>
    </div>
  </aside>`;
}
