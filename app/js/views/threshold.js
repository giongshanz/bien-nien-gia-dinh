// The Threshold: the entrance hall. One memory a day, echoes of this day in other years,
// a mystery the family might solve, and the doors into the museum.

import { html } from '../lib/core.js';
import { db, boot, place, event, accession, dateLine, openPhoto, indexing } from '../lib/db.js';
import { memoryOfTheDay, echoes, mysteryOfTheDay, allStories, mysteries, tetByYear } from '../lib/curate.js';
import { t, theme, dayMonth } from '../lib/i18n.js';
import { Photo, PersonChip, Portrait, plural, Empty } from '../components/ui.js';
import { Spring } from '../components/appearance.js';
import { Icon } from '../components/icons.js';

const open = (id, list) => openPhoto(id, list || null);

function ago(p) {
  const years = new Date().getFullYear() - p.year;
  return years <= 0 ? t('This year') : years === 1 ? t('A year ago') : t('{n} years ago', { n: years });
}

export function Threshold() {
  const d = db();
  const lib = boot.value.library;
  const tet = theme.value === 'tet';
  if (!d.photos.length) {
    const s = indexing.value;
    return html`<div class="page threshold">
      <${Empty} title=${s?.running ? t('The darkroom is developing your photographs') : t('No photographs yet')}
        text=${s?.running ? t('{done} of {found} developed so far. They will appear here as they come out of the tray.', { done: s.done, found: s.found }) : t('Add a folder of photographs in the Vault. They stay where they are; the archive only reads them.')}>
        <a class="btn btn--brass" href="/vault"><${Icon} name="folder" size=${16} />${t('Add photographs')}</a>
      </${Empty}></div>`;
  }
  const memory = memoryOfTheDay();
  const ech = echoes();
  const mystery = mysteryOfTheDay();
  const pl = memory?.placeId ? place(memory.placeId) : null;
  const ev = memory?.eventId ? event(memory.eventId) : null;
  const stories = allStories();
  const storyCount = stories.own.length + stories.lives.length + stories.chapters.length + stories.events.length + stories.collections.length;
  const years = d.dated.length ? new Date().getFullYear() - d.dated[0].year : 0;
  const waiting = mysteries().length;
  const gens = new Set(d.gens.values()).size;
  const backupDays = lib.lastBackup ? Math.floor((Date.now() - Date.parse(lib.lastBackup.at)) / 864e5) : null;
  const tets = tet ? tetByYear() : [];

  return html`<div class="threshold">
    ${memory && html`<section class="hero" style=${{ '--ambient': memory.color }}>
      <div class="hero__glow" aria-hidden="true" />
      <figure class="hero__print">
        <${Photo} p=${memory} size="l" develop eager vt=${`photo-${memory.id}`} onClick=${() => open(memory.id)} class="hero__photo"
          style=${{ aspectRatio: String(memory.ratio), width: `min(calc((100vh - 250px) * ${memory.ratio.toFixed(3)}), calc(52vw - 110px))` }} />
      </figure>
      <aside class="hero__label plate rise" style=${{ animationDelay: '500ms' }}>
        ${tet && html`<${Spring} />`}
        <div class="label label--brass">${t('Memory of the day')} · ${dayMonth()}</div>
        <h1 class="plate__title hero__title">${memory.title || (ev ? ev.title : dateLine(memory))}</h1>
        <div class="plate__meta"><span>${dateLine(memory)}</span>${pl && html`<span>${pl.name}</span>`}<span class="faint">${accession(memory)}</span></div>
        ${memory.people.length > 0 && html`<div class="plate__people">${memory.people.slice(0, 6).map((tg) => html`<${PersonChip} id=${tg.id} key=${tg.id} />`)}</div>`}
        ${(memory.caption || ev?.story) && html`<p class="plate__story">${memory.caption || ev.story}</p>`}
        <div class="row row--wrap" style=${{ marginTop: '8px' }}>
          <button class="btn btn--primary" onClick=${() => open(memory.id)}>${t('Look closer')}</button>
          ${memory.year != null && html`<a class="btn" href=${`/journey?y=${memory.year}`}><${Icon} name="journey" size=${16} />${t('Walk to {year}', { year: memory.year })}</a>`}
          ${ev && html`<a class="btn btn--ghost" href=${`/events/${ev.id}`}>${ev.title}</a>`}
        </div>
      </aside>
    </section>`}

    ${tets.length > 1 && html`<section class="band tet-band">
      <div class="band__head">
        <div><div class="label label--brass">${t('The New Year')}</div><h2 class="title">${t('Tết through the years')}</h2></div>
        <a class="btn btn--brass" href="/stories/auto:tet"><${Icon} name="play" size=${15} fill />${t('Watch them all')}</a>
      </div>
      <div class="echoes">
        ${tets.map((p) => html`<button class="echo" key=${p.id} onClick=${() => open(p.id, tets.map((x) => x.id))}>
          <${Photo} p=${p} style=${{ aspectRatio: String(p.ratio) }} />
          <span class="echo__when"><span class="echo__year">${p.year}</span></span>
          ${p.title && html`<span class="echo__title">${p.title}</span>`}
        </button>`)}
      </div>
    </section>`}

    ${ech && html`<section class="band">
      <div class="band__head"><div><div class="label">${t('Echoes')}</div><h2 class="title">${ech.title}</h2></div></div>
      <div class="echoes">
        ${ech.photos.slice(0, 8).map((p) => html`<button class="echo" key=${p.id} onClick=${() => open(p.id, ech.photos.map((x) => x.id))}>
          <${Photo} p=${p} vt=${p.id === memory?.id ? undefined : `photo-${p.id}`} style=${{ aspectRatio: String(p.ratio) }} />
          <span class="echo__when"><span class="echo__year">${p.year}</span><span class="label">${ago(p)}</span></span>
          ${p.title && html`<span class="echo__title">${p.title}</span>`}
        </button>`)}
      </div>
    </section>`}

    ${mystery && html`<section class="band mystery">
      <button class="mystery__photo" onClick=${() => open(mystery.photo.id)} aria-label=${t('Open this photograph')}>
        <${Photo} p=${mystery.photo} style=${{ aspectRatio: String(mystery.photo.ratio) }} />
      </button>
      <div class="mystery__body">
        <div class="label label--brass">${t('A mystery')}</div>
        <h2 class="title">${mystery.reasons.includes('who') ? t('Do you know who is in this photograph?') : t('When could this have been taken?')}</h2>
        <p class="muted">${mystery.photo.folder ? `${t('It was found in “{folder}”.', { folder: mystery.photo.folder })} ` : ''}${mystery.reasons.includes('who') ? t('Nobody has named the people in it yet.') : t('Nobody has dated it yet.')}
          ${waiting > 1 ? ` ${t('{n} other photographs also wait for someone who remembers.', { n: waiting - 1 })}` : ''}</p>
        <div class="row row--wrap">
          <button class="btn btn--brass" onClick=${() => open(mystery.photo.id)}>${t('I know something')}</button>
          <a class="btn" href="/table"><${Icon} name="cup" size=${16} />${t('Ask at the Kitchen Table')}</a>
        </div>
      </div>
    </section>`}

    <section class="band doors" aria-label=${t('The rooms of the museum')}>
      <a class="door" href="/journey">
        <span class="label">${t('The Journey')}</span><span class="door__title">${t('Walk through {n} years', { n: years })}</span>
        <span class="door__text">${d.chapters.length ? t('{n} chapters, from {year} to today', { n: d.chapters.length, year: d.dated[0]?.year }) : t("The family's history, year by year")}</span>
      </a>
      <a class="door" href="/people">
        <span class="label">${t('The People')}</span><span class="door__title">${plural(d.peopleList.length, 'life', 'lives')}</span>
        <span class="door__text">${gens > 1 ? t('{n} generations', { n: gens }) : t('Faces, stories and family')}</span>
        <span class="door__faces">${d.peopleList.filter((p) => p.portrait).slice(-5).map((p) => html`<${Portrait} person=${p} size=${34} round key=${p.id} />`)}</span>
      </a>
      <a class="door" href="/archive">
        <span class="label">${t('The Archive')}</span><span class="door__title">${plural(d.visible.length, 'photograph')}</span>
        <span class="door__text">${waiting ? t('{n} still waiting for their story', { n: waiting }) : t('Every photograph, findable')}</span>
      </a>
      <a class="door" href="/stories">
        <span class="label">${t('Stories')}</span><span class="door__title">${plural(storyCount, 'story', 'stories')}</span>
        <span class="door__text">${t('Films made from photographs and voices')}</span>
      </a>
    </section>

    <footer class="threshold__foot">
      <span><${Icon} name="vault" size=${15} /> ${boot.value.online ? t('An online sample: whatever you change here stays in this tab and is gone when you reload.') : t('Private: kept on this computer only.')}</span>
      ${lib.isDemo && html`<span>${t('The Trần family is fictional: invented, and drawn, for this demonstration.')}</span>`}
      <span class="spacer" />
      ${boot.value.online ? '' : backupDays === null ? html`<a class="link" href="/vault">${t('No backup yet. Make one')}</a>`
        : backupDays > 30 ? html`<a class="link" href="/vault">${t('Last backup {n} days ago', { n: backupDays })}</a>`
          : html`<span>${backupDays === 0 ? t('Backed up today') : t('Backed up {n} days ago', { n: backupDays })}</span>`}
    </footer>
  </div>`;
}
