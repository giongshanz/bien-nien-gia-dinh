// The two buttons at the top right of every page, and what is behind them: search, and a small menu
// with the quieter rooms, the colours and the language.

import { useEffect, useRef, useState } from 'preact/hooks';
import { html, route } from '../lib/core.js';
import { boot, savePrefs, paletteOpen } from '../lib/db.js';
import { THEMES, theme, lang, t } from '../lib/i18n.js';
import { Icon } from './icons.js';
import { useDismiss } from './ui.js';

export function Looks() {
  return html`<div class="looks" role="group" aria-label=${t('Colours')}>
    ${THEMES.map((th) => html`<button class="look" key=${th.id} aria-pressed=${theme.value === th.id} onClick=${() => savePrefs({ theme: th.id })}>
      <span class="look__swatch" aria-hidden="true">${th.swatch.map((c) => html`<span style=${{ background: c }} />`)}</span>
      ${t(th.name)}
    </button>`)}
  </div>`;
}

export function LangButtons({ class: cls = 'langs' }) {
  return html`<div class=${cls} role="group" aria-label="Language / Ngôn ngữ">
    <button class="lang-btn" aria-pressed=${lang.value === 'vi'} onClick=${() => savePrefs({ lang: 'vi' })} lang="vi">Tiếng Việt</button>
    <button class="lang-btn" aria-pressed=${lang.value === 'en'} onClick=${() => savePrefs({ lang: 'en' })} lang="en">English</button>
  </div>`;
}

/** Who can see this archive, in one sentence. */
export function whoSees() {
  const { shared, online } = boot.value;
  if (shared) return t('Private: only the people the family invited can see this.');
  return online ? t('An online sample: whatever you change here stays in this tab and is gone when you reload.') : t('Private: kept on this computer only.');
}

function MoreButton() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useDismiss(ref, () => setOpen(false), open);
  const at = route.value.key;
  useEffect(() => setOpen(false), [at]);
  return html`<span class="more" ref=${ref}>
    <button class="icon-btn" onClick=${() => setOpen(!open)} aria-expanded=${open} aria-label=${t('More')} title=${t('More')}><${Icon} name="more" /></button>
    ${open && html`<div class="popover more__menu">
      <a class="menu__item" href="/table"><${Icon} name="mic" />${t('Record a story someone tells')}</a>
      ${!boot.value.online && html`<a class="menu__item" href="/vault"><${Icon} name="folder" />${t('Photo folders and backups')}</a>`}
      <div class="menu__rule" />
      <${Looks} />
      <${LangButtons} />
      <p class="more__note">${whoSees()}${boot.value.library?.isDemo ? ` ${t('The photographs of this sample are from Unsplash; open one to see who took it.')}` : ''}</p>
    </div>`}
  </span>`;
}

export function Tools() {
  return html`<div class="tools">
    <button class="icon-btn" onClick=${() => { paletteOpen.value = true; }} aria-label=${t('Search the archive')} title=${`${t('Search')} ( / )`}><${Icon} name="search" /></button>
    <${MoreButton} />
  </div>`;
}
