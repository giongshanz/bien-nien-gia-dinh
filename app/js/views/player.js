// The player: a story, full screen. Slow camera movement guided by where people are tagged,
// typographic title cards, captions, and the family's recorded voices as narration.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, go, cx } from '../lib/core.js';
import { db, large, create, toast } from '../lib/db.js';
import { storyById } from '../lib/curate.js';
import { Icon } from '../components/icons.js';
import { t } from '../lib/i18n.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function focusOf(slide, p) {
  const faces = p.people.filter((tg) => tg.x != null);
  const pick = slide.focus ? faces.filter((tg) => tg.id === slide.focus) : faces;
  const list = pick.length ? pick : faces;
  if (!list.length) return { x: 0.5, y: 0.45 };
  return { x: list.reduce((s, tg) => s + tg.x, 0) / list.length, y: list.reduce((s, tg) => s + tg.y, 0) / list.length };
}

export function Player({ id }) {
  const d = db();
  const story = storyById(decodeURIComponent(id));
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [captions, setCaptions] = useState(true);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const voice = useRef(null);
  const music = useRef(null);
  const timer = useRef(null);
  const started = useRef(0);
  const remaining = useRef(0);
  const slides = story ? story.slides.filter((s) => s.type === 'title' || d.byId.get(s.photoId)) : [];
  const ended = story && i >= slides.length;

  const exit = () => { history.length > 1 ? history.back() : go('/stories'); };

  const durationOf = (s) => {
    if (s.type === 'title') return s.body ? 9000 : 4800;
    const rec = (d.recByPhoto.get(s.photoId) || [])[0];
    return Math.max((s.duration || 6.5) * 1000, rec?.durationSec ? rec.durationSec * 1000 + 1800 : 0);
  };

  // advance through the slides
  useEffect(() => {
    if (!story) return undefined;
    if (i === -1) { const tm = setTimeout(() => setI(0), 400); return () => clearTimeout(tm); }
    clearTimeout(timer.current);
    voice.current?.pause();
    if (i >= slides.length) { setPlaying(false); return undefined; }
    const s = slides[i];
    remaining.current = durationOf(s);
    if (s.type === 'photo') {
      const rec = (d.recByPhoto.get(s.photoId) || [])[0];
      if (rec && !muted) {
        const a = new Audio(`/bien-nien-gia-dinh/media/recordings/${encodeURIComponent(rec.file)}`);
        a.volume = 1;
        voice.current = a;
        setTimeout(() => { if (voice.current === a && playing) a.play().catch(() => {}); }, 900);
        if (music.current) music.current.volume = 0.12;
        a.onended = () => { if (music.current) music.current.volume = 0.45; };
      } else if (music.current) music.current.volume = 0.45;
    }
    return undefined;
  }, [i]);

  useEffect(() => {
    if (!story || i < 0 || i >= slides.length) return undefined;
    if (!playing) { voice.current?.pause(); music.current?.pause(); return undefined; }
    started.current = Date.now();
    timer.current = setTimeout(() => setI((n) => n + 1), remaining.current);
    if (voice.current && voice.current.paused && voice.current.currentTime > 0 && !muted) voice.current.play().catch(() => {});
    if (music.current && !muted) music.current.play().catch(() => {});
    return () => {
      clearTimeout(timer.current);
      remaining.current = Math.max(800, remaining.current - (Date.now() - started.current));
    };
  }, [i, playing]);

  useEffect(() => {
    if (story?.music) {
      const m = new Audio(`/bien-nien-gia-dinh/media/music/${encodeURIComponent(story.music)}`);
      m.loop = true;
      m.volume = 0.45;
      music.current = m;
    }
    return () => { music.current?.pause(); voice.current?.pause(); clearTimeout(timer.current); };
  }, []);
  useEffect(() => {
    if (voice.current) voice.current.muted = muted;
    if (music.current) music.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    let tm;
    const wake = () => { setIdle(false); clearTimeout(tm); tm = setTimeout(() => setIdle(true), 2400); };
    const key = (e) => {
      wake();
      if (e.key === 'Escape') exit();
      if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
      if (e.key === 'ArrowRight') setI((n) => Math.min(slides.length, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      if (e.key.toLowerCase() === 'c') setCaptions((c) => !c);
      if (e.key.toLowerCase() === 'm') setMuted((m) => !m);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(tm); window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', key); };
  }, [slides.length]);

  if (!story) return html`<div class="player"><div class="player__end"><h1 class="title">${t('This story no longer exists')}</h1><a class="btn" href="/stories">${t('Back to Stories')}</a></div></div>`;

  const makeMine = async () => {
    const copy = await create('stories', { title: story.title, subtitle: story.subtitle || '', slides: story.slides.map((s, n) => ({ ...s, id: `s${n}` })), cover: story.cover });
    toast('A copy is now yours to edit');
    go(`/stories/${copy.id}/edit`);
  };

  return html`<div class=${cx('player', idle && playing && 'player--idle')}>
    ${slides.map((s, n) => (Math.abs(n - i) <= 1 ? html`<${Slide} key=${s.id || n} s=${s} active=${n === i} captions=${captions} duration=${durationOf(s)} paused=${!playing} />` : null))}
    ${ended && html`<div class="player__end rise">
      <div class="label label--brass">${t('The end')}</div>
      <h1 class="player__end-title">${story.title}</h1>
      <div class="row row--wrap" style=${{ justifyContent: 'center' }}>
        <button class="btn btn--primary" onClick=${() => { setI(0); setPlaying(true); }}><${Icon} name="play" size=${15} fill />${t('Watch again')}</button>
        <a class="btn" href="/stories">${t('More stories')}</a>
        ${story.kind === 'custom' ? html`<a class="btn btn--ghost" href=${`/stories/${story.id}/edit`}>${t('Edit this story')}</a>` : html`<button class="btn btn--ghost" onClick=${makeMine}>${t('Make it my own')}</button>`}
      </div>
    </div>`}
    <div class="player__chrome">
      <div class="player__top">
        <span class="label">${story.title}</span><span class="spacer" />
        ${story.kind === 'custom' ? html`<a class="btn btn--small btn--ghost" href=${`/stories/${story.id}/edit`}><${Icon} name="edit" size=${14} />${t('Edit')}</a>`
          : html`<button class="btn btn--small btn--ghost" onClick=${makeMine}><${Icon} name="edit" size=${14} />${t('Make it my own')}</button>`}
        <button class="icon-btn" onClick=${exit} aria-label=${t('Close the story (Esc)')}><${Icon} name="close" /></button>
      </div>
      <div class="player__bar">
        <button class="icon-btn" onClick=${() => setI((n) => Math.max(0, n - 1))} aria-label=${t('Previous')}><${Icon} name="chevronLeft" /></button>
        <button class="icon-btn player__pp" onClick=${() => (ended ? (setI(0), setPlaying(true)) : setPlaying(!playing))} aria-label=${playing ? t('Pause') : t('Play')}><${Icon} name=${playing && !ended ? 'pause' : 'play'} fill /></button>
        <button class="icon-btn" onClick=${() => setI((n) => Math.min(slides.length, n + 1))} aria-label=${t('Next')}><${Icon} name="chevronRight" /></button>
        <div class="player__progress">${slides.map((s, n) => html`<button class=${cx('player__seg', n < i && 'is-done', n === i && 'is-now')} onClick=${() => setI(n)} aria-label=${t('Scene {n}', { n: n + 1 })}>
          ${n === i && playing && html`<i style=${{ animationDuration: `${durationOf(s)}ms` }} />`}</button>`)}</div>
        <button class="icon-btn" aria-pressed=${captions} onClick=${() => setCaptions(!captions)} title=${t('Captions (C)')}><${Icon} name="captions" /></button>
        <button class="icon-btn" aria-pressed=${muted} onClick=${() => setMuted(!muted)} title=${t('Sound (M)')}><${Icon} name=${muted ? 'mute' : 'volume'} /></button>
      </div>
    </div>
  </div>`;
}

function Slide({ s, active, captions, duration, paused }) {
  const d = db();
  const img = useRef(null);
  const anim = useRef(null);
  const p = s.type === 'photo' ? d.byId.get(s.photoId) : null;
  useEffect(() => {
    if (!active || !p || !img.current || reduce()) return undefined;
    const f = focusOf(s, p);
    const dx = (0.5 - f.x) * 6;
    const dy = (0.5 - f.y) * 6;
    anim.current = img.current.animate([
      { transform: 'scale(1.02) translate(0, 0)', transformOrigin: `${f.x * 100}% ${f.y * 100}%` },
      { transform: `scale(1.13) translate(${dx}%, ${dy}%)`, transformOrigin: `${f.x * 100}% ${f.y * 100}%` },
    ], { duration: duration + 1600, easing: 'cubic-bezier(.33,.12,.42,1)', fill: 'forwards' });
    return () => anim.current?.cancel();
  }, [active]);
  useEffect(() => { if (anim.current) { if (paused) anim.current.pause(); else anim.current.play(); } }, [paused]);
  if (s.type === 'title') {
    return html`<div class=${cx('slide slide--title', active && 'is-active')}>
      <div class="slide__titlecard">
        ${s.kicker && html`<div class="label label--brass">${s.kicker}</div>`}
        ${s.title && html`<h1 class="slide__title">${s.title}</h1>`}
        ${s.subtitle && html`<div class="slide__subtitle">${s.subtitle}</div>`}
        ${s.body && html`<p class="slide__body">${s.body}</p>`}
      </div>
    </div>`;
  }
  return html`<div class=${cx('slide', active && 'is-active')}>
    <div class="slide__backdrop" style=${{ backgroundImage: `url(${large(p.id)})`, backgroundColor: p.color }} />
    <div class="slide__frame"><img ref=${img} src=${large(p.id)} alt=${s.caption || p.title || ''} style=${{ aspectRatio: String(p.ratio) }} /></div>
    ${captions && s.caption && html`<div class="slide__caption">${s.caption}</div>`}
  </div>`;
}
