// The Family Chronicles: interface entry point.

import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { effect, signal } from '@preact/signals';
import { html, route, go, roomOf } from './lib/core.js';
import { boot, loaded, refreshBoot, loadArchive, connect, paletteOpen, db } from './lib/db.js';
import { Toasts, Working } from './components/ui.js';
import { Tools } from './components/appearance.js';
import { applyPrefs, t, theme } from './lib/i18n.js';
import { letters } from './lib/fit.js';
import { Palette } from './views/palette.js';
import { Closed, Welcome } from './views/welcome.js';
import { Home } from './views/home.js';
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

// the address of each room, its name, and a short name for the strip on a phone
const ROOMS = [
  ['', 'Home', 'Home'],
  ['journey', 'Journey', 'Years'],
  ['people', 'People', 'Folk'],
  ['stories', 'Stories', 'Tales'],
  ['archive', 'Archive', 'Photos'],
];

/** The way between the rooms. At home the rooms themselves are the way. */
function Nav() {
  const at = route.value.parts[0];
  const here = { events: 'journey', table: 'stories' }[at] || at;
  return html`<header class="bar">
    <nav class="strip" aria-label=${t('Rooms')}>
      ${ROOMS.map(([id, long, short]) => html`<a key=${id} href=${`/${id}`} aria-label=${t(long)} aria-current=${here === id ? 'page' : undefined}>
        <span class="strip__long">${t(long)}</span><span class="strip__short">${t(short)}</span></a>`)}
    </nav>
    <${Tools} />
  </header>`;
}

function Room() {
  const r = route.value;
  const [a, b, c] = r.parts;
  switch (a) {
    case undefined: return html`<${Home} />`;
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
        <p class="empty__text">${t('Perhaps it was renamed, or the link is old.')}</p><a class="btn btn--primary" href="/">${t('Back home')}</a></div></div>`;
  }
}

const failure = signal('');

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
  if (failure.value) return html`<${Closed} message=${failure.value} />`;
  if (!b || !letters.value) return html`<div class="splash"><div class="splash__mark">${t('The Family Chronicles')}</div></div>`;
  if (!b.library) return html`<${Welcome} /><${Toasts} />`;
  if (!loaded.value) return html`<div class="splash"><div><div class="splash__mark">${b.library.name}</div><div class="splash__note label">${t('Opening the archive')}</div></div></div>`;
  db();
  const r = route.value;
  const film = r.parts[0] === 'stories' && r.parts[1] && r.parts[2] !== 'edit' && r.parts[1] !== 'new';
  const home = roomOf(r.path) === 'home';
  return html`
    ${!home && html`<div class="ground" />`}
    ${!home && !film && html`<${Nav} />`}
    <main id="main"><${Room} /></main>
    ${r.query.photo && html`<${Viewer} id=${r.query.photo} key="viewer" />`}
    ${paletteOpen.value && html`<${Palette} />`}
    <${Working} />
    <${Toasts} />`;
}

/** A colour of the styles as #rrggbb. */
function hexOf(name) {
  const probe = document.createElement('i');
  probe.style.cssText = `position:absolute;visibility:hidden;background:var(${name})`;
  document.body.append(probe);
  const g = document.createElement('canvas').getContext('2d');
  g.fillStyle = getComputedStyle(probe).backgroundColor;
  g.fillRect(0, 0, 1, 1);
  probe.remove();
  return `#${[...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** On a phone, the strip behind the clock takes the colour of the top of the page. The Android app
    (mobile/android) paints the strip at the bottom too, and is told both. */
function paintClock() {
  const top = hexOf('--clock');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
  window.FamilyPhone?.paint(top, hexOf('--ground'));
}

async function start() {
  applyPrefs(); // the colours and language remembered from last time, before the first paint
  effect(() => { theme.value; route.value; setTimeout(paintClock, 0); });
  render(html`<${App} />`, document.getElementById('app'));
  connect();
  await refreshBoot();
  if (boot.value.library) await loadArchive();
}

start().catch((e) => { failure.value = e.message; });

export { go };
