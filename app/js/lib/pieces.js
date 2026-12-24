// Pieces: the one shape this app is made of. A photograph, a room or a word is a large piece with
// one or two round knobs, and neighbours fit into each other. Only geometry lives here: rectangles
// go in, outlines come out. Both sides of a cut are drawn from the same circles, so the gap between
// two pieces is the same all the way round the knob.

const DIST = 1.18; // from the cut to the middle of a knob, in knob radii
const SOFT = 0.44; // the rounding where a knob leaves the edge, in knob radii

/** How far a knob of radius r reaches past the edge of its piece. */
export const reach = (r) => r * (DIST + 1);
/** Half the length of edge that a knob of radius r needs. */
export const shoulder = (r) => r * Math.sqrt((1 + SOFT) ** 2 - (DIST - SOFT) ** 2);

const n2 = (v) => Math.round(v * 100) / 100;

/**
 * The outline of a piece as an SVG path, inside a box that is `pad` larger on every side.
 * knobs: [{ side: 't'|'r'|'b'|'l', at: distance from the piece's top or left corner, out: true|false, r }]
 */
export function outline(w, h, knobs = [], { gap = 6, corner = 12, pad = 0 } = {}) {
  const g = gap / 2;
  const c = Math.min(corner, w / 3, h / 3);
  // each side is walked clockwise: its start, its direction, its outward direction, its length
  const sides = {
    t: { x: 0, y: 0, dx: 1, dy: 0, nx: 0, ny: -1, len: w },
    r: { x: w, y: 0, dx: 0, dy: 1, nx: 1, ny: 0, len: h },
    b: { x: w, y: h, dx: -1, dy: 0, nx: 0, ny: 1, len: w },
    l: { x: 0, y: h, dx: 0, dy: -1, nx: -1, ny: 0, len: h },
  };
  let d = '';
  for (const id of ['t', 'r', 'b', 'l']) {
    const s = sides[id];
    const pt = (along, out) => `${n2(pad + s.x + s.dx * along + s.nx * out)} ${n2(pad + s.y + s.dy * along + s.ny * out)}`;
    d += d ? `A${n2(c)} ${n2(c)} 0 0 1 ${pt(c, 0)}` : `M${pt(c, 0)}`;
    const mine = knobs.filter((k) => k.side === id)
      .map((k) => ({ ...k, along: id === 'b' || id === 'l' ? s.len - k.at : k.at }))
      .sort((a, b) => a.along - b.along);
    for (const k of mine) {
      const { r, along } = k;
      const q = r * SOFT;
      const p = shoulder(r);
      const sign = k.out ? 1 : -1;
      const uf = g + sign * q; // the middle of the small rounding, measured outward
      const uk = g + sign * r * DIST; // the middle of the knob
      const rf = q + sign * g;
      const rk = r - sign * g;
      const m = rf / (q + r);
      const tx = p - p * m;
      const tu = uf + (uk - uf) * m;
      const f = k.out ? 0 : 1;
      d += `L${pt(along - p, 0)}A${n2(rf)} ${n2(rf)} 0 0 ${f} ${pt(along - tx, tu)}A${n2(rk)} ${n2(rk)} 0 1 ${1 - f} ${pt(along + tx, tu)}A${n2(rf)} ${n2(rf)} 0 0 ${f} ${pt(along + p, 0)}`;
    }
    d += `L${pt(s.len - c, 0)}`;
  }
  return `${d}A${n2(c)} ${n2(c)} 0 0 1 ${n2(pad + c)} ${n2(pad)}Z`;
}

const hash = (a, b) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Where neighbouring rectangles lock together. As few joins as it takes to make one whole of them (the
 * longest shared edges first; `all` joins every pair), each with one knob, placed as far as possible
 * from the faces either picture tells us about.
 * rects: [{ x, y, w, h, faces?: [[x, y]] in 0..1 of the rectangle, out?: number }]. The higher `out`
 * keeps its picture whole and puts its knob into the other one; equals are decided by position.
 * mate(a, b) says whether two neighbours join at all; without it they all do.
 */
