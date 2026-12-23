import { esc, field, icon } from './ui.js';
import { currencyHint } from './world-currency.js';
import { QUEST_STATUSES, QUEST_KINDS, GIVER_KINDS, REWARD_MODES, QUEST_LIMITS, cleanQuestText, normalizeQuests, getQuests, setQuests, questProgress, questView, withQuestProgress } from './quest-model.js';
import { bondsView } from './bonds-panels.js';
import { bondsTracked, signed } from './bonds-model.js';
import { OWN_GOAL, questBond, questsHost, questsProjection, questsPrompt, questsInStack, questsTracking } from './quest-tracking.js';
import { foldQuestApprovals, questReplyMarks, withApprovedReports, withdrawReport } from '../story-runtime-approvals.js';

// Quest journal page and the World State pop-up's quest tab. In a chat, the story
// offers, moves and finishes quests by itself (see quest-tracking.js); the author's
// own change takes its reports so far into the journal. Rewards are recorded,
// never paid, and nothing here writes to an inventory.
const filters = new Map(), drafts = new Map(), expanded = new Set(), searches = new Map(), held = new Map();
let epoch = 0, sequence = 0;
const FILTERS = [{ id: 'ongoing', label: 'Ongoing' }, { id: 'offered', label: 'Offered' }, { id: 'history', label: 'History' }];
const SEARCH_FROM = 9, FOLD_FROM = 140, REASON_MAX = 200;
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const button = (label, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="quest:${esc(action)}" ${attrs}>${label}</button>`;
const input = (name, value = '', attrs = '') => `<input name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
const textarea = (name, value, max, rows = 3, placeholder = '') => `<textarea name="${esc(name)}" maxlength="${max}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value || '')}</textarea>`;
const select = (name, options, value) => `<span class="select-wrap"><select name="${esc(name)}">${options.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
// Typed text loses control and text-direction characters before it is checked.
const read = (form, name) => cleanQuestText(form?.querySelector(`[name="${name}"]`)?.value ?? '').trim();
const label = (list, id) => list.find(item => item.id === id)?.label || id;
const number = value => Number(value).toLocaleString('en-US');
const viewKey = value => value === 'page' || /^hud:[A-Za-z0-9_-]{1,60}$/.test(value || '') ? value : 'page';
// Until a filter is picked, a journal with only open offers shows those.
const filterFor = (view, state) => filters.get(viewKey(view)) || (counts => !counts.ongoing && counts.offered ? 'offered' : 'ongoing')(questView(state).counts);
const isOngoing = record => record.status === 'active' || record.status === 'ready';
const groupFor = record => record.status === 'offered' ? 'offered' : isOngoing(record) ? 'ongoing' : 'history';
const statusLabel = record => record.status === 'ready' ? 'Ready to report' : label(QUEST_STATUSES, record.status);
const rewardLabel = record => record.reward.mode === 'unspecified' ? 'Not specified' : record.reward.mode === 'none' ? record.kind === 'chore' ? 'No reward, just helping out' : 'No reward offered' : record.reward.text;
// Everyone's bonds in this chat, or null while Bonds is not tracked here.
function bondPeople(state) {
  try { return state.nativeMode && bondsTracked(state.values) ? bondsView(state).people : null; } catch { return null; }
}
const bondText = bond => bond.fields.map(item => `${item.field} ${signed(item.sum)}`).join(', ');
const snapshot = api => JSON.stringify(getQuests(api.state));
const newId = (prefix, entries = []) => { const base = `${prefix}_${Date.now().toString(36)}`; let id = base, n = 1; while (entries.some(item => item.id === id)) id = `${base}_${n++}`; return id; };
const putFirst = (records, record) => [record, ...records.filter(item => item.id !== record.id)];
const searchText = record => [record.title, record.giver.name, record.location].join('\n').toLowerCase();
const selector = value => globalThis.CSS?.escape ? globalThis.CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&');
// A focus key names a control by what it does for which quest, so focus can
// follow it through a redraw even though its stamp or next value changed.
const focusKey = (view, ...parts) => [viewKey(view), ...parts].join(':');
const keyAttr = (view, ...parts) => `data-focus-key="${esc(focusKey(view, ...parts))}"`;
const titleKey = (view, id) => focusKey(view, id, 'title');
const objectiveKeys = (view, record, objectiveId) => ['check', 'plus', 'minus', 'count'].map(part => focusKey(view, record.id, objectiveId, part)).concat(titleKey(view, record.id));
const fieldError = (message, name, objectiveId = '') => Object.assign(new TypeError(message), { field: { name, objectiveId } });
function whole(value) {
  const text = String(value ?? '').trim();
  if (!/^-?\d+$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function invalidateQuestTransientState() { epoch++; drafts.clear(); filters.clear(); expanded.clear(); searches.clear(); held.clear(); }
// Quick changes inside a card (+, -, the done check, a typed count, Undo) keep the
// cards in place, so a second click lands on the same quest. The saved order
// still changes; the list catches up on the next filter change or page visit.
export function releaseQuestOrder() { held.clear(); }
function displayOrder(state, view, filter, visible) {
  const hold = held.get(viewKey(view));
  if (!hold || hold.filter !== filter) return visible;
  const rank = new Map(hold.ids.map((id, index) => [id, index]));
  return [...visible].sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : -1) - (rank.has(b.id) ? rank.get(b.id) : -1));
}
function holdOrder(api, view) {
  const key = viewKey(view), filter = filterFor(key, api.state), current = held.get(key);
  if (current?.filter === filter) return;
  held.set(key, { filter, ids: displayOrder(api.state, key, filter, questView(api.state, { filter }).visible).map(record => record.id) });
}

function stamp(record) {
  let hash = 2166136261;
  for (const char of JSON.stringify(record)) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return `${epoch}_${(hash >>> 0).toString(36)}`;
}
function recordAttrs(record, view) { return `data-id="${esc(record.id)}" data-stamp="${stamp(record)}" data-view="${esc(viewKey(view))}"`; }
function findRecord(api, el, requireStamp = false, state = api.state) {
  const record = getQuests(state).find(item => item.id === el?.dataset?.id);
  if (!record) throw new TypeError('This quest is no longer in the journal.');
  if ((requireStamp || el.dataset.stamp) && el.dataset.stamp !== stamp(record)) throw new TypeError('This quest changed. Open the latest view before updating it.');
  return record;
}
function draftStamp(api, type, target) {
  drafts.clear();
  const id = `qt_draft_${++sequence}`;
  drafts.set(id, { type, target: structuredClone(target), epoch, snapshot: snapshot(api) });
  return `data-quest-form="${type}" data-draft="${id}"`;
}
function checkedDraft(api, el, type) {
  const form = el.closest?.('dialog')?.querySelector(`[data-quest-form="${type}"]`);
  const draft = drafts.get(form?.dataset?.draft);
  if (!form || !draft || draft.type !== type || draft.epoch !== epoch || draft.snapshot !== snapshot(api)) throw new TypeError('The quest journal changed while this was open. Open it again to keep the latest records.');
  return { form, draft };
}
function writeRecords(api, records) { setQuests(api.state, normalizeQuests(records, { strict: true })); }
// A changed quest moves to the front: the journal lists Ready to report first,
// then the most recently changed quests.
function replaceRecord(api, record) {
  const records = getQuests(api.state);
  if (!records.some(item => item.id === record.id)) throw new TypeError('This quest is no longer in the journal.');
  writeRecords(api, putFirst(records, record));
}
function clearTracked(api, id) { if (api.state.values['questState.tracked'] === id) api.state.values['questState.tracked'] = ''; }
function trackedId(state, records) {
  const id = state.values?.['questState.tracked'];
  return typeof id === 'string' && records.some(record => record.id === id && isOngoing(record)) ? id : '';
}
function finish(api, message, { close = true, view = '', record = null, focus = [] } = {}) {
  drafts.clear();
  if (view && record) { filters.set(viewKey(view), groupFor(record)); held.delete(viewKey(view)); }
  if (close) api.closeModal();
  api.changed(); api.render();
  settleFocus(focus);
  if (message) api.toast(message);
}
// Used when the control that had focus is gone or disabled after a redraw.
function settleFocus(keys) {
  const doc = globalThis.document;
  if (!doc || !keys.length) return;
  const active = doc.activeElement;
  if (active && active !== doc.body && active.isConnected) return;
  for (const key of keys) {
    const node = doc.querySelector(`#app [data-focus-key="${selector(key)}"]`) || doc.querySelector(`[data-focus-key="${selector(key)}"]`);
    if (node && !node.disabled && node.getClientRects().length) { node.focus(); return; }
  }
  doc.getElementById('page-content')?.focus({ preventScroll: true });
}
function focusInDialog(query, selectText = false) {
  const node = globalThis.document?.querySelector(`dialog[open] ${query}`);
  if (!node) return;
  node.focus({ preventScroll: false });
  if (selectText) node.select?.();
}
// Errors name the field: it is focused and marked invalid until it is edited.
function markInvalid(error) {
  const doc = globalThis.document, info = error?.field;
  if (!doc || !info) return;
  const scope = doc.querySelector('dialog[open] [data-quest-form]');
  const row = info.objectiveId ? scope?.querySelector(`[data-quest-objective][data-objective-id="${selector(info.objectiveId)}"]`) : scope;
  const control = row?.querySelector(`[name="${info.name}"]`);
  if (!control) return;
  control.setAttribute('aria-invalid', 'true');
  control.addEventListener('input', () => control.removeAttribute('aria-invalid'), { once: true });
  control.addEventListener('change', () => control.removeAttribute('aria-invalid'), { once: true });
  control.focus();
}
function statusBadge(record) { return `<span class="qt-status is-${esc(record.status)}">${icon(record.status === 'completed' ? 'check' : record.status === 'ready' ? 'flag' : record.status === 'failed' ? 'close' : record.status === 'abandoned' ? 'archive' : record.status === 'offered' ? 'message' : 'compass')}${esc(statusLabel(record))}</span>`; }

