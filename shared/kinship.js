// Family relationships: who is who to whom, in English and in Vietnamese kinship terms.
// Relations are simple facts: { type: 'parent', a: parentId, b: childId } and
// { type: 'partner', a, b }. Everything else (siblings, cousins, in-laws) is derived.

import { mid } from './edtf.js';

export function buildGraph(people, relations) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const parents = new Map();
  const children = new Map();
  const partners = new Map();
  const push = (map, k, v) => {
    if (!map.has(k)) map.set(k, []);
    if (!map.get(k).includes(v)) map.get(k).push(v);
  };
  for (const r of relations) {
    if (!byId.has(r.a) || !byId.has(r.b)) continue;
    if (r.type === 'parent') {
      push(parents, r.b, r.a);
      push(children, r.a, r.b);
    } else if (r.type === 'partner') {
      push(partners, r.a, r.b);
      push(partners, r.b, r.a);
    }
  }
  const born = (id) => mid(byId.get(id)?.born) ?? null;
  const sortByBirth = (ids) => [...ids].sort((x, y) => (born(x) ?? 9999) - (born(y) ?? 9999));
  for (const [k, v] of children) children.set(k, sortByBirth(v));
  return {
    byId,
    parents: (id) => parents.get(id) || [],
    children: (id) => children.get(id) || [],
    partners: (id) => partners.get(id) || [],
    siblings(id) {
      const set = new Set();
      for (const p of parents.get(id) || []) for (const c of children.get(p) || []) if (c !== id) set.add(c);
      return sortByBirth(set);
    },
    born,
    gender: (id) => byId.get(id)?.gender || '',
  };
}

/** Ancestors of `id` with distance and the chain of people from `id` up to them. */
function ancestors(g, id) {
  const out = new Map([[id, { dist: 0, chain: [id] }]]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift();
    const { dist, chain } = out.get(cur);
    for (const p of g.parents(cur)) {
      if (!out.has(p)) {
        out.set(p, { dist: dist + 1, chain: [...chain, p] });
        queue.push(p);
      }
    }
  }
  return out;
}

function bloodLink(g, from, to) {
  const A = ancestors(g, from);
  const B = ancestors(g, to);
  let best = null;
  for (const [anc, a] of A) {
    const b = B.get(anc);
    if (!b) continue;
    const score = a.dist + b.dist;
    if (!best || score < best.score || (score === best.score && a.dist < best.a)) {
      best = { anc, a: a.dist, b: b.dist, score, upChain: a.chain, downChain: b.chain };
    }
  }
  return best;
}

const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const TIMES = ['', 'once', 'twice', 'three times', 'four times', 'five times'];
const word = (gender, male, female, neutral) => (gender === 'male' ? male : gender === 'female' ? female : neutral);
const greats = (n) => (n <= 0 ? '' : n === 1 ? 'great-' : `${'great-'.repeat(n)}`);

function bloodLabelEn(g, link, to) {
  const { a, b } = link;
  const gen = g.gender(to);
  const viaParent = link.upChain[1];
  const side = a >= 2 && viaParent ? word(g.gender(viaParent), 'paternal ', 'maternal ', '') : '';
  if (a === 0 && b === 0) return 'you';
  if (a === 0) {
    if (b === 1) return word(gen, 'son', 'daughter', 'child');
    return `${greats(b - 2)}${word(gen, 'grandson', 'granddaughter', 'grandchild')}`;
  }
  if (b === 0) {
    if (a === 1) return word(gen, 'father', 'mother', 'parent');
    return `${side}${greats(a - 2)}${word(gen, 'grandfather', 'grandmother', 'grandparent')}`;
  }
  if (a === 1 && b === 1) {
    const shared = g.parents(link.upChain[0]).filter((p) => g.parents(to).includes(p)).length;
    const half = shared === 1 && g.parents(link.upChain[0]).length === 2 && g.parents(to).length === 2 ? 'half-' : '';
    return `${half}${word(gen, 'brother', 'sister', 'sibling')}`;
  }
  if (a === 1) return `${greats(b - 2)}${word(gen, 'nephew', 'niece', 'nephew or niece')}`;
  if (b === 1) return `${side}${greats(a - 2)}${word(gen, 'uncle', 'aunt', 'aunt or uncle')}`;
  const degree = Math.min(a, b) - 1;
  const removed = Math.abs(a - b);
  return `${side}${ORD[degree] || `${degree}th`} cousin${removed ? ` ${TIMES[removed] || `${removed} times`} removed` : ''}`;
}

