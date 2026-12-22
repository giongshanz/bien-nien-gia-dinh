// The Kitchen Table: sit with someone who remembers. One photograph at a time, big and clear;
// they tell, you tap, and the app records their voice.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { html, route, cx } from '../lib/core.js';
import { db, isAlive, firstName, lifeSpan, patchPhoto, person as getPerson, place as getPlace, large, toast } from '../lib/db.js';
import { sessionPhotos, likelyPeople, mysteries } from '../lib/curate.js';
import * as E from '/bien-nien-gia-dinh/shared/edtf.js';
import { Portrait, Photo, plural } from '../components/ui.js';
import { Picker, DateField, Recorder, Voices } from '../components/fields.js';
import { Icon } from '../components/icons.js';
import { t, fdate } from '../lib/i18n.js';

const decadeLabel = (dd) => fdate(`${String(dd).slice(0, 3)}X`, { short: true });

export function KitchenTable() {
  const d = db();
  const q = route.value.query;
  const elders = d.peopleList.filter(isAlive).slice(0, 6);
  const [teller, setTeller] = useState(q.teller && d.people.has(q.teller) ? q.teller : elders[0]?.id || null);
  const [mode, setMode] = useState('who');
  const [arg, setArg] = useState('');
  const [session, setSession] = useState(null);
  const [choosingTeller, setChoosingTeller] = useState(false);
  const m = mysteries();
  const counts = { who: m.filter((x) => x.reasons.includes('who')).length, when: m.filter((x) => x.reasons.includes('when')).length };
  const decades = [...new Set(d.dated.map((p) => Math.floor(p.year / 10) * 10))].sort();

  if (session) return html`<${Session} session=${session} onEnd=${() => setSession(null)} />`;

  const start = () => {
    const list = sessionPhotos(mode, arg).slice(0, 30);
    if (!list.length) { toast(t('There are no photographs of that kind. Choose another set.'), 'error'); return; }
    setSession({ teller, ids: list.map((p) => p.id), i: 0, stats: { named: 0, dated: 0, placed: 0, recorded: [] } });
  };
  const tellerP = teller ? getPerson(teller) : null;
  return html`<div class="page table">
    <div class="table__intro">
      <div class="label label--brass">${t('The Kitchen Table')}</div>
      <h1 class="display">${t('Sit with someone')}<br />${t('who remembers')}</h1>
      <p class="lead">${t('One photograph at a time, large and clear. They tell the story; you tap who, when and where; the app keeps their voice. Nobody needs to touch the keyboard.')}</p>
    </div>

    <section class="table__step">
      <div class="table__q"><span class="table__n">1</span>${t('Who is telling the stories?')}</div>
      <div class="tellers">
        ${elders.map((p) => html`<button class=${cx('teller', teller === p.id && 'is-on')} key=${p.id} onClick=${() => setTeller(p.id)} aria-pressed=${teller === p.id}>
          <${Portrait} person=${p} size=${88} round /><span class="teller__name">${firstName(p)}</span><span class="teller__sub">${lifeSpan(p)}</span></button>`)}
        ${tellerP && !elders.some((e) => e.id === teller) && html`<button class="teller is-on"><${Portrait} person=${tellerP} size=${88} round /><span class="teller__name">${firstName(tellerP)}</span></button>`}
        <div style=${{ position: 'relative' }}>
          <button class="teller teller--other" onClick=${() => setChoosingTeller(!choosingTeller)}><span class="teller__plus"><${Icon} name="plus" size=${28} /></span><span class="teller__name">${t('Someone else')}</span></button>
          ${choosingTeller && html`<div class="popover" style=${{ top: '120px', left: 0 }}><${Picker} kind="person" onPick=${(id) => { setTeller(id); setChoosingTeller(false); }} /></div>`}
        </div>
      </div>
    </section>

    <section class="table__step">
      <div class="table__q"><span class="table__n">2</span>${t('Which photographs?')}</div>
      <div class="sets">
        <button class=${cx('set', mode === 'who' && 'is-on')} onClick=${() => setMode('who')}><span class="set__title">${t('Nobody has named the people')}</span><span class="set__count">${plural(counts.who, 'photograph')}</span></button>
        <button class=${cx('set', mode === 'when' && 'is-on')} onClick=${() => setMode('when')}><span class="set__title">${t('Nobody knows when')}</span><span class="set__count">${plural(counts.when, 'photograph')}</span></button>
        <label class=${cx('set', mode === 'decade' && 'is-on')} onClick=${() => setMode('decade')}><span class="set__title">${t('A decade')}</span>
          <select class="select" value=${mode === 'decade' ? arg : ''} onChange=${(e) => { setMode('decade'); setArg(e.currentTarget.value); }}>
            <option value="">${t('Choose…')}</option>${decades.map((dd) => html`<option value=${dd}>${decadeLabel(dd)}</option>`)}</select></label>
        <label class=${cx('set', mode === 'person' && 'is-on')} onClick=${() => setMode('person')}><span class="set__title">${t('Photographs of someone')}</span>
          <select class="select" value=${mode === 'person' ? arg : ''} onChange=${(e) => { setMode('person'); setArg(e.currentTarget.value); }}>
            <option value="">${t('Choose…')}</option>${d.peopleList.filter((p) => d.byPerson.has(p.id)).map((p) => html`<option value=${p.id}>${p.name}</option>`)}</select></label>
      </div>
    </section>

    <div class="row" style=${{ marginTop: '36px' }}>
      <button class="btn btn--primary btn--large" disabled=${!teller || ((mode === 'decade' || mode === 'person') && !arg)} onClick=${start}>${tellerP ? t('Begin with {name}', { name: firstName(tellerP) }) : t('Begin')}<${Icon} name="right" /></button>
      <span class="faint">${t('Allow the microphone when the browser asks. Recordings stay on this computer.')}</span>
    </div>
  </div>`;
}

