// Inputs for the family's knowledge: fuzzy dates, people / places / events, voices, folders.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx, api } from '../lib/core.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { db, create, firstName, lifeSpan, toast, uploadRecording, remove, person as getPerson } from '../lib/db.js';
import { t, fdate, precisionText, longDate } from '../lib/i18n.js';
import { Icon } from './icons.js';
import { Portrait, useDismiss, Modal } from './ui.js';

const fold = E.fold;

/**
 * A date field that understands how people talk about dates: "1962", "c. 1960", "the 1960s",
 * "summer 1975", "khoảng 1962". Shows its interpretation before saving.
 */
export function DateField({ value, onSave, placeholder, label, autoFocus = false }) {
  const [text, setText] = useState(value ? fdate(value) : '');
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(value ? fdate(value) : ''); }, [value, focused]);
  const parsed = text.trim() ? E.fromNatural(text) : '';
  const valid = parsed !== null;
  const commit = () => {
    if (!valid) return;
    if ((parsed || '') !== (value || '')) onSave(parsed || null);
  };
  return html`<label class="field">
    ${label && html`<span class="field__label">${label}</span>`}
    <input class="input" value=${text} placeholder=${placeholder || t('When? e.g. 1962, c. 1960, the 1960s')} autoFocus=${autoFocus}
      onFocus=${() => setFocused(true)}
      onInput=${(e) => setText(e.currentTarget.value)}
      onBlur=${() => { setFocused(false); commit(); }}
      onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.blur(); } if (e.key === 'Escape') { setText(value ? fdate(value) : ''); e.currentTarget.blur(); } }} />
    ${focused && text.trim() && html`<span class=${cx('field__hint', valid ? 'field__hint--ok' : 'field__hint--bad')}>
      ${valid ? (parsed ? `${fdate(parsed)} · ${precisionText(parsed)}` : t('No date')) : t('Not understood. Try “1962”, “c. 1960”, “the 1960s”, “summer 1975” or “1958–1962”.')}
    </span>`}
  </label>`;
}

/** Search-and-pick for people, places or events, with "create new" built in. */
export function Picker({ kind = 'person', onPick, exclude = [], placeholder, autoFocus = true, suggestions = [] }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const d = db();
  const items = useMemo(() => {
    const f = fold(q.trim());
    let list;
    if (kind === 'person') list = d.peopleList.map((p) => ({ id: p.id, name: p.name, sub: lifeSpan(p), alt: p.nickname, person: p }));
    else if (kind === 'place') list = d.placeList.map((p) => ({ id: p.id, name: p.name, sub: p.area && p.area !== p.name ? p.area : '' }));
    else list = d.eventList.map((e) => ({ id: e.id, name: e.title, sub: e.date ? fdate(e.date, { short: true }) : '' }));
    list = list.filter((x) => !exclude.includes(x.id));
    if (f) list = list.filter((x) => fold(`${x.name} ${x.alt || ''} ${x.sub}`).includes(f));
    else if (suggestions.length) {
      const sug = suggestions.filter((id) => !exclude.includes(id));
      list = [...sug.map((id) => list.find((x) => x.id === id)).filter(Boolean), ...list.filter((x) => !sug.includes(x.id))];
    }
    return list.slice(0, 60);
  }, [q, kind, d, exclude.join(',')]);
  const canCreate = q.trim().length > 1 && !items.some((x) => fold(x.name) === fold(q.trim()));
  const total = items.length + (canCreate ? 1 : 0);
  const choose = async (i) => {
    if (i < items.length) return onPick(items[i].id);
    const name = q.trim();
    const rec = kind === 'person' ? await create('people', { name })
      : kind === 'place' ? await create('places', { name })
        : await create('events', { title: name, kind: 'other' });
    toast(t('{name} added to the archive', { name }));
    onPick(rec.id);
  };
  const text = {
    person: [t('Find a person…'), t('Add “{name}” as a new person'), t('Type a name to find or add a person.')],
    place: [t('Find a place…'), t('Add “{name}” as a new place'), t('Type a name to find or add a place.')],
    event: [t('Find an event…'), t('Add “{name}” as a new event'), t('Type a name to find or add an event.')],
  }[kind];
  return html`<div class="stack" style=${{ gap: '8px' }}>
    <input class="input" value=${q} autoFocus=${autoFocus} placeholder=${placeholder || text[0]}
      onInput=${(e) => { setQ(e.currentTarget.value); setSel(0); }}
      onKeyDown=${(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(total - 1, s + 1)); }
        if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
        if (e.key === 'Enter' && total) { e.preventDefault(); choose(sel); }
      }} />
    <div class="menu" role="listbox">
      ${items.map((x, i) => html`<button key=${x.id} class="menu__item" role="option" aria-selected=${i === sel} onMouseEnter=${() => setSel(i)} onClick=${() => choose(i)}>
        ${x.person && html`<${Portrait} person=${x.person} size=${28} round />`}
        ${kind === 'place' && html`<${Icon} name="pin" size=${16} />`}${kind === 'event' && html`<${Icon} name="calendar" size=${16} />`}
        <span>${x.name}</span><span class="menu__sub">${x.sub}</span></button>`)}
      ${canCreate && html`<button class="menu__item" role="option" aria-selected=${sel === items.length} onMouseEnter=${() => setSel(items.length)} onClick=${() => choose(items.length)}>
        <${Icon} name="plus" size=${16} /><span>${text[1].replace('{name}', q.trim())}</span></button>`}
      ${!total && html`<div class="menu__empty">${text[2]}</div>`}
    </div>
  </div>`;
}

