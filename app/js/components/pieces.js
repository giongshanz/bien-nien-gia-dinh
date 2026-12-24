// Pieces on the page. lib/pieces.js knows the shapes; this fills them with photographs, colours and words.

import { useLayoutEffect, useState } from 'preact/hooks';
import { html, cx, route } from '../lib/core.js';
import { thumb, large } from '../lib/db.js';
import { interlock, pieceStyle } from '../lib/pieces.js';

/** The inner size of an element, kept up to date. */
export function useSize(ref) {
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setSize((s) => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return size;
}

/** Is this a phone held upright (or a window as narrow as one)? The same limit as in the styles. */
export const NARROW = 760;

/**
 * Which part of a photograph a rectangle shows when it has to be cropped: the part with the people.
 * Returns the CSS position and the faces, both as fractions of the rectangle.
 */
export function framing(p, w, h) {
  const pts = p.people.filter((tg) => Number.isFinite(tg.x) && Number.isFinite(tg.y)).map((tg) => [tg.x, tg.y]);
  const k = Math.max(w / p.ratio, h); // the height of the picture once it covers the rectangle
  const [pw, ph] = [k * p.ratio, k];
  const slide = (size, box, list, rest) => {
    const over = size - box;
    if (over < 1) return 0.5;
    if (!list.length) return rest;
    const mid = (Math.min(...list) + Math.max(...list)) / 2;
    return Math.min(1, Math.max(0, (mid * size - box / 2) / over));
  };
  const ax = slide(pw, w, pts.map((q) => q[0]), 0.5);
  const ay = slide(ph, h, pts.map((q) => q[1]), 0.36);
  return {
    position: `${(ax * 100).toFixed(1)}% ${(ay * 100).toFixed(1)}%`,
    faces: pts.map(([x, y]) => [(x * pw - ax * (pw - w)) / w, (y * ph - ay * (ph - h)) / h]).filter(([x, y]) => x > -0.1 && x < 1.1 && y > -0.1 && y < 1.1),
  };
}

function Shown({ src, style }) {
  const [ready, setReady] = useState(false);
  return html`<img src=${src} alt="" decoding="async" draggable=${false} class=${ready ? '' : 'loading'} onLoad=${() => setReady(true)} style=${style} />`;
}

/** A large photograph shows its small preview until it has arrived. */
function Picture({ p, w, h, size, position }) {
  if (p.unsupported) return null;
  const style = { left: 0, top: 0, width: `${w}px`, height: `${h}px`, objectPosition: position };
  return html`<${Shown} src=${thumb(p.id)} style=${style} />${size === 'l' && html`<${Shown} src=${large(p.id)} style=${style} />`}`;
}

/**
 * What fills a piece: the picture in its whole rectangle, and folded over its edge in every knob
 * that reaches out, so that nothing of the picture itself is lost to the shape.
 */
function Fill({ w, h, pad, knobs, draw }) {
  const box = { left: `${pad}px`, top: `${pad}px`, width: `${w}px`, height: `${h}px` };
  const lap = 0.7; // the two parts overlap by a hair, or a line shows between them
  return html`<span class="piece__img" style=${box}>${draw()}</span>
    ${knobs.filter((k) => k.out).map((k) => {
      const t = Math.ceil(k.r * 1.5) + 8;
      const v = k.side === 't' || k.side === 'b';
      const at = k.at - t;
      const outer = v
        ? { left: `${pad + at}px`, width: `${2 * t}px`, height: `${pad + lap}px`, top: k.side === 'b' ? `${pad + h - lap}px` : 0 }
        : { top: `${pad + at}px`, height: `${2 * t}px`, width: `${pad + lap}px`, left: k.side === 'r' ? `${pad + w - lap}px` : 0 };
      const inner = v
        ? { left: `${-at}px`, top: k.side === 'b' ? 0 : `${pad + lap - h}px`, transform: 'scaleY(-1)' }
        : { top: `${-at}px`, left: k.side === 'r' ? 0 : `${pad + lap - w}px`, transform: 'scaleX(-1)' };
      return html`<span class="piece__img" key=${`${k.side}${Math.round(k.at)}`} style=${outer} aria-hidden="true"><span style=${{ position: 'absolute', width: `${w}px`, height: `${h}px`, ...inner }}>${draw()}</span></span>`;
    })}`;
}

/**
 * One piece. `rect` is its place, `knobs` come from interlock(). It is filled with a photograph
 * (`photo`), with whatever `draw(w, h)` returns, or with a colour. Children lie inside the part of
 * the piece that is on the page: `inset` says how much of each side is beyond the edge.
 */
export function Piece({ rect, knobs = [], gap, corner, photo, size = 's', position, draw, color, inset = [0, 0, 0, 0], href, onClick, label, class: cls, style, vt, children, ...rest }) {
  const s = pieceStyle(rect, knobs, { gap, corner });
  const paint = photo ? () => html`<${Picture} p=${photo} w=${rect.w} h=${rect.h} size=${size} position=${position} key=${photo.id} />` : draw ? () => draw(rect.w, rect.h) : null;
  const Tag = href ? 'a' : onClick ? 'button' : 'div';
  const name = vt && !(photo && route.value.query.photo === photo.id) ? vt : undefined;
  return html`<${Tag} class=${cx('piece', cls)} href=${href} type=${Tag === 'button' ? 'button' : undefined} onClick=${onClick} aria-label=${label}
      style=${{ ...s.box, ...(name && { viewTransitionName: name }), ...style }} ...${rest}>
    <span class="piece__cut" style=${{ clipPath: `path('${s.path}')`, background: color || photo?.color }}>
      ${paint && html`<${Fill} w=${rect.w} h=${rect.h} pad=${s.pad} knobs=${knobs} draw=${paint} />`}
    </span>
    ${children != null && html`<span class="piece__in" style=${{ top: `${s.pad + inset[0]}px`, right: `${s.pad + inset[1]}px`, bottom: `${s.pad + inset[2]}px`, left: `${s.pad + inset[3]}px` }}>${children}</span>`}
  </${Tag}>`;
}

/**
 * Pieces that belong together. items: rectangles ({ x, y, w, h, faces, out }) with the properties of a Piece.
 * One marked `bare` takes part in the cutting but is drawn by the page itself (its children lie on the ground).
 */
export function Pieces({ items, gap = 7, r = 25, corner = 18, mate, all, class: cls, style, ...rest }) {
  const knobs = interlock(items, { gap, r, corner, mate, all });
  return html`<div class=${cx('pieces', cls)} style=${style} ...${rest}>
    ${items.map(({ key, bare, x, y, w, h, faces, out, ...it }, i) => (bare
      ? html`<div key=${key} class=${it.class} style=${{ position: 'absolute', left: `${x + (it.inset?.[3] || 0)}px`, top: `${y + (it.inset?.[0] || 0)}px`, width: `${w - (it.inset?.[3] || 0) - (it.inset?.[1] || 0)}px`, height: `${h - (it.inset?.[0] || 0) - (it.inset?.[2] || 0)}px`, ...it.style }}>${it.children}</div>`
      : html`<${Piece} key=${key} rect=${{ x, y, w, h }} knobs=${knobs[i]} gap=${gap} corner=${corner} ...${it} />`))}
  </div>`;
}

/**
 * Words on a piece, as points that knobs keep away from (the same as faces).
 * box: [left, top, right, bottom] of the words in pixels, inside a rectangle of w by h.
 */
export function keepClear([l, t, r, b], w, h, step = 34) {
  const out = [];
  const [nx, ny] = [Math.max(1, Math.round((r - l) / step)), Math.max(1, Math.round((b - t) / step))];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) out.push([(l + ((r - l) * i) / nx) / w, (t + ((b - t) * j) / ny) / h]);
  return out;
}

/**
 * Rectangles that touch, from lines on the page: every inner side gives up half the gap, and sides on
 * the edge of the page reach past it, so that no rounding shows there.
 * [left, top, right, bottom] in page coordinates → { x, y, w, h, inset }
 */
export function cell([x0, y0, x1, y1], W, H, { gap = 7, bleed = 24 } = {}) {
  const g = gap / 2;
  const l = x0 <= 0 ? -bleed : x0 + g;
  const t = y0 <= 0 ? -bleed : y0 + g;
  const r = x1 >= W ? W + bleed : x1 - g;
  const b = y1 >= H ? H + bleed : y1 - g;
  return { x: l, y: t, w: r - l, h: b - t, inset: [Math.max(0, -t), Math.max(0, r - W), Math.max(0, b - H), Math.max(0, -l)] };
}
