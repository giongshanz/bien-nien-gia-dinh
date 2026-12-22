// The People: a portrait gallery arranged by generation, and a family tree centred on one person.

import { useState } from 'preact/hooks';
import { html, route, setQuery, go } from '../lib/core.js';
import { db, lifeSpan, updateLibrary, create, toast, person as getPerson, firstName } from '../lib/db.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Portrait, relationText, Modal, plural } from '../components/ui.js';
import { DateField } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { roman } from '../lib/curate.js';
import { t } from '../lib/i18n.js';

export function People() {
  const d = db();
  const view = route.value.query.view === 'tree' ? 'tree' : 'faces';
  const [adding, setAdding] = useState(false);
  const gens = new Set(d.gens.values()).size;
  return html`<div class="page people">
    <div class="page__head">
      <div>
        <div class="label page__kicker">${t('The People')}</div>
        <h1 class="display">${plural(d.peopleList.length, 'life', 'lives')}</h1>
        <p class="lead" style=${{ margin: '14px 0 0' }}>${gens > 1 ? t('{n} generations, ', { n: gens }) : ''}${t('{n} of them seen in photographs.', { n: d.byPerson.size })}</p>
      </div>
      <div class="stack" style=${{ alignItems: 'flex-end' }}>
        <${Perspective} />
        <div class="row">
          <div class="segmented" role="tablist">
            <button role="tab" aria-selected=${view === 'faces'} onClick=${() => setQuery({ view: null })}><${Icon} name="faces" size=${16} />${t('Faces')}</button>
            <button role="tab" aria-selected=${view === 'tree'} onClick=${() => setQuery({ view: 'tree' })}><${Icon} name="tree" size=${16} />${t('Tree')}</button>
          </div>
          <button class="btn" onClick=${() => setAdding(true)}><${Icon} name="plus" size=${16} />${t('Add a person')}</button>
        </div>
      </div>
    </div>
    ${view === 'faces' ? html`<${Faces} />` : html`<${Tree} />`}
    ${adding && html`<${NewPerson} onClose=${() => setAdding(false)} />`}
  </div>`;
}

function Perspective() {
  const d = db();
  return html`<label class="perspective">
    <span class="label">${t('Seen through the eyes of')}</span>
    <select class="select select--quiet" value=${d.perspective || ''} onChange=${(e) => updateLibrary({ perspective: e.currentTarget.value || null })}>
      <option value="">${t('No one in particular')}</option>
      ${d.peopleList.map((p) => html`<option value=${p.id}>${p.name}</option>`)}
    </select>
  </label>`;
}

function Faces() {
  const d = db();
  const rows = new Map();
  for (const p of d.peopleList) {
    const g = d.gens.get(p.id) ?? 0;
    if (!rows.has(g)) rows.set(g, []);
    rows.get(g).push(p);
  }
  if (!d.peopleList.length) {
    return html`<div class="empty"><h2 class="empty__title">${t('No one yet')}</h2><p class="empty__text">${t('People enter the archive when you name them in a photograph, or add them here.')}</p></div>`;
  }
  return html`<div class="generations">
    ${[...rows.keys()].sort((a, b) => a - b).map((g) => {
      const list = rows.get(g);
      const years = list.map((p) => E.year(p.born)).filter((y) => y != null);
      return html`<section class="generation" key=${g}>
        <header class="generation__head">
          <span class="generation__num">${roman(g + 1)}</span>
          <span class="label">${t('Generation {n}', { n: roman(g + 1) })}${years.length ? ` · ${t('born {from}–{to}', { from: Math.min(...years), to: Math.max(...years) })}` : ''}</span>
        </header>
        <div class="faces">
          ${list.map((p) => html`<a class="face" href=${`/people/${p.id}`} key=${p.id} style=${{ viewTransitionName: `face-${p.id}` }}>
            <${Portrait} person=${p} size=${null} class="face__portrait" />
            <span class="face__name">${p.name}</span>
            <span class="face__years num">${lifeSpan(p)}</span>
            <span class="face__rel">${relationText(p.id)}</span>
            <span class="face__count label">${plural(d.byPerson.get(p.id)?.length || 0, 'photograph')}</span>
          </a>`)}
        </div>
      </section>`;
    })}
  </div>`;
}

// ---- the tree -------------------------------------------------------------------------------

const CW = 150;
const CH = 150;
const GAPX = 24;

