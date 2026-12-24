// The story editor: choose photographs, write what is said about them, add cards with words, choose
// music. The scenes are on the left and the chosen one on the right; on a phone it opens in the list.
// A new story is only kept once something in it has been changed.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, api, cx, debounce, clamp, BASE } from '../lib/core.js';
import { db, create, update, remove, toast } from '../lib/db.js';
import { findPhotos } from '../lib/find.js';
import { framing, useSize, NARROW } from '../components/pieces.js';
import { Photo, Modal, plural } from '../components/ui.js';
import { Icon } from '../components/icons.js';
import { t, fdate, locale } from '../lib/i18n.js';
import { TitleCard, PhotoCard, stay } from './player.js';

const uid = () => `s${Math.random().toString(36).slice(2, 8)}`;

export function StoryEditor({ id }) {
  const d = db();
  const draft = useMemo(() => (id === 'new' ? { id: null, title: t('A new story'), subtitle: '', slides: [{ id: uid(), type: 'title', title: t('A new story'), subtitle: '' }] } : null), [id]);
  const story = draft || d.stories.find((s) => s.id === id);
  if (!story) return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('Story not found')}</h1><a class="btn btn--primary" href="/stories">${t('Back to Stories')}</a></div></div>`;
  return html`<${Editor} story=${story} key=${story.id || 'new'} />`;
}

/** Changes are gathered and saved together, a moment after typing stops. Returns save(patch) with
 *  save.flush(), which gives the id of the story; a new story gets one with its first change. */
function useSaving(story) {
  return useMemo(() => {
    let id = story.id;
    let pending = {};
    let busy = Promise.resolve();
    let gone = false;
    const write = (always) => {
      busy = busy.catch(() => {}).then(async () => {
        if (gone) return id;
        const patch = pending;
        pending = {};
        if (id && Object.keys(patch).length) await update('stories', id, patch);
        if (!id && (always || Object.keys(patch).length)) {
          const { title, subtitle, slides } = story;
          id = (await create('stories', { title, subtitle, slides, ...patch })).id;
          // the address follows quietly: going there would start the editor afresh
          if (/\/stories\/new$/.test(location.pathname)) history.replaceState(null, '', `${BASE}/stories/${id}/edit`);
        }
        return id;
      });
      return busy;
    };
    const later = debounce(write, 600);
    const save = (patch) => { Object.assign(pending, patch); later(); };
    save.flush = (always = false) => { later.cancel(); return write(always); };
    save.id = () => id;
    save.forget = (yes = true) => { later.cancel(); gone = yes; };
    return save;
  }, []);
}

/** A line of text that grows with its words instead of cutting them off. */
function Line({ value, onInput, label, placeholder, class: cls }) {
  const ref = useRef(null);
  const grow = () => { const el = ref.current; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  useLayoutEffect(grow, [value]);
  useEffect(() => {
    document.fonts?.ready.then(() => ref.current && grow());
    window.addEventListener('resize', grow);
    return () => window.removeEventListener('resize', grow);
  }, []);
  return html`<textarea class=${cx('textarea', cls)} rows="1" ref=${ref} value=${value} aria-label=${label} placeholder=${placeholder}
    onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} onInput=${(e) => onInput(e.currentTarget.value.replace(/\s*\n\s*/g, ' '))} />`;
}

function Editor({ story }) {
  const d = db();
  const page = useRef(null);
  const size = useSize(page);
  const [slides, setSlides] = useState(story.slides || []);
  const [title, setTitle] = useState(story.title || '');
  const [subtitle, setSubtitle] = useState(story.subtitle || '');
  const [tune, setTune] = useState(story.music || '');
  const [sel, setSel] = useState(() => (window.innerWidth < NARROW ? null : story.slides?.[0]?.id || null)); // on a phone the whole list first
  const [adding, setAdding] = useState(false);
  const [music, setMusic] = useState([]);
  const save = useSaving(story);
  useEffect(() => () => { save.flush().catch(() => {}); }, []);
  useEffect(() => { api.get('/api/music').then(setMusic).catch(() => {}); }, []);

  const setAll = (next, more = {}) => { setSlides(next); save({ slides: next, cover: next.find((s) => s.photoId)?.photoId || null, ...more }); };
  const rename = (text) => {
    const first = slides[0];
    setTitle(text);
    // the opening card carries the name of the story until somebody writes something else on it
    if (first?.type === 'title' && first.title === title) setAll(slides.map((s) => (s === first ? { ...s, title: text } : s)), { title: text });
    else save({ title: text });
  };
  const move = (sid, by) => {
    const i = slides.findIndex((s) => s.id === sid);
    const j = i + by;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[i], next[j]] = [next[j], next[i]];
    setAll(next);
  };
  const drop = (sid) => {
    const i = slides.findIndex((s) => s.id === sid);
    const next = slides.filter((s) => s.id !== sid);
    setAll(next);
    setSel(next[Math.min(i, next.length - 1)]?.id || null);
  };
  const addCard = () => { const s = { id: uid(), type: 'title', title: '', subtitle: '' }; setAll([...slides, s]); setSel(s.id); };
  const patchSlide = (sid, patch) => setAll(slides.map((s) => (s.id === sid ? { ...s, ...patch } : s)));
  const upload = async (file) => {
    try {
      const res = await api.upload(`/api/music?name=${encodeURIComponent(file.name)}`, file, file.type || 'application/octet-stream');
      setMusic([...new Set([...music, res.file])]);
      setTune(res.file);
      save({ music: res.file });
      toast(t('The music is in the story'));
    } catch (e) { toast(e.message, 'error'); }
  };
  const watch = async () => { const sid = await save.flush(true); go(`/stories/${sid}`); };
  const discard = async () => {
    if (save.id() && !confirm(t('Delete this story? The photographs are not affected.'))) return;
    save.forget();
    try {
      if (save.id()) await remove('stories', save.id());
      go('/stories');
    } catch { save.forget(false); } // remove() has said what went wrong
  };

  const narrow = (size?.w || 1200) < 900;
  const at = slides.findIndex((s) => s.id === sel);
  const card = slides.slice(0, Math.max(0, at)).filter((s) => s.type === 'title').length; // its turn among the colours
  const panel = at >= 0 && html`<${SceneEditor} key=${sel} s=${slides[at]} n=${at + 1} card=${card} last=${at === slides.length - 1}
    onChange=${(patch) => patchSlide(sel, patch)} onMove=${(by) => move(sel, by)} onDrop=${() => drop(sel)} />`;
  const photos = slides.filter((s) => s.type === 'photo').length;

  return html`<div class="page editor" ref=${page}>
    <div class="editor__head">
      <a class="btn btn--ghost editor__back" href="/stories"><${Icon} name="chevronLeft" />${t('Stories')}</a>
      <div class="editor__names">
        <${Line} class="editor__title" value=${title} label=${t('Story title')} placeholder=${t('Story title')} onInput=${rename} />
        <${Line} class="editor__subtitle" value=${subtitle} label=${t('A line beneath the title')} placeholder=${t('A line beneath the title')} onInput=${(v) => { setSubtitle(v); save({ subtitle: v }); }} />
      </div>
      <div class="editor__acts">
        ${photos ? html`<button class="btn btn--primary btn--large" onClick=${watch}><${Icon} name="play" fill />${t('Watch')}</button>`
          : html`<button class="btn btn--primary btn--large" onClick=${() => setAdding(true)}><${Icon} name="plus" />${t('Add photographs')}</button>`}
        ${save.id() && html`<button class="btn btn--large btn--ghost" onClick=${discard}><${Icon} name="trash" />${t('Delete')}</button>`}
      </div>
    </div>
    <div class=${cx('editor__grid', narrow && 'editor__grid--one')}>
      <div>
        <p class="label">${photos ? `${plural(slides.length, 'scene')}, ${plural(photos, 'photograph')}` : t('Begin by choosing a few photographs.')}</p>
        <ol class="scenes">
          ${slides.map((s, n) => {
            const p = s.photoId ? d.byId.get(s.photoId) : null;
            const open = sel === s.id;
            return html`<li class=${cx('scene', open && 'scene--on')} key=${s.id}>
              <button class="scene__pick" aria-expanded=${open} onClick=${(e) => { const row = e.currentTarget; setSel(narrow && open ? null : s.id); if (narrow && !open) setTimeout(() => row.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); }}>
                <span class="scene__n num">${n + 1}</span>
                ${p ? html`<${Photo} p=${p} class="scene__thumb" alt="" style=${{ '--at': framing(p, 400, 300).position }} />` : html`<span class="scene__thumb scene__thumb--words" aria-hidden="true">Aa</span>`}
                <span class="scene__text">${s.type === 'title' ? (s.title || s.body || s.subtitle || t('Card with words')) : (s.caption || p?.title || (p?.date ? fdate(p.date) : t('Photograph')))}</span>
              </button>
              ${narrow && open && panel}
            </li>`;
          })}
        </ol>
        <div class="editor__add">
          ${photos > 0 && html`<button class="btn" onClick=${() => setAdding(true)}><${Icon} name="plus" />${t('Add photographs')}</button>`}
          <button class="btn" onClick=${addCard}><${Icon} name="plus" />${t('Card with words')}</button>
        </div>
        <div class="field editor__music">
          <span class="field__label">${t('Music')}</span>
          <select class="select" aria-label=${t('Music')} value=${tune} onChange=${(e) => { setTune(e.currentTarget.value); save({ music: e.currentTarget.value || null }); }}>
            <option value="">${t('No music, only the voices')}</option>
            ${[...new Set([...music, tune])].filter(Boolean).map((m) => html`<option value=${m} key=${m}>${m}</option>`)}
          </select>
          <label class="btn"><${Icon} name="plus" />${t('Add a music file')}<input type="file" class="sr" accept="audio/*" onChange=${(e) => e.currentTarget.files[0] && upload(e.currentTarget.files[0])} /></label>
          <span class="field__hint">${t('The music grows softer while somebody is telling the story of a photograph.')}</span>
        </div>
        <p class="faint">${t('Every change is kept at once.')}</p>
      </div>
      ${!narrow && html`<div class="editor__side">${panel || html`<p class="muted">${t('Choose a scene to edit it.')}</p>`}</div>`}
    </div>
    ${adding && html`<${AddPhotos} exclude=${slides.map((s) => s.photoId).filter(Boolean)} onClose=${() => setAdding(false)}
      onAdd=${(ids) => { const add = ids.map((pid) => ({ id: uid(), type: 'photo', photoId: pid, caption: '' })); setAll([...slides, ...add]); setAdding(false); if (!narrow) setSel(add[0].id); }} />`}
  </div>`;
}

/** The chosen scene, as it will look, and what can be changed about it. */
function SceneEditor({ s, n, card, last, onChange, onMove, onDrop }) {
  const d = db();
  const look = useRef(null);
  const size = useSize(look);
  const p = s.type === 'photo' ? d.byId.get(s.photoId) : null;
  const rec = p ? (d.recByPhoto.get(p.id) || [])[0] : null;
  const secs = s.duration || Math.round(stay({ ...s, duration: 0 }) / 500) / 2;
  const wait = (by) => onChange({ duration: clamp(Math.round((secs + by) * 2) / 2, 3, 60) });
  return html`<div class="scene-edit on-card">
    <div class="scene-edit__head"><h2 class="title">${t('Scene {n}', { n })}</h2><span class="spacer" />
      <button class="icon-btn" onClick=${() => onMove(-1)} disabled=${n === 1} aria-label=${t('Move up')} title=${t('Move up')}><${Icon} name="up" /></button>
      <button class="icon-btn" onClick=${() => onMove(1)} disabled=${last} aria-label=${t('Move down')} title=${t('Move down')}><${Icon} name="down" /></button>
      <button class="icon-btn" onClick=${onDrop} aria-label=${t('Remove scene')} title=${t('Remove scene')}><${Icon} name="trash" /></button></div>
    <div class="scene-edit__look" ref=${look}>
      ${size && (s.type === 'title' ? html`<${TitleCard} s=${s} W=${size.w} H=${size.h} n=${card} />` : p ? html`<${PhotoCard} s=${s} p=${p} W=${size.w} H=${size.h} />` : html`<p class="scene-edit__gone">${t('Original missing')}</p>`)}
    </div>
    ${s.type === 'title' ? html`
      <label class="field"><span class="field__label">${t('In large letters')}</span><input class="input" value=${s.title || ''} onInput=${(e) => onChange({ title: e.currentTarget.value })} /></label>
      <label class="field"><span class="field__label">${t('When or where')}</span><input class="input" value=${s.subtitle || ''} onInput=${(e) => onChange({ subtitle: e.currentTarget.value })} /></label>
      <label class="field"><span class="field__label">${t('A longer text (optional)')}</span><textarea class="textarea" rows="3" value=${s.body || ''} onInput=${(e) => onChange({ body: e.currentTarget.value })} /></label>` : html`
      <label class="field"><span class="field__label">${t('Words under the photograph')}</span><textarea class="textarea scene-edit__words" rows="2" value=${s.caption || ''} placeholder=${p?.title || t('What do you want to say about it?')} onInput=${(e) => onChange({ caption: e.currentTarget.value })} /></label>
      <div class="field" role="group" aria-label=${t('How long it stays')}><span class="field__label">${t('How long it stays')}</span>
        <div class="stepper"><button class="btn" onClick=${() => wait(-1)} disabled=${secs <= 3} aria-label=${t('Shorter')}>−</button>
          <span class="stepper__n num" role="status">${t('{n} seconds', { n: secs.toLocaleString(locale()) })}</span>
          <button class="btn" onClick=${() => wait(1)} disabled=${secs >= 60} aria-label=${t('Longer')}>+</button></div>
        ${rec && html`<span class="field__hint field__hint--ok">${t('Somebody tells the story of this photograph ({n} s). The scene lasts as long as their voice.', { n: rec.durationSec || '?' })}</span>`}</div>`}
  </div>`;
}

function AddPhotos({ onAdd, onClose, exclude }) {
  const d = db();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState([]);
  const list = useMemo(() => {
    return findPhotos(q, d.visible).filter((p) => !exclude.includes(p.id) && !p.missing && !p.unsupported).slice(0, 240);
  }, [q, d.rev]);
  const toggle = (id) => setPicked((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  return html`<${Modal} title=${t('Add photographs')} onClose=${onClose} wide
      foot=${html`<span class="pick__sum">${picked.length ? t('{photos}, in the order you chose them', { photos: plural(picked.length, 'photograph') }) : t('Tap the photographs you want.')}</span><span class="spacer" />
        <button class="btn" onClick=${onClose}>${t('Cancel')}</button><button class="btn btn--primary" disabled=${!picked.length} onClick=${() => onAdd(picked)}>${t('Add')} ${picked.length || ''}</button>`}>
    <input class="input" value=${q} placeholder=${t('Search names, years, places…')} aria-label=${t('Search')} onInput=${(e) => setQ(e.currentTarget.value)} />
    <div class="pick">
      ${list.map((p) => {
        const at = picked.indexOf(p.id);
        return html`<button key=${p.id} class=${cx('pick__item', at >= 0 && 'is-picked')} aria-pressed=${at >= 0} onClick=${() => toggle(p.id)}>
          <${Photo} p=${p} style=${{ '--at': framing(p, 300, 300).position }} />${at >= 0 && html`<span class="pick__n num">${at + 1}</span>`}
        </button>`;
      })}
      ${!list.length && html`<p class="muted">${t('Nothing found for “{q}”.', { q })}</p>`}
    </div>
  </${Modal}>`;
}
