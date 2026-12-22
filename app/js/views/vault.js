// The Vault: the conservation department. Where the photographs come from, how the archive is
// kept safe (backups, restore points, verification), who is looking, and how the museum looks.

import { useEffect, useState } from 'preact/hooks';
import { html, api, go } from '../lib/core.js';
import { boot, db, indexing, verifying, demo, refreshBoot, refreshKnowledge, refreshCatalog, loadArchive, updateLibrary, toast } from '../lib/db.js';
import { t, lang, dateTime } from '../lib/i18n.js';
import { plural } from '../components/ui.js';
import { FolderPicker } from '../components/fields.js';
import { AppearancePanel } from '../components/appearance.js';
import { NewArchive } from './welcome.js';
import { Icon } from '../components/icons.js';

const bytes = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const COLLECTION_NAMES = { people: 'People', relations: 'Relationships', places: 'Places', events: 'Events', chapters: 'Chapters', stories: 'Stories', recordings: 'Recordings', photos: 'Photo notes' };
const when = (iso) => (iso ? dateTime(iso) : t('never'));

export function Vault() {
  const d = db();
  const lib = boot.value.library;
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [picker, setPicker] = useState(null);
  const [name, setName] = useState(lib.name);
  const [busy, setBusy] = useState('');
  const idx = indexing.value;
  const ver = verifying.value;
  const dm = demo.value;
  const load = () => {
    api.get('/api/status').then(setStatus).catch(() => {});
    api.get('/api/history').then(setHistory).catch(() => {});
  };
  useEffect(load, [idx?.running, ver?.running, d.rev]);

  const addSource = async (path) => {
    setPicker(null);
    try {
      await api.post('/api/sources', { path });
      await refreshBoot();
      toast(t('Folder added. The darkroom is developing its photographs.'));
    } catch (e) { toast(e.message, 'error'); }
  };
  const backup = async (target) => {
    setPicker(null);
    setBusy('backup');
    try {
      const r = await api.post('/api/backup', { target });
      await refreshBoot();
      toast(t('Backed up {files} ({size})', { files: plural(r.files, 'file'), size: bytes(r.bytes) }));
    } catch (e) { toast(e.message, 'error'); }
    setBusy('');
  };
  const openArchive = async (path, s) => {
    setPicker(null);
    if (!s.isLibrary) { toast(t('That folder is not a Family Chronicles archive.'), 'error'); return; }
    await api.post('/api/library/open', { path });
    await refreshBoot();
    await loadArchive();
    go('/');
  };
  const restore = async (h) => {
    if (!confirm(t('Restore “{what}” as it was on {when}? The current version is kept as a restore point first.', { what: t(COLLECTION_NAMES[h.collection] || h.collection), when: when(h.at) }))) return;
    try {
      await api.post('/api/history/restore', { file: h.file });
      await refreshKnowledge();
      toast(t('Restored'));
      load();
    } catch (e) { toast(e.message, 'error'); }
  };
  const rebuildDemo = async () => {
    if (!confirm(t('Rebuild the sample family in this language? Anything you added to the sample archive is replaced.'))) return;
    try {
      await api.post('/api/library/demo', { rebuild: true, lang: lang.value });
    } catch (e) { toast(e.message, 'error'); }
  };
  const days = lib.lastBackup ? Math.floor((Date.now() - Date.parse(lib.lastBackup.at)) / 864e5) : null;
  const v = lib.lastVerify;

  return html`<div class="page vault">
    <div class="page__head">
      <div>
        <div class="label page__kicker">${t('The Vault')}</div>
        <h1 class="display">${t('Keeping it safe')}</h1>
        <p class="lead" style=${{ margin: '14px 0 0', maxWidth: '36em' }}>${t("Everything is on this computer and nowhere else. The photographs stay in their folders, untouched; the family's knowledge lives in plain files in the archive folder.")}</p>
      </div>
    </div>

    <div class="vault__grid">
      <section class="vcard">
        <h2 class="vcard__title">${t('The archive')}</h2>
        <label class="field"><span class="field__label">${t('Name')}</span>
          <input class="input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} onBlur=${() => name.trim() && name !== lib.name && updateLibrary({ name: name.trim() })} /></label>
        <div class="vcard__path"><${Icon} name="folder" size=${15} /><span>${lib.path}</span></div>
        <p class="faint vcard__note">${t('Inside: data/ (names, stories, dates as readable JSON), recordings/, music/, history/ (restore points) and cache/ (previews, safe to delete). A README explains the format to anyone, even without this app.')}</p>
        ${lib.isDemo && html`<p class="vcard__note">${t("This is the fictional demo family. When you are ready, begin your own family's archive; the demo stays on disk and can be reopened at any time.")}</p>`}
        ${lib.isDemo && lib.demoLang !== lang.value && html`<div class="row row--wrap">
          <button class="btn btn--small" disabled=${dm?.running} onClick=${rebuildDemo}>${dm?.running ? `${t(dm.step || 'Preparing')}${dm.total ? ` · ${dm.done} / ${dm.total}` : ''}` : t('Rebuild the sample family in English')}</button>
        </div>`}
        <div class="row row--wrap">
          <button class=${lib.isDemo ? 'btn btn--small btn--brass' : 'btn btn--small'} onClick=${() => setPicker('new')}><${Icon} name="plus" size=${15} />${t('Begin a new archive')}</button>
          <button class="btn btn--small btn--ghost" onClick=${() => setPicker('open')}>${t('Open another archive')}</button>
        </div>
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Appearance and language')}</h2>
        <${AppearancePanel} />
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Photo folders')}</h2>
        <p class="faint vcard__note">${t('Read only. The archive never writes, moves or deletes anything in these folders.')}</p>
        ${lib.sources.map((s) => html`<div class="source" key=${s.id}>
          <div><div class="source__name">${s.label}</div><div class="source__path">${s.path}</div></div>
          <span class=${`source__state${s.available ? '' : ' source__state--off'}`}>${s.available ? t('Connected') : t('Not found (drive unplugged?)')}</span>
          <button class="icon-btn" title=${t('Stop using this folder (nothing is deleted)')} onClick=${async () => { if (confirm(t('Stop using “{name}”? The photos stay on disk, and everything the family wrote about them is kept.', { name: s.label }))) { await api.del(`/api/sources/${s.id}`); await refreshBoot(); await refreshCatalog(); } }}><${Icon} name="close" size=${16} /></button>
        </div>`)}
        <div class="row row--wrap" style=${{ marginTop: '12px' }}>
          <button class="btn btn--small" onClick=${() => setPicker('source')}><${Icon} name="plus" size=${15} />${t('Add a folder')}</button>
          <button class="btn btn--small btn--ghost" disabled=${idx?.running} onClick=${() => api.post('/api/scan').then(() => toast(t('Looking for new photographs…')))}>${t('Look for new photographs')}</button>
        </div>
        <div class="vcard__stats">
          ${idx?.running ? html`<span><span class="darkroom__light" style=${{ display: 'inline-block', marginRight: '8px' }} />${t('Developing {done} of {found}', { done: idx.done, found: idx.found })}</span>` : html`<span>${t('Last looked {when}', { when: when(idx?.finishedAt) })}</span>`}
          ${status && html`<span>${plural(status.photos, 'photograph')} · ${plural(status.files, 'file')}${status.files > status.photos ? ` (${t('{n} duplicates recognised', { n: status.files - status.photos })})` : ''}</span>`}
          ${status?.missing > 0 && html`<span class="warn">${t('{n} missing from disk', { n: plural(status.missing, 'original') })}</span>`}
          ${status?.unsupported > 0 && html`<span>${t('{n} without a preview yet (HEIC and similar)', { n: plural(status.unsupported, 'file') })}</span>`}
          ${status && html`<span>${t('Previews: {size}', { size: status.cache.human })}</span>`}
        </div>
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Backups')}</h2>
        <p class="vcard__big">${lib.lastBackup ? (days === 0 ? t('Last backup today') : t('Last backup {n} days ago', { n: days })) : t('No backup yet')}</p>
        ${lib.lastBackup && html`<div class="vcard__path"><${Icon} name="folder" size=${15} /><span>${lib.lastBackup.path}</span></div>`}
        <p class="faint vcard__note">${t('A backup copies everything the family has written and recorded into a folder of your choice (ideally an external drive) as plain files. Back up your photo folders too, separately.')}</p>
        <button class="btn btn--brass" disabled=${busy === 'backup'} onClick=${() => setPicker('backup')}><${Icon} name="vault" size=${16} />${busy === 'backup' ? t('Backing up…') : t('Back up now')}</button>
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Are the originals intact?')}</h2>
        <p class="faint vcard__note">${t('Every original was fingerprinted (SHA-256) when it entered the archive. Verification reads each file again and compares, the way archivists detect silent damage on ageing disks.')}</p>
        ${ver?.running ? html`<p>${t('Checking {done} of {total}…', { done: ver.checked, total: ver.total })}</p><div class="darkroom__bar" style=${{ width: '100%' }}><i style=${{ width: `${(ver.checked / Math.max(1, ver.total)) * 100}%` }} /></div>`
          : v ? html`<p class="vcard__big">${v.changed || v.missing ? t('Attention needed') : t('All intact')}</p>
            <p class="faint">${when(v.at)}: ${[t('{n} intact', { n: v.intact }), v.changed && t('{n} changed', { n: v.changed }), v.missing && t('{n} missing', { n: v.missing }), v.unreadable && t('{n} unreadable', { n: v.unreadable })].filter(Boolean).join(', ')}.</p>`
            : html`<p class="vcard__big">${t('Not checked yet')}</p>`}
        ${ver && !ver.running && (ver.changed?.length > 0 || ver.missing?.length > 0) && html`<ul class="vcard__list">${[...ver.changed.map((x) => [t('Changed'), x]), ...ver.missing.map((x) => [t('Missing'), x])].slice(0, 12).map(([k, x]) => html`<li><span class="warn">${k}</span> ${x.path}</li>`)}</ul>`}
        <button class="btn" disabled=${ver?.running} onClick=${() => api.post('/api/verify')}>${t('Verify the originals')}</button>
      </section>

      <section class="vcard vcard--wide">
        <h2 class="vcard__title">${t('Restore points')}</h2>
        <p class="faint vcard__note">${t("Before the family's files are changed, the previous version is kept (at most one every ten minutes per file, the latest 200). If something was removed by mistake, restore it here.")}</p>
        ${history.length ? html`<div class="restore">${history.slice(0, 40).map((h) => html`<div class="restore__row" key=${h.file}>
            <span class="num">${when(h.at)}</span><span>${t(COLLECTION_NAMES[h.collection] || h.collection)}</span><span class="faint">${bytes(h.size)}</span>
            <button class="text-btn" onClick=${() => restore(h)}>${t('Restore')}</button></div>`)}</div>`
          : html`<p class="muted">${t('No restore points yet. They appear after the first changes.')}</p>`}
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Point of view')}</h2>
        <label class="field"><span class="field__label">${t('Who is looking')}</span>
          <select class="select" value=${d.perspective || ''} onChange=${(e) => updateLibrary({ perspective: e.currentTarget.value || null })}>
            <option value="">${t('No one in particular')}</option>${d.peopleList.map((p) => html`<option value=${p.id}>${p.name}</option>`)}</select>
          <span class="field__hint">${t('Everyone is then described in relation to this person: “your grandmother”.')}</span></label>
        ${lang.value === 'en' && html`<label class="check" style=${{ marginTop: '14px' }}><input type="checkbox" checked=${d.settings.vietnameseKinship !== false} onChange=${(e) => updateLibrary({ settings: { vietnameseKinship: e.currentTarget.checked } })} />
          Also show Vietnamese kinship terms (bà nội, cậu, cô…)</label>`}
      </section>

      <section class="vcard">
        <h2 class="vcard__title">${t('Privacy')}</h2>
        <ul class="vcard__list vcard__list--plain">
          <li>${t('No account, no cloud, no tracking. This app makes no requests to the internet at all.')}</li>
          <li>${t('The service only listens to this computer (127.0.0.1) and refuses requests from websites.')}</li>
          <li>${t('Original photographs are never modified, moved or deleted.')}</li>
          <li>${t('Removing a recording moves its audio to the history folder; nothing is destroyed silently.')}</li>
        </ul>
      </section>
    </div>

    ${picker === 'source' && html`<${FolderPicker} title=${t('Add a folder of photographs')} action=${t('Add this folder')} onClose=${() => setPicker(null)} onPick=${addSource} />`}
    ${picker === 'backup' && html`<${FolderPicker} title=${t('Where should the backup go?')} action=${t('Back up here')} hint=${t('An external drive is best.')} onClose=${() => setPicker(null)} onPick=${backup} />`}
    ${picker === 'open' && html`<${FolderPicker} title=${t('Open an archive')} action=${t('Open this archive')} onClose=${() => setPicker(null)} onPick=${openArchive} />`}
    ${picker === 'new' && html`<${NewArchive} onClose=${() => setPicker(null)} />`}
  </div>`;
}
