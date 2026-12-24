// The Journey: the family's years, one after the other. A year stands there as large as it can, beside
// a few whole photographs that fit into each other; then what happened, and how old everybody was.
// Every chapter opens with a page of its own.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx, clamp, route, setQuery } from '../lib/core.js';
import { db, boot, openPhoto, presentIn, nameInside, dateLine, thumb, large } from '../lib/db.js';
import { score } from '../lib/curate.js';
import { t, plural, fdate } from '../lib/i18n.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { describe, clock } from '../components/ui.js';
import { Pieces, framing, keepClear, useSize, NARROW } from '../components/pieces.js';
import { whole } from '../lib/pieces.js';
import { fit } from '../lib/fit.js';
import { Icon } from '../components/icons.js';

/** The pages of the journey in order: the years that hold something, a page before every chapter, today. */
function pagesOf(d) {
  const photos = d.dated.filter((p) => !p.missing && !p.unsupported);
  const years = new Map();
  const of = (year) => {
    if (!years.has(year)) years.set(year, { kind: 'year', id: `y${year}`, year, photos: [], events: [] });
    return years.get(year);
  };
  for (const p of photos) of(p.year).photos.push(p);
  for (const e of d.eventList) if (E.year(e.date) != null) of(E.year(e.date)).events.push(e);
  const covers = new Set(d.eventList.map((e) => e.cover));
  const rank = (p) => score(p) + (covers.has(p.id) ? 3 : 0);
  const ranked = (list) => [...list].sort((a, b) => rank(b) - rank(a));
  for (const page of years.values()) page.best = ranked(page.photos);
  const chapters = d.chapters.map((c, i) => {
    const mine = photos.filter((p) => p.year >= c.from && p.year <= c.to);
    return { kind: 'chapter', id: `c${c.id}`, year: c.from, chapter: c, n: i + 1, photos: mine, cover: d.byId.get(c.cover) || ranked(mine)[0] };
  }).filter((c) => c.photos.length);
  const pages = [];
  for (const page of [...years.values()].sort((a, b) => a.year - b.year)) {
    while (chapters.length && chapters[0].year <= page.year) pages.push(chapters.shift());
    pages.push(page);
  }
  if (pages.length) pages.push({ kind: 'end', id: 'end', year: new Date().getFullYear(), photos, cover: ranked(photos.slice(-12))[0] });
  return pages;
}

const pageOfYear = (pages, year) => pages.find((p) => p.kind === 'year' && p.year >= year) || pages[pages.length - 1];
/** Where somebody left off, remembered for each family. */
const placeKey = () => `journey:${boot.value?.library?.id || ''}`;
const nameOf = (page) => (page.kind === 'year' ? String(page.year) : page.kind === 'chapter' ? t('Chapter {n}', { n: page.n }) : t('Today'));

