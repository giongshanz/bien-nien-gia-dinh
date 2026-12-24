// The player: a story, the size of the window. Every photograph is shown whole, with its words below
// it; cards with words are pieces in warm colours that come together; and where somebody has told the
// story of a photograph, their voice is heard. The story editor draws its scenes with the same parts.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, go, cx, clamp } from '../lib/core.js';
import { db, large, create, toast, firstName, person } from '../lib/db.js';
import { storyById } from '../lib/curate.js';
import { t } from '../lib/i18n.js';
import { fit, widthOf, labelWidth } from '../lib/fit.js';
import { Pieces, cell, keepClear, useSize, NARROW } from '../components/pieces.js';
import { Icon } from '../components/icons.js';
import { Duo, Lines, cutting, knobOf, faceOf, titled, spaced } from './stories.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const voiceOf = (s) => (db().recByPhoto.get(s.photoId) || [])[0] || null;
const count = (text) => String(text || '').trim().split(/\s+/).filter(Boolean).length;

/** How long a scene stays, in milliseconds: as long as its voice, or long enough to look and to read. */
export function stay(s) {
  const read = (text) => 1800 + count(text) * 300;
  if (s.type === 'title') return Math.max(s.body ? 7000 : 4800, read(`${s.title || ''} ${s.subtitle || ''} ${s.body || ''}`));
  const look = s.duration ? s.duration * 1000 : Math.max(6500, read(s.caption));
  const secs = voiceOf(s)?.durationSec;
  return Math.max(look, secs ? secs * 1000 + 1800 : 0);
}

// ---- words ------------------------------------------------------------------------------------

/** Ordinary letters as large as the room allows, wrapped by the page. */
function flow(text, w, h, max, min) {
  const rows = (size) => Math.ceil((labelWidth(text, size) * 1.07) / w);
  let size = max;
  while (size > min && rows(size) * size * 1.42 > h) size--;
  return { size, text, h: Math.min(h, Math.ceil(rows(size) * size * 1.42)) };
}

/** A line or two in plump letters; a longer text reads better in ordinary ones. */
function setText(text, w, h, { max, min, lines }) {
  if (count(text) <= 14) {
    const f = spaced((leading) => fit(text, w, h, { max, min, lines, leading }), 1.14);
    if (Math.max(...f.rows.map(widthOf)) * f.size <= w + 1) return { ...f, h: Math.ceil(f.rows.length * f.size * f.lead) };
  }
  return flow(text, w, h, Math.round(max * 0.62), Math.min(min, 17));
}

const Text = ({ set, class: cls }) => (set.rows
  ? html`<p class=${cx('big', cls)} style=${{ fontSize: `${set.size}px`, lineHeight: set.lead }}><${Lines} rows=${set.rows} /></p>`
  : html`<p class=${cx('longer', cls)} style=${{ fontSize: `${set.size}px`, maxHeight: `${set.h}px` }}>${set.text}</p>`);

/** Dates and places in plump letters: "Huế, 1935 – nay" is two short lines, not a broken long one. */
const pile = (text, w, h, max) => spaced((leading) => {
  let parts = text.split(/\s*[,·]\s+/);
  if (parts.length === 1 && count(text) > 6) parts = text.split(/(?<= –) /);
  if (parts.length > 1 && parts.length <= 3 && parts.every((x) => count(x) <= 6)) {
    const size = Math.floor(Math.min(max, h / (parts.length * leading), ...parts.map((x) => w / widthOf(x))));
    if (size >= 14) return { size, rows: parts };
  }
  return fit(text, w, h, { max, min: 18, lines: 3, leading });
}, 1.12);

/** "1935 –" is somebody still with us. */
const untilNow = (text = '') => text.replace(/^(.*\S)\s*–\s*$/, (_, year) => t('{year} to today', { year }));

// ---- the two kinds of scenes ------------------------------------------------------------------