function replyTag(record, objective, mark, view, editable) {
  const source = mark.index === null ? 'an approved reply' : `message ${number(mark.index + 1)}${mark.swipe === null ? '' : `, swipe ${number(mark.swipe + 1)}`}`;
  const tip = `Approved from ${source}. It moved this objective from ${number(mark.from)} to ${number(mark.to)}.`;
  const undo = editable && mark.undo ? button('Undo', 'reply-undo', `${recordAttrs(record, view)} data-objective-id="${esc(objective.id)}" data-source="${esc(mark.sourceId)}" data-field="${esc(mark.field)}" ${keyAttr(view, record.id, objective.id, 'undo')} aria-label="${esc(`Undo reply progress for ${objective.text}: back to ${mark.from} of ${objective.target}`)}"`, 'qt-text-button qt-reply-undo') : '';
  return `<div class="qt-reply-mark"><span class="qt-reply-tag" title="${esc(tip)}">${icon('message')}From reply<span class="qt-sr-only">. ${esc(tip)}</span></span>${undo}</div>`;
}
function objectiveRow(record, objective, view, editable, marks) {
  const done = objective.current === objective.target, canChange = editable && isOngoing(record);
  const controlAttrs = `${recordAttrs(record, view)} data-objective-id="${esc(objective.id)}"`;
  const key = part => keyAttr(view, record.id, objective.id, part);
  // The check is a toggle: its name stays the same and aria-pressed tells whether it is done.
  const controls = canChange ? objective.target === 1
    ? button(icon(done ? 'check' : 'plus'), 'progress', `${controlAttrs} ${key('check')} data-value="${done ? 0 : 1}" aria-label="${esc(`Done: ${objective.text}`)}" aria-pressed="${done}"`, `qt-check-button ${done ? 'is-met' : ''}`)
    : `<span class="qt-stepper">${button(icon('minus'), 'progress', `${controlAttrs} ${key('minus')} data-value="${objective.current - 1}" aria-label="${esc(`Reduce progress: ${objective.text}`)}" ${objective.current === 0 ? 'disabled' : ''}`, 'qt-step-button')}${button(icon('plus'), 'progress', `${controlAttrs} ${key('plus')} data-value="${objective.current + 1}" aria-label="${esc(`Increase progress: ${objective.text}`)}" ${done ? 'disabled' : ''}`, 'qt-step-button')}</span>` : '';
  const count = `${number(objective.current)}<span> / ${number(objective.target)}</span>`;
  const countControl = canChange && objective.target > 1
    ? button(count, 'progress-edit', `${controlAttrs} ${key('count')} title="Type a number" aria-label="${esc(`Type progress for ${objective.text}, now ${objective.current} of ${objective.target}`)}"`, 'qt-count-button')
    : `<strong>${count}</strong>`;
  const mark = marks.get(`${record.id}/${objective.id}`);
  const tag = mark && mark.to === objective.current ? replyTag(record, objective, mark, view, editable) : '';
  return `<li class="qt-objective ${done ? 'is-met' : ''}"><span class="qt-objective-mark" aria-hidden="true">${done ? icon('check') : '<span></span>'}</span><div class="qt-objective-copy"><div><span>${esc(objective.text)}</span>${countControl}</div>${objective.target > 1 ? `<div class="qt-progress-track" role="progressbar" aria-label="${esc(objective.text)}" aria-valuemin="0" aria-valuemax="${objective.target}" aria-valuenow="${objective.current}" aria-valuetext="${objective.current} of ${objective.target}"><span style="width:${objective.current / objective.target * 100}%"></span></div>` : ''}${tag}</div>${controls}</li>`;
}
// In the pop-up a card opens in place: its title and its Details button both turn the same fold.
const foldAttrs = (record, view, part) => `data-fold="${esc(focusKey(view, record.id, 'details'))}" ${keyAttr(view, record.id, part)} aria-expanded="${expanded.has(focusKey(view, record.id, 'details'))}"`;
function questActions(record, view, editable, tracked) {
  const attrs = recordAttrs(record, view), key = part => keyAttr(view, record.id, part);
  if (!editable) { const open = expanded.has(focusKey(view, record.id, 'details')); return button(`${icon('down')}${open ? 'Hide details' : 'Details'}`, 'more', `${foldAttrs(record, view, 'details')} aria-label="${esc(`${open ? 'Hide details' : 'Details'}: ${record.title}`)}"`, 'qt-text-button'); }
  const common = button('Details', 'details', `${attrs} ${key('details')}`, 'qt-text-button');
  const action = record.status === 'offered' ? button(`${icon('check')} Accept`, 'accept', `${attrs} ${key('accept')}`, 'btn btn-sm')
    : record.status === 'ready' ? button(`${icon('check')} Mark handed in`, 'complete', `${attrs} ${key('complete')}`, 'btn btn-sm qt-primary-action')
      : record.status === 'completed' && record.reward.mode === 'specified' && !record.reward.received ? button(`${icon('gem')} Record reward received`, 'reward-receive', `${attrs} ${key('reward-receive')}`, 'btn btn-sm')
        : ['completed', 'failed', 'abandoned'].includes(record.status) ? button('Reopen', 'reopen', `${attrs} ${key('reopen')}`, 'qt-text-button') : '';
  const ongoing = isOngoing(record);
  const track = ongoing ? button(`${icon('eye')}${tracked ? 'Tracked' : 'Track'}`, 'track', `${attrs} ${key('track')} aria-pressed="${tracked}" aria-label="${esc(`Track ${record.title} at the top of the reply panel`)}" title="Pin to the top of the reply panel"`, `qt-text-button qt-track ${tracked ? 'is-tracked' : ''}`) : '';
  const endings = ongoing ? `${button(`${icon('close')}Fail`, 'fail', `${attrs} ${key('fail')} aria-label="${esc(`Mark ${record.title} failed`)}"`, 'qt-text-button qt-ending')}${button(`${icon('archive')}Abandon`, 'abandon', `${attrs} ${key('abandon')} aria-label="${esc(`Abandon ${record.title}`)}"`, 'qt-text-button qt-ending')}` : '';
  return `${common}${button(`${icon('pen')} Edit`, 'edit', `${attrs} ${key('edit')}`, 'qt-text-button')}${track}${endings}<span class="qt-action-spacer"></span>${action}`;
}
// Long text folds to three lines. The toggle is hidden after drawing when the text already fits.
function foldText(record, view, part, value, cls, fold) {
  const long = value.length >= FOLD_FROM || (value.match(/\n/g) || []).length >= 3;
  if (!fold || !long) return `<p class="${cls}">${esc(value)}</p>`;
  const key = focusKey(view, record.id, part), open = expanded.has(key), id = `qt-fold-${key.replace(/[^A-Za-z0-9_-]/g, '__')}`;
  return `<div class="qt-fold ${open ? 'is-open' : ''}"><p class="${cls}" id="${esc(id)}">${esc(value)}</p>${button(open ? 'Show less' : 'Show more', 'more', `data-fold="${esc(key)}" ${keyAttr(view, record.id, part, 'more')} aria-expanded="${open}" aria-controls="${esc(id)}"`, 'qt-text-button qt-fold-toggle')}</div>`;
}
// The story's latest change to this quest, with its reason; Details lists them all.
const changeText = entry => `<strong>Message ${esc(number(entry.at))} · ${esc(entry.text)}</strong>${entry.reason ? `<span>${esc(entry.reason)}</span>` : ''}`;
const lastChange = record => record.log?.length ? `<p class="qt-last-change">${changeText(record.log.at(-1))}</p>` : '';
// Everything the story did with this quest, newest first, and the notes.
const story = record => `${record.log?.length ? `<section class="qt-detail-notes"><h3>What happened</h3><ol class="qt-changes">${[...record.log].reverse().map(entry => `<li>${changeText(entry)}</li>`).join('')}</ol></section>` : ''}${record.notes ? `<section class="qt-detail-notes"><h3>Progress & hand-in notes</h3><p>${esc(record.notes)}</p></section>` : ''}`;
// What doing it meant to whoever asked, from their bond; for an open chore, that it can.
function bondRow(record, people) {
  if (!people) return '';
  const bond = questBond(record, people), who = record.giver.name;
  if (!bond && !(record.kind === 'chore' && record.giver.kind === 'npc' && (isOngoing(record) || record.status === 'offered'))) return '';
  return `<div class="qt-reward qt-bond"><span class="qt-reward-icon">${icon('heart')}</span><div><span>${esc(bond ? `How ${bond.name} feels about you` : 'Bond')}</span>${bond ? `<strong>${esc(bondText(bond))}</strong>${bond.reasons.length ? `<p>${esc(bond.reasons.map(reason => /[.!?…]$/.test(reason) ? reason : `${reason}.`).join(' '))}</p>` : ''}` : `<p>${esc(`Helping out can change how ${who} feels about you.`)}</p>`}</div></div>`;
}
function questCard(record, view, editable = false, showActions = true, context = {}) {
  const { marks = new Map(), tracked = false, hidden = false, pinned = false, people = null } = context;
  const progress = questProgress(record), attrs = recordAttrs(record, view);
  // The pop-up's cards show the essentials, and the rest once opened.
  const live = showActions && !editable, open = live && expanded.has(focusKey(view, record.id, 'details')), full = !live || open;
  const bond = !full && people ? questBond(record, people) : null;
  const additional = record.additionalInfo ? `<section class="qt-additional"><span>${icon('info')}Additional information</span>${foldText(record, view, 'additional', record.additionalInfo, 'qt-additional-text', editable)}</section>` : '';
  return `<article class="qt-card ${record.status === 'ready' ? 'is-ready' : ''} ${pinned ? 'is-tracked' : ''}" data-quest-id="${esc(record.id)}" data-search="${esc(searchText(record))}" ${hidden ? 'hidden' : ''}>${pinned ? `<span class="qt-pin">${icon('eye')}Tracked quest</span>` : ''}<header class="qt-card-header"><div><span class="qt-kind">${icon(record.kind === 'chore' ? 'home' : record.kind === 'task' ? 'file' : 'flag')}${esc(label(QUEST_KINDS, record.kind))}</span><h3>${live ? button(esc(record.title), 'more', foldAttrs(record, view, 'title'), 'qt-title-button') : showActions ? button(esc(record.title), 'details', `${attrs} ${keyAttr(view, record.id, 'title')}`, 'qt-title-button') : esc(record.title)}</h3></div>${statusBadge(record)}</header><div class="qt-meta"><span>${icon(record.giver.kind === 'guild' ? 'shield' : 'user')}<span>${esc(record.giver.name)}${record.giver.name === OWN_GOAL ? '' : `<small>${esc(label(GIVER_KINDS, record.giver.kind))}</small>`}</span></span>${record.location ? `<span>${icon('pin')}${esc(record.location)}</span>` : ''}${record.deadline ? `<span>${icon('clock')}${esc(record.deadline)}</span>` : ''}${!full && record.reward.mode === 'specified' ? `<span class="qt-meta-reward" title="Reward">${icon('gem')}<span>${esc(record.reward.text)}${record.reward.received ? '<small>Received</small>' : ''}</span></span>` : ''}${!full && bond ? `<span class="qt-meta-bond" title="${esc(`How ${bond.name} feels about you`)}">${icon('heart')}<span>${esc(`${bond.name}: ${bondText(bond)}`)}</span></span>` : ''}</div>${full && record.description ? foldText(record, view, 'description', record.description, 'qt-description', editable) : ''}<section class="qt-objectives-section" aria-label="${esc(`Objectives for ${record.title}`)}"><div class="qt-section-label"><h4>Objectives</h4><span>${progress.met} of ${progress.total} met</span></div><ul class="qt-objectives">${record.objectives.map(objective => objectiveRow(record, objective, view, editable, marks)).join('')}</ul></section>${showActions && !open ? lastChange(record) : ''}${full ? `${additional}<div class="qt-reward"><span class="qt-reward-icon">${icon('gem')}</span><div><span>Reward</span><strong class="${record.reward.mode === 'unspecified' ? 'is-unspecified' : ''}">${esc(rewardLabel(record))}</strong></div>${record.reward.mode === 'specified' ? `<span class="qt-reward-state ${record.reward.received ? 'is-received' : ''}">${record.reward.received ? icon('check') : icon('clock')}${record.reward.received ? 'Received' : 'Not received'}</span>` : ''}</div>${bondRow(record, people)}` : ''}${open ? story(record) : ''}${record.status === 'ready' ? '<p class="qt-ready-note">Objectives met. Hand-in and reward receipt are still separate.</p>' : ''}${showActions ? `<footer class="qt-card-actions">${questActions(record, view, editable, tracked)}</footer>` : ''}</article>`;
}
function filterControls(view, model, active) {
  return `<div class="qt-filters" role="group" aria-label="Quest status filter">${FILTERS.map(item => button(`${esc(item.label)}<span>${model.counts[item.id]}</span>`, 'filter', `data-view="${esc(view)}" data-filter="${item.id}" ${keyAttr(view, 'filter', item.id)} aria-pressed="${active === item.id}"`, `qt-filter ${active === item.id ? 'is-active' : ''}`)).join('')}</div>`;
}
function emptyState(filter, editable, view) {
  const copy = { ongoing: ['No ongoing quests', 'Quests, errands and promises appear here by themselves once you take them on in the story.'], offered: ['No open offers', 'When someone asks something of you, it waits here until you accept it or turn it down in the story.'], history: ['Your history is still unwritten', 'Completed, failed and abandoned quests are kept here.'] }[filter];
  return `<div class="qt-empty">${icon(filter === 'history' ? 'archive' : filter === 'offered' ? 'message' : 'flag')}<h3>${copy[0]}</h3><p>${copy[1]}</p>${editable ? button(icon('plus') + ' Add a quest or task', 'new', `data-view="${esc(view)}"`, 'btn btn-sm') : ''}</div>`;
}
const searchStatus = (shown, total) => `${shown} of ${total} shown`;
function searchBox(view, query, shown, total, filter) {
  return `<div class="qt-search" role="search">${icon('search')}<input type="search" name="questSearch" value="${esc(query)}" maxlength="120" autocomplete="off" placeholder="Search by title, giver or location" aria-label="Search quests by title, giver or location" data-quest-view="${esc(view)}"><span class="qt-search-status" aria-live="polite" ${query ? '' : 'hidden'}>${esc(searchStatus(shown, total))}</span></div><p class="qt-search-empty" ${query && total && !shown ? '' : 'hidden'}>No ${esc(label(FILTERS, filter))} quests match that search.</p>`;
}
function renderJournal(state, { editable, view, compact = false, people = null }) {
  const filter = filterFor(view, state), model = questView(state, { filter });
  const marks = questReplyMarks(state), tracked = trackedId(state, model.records);
  let visible = displayOrder(state, view, filter, model.visible);
  // The reply panel shows the tracked quest first.
  const pin = !editable && tracked ? visible.find(record => record.id === tracked) : null;
  if (pin) visible = [pin, ...visible.filter(record => record !== pin)];
  const searchable = editable && model.records.length >= SEARCH_FROM;
  const query = searchable ? searches.get(viewKey(view)) || '' : '';
  const matches = record => !query || searchText(record).includes(query.toLowerCase());
  const shown = visible.filter(matches).length;
  const description = editable ? 'Keep the request, its progress, and the agreed reward together.' : `${model.counts.ongoing} ongoing${model.counts.ready ? ` · ${model.counts.ready} ready to report` : ''}`;
  const note = !editable && state.values?.questTracking === false ? `<footer class="qt-local-note">${icon('info')}<span>Tracking is paused for this chat, so the story does not change your quests. Switch it on again on the Quests & Tasks page.</span></footer>`
    : editable && !state.nativeMode ? `<footer class="qt-local-note">${icon('info')}<span>Editable local preview. In a chat, the story adds quests here and keeps their progress by itself.</span></footer>` : '';
  return `<section class="qt-journal ${editable ? 'qt-editor-page' : 'qt-hud'} ${compact ? 'is-compact' : ''}" aria-label="Quests and tasks"><header class="qt-journal-header"><div><span class="qt-eyebrow">${icon('book')}${editable ? 'Your quest journal' : 'Quests & tasks'}</span><h2>${editable ? 'Every promise, in one place' : 'Your current objectives'}</h2><p>${esc(description)}</p></div>${editable ? button(icon('plus') + ' Add quest or task', 'new', `data-view="${esc(view)}"`, 'btn btn-primary') : button(icon('pen') + 'Manage quests', 'manage', '', 'btn btn-sm')}</header><div class="qt-toolbar">${filterControls(view, model, filter)}${searchable ? searchBox(view, query, shown, visible.length, filter) : ''}</div><div class="qt-list" aria-live="polite">${visible.map(record => questCard(record, view, editable, true, { marks, tracked: record.id === tracked, hidden: !matches(record), pinned: record === pin, people })).join('') || emptyState(filter, editable, view)}</div>${note}</section>`;
}
// How the story keeps the journal in this chat: the switch, what it last did, and what it is told.
const EVENTS = {
  replaced: item => `Message ${item.at} was swiped after your last change. Its progress was already counted, so it is not counted again.`,
  full: item => `Message ${item.at} brought “${item.name}”, but the journal holds ${QUEST_LIMITS.records} quests. Remove some from History to make room.`,
  unknown: item => `Message ${item.at} mentioned “${item.name}”, which is not in the journal, so nothing was changed.`,
};
function trackingCard(state) {
  if (!state.nativeMode) return '';
  const on = questsTracking(state), view = questsProjection(state), last = view.events.at(-1);
  const kept = questsInStack(state.values);
  const status = !on ? 'Tracking is paused for this chat. Story replies do not receive your quests, and only you change them.'
    : !kept ? 'The Quests & Tasks block is not in your block stack, so story replies do not receive or update your quests. Add it on the Blocks page.'
      : state.host?.releaseStatus?.state === 'not-selected' ? 'Tracking is on, but the Radiance Within preset is not selected in SillyTavern, so story replies do not receive your quests yet.'
        : [`Tracking this chat${view.lastUpdate != null ? `: last change in message ${number(view.lastUpdate)}` : '. Nothing has changed a quest yet'}.`, last && EVENTS[last.kind] ? EVENTS[last.kind](last) : '',
          view.dropped ? `${view.dropped} ${view.dropped === 1 ? 'line was' : 'lines were'} left out because ${view.dropped === 1 ? 'it' : 'they'} named no quest in the journal or could not be read.` : ''].filter(Boolean).join(' ');
  return `<section class="qt-tracking"><div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep track</span><p>Each reply receives your open quests and reports what was offered, accepted, moved on, finished or given up. You can still change everything here.</p></div><button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="Let the story keep track of quests" data-action="quest:tracking" data-focus-key="page:tracking"><span></span></button></div><div class="qt-tracking-foot"><p role="status">${icon('info')}<span>${esc(status)}</span></p>${button(`${icon('eye')} See what the AI receives`, 'prompt', 'data-focus-key="page:prompt"', 'btn btn-sm')}</div></section>`;
}
export function renderQuests(state) { return trackingCard(state) + renderJournal(state, { editable: true, view: 'page', people: bondPeople(state) }); }
// people: the pop-up's own reading of everyone's bonds.
export function renderQuestHUD(state, { compact = false, idPrefix = 'quests', people = null } = {}) {
  const prefix = String(idPrefix).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || 'quests';
  return renderJournal(state, { editable: false, view: `hud:${prefix}`, compact, people });
}
export function measureQuestFolds(root) {
  for (const toggle of root?.querySelectorAll?.('.qt-fold-toggle') ?? []) {
    const fold = toggle.closest('.qt-fold'), text = fold?.querySelector('p');
    if (!text || fold.classList.contains('is-open') || !text.getClientRects().length) { toggle.hidden = false; continue; }
    toggle.hidden = text.scrollHeight <= text.clientHeight + 1;
  }
}
function applySearch(journal, query) {
  if (!journal) return;
  const needle = query.toLowerCase();
  let shown = 0, total = 0;
  for (const card of journal.querySelectorAll('.qt-list > .qt-card')) {
    total++;
    const match = !needle || (card.dataset.search || '').includes(needle);
    card.hidden = !match;
    if (match) shown++;
  }
  const status = journal.querySelector('.qt-search-status'), empty = journal.querySelector('.qt-search-empty');
  if (status) { status.hidden = !query; status.textContent = searchStatus(shown, total); }
  if (empty) empty.hidden = !(query && total && !shown);
  measureQuestFolds(journal);
}
// Search filters the drawn cards without a redraw, so typing keeps its caret.
export function installQuestInteractions() {
  const doc = globalThis.document;
  if (!doc) return;
  doc.addEventListener('input', event => {
    const field = event.target;
    if (!field?.matches?.('.qt-search input[name="questSearch"]')) return;
    const query = cleanQuestText(field.value).trim().slice(0, 120);
    searches.set(viewKey(field.dataset.questView), query);
    applySearch(field.closest('.qt-journal'), query);
  });
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
    const field = event.target;
    if (!field?.matches?.('[data-quest-form="progress"] input[name="progressValue"]')) return;
    event.preventDefault();
    field.closest('dialog')?.querySelector('[data-action="quest:progress-save"]')?.click();
  });
  let timer = 0;
  globalThis.addEventListener?.('resize', () => { clearTimeout(timer); timer = setTimeout(() => measureQuestFolds(doc), 150); });
}

