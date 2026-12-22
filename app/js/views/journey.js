// The Journey: the permanent exhibition. Travel through the family's history, chapter by chapter.
// Time is elastic: years full of memories get room, quiet years are acknowledged, not hidden.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go, route, clamp, hashNum, cx } from '../lib/core.js';
import { db, boot, openPhoto, presentIn, firstName, dateLine } from '../lib/db.js';
import { score, roman } from '../lib/curate.js';
import { t, plural } from '../lib/i18n.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, Portrait } from '../components/ui.js';
import { Icon } from '../components/icons.js';

const PER_YEAR = 9;
const GAP = 34;

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const dd = max - min;
  const s = dd === 0 ? 0 : dd / (1 - Math.abs(2 * l - 1));
  if (dd) {
    if (max === r) h = ((g - b) / dd) % 6;
    else if (max === g) h = (b - r) / dd + 2;
    else h = (r - g) / dd + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

/** The colour of an era, measured from its photographs and dimmed to an ambient light. */
function ambientOf(photos) {
  if (!photos.length) return null;
  let x = 0;
  let y = 0;
  let s = 0;
  for (const p of photos) {
    const [h, sat] = hexToHsl(p.color || '#2a2622');
    x += Math.cos((h * Math.PI) / 180) * sat;
    y += Math.sin((h * Math.PI) / 180) * sat;
    s += sat;
  }
  const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const sat = clamp((s / photos.length) * 0.55, 0.04, 0.34);
  return `hsl(${hue.toFixed(0)} ${(sat * 100).toFixed(0)}% 15%)`;
}

// Vertical layout: the HUD (year) sits top-left, "who was there" and the ribbon at the bottom.
export const threadY = (vh) => Math.round(vh * 0.56);

function buildModel(d, vh) {
  const nowYear = new Date().getFullYear();
  const thread = threadY(vh);
  const room = [thread - 236, vh - 200 - thread]; // space above and below the thread
  const photos = d.dated.filter((p) => !p.missing);
  if (!photos.length) return null;
  const first = Math.min(photos[0].year, ...d.chapters.map((c) => c.from));
  const scale = clamp((vh - 380) / 520, 0.62, 1.25);
  const byYear = new Map();
  for (const p of photos) {
    if (!byYear.has(p.year)) byYear.set(p.year, []);
    byYear.get(p.year).push(p);
  }
  const eventsByYear = new Map();
  for (const e of d.eventList) {
    const y = E.year(e.date);
    if (y == null) continue;
    if (!eventsByYear.has(y)) eventsByYear.set(y, []);
    eventsByYear.get(y).push(e);
  }
  const chapterAt = new Map(d.chapters.map((c, i) => [c.from, { ...c, n: i + 1 }]));
  const segments = [];
  const items = [];
  const markers = [];
  let x = 0;
  let quiet = [];
  const flushQuiet = () => {
    if (!quiet.length) return;
    const w = quiet.length === 1 ? 110 : 240;
    segments.push({ kind: 'quiet', x, w, from: quiet[0], to: quiet[quiet.length - 1] });
    x += w;
    quiet = [];
  };
  for (let year = first; year <= nowYear; year++) {
    if (chapterAt.has(year)) {
      flushQuiet();
      const ch = chapterAt.get(year);
      const w = 760;
      const inChapter = photos.filter((p) => p.year >= ch.from && p.year <= ch.to);
      segments.push({ kind: 'chapter', x, w, year, chapter: ch, count: inChapter.length, ambient: ambientOf(inChapter) });
      x += w;
    }
    const all = byYear.get(year) || [];
    const evs = eventsByYear.get(year) || [];
    if (!all.length && !evs.length) { quiet.push(year); continue; }
    flushQuiet();
    const covers = new Set(evs.map((e) => e.cover).filter(Boolean));
    const ranked = [...all].sort((a, b) => (covers.has(b.id) - covers.has(a.id)) || score(b) - score(a));
    const chosen = ranked.slice(0, PER_YEAR).sort((a, b) => a.mid - b.mid);
    const lanes = [60, 60];
    const placed = [];
    for (const p of chosen) {
      const sc = score(p) + (covers.has(p.id) ? 3 : 0);
      const lane = lanes[0] <= lanes[1] ? 0 : 1;
      const offset = Math.round(18 + hashNum(`${p.id}o`) * 40 * scale);
      const want = (sc >= 8 ? 290 : sc >= 4 ? 230 : 175) * scale * (0.92 + hashNum(p.id) * 0.16);
      const h = Math.round(Math.max(90, Math.min(want, room[lane] - offset)));
      const w = Math.round(Math.min(h * p.ratio, 440 * scale));
      const px = lanes[lane];
      lanes[lane] += w + GAP + Math.round(hashNum(`${p.id}g`) * 30);
      placed.push({ p, x: x + px, w, h, lane, offset });
    }
    const w = Math.max(300, Math.max(...lanes) + 40);
    segments.push({ kind: 'year', x, w, year, count: all.length, shown: chosen.length, ambient: ambientOf(all) });
    items.push(...placed);
    for (const e of evs) {
      const cover = placed.find((it) => it.p.eventId === e.id);
      markers.push({ e, x: cover ? cover.x + Math.min(cover.w / 2, 60) : x + 40, year });
    }
    x += w;
  }
  flushQuiet();
  segments.push({ kind: 'end', x, w: 720 });
  x += 720;
  // the first year of each decade gets a large, slow-moving numeral in the background
  const seen = new Set();
  const decades = segments.filter((s) => s.kind === 'year' && !seen.has(Math.floor(s.year / 10)) && seen.add(Math.floor(s.year / 10)));
  // carry ambient colour forward into quiet stretches
  let last = null;
  for (const s of segments) { if (s.ambient) last = s.ambient; else s.ambient = last; }
  return { segments, items, markers, decades, width: x, first, scale };
}

// Where the visitor left off, remembered per archive.
const posKey = () => `journey:x:${boot.value?.library?.id || ''}`;

function yearAt(model, cx) {
  for (const s of model.segments) {
    if (cx < s.x + s.w) {
      if (s.kind === 'quiet') return Math.round(s.from + ((cx - s.x) / s.w) * (s.to - s.from));
      if (s.kind === 'end') return new Date().getFullYear();
      return s.year;
    }
  }
  return new Date().getFullYear();
}

function Odometer({ value }) {
  const digits = String(value).padStart(4, '0').split('');
  return html`<span class="odometer" aria-label=${String(value)}>
    ${digits.map((dg, i) => html`<span class="odometer__col" key=${i}><span class="odometer__strip" style=${{ transform: `translateY(${-Number(dg) * 10}%)` }}>
      ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => html`<span>${n}</span>`)}</span></span>`)}
  </span>`;
}