function Session({ session, onEnd }) {
  const d = db();
  const [s, setS] = useState(session);
  const [pickPerson, setPickPerson] = useState(false);
  const [pickPlace, setPickPlace] = useState(false);
  const [done, setDone] = useState(false);
  const p = d.byId.get(s.ids[s.i]);
  const teller = getPerson(s.teller);
  useEffect(() => {
    const key = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'Escape') setDone(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [s.i]);
  const likely = useMemo(() => (p ? likelyPeople(p, 8) : []), [p?.id]);
  const topPlaces = useMemo(() => {
    const cnt = new Map();
    for (const x of d.visible) if (x.placeId) cnt.set(x.placeId, (cnt.get(x.placeId) || 0) + 1);
    return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => getPlace(id)).filter(Boolean);
  }, [d.rev]);
  const decades = [...new Set(d.dated.map((x) => Math.floor(x.year / 10) * 10))].sort();
  const next = () => {
    if (s.i + 1 >= s.ids.length) { setDone(true); return; }
    setS({ ...s, i: s.i + 1 });
    setPickPerson(false);
    setPickPlace(false);
  };
  const bump = (k, v = 1) => setS((cur) => ({ ...cur, stats: { ...cur.stats, [k]: Array.isArray(cur.stats[k]) ? [...cur.stats[k], v] : cur.stats[k] + v } }));

  if (done || !p) {
    const recs = d.recordings.filter((r) => s.stats.recorded.includes(r.id));
    return html`<div class="page table table--end">
      <div class="label label--brass">${t('The Kitchen Table')}</div>
      <h1 class="display">${teller ? t('Thank you, {name}', { name: firstName(teller) }) : t('Thank you')}</h1>
      <p class="lead">${[s.stats.named && t('{n} given', { n: plural(s.stats.named, 'name') }), s.stats.dated && t('{n} dated', { n: plural(s.stats.dated, 'photograph') }), s.stats.placed && t('{n} remembered', { n: plural(s.stats.placed, 'place') }), recs.length && t('{n} recorded', { n: plural(recs.length, 'story', 'stories') })].filter(Boolean).join(', ') || t('Every photograph looked at is a beginning')}.</p>
      ${recs.length > 0 && html`<div style=${{ maxWidth: '640px', marginTop: '24px' }}><div class="label" style=${{ marginBottom: '10px' }}>${t('Listen back')}</div><${Voices} list=${recs} /></div>`}
      <div class="row" style=${{ marginTop: '32px' }}><button class="btn btn--primary" onClick=${onEnd}>${t('Another session')}</button><a class="btn" href="/">${t('Back to the Threshold')}</a></div>
    </div>`;
  }

  const has = (id) => p.people.some((tg) => tg.id === id);
  const toggle = async (id) => {
    if (has(id)) await patchPhoto(p.id, {}, { removePeople: [id] });
    else { await patchPhoto(p.id, {}, { addPeople: [id] }); bump('named'); }
  };
  const setDate = async (v) => { await patchPhoto(p.id, { date: v }); bump('dated'); };
  const pl = p.placeId ? getPlace(p.placeId) : null;
  return html`<div class="session">
    <div class="session__photo">
      <img src=${large(p.id)} alt="" style=${{ aspectRatio: String(p.ratio), background: p.color }} />
    </div>
    <div class="session__panel">
      <div class="row"><span class="label">${t('{i} of {n}', { i: s.i + 1, n: s.ids.length })}${teller ? ` · ${t('with {name}', { name: firstName(teller) })}` : ''}</span><span class="spacer" />
        <button class="btn btn--ghost btn--small" onClick=${() => setDone(true)}>${t('End the session')}</button></div>

      <div class="sq">
        <div class="sq__q">${t('Who is in this photograph?')}</div>
        <div class="sq__people">
          ${[...p.people.map((tg) => getPerson(tg.id)).filter(Boolean), ...likely.filter((x) => !has(x.id))].slice(0, 10).map((x) => html`
            <button class=${cx('big-person', has(x.id) && 'is-on')} key=${x.id} onClick=${() => toggle(x.id)} aria-pressed=${has(x.id)}>
              <${Portrait} person=${x} size=${56} round /><span>${firstName(x)}</span>${has(x.id) && html`<${Icon} name="check" size=${18} />`}</button>`)}
          <span style=${{ position: 'relative' }}>
            <button class="big-person big-person--other" onClick=${() => setPickPerson(!pickPerson)}><span class="big-person__plus"><${Icon} name="plus" size=${22} /></span><span>${t('Someone else')}</span></button>
            ${pickPerson && html`<div class="popover" style=${{ bottom: '74px', left: 0 }}><${Picker} kind="person" exclude=${p.people.map((tg) => tg.id)} onPick=${(id) => { toggle(id); setPickPerson(false); }} /></div>`}
          </span>
        </div>
      </div>

      <div class="sq">
        <div class="sq__q">${t('When was it taken?')} <span class="sq__now">${p.date ? `${fdate(p.date)}${p.dateSrc === 'family' ? '' : ` (${t('a guess')})`}` : ''}</span></div>
        <div class="sq__row">
          ${decades.map((dd) => html`<button class=${cx('big-chip', p.date && E.year(p.date) != null && Math.floor(E.year(p.date) / 10) * 10 === dd && 'is-on')} key=${dd} onClick=${() => setDate(`${String(dd).slice(0, 3)}X`)}>${decadeLabel(dd)}</button>`)}
        </div>
        <div style=${{ maxWidth: '360px' }}><${DateField} value=${p.dateSrc === 'family' ? p.date : null} onSave=${(v) => v && setDate(v)} placeholder=${t('Or a year: 1962, c. 1960, summer 1975')} /></div>
      </div>

      <div class="sq">
        <div class="sq__q">${t('Where?')} ${pl && html`<span class="sq__now">${pl.name}</span>`}</div>
        <div class="sq__row">
          ${topPlaces.map((x) => html`<button class=${cx('big-chip', p.placeId === x.id && 'is-on')} key=${x.id} onClick=${async () => { await patchPhoto(p.id, { placeId: x.id }); bump('placed'); }}>${x.name}</button>`)}
          <span style=${{ position: 'relative' }}>
            <button class="big-chip" onClick=${() => setPickPlace(!pickPlace)}><${Icon} name="plus" size=${16} />${t('Somewhere else')}</button>
            ${pickPlace && html`<div class="popover" style=${{ bottom: '58px', left: 0 }}><${Picker} kind="place" onPick=${async (id) => { await patchPhoto(p.id, { placeId: id }); bump('placed'); setPickPlace(false); }} /></div>`}
          </span>
        </div>
      </div>

      <div class="sq sq--record">
        <div class="sq__q">${t('What is the story?')}</div>
        <${Recorder} large meta=${{ photoId: p.id, speaker: s.teller, eventId: p.eventId || '' }} label=${teller ? t('Record {name}', { name: firstName(teller) }) : t('Record the story')}
          onSaved=${(r) => bump('recorded', r.id)} />
        <${Voices} list=${d.recByPhoto.get(p.id) || []} compact />
      </div>

      <div class="session__next">
        <button class="btn btn--ghost" onClick=${next}>${t('Skip')}</button>
        <button class="btn btn--primary btn--large" onClick=${next}>${s.i + 1 >= s.ids.length ? t('Finish') : t('Next photograph')}<${Icon} name="right" /></button>
      </div>
    </div>
  </div>`;
}
