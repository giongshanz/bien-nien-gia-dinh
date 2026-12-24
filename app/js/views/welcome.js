// The first visit: explore a sample family, begin your own archive, or open an existing one.

import { useRef, useState } from 'preact/hooks';
import { html, api, go } from '../lib/core.js';
import { boot, demo, refreshBoot, loadArchive, toast } from '../lib/db.js';
import { Icon } from '../components/icons.js';
import { Modal } from '../components/ui.js';
import { FolderPicker } from '../components/fields.js';
import { LangButtons } from '../components/appearance.js';
import { Pieces, cell, useSize, NARROW } from '../components/pieces.js';
import { t, lang } from '../lib/i18n.js';
import { fit, labelWidth, widthOf } from '../lib/fit.js';
import { reach } from '../lib/pieces.js';

async function opened() {
  await refreshBoot();
  if (boot.value.library) await loadArchive();
}

export function Welcome() {
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(null);
  const d = demo.value;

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

  const ref = useRef();
  const size = useSize(ref);
  const choices = [
    { id: 'sample', color: 'var(--c-journey)', title: t('Explore a sample family'), text: t('Four generations of the fictional Trần family, from 1935 to Tết 2026. Its photographs are fetched the first time (33 MB).'), onClick: startDemo },
    { id: 'new', color: 'var(--c-people)', title: t("Begin your family's archive"), text: t('Point to the folders where your photographs already live. They stay exactly where they are.'), onClick: () => setMode('new') },
    { id: 'open', color: 'var(--c-archive)', title: t('Open an existing archive'), text: t('A Family Chronicles folder, for example on an external drive or from a backup.'), onClick: () => setPicker('open') },
  ];
  return html`<div class="welcome" ref=${ref}>
    ${size && html`<${Front} W=${size.w} H=${size.h} choices=${choices} busy=${busy} d=${d} />`}
    ${mode === 'new' && html`<${NewArchive} onClose=${() => setMode(null)} />`}
    ${picker === 'open' && html`<${FolderPicker} title=${t('Open an archive')} action=${t('Open this archive')} onClose=${() => setPicker(null)} onPick=${(p, s) => (s.isLibrary ? openExisting(p) : toast(t('That folder is not a Family Chronicles archive.'), 'error'))} />`}
  </div>`;
}

/** The archive did not open. On the website that is most often someone who has not been invited yet. */
export function Closed({ message }) {
  const ref = useRef();
  const size = useSize(ref);
  const [what, ...more] = t(message).split(/(?<=\.)\s+/);
  const web = document.documentElement.hasAttribute('data-website');
  const choices = [more.length
    ? { id: 'shut', color: 'var(--c-journey)', title: what.replace(/\.$/, ''), text: more.join(' ') }
    : { id: 'shut', color: 'var(--c-journey)', title: t('The archive could not be opened'), text: web ? what : `${what}. ${t('Is the Family Chronicles service still running?')}` }];
  return html`<div class="welcome" ref=${ref}>${size && html`<${Front} W=${size.w} H=${size.h} choices=${choices} shut />`}</div>`;
}

/** The first page: what this is on one large piece, and the ways in on the pieces that fit to it. */
function Front({ W, H: screen, choices, busy, d, shut }) {
  const phone = W < NARROW;
  const [gap, r, corner] = phone ? [5, 14, 12] : [7, Math.min(27, W / 54), 18];
  const lead = t("The photographs, the voices and the stories behind them, kept together for one family.");
  // On a phone every way in is as high as its words and the knob above them, so that no cut crosses a
  // word. The first piece takes the rest; on a screen too small for that the page scrolls.
  const rows = (width) => Math.ceil((width * 1.03) / (W - 40));
  const ways = phone && !busy ? choices.map((c) => reach(r) + gap + 20 + 27 * rows(widthOf(c.title) * 25) + 20 * rows(labelWidth(c.text, 14.5))) : [];
  const under = ways.reduce((sum, h) => sum + h, 0);
  const above = 106 + 25 * rows(labelWidth(lead, 17)); // the first piece without its title
  const H = phone ? Math.max(screen, Math.ceil(above + 84 + under)) : screen;
  const line = phone ? Math.round(Math.min(H * 0.44, H - under)) : Math.round(W * 0.52);
  const say = phone ? [0, 0, W, line] : [0, 0, line, H];
  const n = busy ? 1 : choices.length;
  const place = (i) => {
    const at = (k) => Math.round(phone ? line + ways.slice(0, k).reduce((sum, h) => sum + h, 0) + ((H - line - under) * k) / n : (H * k) / n);
    return cell(phone ? [0, at(i), W, at(i + 1)] : [line, at(i), W, at(i + 1)], W, H, { gap });
  };
  const pad = phone ? 20 : Math.round(W * 0.045);
  const title = fit(t('The Family Chronicles'), say[2] - 2 * pad, phone ? Math.min(H * 0.19, line - above) : H * 0.42, { max: 170, lines: 3, leading: 1.02 });
  const side = phone ? 20 : Math.round(r * 2.18 + 28); // a knob never reaches the words
  const items = [
    { key: 'say', ...cell(say, W, H, { gap }), color: 'var(--c-home)', out: 1,
      children: html`<span class="welcome__say" style=${{ padding: phone ? '14px 20px' : `26px ${pad}px 34px` }}>
        <${LangButtons} class="langs welcome__langs" />
        <span class="welcome__what"><h1 class="big" style=${{ fontSize: `${title.size}px`, lineHeight: 1.02 }}>${title.rows.map((row) => html`<span class="line">${row}</span>`)}</h1>
          <span class="lead">${lead}</span></span>
        <span class="welcome__private">${!shut && t('Everything stays on this computer. Your photographs are never modified, moved or uploaded, and there is no account to create.')}</span>
      </span>` },
    ...(busy ? [{ key: 'busy', ...place(0), color: 'var(--c-journey)', out: 0, children: html`<span class="welcome__way" style=${{ paddingLeft: `${side}px` }} role="status">
        <span class="title">${t(d?.step || 'Preparing')}</span>
        <span class="working__bar"><i style=${{ width: `${d?.total ? (d.done / d.total) * 100 : 5}%` }} /></span>
        <span>${d?.total ? `${d.done} / ${d.total}` : t('This takes a few seconds.')}</span></span>` }]
      : choices.map((c, i) => ({ key: c.id, ...place(i), color: c.color, out: -i, onClick: c.onClick,
        children: html`<span class="welcome__way" style=${{ paddingLeft: `${side}px` }}><span class="title">${c.title}</span><span>${c.text}</span></span>` }))),
  ];
  return html`<${Pieces} items=${items} gap=${gap} r=${r} corner=${corner} style=${{ height: `${H}px` }} class=${phone ? 'welcome__wall welcome__wall--phone' : 'welcome__wall'} />`;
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
        <span class="field__hint">${t('Read only: the app never writes into these folders. You can add more later under “Photo folders and backups”.')}</span></div>
    </div>
    ${picker === 'where' && html`<${FolderPicker} title=${t('Where to keep the archive')} action=${t('Keep it here')} onClose=${() => setPicker(null)} onPick=${(p) => { setWhere(p); setPicker(null); }} />`}
    ${picker === 'photos' && html`<${FolderPicker} title=${t('Choose a folder of photographs')} action=${t('Add this folder')} onClose=${() => setPicker(null)} onPick=${(p) => { if (!photos.includes(p)) setPhotos([...photos, p]); setPicker(null); }} />`}
  </${Modal}>`;
}