const PAIRS = [['stories', 'journey'], ['people', 'archive'], ['journey', 'home'], ['home', 'stories']];

/** A card with words: what it is about on one piece; when and where on a second one that fits into it. */
export function TitleCard({ s, W, H, n = 0 }) {
  const [one, two] = PAIRS[n % PAIRS.length].map((c) => `var(--c-${c})`);
  const small = Math.min(W, H) < 430;
  const tall = W < H * 1.1;
  const [gap, r, corner] = [small ? 5 : 7, clamp(Math.min(W, H) / 20, 11, 28), small ? 20 : 30];
  const pad = clamp(W * 0.06, 18, 84);
  const when = untilNow(s.subtitle);
  const side = !!(s.title || s.body) && !!(s.kicker || when);
  const cut = tall ? Math.round(H * 0.62) : Math.round(W * 0.63);
  const a = cell(!side ? [0, 0, W, H] : tall ? [0, 0, W, cut] : [0, 0, cut, H], W, H, { gap, bleed: 0 });
  const w = a.w - 2 * pad;
  const room = a.h - 2 * Math.min(pad, 40);
  const title = s.title || (side || s.body ? '' : when || s.kicker || '');
  const head = title && titled(title, w, room * (s.body ? 0.4 : 1), { max: clamp(Math.min(H * 0.32, W * 0.27), 34, 190), min: 24, lines: 3 });
  const body = s.body && flow(s.body, Math.min(w, 940), room - (head ? head.rows.length * head.size * head.lead + 22 : 0), clamp(W * 0.028, 23, 36), 15);
  const items = [{ key: 'one', ...a, color: one, out: 2, children: html`<span class="card" style=${{ padding: `0 ${pad}px` }}>
    ${head && html`<h2 class="big" style=${{ fontSize: `${head.size}px`, lineHeight: head.lead }}><${Lines} rows=${head.rows} /></h2>`}
    ${body && html`<p class="longer" style=${{ fontSize: `${body.size}px`, maxHeight: `${body.h}px`, maxWidth: '940px' }}>${s.body}</p>`}
  </span>` }];
  if (side) {
    const b = cell(tall ? [0, cut, W, H] : [cut, 0, W, H], W, H, { gap, bleed: 0 });
    const knob = knobOf(r) + 12;
    const at = tall ? { t: knob, r: pad, b: 14, l: pad } : { t: 24, r: Math.max(20, pad * 0.5), b: 24, l: knob + 8 };
    const wide = b.w - at.l - at.r;
    const label = s.kicker ? clamp(Math.floor(wide / 9), 17, 25) : 0;
    const set = when && pile(when, wide, b.h - at.t - at.b - (label ? label * 1.8 : 0), clamp(H * 0.13, 24, 74));
    const h = (set ? set.rows.length * set.size * set.lead : 0) + (label ? label * 1.8 : 0);
    const top = at.t + (b.h - at.t - at.b - h) / 2;
    const long = set ? Math.max(...set.rows.map(widthOf)) * set.size : wide * 0.6;
    items.push({ key: 'two', ...b, color: two, out: 1, faces: keepClear([at.l, top, at.l + Math.min(wide, Math.max(long, label * 5)), top + h], b.w, b.h),
      children: html`<span class="card" style=${{ padding: `${at.t}px ${at.r}px ${at.b}px ${at.l}px` }}>
        ${s.kicker && html`<span class="card__kind" style=${{ fontSize: `${label}px` }}>${s.kicker}</span>`}
        ${set && html`<p class="big" style=${{ fontSize: `${set.size}px`, lineHeight: set.lead }}><${Lines} rows=${set.rows} /></p>`}
      </span>` });
  }
  return html`<${Pieces} items=${items} gap=${gap} r=${r} corner=${corner} class=${cx('cards', tall && 'cards--tall')} style=${{ width: `${W}px`, height: `${H}px` }} />`;
}

