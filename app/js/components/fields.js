// Inputs for what the family knows: fuzzy dates, people / places / events, voices, folders.
// Their look is in styles/person.css.

import { render } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx, api, clamp } from '../lib/core.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { db, create, firstName, lifeSpan, toast, uploadRecording, remove, person as getPerson } from '../lib/db.js';
import { t, fdate, precisionText, longDate } from '../lib/i18n.js';
import { Icon } from './icons.js';
import { Portrait, Modal } from './ui.js';
import { NARROW } from './pieces.js';

const fold = E.fold;

/**
 * A date field that understands how people talk about dates: "1962", "c. 1960", "the 1960s",
 * "summer 1975", "khoảng 1962". Shows its interpretation before saving.
 * It saves when somebody leaves it; Escape puts the old date back. With `onChange` it saves nothing by
 * itself: it tells a dialog what it reads, and the dialog has a button for that (Enter does the same).
 */
export function DateField({ value, onSave, onChange, placeholder, label, autoFocus = false }) {
  const [text, setText] = useState(value ? fdate(value) : '');
  const [focused, setFocused] = useState(false);
  const back = useRef(false); // Escape was pressed: nothing is kept
  useEffect(() => { if (!focused && !onChange) setText(value ? fdate(value) : ''); }, [value, focused]);
  const read = (s) => (s.trim() ? E.fromNatural(s) : ''); // null: not understood
  const parsed = read(text);
  const valid = parsed !== null;
  const leave = () => {
    setFocused(false);
    if (!onChange && !back.current && valid && (parsed || '') !== (value || '')) onSave(parsed || null);
    back.current = false;
  };
  const key = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!valid) return; // the line below says why
      if (!onChange) e.currentTarget.blur(); else if (parsed) onSave(parsed);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      back.current = true;
      e.currentTarget.blur();
    }
  };
  return html`<label class="field">
    ${label && html`<span class="field__label">${label}</span>`}
    <input class="input" value=${text} placeholder=${placeholder || t('When? e.g. 1962, c. 1960, the 1960s')} autoFocus=${autoFocus}
      onFocus=${() => setFocused(true)}
      onInput=${(e) => { setText(e.currentTarget.value); onChange?.(read(e.currentTarget.value) || null); }}
      onBlur=${leave} onKeyDown=${key} />
    ${(focused || onChange) && text.trim() && html`<span class=${cx('field__hint', valid ? 'field__hint--ok' : 'field__hint--bad')}>
      ${valid ? (parsed ? `${fdate(parsed)} (${precisionText(parsed).toLowerCase()})` : t('No date')) : t('Not understood. Try “1962”, “c. 1960”, “the 1960s”, “summer 1975” or “1958–1962”.')}
    </span>`}
  </label>`;
}