function objectiveEditorRow(objective, index, total) {
  const n = index + 1, labelId = `qt-objective-label-${objective.id}`;
  return `<div class="qt-objective-editor" role="group" aria-labelledby="${esc(labelId)}" data-quest-objective data-objective-id="${esc(objective.id)}" data-guard-key="${esc(objective.id)}"><div class="qt-objective-editor-label"><strong id="${esc(labelId)}">Objective ${n}</strong>${button(icon('trash'), 'objective-remove', `data-objective-id="${esc(objective.id)}" aria-label="Remove objective ${n}" ${total === 1 ? 'disabled' : ''}`, 'qt-icon-button')}</div>${field('Objective', input('objectiveText', objective.text, 'maxlength="240" required placeholder="e.g. Goblins defeated in Blue Forest"'), '', `Objective ${n}`)}<div class="qt-count-fields">${field('Current', input('current', objective.current, 'type="number" min="0" max="1000000" step="1" required'), '', `Objective ${n} current progress`)}${field('Target', input('target', objective.target, 'type="number" min="1" max="1000000" step="1" required'), '', `Objective ${n} target`)}</div></div>`;
}
function rewardEditor(api, reward) {
  if (reward.mode === 'specified') return `${field('Promised reward', textarea('rewardText', reward.text, 600, 2, 'e.g. 5 gold, a room for the night, or an agreed favor'), currencyHint(api.state))}${field('Receipt', select('rewardReceived', [{ id: 'no', label: 'Not received' }, { id: 'yes', label: 'Received' }], reward.received ? 'yes' : 'no'))}<p class="qt-help">Record receipt only when it happened. Completing the objectives does not pay a reward.</p>`;
  // The typed reward is kept while another option is selected, so switching back restores it.
  return `<input type="hidden" name="rewardText" value="${esc(reward.text || '')}"><input type="hidden" name="rewardReceived" value="${reward.received ? 'yes' : 'no'}"><p class="qt-help">${reward.mode === 'none' ? 'It comes with no reward, as most chores do.' : 'No reward was stated. The journal will not invent one.'}</p>`;
}
function openEditor(api, { record = null, raw = null, view = 'page', dirty = false, baseline = null } = {}) {
  const value = raw || record || { id: '', kind: 'quest', title: '', description: '', additionalInfo: '', giver: { kind: 'guild', name: '' }, location: '', deadline: '', status: 'offered', objectives: [{ id: 'objective_1', text: '', current: 0, target: 1 }], reward: { mode: 'unspecified', text: '', received: false }, notes: '' };
  const editing = !!value.id;
  const savedRecord = editing ? getQuests(api.state).find(item => item.id === value.id) : null;
  api.modal({ title: editing ? 'Edit quest or task' : 'Add a quest or task', size: 'wide', dirty, baseline, body: `<div class="qt-editor" ${draftStamp(api, 'editor', { id: value.id || '', view: viewKey(view) })} data-guard-changes data-guard-message="Your quest edits are not saved."><div class="form-grid">${field('Type', select('kind', QUEST_KINDS, value.kind))}${field('Status', select('status', QUEST_STATUSES, value.status))}</div>${field('Title', input('title', value.title, 'maxlength="140" required placeholder="e.g. Kill 5 goblins"'))}${field('Description', textarea('description', value.description, 1600, 3, 'What did the NPC or guild ask you to do?'))}<div class="form-grid">${field('Given by', select('giverKind', GIVER_KINDS, value.giver.kind))}${field('NPC or guild name', input('giverName', value.giver.name, 'maxlength="120" required placeholder="e.g. Blue Forest Adventurers Guild"'))}${field('Location (optional)', input('location', value.location, 'maxlength="160" placeholder="e.g. Blue Forest"'))}${field('Deadline (optional)', input('deadline', value.deadline, 'maxlength="120" placeholder="Only if one was stated"'))}</div><section class="qt-editor-section"><div class="qt-editor-section-title"><h3>Objectives</h3><span>${value.objectives.length} / 12</span></div><p class="qt-help">Use a target of 1 for a single task, or a larger number for countable progress.</p><div class="qt-objective-editors">${value.objectives.map((objective, index) => objectiveEditorRow(objective, index, value.objectives.length)).join('')}</div>${button(icon('plus') + ' Add objective', 'objective-add', value.objectives.length >= 12 ? 'disabled' : '', 'qt-text-button')}</section>${field('Additional information (optional)', textarea('additionalInfo', value.additionalInfo, 1600, 3, 'Warnings, directions, requirements or other information you were given.'))}<section class="qt-editor-section qt-reward-editor"><h3>Reward</h3><input type="hidden" name="rewardMode" value="${esc(value.reward.mode)}"><div class="qt-reward-options" role="group" aria-label="Reward terms">${REWARD_MODES.map(mode => button(esc(mode.label), 'reward-mode', `data-mode="${mode.id}" aria-pressed="${value.reward.mode === mode.id}"`, value.reward.mode === mode.id ? 'is-selected' : '')).join('')}</div>${rewardEditor(api, value.reward)}</section>${field('Progress or hand-in notes (optional)', textarea('notes', value.notes, 1200, 3, 'Keep only information known to the player.'))}<p class="qt-editor-footnote">Offered jobs are not accepted automatically. Ready to report and completed quests must have every objective met.</p></div>`, footer: `${editing ? button('Remove', 'remove', recordAttrs(savedRecord || value, view), 'btn btn-danger qt-modal-secondary') : ''}${cancel}${button(editing ? 'Save quest' : 'Add to journal', 'save', '', 'btn btn-primary')}` });
}
function rawEditor(form, draft) {
  return { id: draft.target.id, kind: read(form, 'kind'), title: read(form, 'title'), description: read(form, 'description'), additionalInfo: read(form, 'additionalInfo'), giver: { kind: read(form, 'giverKind'), name: read(form, 'giverName') }, location: read(form, 'location'), deadline: read(form, 'deadline'), status: read(form, 'status'), objectives: [...form.querySelectorAll('[data-quest-objective]')].map(row => ({ id: row.dataset.objectiveId, text: read(row, 'objectiveText'), current: read(row, 'current'), target: read(row, 'target') })), reward: { mode: read(form, 'rewardMode'), text: read(form, 'rewardText'), received: read(form, 'rewardReceived') === 'yes' }, notes: read(form, 'notes') };
}
// Checks the editor top to bottom, so the first message points at the first field to fix.
function validateEditor(raw) {
  if (!raw.title) throw fieldError('Give the quest a title.', 'title');
  if (!raw.giver.name) throw fieldError('Enter the NPC, guild or other giver.', 'giverName');
  const objectives = raw.objectives.map((item, index) => {
    const n = `Objective ${index + 1}`, target = whole(item.target), current = whole(item.current);
    if (!item.text) throw fieldError(`${n}: describe what needs to be done.`, 'objectiveText', item.id);
    if (target === null || target < 1 || target > QUEST_LIMITS.count) throw fieldError(`${n}: the target must be a whole number from 1 to ${number(QUEST_LIMITS.count)}.`, 'target', item.id);
    if (current === null || current < 0 || current > target) throw fieldError(`${n}: the current progress must be a whole number from 0 to ${number(target)}.`, 'current', item.id);
    return { ...item, current, target };
  });
  const reward = raw.reward.mode === 'specified' ? raw.reward : { mode: raw.reward.mode, text: '', received: false };
  if (reward.mode === 'specified' && !reward.text) throw fieldError('Describe the promised reward, or choose another reward option.', 'rewardText');
  if (['ready', 'completed'].includes(raw.status) && objectives.some(item => item.current !== item.target)) throw fieldError(`${raw.status === 'ready' ? 'Ready to report' : 'Completed'} needs every objective met. Update the progress or choose In progress.`, 'status');
  return { ...raw, objectives, reward };
}
function openDetails(api, record, view, shown = api.state) {
  drafts.clear();
  api.modal({ title: record.title, size: 'wide', body: `<div class="qt-details">${questCard(record, view, false, false, { marks: questReplyMarks(shown), people: bondPeople(shown) })}${story(record)}</div>`, footer: `${button('Remove', 'remove', recordAttrs(record, view), 'btn btn-danger qt-modal-secondary')}${button(icon('pen') + ' Edit quest', 'edit', recordAttrs(record, view), 'btn')}<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>` });
}
function openProgressEditor(api, record, objective, view) {
  api.modal({ title: 'Set progress', body: `<div class="qt-progress-form" ${draftStamp(api, 'progress', { id: record.id, objectiveId: objective.id, view: viewKey(view), stamp: stamp(record) })} data-guard-changes data-guard-message="The progress you typed is not saved."><p class="qt-progress-quest">${esc(record.title)}</p>${field(objective.text, input('progressValue', objective.current, `type="number" min="0" max="${objective.target}" step="1" inputmode="numeric" required`), `A whole number from 0 to ${number(objective.target)}. Press Enter to save.`)}</div>`, footer: `${cancel}${button('Save progress', 'progress-save', '', 'btn btn-primary')}` });
  focusInDialog('[name="progressValue"]', true);
}
function openConfirmation(api, record, view, type, { raw = null, baseline = null, lastField = null } = {}) {
  const kept = 'Progress and reward details are kept, and you can reopen it from History.';
  const details = {
    remove: ['Remove this quest?', `Remove <strong>${esc(record.title)}</strong> from the journal? Its objectives and notes will be removed too.${raw ? ' Your unsaved edits will be lost.' : ''}`, 'Remove quest'],
    complete: ['Mark this quest handed in?', `Record that <strong>${esc(record.title)}</strong> was completed and the result accepted. The reward will keep its current receipt status.`, 'Mark completed'],
    reward: ['Record the reward received?', `Record that you received <strong>${esc(rewardLabel(record))}</strong> for <strong>${esc(record.title)}</strong>. This updates the journal only.`, 'Mark received'],
    fail: ['Mark this quest failed?', `Move <strong>${esc(record.title)}</strong> to History as failed. ${kept}`, 'Mark failed'],
    abandon: ['Abandon this quest?', `Move <strong>${esc(record.title)}</strong> to History as abandoned. ${kept}`, 'Abandon quest'],
  }[type];
  const reason = type === 'fail' || type === 'abandon' ? field('Reason (optional)', textarea('reason', '', REASON_MAX, 2, type === 'fail' ? 'e.g. The caravan left before we arrived.' : 'e.g. The guild cancelled the request.'), 'Saved to the quest notes.') : '';
  const guard = raw ? 'data-guard-changes data-guard-message="Your quest edits are not saved."' : reason ? 'data-guard-changes data-guard-message="The reason you typed is not saved."' : '';
  const back = raw ? button('Keep editing', 'remove-back', '', 'btn') : cancel;
  api.modal({ title: details[0], dirty: !!raw, body: `<div class="qt-confirmation" ${draftStamp(api, type, { id: record.id, view: viewKey(view), raw, baseline, lastField })} ${guard}><p>${details[1]}</p>${reason}</div>`, footer: `${back}${button(details[2], type === 'reward' ? 'reward-receive-confirm' : `${type}-confirm`, '', type === 'remove' || type === 'fail' || type === 'abandon' ? 'btn btn-danger' : 'btn btn-primary')}` });
}
function neighbourFocus(api, record, view) {
  const filter = filterFor(view, api.state), visible = displayOrder(api.state, view, filter, questView(api.state, { filter }).visible), index = visible.findIndex(item => item.id === record.id);
  const next = visible[index + 1] || visible[index - 1];
  return [...(next ? [titleKey(view, next.id)] : []), focusKey(view, 'filter', filter)];
}