/** Where people are in the picture: it grows from there. */
function heart(s, p) {
  const faces = p.people.filter((tg) => tg.x != null);
  const one = faces.filter((tg) => tg.id === s.focus);
  const list = one.length ? one : faces;
  if (!list.length) return '50% 45%';
  const mid = (k) => `${Math.round((list.reduce((sum, tg) => sum + tg[k], 0) / list.length) * 100)}%`;
  return `${mid('x')} ${mid('y')}`;
}

/** A photograph, whole and as large as it can be, with its words below it (beside it in a low window).
 *  While it is shown it comes a little closer; nothing of it is ever cut off. */
export function PhotoCard({ s, p, W, H, words = true, active = false, paused = false }) {
  const frame = useRef(null);
  const anim = useRef(null);
  const phone = W < 560;
  const text = words ? (s.caption || '').trim() : '';
  const rec = words ? voiceOf(s) : null;
  const who = rec?.speaker ? person(rec.speaker) : null;
  const beside = H < 330 && W > 520 && !!(text || rec);
  const wide = beside ? Math.round(W * 0.36) : Math.min(W, 1100);
  const says = rec ? 32 : 0;
  const set = text ? setText(text, wide, (beside ? H : H * 0.32) - says, { max: phone || beside ? 27 : 40, min: phone || beside ? 19 : 23, lines: beside ? 5 : phone ? 3 : 2 }) : null;
  const tall = (set?.h || 0) + says;
  const gap = tall ? (phone ? 16 : 22) : 0;
  const h = Math.min(beside ? H : H - tall - gap, (beside ? W - wide - 28 : W) / p.ratio);
  const w = h * p.ratio;
  const left = beside ? (W - w - 28 - wide) / 2 : (W - w) / 2;
  const top = beside ? (H - h) / 2 : (H - h - gap - tall) / 2;
  useEffect(() => {
    if (!active || !frame.current || reduce()) return undefined;
    anim.current = frame.current.animate([{ transform: 'scale(0.95)' }, { transform: 'scale(1)' }], { duration: stay(s) + 1200, easing: 'cubic-bezier(0.3, 0.3, 0.4, 1)', fill: 'both' });
    return () => { anim.current?.cancel(); anim.current = null; };
  }, [active]);
  useEffect(() => { if (paused) anim.current?.pause(); else if (anim.current?.playState === 'paused') anim.current.play(); }, [paused, active]);
  const px = (v) => `${Math.round(v * 10) / 10}px`;
  return html`<div class="film-shot" ref=${frame} style=${{ left: px(left), top: px(top), width: px(w), height: px(h), background: p.color, transformOrigin: heart(s, p) }}>
      ${!p.unsupported && html`<img src=${large(p.id)} alt=${s.caption || p.title || ''} draggable=${false} />`}</div>
    ${tall > 0 && html`<div class=${cx('says', beside && 'says--beside')} style=${beside ? { left: px(left + w + 28), width: px(wide), top: 0, height: px(H) } : { left: px((W - wide) / 2), width: px(wide), top: px(top + h + gap) }}>
      ${rec && html`<span class="says__who"><${Icon} name="mic" />${who ? t('{name} remembers', { name: firstName(who) }) : t('A memory, told aloud')}</span>`}
      ${set && html`<${Text} set=${set} />`}
    </div>`}`;
}

// ---- the end ----------------------------------------------------------------------------------

