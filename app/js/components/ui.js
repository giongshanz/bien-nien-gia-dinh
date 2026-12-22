// Shared building blocks: photographs, portraits, chips, overlays, toasts, the darkroom badge.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, cx, route } from '../lib/core.js';
import { thumb, large, toasts, indexing, relationOf, firstName, db, person as getPerson } from '../lib/db.js';
import { t, lang } from '../lib/i18n.js';
import { Icon } from './icons.js';

/** A photograph that never pops in as an empty box: dominant colour first, then the image. */
export function Photo({ p, size = 's', class: cls = '', style = {}, develop = false, alt, vt, onClick, children, eager = false }) {
  const [ready, setReady] = useState(false);
  if (!p) return null;
  const note = p.missing ? t('Original missing') : p.unsupported ? t('{ext} preview not available yet', { ext: (p.name.split('.').pop() || '').toUpperCase() }) : null;
  const label = alt ?? (p.title || describe(p));
  // While the viewer shows this photograph, the viewer owns the shared-element name.
  const name = vt && route.value.query.photo !== p.id ? vt : undefined;
  return html`<div class=${cx('photo', p.missing && 'photo--missing', p.unsupported && 'photo--unsupported', cls)} data-note=${note}
      style=${{ background: p.color, viewTransitionName: name, ...style }} onClick=${onClick}>
    ${!p.unsupported && html`<img src=${size === 'l' ? large(p.id) : thumb(p.id)} alt=${label} loading=${eager ? 'eager' : 'lazy'} decoding="async" draggable="false"
      style=${facesFocus(p)} class=${cx(!ready && 'loading', ready && develop && 'develop')} onLoad=${() => setReady(true)} />`}
    ${children}
  </div>`;
}

/** When a photograph is cropped to fit (posters, covers), keep the tagged faces in view rather than
 *  the centre: a tall portrait in a wide poster shows the face, not the coat. No effect when the
 *  whole photograph is shown. */
