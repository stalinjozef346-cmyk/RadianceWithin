// Dev mode: import new versions of the preset (Megumin engine export + writing style), read every
// section in the Radiance frame's order, compare versions, and choose the one in use.
import { icon, esc, card, badge } from './ui.js';
import { SLOTS, versionSections, outline, compareVersions, sizeGroups, LIMITS, lf } from '../release/engine-format.js';
import { buildFramePreset, frameName } from '../release/frame.js';
import { markers, hostPrompts } from '../release/contract.js';
import { createVersionStore, loadBuiltinSources } from '../release/version-store.js';
import { setEngineSizes } from './engine-sizes.js';

const PREVIEW_KEY = 'radiance-within:dev-versions:v1';
const VIEWS = [
  { id: 'versions', label: 'Versions', symbol: 'layers' },
  { id: 'reader', label: 'Reader', symbol: 'book' },
  { id: 'changes', label: 'What changed', symbol: 'code' },
];
let view = 'versions';
let status = null;          // { activeId, versions:[summary], builtinError, limit }
let frame = null;           // host frame status, or { preview:true }
let loadError = '';
let loading = null;
let readerId = null;
let compare = { from: null, to: null };
let expanded = new Set();   // reader: open sections
let changeOpen = new Set(); // what changed: open sections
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
// Compare the version in use with the one before it (or the newest import when the built-in is in use).
function defaultCompare() {
  const list = status?.versions ?? [];
  const index = list.findIndex(version => version.id === status?.activeId);
  const other = index > 0 ? list[index - 1] : list.at(-1);
  return other && other.id !== status.activeId ? { from: other.id, to: status.activeId } : { from: status?.activeId ?? null, to: status?.activeId ?? null };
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
      if (!summaryOf(compare.from) || !summaryOf(compare.to) || compare.from === compare.to) compare = defaultCompare();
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
  const body = !status ? '' : view === 'reader' ? renderReader() : view === 'changes' ? renderChanges() : renderVersions(state);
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
  // A selected Megumin preset is filled straight from the version in use: nothing to install.
  if (state.host?.presetMode === 'megumin') {
    return `<div class="dm-frame"><div class="dm-frame-copy"><span class="dm-frame-title">${icon('sliders')}SillyTavern preset ${badge('Your Megumin Suite preset', 'success')}</span>
      <p><strong>${esc(state.host.presetName || 'Your Megumin Suite preset')}</strong> is selected in SillyTavern, and Radiance Within fills its [[tags]] from the version in use with every story request. You do not need ${preset}, the frame for chats without a Megumin preset.</p>${renderDelivery(state)}</div>
      <div class="dm-frame-actions">${btn(`${icon('download')} Download the frame anyway`, 'dev:download-frame', '', 'btn btn-sm btn-subtle')}</div></div>`;
  }
  const alone = activeSummary()?.megumin ? ' It carries the engine, the writing style and the reasoning only: what your Megumin profile adds around them (language, pronouns, add-ons, Dice, Banned Phrases and the like) goes out only with your Megumin preset selected.' : '';
  const advice = frame.selected && frame.intact ? `Every story request gets the sections of the version in use.${alone}`
    : frame.selected && frame.outdated ? 'It was installed by an earlier Radiance Within, before the Dialogue Colors slot was added, so the trackers and add-ons are paused until it is reinstalled. Reinstall it once; your chats and records stay as they are.'
    : frame.selected ? 'Some cards differ from the frame (a card added, removed, moved or edited). Reinstall it to restore the slots.'
    : frame.installed ? `Select ${esc(frameName)} in SillyTavern's Chat Completion preset menu to use it.${alone}`
    : `Install it once. Later versions only need Dev mode.${alone}`;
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
  const text = { complete: result.mode === 'megumin' ? `The last story request filled ${fmt(result.fieldsChecked)} parts of your Megumin Suite preset, once each, with no [[tags]] left.` : `The last story request carried all ${fmt(result.fieldsChecked)} sections, once each and in order.`,
    incomplete: `The last story request was missing or repeating: ${esc((result.failed ?? []).join(', '))}.`,
    unverified: 'The last story request could not be checked.' }[result.state];
  return text ? `<p class="dm-delivery ${result.state === 'complete' ? 'ok' : 'warn'}">${icon(result.state === 'complete' ? 'check' : 'info')}${text}</p>` : '';
}