/** Search-and-pick for people, places or events, with "create new" built in. */
export function Picker({ kind = 'person', onPick, exclude = [], placeholder, autoFocus = true, suggestions = [] }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef();
  const menu = useRef();
  const d = db();
  // on a phone the keyboard would hide the list before anybody has seen it
  useEffect(() => { if (autoFocus && matchMedia('(hover: hover)').matches) input.current?.focus({ preventScroll: true }); }, []);
  const items = useMemo(() => {
    const f = fold(q.trim());
    let list;
    if (kind === 'person') list = d.peopleList.map((p) => ({ id: p.id, name: p.name, sub: p.born && !p.died ? t('born {year}', { year: fdate(p.born, { short: true }) }) : lifeSpan(p), alt: p.nickname, person: p }));
    else if (kind === 'place') list = d.placeList.map((p) => ({ id: p.id, name: p.name, sub: p.area && p.area !== p.name ? p.area : '' }));
    else list = d.eventList.map((e) => ({ id: e.id, name: e.title, sub: e.date ? fdate(e.date, { short: true }) : '' }));
    list = list.filter((x) => !exclude.includes(x.id));
    if (f) list = list.filter((x) => fold(`${x.name} ${x.alt || ''} ${x.sub}`).includes(f));
    else if (suggestions.length) {
      const sug = suggestions.filter((id) => !exclude.includes(id));
      list = [...sug.map((id) => list.find((x) => x.id === id)).filter(Boolean), ...list.filter((x) => !sug.includes(x.id))];
    }
    return list.slice(0, 60);
  }, [q, kind, d.rev, exclude.join(',')]);
  const canCreate = q.trim().length > 1 && !items.some((x) => fold(x.name) === fold(q.trim()));
  const total = items.length + (canCreate ? 1 : 0);
  const move = (to) => {
    const i = clamp(to, 0, Math.max(0, total - 1));
    setSel(i);
    menu.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  };
  const choose = async (i) => {
    if (i < items.length) return onPick(items[i].id);
    const name = q.trim();
    const made = kind === 'person' ? create('people', { name }) : kind === 'place' ? create('places', { name }) : create('events', { title: name, kind: 'other' });
    const rec = await made.catch(() => null); // it has already said why
    if (!rec) return undefined;
    toast(t('{name} is added', { name }));
    return onPick(rec.id);
  };
  const name = q.trim();
  const text = {
    person: [t('Find a person…'), t('Add “{name}” as a new person', { name }), t('Type a name to find or add a person.')],
    place: [t('Find a place…'), t('Add “{name}” as a new place', { name }), t('Type a name to find or add a place.')],
    event: [t('Find an event…'), t('Add “{name}” as a new event', { name }), t('Type a name to find or add an event.')],
  }[kind];
  return html`<div class="picker">
    <input class="input" ref=${input} value=${q} placeholder=${placeholder || text[0]} aria-label=${placeholder || text[0]}
      onInput=${(e) => { setQ(e.currentTarget.value); setSel(0); if (menu.current) menu.current.scrollTop = 0; }}
      onKeyDown=${(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); move(sel + 1); }
        if (e.key === 'ArrowUp') { e.preventDefault(); move(sel - 1); }
        if (e.key === 'Enter' && total) { e.preventDefault(); choose(sel); }
      }} />
    <div class="menu" role="listbox" ref=${menu}>
      ${items.map((x, i) => html`<button type="button" key=${x.id} class="menu__item" role="option" aria-selected=${i === sel} onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => choose(i)}>
        ${x.person && html`<${Portrait} person=${x.person} size=${32} round />`}
        ${kind === 'place' && html`<${Icon} name="pin" />`}${kind === 'event' && html`<${Icon} name="calendar" />`}
        <span>${x.name}${x.sub && html`<small>${x.sub}</small>`}</span></button>`)}
      ${canCreate && html`<button type="button" class="menu__item" role="option" aria-selected=${sel === items.length} onMouseMove=${() => sel !== items.length && setSel(items.length)} onClick=${() => choose(items.length)}>
        <${Icon} name="plus" /><span>${text[1]}</span></button>`}
      ${!total && html`<div class="menu__empty">${text[2]}</div>`}
    </div>
  </div>`;
}

/**
 * Something that opens next to a button (`at`, a ref): above everything else, inside the window and
 * never cut off, also when the button is in a dialog or near the bottom of the page. With `sheet`
 * it lies at the top of a phone instead, where the keyboard does not cover it.
 */
export function Floating({ at, onClose, above = false, end = false, sheet = false, class: cls, children }) {
  const host = useRef(null);
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const flat = sheet && window.innerWidth <= NARROW;
  const place = () => {
    const el = box.current;
    if (!el || !at.current) return;
    const tall = window.visualViewport?.height || window.innerHeight;
    if (flat) { el.style.maxHeight = `${Math.min(460, tall - 20)}px`; return; }
    const r = at.current.getBoundingClientRect();
    const wide = document.documentElement.clientWidth;
    const [over, under] = [r.top - 20, window.innerHeight - r.bottom - 20];
    const need = Math.min(el.scrollHeight, 420);
    const up = above ? over >= need || over > under : under < need && over > under;
    Object.assign(el.style, {
      left: `${clamp(end ? r.right - el.offsetWidth : r.left, 12, Math.max(12, wide - el.offsetWidth - 12))}px`,
      top: up ? 'auto' : `${r.bottom + 8}px`,
      bottom: up ? `${window.innerHeight - r.top + 8}px` : 'auto',
      maxHeight: `${Math.max(140, up ? over : under)}px`,
    });
  };
  useLayoutEffect(() => {
    const el = document.createElement('div');
    host.current = el;
    document.body.append(el);
    const away = (e) => { if (!flat && !el.contains(e.target) && !at.current?.contains(e.target)) close.current(); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close.current(); at.current?.focus?.(); } };
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      render(null, el);
      el.remove();
    };
  }, []);
  // the empty .modal tells a dialog underneath that it is not the topmost one, so Escape closes only this
  useLayoutEffect(() => {
    render(html`${flat && html`<div class="scrim floating__shade" onClick=${() => close.current()} />`}
      <div class=${cx('popover floating', flat && 'floating--sheet', cls)} ref=${box}>${children}</div><i class="modal" hidden />`, host.current);
    place();
  });
  return null;
}

