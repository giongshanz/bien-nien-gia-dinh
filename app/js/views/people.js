// The people: everybody's face, one row for every generation, neighbours fitting into each other.
// Point at someone and their closest family stays lit. The family tree is the other way to look.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, cx, route, setQuery, go } from '../lib/core.js';
import { db, lifeSpan, updateLibrary, create, toast, person as getPerson, firstName, nameInside, large, thumb } from '../lib/db.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Portrait, relationText, Modal, plural, faceCrop } from '../components/ui.js';
import { Pieces, useSize, NARROW } from '../components/pieces.js';
import { DateField } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { t, lang } from '../lib/i18n.js';
import { fit } from '../lib/fit.js';

export function People() {
  const d = db();
  const tree = route.value.query.view === 'tree';
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState(null); // the person pointed at
  const phone = window.innerWidth < NARROW; // there the person appears on a card, and the top stays as it is
  return html`<div class=${cx('page people', tree && 'people--tree')}>
    <header class="people__side">
      <${Told} id=${tree || phone ? null : who} tree=${tree} />
      <div class="people__tools">
        ${d.peopleList.length > 0 && html`<div class="segmented" role="tablist">
          <button role="tab" aria-selected=${!tree} onClick=${() => setQuery({ view: null, focus: null })}>${t('Faces')}</button>
          <button role="tab" aria-selected=${tree} onClick=${() => setQuery({ view: 'tree' })}>${t('Tree')}</button>
        </div>`}
        <button class=${phone ? 'icon-btn people__add' : 'btn'} onClick=${() => setAdding(true)} aria-label=${t('Add a person')}><${Icon} name="plus" />${!phone && t('Add a person')}</button>
      </div>
    </header>
    ${tree ? html`<${Tree} />` : html`<${Faces} who=${who} setWho=${setWho} />`}
    ${!tree && d.peopleList.length > 1 && html`<${Perspective} />`}
    ${adding && html`<${NewPerson} onClose=${() => setAdding(false)} />`}
  </div>`;
}

function Perspective() {
  const d = db();
  return html`<label class="perspective">
    <span>${t('Call everyone the way this person does')}</span>
    <select class="select" value=${d.perspective || ''} onChange=${(e) => updateLibrary({ perspective: e.currentTarget.value || null })}>
      <option value="">${t('No one in particular')}</option>
      ${d.peopleList.map((p) => html`<option value=${p.id}>${p.name}</option>`)}
    </select>
  </label>`;
}

