// Search: the universal door. Type a name, a year, a place or words from a story.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, go } from '../lib/core.js';
import { paletteOpen, viewerList, db, lifeSpan, thumb } from '../lib/db.js';
import { search } from '../lib/find.js';
import { t, fdate, plural } from '../lib/i18n.js';
import { Portrait, relationText } from '../components/ui.js';
import { Icon } from '../components/icons.js';

export function Palette() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef();
  useEffect(() => { input.current?.focus(); }, []);
  const close = () => { paletteOpen.value = false; };
  const res = useMemo(() => (q.trim() ? search(q) : null), [q, db()]);

  const items = [];
  if (res) {
    for (const y of res.years) {
      items.push(y.decade != null
        ? { group: t('Time'), key: `d${y.decade}`, name: fdate(`${String(y.decade).slice(0, 3)}X`), sub: plural(y.count, 'photograph'), icon: 'journey', go: () => go(`/journey?y=${y.decade}`) }
        : { group: t('Time'), key: `y${y.year}`, name: String(y.year), sub: `${plural(y.count, 'photograph')} · ${t('walk to it in the Journey')}`, icon: 'journey', go: () => go(`/journey?y=${y.year}`) });
    }
    for (const p of res.people) items.push({ group: t('People'), key: p.id, person: p, name: p.name, sub: [lifeSpan(p), relationText(p.id)].filter(Boolean).join(' · '), go: () => go(`/people/${p.id}`) });
    for (const e of res.events) items.push({ group: t('Events'), key: e.id, name: e.title, sub: e.date ? fdate(e.date) : '', thumb: e.cover, go: () => go(`/events/${e.id}`) });
    for (const p of res.places) items.push({ group: t('Places'), key: p.id, name: p.name, sub: p.area || '', icon: 'pin', go: () => go(`/archive?place=${p.id}`) });
    const photoIds = res.photos.map((p) => p.id);
    for (const p of res.photos) {
      items.push({ group: t('Photographs'), key: p.id, name: p.title || p.caption?.slice(0, 60) || p.name, sub: [p.date ? fdate(p.date, { short: true }) : t('Undated'), p.folder].filter(Boolean).join(' · '), thumb: p.id,
        go: () => { viewerList.value = photoIds; go(`${location.pathname}?photo=${p.id}`, { transition: false }); } });
    }
  }
  const pick = (i) => { const it = items[i]; if (!it) return; close(); it.go(); };
  let lastGroup = null;
  return html`<div class="scrim" onClick=${close} />
    <div class="palette" role="dialog" aria-label=${t('Search')}>
      <input ref=${input} class="palette__input" value=${q} placeholder=${t('Search names, years, places, stories…')} aria-label=${t('Search')}
        onInput=${(e) => { setQ(e.currentTarget.value); setSel(0); }}
        onKeyDown=${(e) => {
          if (e.key === 'Escape') { e.preventDefault(); close(); }
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
        }} />
      <div class="palette__results">
        ${!q.trim() && html`<div class="palette__hint"><span>${t('Try a name, a year such as 1984, a decade such as 1960s, a place, or words from a story.')}</span></div>
          <div class="palette__hint"><span>${t('Accents are optional: “ha noi” finds Hà Nội.')}</span></div>`}
        ${q.trim() && !items.length && html`<div class="palette__hint"><span>${t('Nothing found for “{q}”.', { q })}</span></div>`}
        ${items.map((it, i) => {
          const head = it.group !== lastGroup ? html`<div class="palette__group label">${it.group}</div>` : null;
          lastGroup = it.group;
          return html`${head}<button class="palette__item" aria-selected=${i === sel} onMouseEnter=${() => setSel(i)} onClick=${() => pick(i)} key=${it.group + it.key}>
            ${it.person ? html`<${Portrait} person=${it.person} size=${44} round />`
              : it.thumb ? html`<span class="palette__thumb"><img src=${thumb(it.thumb)} alt="" loading="lazy" /></span>`
                : html`<span class="palette__thumb" style=${{ display: 'grid', placeItems: 'center', color: 'var(--brass)' }}><${Icon} name=${it.icon || 'search'} /></span>`}
            <span><div class="palette__name">${it.name}</div><div class="palette__sub">${it.sub}</div></span>
          </button>`;
        })}
        ${items.length > 0 && html`<div class="palette__hint"><span><span class="kbd">↑</span> <span class="kbd">↓</span> ${t('to move')} · <span class="kbd">Enter</span> ${t('to open')} · <span class="kbd">Esc</span> ${t('to close')}</span></div>`}
      </div>
    </div>`;
}