export function Journey() {
  const d = db();
  const [vw, setVw] = useState(window.innerWidth);
  const [vh, setVh] = useState(window.innerHeight);
  const model = useMemo(() => buildModel(d, vh), [d.rev, vh]);
  const scroller = useRef(null);
  const ghost = useRef(null);
  const [pos, setPos] = useState(0);
  const target = route.value.query.y ? Number(route.value.query.y) : null;

  useEffect(() => {
    const onResize = () => { setVw(window.innerWidth); setVh(window.innerHeight); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const centerOn = (canvasX, smooth = true) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, canvasX), behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  };

  useLayoutEffect(() => {
    if (!model || !scroller.current) return;
    let x = 0;
    if (target) {
      const seg = model.segments.find((s) => (s.kind === 'year' && s.year >= target) || (s.kind === 'quiet' && s.to >= target) || (s.kind === 'chapter' && s.year > target));
      x = seg ? seg.x + (seg.kind === 'quiet' ? ((target - seg.from) / Math.max(1, seg.to - seg.from)) * seg.w : 40) : 0;
    } else {
      x = Number(sessionStorage.getItem(posKey()) || (vw <= 720 ? vw / 2 - 10 : 0)); // on a phone, begin with the first chapter in view
    }
    scroller.current.scrollLeft = x;
    setPos(x);
  }, [model?.width, target]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const x = el.scrollLeft;
        if (ghost.current) ghost.current.style.transform = `translateX(${x * 0.45}px)`;
        setPos(x);
        sessionStorage.setItem(posKey(), String(Math.round(x)));
      });
    };
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 40 : 1.15);
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { el.removeEventListener('scroll', onScroll); el.removeEventListener('wheel', onWheel); cancelAnimationFrame(raf); };
  }, [model]);

  useEffect(() => {
    if (!model) return undefined;
    const key = (e) => {
      if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) || route.value.query.photo) return;
      const marks = model.segments.filter((s) => (e.shiftKey ? s.kind === 'chapter' : s.kind !== 'quiet')).map((s) => s.x + (s.kind === 'chapter' ? 0 : 20));
      const x = scroller.current.scrollLeft;
      if (e.key === 'ArrowRight') { e.preventDefault(); centerOn(marks.find((m) => m > x + 5) ?? model.width); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); centerOn([...marks].reverse().find((m) => m < x - 5) ?? 0); }
      if (e.key === 'Home') { e.preventDefault(); centerOn(0); }
      if (e.key === 'End') { e.preventDefault(); centerOn(model.width); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [model]);

  if (!model) {
    return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('The Journey begins with a date')}</h1>
      <p class="empty__text">${t('None of the photographs has a date yet. Date a few in the Archive, or at the Kitchen Table, and the Journey will open.')}</p>
      <a class="btn btn--brass" href="/archive">${t('Go to the Archive')}</a></div></div>`;
  }

  const half = vw / 2;
  const playhead = pos;
  const year = yearAt(model, playhead);
  const seg = model.segments.find((s) => playhead < s.x + s.w) || model.segments[model.segments.length - 1];
  const chapter = [...model.segments].reverse().find((s) => s.kind === 'chapter' && s.x <= playhead + 1)?.chapter;
  const present = presentIn(year);
  const lo = playhead - vw * 1.2;
  const hi = playhead + vw * 1.4;
  const visible = model.items.filter((it) => it.x + it.w > lo && it.x < hi);
  const ids = model.items.map((it) => it.p.id);
  const open = (id) => openPhoto(id, ids);
  const thread = threadY(vh);
  const yearCount = d.byYear.get(year)?.length || 0;

  return html`<div class="journey" style=${{ '--ambient': seg.ambient || '#1a1612', '--thread': `${thread}px` }}>
    <div class="journey__scroller" ref=${scroller} tabindex="0" aria-label=${t('The Journey through time. Use the arrow keys to travel.')}>
      <div class="journey__canvas" style=${{ width: `${model.width + vw}px` }}>
        <div class="journey__ghosts" ref=${ghost} aria-hidden="true">
          ${model.decades.map((s) => html`<span class="journey__ghost" key=${s.year} style=${{ left: `${half + s.x * 0.55}px` }}>${Math.floor(s.year / 10) * 10}s</span>`)}
        </div>
        <div class="journey__line" style=${{ left: `${half}px`, width: `${model.width}px` }} />
        ${model.segments.map((s) => {
          const left = half + s.x;
          if (s.kind === 'chapter') {
            const c = s.chapter;
            const cover = c.cover ? d.byId.get(c.cover) : null;
            return html`<section class="chapter" style=${{ left: `${left}px`, width: `${s.w}px` }} key=${`c${c.id}`}>
              ${cover && html`<div class="chapter__cover"><${Photo} p=${cover} size="l" /></div>`}
              <div class="chapter__text">
                <div class="label label--brass">${t('Chapter {n}', { n: roman(c.n) })}</div>
                <h2 class="chapter__title">${c.title}</h2>
                ${c.subtitle && html`<div class="chapter__subtitle">${c.subtitle}</div>`}
                <div class="chapter__years num">${c.from} — ${c.to}</div>
                ${c.intro && html`<p class="chapter__intro">${c.intro}</p>`}
                <div class="label">${plural(s.count, 'photograph')}</div>
              </div>
            </section>`;
          }
          if (s.kind === 'quiet') {
            const n = s.to - s.from + 1;
            return html`<div class="quiet" style=${{ left: `${left}px`, width: `${s.w}px` }} key=${`q${s.from}`}>
              <span class="quiet__dots" /><span class="label">${n === 1 ? s.from : t('{n} quiet years · {from}–{to}', { n, from: s.from, to: s.to })}</span></div>`;
          }
          if (s.kind === 'end') {
            return html`<section class="journey__end" style=${{ left: `${left}px`, width: `${s.w}px` }} key="end">
              <div class="label label--brass">${t('Today')}</div>
              <h2 class="chapter__title">${t('And the story continues')}</h2>
              <p class="chapter__intro">${t('Every photograph you date and every story you record adds to this journey.')}</p>
              <div class="row row--wrap"><a class="btn btn--brass" href="/table"><${Icon} name="cup" size=${16} />${t('Record a story')}</a><a class="btn" href="/archive?state=undated">${t('Date a photograph')}</a></div>
            </section>`;
          }
          return html`<div class="year-mark" style=${{ left: `${left}px` }} key=${`y${s.year}`}>
            <span class="year-mark__tick" /><span class="year-mark__label num">${s.year}</span>
            ${s.count > s.shown && html`<a class="year-mark__more" href=${`/archive?year=${s.year}`}>+${s.count - s.shown}</a>`}
          </div>`;
        })}
        ${model.markers.map((m) => html`<a class="event-mark" href=${`/events/${m.e.id}`} style=${{ left: `${half + m.x}px` }} key=${`e${m.e.id}`} title=${m.e.title}>
          <span class="event-mark__diamond" /><span class="event-mark__label">${m.e.title}</span></a>`)}
        ${visible.map((it) => {
          const above = it.lane === 0;
          const top = above ? thread - it.offset - it.h : thread + it.offset;
          return html`<button class=${cx('jphoto', it.p.fuzzy && 'jphoto--fuzzy')} key=${it.p.id}
              style=${{ left: `${half + it.x}px`, top: `${top}px`, width: `${it.w}px`, height: `${it.h}px` }}
              onClick=${() => open(it.p.id)} aria-label=${it.p.title || dateLine(it.p)}>
            <span class="jphoto__pin" style=${above ? { top: `${it.h}px`, height: `${it.offset}px` } : { bottom: `${it.h}px`, height: `${it.offset}px` }} />
            <${Photo} p=${it.p} vt=${`photo-${it.p.id}`} style=${{ width: '100%', height: '100%' }} />
            <span class=${cx('jphoto__caption', above ? 'jphoto__caption--above' : '')}>
              <span class="label">${dateLine(it.p)}</span>${it.p.title && html`<span>${it.p.title}</span>`}</span>
          </button>`;
        })}
      </div>
    </div>

    <div class="journey__hud" aria-live="polite">
      <div class="journey__year"><${Odometer} value=${year} /></div>
      <div class="journey__where">
        ${chapter && html`<span class="label label--brass">${t('Chapter {n}', { n: roman(d.chapters.findIndex((c) => c.id === chapter.id) + 1) })} · ${chapter.title}</span>`}
        <span class="label">${yearCount ? t('{photos} from {year}', { photos: plural(yearCount, 'photograph'), year }) : ''}</span>
      </div>
    </div>

    <div class="journey__present">
      <div class="label">${t('Who was there in {year}', { year })}</div>
      <div class="present">
        ${present.slice(0, 11).map(({ person: p, age }) => html`<a class="present__person" href=${`/people/${p.id}`} key=${p.id} title=${p.name}>
          <${Portrait} person=${p} size=${34} round /><span class="present__name">${firstName(p)}</span><span class="present__age num">${age === 0 ? t('newborn') : age}</span></a>`)}
        ${present.length > 11 && html`<a class="present__more" href="/people">${t('+{n} more', { n: present.length - 11 })}</a>`}
        ${!present.length && html`<span class="faint" style=${{ fontSize: '13px' }}>${d.peopleList.length ? t('Nobody recorded in the archive was born yet.') : t('Name the people in your photographs, and here you will see who was alive at each moment, and how old they were.')}</span>`}
      </div>
    </div>

    <${Ribbon} model=${model} pos=${pos} vw=${vw} onJump=${(x) => centerOn(x, false)} />
    <div class="journey__hint faint"><span class="kbd">←</span> <span class="kbd">→</span> ${t('travel')} · <span class="kbd">Shift</span> ${t('chapters')}</div>
  </div>`;
}

/** The whole history in one strip: chapters, how many photographs each year holds, and where you are. */
function Ribbon({ model, pos, vw, onJump }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => { setWidth(ref.current?.clientWidth || 0); }, [vw]);
  const k = width / model.width;
  const max = Math.max(1, ...model.segments.filter((s) => s.kind === 'year').map((s) => s.count));
  const jump = (e) => {
    const r = ref.current.getBoundingClientRect();
    onJump(((e.clientX - r.left) / r.width) * model.width);
  };
  return html`<div class="ribbon" ref=${ref} onPointerDown=${(e) => { e.currentTarget.setPointerCapture(e.pointerId); jump(e); }}
      onPointerMove=${(e) => { if (e.buttons) jump(e); }} role="slider" aria-label=${t('Position in time')} aria-valuenow=${Math.round(pos)}>
    ${width > 0 && model.segments.map((s) => {
      if (s.kind === 'chapter') return html`<span class="ribbon__chapter" style=${{ left: `${s.x * k}px` }}><span>${s.chapter.title}</span></span>`;
      if (s.kind === 'year') return html`<span class="ribbon__bar" style=${{ left: `${s.x * k}px`, width: `${Math.max(1, s.w * k - 1)}px`, height: `${4 + (s.count / max) * 14}px` }} />`;
      return null;
    })}
    ${width > 0 && html`<span class="ribbon__window" style=${{ left: `${Math.max(0, (pos - vw / 2) * k)}px`, width: `${Math.max(6, vw * k)}px` }} />`}
  </div>`;
}