export function interlock(rects, { gap = 6, r = 20, corner = 12, slack = 1.6, mate = () => true, all = false } = {}) {
  const knobs = rects.map(() => []);
  const placed = []; // the middles of the knobs so far: two of them never crowd one corner
  const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78];
  const points = rects.map((q) => (q.faces || []).map(([fx, fy]) => [q.x + fx * q.w, q.y + fy * q.h]));
  const join = (i, j, side, other, lo, hi, line, vertical) => {
    const a = rects[i];
    const b = rects[j];
    const rank = (a.out ?? 0) - (b.out ?? 0);
    const out = rank ? rank > 0 : hash(i + 1, j + 7) > 0.5;
    const into = out ? b : a; // the piece that makes room, which has to be deep enough
    let rr = Math.min(r, (vertical ? into.w : into.h) * 0.15);
    const room = hi - lo - 2 * corner - 4;
    if (room < 2 * shoulder(rr)) rr = Math.max(0, room / 2 / shoulder(1));
    if (rr < 7) return;
    const need = corner + shoulder(rr) + 2;
    let best = null;
    for (const s of spots) {
      const at = Math.min(hi - need, Math.max(lo + need, lo + (hi - lo) * s));
      const deep = line + (out ? 1 : -1) * rr * DIST;
      const [mx, my] = vertical ? [deep, at] : [at, deep];
      const near = [...points[i], ...points[j]].reduce((m, [px, py]) => Math.min(m, Math.hypot(px - mx, py - my)), Infinity);
      const crowd = placed.reduce((m, [x, y, q]) => Math.min(m, Math.hypot(x - mx, y - my) - q - rr), Infinity);
      const score = Math.min(near, rr * 7) - Math.abs(s - 0.5) * rr - (crowd < gap * 2 ? 1e4 : crowd < rr * 1.5 ? rr : 0);
      if (!best || score > best.score) best = { score, at, mx, my };
    }
    if (best.score < -5e3) return; // no room here: these two simply lie side by side
    placed.push([best.mx, best.my, rr]);
    const from = (q) => best.at - (vertical ? q.y : q.x);
    knobs[i].push({ side, at: from(a), out, r: rr });
    knobs[j].push({ side: other, at: from(b), out: !out, r: rr });
  };
  const joins = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = 0; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (i === j || !mate(a, b)) continue;
      if (Math.abs(a.x + a.w + gap - b.x) < slack) joins.push([i, j, 'r', 'l', Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h), a.x + a.w + gap / 2, true]);
      if (Math.abs(a.y + a.h + gap - b.y) < slack) joins.push([i, j, 'b', 't', Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w), a.y + a.h + gap / 2, false]);
    }
  }
  const whole = rects.map((_, i) => i); // which pieces hold together so far
  const root = (i) => (whole[i] === i ? i : root(whole[i]));
  for (const q of joins.filter((x) => x[5] - x[4] > 2 * corner).sort((p, q) => (q[5] - q[4]) - (p[5] - p[4]))) {
    if (!all && root(q[0]) === root(q[1])) continue;
    const before = knobs[q[0]].length;
    join(...q);
    if (knobs[q[0]].length > before) whole[root(q[0])] = root(q[1]);
  }
  return knobs;
}

/** Everything an element needs to be one piece: its place on the page and its outline. */
export function pieceStyle(rect, knobs, { gap = 6, corner = 12, pad } = {}) {
  const m = pad ?? Math.ceil(Math.max(0, ...knobs.filter((k) => k.out).map((k) => reach(k.r)))) + 1;
  return {
    pad: m,
    path: outline(rect.w, rect.h, knobs, { gap, corner, pad: m }),
    box: { left: `${n2(rect.x - m)}px`, top: `${n2(rect.y - m)}px`, width: `${n2(rect.w + 2 * m)}px`, height: `${n2(rect.h + 2 * m)}px` },
  };
}

/**
 * A few whole photographs as one block: nothing is cropped, and the outer sides are straight. Every way
 * of cutting the block in two, and its parts again, is tried for a few orders of the pictures (up to six).
 * ratios: width / height of each; hero: the one that should be large; least: the shortest side wanted;
 * full: the block is as wide as the page, and only about as high as H (a page that scrolls).
 * Returns [{ x, y, w, h }] in the order of the ratios, and the size of the block.
 */
export function whole(ratios, W, H, { gap = 6, hero = 0, least = 110, full = false } = {}) {
  const n = ratios.length;
  if (!n) return { rects: [], w: 0, h: 0 };
  // however a block is cut, its width is a · height + b
  const beside = (p, q) => ({ p, q, row: true, a: p.a + q.a, b: p.b + q.b + gap });
  const below = (p, q) => { const s = 1 / p.a + 1 / q.a; return { p, q, a: 1 / s, b: (p.b / p.a + q.b / q.a - gap) / s }; };
  const blocks = (ids) => {
    if (ids.length === 1) return [{ i: ids[0], a: ratios[ids[0]], b: 0 }];
    const out = [];
    for (let k = 1; k < ids.length; k++) for (const p of blocks(ids.slice(0, k))) for (const q of blocks(ids.slice(k))) out.push(beside(p, q), below(p, q));
    return out;
  };
  const put = (node, x, y, w, h, rects) => {
    if (node.i !== undefined) { rects[node.i] = { x, y, w, h }; return rects; }
    const first = node.row ? node.p.a * h + node.p.b : (w - node.p.b) / node.p.a;
    if (node.row) { put(node.p, x, y, first, h, rects); put(node.q, x + first + gap, y, w - first - gap, h, rects); }
    else { put(node.p, x, y, w, first, rects); put(node.q, x, y + first + gap, w, h - first - gap, rects); }
    return rects;
  };
  const ids = ratios.map((_, i) => i);
  let best = null;
  for (let turn = 0; turn < n; turn++) { // the order in time, begun at any of them
    for (const node of blocks([...ids.slice(turn), ...ids.slice(0, turn)])) {
      const h = full ? (W - node.b) / node.a : Math.min(H, (W - node.b) / node.a);
      const w = node.a * h + node.b;
      if (!(h > 0 && w > 0)) continue;
      const rects = put(node, 0, 0, w, h, []);
      const area = rects.map((r) => Math.max(0, r.w) * Math.max(0, r.h));
      const sum = area.reduce((s, v) => s + v, 0);
      const small = rects.reduce((s, r) => s + Math.max(0, 1 - Math.min(r.w, r.h) / least), 0);
      const score = (full ? 1 - Math.abs(h - H) / H : sum / (W * H)) - small * 0.6 - Math.max(0, Math.min(1, 1.7 / n) - area[hero] / sum) * 0.6 - turn * 0.012;
      if (!best || score > best.score) best = { score, rects, w, h };
    }
  }
  return { rects: best.rects, w: best.w, h: best.h };
}