// Vietnamese kinship terms (northern usage), only where they are unambiguous.
function olderThan(g, x, y) {
  const bx = g.born(x);
  const by = g.born(y);
  if (bx == null || by == null) return null;
  return bx < by;
}

function bloodLabelVi(g, link, from, to) {
  const { a, b } = link;
  const gen = g.gender(to);
  const viaParent = link.upChain[1];
  const paternal = viaParent ? g.gender(viaParent) === 'male' : null;
  if (a === 0 && b === 0) return '';
  if (a === 0) {
    if (b === 1) return word(gen, 'con trai', 'con gái', 'con');
    const viaChild = link.downChain[link.downChain.length - 2];
    const side = g.gender(viaChild) === 'male' ? ' nội' : g.gender(viaChild) === 'female' ? ' ngoại' : '';
    if (b === 2) return `cháu${side}`;
    if (b === 3) return 'chắt';
    return 'chút';
  }
  if (b === 0) {
    if (a === 1) return word(gen, 'bố', 'mẹ', '');
    const side = paternal === null ? '' : paternal ? ' nội' : ' ngoại';
    if (a === 2) return word(gen, `ông${side}`, `bà${side}`, '');
    if (a === 3) return word(gen, `cụ ông${side ? ` (bên${side})` : ''}`, `cụ bà${side ? ` (bên${side})` : ''}`, 'cụ');
    return 'kỵ';
  }
  if (a === 1 && b === 1) {
    const older = olderThan(g, to, from);
    if (older === null) return word(gen, 'anh/em trai', 'chị/em gái', 'anh chị em');
    return older ? word(gen, 'anh trai', 'chị gái', 'anh/chị') : word(gen, 'em trai', 'em gái', 'em');
  }
  if (a === 1) return 'cháu';
  if (a === 2 && b === 1) {
    const parent = link.upChain[1];
    const older = olderThan(g, to, parent);
    if (older) return 'bác';
    if (paternal === null) return '';
    if (paternal) return word(gen, older === null ? 'chú/bác' : 'chú', 'cô', '');
    return word(gen, 'cậu', 'dì', '');
  }
  if (a === 3 && b === 1) return word(gen, 'ông', 'bà', '') + (paternal === null ? '' : paternal ? ' (bên nội)' : ' (bên ngoại)');
  if (a >= 2 && b >= 2) {
    // Cousins rank by the birth order of the siblings their lines descend from, not by their own age.
    const fromLine = link.upChain[a - 1];
    const toLine = link.downChain[b - 1];
    const older = olderThan(g, toLine, fromLine);
    if (older === null) return a === b ? 'anh chị em họ' : '';
    if (a === b) return older ? word(gen, 'anh họ', 'chị họ', 'anh/chị họ') : 'em họ';
    return older && b < a ? word(gen, 'chú/bác họ', 'cô/bác họ', 'họ hàng') : 'cháu họ';
  }
  return '';
}

function partnerWord(g, id) {
  return word(g.gender(id), 'husband', 'wife', 'partner');
}

/**
 * How is `to` related to `from`?
 * @returns {{en: string, vi: string, kind: 'self'|'blood'|'marriage'} | null}
 */
