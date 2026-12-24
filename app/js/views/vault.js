// Photo folders and backups: where the pictures come from, a second copy of what the family has
// written, and whose family this is. What only a technical person asks for is folded away at the end.

import { useEffect, useState } from 'preact/hooks';
import { html, api, go, cx } from '../lib/core.js';
import { boot, db, indexing, verifying, demo, refreshBoot, refreshKnowledge, refreshCatalog, loadArchive, updateLibrary, toast } from '../lib/db.js';
import { t, lang, dateTime } from '../lib/i18n.js';
import { plural } from '../components/ui.js';
import { FolderPicker } from '../components/fields.js';
import { NewArchive } from './welcome.js';
import { Icon } from '../components/icons.js';

const bytes = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const COLLECTION_NAMES = { people: 'People', relations: 'Relationships', places: 'Places', events: 'Events', chapters: 'Chapters', stories: 'Stories', recordings: 'Recordings', photos: 'Photo notes' };

/** Whole days since then, by the calendar: 0 is today, 1 is yesterday. */
const daysAgo = (iso) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
/** "today at 09:12", "yesterday at 20:40", or the whole date. */
function when(iso) {
  const n = daysAgo(iso);
  if (n > 1) return dateTime(iso);
  const time = new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return n === 1 ? t('yesterday at {time}', { time }) : t('today at {time}', { time });
}
/** Do it, and say so when it does not work. */
const trying = async (work) => { try { await work(); } catch (e) { toast(e.message, 'error'); } };

const Panel = ({ title, class: cls, children }) => html`<section class=${cx('vault__panel on-card', cls)}><h2 class="title">${title}</h2>${children}</section>`;
const Fold = ({ title, children }) => html`<details class="vault__fold"><summary><span>${title}</span><${Icon} name="chevronDown" /></summary><div class="vault__inside">${children}</div></details>`;
const Bar = ({ done, total }) => html`<span class="working__bar vault__bar"><i style=${{ width: `${(done / Math.max(1, total)) * 100}%` }} /></span>`;

export function Vault() {
  const d = db();
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [picker, setPicker] = useState(null);
  const idx = indexing.value;
  const ver = verifying.value;
  const load = () => {
    api.get('/api/status').then(setStatus).catch(() => {});
    api.get('/api/history').then(setHistory).catch(() => {});
  };
  useEffect(load, [idx?.running, ver?.running, d.rev]);
  const close = () => setPicker(null);

  const addSource = (path) => trying(async () => {
    close();
    await api.post('/api/sources', { path });
    await refreshBoot();
    toast(t('The folder is added. Its photographs appear one after another.'));
  });
  const openAnother = (path, folder) => trying(async () => {
    close();
    if (!folder.isLibrary) { toast(t('No family has been kept in that folder yet.'), 'error'); return; }
    await api.post('/api/library/open', { path });
    await refreshBoot();
    await loadArchive();
    go('/');
  });
  const [copying, setCopying] = useState(false);
  const backup = async (target) => {
    close();
    setCopying(true);
    await trying(async () => {
      const r = await api.post('/api/backup', { target });
      await refreshBoot();
      toast(t('Backed up {files} ({size})', { files: plural(r.files, 'file'), size: bytes(r.bytes) }));
    });
    setCopying(false);
  };

  return html`<div class="page vault">
    <header class="vault__head">
      <h1 class="display">${t('Photo folders and backups')}</h1>
      <p class="lead">${t('The photographs stay where they are on this computer. Here you choose the folders to show, and keep a second copy of everything the family has written.')}</p>
    </header>
    <div class="vault__cols">
      <div class="vault__col">
        <${Folders} idx=${idx} status=${status} onAdd=${() => setPicker('source')} />
        <${Whose} onNew=${() => setPicker('new')} onOpen=${() => setPicker('open')} />
      </div>
      <div class="vault__col">
        <${Backup} copying=${copying} onStart=${() => setPicker('backup')} />
        <${Whole} ver=${ver} />
      </div>
    </div>
    <div class="vault__folds">
      <${Earlier} history=${history} onDone=${load} />
      <${Details} status=${status} />
      <${Fold} title=${t('Privacy')}><ul>
        <li>${t('This app needs no account and sends nothing to the internet by itself.')}</li>
        <li>${t('Only this computer can open it.')}</li>
        <li>${t('Your photographs are never changed, moved or deleted.')}</li>
        <li>${t('A recording that is removed is put aside in the history folder, not destroyed.')}</li>
      </ul></${Fold}>
    </div>

    ${picker === 'source' && html`<${FolderPicker} title=${t('Add a photo folder')} action=${t('Add this folder')} onClose=${close} onPick=${addSource} />`}
    ${picker === 'backup' && html`<${FolderPicker} title=${t('Where should the backup go?')} action=${t('Back up here')} hint=${t('An external drive is best.')} onClose=${close} onPick=${backup} />`}
    ${picker === 'open' && html`<${FolderPicker} title=${t('Open the folder of another family')} action=${t('Open this folder')} onClose=${close} onPick=${openAnother} />`}
    ${picker === 'new' && html`<${NewArchive} onClose=${close} />`}
  </div>`;
}

