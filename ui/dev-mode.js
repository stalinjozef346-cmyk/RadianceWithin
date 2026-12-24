// Dev mode: import new versions of the preset (Megumin engine export + writing style), read every
// section in the order it is sent, and choose the one in use.
import { icon, esc, card, badge } from './ui.js';
import { SLOTS, versionSections, outline, sizeGroups, LIMITS, lf } from '../release/engine-format.js';
import { buildFramePreset, frameName } from '../release/frame.js';
import { markers, hostPrompts } from '../release/contract.js';
import { createVersionStore, loadBuiltinSources } from '../release/version-store.js';
import { setEngineSizes } from './engine-sizes.js';

const PREVIEW_KEY = 'radiance-within:dev-versions:v1';
const VIEWS = [
  { id: 'versions', label: 'Versions', symbol: 'layers' },
  { id: 'reader', label: 'Reader', symbol: 'book' },
];
let view = 'versions';
let status = null;          // { activeId, versions:[summary], builtinError, limit }
let frame = null;           // host frame status, or { preview:true }
let loadError = '';
let loading = null;
let readerId = null;
let expanded = new Set();   // reader: open sections
let jump = null;            // reader: heading to scroll to after render
let draft = null;           // import draft
let generation = 0;
const versionsById = new Map();

function localBackend() {
  const store = createVersionStore({
    read: () => { try { return JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? 'null'); } catch { return null; } },
    write: value => {
      try { localStorage.setItem(PREVIEW_KEY, JSON.stringify(value)); }
      catch { throw new Error('This browser has no room left for another version in the preview. Delete a version first.'); }
    },
    loadBuiltin: () => loadBuiltinSources(new URL('../release/sources/', import.meta.url)),
  });
  return {
    preview: true,
    async load() { await store.ensureLoaded(); return store.state(); },
    state: () => store.state(),
    version: id => store.get(id),
    check: input => store.check(input),
    add: (input, options) => store.add(input, options),
    setActive: id => store.setActive(id),
    rename: (id, label) => store.rename(id, label),
    remove: id => store.remove(id),
    exportFiles: id => store.exportFiles(id),
    frameStatus: () => ({ preview: true, name: frameName }),
    installFrame: async () => ({ state: 'preview' }),
  };
}
let preview = null;
function backend(api) {
  const host = api.state.host?.dev;
  if (host) return host;
  return preview ??= localBackend();
}

function resetCaches() { versionsById.clear(); }
async function getVersion(api, id) {
  if (!id) return null;
  if (!versionsById.has(id)) {
    const version = await backend(api).version(id);
    if (!version) return null;
    versionsById.set(id, version);
  }
  return versionsById.get(id);
}
function summaryOf(id) { return status?.versions.find(version => version.id === id) ?? null; }
function activeSummary() { return summaryOf(status?.activeId) ?? status?.versions[0] ?? null; }

// Loads the version list (and the active version's sizes for the token popover) once, or again on demand.
export function primeDevMode(api, { force = false } = {}) {
  if (loading && !force) return loading;
  const ticket = ++generation;
  loading = (async () => {
    try {
      const dev = backend(api);
      const next = await dev.load();
      const nextFrame = await dev.frameStatus();
      if (ticket !== generation) return;
      status = next;
      frame = nextFrame;
      loadError = next?.builtinError || '';
      const active = await getVersion(api, status.activeId);
      if (active) setEngineSizes(sizeGroups(active));
      if (!readerId || !summaryOf(readerId)) readerId = status.activeId;
    } catch (error) {
      if (ticket === generation) loadError = error?.message || 'Dev mode could not load its versions.';
    } finally {
      if (ticket === generation) loading = null;
    }
    if (ticket === generation && ['devmode', 'preset'].includes(api.state.activeTab)) api.render();
  })();
  return loading;
}
async function refresh(api) {
  resetCaches();
  await primeDevMode(api, { force: true });
}