export function relate(g, from, to) {
  if (!from || !to || !g.byId.has(from) || !g.byId.has(to)) return null;
  if (from === to) return { en: 'you', vi: '', kind: 'self' };
  const link = bloodLink(g, from, to);
  if (link) return { en: bloodLabelEn(g, link, to), vi: bloodLabelVi(g, link, from, to), kind: 'blood' };

  const gen = g.gender(to);
  const fromGender = g.gender(from);
  if (g.partners(from).includes(to)) {
    return { en: partnerWord(g, to), vi: word(gen, 'chồng', 'vợ', ''), kind: 'marriage' };
  }
  // `to` is the partner of one of my blood relatives
  for (const r of g.partners(to)) {
    const l = bloodLink(g, from, r);
    if (!l) continue;
    const { a, b } = l;
    if (a === 1 && b === 0) return { en: word(gen, 'stepfather', 'stepmother', 'step-parent'), vi: word(gen, 'bố dượng', 'mẹ kế', ''), kind: 'marriage' };
    if (a === 0 && b === 1) return { en: word(gen, 'son-in-law', 'daughter-in-law', 'child-in-law'), vi: word(gen, 'con rể', 'con dâu', ''), kind: 'marriage' };
    if (a === 0 && b === 2) return { en: word(gen, 'grandson-in-law', 'granddaughter-in-law', 'grandchild-in-law'), vi: word(gen, 'cháu rể', 'cháu dâu', ''), kind: 'marriage' };
    if (a === 2 && b === 0) return { en: `step-${word(gen, 'grandfather', 'grandmother', 'grandparent')}`, vi: '', kind: 'marriage' };
    if (a === 1 && b === 1) {
      const older = olderThan(g, r, from);
      const vi = older === null ? '' : older ? word(gen, 'anh rể', 'chị dâu', '') : word(gen, 'em rể', 'em dâu', '');
      return { en: word(gen, 'brother-in-law', 'sister-in-law', 'sibling-in-law'), vi, kind: 'marriage' };
    }
    if (a === 2 && b === 1) {
      const relativeVi = bloodLabelVi(g, l, from, r);
      const vi = { 'chú': 'thím', 'cậu': 'mợ', 'cô': 'chú', 'dì': 'chú', 'bác': 'bác' }[relativeVi] || '';
      return { en: `${word(gen, 'uncle', 'aunt', 'aunt or uncle')} by marriage`, vi, kind: 'marriage' };
    }
    return { en: `${bloodLabelEn(g, l, r)}'s ${partnerWord(g, to)}`, vi: '', kind: 'marriage' };
  }
  // `to` is a blood relative of my partner
  for (const p of g.partners(from)) {
    const l = bloodLink(g, p, to);
    if (!l) continue;
    const { a, b } = l;
    const viaVi = fromGender === 'female' ? 'chồng' : fromGender === 'male' ? 'vợ' : '';
    if (a === 1 && b === 0) return { en: word(gen, 'father-in-law', 'mother-in-law', 'parent-in-law'), vi: viaVi ? word(gen, `bố ${viaVi}`, `mẹ ${viaVi}`, '') : '', kind: 'marriage' };
    if (a === 0 && b === 1) return { en: word(gen, 'stepson', 'stepdaughter', 'stepchild'), vi: 'con riêng', kind: 'marriage' };
    if (a === 1 && b === 1) {
      const older = olderThan(g, to, p);
      const vi = viaVi && older !== null ? `${older ? word(gen, 'anh', 'chị', 'anh/chị') : 'em'} ${viaVi}` : '';
      return { en: word(gen, 'brother-in-law', 'sister-in-law', 'sibling-in-law'), vi, kind: 'marriage' };
    }
    return { en: `${partnerWord(g, p)}'s ${bloodLabelEn(g, l, to)}`, vi: '', kind: 'marriage' };
  }
  return null;
}

/**
 * Generation index for every person (0 = oldest known). Children sit one generation below their
 * parents, partners share a generation, and people whose own parents are unknown are pulled down
 * to sit just above their children (otherwise every couple without recorded parents would land
 * in the top row).
 */
export function generations(g) {
  const ids = [...g.byId.keys()];
  const gen = new Map(ids.map((id) => [id, 0]));
  const raise = (id, v) => {
    if (gen.get(id) < v) { gen.set(id, v); return true; }
    return false;
  };
  for (let iter = 0; iter < 60; iter++) {
    let changed = false;
    for (const id of ids) {
      for (const p of g.parents(id)) changed = raise(id, gen.get(p) + 1) || changed;
      for (const q of g.partners(id)) {
        const m = Math.max(gen.get(id), gen.get(q));
        changed = raise(id, m) || changed;
        changed = raise(q, m) || changed;
      }
      if (!g.parents(id).length) {
        const kids = g.children(id);
        if (kids.length) changed = raise(id, Math.max(...kids.map((c) => gen.get(c))) - 1) || changed;
      }
    }
    if (!changed) break;
  }
  const min = Math.min(...gen.values());
  if (min > 0) for (const id of ids) gen.set(id, gen.get(id) - min);
  return gen;
}

export function family(g, id) {
  return {
    parents: g.parents(id),
    partners: g.partners(id),
    children: g.children(id),
    siblings: g.siblings(id),
  };
}