/** Where the photographs come from. */
function Folders({ idx, status, onAdd }) {
  const lib = boot.value.library;
  const count = new Map();
  for (const p of db().photos) count.set(p.src, (count.get(p.src) || 0) + 1);
  const leave = (s) => {
    if (!confirm(t('Stop showing “{name}”? The photographs stay in their folder, and everything written about them is kept.', { name: s.label }))) return;
    trying(async () => { await api.del(`/api/sources/${s.id}`); await refreshBoot(); await refreshCatalog(); });
  };
  return html`<${Panel} title=${t('Photo folders')} class="vault__first">
    <ul class="vault__folders">
      ${lib.sources.map((s) => html`<li key=${s.id}>
        <span class="vault__icon"><${Icon} name="folder" /></span>
        <div><strong>${s.label}</strong><span class="vault__path">${s.path}</span>
          ${s.available ? html`<span>${plural(count.get(s.id) || 0, 'photograph')}</span>` : html`<span class="vault__off">${t('Cannot be found right now. Is the drive plugged in?')}</span>`}</div>
        <button type="button" class="icon-btn" aria-label=${t('Stop showing this folder')} title=${t('Stop showing this folder')} onClick=${() => leave(s)}><${Icon} name="close" /></button>
      </li>`)}
    </ul>
    <div class="vault__ways">
      <button type="button" class="btn btn--primary" onClick=${onAdd}><${Icon} name="plus" />${t('Add a photo folder')}</button>
      <button type="button" class="btn" disabled=${idx?.running} onClick=${() => trying(async () => { await api.post('/api/scan'); toast(t('Looking for new photographs…')); })}>${t('Look for new photographs')}</button>
    </div>
    ${idx?.running ? html`<div class="vault__now"><span>${t('Preparing photograph {done} of {found}', { done: idx.done, found: idx.found })}</span><${Bar} done=${idx.done} total=${idx.found} /></div>`
      : idx?.finishedAt && html`<p class="vault__note">${t('Last looked {when}', { when: when(idx.finishedAt) })}</p>`}
    ${status?.missing > 0 && html`<p class="vault__off">${t('{photos} cannot be found in these folders any more', { photos: plural(status.missing, 'photograph') })}</p>`}
    ${status?.unsupported > 0 && html`<p class="vault__note">${t('{files} cannot be shown here yet (HEIC and similar)', { files: plural(status.unsupported, 'file') })}</p>`}
    <p class="vault__note">${t('This app only reads these folders. It never changes, moves or deletes anything in them.')}</p>
  </${Panel}>`;
}

/** A second copy of everything the family has written. */
function Backup({ copying, onStart }) {
  const last = boot.value.library.lastBackup;
  const n = last ? daysAgo(last.at) : null;
  return html`<${Panel} title=${t('Backups')} class="vault__copy">
    <p class="vault__big">${n == null ? t('Not backed up yet') : n < 1 ? t('Backed up today') : n === 1 ? t('Backed up yesterday') : t('Backed up {n} days ago', { n })}</p>
    ${last && html`<p class="vault__path">${last.path}</p>`}
    <p>${t('Copies everything the family has written and recorded into a folder you choose, best on another drive. Please copy the photo folders yourself as well.')}</p>
    <div class="vault__ways"><button type="button" class="btn btn--primary" disabled=${copying} onClick=${onStart}>${copying ? t('Backing up…') : t('Back up now')}</button></div>
  </${Panel}>`;
}

/** Whose family this is, and through whose eyes it is told. */
function Whose({ onNew, onOpen }) {
  const d = db();
  const lib = boot.value.library;
  const dm = demo.value;
  const [name, setName] = useState(lib.name);
  const rebuild = () => {
    if (!confirm(t('Rebuild the sample family in this language? Anything you added to it is replaced.'))) return;
    trying(() => api.post('/api/library/demo', { rebuild: true, lang: lang.value }));
  };
  return html`<${Panel} title=${t('Our family')}>
    <div class="vault__two">
      <label class="field"><span class="field__label">${t('Name')}</span>
        <input class="input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} onBlur=${() => name.trim() && name !== lib.name && trying(() => updateLibrary({ name: name.trim() }))} /></label>
      <label class="field"><span class="field__label">${t('Who is looking')}</span>
        <select class="select" value=${d.perspective || ''} onChange=${(e) => { const perspective = e.currentTarget.value || null; trying(() => updateLibrary({ perspective })); }}>
          <option value="">${t('No one in particular')}</option>${d.peopleList.map((p) => html`<option value=${p.id}>${p.name}</option>`)}</select></label>
    </div>
    <p class="vault__note">${t('Everyone is then described in relation to this person: “your grandmother”.')}</p>
    ${lang.value === 'en' && html`<label class="check"><input type="checkbox" checked=${d.settings.vietnameseKinship !== false} onChange=${(e) => { const vietnameseKinship = e.currentTarget.checked; trying(() => updateLibrary({ settings: { vietnameseKinship } })); }} />
      Also show Vietnamese kinship terms (bà nội, cậu, cô…)</label>`}
    ${lib.isDemo && html`<p>${t('This is a made-up family, for looking around. Begin with your own whenever you like; this one stays here and can be opened again.')}</p>`}
    <div class="vault__ways">
      <button type="button" class=${cx('btn', lib.isDemo && 'btn--primary')} onClick=${onNew}><${Icon} name="plus" />${lib.isDemo ? t('Begin with our own family') : t('Begin a new family')}</button>
      <button type="button" class="btn" onClick=${onOpen}>${t('Open another family')}</button>
      ${lib.isDemo && lib.demoLang !== lang.value && html`<button type="button" class="btn" disabled=${dm?.running} onClick=${rebuild}>${dm?.running ? `${t(dm.step || 'Preparing')}${dm.total ? ` ${dm.done}/${dm.total}` : ''}` : t('Rebuild the sample family in English')}</button>`}
    </div>
  </${Panel}>`;
}

