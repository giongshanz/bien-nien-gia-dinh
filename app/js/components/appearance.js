// Appearance: theme and language choices, the Tết seal and the falling blossoms.

import { useMemo, useRef, useState } from 'preact/hooks';
import { html } from '../lib/core.js';
import { savePrefs } from '../lib/db.js';
import { THEMES, theme, lang, t, comingSpring } from '../lib/i18n.js';
import { Icon } from './icons.js';
import { useDismiss } from './ui.js';

export function AppearancePanel() {
  return html`<div class="appearance">
    <div class="label">${t('Theme')}</div>
    <div class="appearance__themes">
      ${THEMES.map((th) => html`<button class="theme-card" key=${th.id} aria-pressed=${theme.value === th.id} onClick=${() => savePrefs({ theme: th.id })}>
        <span class="theme-card__swatch">${th.swatch.map((c) => html`<span style=${{ background: c }} />`)}</span>
        <span class="theme-card__name">${t(th.name)}</span>
        <span class="theme-card__note">${t(th.note)}</span>
      </button>`)}
    </div>
    <div class="label">${t('Language')}</div>
    <${LangButtons} />
  </div>`;
}

export function LangButtons({ class: cls = 'langs' }) {
  return html`<div class=${cls} role="group" aria-label="Language / Ngôn ngữ">
    <button class="lang-btn" aria-pressed=${lang.value === 'en'} onClick=${() => savePrefs({ lang: 'en' })} lang="en">English</button>
    <button class="lang-btn" aria-pressed=${lang.value === 'vi'} onClick=${() => savePrefs({ lang: 'vi' })} lang="vi">Tiếng Việt</button>
  </div>`;
}

/** The navigation button that opens the appearance choices. */
export function AppearanceButton() {
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useDismiss(ref, () => setOpen(false), open);
  return html`<span style=${{ position: 'relative', display: 'inline-flex' }} ref=${ref}>
    <button class="icon-btn" onClick=${() => setOpen(!open)} aria-expanded=${open} title=${t('Theme and language')} aria-label=${t('Theme and language')}><${Icon} name="palette" /></button>
    ${open && html`<div class="popover" style=${{ top: '46px', right: 0, padding: 0, maxWidth: 'none' }}><${AppearancePanel} /></div>`}
  </span>`;
}

/** The seal and greeting of the coming spring: "Xuân Đinh Mùi". */
export function Spring() {
  const s = comingSpring();
  return html`<div class="spring">
    <span class="seal" aria-hidden="true"><span class="seal__big">Xuân</span><span class="seal__small">${s.name}</span></span>
    <span class="spring__text">
      <span class="spring__greeting">${t('Happy Lunar New Year')}</span>
      <span class="label label--brass">${lang.value === 'vi' ? `Xuân ${s.name} · ${s.year}` : `${t('Spring of the {animal}', { animal: t(s.animal) })} · ${s.name} · ${s.year}`}</span>
    </span>
  </div>`;
}

// Peach blossoms (north) and apricot blossoms (south), drifting down slowly.
const BLOSSOM = (fill, center) => `<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><g fill="${fill}">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="20" cy="10.5" rx="6.2" ry="9" transform="rotate(${a} 20 20)"/>`).join('')}</g><circle cx="20" cy="20" r="3.4" fill="${center}"/></svg>`;
const PETAL = (fill) => `<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg"><path d="M10 1C15 5 16 12 10 19C4 12 5 5 10 1Z" fill="${fill}"/></svg>`;

export function Petals({ count = 14 }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => {
    const r = (n) => {
      const x = Math.sin((i + 1) * 9301 + n * 49297) * 233280;
      return x - Math.floor(x);
    };
    const kind = r(1) < 0.55 ? 'peach' : 'apricot';
    const flower = r(2) < 0.45;
    const svg = flower
      ? BLOSSOM(kind === 'peach' ? '#f6b3c0' : '#f7cf57', kind === 'peach' ? '#c2465f' : '#c98a12')
      : PETAL(kind === 'peach' ? '#f4a6b5' : '#f5c84c');
    return {
      svg,
      style: {
        '--x': `${(r(3) * 100).toFixed(1)}%`,
        '--s': `${Math.round((flower ? 18 : 11) + r(4) * 10)}px`,
        '--d': `${(16 + r(5) * 14).toFixed(1)}s`,
        '--delay': `${(-r(6) * 26).toFixed(1)}s`,
        '--drift': `${Math.round((r(7) - 0.4) * 240)}px`,
        '--rot': `${Math.round((r(8) - 0.5) * 720)}deg`,
        '--o': (0.5 + r(9) * 0.4).toFixed(2),
      },
    };
  }), [count]);
  return html`<div class="petals" aria-hidden="true">
    ${items.map((p, i) => html`<span class="petal" key=${i} style=${p.style} dangerouslySetInnerHTML=${{ __html: p.svg }} />`)}
  </div>`;
}