// Where the version in use comes from: Megumin Suite's own pick for this chat, or Dev mode.
function renderMeguminSource(active) {
  const megumin = status?.megumin;
  if (!megumin?.available && !megumin?.following) return '';
  if (active?.megumin) return `<p class="dm-delivery ok">${icon('check')}Following Megumin Suite: your Megumin profile for this chat picks <strong>${esc(active.label)}</strong> and its writing style${active.modules?.length ? `, with ${esc(active.modules.join(', '))} switched on` : ''}. Radiance Within reads them from Megumin's saved settings, even while Megumin Suite is switched off, and fills a Megumin preset with them the way Megumin does, except the Gemini add-on's word-prefix rule and the Immersive HTML and Onomatopoeia add-ons (see How a version is read). ${btn(`${icon('x')} Stop following`, 'dev:follow', 'data-on="0"', 'btn btn-sm btn-subtle')}</p>`;
  if (megumin.following && !megumin.available) return `<p class="dm-delivery warn">${icon('info')}Megumin Suite has no saved profile for this chat, or its profile picks an engine Radiance Within cannot read, so the version below is in use.</p>`;
  return `<p class="dm-delivery warn">${icon('info')}Megumin Suite picks <strong>${esc(megumin.label)}</strong> for this chat. Radiance Within sends the version above instead, and with a Megumin preset it adds your pronouns and language from the Megumin profile. ${btn(`${icon('refresh')} Follow Megumin Suite`, 'dev:follow', 'data-on="1"', 'btn btn-sm')}</p>`;
}