const fmt = number => Number(number || 0).toLocaleString('en-US');
const tokens = chars => '~' + fmt(Math.ceil((chars || 0) / 4));
const when = iso => { const date = new Date(iso); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
const btn = (label, action, extra = '', cls = 'btn btn-sm') => `<button type="button" class="${cls}" data-action="${esc(action)}" ${extra}>${label}</button>`;
function sizeLine(summary) {
  return summary?.stats ? `${fmt(summary.stats.sections)} sections · ${fmt(summary.stats.chars)} characters · about ${fmt(summary.stats.tokens)} tokens` : 'Size appears once the text has loaded';
}

export function renderDevMode(state, api) {
  if (!status && !loadError) {
    if (api) void primeDevMode(api);
    return `<div class="dm-loading" role="status">${icon('clock')}Loading your preset versions…</div>`;
  }
  const tabs = `<div class="segmented dm-views" role="group" aria-label="Dev mode views">${VIEWS.map(item =>
    `<button type="button" data-action="dev:view" data-view="${item.id}" class="${view === item.id ? 'selected' : ''}" aria-pressed="${view === item.id}">${icon(item.symbol)}${esc(item.label)}</button>`).join('')}</div>`;
  const error = loadError ? `<div class="callout warning" role="alert">${icon('info')}<span>${esc(loadError)}</span></div>` : '';
  const body = !status ? '' : view === 'reader' ? renderReader(state) : renderVersions(state);
  return `<div class="dm-page">${error}<div class="dm-toolbar">${tabs}${status ? btn(`${icon('upload')} Import a version`, 'dev:import', '', 'btn btn-primary') : ''}</div>${body}</div>`;
}

function renderFrame(state) {
  const preset = `<strong>${esc(frameName)}</strong>`;
  if (!frame || frame.preview) {
    return `<div class="dm-frame"><div class="dm-frame-copy"><span class="dm-frame-title">${icon('sliders')}SillyTavern preset</span>
      <p>In SillyTavern, the ${preset} Chat Completion preset holds one slot for each section. Radiance Within fills the slots from the version in use with every request, so switching versions never needs a new import.</p>
      <p class="dm-preview-note">${icon('info')}This preview runs outside SillyTavern, so installing is switched off here. You can still download the preset file.</p></div>
      <div class="dm-frame-actions">${btn(`${icon('download')} Download preset file`, 'dev:download-frame')}</div></div>`;
  }
  const state_ = frame.selected ? (frame.intact ? ['Installed and selected', 'success'] : frame.outdated ? ['Selected, needs a reinstall', 'amber'] : ['Selected, but its cards were changed', 'amber'])
    : frame.installed ? ['Installed, not selected', 'amber'] : ['Not installed yet', 'neutral'];
  // A selected preset made of [[tags]] is filled straight from the version in use: nothing to install.
  if (state.host?.presetMode === 'megumin') {
    return `<div class="dm-frame"><div class="dm-frame-copy"><span class="dm-frame-title">${icon('sliders')}SillyTavern preset ${badge('Your own preset', 'success')}</span>
      <p>Radiance Within fills the [[tags]] in your own preset from the version in use with every story request. You do not need ${preset}.</p>${renderDelivery(state)}</div>
      <div class="dm-frame-actions">${btn(`${icon('download')} Download ${esc(frameName)}`, 'dev:download-frame', '', 'btn btn-sm btn-subtle')}</div></div>`;
  }
  const advice = frame.selected && frame.intact ? `Every story request gets the sections of the version in use.`
    : frame.selected && frame.outdated ? 'It was installed by an earlier Radiance Within, before the Dialogue Colors slot was added, so the trackers and add-ons are paused until it is reinstalled. Reinstall it once; your chats and records stay as they are.'
    : frame.selected ? 'Some of its cards were added, removed, moved or edited. Reinstall it to restore them.'
    : frame.installed ? `Select ${esc(frameName)} in SillyTavern's Chat Completion preset menu to use it.`
    : `Install it once. Later versions only need Dev mode.`;
  const api = frame.api === 'chat-completion' ? '' : `<p class="dm-preview-note">${icon('info')}SillyTavern is not on the Chat Completion API right now. The preset works only there.</p>`;
  const legacy = frame.legacySelected ? `<p class="dm-preview-note">${icon('info')}A fixed Radiance Within preset is selected. It always sends its own text, whatever version is in use here.</p>` : '';
  const delivery = renderDelivery(state);
  return `<div class="dm-frame"><div class="dm-frame-copy"><span class="dm-frame-title">${icon('sliders')}SillyTavern preset ${badge(state_[0], state_[1])}</span>
    <p>${preset} holds one slot for each section, and Radiance Within fills the slots from the version in use with every request. ${advice}</p>${api}${legacy}${delivery}</div>
    <div class="dm-frame-actions">${btn(`${icon('download')} ${frame.installed ? 'Reinstall' : 'Install in SillyTavern'}`, 'dev:install', '', frame.installed ? 'btn btn-sm' : 'btn btn-sm btn-primary')}${btn(`${icon('download')} Download preset file`, 'dev:download-frame', '', 'btn btn-sm btn-subtle')}</div></div>`;
}
function renderDelivery(state) {
  const result = state.host?.releaseStatus;
  if (!result || !['frame', 'megumin'].includes(result.mode)) return '';
  const text = { complete: result.mode === 'megumin' ? `The last story request filled ${fmt(result.fieldsChecked)} parts of your own preset, once each, with no [[tags]] left.` : `The last story request carried all ${fmt(result.fieldsChecked)} sections, once each and in order.`,
    incomplete: `The last story request was missing or repeating: ${esc((result.failed ?? []).join(', '))}.`,
    unverified: 'The last story request could not be checked.' }[result.state];
  return text ? `<p class="dm-delivery ${result.state === 'complete' ? 'ok' : 'warn'}">${icon(result.state === 'complete' ? 'check' : 'info')}${text}</p>` : '';
}

function renderVersions(state) {
  const active = activeSummary();
  const kind = active?.builtin ? badge('Built-in', 'accent') : badge('Imported', 'neutral');
  const inUse = card('In use', 'The version SillyTavern receives in every story request.',
    `<div class="dm-inuse"><div><span class="dm-inuse-label">${esc(active?.label ?? 'Built-in version')}</span>
      <span class="dm-inuse-meta">${kind}<span>${esc(sizeLine(active))}</span></span>
      <dl class="dm-files"><div><dt>Engine</dt><dd>${esc(active?.engineFile || '—')}</dd></div><div><dt>Writing style</dt><dd>${esc(active?.styleFile || 'None')}</dd></div></dl></div>
      <div class="dm-inuse-actions">${btn(`${icon('book')} Read it`, 'dev:read', `data-id="${esc(active?.id ?? '')}"`)}</div></div>${renderFrame(state)}`);
  const rows = status.versions.map(version => {
    const meta = [version.builtin ? ['Bundled with the extension', version.note].filter(Boolean).join(' · ') : version.importedAt ? 'Imported ' + when(version.importedAt) : 'Imported', sizeLine(version)].filter(Boolean).join(' · ');
    const actions = [
      version.active ? '' : btn(`${icon('check')} Use this version`, 'dev:use', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-primary'),
      btn(`${icon('book')} Read`, 'dev:read', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-subtle'),
      btn(`${icon('download')} Export`, 'dev:export', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-subtle'),
      version.builtin ? '' : btn(`${icon('pen')}<span class="dm-sr">Rename ${esc(version.label)}</span>`, 'dev:rename', `data-id="${esc(version.id)}" title="Rename" aria-label="Rename ${esc(version.label)}"`, 'btn btn-sm btn-subtle dm-icon-btn'),
      version.builtin ? '' : btn(`${icon('trash')}<span class="dm-sr">Delete ${esc(version.label)}</span>`, 'dev:remove', `data-id="${esc(version.id)}" title="Delete" aria-label="Delete ${esc(version.label)}"`, 'btn btn-sm btn-subtle dm-icon-btn dm-danger'),
    ].join('');
    return `<li class="dm-version ${version.active ? 'active' : ''}" ${version.active ? 'aria-current="true"' : ''}><div class="dm-version-copy"><span class="dm-version-name">${esc(version.label)}${version.active ? badge('In use', 'success') : ''}${version.builtin ? badge('Built-in', 'accent') : ''}</span>
      <span class="dm-version-meta">${esc(meta)}</span><span class="dm-version-files">${esc(version.engineFile || '—')}${version.styleFile ? ' · ' + esc(version.styleFile) : ''}</span></div><div class="dm-version-actions">${actions}</div></li>`;
  }).join('');
  const imported = status.versions.filter(version => !version.builtin).length;
  const list = card('Versions', `Import a new version whenever your preset changes. Earlier versions stay here so you can switch back. ${fmt(imported)} of ${fmt(status.limit)} imported.`,
    `<ul class="dm-versions">${rows}</ul>`);
  return inUse + list;
}

// The whole request in send order, SillyTavern's own parts included.
function documentRows(version) {
  const sections = new Map(versionSections(version).map(section => [section.key, section]));
  const order = buildFramePreset().prompt_order[0].order;
  const names = { ...markers, ...hostPrompts };
  let number = 0;
  return order.map(row => {
    const key = row.identifier.startsWith('radiance-within-live-') ? row.identifier.slice('radiance-within-live-'.length) : null;
    if (!key) {
      if (!row.enabled) return '';
      return `<li class="dev-message fixed"><div><span class="dev-role">${row.identifier === 'chatHistory' ? 'chat' : 'system'}</span><strong>${esc(names[row.identifier] ?? row.identifier)}</strong></div><span class="dm-owner">From SillyTavern</span></li>`;
    }
    const section = sections.get(key);
    const chars = [...section.text].length;
    if (!section.text.trim()) {
      return `<li class="dev-message dm-empty"><div><span class="dev-role">${esc(section.role)}</span><strong>${esc(section.label)}</strong></div><span class="dm-owner">${key === 'prefill' ? 'Empty · card off by default' : section.addon ? 'Empty · add-on not sent' : 'Empty · not sent'}</span></li>`;
    }
    number++;
    const open = expanded.has(key);
    const heads = outline(section.text);
    const tags = heads.length ? `<div class="dev-slot-tags" aria-label="Headings in ${esc(section.label)}">${heads.slice(0, 24).map(head =>
      `<button type="button" data-action="dev:jump" data-key="${esc(key)}" data-line="${head.line}" title="Go to this heading"><code class="dm-h${head.level}">${esc(head.title)}</code></button>`).join('')}${heads.length > 24 ? `<span class="dm-more">+${heads.length - 24} more</span>` : ''}</div>` : '';
    const text = open ? `<div class="dm-text" id="dm-text-${esc(key)}">${lf(section.text).split('\n').map((line, index) => {
      const heading = /^#{1,4}\s/.test(line);
      return `<span class="dm-line${heading ? ' dm-heading' : ''}" id="dm-${esc(key)}-L${index + 1}">${esc(line) || ' '}</span>`;
    }).join('')}</div>` : '';
    const note = key === 'prefill' ? ' · only when the Assistant Prefill card is on' : section.addon ? ' · only while Dialogue Colors is on' : '';
    return `<li class="dev-message dm-section ${open ? 'open' : ''}"><div><span class="dm-num">${number}</span><span class="dev-role">${esc(section.role)}</span><strong>${esc(section.label)}</strong></div>
      <span class="dm-size">${fmt(chars)} characters · ${tokens(chars)} tokens${note}</span>
      <button type="button" class="btn btn-sm btn-subtle" data-action="dev:toggle-section" data-key="${esc(key)}" aria-expanded="${open}">${icon(open ? 'chevron-up' : 'chevron-down')}${open ? 'Hide text' : 'Show text'}</button>${tags}${text}</li>`;
  }).join('');
}
function versionSelect(selected) {
  return `<label class="dm-select"><span>Version</span><span class="select-wrap"><select data-dev-select="reader" aria-label="Version">${status.versions.map(version =>
    `<option value="${esc(version.id)}" ${version.id === selected ? 'selected' : ''}>${esc(version.label)}${version.active ? ' (in use)' : ''}</option>`).join('')}</select>${icon('down')}</span></label>`;
}
function renderReader(state) {
  const version = versionsById.get(readerId);
  const summary = summaryOf(readerId);
  const head = `<div class="dm-reader-head">${versionSelect(readerId)}<div class="dm-reader-tools">${btn(`${icon('plus')} Show all`, 'dev:expand-all')}${btn(`${icon('minus')} Hide all`, 'dev:collapse-all', '', 'btn btn-sm btn-subtle')}</div></div>`;
  if (!version) return card('Reader', 'Every section, in the order it is sent.', head + `<div class="dm-loading" role="status">${icon('clock')}Loading the text…</div>`);
  return card('Reader', `Every section of ${esc(summary?.label ?? 'this version')} with its headings, in the order ${esc(frameName)} sends it. ${state.host?.presetMode === 'megumin' ? 'Your own preset has its own order. ' : ''}${esc(sizeLine(summary))}.`,
    head + `<ol class="dev-document dm-document">${documentRows(version)}</ol>`);
}
// ---- Import ----
function readFile(accept, limit) {
  return new Promise((resolve, reject) => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = accept;
    picker.oncancel = () => resolve(null);
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return resolve(null);
      if (file.size > limit) return reject(new Error(`${file.name} is larger than ${Math.round(limit / 1_000_000)} MB.`));
      try { resolve({ name: file.name, text: await file.text() }); } catch { reject(new Error(`${file.name} could not be read.`)); }
    };
    picker.click();
  });
}
async function checkDraft(api) {
  if (!draft?.engineText) { draft.result = null; return; }
  const input = { engineText: draft.engineText, engineFile: draft.engineFile, styleText: draft.styleText ?? null, styleFile: draft.styleFile ?? '', label: draft.label };
  draft.result = await backend(api).check(input);
  draft.diff = null;
  if (draft.result?.ok && draft.result.version) {
    const active = await getVersion(api, status.activeId);
    // Which sections differ from the version in use.
    if (active) { const now = versionSections(active); draft.diff = versionSections(draft.result.version).filter((section, index) => lf(section.text) !== lf(now[index].text)); }
  }
}
function openImport(api) {
  const result = draft?.result;
  const list = (items, tone, symbol) => items?.length ? `<ul class="dm-checks ${tone}">${items.map(item => `<li>${icon(symbol)}<span>${esc(item)}</span></li>`).join('')}</ul>` : '';
  const pick = (action, label, file, help) => `<div class="dm-pick"><div><span class="field-label">${esc(label)}</span><span class="field-help">${file ? `${icon('file')} ${esc(file)}` : esc(help)}</span></div>${btn(`${icon('upload')} ${file ? 'Choose another' : 'Choose file'}`, action)}</div>`;
  const keepStyle = draft?.styleText == null;
  const sections = result?.ok ? `<table class="diff-table dm-summary"><thead><tr><th scope="col">Section</th><th scope="col">Size</th></tr></thead><tbody>${versionSections(result.version).filter(s => s.text.trim()).map(s =>
    `<tr><th scope="row">${esc(s.label)}</th><td>${fmt([...s.text].length)} characters</td></tr>`).join('')}</tbody></table>` : '';
  const diff = result?.ok && draft.diff ? `<p class="dm-diffline">${draft.diff.length ? `Compared with the version in use, ${fmt(draft.diff.length)} section${draft.diff.length === 1 ? '' : 's'} differ: ${esc(draft.diff.map(row => row.label).join(', '))}.` : 'This text is identical to the version in use.'}</p>` : '';
  const body = `<p>Choose an engine file and the writing style that goes with it. Nothing changes until you add the version.</p>
    ${pick('dev:pick-engine', 'Engine (.json)', draft?.engineFile, 'Required. An exported engine with its parts p1 to p6.')}
    ${pick('dev:pick-style', 'Writing style (.txt)', draft?.styleFile, keepStyle ? 'Optional. Without one, the writing style of the version in use is kept.' : '')}
    ${draft?.styleText != null ? `<div class="dm-pick-extra">${btn('Keep the current writing style instead', 'dev:clear-style', '', 'btn btn-sm btn-subtle')}</div>` : ''}
    <label class="field" data-guard-changes><span class="field-label">Name</span><input name="dmLabel" maxlength="${LIMITS.label}" value="${esc(draft?.label ?? '')}" placeholder="For example, My preset 2"></label>
    ${result ? `<div class="dm-check-results" role="status">${list(result.errors, 'error', 'close')}${list(result.warnings, 'warn', 'info')}${list(result.notes, 'note', 'check')}${diff}${sections}</div>` : ''}`;
  const ready = Boolean(result?.ok);
  api.modal({ title: 'Import a version', size: 'wide', body,
    footer: `<button class="btn" data-action="close-modal">Cancel</button>${btn('Add version', 'dev:add', ready ? '' : 'disabled', 'btn')}${btn(`${icon('check')} Add and use it`, 'dev:add-use', ready ? '' : 'disabled', 'btn btn-primary')}` });
}
function labelFromDialog(fallback) {
  const value = document.querySelector('#modal [name="dmLabel"]')?.value;
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function openRead(api, id, line = null, key = null) {
  readerId = id;
  view = 'reader';
  if (key) expanded.add(key);
  api.render();
  await getVersion(api, id);
  if (key && line) jump = { key, line };
  api.render();
  scrollToJump();
}
function scrollToJump() {
  if (!jump) return;
  const target = document.getElementById(`dm-${jump.key}-L${jump.line}`);
  jump = null;
  if (!target) return;
  target.classList.add('dm-flash');
  target.scrollIntoView({ block: 'center' });
  setTimeout(() => target.classList.remove('dm-flash'), 1600);
}

export async function handleDevAction(name, el, api) {
  if (!name.startsWith('dev:')) return false;
  const action = name.slice(4);
  const dev = backend(api);
  const id = el?.dataset?.id;
  try {
    if (action === 'view') {
      if (!VIEWS.some(item => item.id === el.dataset.view)) return true;
      view = el.dataset.view;
      api.render();
      if (view === 'reader') { await getVersion(api, readerId); api.render(); }
    } else if (action === 'read') {
      await openRead(api, id || status.activeId);
    } else if (action === 'toggle-section') {
      const key = el.dataset.key;
      if (!SLOTS.some(slot => slot.key === key)) return true;
      expanded.has(key) ? expanded.delete(key) : expanded.add(key);
      api.render();
    } else if (action === 'expand-all') { expanded = new Set(SLOTS.map(slot => slot.key)); api.render(); }
    else if (action === 'collapse-all') { expanded = new Set(); api.render(); }
    else if (action === 'jump') {
      const key = el.dataset.key, line = Number(el.dataset.line);
      if (!SLOTS.some(slot => slot.key === key) || !Number.isSafeInteger(line)) return true;
      expanded.add(key);
      jump = { key, line };
      api.render();
      scrollToJump();
    } else if (action === 'use') {
      if (!(await dev.setActive(id))) throw new Error('That version is no longer available.');
      await refresh(api);
      api.toast(`${summaryOf(id)?.label ?? 'The version'} is now in use. The next story request gets it.`);
    } else if (action === 'export') {
      const files = await dev.exportFiles(id);
      if (!files) throw new Error('That version is no longer available.');
      api.modal({ title: 'Export a version', body: `<p>Save the engine and the writing style as two files. Both can be imported here again.</p>
        <div class="button-row">${btn(`${icon('download')} Engine (.json)`, 'dev:export-engine', `data-id="${esc(id)}"`, 'btn')}${btn(`${icon('download')} Writing style (.txt)`, 'dev:export-style', `data-id="${esc(id)}" ${files.styleText ? '' : 'disabled'}`, 'btn')}</div>`,
        footer: '<button class="btn btn-primary" data-action="close-modal">Done</button>' });
    } else if (action === 'export-engine' || action === 'export-style') {
      const files = await dev.exportFiles(id);
      if (!files) throw new Error('That version is no longer available.');
      if (action === 'export-engine') download(files.engineName, files.engineText, 'application/json');
      else download(files.styleName, files.styleText, 'text/plain');
    } else if (action === 'rename') {
      const summary = summaryOf(id);
      if (!summary || summary.builtin) return true;
      api.modal({ title: 'Rename version', body: `<label class="field" data-guard-changes><span class="field-label">Name</span><input name="dmLabel" maxlength="${LIMITS.label}" value="${esc(summary.label)}"></label>`,
        footer: `<button class="btn" data-action="close-modal">Cancel</button>${btn('Save name', 'dev:rename-save', `data-id="${esc(id)}"`, 'btn btn-primary')}` });
    } else if (action === 'rename-save') {
      const label = labelFromDialog('');
      if (!label) throw new Error('Enter a name.');
      if (!(await dev.rename(id, label))) throw new Error('That version is no longer available.');
      api.closeModal();
      await refresh(api);
    } else if (action === 'remove') {
      const summary = summaryOf(id);
      if (!summary || summary.builtin) return true;
      api.modal({ title: 'Delete this version?', body: `<p><strong>${esc(summary.label)}</strong> will be removed from Dev mode. ${summary.active ? 'It is in use, so the built-in version takes its place.' : 'The version in use stays as it is.'} Export it first if you may want it again.</p>`,
        footer: `<button class="btn" data-action="close-modal">Cancel</button>${btn('Delete version', 'dev:remove-confirm', `data-id="${esc(id)}"`, 'btn btn-danger')}` });
    } else if (action === 'remove-confirm') {
      if (!(await dev.remove(id))) throw new Error('That version is no longer available.');
      versionsById.delete(id);
      api.closeModal();
      await refresh(api);
      api.toast('Version deleted.');
    } else if (action === 'import') {
      draft = { engineText: '', engineFile: '', styleText: null, styleFile: '', label: '', autoLabel: '', result: null };
      openImport(api);
    } else if (action === 'pick-engine' || action === 'pick-style') {
      if (!draft) return true;
      draft.label = labelFromDialog(draft.label);
      const file = action === 'pick-engine' ? await readFile('.json,application/json', LIMITS.engineFile) : await readFile('.txt,.md,text/plain', LIMITS.styleFile);
      if (!file || !draft) return true;
      if (action === 'pick-engine') {
        draft.engineText = file.text; draft.engineFile = file.name;
        // A name typed by the person stays; a name taken from the previous file follows the new one.
        if (!draft.label || draft.label === draft.autoLabel) {
          let named = '';
          try { const data = JSON.parse(file.text.replace(/^\uFEFF/, '')); named = typeof data?.label === 'string' ? data.label.trim() : ''; } catch { /* reported by the check */ }
          draft.label = draft.autoLabel = named || file.name.replace(/\.json$/i, '');
        }
      } else { draft.styleText = file.text; draft.styleFile = file.name; }
      await checkDraft(api);
      openImport(api);
    } else if (action === 'clear-style') {
      if (!draft) return true;
      draft.label = labelFromDialog(draft.label);
      draft.styleText = null; draft.styleFile = '';
      await checkDraft(api);
      openImport(api);
    } else if (action === 'add' || action === 'add-use') {
      if (!draft?.result?.ok) return true;
      const label = labelFromDialog(draft.label);
      const result = await dev.add({ engineText: draft.engineText, engineFile: draft.engineFile, styleText: draft.styleText ?? null, styleFile: draft.styleFile, label }, { activate: action === 'add-use' });
      if (!result?.ok) { draft.result = result; openImport(api); return true; }
      draft = null;
      api.closeModal();
      view = 'versions';
      await refresh(api);
      api.toast(action === 'add-use' ? `${label} is imported and in use.` : `${label} is imported. Choose "Use this version" when you are ready.`);
    } else if (action === 'download-frame') {
      download(frameName + '.json', JSON.stringify(buildFramePreset(), null, 2) + '\n', 'application/json');
      api.toast('Saved the preset file. Import it in SillyTavern\'s Chat Completion preset menu, or use Install from inside SillyTavern.');
    } else if (action === 'install' || action === 'install-overwrite') {
      const result = await dev.installFrame({ overwrite: action === 'install-overwrite' });
      if (result?.state === 'preview') { api.toast('Installing works inside SillyTavern. Download the preset file here instead.'); return true; }
      if (result?.state === 'exists') {
        api.modal({ title: `Replace ${frameName}?`, body: `<p>SillyTavern already has a preset named <strong>${esc(frameName)}</strong>. Reinstalling replaces its prompt cards with fresh slots and selects it. Samplers and the connection are not part of it and stay as they are.</p>`,
          footer: `<button class="btn" data-action="close-modal">Cancel</button>${btn('Replace and select', 'dev:install-overwrite', '', 'btn btn-primary')}` });
        return true;
      }
      if (result?.state !== 'installed') throw new Error('SillyTavern could not save the preset. Download the file and import it instead.');
      api.closeModal();
      await refresh(api);
      api.toast(`${frameName} is installed and selected.`);
    } else return false;
  } catch (error) {
    api.toast(error?.message || 'That Dev mode action could not complete.');
  }
  return true;
}

export async function handleDevChange(event, api) {
  const el = event.target;
  if (el?.dataset?.devSelect !== 'reader' || !summaryOf(el.value)) return false;
  readerId = el.value;
  expanded = new Set();
  api.render();
  await getVersion(api, readerId);
  api.render();
  return true;
}

// The version in use, once Dev mode has loaded (for the Preset page).
export function activeVersionSummary() { return activeSummary(); }
// The versions bundled with the extension, for the choice on the Preset page.
export function builtinSummaries() { return (status?.versions ?? []).filter(version => version.builtin); }