function facesFocus(p) {
  const pts = p.people.filter((tg) => Number.isFinite(tg.x) && Number.isFinite(tg.y));
  if (!pts.length) return undefined;
  const avg = (k) => pts.reduce((s, tg) => s + tg[k], 0) / pts.length;
  const pct = (v) => `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
  return { objectPosition: `${pct(avg('x'))} ${pct(avg('y'))}` };
}

export function describe(p) {
  const d = db();
  const names = p.people.map((tg) => firstName(d.people.get(tg.id))).filter(Boolean);
  if (names.length) return t('Photograph of {names}', { names: names.join(', ') });
  return t('Photograph');
}

/** A face cropped from a photograph, using the person's portrait point. */
export function Portrait({ person, size = 64, round = false, class: cls = '', style = {} }) {
  if (!person) return null;
  const d = db();
  const pt = person.portrait;
  const ph = pt?.photoId ? d.byId.get(pt.photoId) : null;
  const dims = typeof size === 'number' ? { width: `${size}px`, height: `${round ? size : Math.round(size * 1.25)}px` } : {};
  if (!ph || ph.unsupported) {
    const initials = person.name.split(/\s+/).slice(-1)[0]?.[0] || '?';
    return html`<div class=${cx('portrait portrait--empty', round && 'portrait--round', cls)} style=${{ ...dims, fontSize: typeof size === 'number' ? `${size * 0.42}px` : undefined, ...style }}>${initials}</div>`;
  }
  const zoom = pt.zoom || 1.15;
  // The image is scaled relative to the frame's height, and shifted so the face lands on the frame's eye line.
  const portraitFrame = round ? 1 : 0.8;
  const h = Math.max(zoom, portraitFrame / ph.ratio) * 100;
  return html`<div class=${cx('portrait', round && 'portrait--round', cls)} style=${{ ...dims, background: ph.color, ...style }}>
    <img src=${thumb(ph.id)} alt=${person.name} loading="lazy" decoding="async" draggable="false"
      style=${{ height: `${h}%`, transform: `translate(${-(pt.x ?? 0.5) * 100}%, ${-(pt.y ?? 0.4) * 100}%)`, top: round ? '50%' : '42%' }} />
  </div>`;
}

export function PersonChip({ id, onRemove, href = true, sub }) {
  const p = getPerson(id);
  if (!p) return null;
  const body = html`<${Portrait} person=${p} size=${26} round /><span>${firstName(p)}</span>${sub && html`<span class="chip__count">${sub}</span>`}`;
  if (onRemove) {
    return html`<span class="chip chip--person">${body}<button class="chip__x" onClick=${onRemove} aria-label=${t('Remove {name}', { name: p.name })}><${Icon} name="close" size=${14} /></button></span>`;
  }
  return href ? html`<a class="chip chip--person" href=${`/people/${p.id}`}>${body}</a>` : html`<span class="chip chip--person">${body}</span>`;
}

export function relationText(id) {
  const r = relationOf(id);
  if (!r) return '';
  if (r.kind === 'self') return t('You');
  // In Vietnamese the kinship term is the relationship: "Bà nội", "Cậu", "Em họ".
  if (lang.value === 'vi') return r.vi ? r.vi[0].toUpperCase() + r.vi.slice(1) : t('A relative');
  const vi = db().settings.vietnameseKinship !== false && r.vi ? ` · ${r.vi}` : '';
  return `Your ${r.en}${vi}`;
}

// ---- overlays -------------------------------------------------------------------------------

export function Modal({ title, onClose, children, foot, wide = false, labelledBy }) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    const key = (e) => {
      if (e.key !== 'Escape') return;
      if (ref.current !== [...document.querySelectorAll('.modal')].pop()) return; // only the topmost dialog closes
      e.stopPropagation();
      onClose?.();
    };
    window.addEventListener('keydown', key, true);
    const first = ref.current?.querySelector('input, textarea, button, [tabindex]');
    first?.focus();
    return () => { window.removeEventListener('keydown', key, true); prev?.focus?.(); };
  }, []);
  return html`<div class="scrim" onClick=${onClose} />
    <div class=${cx('modal', wide && 'modal--wide')} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <div class="modal__head"><h2 class="modal__title">${title}</h2><span class="spacer" />
        <button class="icon-btn" onClick=${onClose} aria-label=${t('Close')}><${Icon} name="close" /></button></div>
      <div class="modal__body">${children}</div>
      ${foot && html`<div class="modal__foot">${foot}</div>`}
    </div>`;
}

/** Close a popover when clicking outside it or pressing Escape. */
export function useDismiss(ref, onClose, active = true) {
  useEffect(() => {
    if (!active) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    setTimeout(() => document.addEventListener('pointerdown', down), 0);
    window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); };
  }, [active]);
}

export function Toasts() {
  return html`<div class="toasts" role="status" aria-live="polite">
    ${toasts.value.map((tg) => html`<div key=${tg.id} class=${cx('toast', tg.kind === 'error' && 'toast--error')}>${tg.text}</div>`)}
  </div>`;
}

/** While photographs are being developed, a small safelight glows in the corner. */
export function Darkroom() {
  const s = indexing.value;
  if (!s?.running) return null;
  const pct = s.found ? Math.round((s.done / s.found) * 100) : 0;
  return html`<div class="darkroom" role="status">
    <span class="darkroom__light" />
    <span>${s.phase === 'walking' && !s.done ? t('Looking for photographs…') : t('Developing {done} of {found}', { done: s.done.toLocaleString(), found: s.found.toLocaleString() })}</span>
    <span class="darkroom__bar"><i style=${{ width: `${pct}%` }} /></span>
  </div>`;
}

export function Empty({ title, text, children }) {
  return html`<div class="empty"><h2 class="empty__title">${title}</h2>${text && html`<p class="empty__text">${text}</p>`}${children}</div>`;
}

export { plural } from '../lib/i18n.js';