/** Are the photographs still as they were on the first day? */
function Whole({ ver }) {
  const v = boot.value.library.lastVerify;
  const wrong = ver && !ver.running ? [...(ver.changed || []).map((x) => [t('Changed'), x]), ...(ver.missing || []).map((x) => [t('Missing'), x]), ...(ver.unreadable || []).map((x) => [t('Unreadable'), x])] : [];
  return html`<${Panel} title=${t('Are the photographs still whole?')}>
    ${ver?.running ? html`<div class="vault__now"><span>${t('Checking {done} of {total}…', { done: ver.checked, total: ver.total })}</span><${Bar} done=${ver.checked} total=${ver.total} /></div>`
      : v ? html`<p class="vault__big">${v.changed || v.missing || v.unreadable ? t('Some need a look') : t('Every one is whole')}</p>
        <p class="vault__note">${[t('Checked {when}', { when: when(v.at) }), t('{n} intact', { n: v.intact }), v.changed && t('{n} changed', { n: v.changed }), v.missing && t('{n} missing', { n: v.missing }), v.unreadable && t('{n} unreadable', { n: v.unreadable })].filter(Boolean).join(', ')}</p>`
        : html`<p class="vault__big">${t('Not checked yet')}</p>`}
    ${wrong.length > 0 && html`<ul class="vault__wrong">${wrong.slice(0, 12).map(([what, x]) => html`<li key=${x.path || x}><strong>${what}</strong> ${x.path || x}</li>`)}</ul>`}
    <p>${t('An ageing drive sometimes damages a file without a word. This reads every photograph again and compares it with the first day.')}</p>
    <div class="vault__ways"><button type="button" class="btn" disabled=${ver?.running} onClick=${() => trying(() => api.post('/api/verify'))}>${t('Check the photographs')}</button></div>
  </${Panel}>`;
}

/** The versions from before each change. */
function Earlier({ history, onDone }) {
  const back = (h, what) => {
    if (!confirm(t('Go back to “{what}” as it was {when}? The present version is kept too.', { what, when: when(h.at) }))) return;
    trying(async () => { await api.post('/api/history/restore', { file: h.file }); await refreshKnowledge(); toast(t('It is back')); onDone(); });
  };
  return html`<${Fold} title=${t('Get back an earlier version')}>
    <p>${t('Before anything is changed, the version from before is kept here. If something was removed by mistake, take it back.')}</p>
    ${history.length ? html`<ul class="vault__earlier">${history.slice(0, 40).map((h) => {
      const what = t(COLLECTION_NAMES[h.collection] || h.collection);
      return html`<li key=${h.file}><strong>${what}</strong><span>${when(h.at)}</span><button type="button" class="btn btn--small" onClick=${() => back(h, what)}>${t('Take it back')}</button></li>`;
    })}</ul>` : html`<p class="muted">${t('Nothing here yet. It fills up after the first changes.')}</p>`}
  </${Fold}>`;
}

function Details({ status }) {
  const twice = status ? status.files - status.photos : 0;
  return html`<${Fold} title=${t('For whoever knows computers')}>
    <p>${t('Everything the family has written is in this folder:')} <span class="vault__path">${boot.value.library.path}</span></p>
    <p>${t('Inside: data/ (names, stories and dates as readable JSON), recordings/, music/, history/ (the earlier versions) and cache/ (small pictures, safe to delete). A README explains the format to anyone, even without this app.')}</p>
    ${status && html`<p>${[plural(status.photos, 'photograph'), plural(status.files, 'file'), twice > 0 && t('{n} duplicates recognised', { n: twice })].filter(Boolean).join(', ')}. ${t('Previews: {size}', { size: status.cache.human })}.</p>`}
    <p>${t('The check compares the SHA-256 fingerprint of each file with the one taken when it was first read. Earlier versions are kept at most once every ten minutes per file, the latest 200.')}</p>
  </${Fold}>`;
}
