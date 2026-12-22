// The first visit: explore a sample family, begin your own archive, or open an existing one.

import { useState } from 'preact/hooks';
import { html, api, go } from '../lib/core.js';
import { boot, demo, refreshBoot, loadArchive, toast } from '../lib/db.js';
import { Icon } from '../components/icons.js';
import { Modal } from '../components/ui.js';
import { FolderPicker } from '../components/fields.js';
import { AppearanceButton, LangButtons, Petals, Spring } from '../components/appearance.js';
import { t, lang, theme } from '../lib/i18n.js';

// Happy moments on the wall: drawn, like the sample family, so nobody's real photographs are used.
const MEMORIES = () => [
  { src: 'banh-chung', caption: t('Wrapping bánh chưng'), left: '7%', top: '15%', wide: true, rot: -3 },
  { src: 'li-xi', caption: t('Lucky money'), left: '62%', top: '9%', rot: 3 },
  { src: 'kite', caption: t('Summer in the village'), left: '11%', top: '56%', rot: 2.5 },
  { src: 'ride-home', caption: t('Bringing Tết home'), left: '45%', top: '52%', wide: true, rot: -2 },
];

async function opened() {
  await refreshBoot();
  if (boot.value.library) await loadArchive();
}

export function Welcome() {
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const d = demo.value;
  const { online } = boot.value;

  const startDemo = async () => {
    setBusy(true);
    try {
      await api.post('/api/library/demo', { lang: lang.value });
      // The service builds the sample archive and announces it when ready.
      const wait = setInterval(async () => {
        const b = await api.get('/api/bootstrap');
        if (b.library) { clearInterval(wait); await opened(); }
        if (b.demo?.error) { clearInterval(wait); setBusy(false); toast(b.demo.error, 'error'); }
      }, 800);
    } catch (e) { toast(e.message, 'error'); setBusy(false); }
  };

  const openExisting = async (path) => {
    setPicker(null);
    try {
      await api.post('/api/library/open', { path });
      await opened();
    } catch (e) { toast(e.message, 'error'); }
  };

  return html`<div class="welcome">
    ${theme.value === 'tet' && html`<${Petals} />`}
    <div class="welcome__prefs"><${LangButtons} class="welcome__lang" /><${AppearanceButton} /></div>
    <div class="welcome__art" aria-hidden="true">
      ${MEMORIES().map((m, i) => html`<figure key=${m.src} class=${`memory rise ${m.wide ? 'memory--wide' : ''}`} style=${{ left: m.left, top: m.top, rotate: `${m.rot}deg`, animationDelay: `${150 + i * 140}ms` }}>
        <img src=${`/bien-nien-gia-dinh/app/img/memory-${m.src}.svg`} alt="" /><figcaption>${m.caption}</figcaption></figure>`)}
    </div>
    <div class="welcome__body">
      ${theme.value === 'tet' && html`<${Spring} />`}
      <div class="label label--brass">${t('A private museum for one family')}</div>
      <h1 class="display">${t('The Family|Chronicles').split('|').map((line, i) => html`${i ? html`<br />` : ''}${line}`)}</h1>
      <p class="lead" style=${{ maxWidth: '30em', margin: 0 }}>${t("Not a place to store photographs: a place to keep the stories behind them, and to walk through your family's history.")}</p>
      ${busy ? html`<div class="stack" style=${{ marginTop: '16px' }}>
          <div class="label">${t(d?.step || 'Preparing')}${d?.total ? ` · ${d.done} / ${d.total}` : ''}</div>
          <div class="darkroom__bar" style=${{ width: '280px' }}><i style=${{ width: `${d?.total ? (d.done / d.total) * 100 : 5}%` }} /></div>
          <p class="faint">${t("Developing the Trần family's photographs. This takes a few seconds.")}</p></div>`
        : html`<div class="welcome__choices">
          <button class="choice choice--first" onClick=${startDemo}>
            <span class="choice__icon"><${Icon} name="people" /></span>
            <span class="choice__title">${t('Explore a sample family')}</span><span class="choice__arrow"><${Icon} name="right" /></span>
            <span class="choice__text">${t('Four generations of the fictional Trần family: about 130 photographs, from a village in 1935 to Tết 2026.')}</span>
          </button>
          ${!online && html`<button class="choice" onClick=${() => setMode('new')}>
            <span class="choice__icon"><${Icon} name="plus" /></span>
            <span class="choice__title">${t("Begin your family's archive")}</span><span class="choice__arrow"><${Icon} name="right" /></span>
            <span class="choice__text">${t('Point to the folders where your photographs already live. They stay exactly where they are.')}</span>
          </button>
          <button class="choice" onClick=${() => setPicker('open')}>
            <span class="choice__icon"><${Icon} name="folder" /></span>
            <span class="choice__title">${t('Open an existing archive')}</span><span class="choice__arrow"><${Icon} name="right" /></span>
            <span class="choice__text">${t('A Family Chronicles folder, for example on an external drive or from a backup.')}</span>
          </button>`}
        </div>`}
      <div class="privacy"><${Icon} name="vault" /><span>${online ? t('An online sample: whatever you change here stays in this tab and is gone when you reload.') : t('Everything stays on this computer. Your photographs are never modified, moved or uploaded, and there is no account to create.')}</span></div>
    </div>
    ${mode === 'new' && html`<${NewArchive} onClose=${() => setMode(null)} />`}
    ${picker === 'open' && html`<${FolderPicker} title=${t('Open an archive')} action=${t('Open this archive')} onClose=${() => setPicker(null)} onPick=${(p, s) => (s.isLibrary ? openExisting(p) : toast(t('That folder is not a Family Chronicles archive.'), 'error'))} />`}
  </div>`;
}

