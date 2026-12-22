// The story editor: choose photographs, write captions, add title cards, choose a soundtrack.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, api, cx, debounce } from '../lib/core.js';
import { db, create, update, remove, toast } from '../lib/db.js';
import { storyById } from '../lib/curate.js';
import { search } from '../lib/find.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, Modal, plural } from '../components/ui.js';
import { Icon } from '../components/icons.js';
import { t, fdate } from '../lib/i18n.js';

const uid = () => `s${Math.random().toString(36).slice(2, 8)}`;

export function StoryEditor({ id }) {
  const d = db();
  const creating = useRef(false);
  useEffect(() => {
    if (id !== 'new' || creating.current) return;
    creating.current = true;
    create('stories', { title: t('A new story'), subtitle: '', slides: [{ id: uid(), type: 'title', title: t('A new story'), subtitle: '' }] })
      .then((s) => go(`/stories/${s.id}/edit`, { replace: true, transition: false }));
  }, [id]);
  if (id === 'new') return html`<div class="page"><p class="faint">${t('Preparing a new story…')}</p></div>`;
  const story = d.stories.find((s) => s.id === id);
  if (!story) return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('Story not found')}</h1><a class="btn" href="/stories">${t('Back to Stories')}</a></div></div>`;
  return html`<${Editor} story=${story} key=${story.id} />`;
}

function Editor({ story }) {
  const d = db();
  const [slides, setSlides] = useState(story.slides || []);
  const [title, setTitle] = useState(story.title || '');
  const [subtitle, setSubtitle] = useState(story.subtitle || '');
  const [sel, setSel] = useState(story.slides?.[0]?.id || null);
  const [adding, setAdding] = useState(false);
  const [music, setMusic] = useState([]);
  // Changes to different fields are gathered and saved together, a moment after typing stops.
  const pending = useRef({});
  const save = useMemo(() => {
    const run = debounce(() => {
      const patch = pending.current;
      pending.current = {};
      if (Object.keys(patch).length) update('stories', story.id, patch);
    }, 600);
    const fn = (patch) => { Object.assign(pending.current, patch); run(); };
    fn.flush = () => run.flush();
    return fn;
  }, [story.id]);
  useEffect(() => () => save.flush(), []);
  useEffect(() => { api.get('/api/music').then(setMusic).catch(() => {}); }, []);
  const setAll = (next) => { setSlides(next); save({ slides: next, cover: next.find((s) => s.photoId)?.photoId || null }); };
  const current = slides.find((s) => s.id === sel);
  const move = (sid, dir) => {
    const i = slides.findIndex((s) => s.id === sid);
    const j = i + dir;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setAll(next);
  };
  const patchSlide = (sid, patch) => setAll(slides.map((s) => (s.id === sid ? { ...s, ...patch } : s)));
  const upload = async (file) => {
    try {
      const res = await api.upload(`/api/music?name=${encodeURIComponent(file.name)}`, file, file.type || 'application/octet-stream');
      setMusic([...new Set([...music, res.file])]);
      save({ music: res.file });
      toast('Soundtrack added to the archive');
    } catch (e) { toast(e.message, 'error'); }
  };
  const photoCount = slides.filter((s) => s.type === 'photo').length;

  return html`<div class="page editor">
    <div class="page__head">
      <div style=${{ flex: 1, minWidth: 0 }}>
        <div class="label page__kicker">${t('Story editor')}</div>
        <input class="input input--quiet editor__title" value=${title} aria-label=${t('Story title')} onInput=${(e) => { setTitle(e.currentTarget.value); save({ title: e.currentTarget.value }); }} />
        <input class="input input--quiet editor__subtitle" value=${subtitle} placeholder=${t('A line beneath the title')} aria-label=${t('Subtitle')} onInput=${(e) => { setSubtitle(e.currentTarget.value); save({ subtitle: e.currentTarget.value }); }} />
      </div>
      <div class="row">
        <button class="btn btn--ghost" onClick=${async () => { if (confirm(t('Delete this story? The photographs are not affected.'))) { await remove('stories', story.id); go('/stories'); } }}><${Icon} name="trash" size=${15} />${t('Delete')}</button>
        <a class="btn btn--primary" href=${`/stories/${story.id}`} onClick=${() => save.flush()}><${Icon} name="play" size=${15} fill />${t('Play')}</a>
      </div>
    </div>
    <div class="editor__grid">
      <div class="editor__list">
        <div class="row" style=${{ marginBottom: '12px' }}>
          <span class="label">${plural(slides.length, 'scene')} · ${plural(photoCount, 'photograph')}</span><span class="spacer" />
        </div>
        ${slides.map((s, n) => {
          const p = s.photoId ? d.byId.get(s.photoId) : null;
          return html`<div class=${cx('scene', sel === s.id && 'scene--sel')} key=${s.id} onClick=${() => setSel(s.id)}>
            <span class="scene__n num">${n + 1}</span>
            ${p ? html`<${Photo} p=${p} class="scene__thumb" />` : html`<span class="scene__thumb scene__thumb--title">Aa</span>`}
            <span class="scene__text">${s.type === 'title' ? (s.title || s.body || t('Title card')) : (s.caption || p?.title || (p?.date ? fdate(p.date) : t('Photograph')))}</span>
            <span class="scene__tools">
              <button class="icon-btn" onClick=${(e) => { e.stopPropagation(); move(s.id, -1); }} aria-label=${t('Move up')} disabled=${n === 0}><${Icon} name="up" size=${15} /></button>
              <button class="icon-btn" onClick=${(e) => { e.stopPropagation(); move(s.id, 1); }} aria-label=${t('Move down')} disabled=${n === slides.length - 1}><${Icon} name="down" size=${15} /></button>
              <button class="icon-btn" onClick=${(e) => { e.stopPropagation(); setAll(slides.filter((x) => x.id !== s.id)); }} aria-label=${t('Remove scene')}><${Icon} name="close" size=${15} /></button>
            </span>
          </div>`;
        })}
        <div class="row row--wrap" style=${{ marginTop: '14px' }}>
          <button class="btn" onClick=${() => setAdding(true)}><${Icon} name="plus" size=${15} />${t('Add photographs')}</button>
          <button class="btn btn--ghost" onClick=${() => { const s = { id: uid(), type: 'title', title: t('Title'), subtitle: '' }; setAll([...slides, s]); setSel(s.id); }}><${Icon} name="plus" size=${15} />${t('Title card')}</button>
        </div>
        <div class="field" style=${{ marginTop: '32px' }}>
          <span class="field__label">${t('Soundtrack')}</span>
          <select class="select" value=${story.music || ''} onChange=${(e) => save({ music: e.currentTarget.value || null })}>
            <option value="">${t('Silence (voices only)')}</option>
            ${music.map((m) => html`<option value=${m}>${m}</option>`)}
          </select>
          <label class="btn btn--small btn--ghost" style=${{ alignSelf: 'flex-start' }}><${Icon} name="plus" size=${14} />${t('Add a music file')}
            <input type="file" accept="audio/*" hidden onChange=${(e) => e.currentTarget.files[0] && upload(e.currentTarget.files[0])} /></label>
          <span class="field__hint">${t("Music is copied into the archive's music folder. When a photograph has a recorded voice, the music softens while it plays.")}</span>
        </div>
      </div>
      <div class="editor__preview">
        ${current ? html`<${ScenePreview} s=${current} onChange=${(patch) => patchSlide(current.id, patch)} />` : html`<p class="faint">${t('Choose a scene to edit it.')}</p>`}
      </div>
    </div>
    ${adding && html`<${AddPhotos} exclude=${slides.map((s) => s.photoId).filter(Boolean)} onClose=${() => setAdding(false)}
      onAdd=${(ids) => { const add = ids.map((pid) => ({ id: uid(), type: 'photo', photoId: pid, caption: '' })); setAll([...slides, ...add]); setAdding(false); if (add[0]) setSel(add[0].id); }} />`}
  </div>`;
}

function ScenePreview({ s, onChange }) {
  const d = db();
  if (s.type === 'title') {
    return html`<div class="stack" style=${{ gap: '16px' }}>
      <div class="scene-card scene-card--title">
        ${s.title && html`<div class="slide__title" style=${{ fontSize: '54px' }}>${s.title}</div>`}
        ${s.subtitle && html`<div class="slide__subtitle">${s.subtitle}</div>`}
        ${s.body && html`<p class="slide__body" style=${{ fontSize: '19px' }}>${s.body}</p>`}
      </div>
      <label class="field"><span class="field__label">${t('Title')}</span><input class="input" value=${s.title || ''} onInput=${(e) => onChange({ title: e.currentTarget.value })} /></label>
      <label class="field"><span class="field__label">${t('Subtitle')}</span><input class="input" value=${s.subtitle || ''} onInput=${(e) => onChange({ subtitle: e.currentTarget.value })} /></label>
      <label class="field"><span class="field__label">${t('A longer text (optional)')}</span><textarea class="textarea" rows="3" value=${s.body || ''} onInput=${(e) => onChange({ body: e.currentTarget.value })} /></label>
    </div>`;
  }
  const p = d.byId.get(s.photoId);
  const rec = p ? (d.recByPhoto.get(p.id) || [])[0] : null;
  return html`<div class="stack" style=${{ gap: '16px' }}>
    <div class="scene-card">${p && html`<${Photo} p=${p} size="l" style=${{ aspectRatio: String(p.ratio), width: '100%' }} />`}
      ${s.caption && html`<div class="slide__caption" style=${{ position: 'static', margin: '12px 0 0', fontSize: '22px' }}>${s.caption}</div>`}</div>
    <label class="field"><span class="field__label">${t('Caption')}</span><input class="input" value=${s.caption || ''} placeholder=${p?.title || t('A line shown beneath the photograph')} onInput=${(e) => onChange({ caption: e.currentTarget.value })} /></label>
    <label class="field"><span class="field__label">${t('Seconds on screen')}</span>
      <input class="input" type="number" min="3" max="30" step="0.5" value=${s.duration || 6.5} onInput=${(e) => onChange({ duration: Number(e.currentTarget.value) || 6.5 })} style=${{ width: '120px' }} />
      ${rec && html`<span class="field__hint field__hint--ok">${t('This photograph has a recorded voice ({n} s). It will play, and the scene will last as long as it does.', { n: rec.durationSec || '?' })}</span>`}</label>
  </div>`;
}

function AddPhotos({ onAdd, onClose, exclude }) {
  const d = db();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);
  const list = useMemo(() => {
    let base = d.visible;
    if (q.trim()) {
      search(q); // builds the search index if needed
      const text = new Map(d.search.photos.map((x) => [x.p.id, x.text]));
      const tokens = E.fold(q).split(/\s+/).filter(Boolean);
      base = base.filter((p) => tokens.every((tg) => (text.get(p.id) || '').includes(tg)));
    }
    return base.filter((p) => !exclude.includes(p.id) && !p.missing && !p.unsupported).slice(0, 240);
  }, [q, d.rev]);
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return html`<${Modal} title=${t('Add photographs')} onClose=${onClose} wide
      foot=${html`<span class="faint">${picked.length ? t('{photos}, in the order you chose them', { photos: plural(picked.length, 'photograph') }) : t('Click photographs to choose them')}</span><span class="spacer" />
        <button class="btn" onClick=${onClose}>${t('Cancel')}</button><button class="btn btn--primary" disabled=${!picked.length} onClick=${() => onAdd(picked)}>${t('Add')} ${picked.length || ''}</button>`}>
    <input class="input" value=${q} placeholder=${t('Search names, years, places…')} onInput=${(e) => setQ(e.currentTarget.value)} autoFocus />
    <div class="pick-grid">
      ${list.map((p) => html`<button key=${p.id} class=${cx('pick-grid__item', picked.includes(p.id) && 'is-picked')} onClick=${() => toggle(p.id)}>
        <${Photo} p=${p} style=${{ aspectRatio: String(p.ratio) }} />
        ${picked.includes(p.id) && html`<span class="pick-grid__n">${picked.indexOf(p.id) + 1}</span>`}
      </button>`)}
    </div>
  </${Modal}>`;
}