function renderVersions(state) {
  const active = activeSummary();
  const kind = active?.megumin ? badge('From Megumin Suite', 'success') : active?.builtin ? badge('Built-in', 'accent') : badge('Imported', 'neutral');
  const inUse = card('In use', 'The version SillyTavern receives in every story request.',
    `<div class="dm-inuse"><div><span class="dm-inuse-label">${esc(active?.label ?? 'Built-in version')}</span>
      <span class="dm-inuse-meta">${kind}<span>${esc(sizeLine(active))}</span></span>
      <dl class="dm-files"><div><dt>Engine</dt><dd>${esc(active?.engineFile || '—')}</dd></div><div><dt>Writing style</dt><dd>${esc(active?.styleFile || 'None')}</dd></div></dl></div>
      <div class="dm-inuse-actions">${btn(`${icon('book')} Read it`, 'dev:read', `data-id="${esc(active?.id ?? '')}"`)}</div></div>${renderMeguminSource(active)}${renderFrame(state)}`);
  const rows = status.versions.map(version => {
    const meta = [version.megumin ? 'Megumin Suite’s pick for this chat' : version.builtin ? ['Bundled with the extension', version.note].filter(Boolean).join(' · ') : version.importedAt ? 'Imported ' + when(version.importedAt) : 'Imported', sizeLine(version)].filter(Boolean).join(' · ');
    const actions = [
      version.active ? '' : btn(`${icon('check')} Use this version`, 'dev:use', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-primary'),
      btn(`${icon('book')} Read`, 'dev:read', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-subtle'),
      version.active ? '' : btn(`${icon('code')} Compare`, 'dev:compare', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-subtle'),
      btn(`${icon('download')} Export`, 'dev:export', `data-id="${esc(version.id)}"`, 'btn btn-sm btn-subtle'),
      version.builtin || version.megumin ? '' : btn(`${icon('pen')}<span class="dm-sr">Rename ${esc(version.label)}</span>`, 'dev:rename', `data-id="${esc(version.id)}" title="Rename" aria-label="Rename ${esc(version.label)}"`, 'btn btn-sm btn-subtle dm-icon-btn'),
      version.builtin || version.megumin ? '' : btn(`${icon('trash')}<span class="dm-sr">Delete ${esc(version.label)}</span>`, 'dev:remove', `data-id="${esc(version.id)}" title="Delete" aria-label="Delete ${esc(version.label)}"`, 'btn btn-sm btn-subtle dm-icon-btn dm-danger'),
    ].join('');
    return `<li class="dm-version ${version.active ? 'active' : ''}" ${version.active ? 'aria-current="true"' : ''}><div class="dm-version-copy"><span class="dm-version-name">${esc(version.label)}${version.active ? badge('In use', 'success') : ''}${version.builtin ? badge('Built-in', 'accent') : ''}${version.megumin ? badge('Megumin Suite', 'success') : ''}</span>
      <span class="dm-version-meta">${esc(meta)}</span><span class="dm-version-files">${esc(version.engineFile || '—')}${version.styleFile ? ' · ' + esc(version.styleFile) : ''}</span></div><div class="dm-version-actions">${actions}</div></li>`;
  }).join('');
  const imported = status.versions.filter(version => !version.builtin && !version.megumin).length;
  const list = card('Versions', `Import a new version whenever your preset changes. Earlier versions stay here so you can switch back. ${fmt(imported)} of ${fmt(status.limit)} imported.`,
    `<ul class="dm-versions">${rows}</ul>`);
  const how = card('How a version is read', 'Word for word, in the order Megumin Suite sends an engine. Your preset is the only writing style and reasoning: Radiance Within has no style, thinking or story-option pickers of its own.', `<ul class="dm-how">
    <li><strong>p1 to p6</strong> go out in order right after the Main Prompt, then the <strong>writing style</strong>.</li>
    <li><strong>CoT</strong> goes inside the <strong>think</strong> wrapper at <code>{Thinking}</code>, after Post-History Instructions, followed by Formatting Rules, Release Prose Rules, Final Checks and Player Agency.</li>
    <li><strong>Dialogue Colors</strong> goes just before Formatting Rules, as in Megumin, and only while Dialogue Colors is switched on in Dialogue &amp; Sounds.</li>
    <li>An engine that holds <code>[[aiprompt]]</code> (Megumin's V8 to V11) gets the writing style right there, and V9's word counts are Megumin's defaults.</li>
    <li>SillyTavern macros such as <code>{{user}}</code> are filled in. Empty sections are left out.</li>
    <li>While Radiance Within follows Megumin Suite, it also reads what your Megumin profile adds, and sends all of it while a Megumin Suite preset is selected: the engine (one of yours or one Megumin ships), the chain of thought you picked, the modules you switched on, the thinking switch and word limit, your pronouns, your language, the dialogue and narration ratio, direct language, the add-ons (Death, Combat, Organic NPCs &amp; Events and Dice, with fresh rolls for each request), the OOC and control switches of the older engines, your Megumin Dev Mode edits of these and of the language and pronoun lines, Enhanced Dialogue, V9's word counts, the Thinking Cap reminder, the built-in ban list and your Banned Phrases. Parts the engine leaves empty get Megumin's own built-in text, as in Megumin, and a V11 engine with no style picked uses Megumin's V11 Default. With the Gemini add-on on, its Gemini line is sent but not the rule that puts ^ before every word, since Radiance Within does not take those marks out of replies. Megumin's Immersive HTML and Onomatopoeia add-ons are not sent: Radiance Within has no HTML panels or animated sound words, its own Cinematic Sounds switch decides the sound rule (as Dialogue Colors decides the colour rule), and a reply whose story text carries HTML has its tracker updates ignored.</li>
    <li>With a Megumin Suite preset (such as V11 Universal) selected in SillyTavern, the preset decides where each part goes and as which role; the order above is the Radiance frame's.</li>
    <li>Megumin's own features, such as its notebook, memory, NPC bank, story settings and block rules, are left out: Radiance Within's own trackers and blocks take their place. Their tags are removed, as Megumin removes the ones it leaves empty.</li>
    <li>The <strong>prefill</strong> is sent only when you switch on the Assistant Prefill card, as in Megumin.</li></ul>`);
  return inUse + list + how;
}

// The whole request in send order, SillyTavern's own parts included, as Megumin's document view shows it.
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
function versionSelect(action, selected, label) {
  return `<label class="dm-select"><span>${esc(label)}</span><span class="select-wrap"><select data-dev-select="${esc(action)}" aria-label="${esc(label)}">${status.versions.map(version =>
    `<option value="${esc(version.id)}" ${version.id === selected ? 'selected' : ''}>${esc(version.label)}${version.active ? ' (in use)' : ''}</option>`).join('')}</select>${icon('down')}</span></label>`;
}
function renderReader() {
  const version = versionsById.get(readerId);
  const summary = summaryOf(readerId);
  const head = `<div class="dm-reader-head">${versionSelect('reader', readerId, 'Version')}<div class="dm-reader-tools">${btn(`${icon('plus')} Show all`, 'dev:expand-all')}${btn(`${icon('minus')} Hide all`, 'dev:collapse-all', '', 'btn btn-sm btn-subtle')}</div></div>`;
  if (!version) return card('Reader', 'Every section in the Radiance frame\'s order.', head + `<div class="dm-loading" role="status">${icon('clock')}Loading the text…</div>`);
  return card('Reader', `Every section of ${esc(summary?.label ?? 'this version')} in the Radiance frame's order, with the headings inside each one. With a Megumin Suite preset selected, the preset decides the order and roles. ${esc(sizeLine(summary))}.`,
    head + `<ol class="dev-document dm-document">${documentRows(version)}</ol>`);
}
function renderChanges() {
  const head = `<div class="dm-reader-head">${versionSelect('from', compare.from, 'From')}<span class="dm-arrow" aria-hidden="true">→</span>${versionSelect('to', compare.to, 'To')}</div>`;
  const from = versionsById.get(compare.from), to = versionsById.get(compare.to);
  if (!from || !to) return card('What changed', 'Section by section, line by line.', head + `<div class="dm-loading" role="status">${icon('clock')}Loading the text…</div>`);
  if (compare.from === compare.to) return card('What changed', 'Section by section, line by line.', head + `<p class="dm-same">Choose two different versions to compare.</p>`);
  const rows = compareVersions(from, to);
  const changed = rows.filter(row => row.state !== 'same');
  const total = changed.length ? `${fmt(changed.length)} of ${fmt(rows.length)} sections differ · ${fmt(rows.reduce((s, r) => s + r.added, 0))} lines added · ${fmt(rows.reduce((s, r) => s + r.removed, 0))} lines removed` : 'The two versions send exactly the same text.';
  const tone = { same: ['Same', 'neutral'], changed: ['Changed', 'amber'], added: ['Added', 'success'], removed: ['Removed', 'accent'] };
  const list = rows.map(row => {
    const open = changeOpen.has(row.key) && row.state !== 'same';
    const delta = row.state === 'same' ? `${fmt(row.afterChars)} characters` : `<span class="dm-plus">+${fmt(row.added)}</span> <span class="dm-minus">−${fmt(row.removed)}</span> lines · ${fmt(row.beforeChars)} → ${fmt(row.afterChars)} characters`;
    const toggle = row.state === 'same' ? '' : btn(`${icon(open ? 'chevron-up' : 'chevron-down')}${open ? 'Hide lines' : 'Show lines'}`, 'dev:toggle-change', `data-key="${esc(row.key)}" aria-expanded="${open}"`, 'btn btn-sm btn-subtle');
    const hunks = open ? `<div class="dm-diff">${row.hunks.slice(0, 60).map(hunk => `<div class="dm-hunk">${hunk.map(op =>
      `<span class="dm-op dm-op-${op.type === '+' ? 'add' : op.type === '-' ? 'del' : 'ctx'}"><span class="dm-ln">${op.type === '+' ? '' : op.a}</span><span class="dm-ln">${op.type === '-' ? '' : op.b}</span><span class="dm-sign">${op.type === '=' ? ' ' : op.type === '-' ? '−' : '+'}</span><span class="dm-code">${esc(op.text) || ' '}</span></span>`).join('')}</div>`).join('')}${row.hunks.length > 60 ? `<p class="dm-same">${fmt(row.hunks.length - 60)} more changed places not shown.</p>` : ''}</div>` : '';
    return `<li class="dm-change ${row.state}"><div class="dm-change-row"><strong>${esc(row.label)}</strong>${badge(...tone[row.state])}<span class="dm-size">${delta}</span>${toggle}</div>${hunks}</li>`;
  }).join('');
  return card('What changed', esc(total), head + `<ul class="dm-changes">${list}</ul>`);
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
    if (active) draft.diff = compareVersions(active, draft.result.version).filter(row => row.state !== 'same');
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
  const body = `<p>Choose the engine you exported from Megumin's Dev Mode, and the writing style that goes with it. Nothing changes until you add the version.</p>
    ${pick('dev:pick-engine', 'Engine (.json)', draft?.engineFile, 'Required. A Megumin engine export with p1 to p6, CoT and the rest.')}
    ${pick('dev:pick-style', 'Writing style (.txt)', draft?.styleFile, keepStyle ? 'Optional. Without one, the writing style of the version in use is kept.' : '')}
    ${draft?.styleText != null ? `<div class="dm-pick-extra">${btn('Keep the current writing style instead', 'dev:clear-style', '', 'btn btn-sm btn-subtle')}</div>` : ''}
    <label class="field"><span class="field-label">Name</span><input name="dmLabel" maxlength="${LIMITS.label}" value="${esc(draft?.label ?? '')}" placeholder="For example, Radiance Within V 3.2.2"></label>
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
      if (view === 'changes') { await Promise.all([getVersion(api, compare.from), getVersion(api, compare.to)]); api.render(); }
    } else if (action === 'read') {
      await openRead(api, id || status.activeId);
    } else if (action === 'compare') {
      compare = { from: status.activeId, to: id };
      changeOpen = new Set();
      view = 'changes';
      api.render();
      await Promise.all([getVersion(api, compare.from), getVersion(api, compare.to)]);
      api.render();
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
    } else if (action === 'toggle-change') {
      const key = el.dataset.key;
      changeOpen.has(key) ? changeOpen.delete(key) : changeOpen.add(key);
      api.render();
    } else if (action === 'follow') {
      const on = el?.dataset?.on === '1';
      if (!(await dev.setFollow?.(on))) throw new Error('The setting could not be saved.');
      await refresh(api);
      api.toast(on ? 'Radiance Within follows Megumin Suite’s engine again. The next story request gets it.' : 'Radiance Within no longer follows Megumin Suite. The next story request gets the version in use here.');
    } else if (action === 'use') {
      if (!(await dev.setActive(id))) throw new Error('That version is no longer available.');
      await refresh(api);
      api.toast(`${summaryOf(id)?.label ?? 'The version'} is now in use. The next story request gets it.`);
    } else if (action === 'export') {
      const files = await dev.exportFiles(id);
      if (!files) throw new Error('That version is no longer available.');
      const own = summaryOf(id)?.builtin ? '' : ' Megumin’s own switches, such as modules, Dice, content rules and repetition rules, are not part of these files.';
      api.modal({ title: 'Export a version', body: `<p>Save the engine as a Megumin engine export, and the writing style as text. Both can be imported again here or in Megumin.${files.styleInside ? ' This engine carries its writing style inside its own text, so there is no separate style file.' : ''}${own}</p>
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
      api.modal({ title: 'Rename version', body: `<label class="field"><span class="field-label">Name</span><input name="dmLabel" maxlength="${LIMITS.label}" value="${esc(summary.label)}"></label>`,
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
  const which = el?.dataset?.devSelect;
  if (!which || !summaryOf(el.value)) return false;
  if (which === 'reader') { readerId = el.value; expanded = new Set(); }
  else if (which === 'from') { compare.from = el.value; changeOpen = new Set(); }
  else if (which === 'to') { compare.to = el.value; changeOpen = new Set(); }
  else return false;
  api.render();
  await Promise.all([getVersion(api, readerId), getVersion(api, compare.from), getVersion(api, compare.to)]);
  api.render();
  return true;
}

// The version in use, once Dev mode has loaded (for the Preset page).
export function activeVersionSummary() { return activeSummary(); }
// The versions bundled with the extension, for the choice on the Preset page.
export function builtinSummaries() { return (status?.versions ?? []).filter(version => version.builtin && !version.megumin); }