/** A button that opens a Picker. */
export function PickButton({ kind, onPick, exclude, label, icon = 'plus', class: cls = 'chip', suggestions, placement = 'below' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  return html`<button type="button" class=${cls} ref=${ref} onClick=${() => setOpen(!open)} aria-expanded=${open}><${Icon} name=${icon} />${label}</button>
    ${open && html`<${Floating} at=${ref} above=${placement === 'above'} sheet onClose=${() => setOpen(false)}>
      <${Picker} kind=${kind} exclude=${exclude} suggestions=${suggestions} onPick=${(id) => { setOpen(false); onPick(id); }} />
    </${Floating}>`}`;
}

// ---- voices ---------------------------------------------------------------------------------

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Record a voice: while the light beats, the microphone is on. */
export function Recorder({ meta, label, large = false, onSaved }) {
  const [state, setState] = useState('idle');
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef(null);
  useEffect(() => () => rec.current?.cleanup?.(), []);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find((tg) => MediaRecorder.isTypeSupported(tg)) || '';
      const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 96000 } : undefined);
      const chunks = [];
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const began = Date.now();
      let raf;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(peak / 128);
        setSecs((Date.now() - began) / 1000);
        raf = requestAnimationFrame(tick);
      };
      tick();
      const cleanup = () => { cancelAnimationFrame(raf); stream.getTracks().forEach((tg) => tg.stop()); ctx.close().catch(() => {}); };
      mr.onstop = async () => {
        cleanup();
        const duration = (Date.now() - began) / 1000;
        if (duration < 1) { setState('idle'); return; }
        setState('saving');
        try {
          const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          const saved = await uploadRecording(blob, { ...meta, duration: Math.round(duration) });
          toast(t('The recording is saved'));
          onSaved?.(saved);
        } catch (e) {
          toast(`${t('Could not save the recording:')} ${t(e.message)}`, 'error');
        }
        setState('idle');
        setSecs(0);
      };
      rec.current = { mr, cleanup };
      mr.start(1000);
      setState('recording');
    } catch (e) {
      toast(e.name === 'NotAllowedError' ? t('The microphone is not allowed. Allow it in the browser to record.') : t('No microphone was found.'), 'error');
      setState('idle');
    }
  };
  const stop = () => rec.current?.mr?.state === 'recording' && rec.current.mr.stop();

  if (state === 'recording') {
    return html`<button type="button" class=${cx('btn btn--record recorder', large && 'btn--large')} onClick=${stop} aria-label=${t('Stop recording')}>
      <span class="recorder__light"><i style=${{ transform: `scale(${1 + level * 1.5})` }} /></span><span class="num">${mmss(secs)}</span><span>${t('Stop and save')}</span></button>`;
  }
  return html`<button type="button" class=${cx('btn recorder', large && 'btn--large btn--record')} onClick=${start} disabled=${state === 'saving'}>
    <${Icon} name="mic" /><span>${state === 'saving' ? t('Saving…') : (label || t('Record a story'))}</span></button>`;
}