export function Journey() {
  const d = db();
  const pages = useMemo(() => pagesOf(d), [d.rev]);
  if (!pages.length) {
    return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('The Journey begins with a date')}</h1>
      <p class="empty__text">${t('None of the photographs has a date yet. Date a few of them, and the Journey opens.')}</p>
      <a class="btn btn--primary" href="/archive">${t('Go to the photographs')}</a></div></div>`;
  }
  return html`<${Travel} pages=${pages} />`;
}

function Travel({ pages }) {
  const ref = useRef();
  const size = useSize(ref);
  const asked = route.value.query.y;
  const [spot, setSpot] = useState(() => {
    const left = pages.find((p) => p.id === sessionStorage.getItem(placeKey()));
    return { id: (asked ? pageOfYear(pages, Number(asked)) : left || pages[0]).id, dir: 1 };
  });
  const at = Math.max(0, pages.findIndex((p) => p.id === spot.id));
  const page = pages[at];
  const [prev, next] = [pages[at - 1], pages[at + 1]];

  const show = (i) => {
    const to = pages[clamp(i, 0, pages.length - 1)];
    if (to.id === page.id) return;
    sessionStorage.setItem(placeKey(), to.id);
    setSpot({ id: to.id, dir: i > at ? 1 : -1 });
    if (asked) setQuery({ y: null });
    window.scrollTo(0, 0);
  };
  const live = useRef();
  live.current = { at, show };

  useEffect(() => { // an address can ask for a year
    if (asked) setSpot({ id: pageOfYear(pages, Number(asked)).id, dir: 1 });
  }, [asked]);
  useEffect(() => { // the photographs of the neighbours are ready before anybody goes there
    const tm = setTimeout(() => {
      for (const p of [next, prev]) for (const ph of p ? (p.kind === 'year' ? p.best.slice(0, 5) : [p.cover]) : []) if (ph) new Image().src = p.kind === 'year' ? thumb(ph.id) : large(ph.id);
    }, 500);
    return () => clearTimeout(tm);
  }, [page.id]);

  const stack = window.innerWidth < NARROW || window.innerWidth / window.innerHeight < 1.1;
  const phone = window.innerWidth < NARROW;

  useEffect(() => {
    const key = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || route.value.query.photo || document.querySelector('.modal, .palette, .more__menu')) return;
      const { at: i, show: to } = live.current;
      const chapter = (from, step) => { let k = from + step; while (pages[k] && pages[k].kind === 'year') k += step; return k; };
      const go = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (go) { e.preventDefault(); to(e.shiftKey ? chapter(i, go) : i + go); }
      if (e.key === 'Home') { e.preventDefault(); to(0); }
      if (e.key === 'End') { e.preventDefault(); to(pages.length - 1); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [pages]);

  useEffect(() => { // on a computer a page fills the window, so the wheel is free to turn the years
    const el = ref.current;
    if (!el || stack) return undefined;
    let sum = 0;
    let last = 0;
    let turned = 0;
    const wheel = (e) => {
      if (e.ctrlKey || e.target.closest('.scrolls')) return;
      e.preventDefault();
      const now = Date.now();
      if (now - last > 200) sum = 0;
      last = now;
      if (now - turned < 280) return;
      sum += (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 33 : 1);
      if (Math.abs(sum) < 50) return;
      turned = now;
      live.current.show(live.current.at + Math.sign(sum));
      sum = 0;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [stack]);

  const touch = useRef(null);
  const swipe = stack ? {
    onTouchStart: (e) => { touch.current = e.touches.length > 1 || e.target.closest('.years') ? null : [e.touches[0].clientX, e.touches[0].clientY]; },
    onTouchEnd: (e) => {
      if (!touch.current) return;
      const [dx, dy] = [e.changedTouches[0].clientX - touch.current[0], e.changedTouches[0].clientY - touch.current[1]];
      touch.current = null;
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.7) { if (e.cancelable) e.preventDefault(); show(at + (dx < 0 ? 1 : -1)); }
    },
  } : {};

  const area = size && { W: size.w, H: stack ? window.innerHeight : size.h - 100, stack, phone, dir: spot.dir };
  return html`<div class=${cx('journey', stack ? 'journey--stack' : 'journey--wide')} ...${swipe}><div class="journey__in" ref=${ref}>
    ${stack && html`<${Years} pages=${pages} page=${page} show=${show} />`}
    ${area && (page.kind === 'year' ? html`<${Year} page=${page} area=${area} />` : html`<${Opening} key=${page.id} page=${page} area=${area} next=${next} go=${() => show(at + 1)} />`)}
    <div class="journey__ways">
      ${prev ? html`<button class="btn way" onClick=${() => show(at - 1)} aria-label=${t('Back to {where}', { where: nameOf(prev) })}><${Icon} name="left" /><span>${nameOf(prev)}</span></button>` : html`<span />`}
      ${!stack && html`<${Ribbon} pages=${pages} page=${page} show=${show} />`}
      ${next ? html`<button class="btn btn--primary way" onClick=${() => show(at + 1)} aria-label=${t('On to {where}', { where: nameOf(next) })}><span>${nameOf(next)}</span><${Icon} name="right" /></button>` : html`<span />`}
    </div>
  </div></div>`;
}

// ---- one year -------------------------------------------------------------------------------

const ago = (year) => {
  const n = new Date().getFullYear() - year;
  return n <= 0 ? t('This year') : n === 1 ? t('Last year') : t('{n} years ago', { n });
};

function Year({ page, area }) {
  const { W, H, stack, phone, dir } = area;
  const [tip, setTip] = useState(null);
  const shown = page.best.slice(0, phone ? 4 : 5).sort((a, b) => a.mid - b.mid);
  const gap = phone ? 5 : 7;
  const block = whole(shown.map((p) => p.ratio), stack ? W : W - clamp(W * 0.27, 260, 430) - 48, stack ? clamp(H * 0.66, 380, 760) : H - 38, { gap, hero: shown.indexOf(page.best[0]), least: phone ? 118 : 170, full: stack });
  const wide = stack ? W : W - block.w - 48;
  const big = fit(String(page.year), wide, stack ? 230 : H * 0.44, { max: 340, min: 60, lines: 1, leading: 0.76 });
  const sharp = 440 / Math.min(2, window.devicePixelRatio || 1); // up to this size the small preview is enough
  const items = shown.map((p, i) => {
    const r = block.rects[i];
    const view = framing(p, r.w, r.h);
    return {
      key: p.id, ...r, photo: p, size: Math.max(r.w, r.h) > sharp ? 'l' : 's', position: view.position, faces: view.faces, out: r.w * r.h, vt: `photo-${p.id}`,
      label: p.title || describe(p), onClick: () => openPhoto(p.id, page.photos.map((x) => x.id)),
      onPointerEnter: () => setTip(p), onPointerLeave: () => setTip(null), onFocus: () => setTip(p), onBlur: () => setTip(null),
      children: p.video ? html`<span class="photo__film" aria-hidden="true"><${Icon} name="play" size=${11} fill />${clock(p.dur)}</span>` : undefined,
    };
  });
  const more = page.photos.length > shown.length;
  const all = html`<a class="link" href=${`/archive?year=${page.year}`}>${t('See all {photos} of {year}', { photos: plural(page.photos.length, 'photograph'), year: page.year })}</a>`;
  return html`<section class="year" style=${{ '--from': `${dir * 44}px` }}>
    <div class="year__told" style=${stack ? undefined : { width: `${wide}px` }}>
      <h1 class="big year__num" style=${{ fontSize: `${big.size}px` }} aria-label=${String(page.year)}>${[...String(page.year)].map((c, i) => html`<span key=${i} aria-hidden="true"><i key=${c}>${c}</i></span>`)}</h1>
      <p class="year__sum">${ago(page.year)}${page.photos.length ? `, ${plural(page.photos.length, 'photograph')}` : ''}.</p>
      ${!stack && html`<${Happened} page=${page} most=${H > 560 ? 3 : 2} /><${Ages} year=${page.year} most=${H > 560 ? 14 : 9} />`}
    </div>
    <div class="year__photos" key=${page.id}>
      ${items.length ? html`<${Pieces} items=${items} gap=${gap} r=${phone ? 12 : clamp(H / 30, 15, 23)} corner=${phone ? 12 : 17} style=${{ width: `${block.w}px`, height: `${block.h}px` }} />`
        : html`<p class="year__none">${t('No photograph of this year yet.')}</p>`}
      ${!stack ? html`<div class="year__tip"><span>${tip ? [tip.title, dateLine(tip)].filter(Boolean).join(', ') : t('Turn the wheel or press the arrow keys to go through the years.')}</span>${more && all}</div>` : more && html`<p class="year__all">${all}</p>`}
    </div>
    ${stack && html`<div class="year__told"><${Happened} page=${page} most=${6} /><${Ages} year=${page.year} most=${30} /></div>`}
  </section>`;
}

function Happened({ page, most }) {
  if (!page.events.length) return null;
  const count = (e) => page.photos.filter((p) => p.eventId === e.id).length;
  const list = page.events.length > most ? [...page.events].sort((a, b) => count(b) - count(a)).slice(0, most) : page.events;
  return html`<ul class="happened" key=${page.id}>${list.map((e) => html`<li key=${e.id}><a href=${`/events/${e.id}`}>
    <span class="happened__what">${e.title}</span>${!/^\d{4}$/.test(e.date) && html`<span class="happened__when">${fdate(e.date)}</span>`}</a></li>`)}</ul>`;
}

/** How old everybody was, as a sentence: "Năm ấy ông Khải 59 tuổi, bà Hoa 55, Minh 32." */
function Ages({ year, most }) {
  const here = presentIn(year);
  if (!here.length) return null;
  const link = (p) => html`<a href=${`/people/${p.id}`}>${nameInside(p)}</a>`;
  const born = here.filter((x) => E.year(x.person.born) === year);
  const older = here.filter((x) => E.year(x.person.born) !== year);
  const first = older.slice(0, most);
  const rest = older.length - first.length;
  return html`<p class="ages" key=${year}>
    ${first.length > 0 && html`${t('That year')} ${first.map(({ person: p, age }, i) => html`${i > 0 ? ', ' : ''}${link(p)}\u00a0${i ? age : t('was {age} years old', { age }).replace(' ', '\u00a0')}`)}${rest > 0 ? ` ${t('and {n} more', { n: rest })}` : ''}. `}
    ${born.length > 0 && html`${born.map(({ person: p }, i) => html`${i > 0 ? ', ' : ''}${link(p)}`)} ${t('had just been born')}.`}
  </p>`;
}

// ---- the page before a chapter, and the last one ----------------------------------------------

function Opening({ page, area, next, go }) {
  const { W, H, stack, phone, dir } = area;
  const d = db();
  const c = page.chapter;
  const inner = useRef();
  const [need, setNeed] = useState(phone ? 330 : 420); // how high the words are, on a phone
  const [less, setLess] = useState(0); // on a computer: how much lower the title is, for all the words to fit
  const gap = phone ? 5 : 7;
  const r = phone ? 15 : clamp(W / 50, 19, 28);
  const p = page.cover;
  const ratio = p?.ratio || 1.5;
  const pad = stack ? { t: Math.round(r * 2.18) + 14, r: phone ? 20 : 34, b: phone ? 22 : 32, l: phone ? 20 : 34 } : { t: 34, r: 34, b: 34, l: Math.round(r * 2.18) + 26 };
  const x = Math.round(stack ? W : clamp(H * ratio, W * 0.4, W * 0.58));
  const y = Math.round(stack ? clamp(W / ratio, 190, H * 0.46) : H);
  const box = stack ? { x: 0, y: y + gap, w: W, h: need } : { x: x + gap, y: 0, w: W - x - gap, h: H };
  const title = c ? c.title : t('And the story continues');
  const big = fit(title, box.w - pad.l - pad.r, stack ? 220 : H * 0.42 - less, { max: phone ? 56 : 128, min: 28, lines: 3, leading: 1.02 });
  useLayoutEffect(() => setLess(0), [W, H]);
  useLayoutEffect(() => {
    const el = inner.current;
    if (stack) { if (Math.abs(el.offsetHeight - need) > 1) setNeed(el.offsetHeight); return; }
    const over = el.scrollHeight - el.clientHeight;
    if (over > 0 && big.size > 28) setLess((v) => v + over);
  });
  const items = [];
  if (p) {
    const view = framing(p, x, y);
    items.push({ key: p.id, x: 0, y: 0, w: x, h: y, photo: p, size: 'l', position: view.position, faces: view.faces, out: 2, vt: `photo-${p.id}`, label: p.title || describe(p), onClick: () => openPhoto(p.id, page.photos.map((q) => q.id)) });
  }
  items.push({
    key: 'words', ...box, color: c ? 'var(--c-home)' : 'var(--c-archive)', out: 1,
    faces: keepClear([pad.l, pad.t, box.w - pad.r, box.h - pad.b], box.w, box.h, 60),
    children: html`<div class=${cx('opening', big.size <= 28 && 'scrolls')} ref=${inner} style=${{ padding: `${pad.t}px ${pad.r}px ${pad.b}px ${pad.l}px`, ...(!stack && { height: '100%', overflowY: 'auto' }) }}>
      ${c && html`<p class="opening__n">${t('Chapter {n}', { n: page.n })}</p>`}
      <h1 class="big" style=${{ fontSize: `${big.size}px`, lineHeight: 1.02 }}>${big.rows.map((row) => html`<span class=${big.rows.length > 1 || big.size > 28 ? 'line' : ''}>${row}</span>`)}</h1>
      ${c ? html`<p class="big opening__years">${c.from} – ${c.to >= new Date().getFullYear() ? t('today') : c.to}</p>
          <p class="opening__text">${c.intro || c.subtitle}</p>
          ${!stack && html`<div class="opening__foot"><button class="btn btn--primary btn--large" onClick=${go}>${t('Begin with {year}', { year: next?.year })}<${Icon} name="right" /></button></div>`}`
        : html`<p class="opening__text">${t('Every date and every story you add makes this journey longer.')}</p>
          <div class="opening__foot"><a class="btn btn--primary btn--large" href="/table">${t('Record a story')}</a>${d.undated.length > 0 && html`<a class="btn btn--large" href="/archive?state=undated">${t('Photographs without a date')}</a>`}</div>`}
    </div>`,
  });
  return html`<section class="opening-page" style=${{ '--from': `${dir * 44}px` }}>
    <${Pieces} items=${items} gap=${gap} r=${r} corner=${phone ? 14 : 20} style=${{ width: `${W}px`, height: `${stack ? y + gap + need : H}px` }} />
  </section>`;
}

// ---- moving through the years ------------------------------------------------------------------

/** On a phone: the years in a row, the one we are in in the middle. */
function Years({ pages, page, show }) {
  const row = useRef();
  useLayoutEffect(() => {
    const el = row.current;
    const on = el?.querySelector('[aria-current]');
    if (on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: el.dataset.ready ? 'smooth' : 'auto' });
    if (el) el.dataset.ready = '1';
  }, [page.id]);
  return html`<nav class="year-row" ref=${row} aria-label=${t('Years')}>
    ${pages.map((p, i) => (p.kind === 'chapter' && p.id !== page.id ? null : html`<button key=${p.id} aria-current=${p.id === page.id ? 'true' : undefined} onClick=${() => show(i)}>${nameOf(p)}</button>`))}
  </nav>`;
}

/** On a computer: all the years at once, each as high as it is rich in photographs. */
function Ribbon({ pages, page, show }) {
  const ref = useRef();
  const size = useSize(ref);
  const [over, setOver] = useState(null);
  const years = pages.map((p, i) => ({ ...p, i })).filter((p) => p.kind === 'year');
  const first = years[0].year;
  const last = Math.max(new Date().getFullYear(), years[years.length - 1].year);
  const W = size?.w || 0;
  const step = W / (last - first + 1);
  const most = Math.max(1, ...years.map((p) => p.photos.length));
  const find = (e) => {
    const box = ref.current.getBoundingClientRect();
    const y = first + (e.clientX - box.left) / box.width * (last - first + 1) - 0.5;
    return years.reduce((a, b) => (Math.abs(b.year - y) < Math.abs(a.year - y) ? b : a));
  };
  const lit = (p) => (page.kind === 'chapter' ? p.year >= page.chapter.from && p.year <= page.chapter.to : p.year === page.year);
  const every = step * 10 < 46 ? 20 : 10;
  const decades = [];
  for (let y = Math.ceil(first / every) * every; y <= last; y += every) decades.push(y);
  const middle = (y) => (y - first + 0.5) * step;
  return html`<div class="ribbon" ref=${ref} role="slider" tabindex="0" aria-label=${t('Year')} aria-valuemin=${first} aria-valuemax=${last} aria-valuenow=${page.year} aria-valuetext=${nameOf(page)}
      onPointerDown=${(e) => { e.currentTarget.setPointerCapture(e.pointerId); show(find(e).i); }}
      onPointerMove=${(e) => { const p = find(e); setOver(p); if (e.buttons) show(p.i); }} onPointerLeave=${() => setOver(null)}>
    ${W > 0 && html`
      ${years.map((p) => html`<i key=${p.id} class=${cx(lit(p) && 'on', over?.id === p.id && 'over')} style=${{ left: `${middle(p.year)}px`, width: `${clamp(step - 3, 4, 13)}px`, height: `${9 + Math.sqrt(p.photos.length / most) * 25}px` }} />`)}
      ${decades.filter((y) => middle(y) > 20 && middle(y) < W - 20).map((y) => html`<b key=${y} style=${{ left: `${middle(y)}px` }}>${y}</b>`)}
      ${over && html`<span class="ribbon__over" style=${{ left: `${clamp(middle(over.year), 70, W - 70)}px` }}>${over.year}${over.photos.length ? `, ${plural(over.photos.length, 'photograph')}` : ''}</span>`}`}
  </div>`;
}