function Ending({ story, W, H, onAgain, onMine }) {
  const p = faceOf(story, W > H);
  const stack = W < NARROW || W < H;
  const own = story.kind === 'custom';
  const low = H < 420;
  const btn = low ? 'btn' : 'btn btn--large';
  const buttons = html`<button class=${`${btn} btn--primary`} onClick=${onAgain}><${Icon} name="play" fill />${t('Watch again')}</button>
    <a class=${btn} href="/stories">${t('More stories')}</a>
    <span class="ending__own">${own ? html`<a class=${`${btn} btn--ghost`} href=${`/stories/${story.id}/edit`}>${t('Edit this story')}</a>`
      : html`<button class=${`${btn} btn--ghost`} onClick=${onMine}>${t('Make it my own')}</button>`}</span>`;
  const knob = p ? knobOf(cutting(W).r) : 0;
  const pad = stack ? { t: knob + 14, r: 22, b: 20, l: 22 } : { t: 30, r: 36, b: 30, l: knob + 30 };
  const under = stack ? 3 * 58 + 2 * 8 + 18 : 2 * 58 + 10 + 28; // the buttons, and the space above them
  const cut = !p ? 0 : stack ? Math.round(Math.max(H * 0.3, Math.min(W / Math.min(p.ratio, 1.5), H - pad.t - pad.b - under - 28 - 76))) : Math.round(clamp(H * p.ratio, W * 0.42, W * 0.56));
  const [w, h] = stack ? [W, H - cut] : [W - cut, H];
  const title = titled(story.title, w - pad.l - pad.r, Math.max(30, h - pad.t - pad.b - under - 28), { max: stack ? 44 : low ? 40 : 92, min: 20, lines: 3 });
  const words = html`<span class=${cx('ending', stack && 'ending--tall')} style=${{ padding: `${pad.t}px ${pad.r}px ${pad.b}px ${pad.l}px` }}>
    <span class="ending__kind">${t('The end')}</span>
    <h2 class="big" style=${{ fontSize: `${title.size}px`, lineHeight: title.lead }}><${Lines} rows=${title.rows} /></h2>
    <span class="ending__acts">${buttons}</span>
  </span>`;
  if (!p) return html`<${Pieces} items=${[{ key: 'words', x: 0, y: 0, w: W, h: H, color: 'var(--c-journey)', children: words }]} corner=${26} style=${{ height: `${H}px` }} />`;
  return html`<${Duo} p=${p} W=${W} H=${H} cut=${cut} stack=${stack} color="var(--c-journey)" clear=${[[pad.l, pad.t, w - pad.r, h - pad.b]]}>${words}</${Duo}>`;
}

// ---- the player -------------------------------------------------------------------------------

/** How far the story is, one rounded part for every scene. Press or drag anywhere on it. */
function Track({ slides, i, playing, onGo }) {
  const ref = useRef(null);
  const held = useRef(false);
  const n = slides.length;
  const pick = (e) => {
    const b = ref.current.getBoundingClientRect();
    onGo(clamp(Math.floor(((e.clientX - b.left) / b.width) * n), 0, n - 1));
  };
  const at = clamp(i, 0, n - 1);
  return html`<div class="track" ref=${ref} style=${{ '--space': `${n > 36 ? 2 : 4}px` }} role="slider" tabIndex="0" aria-label=${t('Scenes')}
      aria-valuemin="1" aria-valuemax=${n} aria-valuenow=${at + 1} aria-valuetext=${t('Scene {n}', { n: `${at + 1} / ${n}` })}
      onPointerDown=${(e) => { held.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); pick(e); }}
      onPointerMove=${(e) => held.current && pick(e)} onPointerUp=${() => { held.current = false; }} onPointerCancel=${() => { held.current = false; }}>
    ${slides.map((s, k) => html`<i key=${k} class=${cx(k < i && 'is-done')}>${k === i && html`<b key=${`now${i}`} style=${{ animationDuration: `${stay(s)}ms`, animationPlayState: playing ? 'running' : 'paused' }} />`}</i>`)}
  </div>`;
}

const LOUD = 0.45; // music by itself
const SOFT = 0.12; // music while somebody speaks