/** A button that opens a Picker in a popover. */
export function PickButton({ kind, onPick, exclude, label, icon = 'plus', class: cls = 'chip', suggestions, placement = 'below' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useDismiss(ref, () => setOpen(false), open);
  return html`<span style=${{ position: 'relative', display: 'inline-flex' }} ref=${ref}>
    <button class=${cls} onClick=${() => setOpen(!open)} aria-expanded=${open}><${Icon} name=${icon} size=${15} />${label}</button>
    ${open && html`<div class="popover" style=${placement === 'above' ? { bottom: '40px', left: 0 } : { top: '40px', left: 0 }}>
      <${Picker} kind=${kind} exclude=${exclude} suggestions=${suggestions} onPick=${(id) => { setOpen(false); onPick(id); }} /></div>`}
  </span>`;
}

// ---- voices ---------------------------------------------------------------------------------

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Record a voice: the red light means the microphone is on. */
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
          toast(t('The recording is kept in the archive'));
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
    return html`<button class=${cx('btn btn--record', large && 'btn--large')} onClick=${stop} aria-label=${t('Stop recording')}>
      <span class="rec-dot" style=${{ transform: `scale(${1 + level * 1.6})` }} /> <span class="num">${mmss(secs)}</span> · ${t('Stop')}</button>`;
  }
  return html`<button class=${cx('btn', large ? 'btn--large btn--record' : 'btn--ghost')} onClick=${start} disabled=${state === 'saving'}>
    <${Icon} name="mic" size=${large ? 20 : 16} />${state === 'saving' ? t('Saving…') : (label || t('Record a story'))}</button>`;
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
    a.play();
    audio.current = a;
    setPlaying(r.id);
    setPos(0);
  };
  return html`<div class="voices">
    ${list.map((r) => {
      const sp = r.speaker ? getPerson(r.speaker) : null;
      return html`<div class="voice" key=${r.id}>
        <button class="voice__play" onClick=${() => toggle(r)} aria-label=${playing === r.id ? t('Pause') : t('Play')}><${Icon} name=${playing === r.id ? 'pause' : 'play'} size=${16} fill /></button>
        <div class="voice__body">
          <div class="voice__title">${r.title || (sp ? t('{name} remembers', { name: firstName(sp) }) : t('A recorded memory'))}</div>
          <div class="voice__meta">${[sp && !r.title ? null : sp?.name, r.durationSec ? mmss(r.durationSec) : null, r.recordedAt && longDate(r.recordedAt)].filter(Boolean).join(' · ')}</div>
          ${playing === r.id && html`<div class="voice__bar"><i style=${{ width: `${pos * 100}%` }} /></div>`}
        </div>
        ${!compact && html`<button class="icon-btn" title=${t('Remove this recording (the audio file is kept in history)')} onClick=${() => { if (confirm(t('Remove this recording from the archive? The audio file is moved to the history folder, not destroyed.'))) remove('recordings', r.id); }}><${Icon} name="trash" size=${15} /></button>`}
      </div>`;
    })}
  </div>`;
}

// ---- folders --------------------------------------------------------------------------------

/** Browse this computer's folders (names only) to choose photo sources or an archive location. */
export function FolderPicker({ title, start, onPick, onClose, action, hint }) {
  const [state, setState] = useState(null);
  const [err, setErr] = useState('');
  const open = async (p) => {
    try {
      setErr('');
      setState(await api.get(`/api/fs${p ? `?path=${encodeURIComponent(p)}` : ''}`));
    } catch (e) { setErr(t(e.message)); }
  };
  useEffect(() => { open(start); }, []);
  const s = state;
  return html`<${Modal} title=${title || t('Choose a folder')} onClose=${onClose} wide
    foot=${html`<span class="faint" style=${{ fontSize: '12.5px' }}>${s?.path ? (s.isLibrary ? t('This folder is a Family Chronicles archive.') : s.images ? t('{n} photographs directly in this folder', { n: s.images }) : '') : hint || ''}</span>
      <span class="spacer" /><button class="btn" onClick=${onClose}>${t('Cancel')}</button>
      <button class="btn btn--primary" disabled=${!s?.path} onClick=${() => onPick(s.path, s)}>${action || t('Choose this folder')}</button>`}>
    <div class="folders">
      <div class="folders__places">
        <div class="label" style=${{ margin: '4px 8px 6px' }}>${t('Places')}</div>
        ${s?.places.map((p) => html`<button class="folders__entry" onClick=${() => open(p.path)}><${Icon} name="folder" size=${16} />${t(p.name)}</button>`)}
        <div class="label" style=${{ margin: '14px 8px 6px' }}>${t('Drives')}</div>
        ${s?.drives.map((p) => html`<button class="folders__entry" onClick=${() => open(p.path)}><${Icon} name="vault" size=${16} />${p.name}</button>`)}
      </div>
      <div class="folders__list">
        <div class="folders__crumb">${s?.path || t('Choose a place on the left')}</div>
        ${s?.parent && html`<button class="folders__entry" onClick=${() => open(s.parent)}><${Icon} name="up" size=${16} />${t('Up one level')}</button>`}
        ${s?.entries.map((e) => html`<button class="folders__entry" key=${e.path} onClick=${() => open(e.path)}><${Icon} name="folder" size=${16} />${e.name}</button>`)}
        ${s?.path && !s.entries.length && html`<div class="menu__empty" style=${{ padding: '12px' }}>${t('No folders inside.')}</div>`}
        ${err && html`<div class="field__hint field__hint--bad" style=${{ padding: '12px' }}>${err}</div>`}
      </div>
    </div>
  </${Modal}>`;
}