export function handleQuestAction(name, el, api) {
  if (!name.startsWith('quest:')) return false;
  const action = name.slice(6), view = viewKey(el?.dataset?.view);
  try {
    // Older reply approvals are saved into their quest before an action that can
    // change it. Filtering, folding, Manage quests and Details only read.
    if (!['filter', 'manage', 'more', 'details', 'prompt'].includes(action) && foldQuestApprovals(api.state)) api.changed();
    if (action === 'filter') {
      if (FILTERS.some(item => item.id === el.dataset.filter)) { filters.set(view, el.dataset.filter); held.delete(view); api.render(); }
    } else if (action === 'manage') { filters.set('page', 'ongoing'); held.clear(); api.navigate('quests'); }
    else if (action === 'more') {
      const key = el.dataset.fold;
      if (typeof key === 'string' && key.length <= 300) {
        if (expanded.has(key)) expanded.delete(key); else { if (expanded.size > 400) expanded.clear(); expanded.add(key); }
        api.render();
      }
    } else if (action === 'tracking') {
      const on = questsTracking(api.state);
      // Pausing keeps what the story has done so far.
      if (on) setQuests(api.state, getQuests(api.state));
      api.state.values['questState.tracking'] = !on;
      finish(api, on ? 'Quest tracking paused for this chat. The story’s changes so far are kept.' : 'The story keeps track of quests again.', { close: false, focus: ['page:tracking'] });
    } else if (action === 'prompt') {
      const on = questsTracking(api.state);
      api.modal({ title: 'What the AI receives', size: 'wide', body: `${on ? '' : `<p class="qt-help">Tracking is paused, so replies receive nothing now. This is what they would receive.</p>`}<pre class="s-notebook-prompt">${esc(questsPrompt(questsProjection(api.state), { user: questsHost(api.state).user, bonds: bondsTracked(api.state.values) }))}</pre>`, footer: '<button type="button" class="btn" data-action="close-modal">Close</button>' });
    } else if (action === 'new') openEditor(api, { view });
    else if (action === 'edit') openEditor(api, { record: findRecord(api, el), view });
    else if (action === 'details') {
      // Details shows what the page shows, including an approval not yet saved into the quest.
      const shown = withApprovedReports(api.state);
      openDetails(api, findRecord(api, el, false, shown), view, shown);
    } else if (action === 'objective-add' || action === 'objective-remove' || action === 'reward-mode') {
      const { form, draft } = checkedDraft(api, el, 'editor'), raw = rawEditor(form, draft);
      let focus = '';
      if (action === 'objective-add') {
        if (raw.objectives.length >= 12) throw new TypeError('A quest can have up to 12 objectives.');
        const id = newId('objective', raw.objectives);
        raw.objectives.push({ id, text: '', current: 0, target: 1 });
        focus = `[data-quest-objective][data-objective-id="${selector(id)}"] [name="objectiveText"]`;
      } else if (action === 'objective-remove') {
        if (raw.objectives.length <= 1) throw new TypeError('Keep at least one objective for this quest.');
        const index = raw.objectives.findIndex(item => item.id === el.dataset.objectiveId);
        raw.objectives = raw.objectives.filter(item => item.id !== el.dataset.objectiveId);
        const next = raw.objectives[Math.min(Math.max(index, 0), raw.objectives.length - 1)];
        focus = `[data-quest-objective][data-objective-id="${selector(next.id)}"] [name="objectiveText"]`;
      } else {
        if (!REWARD_MODES.some(mode => mode.id === el.dataset.mode)) return true;
        raw.reward = { ...raw.reward, mode: el.dataset.mode };
      }
      openEditor(api, { raw, view: draft.target.view });
      if (focus) focusInDialog(focus);
    } else if (action === 'save') {
      const { form, draft } = checkedDraft(api, el, 'editor'), records = getQuests(api.state);
      form.querySelectorAll('[aria-invalid]').forEach(node => node.removeAttribute('aria-invalid'));
      if (draft.target.id && !records.some(item => item.id === draft.target.id)) throw new TypeError('This quest is no longer in the journal.');
      const raw = validateEditor(rawEditor(form, draft));
      raw.id = draft.target.id || newId('quest', records);
      // What the story changed so far stays with the quest.
      const log = records.find(item => item.id === raw.id)?.log;
      if (log) raw.log = log;
      const next = normalizeQuests(draft.target.id ? putFirst(records, raw) : [raw, ...records], { strict: true });
      setQuests(api.state, next);
      const saved = next.find(item => item.id === raw.id);
      if (!isOngoing(saved)) clearTracked(api, saved.id);
      finish(api, draft.target.id ? 'Quest saved.' : 'Quest added to the journal.', { view: draft.target.view, record: saved, focus: [focusKey(draft.target.view, saved.id, 'edit'), titleKey(draft.target.view, saved.id)] });
    } else if (action === 'progress') {
      const record = findRecord(api, el, true), value = whole(el.dataset.value);
      if (value === null) throw new TypeError('This progress value is not a whole number.');
      const next = withQuestProgress(record, el.dataset.objectiveId, value);
      holdOrder(api, view); replaceRecord(api, next);
      finish(api, next.status === 'ready' && record.status !== 'ready' ? 'Objectives met. The quest is ready to report.' : 'Progress updated.', { close: false, focus: objectiveKeys(view, record, el.dataset.objectiveId) });
    } else if (action === 'progress-edit') {
      const record = findRecord(api, el, true), objective = record.objectives.find(item => item.id === el.dataset.objectiveId);
      if (!objective || !isOngoing(record)) throw new TypeError('Accept or reopen this quest before changing its progress.');
      openProgressEditor(api, record, objective, view);
    } else if (action === 'progress-save') {
      const { form, draft } = checkedDraft(api, el, 'progress');
      const record = getQuests(api.state).find(item => item.id === draft.target.id);
      if (!record || stamp(record) !== draft.target.stamp) throw new TypeError('This quest changed. Open the latest view before updating it.');
      const objective = record.objectives.find(item => item.id === draft.target.objectiveId);
      if (!objective) throw new TypeError('That objective is no longer available.');
      const value = whole(read(form, 'progressValue'));
      if (value === null || value < 0 || value > objective.target) throw fieldError(`Enter a whole number from 0 to ${number(objective.target)}.`, 'progressValue');
      const next = withQuestProgress(record, objective.id, value);
      holdOrder(api, draft.target.view); replaceRecord(api, next);
      finish(api, next.status === 'ready' && record.status !== 'ready' ? 'Objectives met. The quest is ready to report.' : 'Progress updated.', { focus: objectiveKeys(draft.target.view, record, objective.id) });
    } else if (action === 'reply-undo') {
      const record = findRecord(api, el, true), objectiveId = el.dataset.objectiveId;
      holdOrder(api, view);
      const result = withdrawReport(api.state, { sourceId: el.dataset.source, field: el.dataset.field });
      if (result === null) throw new TypeError('This reply progress was already withdrawn.');
      const objective = getQuests(api.state).find(item => item.id === record.id)?.objectives.find(item => item.id === objectiveId);
      finish(api, result === 'reverted' && objective ? `Reply progress undone. ${objective.text} is back to ${number(objective.current)} / ${number(objective.target)}.` : 'Approval withdrawn. The objective changed since, so its progress was kept.', { close: false, focus: objectiveKeys(view, record, objectiveId) });
    } else if (action === 'track') {
      const record = findRecord(api, el, true);
      if (!isOngoing(record)) throw new TypeError('Only a quest in progress can be tracked.');
      const was = api.state.values['questState.tracked'] === record.id;
      api.state.values['questState.tracked'] = was ? '' : record.id;
      finish(api, was ? 'Quest unpinned from the reply panel.' : 'Quest pinned to the top of the reply panel.', { close: false });
    } else if (action === 'accept') {
      const record = findRecord(api, el, true);
      if (record.status !== 'offered') throw new TypeError('This quest is no longer an open offer.');
      const next = normalizeQuests([{ ...record, status: 'active' }], { strict: true })[0]; replaceRecord(api, next);
      finish(api, 'Quest accepted.', { view, record: next, focus: [titleKey(view, record.id)] });
    } else if (action === 'reopen') {
      const record = findRecord(api, el, true);
      if (!['completed', 'failed', 'abandoned'].includes(record.status)) throw new TypeError('This quest is already open.');
      const next = normalizeQuests([{ ...record, status: 'active' }], { strict: true })[0]; replaceRecord(api, next);
      finish(api, 'Quest reopened. Recorded progress and rewards were kept.', { view, record: next, focus: [titleKey(view, record.id)] });
    } else if (['remove', 'complete', 'reward-receive', 'fail', 'abandon'].includes(action)) {
      const record = findRecord(api, el);
      if (action === 'complete' && (record.status !== 'ready' || !questProgress(record).allMet)) throw new TypeError('Meet all objectives before marking the quest handed in.');
      if (action === 'reward-receive' && (record.status !== 'completed' || record.reward.mode !== 'specified' || record.reward.received)) throw new TypeError('Record a completed quest with an unreceived, specified reward first.');
      if ((action === 'fail' || action === 'abandon') && !isOngoing(record)) throw new TypeError('Only a quest in progress can be marked failed or abandoned.');
      // Remove from an edited editor keeps the edits, so Keep editing can return to them.
      let raw = null, baseline = null, lastField = null;
      if (action === 'remove' && el.closest?.('dialog')?.querySelector('[data-quest-form="editor"]') && api.guardDirty?.()) {
        const { form, draft } = checkedDraft(api, el, 'editor');
        raw = rawEditor(form, draft); baseline = api.guardBaseline?.() ?? null; lastField = api.lastEditedField?.() ?? null;
      }
      openConfirmation(api, record, view, action === 'reward-receive' ? 'reward' : action, { raw, baseline, lastField });
    } else if (action === 'remove-back') {
      const { draft } = checkedDraft(api, el, 'remove');
      if (!draft.target.raw) throw new TypeError('There are no unsaved edits to return to.');
      const { lastField } = draft.target;
      openEditor(api, { raw: draft.target.raw, view: draft.target.view, dirty: !draft.target.baseline, baseline: draft.target.baseline });
      focusInDialog(lastField?.name ? `${lastField.key ? `[data-guard-key="${selector(lastField.key)}"] ` : ''}[name="${selector(lastField.name)}"]` : '[name="title"]');
    } else if (['remove-confirm', 'complete-confirm', 'reward-receive-confirm', 'fail-confirm', 'abandon-confirm'].includes(action)) {
      const type = action === 'reward-receive-confirm' ? 'reward' : action.replace('-confirm', '');
      const { form, draft } = checkedDraft(api, el, type), records = getQuests(api.state), record = records.find(item => item.id === draft.target.id);
      const target = draft.target.view;
      if (!record) throw new TypeError('This quest is no longer in the journal.');
      if (type === 'remove') {
        const focus = neighbourFocus(api, record, target);
        writeRecords(api, records.filter(item => item.id !== record.id)); clearTracked(api, record.id);
        finish(api, 'Quest removed.', { focus });
      } else if (type === 'complete') {
        if (record.status !== 'ready' || !questProgress(record).allMet) throw new TypeError('This quest is not ready to report.');
        const next = { ...record, status: 'completed' }; replaceRecord(api, next); clearTracked(api, record.id);
        finish(api, 'Quest marked completed. Reward receipt was kept separate.', { view: target, record: next, focus: [focusKey(target, record.id, 'reward-receive'), titleKey(target, record.id)] });
      } else if (type === 'reward') {
        if (record.status !== 'completed' || record.reward.mode !== 'specified' || record.reward.received) throw new TypeError('This reward cannot be marked received from the current view.');
        const next = { ...record, reward: { ...record.reward, received: true } }; replaceRecord(api, next);
        finish(api, 'Reward receipt recorded in the journal.', { view: target, record: next, focus: [titleKey(target, record.id)] });
      } else {
        if (!isOngoing(record)) throw new TypeError('Only a quest in progress can be marked failed or abandoned.');
        const reason = read(form, 'reason').replace(/\s+/g, ' ').slice(0, REASON_MAX);
        let notes = record.notes;
        if (reason) {
          const line = `${type === 'fail' ? 'Failed' : 'Abandoned'}: ${reason}`;
          notes = notes ? `${notes}\n${line}` : line;
          if (notes.length > QUEST_LIMITS.notes) {
            const room = QUEST_LIMITS.notes - notes.length + reason.length;
            throw fieldError(room > 0 ? `The quest notes are nearly full. Shorten the reason to ${number(room)} characters or fewer, or leave it empty.` : 'The quest notes are full. Leave the reason empty, or shorten the notes in Edit first.', 'reason');
          }
        }
        const next = { ...record, status: type === 'fail' ? 'failed' : 'abandoned', notes }; replaceRecord(api, next); clearTracked(api, record.id);
        finish(api, type === 'fail' ? 'Quest marked failed and moved to History.' : 'Quest abandoned and moved to History.', { view: target, record: next, focus: [titleKey(target, record.id)] });
      }
    } else return false;
  } catch (error) {
    api.toast(error.message || 'This quest update could not be saved.', { error: true });
    markInvalid(error);
  }
  return true;
}

// The filter uses ordinary buttons with native keyboard activation.
export function handleQuestKeydown() { return false; }
