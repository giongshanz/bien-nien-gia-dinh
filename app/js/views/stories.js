// Stories: the screening room's programme. Films made by the family, and films the archive
// assembles from what it knows: lives, chapters, events.

import { html } from '../lib/core.js';
import { db } from '../lib/db.js';
import { allStories, storyDuration } from '../lib/curate.js';
import { Photo, plural } from '../components/ui.js';
import { Icon } from '../components/icons.js';
import { t } from '../lib/i18n.js';

function minutes(secs) {
  const m = Math.round(secs / 60);
  return m < 1 ? t('under a minute') : t('{n} min', { n: m });
}

function Card({ s, big = false }) {
  const d = db();
  const cover = s.cover ? d.byId.get(s.cover) : null;
  const scenes = s.slides.filter((x) => x.type === 'photo').length;
  return html`<a class=${`poster${big ? ' poster--big' : ''}`} href=${`/stories/${encodeURIComponent(s.id)}`}>
    <div class="poster__image">${cover && html`<${Photo} p=${cover} size=${big ? 'l' : 's'} style=${{ width: '100%', height: '100%' }} />`}<span class="poster__play"><${Icon} name="play" size=${22} fill /></span></div>
    <div class="poster__text">
      <span class="poster__title">${s.title}</span>
      ${s.subtitle && html`<span class="poster__sub">${s.subtitle}</span>`}
      <span class="label">${plural(scenes, 'photograph')} · ${minutes(storyDuration(s))}${d.recordings.some((r) => s.slides.some((x) => x.photoId === r.photoId)) ? ` · ${t('with voices')}` : ''}</span>
    </div>
  </a>`;
}

export function Stories() {
  const all = allStories();
  const sections = [
    [t('Made by the family'), all.own, t('Stories someone in the family put together.')],
    [t('Lives'), all.lives, t('One film for each person seen in enough photographs.')],
    [t('Chapters'), all.chapters, t('The Journey, one chapter at a time.')],
    [t('Moments'), all.events, t('Weddings, births, journeys and celebrations.')],
    [t('Collections'), all.collections, ''],
  ];
  const featured = all.own[0] || all.chapters[0] || all.lives[0];
  const shown = sections.map(([title, list, text]) => [title, list.filter((s) => s !== featured), text]).filter(([, list]) => list.length);
  return html`<div class="page stories">
    <div class="page__head">
      <div>
        <div class="label page__kicker">${t('Stories')}</div>
        <h1 class="display">${t('The screening room')}</h1>
        <p class="lead" style=${{ margin: '14px 0 0', maxWidth: '34em' }}>${t("Films made from the family's photographs and words. When someone has recorded their memory of a photograph, their voice narrates it.")}</p>
      </div>
      <a class="btn btn--brass" href="/stories/new"><${Icon} name="plus" size=${16} />${t('Make a story')}</a>
    </div>
    ${featured && html`<${Card} s=${featured} big />`}
    ${shown.map(([title, list, text]) => html`<section class="programme" key=${title}>
      <div class="programme__head"><h2 class="title">${title}</h2>${text && html`<span class="faint">${text}</span>`}</div>
      <div class="programme__row">${list.map((s) => html`<${Card} s=${s} key=${s.id} />`)}</div>
    </section>`)}
  </div>`;
}