const listed = (ids) => {
  const names = ids.map((id) => nameInside(getPerson(id)));
  const and = lang.value === 'vi' ? ' và ' : ' and ';
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`;
};

/** Who somebody is to the people around them: "Vợ của Khải, mẹ của Minh, Lan và Hùng". */
export function kinText(id) {
  const g = db().graph;
  const sex = g.gender(id);
  const parts = [];
  const add = (ids, words) => { if (ids.length) parts.push(words(listed(ids))[sex] || words(listed(ids)).other); };
  add(g.partners(id), (names) => ({ female: t('wife of {names}', { names }), male: t('husband of {names}', { names }), other: t('partner of {names}', { names }) }));
  add(g.parents(id), (names) => ({ female: t('daughter of {names}', { names }), male: t('son of {names}', { names }), other: t('child of {names}', { names }) }));
  add(g.children(id), (names) => ({ female: t('mother of {names}', { names }), male: t('father of {names}', { names }), other: t('parent of {names}', { names }) }));
  if (!parts.length) add(g.siblings(id), (names) => ({ female: t('sister of {names}', { names }), male: t('brother of {names}', { names }), other: t('sibling of {names}', { names }) }));
  const s = parts.join(', ');
  return s ? `${s[0].toUpperCase()}${s.slice(1)}.` : '';
}

const years = (p) => lifeSpan(p).replace(/^\p{Lu}/u, (c) => c.toLowerCase());

/** The words beside the faces: the whole family, or the person pointed at. */
function Told({ id, tree }) {
  const d = db();
  const ref = useRef();
  const size = useSize(ref);
  const p = id && getPerson(id);
  const gens = new Set(d.gens.values()).size;
  const n = d.byPerson.get(id)?.length || 0;
  const title = p ? firstName(p) : t('The whole family');
  const phone = window.innerWidth < NARROW;
  const low = tree || phone; // one line when there is little room above the faces
  const big = size ? fit(title, phone ? size.w - 100 : size.w, 190, { max: low ? 60 : p ? 150 : 104, min: 30, lines: low ? 1 : 2, leading: 1 }) : null;
  return html`<div class="people__told" ref=${ref} aria-live="polite">
    ${big && html`<h1 class="big" key=${title} style=${{ fontSize: `${big.size}px`, lineHeight: 1 }}>${big.rows.map((row) => html`<span class="line">${row}</span>`)}</h1>`}
    ${p ? html`<p class="people__full">${p.name}, ${years(p)}</p>
        ${relationText(id) && html`<p class="people__rel">${relationText(id)}</p>`}
        <p>${kinText(id)}</p>${n > 0 && html`<p>${plural(n, 'photograph')}</p>`}`
      : tree && phone ? html`<p>${t('Tap anyone to put them in the middle.')}</p>`
      : d.peopleList.length > 0 && html`<p class="people__full">${plural(d.peopleList.length, 'person', 'people')}${gens > 1 ? `, ${t('{n} generations', { n: gens })}` : ''}.</p>
        ${!tree && d.peopleList.length > 1 && html`<p class="people__hint">${low ? t('Tap anyone and their closest family stays lit.') : t('Point at anyone and their closest family stays lit.')}</p>`}`}
  </div>`;
}

/** One row for every generation, oldest first; couples stand next to each other. */
function rowsOf(d) {
  const rows = new Map();
  const placed = new Set();
  const put = (g, p) => {
    if (!p || placed.has(p.id)) return;
    placed.add(p.id);
    if (!rows.has(g)) rows.set(g, []);
    rows.get(g).push(p);
  };
  for (const p of d.peopleList) {
    const g = d.gens.get(p.id) ?? 0;
    put(g, p);
    for (const id of d.graph.partners(p.id)) if ((d.gens.get(id) ?? 0) === g) put(g, d.people.get(id));
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]);
}

function Faces({ who, setWho }) {
  const d = db();
  const ref = useRef();
  const size = useSize(ref);
  const g = d.graph;
  const near = who ? new Set([who, ...g.partners(who), ...g.parents(who), ...g.children(who), ...g.siblings(who)]) : null;
  if (!d.peopleList.length) {
    return html`<div class="empty"><h2 class="empty__title">${t('No one yet')}</h2><p class="empty__text">${t('People appear here when you name them in a photograph, or add them yourself.')}</p></div>`;
  }
  const phone = window.innerWidth < NARROW;
  const gap = phone ? 5 : 7;
  const W = size?.w || 0;
  const cols = Math.max(3, Math.floor((W + gap) / ((phone ? 104 : 158) + gap)));
  const w = Math.min(phone ? 170 : 200, Math.floor((W - gap * (cols - 1)) / cols));
  const h = Math.round(w * 1.18);
  return html`<div class="faces" ref=${ref} onPointerLeave=${(e) => e.pointerType === 'mouse' && setWho(null)}>
    ${W > 0 && rowsOf(d).map(([gen, list]) => {
      const born = list.map((p) => E.year(p.born)).filter((y) => y != null);
      const lines = [];
      for (let i = 0; i < list.length; i += cols) lines.push(list.slice(i, i + cols));
      return html`<section class="generation" key=${gen}>
        <h2 class="generation__name">${t('Generation {n}', { n: gen + 1 })}${born.length > 0 && html`<span>${Math.min(...born) === Math.max(...born) ? t('born {year}', { year: born[0] }) : t('born {from}–{to}', { from: Math.min(...born), to: Math.max(...born) })}</span>`}</h2>
        ${lines.map((row) => html`<div class="faces__row" key=${row[0].id}>
          <${Pieces} gap=${gap} r=${phone ? 11 : 17} corner=${phone ? 14 : 20} style=${{ height: `${h}px` }}
            items=${row.map((p, i) => face(p, { x: i * (w + gap), y: 0, w, h }, { near, setWho, phone }))} />
          <div class="faces__names" style=${{ gridTemplateColumns: `repeat(${row.length}, ${w}px)`, columnGap: `${gap}px` }}>
            ${row.map((p) => html`<a href=${`/people/${p.id}`} key=${p.id} class=${cx('faces__name', near && !near.has(p.id) && 'dim')} tabindex="-1" onPointerEnter=${(e) => e.pointerType === 'mouse' && setWho(p.id)}>
              <span class="faces__first">${firstName(p)}</span><span class="faces__rel">${relationText(p.id).replace(/^Your /, '') || lifeSpan(p)}</span></a>`)}
          </div>
        </div>`)}
      </section>`;
    })}
    ${phone && who && html`<${Card} id=${who} onClose=${() => setWho(null)} />`}
  </div>`;
}

/** One face as a piece. A mouse opens the person at once; a finger first lights the family up. */
function face(p, rect, { near, setWho, phone }) {
  const pt = p.portrait;
  const ph = pt?.photoId ? db().byId.get(pt.photoId) : null;
  const seen = ph && !ph.unsupported;
  const draw = seen ? (w, h) => {
    const at = faceCrop(ph.ratio, pt, w, h, 0.43);
    return html`<img src=${at.height > 560 ? large(ph.id) : thumb(ph.id)} alt="" decoding="async" draggable=${false} style=${{ width: `${at.width}px`, height: `${at.height}px`, left: `${at.left}px`, top: `${at.top}px` }} />`;
  } : undefined;
  return {
    key: p.id, ...rect, draw, color: seen ? ph.color : 'var(--soft-2)', faces: [[0.5, 0.42], [0.3, 0.42], [0.7, 0.42]],
    href: `/people/${p.id}`, label: p.name, vt: `face-${p.id}`, class: cx('face', near && !near.has(p.id) && 'dim'),
    onClick: phone ? (e) => { e.preventDefault(); setWho((was) => (was === p.id ? null : p.id)); } : undefined,
    onPointerEnter: (e) => { if (e.pointerType === 'mouse') setWho(p.id); },
    onFocus: () => !phone && setWho(p.id),
    children: seen ? undefined : html`<span class="face__letter">${firstName(p)[0]}</span>`,
  };
}

/** On a phone, the person that was touched, above the way to the other rooms. */
function Card({ id, onClose }) {
  const p = getPerson(id);
  useEffect(() => {
    const away = (e) => { if (!e.target.closest('.face, .who, .strip')) onClose(); };
    document.addEventListener('click', away);
    return () => document.removeEventListener('click', away);
  }, []);
  return html`<div class="who" role="status">
    <span class="who__name">${firstName(p)}</span>
    <span class="who__full">${p.name}, ${years(p)}</span>
    <span>${[relationText(id), kinText(id)].filter(Boolean).join('. ')}</span>
    <a class="btn btn--primary" href=${`/people/${id}`}>${t("Open {name}'s page", { name: nameInside(p) })}</a>
  </div>`;
}

// ---- the tree -------------------------------------------------------------------------------

const CW = 148;
const CH = 184;
const GAPX = 22;
const STEP = CW + GAPX;
const FACE = 84;

const lived = (p) => {
  const [from, to] = [E.year(p.born), E.year(p.died)];
  if (from == null && to == null) return '';
  return to == null ? t('born {year}', { year: from }) : `${from ?? '?'}–${to}`;
};

/** A line from one point to another: down, across just above the target, down again, with soft corners. */
function branch(x, y, tx, ty) {
  const mid = ty - 17;
  if (Math.abs(tx - x) < 2) return `M${x} ${y} V${ty - 6}`;
  const r = Math.min(12, Math.abs(tx - x) / 2);
  const d = Math.sign(tx - x);
  return `M${x} ${y} V${mid - r} Q${x} ${mid} ${x + d * r} ${mid} H${tx - d * r} Q${tx} ${mid} ${tx} ${ty - 6}`;
}

function Tree() {
  const d = db();
  const g = d.graph;
  const focusId = route.value.query.focus && d.people.has(route.value.query.focus) ? route.value.query.focus : d.perspective || d.peopleList[0]?.id;
  if (!focusId) return null;
  const nodes = new Map();
  const links = [];
  const place = (id, x, y, role) => { if (!nodes.has(id)) nodes.set(id, { id, x, y, role }); };

  // ancestors: every branch as wide as its oldest row, father's side on the left
  const above = (id, depth) => (depth > 3 ? [] : [...g.parents(id)].sort((a, b) => (g.gender(a) === 'female') - (g.gender(b) === 'female')));
  const width = (id, depth) => above(id, depth).reduce((n, p) => n + width(p, depth + 1), 0) || 1;
  const older = [];
  const up = (id, depth, left) => {
    const ps = above(id, depth);
    if (!ps.length) return left + STEP / 2;
    const xs = [];
    for (const p of ps) {
      const x = up(p, depth + 1, left);
      xs.push(x);
      older.push([p, x, -depth * CH]);
      left += width(p, depth + 1) * STEP;
    }
    links.push({ parents: ps, child: id });
    return (xs[0] + xs[xs.length - 1]) / 2;
  };
  const middle = up(focusId, 1, 0);
  place(focusId, 0, 0, 'focus');
  for (const [id, x, y] of older) place(id, x - middle, y, 'ancestor');

  // partners beside, siblings to the left
  const partners = g.partners(focusId);
  partners.forEach((pid, i) => place(pid, (i + 1) * STEP, 0, 'partner'));
  const sibs = g.siblings(focusId);
  sibs.forEach((sid, i) => place(sid, -(i + 1) * STEP, 0, 'sibling'));
  if (sibs.length && g.parents(focusId).length) links.push({ parents: g.parents(focusId), child: null, siblings: sibs });

  // descendants: laid out by how many leaves each branch has
  // a branch is as wide as its leaves; a descendant shown with a partner needs two places
  const leaves = (id, depth) => {
    const own = depth > 0 && depth < 3 && g.partners(id).length ? 2 : 1;
    if (depth >= 3 || !g.children(id).length) return own;
    return Math.max(own, g.children(id).reduce((n, c) => n + leaves(c, depth + 1), 0));
  };
  const down = (id, depth, left) => {
    if (depth >= 3) return;
    let cursor = left;
    const kids = g.children(id);
    for (const c of kids) {
      const w = leaves(c, depth + 1) * STEP;
      const cps = g.partners(c);
      const withPartner = depth + 1 < 3 && cps.length && !nodes.has(cps[0]);
      const cxp = cursor + w / 2 - (withPartner ? STEP / 2 : 0);
      place(c, cxp, (depth + 1) * CH, 'descendant');
      if (withPartner) place(cps[0], cxp + STEP, (depth + 1) * CH, 'partner');
      down(c, depth + 1, cursor);
      cursor += w;
    }
    if (kids.length) links.push({ parents: [id, ...g.partners(id).filter((p) => nodes.has(p) && g.children(p).includes(kids[0]))], child: null, kids });
  };
  const kidsWidth = g.children(focusId).reduce((n, c) => n + leaves(c, 1), 0) * STEP;
  down(focusId, 0, (partners.length ? STEP / 2 : 0) - kidsWidth / 2);

  const all = [...nodes.values()];
  const minX = Math.min(...all.map((n) => n.x)) - CW / 2 - 20;
  const maxX = Math.max(...all.map((n) => n.x)) + CW / 2 + 20;
  const minY = Math.min(...all.map((n) => n.y)) - 20;
  const maxY = Math.max(...all.map((n) => n.y)) + CH;
  const W = maxX - minX;
  const H = maxY - minY;
  const at = (n) => ({ x: n.x - minX, y: n.y - minY });
  const paths = [];
  for (const l of links) {
    const ps = l.parents.map((id) => nodes.get(id)).filter(Boolean);
    if (!ps.length) continue;
    const px = ps.reduce((s, n) => s + at(n).x, 0) / ps.length;
    const py = at(ps[0]).y + (ps.length > 1 ? FACE / 2 : FACE + 62); // from between two faces, or from below one person's words
    const targets = l.kids ? l.kids : l.siblings ? [focusId, ...l.siblings] : [l.child];
    for (const tg of targets) {
      const n = nodes.get(tg);
      if (!n) continue;
      paths.push(branch(px, py, at(n).x, at(n).y));
    }
    if (ps.length === 2) paths.push(`M${at(ps[0]).x} ${at(ps[0]).y + FACE / 2} H${at(ps[1]).x}`);
  }
  for (const pid of partners) {
    const a = at(nodes.get(focusId));
    const b = at(nodes.get(pid));
    paths.push(`M${a.x} ${a.y + FACE / 2} H${b.x}`);
  }
  const focus = getPerson(focusId);
  return html`<div class="tree-wrap" ref=${(el) => { // the person in the middle is in the middle of the window too
    if (!el || el.dataset.focus === focusId) return;
    el.dataset.focus = focusId;
    const c = at(nodes.get(focusId));
    const tree = el.querySelector('.tree');
    el.scrollLeft = c.x + tree.offsetLeft - el.clientWidth / 2;
    el.scrollTop = c.y + CH / 2 - el.clientHeight * 0.6; // only a phone scrolls the tree up and down by itself
  }}>
    <p class="tree__about">${t('{name} is in the middle.', { name: focus.name })} ${t('Tap anyone else to put them there.')}</p>
    <div class="tree" style=${{ width: `${W}px`, height: `${H}px` }}>
      <svg class="tree__lines" width=${W} height=${H} aria-hidden="true">${paths.map((p) => html`<path d=${p} />`)}</svg>
      ${all.map((n) => {
        const p = getPerson(n.id);
        const c = at(n);
        return html`<button class=${`tnode tnode--${n.role}`} key=${n.id} style=${{ left: `${c.x - CW / 2}px`, top: `${c.y}px`, width: `${CW}px`, viewTransitionName: `tnode-${n.id}` }}
            onClick=${() => (n.role === 'focus' ? go(`/people/${n.id}`) : setQuery({ focus: n.id }, { transition: true }))} title=${n.role === 'focus' ? t("Open {name}'s life", { name: p.name }) : t('Centre the tree on {name}', { name: p.name })}>
          <${Portrait} person=${p} size=${FACE} round />
          <span class="tnode__name">${firstName(p)}</span>
          <span class="tnode__years num">${lived(p)}</span>
          ${n.role !== 'focus' && html`<span class="tnode__rel">${relationText(n.id).replace(/^Your /, '')}</span>`}
        </button>`;
      })}
    </div>
  </div>`;
}

function NewPerson({ onClose }) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState('');
  const [born, setBorn] = useState(null);
  const save = async () => {
    if (!name.trim()) return;
    const rec = await create('people', { name: name.trim(), gender, born });
    toast(t('{name} is in the family now', { name: rec.name }));
    onClose();
    go(`/people/${rec.id}`);
  };
  return html`<${Modal} title=${t('Add a person')} onClose=${onClose}
      foot=${html`<span class="spacer" /><button class="btn" onClick=${onClose}>${t('Cancel')}</button><button class="btn btn--primary" disabled=${!name.trim()} onClick=${save}>${t('Add')}</button>`}>
    <div class="stack" style=${{ gap: '18px' }}>
      <label class="field"><span class="field__label">${t('Full name')}</span><input class="input input--display" value=${name} onInput=${(e) => setName(e.currentTarget.value)} placeholder="Nguyễn Thị …" /></label>
      <label class="field"><span class="field__label">${t('Gender')}</span>
        <select class="select" value=${gender} onChange=${(e) => setGender(e.currentTarget.value)}>
          <option value="">${t('Not specified')}</option><option value="female">${t('Female')}</option><option value="male">${t('Male')}</option>
        </select><span class="field__hint">${t('Only used for words such as “grandmother” or “bà nội”.')}</span></label>
      <${DateField} label=${t('Born')} value=${born} onSave=${setBorn} placeholder=${t('e.g. 1935, c. 1930, the 1930s')} />
    </div>
  </${Modal}>`;
}