/** Create a new archive: a family name, where to keep it, and the photo folders it reads. */
export function NewArchive({ onClose }) {
  const [name, setName] = useState('');
  const [where, setWhere] = useState('');
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const n = name.trim();
  const familyName = n ? (/^(the|gia đình)\s/i.test(n) ? n : lang.value === 'vi' ? `Gia đình ${/^họ\s/i.test(n) ? n : `họ ${n}`}` : `The ${n} Family`) : t('Our Family');
  const create = async () => {
    setBusy(true);
    try {
      const dir = `${where.replace(/[\\/]+$/, '')}\\${familyName.replace(/[<>:"/\\|?*]/g, '')} Chronicle`;
      await api.post('/api/library/open', { path: dir, create: true, name: familyName });
      for (const p of photos) await api.post('/api/sources', { path: p });
      await opened();
      go('/');
    } catch (e) { toast(e.message, 'error'); setBusy(false); }
  };
  return html`<${Modal} title=${t("Begin your family's archive")} onClose=${() => !busy && onClose()}
      foot=${html`<span class="spacer" /><button class="btn" onClick=${onClose} disabled=${busy}>${t('Cancel')}</button>
        <button class="btn btn--primary" disabled=${!where || busy} onClick=${create}>${busy ? t('Creating…') : t('Create the archive')}</button>`}>
    <div class="stack" style=${{ gap: '22px' }}>
      <label class="field"><span class="field__label">${t('The family')}</span>
        <input class="input input--display" placeholder="Nguyễn" value=${name} onInput=${(e) => setName(e.currentTarget.value)} />
        <span class="field__hint">${name.trim() ? t('It will be called “{name}”.', { name: familyName }) : t('A family name, such as Nguyễn or Trần.')}</span></label>
      <div class="field"><span class="field__label">${t('Where to keep the archive')}</span>
        <div class="row"><button class="btn" onClick=${() => setPicker('where')}><${Icon} name="folder" size=${16} />${where ? t('Change') : t('Choose a folder')}</button><span class="faint" style=${{ wordBreak: 'break-all' }}>${where}</span></div>
        <span class="field__hint">${t('A new folder “{name} Chronicle” will be created inside it for names, stories and voices. Keep it somewhere you back up.', { name: familyName })}</span></div>
      <div class="field"><span class="field__label">${t('Your photographs')}</span>
        ${photos.map((p) => html`<div class="row"><${Icon} name="folder" size=${16} /><span class="muted" style=${{ wordBreak: 'break-all' }}>${p}</span><button class="icon-btn" onClick=${() => setPhotos(photos.filter((x) => x !== p))} aria-label=${t('Remove')}><${Icon} name="close" size=${15} /></button></div>`)}
        <div><button class="btn" onClick=${() => setPicker('photos')}><${Icon} name="plus" size=${16} />${t('Add a photo folder')}</button></div>
        <span class="field__hint">${t('Read only: the app never writes into these folders. You can add more later in the Vault.')}</span></div>
    </div>
    ${picker === 'where' && html`<${FolderPicker} title=${t('Where to keep the archive')} action=${t('Keep it here')} onClose=${() => setPicker(null)} onPick=${(p) => { setWhere(p); setPicker(null); }} />`}
    ${picker === 'photos' && html`<${FolderPicker} title=${t('Choose a folder of photographs')} action=${t('Add this folder')} onClose=${() => setPicker(null)} onPick=${(p) => { if (!photos.includes(p)) setPhotos([...photos, p]); setPicker(null); }} />`}
  </${Modal}>`;
}