/** The recordings attached to something, each playable. */
export function Voices({ list, compact = false }) {
  const [playing, setPlaying] = useState(null);
  const [pos, setPos] = useState(0);
  const audio = useRef(null);
  useEffect(() => () => audio.current?.pause(), []);
  if (!list.length) return null;
  const toggle = (r) => {
    if (playing === r.id) { audio.current.pause(); setPlaying(null); return; }
    audio.current?.pause();
    const a = new Audio(`/bien-nien-gia-dinh/media/recordings/${encodeURIComponent(r.file)}`);
    a.ontimeupdate = () => setPos(a.duration ? a.currentTime / a.duration : 0);
    a.onended = () => { setPlaying(null); setPos(0); };
    a.play().catch(() => setPlaying((id) => (id === r.id ? null : id))); // the sound file is gone, or another one was started
    audio.current = a;
    setPlaying(r.id);
    setPos(0);
  };
  return html`<div class="said">
    ${list.map((r) => {
      const sp = r.speaker ? getPerson(r.speaker) : null;
      return html`<div class="said__one" key=${r.id}>
        <button type="button" class="said__play" onClick=${() => toggle(r)} aria-label=${playing === r.id ? t('Pause') : t('Play')}><${Icon} name=${playing === r.id ? 'pause' : 'play'} fill /></button>
        <div class="said__body">
          <div class="said__title">${r.title || (sp ? t('{name} remembers', { name: firstName(sp) }) : t('A memory, told aloud'))}</div>
          <div class="said__meta">${[r.title && sp ? t('told by {name}', { name: firstName(sp) }) : null, r.durationSec ? mmss(r.durationSec) : null, r.recordedAt && longDate(r.recordedAt)].filter(Boolean).map((text, i, all) => html`<span key=${i}>${text}${i < all.length - 1 ? ',' : ''}</span> `)}</div>
          ${playing === r.id && html`<div class="said__bar"><i style=${{ width: `${pos * 100}%` }} /></div>`}
        </div>
        ${!compact && html`<button type="button" class="icon-btn" aria-label=${t('Remove this recording')} title=${t('Remove this recording')} onClick=${() => { if (confirm(t('Remove this recording from the page? The sound file is put aside, not destroyed.'))) remove('recordings', r.id).catch(() => {}); }}><${Icon} name="trash" /></button>`}
      </div>`;
    })}
  </div>`;
}

// ---- folders --------------------------------------------------------------------------------

/** Browse this computer's folders (names only): where the photographs are, where a copy should go. */
export function FolderPicker({ title, start, onPick, onClose, action, hint }) {
  const [state, setState] = useState(null);
  const [err, setErr] = useState('');
  const list = useRef();
  const open = async (p) => {
    try {
      setErr('');
      setState(await api.get(`/api/fs${p ? `?path=${encodeURIComponent(p)}` : ''}`));
      if (list.current) list.current.scrollTop = 0;
    } catch (e) { setErr(t(e.message)); }
  };
  useEffect(() => { open(start); }, []);
  const s = state;
  const about = !s?.path ? hint : s.isLibrary ? t("A family's names and stories are already kept in this folder.") : s.images ? t('{n} photographs directly in this folder', { n: s.images }) : '';
  return html`<${Modal} title=${title || t('Choose a folder')} onClose=${onClose} wide
    foot=${html`${about && html`<span class="folders__about">${about}</span>`}<span class="spacer" />
      <button type="button" class="btn" onClick=${onClose}>${t('Cancel')}</button>
      <button type="button" class="btn btn--primary" disabled=${!s?.path} onClick=${() => onPick(s.path, s)}>${action || t('Choose this folder')}</button>`}>
    <div class="folders">
      <div class="folders__places">
        ${s?.places.map((p) => html`<button type="button" class="folders__entry" key=${p.path} onClick=${() => open(p.path)}><${Icon} name="folder" />${t(p.name)}</button>`)}
        ${s?.drives.map((p) => html`<button type="button" class="folders__entry" key=${p.path} onClick=${() => open(p.path)}><${Icon} name="vault" />${t('Drive {name}', { name: p.name })}</button>`)}
      </div>
      <div class="folders__list" ref=${list}>
        ${s?.path ? html`<div class="folders__crumb">${s.path}</div>` : html`<p class="folders__start">${t('Open a folder to see what is inside.')}</p>`}
        ${s?.parent && html`<button type="button" class="folders__entry" onClick=${() => open(s.parent)}><${Icon} name="up" />${t('Up one level')}</button>`}
        ${s?.entries.map((e) => html`<button type="button" class="folders__entry" key=${e.path} onClick=${() => open(e.path)}><${Icon} name="folder" />${e.name}</button>`)}
        ${s?.path && !s.entries.length && html`<p class="folders__start">${t('No folders inside.')}</p>`}
        ${err && html`<p class="folders__start field__hint--bad">${err}</p>`}
      </div>
    </div>
  </${Modal}>`;
}