export function Player({ id }) {
  const d = db();
  const story = storyById(decodeURIComponent(id));
  const stage = useRef(null);
  const size = useSize(stage);
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [words, setWords] = useState(true);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const voice = useRef(null);
  const music = useRef(null);
  const left = useRef(0);
  const swipe = useRef(null);
  const slides = story ? story.slides.filter((s) => s.type === 'title' || d.byId.get(s.photoId)) : [];
  const n = slides.length;
  const ended = !!story && i >= n;
  const now = slides[i];

  const exit = () => { history.length > 1 ? history.back() : go('/stories'); };
  const step = (by) => setI((v) => clamp(v + by, 0, n));
  const again = () => { setI(0); setPlaying(true); };
  const toggle = () => { if (ended) again(); else setPlaying((v) => !v); };

  // a new scene: how long it stays, and whose voice belongs to it
  useEffect(() => {
    if (!story) return undefined;
    if (i < 0) { const tm = setTimeout(() => setI(0), 400); return () => clearTimeout(tm); }
    voice.current?.pause();
    voice.current = null;
    if (music.current) music.current.volume = LOUD;
    if (!now) { setPlaying(false); return undefined; }
    left.current = stay(now);
    const rec = now.type === 'photo' ? voiceOf(now) : null;
    if (rec) {
      const a = new Audio(`/bien-nien-gia-dinh/media/recordings/${encodeURIComponent(rec.file)}`);
      a.muted = muted;
      if (music.current) music.current.volume = SOFT;
      a.onended = () => { if (music.current) music.current.volume = LOUD; };
      voice.current = a;
    }
    return undefined;
  }, [i]);

  // the clock: runs while the story plays, and remembers how much of the scene is left when it stops
  useEffect(() => {
    if (!now) return undefined;
    if (!playing) { voice.current?.pause(); music.current?.pause(); return undefined; }
    const began = Date.now();
    const next = setTimeout(() => setI((v) => v + 1), left.current);
    const a = voice.current;
    const speak = a && !a.ended ? setTimeout(() => a.play().catch(() => {}), a.currentTime ? 0 : 900) : 0;
    music.current?.play().catch(() => {});
    return () => {
      clearTimeout(next);
      clearTimeout(speak);
      left.current = Math.max(800, left.current - (Date.now() - began));
    };
  }, [i, playing]);

  useEffect(() => {
    if (story?.music) {
      const m = new Audio(`/bien-nien-gia-dinh/media/music/${encodeURIComponent(story.music)}`);
      m.loop = true;
      m.volume = LOUD;
      music.current = m;
    }
    return () => { music.current?.pause(); voice.current?.pause(); };
  }, []);
  useEffect(() => {
    if (voice.current) voice.current.muted = muted;
    if (music.current) music.current.muted = muted;
  }, [muted]);

  // the screen of a phone stays on while a story plays
  useEffect(() => {
    if (!now || !playing || !navigator.wakeLock) return undefined;
    let lock = null;
    let over = false;
    navigator.wakeLock.request('screen').then((l) => { if (over) l.release(); else lock = l; }, () => {});
    return () => { over = true; lock?.release(); };
  }, [playing, !!now]);

  useEffect(() => {
    let tm;
    const mouse = matchMedia('(hover: hover)').matches; // under a finger the buttons stay where they are
    const wake = () => { setIdle(false); clearTimeout(tm); if (mouse) tm = setTimeout(() => setIdle(true), 2600); };
    const key = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      wake();
      const k = e.key.toLowerCase();
      if (k === 'escape') exit();
      if (k === ' ' && !e.target.closest?.('button:focus-visible, a:focus-visible')) { e.preventDefault(); toggle(); }
      if (k === 'arrowright') step(1);
      if (k === 'arrowleft') step(-1);
      if (k === 'c') setWords((v) => !v);
      if (k === 'm') setMuted((v) => !v);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(tm); window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', key); };
  }, [n, ended]);

  if (!story) return html`<div class="player"><div class="player__lost on-plum"><h1 class="title">${t('This story no longer exists')}</h1><a class="btn btn--primary btn--large" href="/stories">${t('Back to Stories')}</a></div></div>`;

  const makeMine = async () => {
    const copy = await create('stories', { title: story.title, subtitle: (story.subtitle || '').replaceAll(' · ', ', '), slides: story.slides.map((s, k) => ({ ...s, id: `s${k}` })), cover: story.cover });
    toast(t('This copy is yours: change it as you like'));
    go(`/stories/${copy.id}/edit`);
  };
  const touch = {
    onTouchStart: (e) => { swipe.current = [e.touches[0].clientX, e.touches[0].clientY]; },
    onTouchEnd: (e) => {
      const [x, y] = swipe.current || [0, 0];
      const by = e.changedTouches[0].clientX - x;
      if (swipe.current && Math.abs(by) > 50 && Math.abs(by) > 1.4 * Math.abs(e.changedTouches[0].clientY - y)) { if (e.cancelable) e.preventDefault(); step(by < 0 ? 1 : -1); }
      swipe.current = null;
    },
  };
  let card = 0;
  const cards = slides.map((s) => (s.type === 'title' ? card++ : 0)); // the colours of the cards take turns

  return html`<div class=${cx('player', idle && playing && !ended && 'player--idle', ended && 'player--ended')}>
    <div class="player__top on-plum">
      <span class="player__name">${story.title}</span>
      ${!ended && (story.kind === 'custom' ? html`<a class="btn btn--ghost player__mine" href=${`/stories/${story.id}/edit`}><${Icon} name="edit" />${t('Edit')}</a>`
        : html`<button class="btn btn--ghost player__mine" onClick=${makeMine}><${Icon} name="edit" />${t('Make it my own')}</button>`)}
      <button class="icon-btn" onClick=${exit} aria-label=${t('Close the story')} title=${`${t('Close the story')} (Esc)`}><${Icon} name="close" /></button>
    </div>
    <div class="player__stage" ref=${stage} onClick=${() => !ended && toggle()} ...${touch}>
      ${size && slides.map((s, k) => {
        if (Math.abs(k - i) > 1) return null; // the scenes before and after are ready, the others are not made
        const p = s.type === 'photo' ? d.byId.get(s.photoId) : null;
        return html`<div class=${cx('slide', k === i && 'is-active')} key=${s.id || k} aria-hidden=${k !== i}>
          ${p ? html`<${PhotoCard} s=${s} p=${p} W=${size.w} H=${size.h} words=${words} active=${k === i} paused=${!playing} />` : html`<${TitleCard} s=${s} W=${size.w} H=${size.h} n=${cards[k]} />`}
        </div>`;
      })}
      ${size && ended && html`<div class="slide slide--end is-active"><${Ending} story=${story} W=${size.w} H=${size.h} onAgain=${again} onMine=${makeMine} /></div>`}
    </div>
    ${!ended && html`<div class="player__bar on-plum">
      <${Track} slides=${slides} i=${i} playing=${playing} onGo=${setI} />
      <button class="icon-btn player__words" aria-pressed=${words} onClick=${() => setWords(!words)} aria-label=${t('Words under the photographs')} title=${`${t('Words under the photographs')} (C)`}><${Icon} name="captions" /></button>
      <button class="icon-btn player__prev" onClick=${() => step(-1)} aria-label=${t('Previous')} title=${`${t('Previous')} ( ← )`}><${Icon} name="chevronLeft" /></button>
      <button class="icon-btn player__play" onClick=${toggle} aria-label=${playing ? t('Pause') : t('Play')}><${Icon} name=${playing ? 'pause' : 'play'} fill /></button>
      <button class="icon-btn player__next" onClick=${() => step(1)} aria-label=${t('Next')} title=${`${t('Next')} ( → )`}><${Icon} name="chevronRight" /></button>
      <button class="icon-btn player__sound" aria-pressed=${!muted} onClick=${() => setMuted(!muted)} aria-label=${t('Sound')} title=${`${t('Sound')} (M)`}><${Icon} name=${muted ? 'mute' : 'volume'} /></button>
    </div>`}
  </div>`;
}