function Tree() {
  const d = db();
  const g = d.graph;
  const focusId = route.value.query.focus && d.people.has(route.value.query.focus) ? route.value.query.focus : d.perspective || d.peopleList[0]?.id;
  if (!focusId) return null;
  const nodes = new Map();
  const links = [];
  const place = (id, x, y, role) => { if (!nodes.has(id)) nodes.set(id, { id, x, y, role }); };

  // ancestors: an hourglass upwards, each generation split between father's and mother's side
  const sortParents = (ids) => [...ids].sort((a, b) => (g.gender(a) === 'female') - (g.gender(b) === 'female'));
  const up = (id, depth, x, span) => {
    if (depth > 3) return;
    const ps = sortParents(g.parents(id));
    ps.forEach((pid, i) => {
      const nx = ps.length === 1 ? x : x + (i === 0 ? -span / 4 : span / 4);
      place(pid, nx, -depth * CH, 'ancestor');
      up(pid, depth + 1, nx, span / 2);
    });
    if (ps.length) links.push({ parents: ps, child: id });
  };
  const span0 = 4 * (CW + GAPX) * 2;
  place(focusId, 0, 0, 'focus');
  up(focusId, 1, 0, span0);

  // partners beside, siblings to the left
  const partners = g.partners(focusId);
  partners.forEach((pid, i) => place(pid, (i + 1) * (CW + GAPX), 0, 'partner'));
  const sibs = g.siblings(focusId);
  sibs.forEach((sid, i) => place(sid, -(i + 1) * (CW + GAPX) - (partners.length ? 0 : 0), 0, 'sibling'));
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
      const w = leaves(c, depth + 1) * (CW + GAPX);
      const cps = g.partners(c);
      const withPartner = depth + 1 < 3 && cps.length && !nodes.has(cps[0]);
      const cxp = cursor + w / 2 - (withPartner ? (CW + GAPX) / 2 : 0);
      place(c, cxp, (depth + 1) * CH, 'descendant');
      if (withPartner) place(cps[0], cxp + CW + GAPX, (depth + 1) * CH, 'partner');
      down(c, depth + 1, cursor);
      cursor += w;
    }
    if (kids.length) links.push({ parents: [id, ...g.partners(id).filter((p) => nodes.has(p) && g.children(p).includes(kids[0]))], child: null, kids });
  };
  const kidsWidth = g.children(focusId).reduce((n, c) => n + leaves(c, 1), 0) * (CW + GAPX);
  down(focusId, 0, (partners.length ? (CW + GAPX) / 2 : 0) - kidsWidth / 2);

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
    const py = at(ps[0]).y + 62;
    const targets = l.kids ? l.kids : l.siblings ? [focusId, ...l.siblings] : [l.child];
    for (const tg of targets) {
      const n = nodes.get(tg);
      if (!n) continue;
      const c = at(n);
      const mid = py + (c.y - py) * 0.5;
      paths.push(`M${px} ${py} V${mid} H${c.x} V${c.y - 2}`);
    }
    if (ps.length === 2) paths.push(`M${at(ps[0]).x + 34} ${at(ps[0]).y + 32} H${at(ps[1]).x - 34}`);
  }
  for (const pid of partners) {
    const a = at(nodes.get(focusId));
    const b = at(nodes.get(pid));
    paths.push(`M${a.x + 34} ${a.y + 32} H${b.x - 34}`);
  }
  const focus = getPerson(focusId);
  return html`<div class="tree-wrap">
    <p class="muted" style=${{ margin: '0 0 18px' }}>${t('Centred on')} <strong>${focus.name}</strong>. ${t('Click anyone to move the centre of the tree to them.')}</p>
    <div class="tree" style=${{ width: `${W}px`, height: `${H}px` }}>
      <svg class="tree__lines" width=${W} height=${H} aria-hidden="true">${paths.map((p) => html`<path d=${p} />`)}</svg>
      ${all.map((n) => {
        const p = getPerson(n.id);
        const c = at(n);
        return html`<button class=${`tnode tnode--${n.role}`} key=${n.id} style=${{ left: `${c.x - CW / 2}px`, top: `${c.y}px`, width: `${CW}px`, viewTransitionName: `tnode-${n.id}` }}
            onClick=${() => (n.role === 'focus' ? go(`/people/${n.id}`) : setQuery({ focus: n.id }, { transition: true }))} title=${n.role === 'focus' ? t("Open {name}'s life", { name: p.name }) : t('Centre the tree on {name}', { name: p.name })}>
          <${Portrait} person=${p} size=${64} round />
          <span class="tnode__name">${firstName(p)}</span>
          <span class="tnode__years num">${lifeSpan(p)}</span>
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
    toast(t('{name} has a place in the archive', { name: rec.name }));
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
