// A Life: one person's story, photographs by age, family, voices, and moments.

import { useMemo, useState } from 'preact/hooks';
import { html, go, cx } from '../lib/core.js';
import { db, person as getPerson, place, lifeSpan, firstName, ageAt, isAlive, update, create, remove, toast, openPhoto, dateLine } from '../lib/db.js';
import { score } from '../lib/curate.js';
import { t, fdate } from '../lib/i18n.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Photo, Portrait, relationText, Modal, plural } from '../components/ui.js';
import { DateField, Picker, PickButton, Voices, Recorder } from '../components/fields.js';
import { Icon } from '../components/icons.js';

const open = (id, list) => openPhoto(id, list || null);

export function Person({ id }) {
  const d = db();
  const p = getPerson(id);
  const [editing, setEditing] = useState(false);
  if (!p) return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('This person is not in the archive')}</h1><a class="btn" href="/people">${t('Back to the People')}</a></div></div>`;
  const g = d.graph;
  const photos = d.byPerson.get(id) || [];
  const ids = photos.map((x) => x.id);
  const rel = relationText(id);
  const born = p.born ? fdate(p.born) : null;
  const bornAt = p.bornPlace ? place(p.bornPlace)?.name : null;
  const died = p.died ? fdate(p.died) : null;
  const diedAt = p.diedPlace ? place(p.diedPlace)?.name : null;
  const alive = isAlive(p);
  const nowAge = alive ? ageAt(p, E.fracFromDate()) : null;
  const diedAge = p.died ? E.ageAt(p.born, E.mid(p.died)) : null;
  const gen = d.gens.get(id);
  // English needs a pronoun; each phrase is written out so it can be translated whole.
  const byGender = (her, his, their) => (p.gender === 'female' ? her : p.gender === 'male' ? his : their);

  // Through the years: the best photograph for each age.
  const years = useMemo(() => {
    const perAge = new Map();
    for (const ph of photos) {
      if (ph.mid == null || ph.missing) continue;
      const age = ageAt(p, ph.mid);
      if (age == null) continue;
      if (!perAge.has(age) || score(ph) > score(perAge.get(age))) perAge.set(age, ph);
    }
    return [...perAge.entries()].sort((a, b) => a[0] - b[0]);
  }, [d.rev, id]);

  const timeline = useMemo(() => {
    const items = [];
    if (p.born) items.push({ at: E.mid(p.born), date: p.born, text: bornAt ? t('Born in {place}', { place: bornAt }) : t('Born'), icon: 'heart' });
    for (const other of g.partners(id)) {
      const marriage = partnerDate(id, other);
      if (marriage) items.push({ at: E.mid(marriage), date: marriage, text: t('Married {name}', { name: getPerson(other).name }), href: `/people/${other}`, icon: 'heart' });
    }
    for (const c of g.children(id)) {
      const ch = getPerson(c);
      if (ch?.born) items.push({ at: E.mid(ch.born), date: ch.born, text: t('{name} is born', { name: firstName(ch) }), href: `/people/${c}`, icon: 'plus' });
    }
    const evs = d.eventList.filter((e) => e.people?.includes(id) || (d.byEvent.get(e.id) || []).some((ph) => ph.people.some((tg) => tg.id === id)));
    for (const e of evs) {
      if (/^(birth|wedding)$/.test(e.kind) && items.some((it) => it.date && e.date && E.year(it.date) === E.year(e.date))) continue;
      items.push({ at: E.mid(e.date), date: e.date, text: e.title, href: `/events/${e.id}`, icon: 'calendar' });
    }
    if (p.died) items.push({ at: E.mid(p.died), date: p.died, text: diedAt ? t('Died in {place}', { place: diedAt }) : t('Died'), icon: 'star' });
    return items.filter((i) => i.at != null).sort((a, b) => a.at - b.at);
  }, [d.rev, id]);

  const voicesBy = d.recordings.filter((r) => r.speaker === id);
  const voicesAbout = d.recordings.filter((r) => r.personId === id && r.speaker !== id);
  const fam = [
    [t('Parents'), g.parents(id)], [t('Partner'), g.partners(id)], [t('Children'), g.children(id)], [t('Brothers and sisters'), g.siblings(id)],
  ].filter(([, list]) => list.length);
  const firstYear = photos.find((x) => x.year != null)?.year ?? E.year(p.born);

  return html`<div class="life">
    <section class="life__hero">
      <div class="life__portrait" style=${{ viewTransitionName: `face-${id}` }}>
        <${Portrait} person=${p} size=${null} class="life__portrait-img" />
      </div>
      <div class="life__intro rise">
        <div class="label label--brass">${[gen != null ? t('Generation {n}', { n: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][gen] || gen + 1 }) : null, rel].filter(Boolean).join(' · ')}</div>
        <h1 class="display life__name">${p.name}</h1>
        ${p.nickname && html`<div class="life__nick">${t('Known as {name}', { name: p.nickname })}</div>`}
        <div class="life__dates">
          ${born ? html`<span>${born}${bornAt ? `, ${bornAt}` : ''}</span>` : html`<span class="faint">${t('Birth date unknown')}</span>`}
          ${died ? html`<span>— ${died}${diedAt ? `, ${diedAt}` : ''}${diedAge != null ? ` · ${t('aged {n}', { n: diedAge })}` : ''}</span>` : nowAge != null ? html`<span class="faint">${t('{n} years old today', { n: nowAge })}</span>` : null}
        </div>
        <div class="row row--wrap" style=${{ marginTop: '22px' }}>
          ${photos.length >= 3 && html`<a class="btn btn--primary" href=${`/stories/auto:life:${id}`}><${Icon} name="play" size=${15} fill />${byGender(t('Play her story'), t('Play his story'), t('Play their story'))}</a>`}
          ${firstYear != null && html`<a class="btn" href=${`/journey?y=${firstYear}`}><${Icon} name="journey" size=${16} />${byGender(t('Her years in the Journey'), t('His years in the Journey'), t('Their years in the Journey'))}</a>`}
          ${alive && html`<a class="btn btn--ghost" href=${`/table?teller=${id}`}><${Icon} name="cup" size=${16} />${t('Sit with {name} at the Kitchen Table', { name: firstName(p) })}</a>`}
          <button class="btn btn--ghost" onClick=${() => setEditing(true)}><${Icon} name="edit" size=${16} />${t('Edit')}</button>
        </div>
      </div>
    </section>

    ${p.bio ? html`<section class="life__section life__bio prose">${p.bio.split(/\n{2,}/).map((para) => html`<p>${para}</p>`)}</section>`
      : html`<section class="life__section"><p class="muted">${t("Nobody has written {name}'s story yet.", { name: firstName(p) })} <button class="link" onClick=${() => setEditing(true)}>${t('Write it')}</button>${t(', or record someone telling it.')}</p></section>`}

    ${years.length > 1 && html`<section class="life__section">
      <div class="label">${t('Through the years')}</div>
      <div class="years-strip">
        ${years.map(([age, ph]) => html`<button class="years-strip__item" key=${ph.id} onClick=${() => open(ph.id, years.map((y) => y[1].id))}>
          <${Photo} p=${ph} vt=${`photo-${ph.id}`} style=${{ aspectRatio: String(ph.ratio) }} />
          <span class="years-strip__age">${age === 0 ? t('Newborn') : t('at {n}', { n: age })}</span><span class="label">${ph.year}</span>
        </button>`)}
      </div>
    </section>`}

    <section class="life__section life__grid">
      ${fam.length > 0 && html`<div>
        <div class="label">${t('Family')}</div>
        ${fam.map(([title, list]) => html`<div class="kin"><div class="kin__title">${title}</div><div class="kin__list">
          ${list.map((k) => {
            const kp = getPerson(k);
            return html`<a class="kin__person" href=${`/people/${k}`} key=${k}><${Portrait} person=${kp} size=${48} round />
              <span><span class="kin__name">${kp.name}</span><span class="kin__sub">${lifeSpan(kp)}</span></span></a>`;
          })}</div></div>`)}
      </div>`}
      ${timeline.length > 0 && html`<div>
        <div class="label">${t('A life in moments')}</div>
        <ol class="moments">
          ${timeline.map((tg) => html`<li class="moments__item">
            <span class="moments__date num">${fdate(tg.date, { short: true })}</span>
            ${tg.href ? html`<a class="moments__text" href=${tg.href}>${tg.text}</a>` : html`<span class="moments__text">${tg.text}</span>`}
            ${p.born && tg.at != null && html`<span class="moments__age faint">${E.ageAt(p.born, tg.at) != null ? t('age {n}', { n: E.ageAt(p.born, tg.at) }) : ''}</span>`}
          </li>`)}
        </ol>
      </div>`}
    </section>

    <section class="life__section">
      <div class="row"><div class="label">${t('Voices')}</div><span class="spacer" />
        <${Recorder} meta=${{ personId: id, title: t('About {name}', { name: firstName(p) }) }} label=${t('Record a memory of {name}', { name: firstName(p) })} /></div>
      ${voicesBy.length > 0 && html`<h3 class="life__h3">${byGender(t('In her own voice'), t('In his own voice'), t('In their own voice'))}</h3><${Voices} list=${voicesBy} />`}
      ${voicesAbout.length > 0 && html`<h3 class="life__h3">${t('Memories of {name}', { name: firstName(p) })}</h3><${Voices} list=${voicesAbout} />`}
      ${!voicesBy.length && !voicesAbout.length && html`<p class="muted" style=${{ marginTop: '10px' }}>${t('No recordings yet. A voice is worth keeping:')} ${alive ? t('ask {name} about a photograph and record the answer.', { name: firstName(p) }) : t('record someone who remembers {name}.', { name: firstName(p) })}</p>`}
    </section>

    ${photos.length > 0 && html`<section class="life__section">
      <div class="row"><div class="label">${t('{photos} of {name}', { photos: plural(photos.length, 'photograph'), name: firstName(p) })}</div><span class="spacer" /><a class="text-btn" href=${`/archive?person=${id}`}>${t('Open in the Archive')}</a></div>
      <div class="mini-grid">
        ${photos.map((ph) => html`<button class="mini-grid__item" key=${ph.id} onClick=${() => open(ph.id, ids)} title=${ph.title || dateLine(ph)}>
          <${Photo} p=${ph} vt=${`photo-${ph.id}`} style=${{ aspectRatio: String(ph.ratio) }} /></button>`)}
      </div>
    </section>`}
    ${editing && html`<${PersonEditor} p=${p} onClose=${() => setEditing(false)} />`}
  </div>`;
}

function partnerDate(a, b) {
  const rel = db().relations.find((r) => r.type === 'partner' && ((r.a === a && r.b === b) || (r.a === b && r.b === a)));
  return rel?.from || null;
}

// ---- editing ---------------------------------------------------------------------------------

function PersonEditor({ p, onClose }) {
  const d = db();
  const g = d.graph;
  const [name, setName] = useState(p.name);
  const [nickname, setNick] = useState(p.nickname || '');
  const [bio, setBio] = useState(p.bio || '');
  const [choosing, setChoosing] = useState(false);
  const save = (patch) => update('people', p.id, patch);
  const rels = d.relations;
  const relOf = (type, a, b) => rels.find((r) => r.type === type && r.a === a && r.b === b) || (type === 'partner' ? rels.find((r) => r.type === type && r.a === b && r.b === a) : null);
  const photos = d.byPerson.get(p.id) || [];
  const removeRel = async (type, a, b) => {
    const r = relOf(type, a, b);
    if (r) await remove('relations', r.id);
  };
  return html`<${Modal} title=${t('Edit {name}', { name: firstName(p) })} onClose=${() => { save({ name: name.trim() || p.name, nickname, bio }); onClose(); }} wide
      foot=${html`<button class="btn btn--ghost" onClick=${async () => { if (confirm(t('Remove {name} from the archive? Their tags in photographs are removed too. The photographs themselves are not touched.', { name: p.name }))) { await remove('people', p.id); onClose(); go('/people'); } }}><${Icon} name="trash" size=${15} />${t('Remove person')}</button>
        <span class="spacer" /><button class="btn btn--primary" onClick=${() => { save({ name: name.trim() || p.name, nickname, bio }); onClose(); }}>${t('Done')}</button>`}>
    <div class="editor-grid">
      <div class="stack" style=${{ gap: '18px' }}>
        <label class="field"><span class="field__label">${t('Full name')}</span><input class="input input--display" value=${name} onInput=${(e) => setName(e.currentTarget.value)} onBlur=${() => name.trim() && save({ name: name.trim() })} /></label>
        <label class="field"><span class="field__label">${t('Known as')}</span><input class="input" value=${nickname} placeholder=${t('Bà Mai, Uncle Tuấn…')} onInput=${(e) => setNick(e.currentTarget.value)} onBlur=${() => save({ nickname })} /></label>
        <label class="field"><span class="field__label">${t('Gender')}</span>
          <select class="select" value=${p.gender || ''} onChange=${(e) => save({ gender: e.currentTarget.value })}>
            <option value="">${t('Not specified')}</option><option value="female">${t('Female')}</option><option value="male">${t('Male')}</option></select></label>
        <div class="row" style=${{ alignItems: 'flex-start' }}>
          <div style=${{ flex: 1 }}><${DateField} label=${t('Born')} value=${p.born} onSave=${(v) => save({ born: v })} /></div>
          <div style=${{ flex: 1 }}><${DateField} label=${t('Died')} value=${p.died} onSave=${(v) => save({ died: v })} placeholder=${t('Leave empty if living')} /></div>
        </div>
        <div class="row" style=${{ alignItems: 'flex-start' }}>
          <div class="field" style=${{ flex: 1 }}><span class="field__label">${t('Birthplace')}</span>
            ${p.bornPlace ? html`<span class="chip">${place(p.bornPlace)?.name}<button class="chip__x" onClick=${() => save({ bornPlace: null })}><${Icon} name="close" size=${14} /></button></span>` : html`<${PickButton} kind="place" label=${t('Choose a place')} onPick=${(v) => save({ bornPlace: v })} />`}</div>
          <div class="field" style=${{ flex: 1 }}><span class="field__label">${t('Place of death')}</span>
            ${p.diedPlace ? html`<span class="chip">${place(p.diedPlace)?.name}<button class="chip__x" onClick=${() => save({ diedPlace: null })}><${Icon} name="close" size=${14} /></button></span>` : html`<${PickButton} kind="place" label=${t('Choose a place')} onPick=${(v) => save({ diedPlace: v })} />`}</div>
        </div>
        <label class="field"><span class="field__label">${t("{name}'s story", { name: firstName(p) })}</span>
          <textarea class="textarea textarea--story" rows="7" value=${bio} placeholder=${t('Who were they? What did they love? What do people remember?')} onInput=${(e) => setBio(e.currentTarget.value)} onBlur=${() => save({ bio })} /></label>
      </div>
      <div class="stack" style=${{ gap: '20px' }}>
        <div class="field"><span class="field__label">${t('Portrait')}</span>
          <div class="row"><${Portrait} person=${p} size=${96} />
            <button class="btn" onClick=${() => setChoosing(!choosing)} disabled=${!photos.length}>${photos.length ? t('Choose from photographs') : t('Tag them in a photograph first')}</button></div>
          ${choosing && html`<div class="portrait-pick">${photos.map((ph) => {
            const tg = ph.people.find((x) => x.id === p.id);
            return html`<button key=${ph.id} onClick=${() => { save({ portrait: { photoId: ph.id, x: tg?.x ?? 0.5, y: tg?.y ?? 0.4, zoom: tg?.x != null ? 3.2 : 1.1 } }); setChoosing(false); }}>
              <${Photo} p=${ph} style=${{ aspectRatio: String(ph.ratio) }} /></button>`;
          })}</div>`}
          <span class="field__hint">${t('The portrait is cropped around where {name} is tagged in the photograph.', { name: firstName(p) })}</span>
        </div>
        ${[[t('Parents'), g.parents(p.id), 'parent-of-me'], [t('Partners'), g.partners(p.id), 'partner'], [t('Children'), g.children(p.id), 'child']].map(([title, list, kind]) => html`
          <div class="field"><span class="field__label">${title}</span>
            <div class="row row--wrap">
              ${list.map((k) => html`<span class="chip chip--person" key=${k}><${Portrait} person=${getPerson(k)} size=${26} round />${getPerson(k)?.name}
                <button class="chip__x" aria-label=${t('Remove relationship')} onClick=${() => (kind === 'parent-of-me' ? removeRel('parent', k, p.id) : kind === 'child' ? removeRel('parent', p.id, k) : removeRel('partner', p.id, k))}><${Icon} name="close" size=${14} /></button></span>`)}
              ${!(kind === 'parent-of-me' && list.length >= 2) && html`<${PickButton} kind="person" label=${t('Add')} exclude=${[p.id, ...list]}
                onPick=${(k) => create('relations', kind === 'parent-of-me' ? { type: 'parent', a: k, b: p.id } : kind === 'child' ? { type: 'parent', a: p.id, b: k } : { type: 'partner', a: p.id, b: k, kind: 'married' }).then(() => toast(t('Relationship recorded')))} />`}
            </div></div>`)}
      </div>
    </div>
  </${Modal}>`;
}
