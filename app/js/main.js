// The Family Chronicles: interface entry point.

import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { html, route, go, cx } from './lib/core.js';
import { boot, loaded, refreshBoot, loadArchive, connect, paletteOpen, db } from './lib/db.js';
import { Icon } from './components/icons.js';
import { Toasts, Darkroom } from './components/ui.js';
import { AppearanceButton, Petals } from './components/appearance.js';
import { applyPrefs, t, theme } from './lib/i18n.js';
import { Palette } from './views/palette.js';
import { Welcome } from './views/welcome.js';
import { Threshold } from './views/threshold.js';
import { Journey } from './views/journey.js';
import { People } from './views/people.js';
import { Person } from './views/person.js';
import { Archive } from './views/archive.js';
import { Viewer } from './views/viewer.js';
import { Stories } from './views/stories.js';
import { Player } from './views/player.js';
import { StoryEditor } from './views/story-editor.js';
import { EventPage } from './views/event.js';
import { KitchenTable } from './views/table.js';
import { Vault } from './views/vault.js';

const ROOMS = [
  ['journey', 'Journey'],
  ['people', 'People'],
  ['archive', 'Archive'],
  ['stories', 'Stories'],
];
const IMMERSIVE = new Set(['journey']);

function Nav() {
  const r = route.value;
  const room = r.parts[0] || '';
  const immersive = IMMERSIVE.has(room);
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!immersive) { setQuiet(false); return undefined; }
    let tm;
    const wake = (e) => {
      setQuiet(false);
      clearTimeout(tm);
      if (!e || e.clientY > 140) tm = setTimeout(() => setQuiet(true), 2600);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('keydown', wake);
    return () => { clearTimeout(tm); window.removeEventListener('mousemove', wake); window.removeEventListener('keydown', wake); };
  }, [immersive]);
  const lib = boot.value.library;
  const family = lib.name.replace(/^the\s+/i, '');
  return html`<header class=${cx('nav', quiet && 'nav--quiet')}>
    <a class="nav__mark" href="/" aria-label=${t('The Threshold: home')}>
      <span class="nav__family">${family}</span><span class="nav__chronicles">${t('Chronicles')}</span>
    </a>
    <nav class="nav__links" aria-label=${t('Rooms')}>
      ${ROOMS.map(([id, label]) => html`<a class="nav__link" href=${`/${id}`} aria-current=${room === id ? 'page' : undefined}>${t(label)}</a>`)}
    </nav>
    <div class="nav__tools">
      <button class="nav__search" onClick=${() => { paletteOpen.value = true; }} aria-label=${t('Search the archive')}>
        <${Icon} name="search" size=${15} /><span>${t('Search')}</span><span class="kbd">/</span>
      </button>
      <a class="icon-btn" href="/table" title=${t("The Kitchen Table: record the family's stories")} aria-current=${room === 'table' ? 'page' : undefined}><${Icon} name="cup" /></a>
      ${!boot.value.online && html`<a class="icon-btn" href="/vault" title=${t('The Vault: sources, backups and preservation')} aria-current=${room === 'vault' ? 'page' : undefined}><${Icon} name="vault" /></a>`}
      <${AppearanceButton} />
    </div>
  </header>`;
}

function Room() {
  const r = route.value;
  const [a, b, c] = r.parts;
  switch (a) {
    case undefined: return html`<${Threshold} />`;
    case 'journey': return html`<${Journey} />`;
    case 'people': return b ? html`<${Person} id=${b} key=${b} />` : html`<${People} />`;
    case 'archive': return html`<${Archive} />`;
    case 'events': return html`<${EventPage} id=${b} key=${b} />`;
    case 'stories':
      if (!b) return html`<${Stories} />`;
      if (c === 'edit' || b === 'new') return html`<${StoryEditor} id=${b} key=${b} />`;
      return html`<${Player} id=${b} key=${b} />`;
    case 'table': return html`<${KitchenTable} />`;
    case 'vault':
      if (!boot.value.online) return html`<${Vault} />`; // online there are no folders or backups to look after
    // falls through
    default:
      return html`<div class="page"><div class="empty"><h1 class="empty__title">${t('This room does not exist')}</h1>
        <p class="empty__text">${t('Perhaps it was renamed, or the link is old.')}</p><a class="btn" href="/">${t('Back to the Threshold')}</a></div></div>`;
  }
}

function App() {
  const b = boot.value;
  useEffect(() => {
    const key = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        paletteOpen.value = true;
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!b) return html`<div class="splash"><div class="splash__mark">${t('The Family Chronicles')}</div></div>`;
  if (!b.library) return html`<${Welcome} /><${Toasts} />`;
  if (!loaded.value) return html`<div class="splash"><div><div class="splash__mark">${b.library.name}</div><div class="splash__note label">${t('Opening the archive')}</div></div></div>`;
  db();
  const r = route.value;
  const fullscreen = r.parts[0] === 'stories' && r.parts[1] && r.parts[2] !== 'edit' && r.parts[1] !== 'new';
  return html`
    ${!fullscreen && html`<${Nav} />`}
    <main id="main"><${Room} /></main>
    ${theme.value === 'tet' && !r.parts.length && !r.query.photo && html`<${Petals} />`}
    ${r.query.photo && html`<${Viewer} id=${r.query.photo} key="viewer" />`}
    ${paletteOpen.value && html`<${Palette} />`}
    <${Darkroom} />
    <${Toasts} />`;
}

async function start() {
  applyPrefs(); // the theme and language remembered from last time, before the first paint
  render(html`<${App} />`, document.getElementById('app'));
  connect();
  await refreshBoot();
  if (boot.value.library) await loadArchive();
}

start().catch((e) => {
  document.getElementById('app').innerHTML = '';
  const div = document.createElement('div');
  div.className = 'page';
  div.innerHTML = '<div class="empty"><h1 class="empty__title"></h1><p class="empty__text"></p></div>';
  div.querySelector('h1').textContent = t('The archive could not be opened');
  div.querySelector('p').textContent = `${e.message}. ${t('Is the Family Chronicles service still running?')}`;
  document.getElementById('app').append(div);
});

export { go };
