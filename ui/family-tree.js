import { changedPart } from './family-growth.js';
import { badge, card, esc, field, icon, touched } from './ui.js';
import { familySourceChoices, DEFAULT_FAMILY_TEMPLATE, FAMILY_LIMITS, FAMILY_SECTIONS, changedLabel, fieldsOf, isStoryChange, RELATION_TYPES, GROWTH_TYPES, normalizeFamilyBots, relationshipToUser, relationsFor, createFamilyBot, applyFamilyGrowth, updateFamilyGrowth, removeFamilyGrowth, familyLinkConflicts, checkNewFamilyLinks } from './family-model.js';
import { renderFamilyDiagram } from './family-diagram.js';
import { forget, remade } from './last-reply.js';
import { alsoOf, withAlso } from './story-names.js';
import { alsoField, alsoKept, keptName, openJoinConfirm, openJoinPicker } from './join-entries.js';
import { FAMILY_ABSORBED_MAX, familyHost, familyProjection, familyPrompt, familyTakeIn, familyTracking, joinMembers, UNSAID, relativeTie, removedPerson, removedTie, saysName, withRemoved, withoutRemoved } from './family-tracking.js';

// The page shows the stored families with this chat's story reports on top. A
// change of your own first takes those reports in, so nothing is lost or
// counted twice.
const getFamilyBots = state => familyProjection(state).bots, getActiveFamily = state => familyProjection(state).active;
const selection = new Map();
const zooms = new Map();
const portraitUploads = new Map();
const detailTabs = new Map();
const treeViews = new Map();
const openLogs = new Set();
let keyboardSelect = false;
let templateDraft = null;
const portraitKey = (botId, memberId) => JSON.stringify([botId, memberId]);
export function invalidateFamilyTransientState() {
  portraitUploads.clear(); selection.clear(); zooms.clear(); detailTabs.clear(); treeViews.clear(); openLogs.clear(); templateDraft = null;
}
const KIND_LABELS = { user: 'You', existing: 'Existing character', custom: 'Made in this story', pet: 'Pet' };
const PET_FIELDS = new Set(['age', 'species', 'appearance', 'personality', 'needs']);
const SHORT_FIELDS = new Set(['age', 'height', 'build', 'hair', 'eyes', 'occupation', 'species', 'scent', 'voice']);
const NEW_ROLES = [
  { id: 'none', label: 'Connect later' }, { id: 'child', label: 'Child' }, { id: 'daughter', label: 'Daughter' },
  { id: 'son', label: 'Son' }, { id: 'mother', label: 'Mother' }, { id: 'father', label: 'Father' },
  { id: 'parent', label: 'Parent' }, { id: 'sister', label: 'Sister' }, { id: 'brother', label: 'Brother' },
  { id: 'sibling', label: 'Sibling' }, { id: 'partner', label: 'Partner / spouse' },
  { id: 'guardian', label: 'Guardian' }, { id: 'ward', label: 'Ward' }, { id: 'adopted', label: 'Adopted child' },
  ...['Grandmother', 'Grandfather', 'Aunt', 'Uncle', 'Cousin', 'Niece', 'Nephew', 'Relative'].map(label => ({ id: label.toLowerCase(), label: label === 'Relative' ? 'Another relative' : label })),
];
const btn = (text, action, attrs = '', cls = 'btn btn-sm') => `<button type="button" class="${esc(cls)}" data-action="family:${esc(action)}" ${attrs}>${text}</button>`;
const input = (name, value = '', attrs = '') => `<input name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
const textarea = (name, value = '', placeholder = '', max = 800) => `<textarea name="${esc(name)}" rows="3" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
const select = (name, options, value = '') => `<span class="select-wrap"><select name="${esc(name)}">${options.map(item => `<option value="${esc(item.id)}" ${item.id === value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}</select>${icon('down')}</span>`;
const cancel = '<button type="button" class="btn" data-action="close-modal">Cancel</button>';
const data = (bot, person = null) => `data-bot-id="${esc(bot.id)}"${person ? ` data-id="${esc(person.id)}"` : ''}`;
const isProfile = member => member?.kind === 'custom' || member?.kind === 'pet';
const portraitSafe = value => typeof value === 'string' && value.length <= 90000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
const cameraIcon = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg>';
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0] || '').join('').toUpperCase();
const memberFields = (bot, member) => member.kind === 'pet' ? fieldsOf(bot).filter(item => PET_FIELDS.has(item.id)).map(item => item.id === 'appearance' ? { ...item, label: 'Appearance', hint: 'Coat, size, markings and other looks.' } : item) : fieldsOf(bot);
const unique = (prefix, list) => { const base = prefix + '_' + Date.now().toString(36); let id = base, n = 1; while (list.some(item => item.id === id)) id = base + '_' + n++; return id; };
const clone = value => structuredClone(value);
const read = (form, name) => String(form?.querySelector(`[name="${name}"]`)?.value || '').trim();
const formFor = (el, type) => el.closest('dialog')?.querySelector(`[data-family-form="${type}"]`);
// A change of your own makes a person or tie yours: the story no longer takes them back.
const ownMember = ({ story, ...member }) => member;
// Whom a member can be joined with: a pet with a pet, a person with a person.
const sameSort = (bot, member) => bot.members.filter(item => item.id !== member.id && (item.kind === 'pet') === (member.kind === 'pet'));
const personFor = (bot, id) => bot?.members.find(member => member.id === id);
function selectedMember(bot) {
  const remembered = personFor(bot, selection.get(bot.id));
  return remembered || bot.members.find(member => member.kind === 'custom') || personFor(bot, bot.rootId) || bot.members[0];
}
function avatar(member, cls = '') {
  return `<span class="ft-avatar ${esc(cls)} ${member.kind === 'pet' ? 'is-pet' : ''}" aria-hidden="true">${portraitSafe(member.portrait) ? `<img src="${esc(member.portrait)}" alt="">` : member.kind === 'pet' ? icon('cat') : esc(initials(member.name))}</span>`;
}
function requireBot(api, id = '') {
  const bot = getActiveFamily(api.state);
  if (!bot || id && bot.id !== id) { api.toast('That family is no longer open. Open it again to edit.', { error: true }); return null; }
  return bot;
}
function commitBot(api, id, next) {
  if (!requireBot(api, id)) return false;
  const taken = familyTakeIn(api.state), bots = taken['familyTree.bots'], normalized = normalizeFamilyBots(bots.map(bot => bot.id === id ? next : bot), { strict: true });
  checkNewFamilyLinks(bots.find(bot => bot.id === id), normalized.find(bot => bot.id === id));
  Object.assign(api.state.values, taken, { 'familyTree.bots': normalized });
  Object.assign(api.state.values, forget(api.state.values, 'familyTree'));
  return true;
}
function renderKeepingTreePosition(api, scale = 1) {
  const region = globalThis.document?.querySelector?.('.ft-workspace .fd-scroll-region[data-family-scroll]');
  if (region?.dataset.familyScroll) {
    const width = region.clientWidth || 0, height = region.clientHeight || 0;
    treeViews.set(region.dataset.familyScroll, { left: ((region.scrollLeft || 0) + width / 2) * scale - width / 2, top: ((region.scrollTop || 0) + height / 2) * scale - height / 2 });
  }
  api.render();
}
// On a phone few people fit beside each other: the tree is moved as little as it takes to show as many
// whole relatives as possible, with the person it is centred on among them. EDGE: the empty rim of a person.
const PHONE = 600, EDGE = 13, usualZoom = () => (globalThis.innerWidth || PHONE) < PHONE ? .9 : 1;
function showRelatives(region, node) {
  const box = region.getBoundingClientRect(), spotOf = el => { const { left, right, top, bottom } = el.getBoundingClientRect(); return { left: left - box.left + EDGE, right: right - box.left - EDGE, top, bottom }; };
  const own = spotOf(node), spots = [...region.querySelectorAll('.fd-node')].map(spotOf).filter(spot => spot.bottom > box.top && spot.top < box.bottom);
  const seen = by => own.left >= by && own.right <= by + box.width ? spots.filter(spot => spot.left >= by - 1 && spot.right <= by + box.width + 1).length : 0;
  const best = [0, ...spots.flatMap(spot => [spot.left, spot.right - box.width])].reduce((a, b) => seen(b) > seen(a) || (seen(b) === seen(a) && Math.abs(b) < Math.abs(a)) ? b : a);
  region.scrollLeft += best;
}
// Called after every render. The tree keeps the place it was scrolled to, and
// a family opened for the first time is centred on You (or the person chosen).
export function mountFamilyTree(root = globalThis.document) {
  const region = root?.querySelector?.('.ft-workspace .fd-scroll-region[data-family-scroll]'), id = region?.dataset.familyScroll;
  if (!region || !id) return;
  const view = treeViews.get(id);
  if (view) { region.scrollLeft = view.left; region.scrollTop = view.top; }
  else {
    const node = (selection.has(id) && region.querySelector('.fd-node.is-selected')) || region.querySelector('.fd-node.is-root') || region.querySelector('.fd-node.is-selected');
    if (node && region.clientWidth) {
      const box = region.getBoundingClientRect(), spot = node.getBoundingClientRect();
      region.scrollLeft += spot.left + spot.width / 2 - (box.left + box.width / 2);
      region.scrollTop += spot.top + spot.height / 2 - (box.top + box.height / 2);
      if (region.clientWidth < PHONE) showRelatives(region, node);
    }
  }
  region.addEventListener('scroll', () => treeViews.set(id, { left: region.scrollLeft, top: region.scrollTop }), { passive: true });
}
// On narrower screens the details sit under the tree. A click brings them into view.
function revealDetails() {
  const doc = globalThis.document, panel = doc?.querySelector?.('.ft-member-panel'), canvas = doc?.querySelector?.('.ft-canvas-panel');
  if (!panel?.getBoundingClientRect || !canvas) return;
  if (panel.getBoundingClientRect().top < canvas.getBoundingClientRect().bottom - 1) return;
  const header = (panel.querySelector('.ft-member-header') || panel).getBoundingClientRect();
  if (header.top >= 0 && header.bottom <= (globalThis.innerHeight || 0)) return;
  panel.scrollIntoView({ block: 'start', behavior: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function finish(api, message, close = true) {
  if (close) api.closeModal();
  api.changed(); api.render(); if (message) api.toast(message);
}
const fieldControl = (definition, value, attrs = '') => SHORT_FIELDS.has(definition.id)
  ? input('profile-' + definition.id, value, `maxlength="800" placeholder="${esc(definition.hint || '')}" ${attrs}`)
  : textarea('profile-' + definition.id, value, definition.hint || '').replace('<textarea ', `<textarea ${attrs} `);
const fieldEditor = (definition, value = '') => field(definition.label, fieldControl(definition, value));
// The card of somebody made in this story, section by section. Everything else is folded away under "More details".
function cardEditor(bot, source) {
  const value = id => source.profile[id] || '', part = (label, body, cls = '') => `<section class="ft-part ${cls}" aria-label="${esc(label)}"><h3>${esc(label)}</h3>${body}</section>`;
  const parts = FAMILY_SECTIONS.map(section => {
    if (section.id === 'passing') return source.id ? part('Death', passingEditor(source), 'is-wide') : '';
    if (section.id === 'alignment') {
      const others = bot.members.filter(item => item.kind !== 'pet' && item.id !== source.id).map(item => ({ id: item.id, label: item.id === bot.rootId ? `${item.name} (you)` : item.name }));
      return part(section.label, `<div class="form-grid">${field('Likes most', select('closest', [{ id: '', label: 'Nobody in particular' }, ...others], source.closest || ''))}${field('Why (optional)', input('closestWhy', source.closestWhy || '', 'maxlength="200" placeholder="She always listens to him."'))}</div>`, 'is-wide');
    }
    // One field alone needs no second name under the heading.
    return part(section.label, section.fields.length > 1 ? `<div class="form-grid">${section.fields.map(item => fieldEditor(item, value(item.id)).replace('class="field', SHORT_FIELDS.has(item.id) ? 'class="field' : 'class="field ft-field-wide')).join('')}</div>` : `<div class="field">${fieldControl(section.fields[0], value(section.fields[0].id), `aria-label="${esc(section.label)}"`)}</div>`, ['attire', 'age'].includes(section.id) ? '' : 'is-wide');
  });
  const filled = bot.template.filter(item => value(item.id)).length;
  return `<div class="ft-parts">${parts.join('')}</div>
    <details class="ft-more"><summary>More details${filled ? ` <span>${filled} filled in</span>` : ''}</summary><div class="form-grid ft-profile-editor">${bot.template.map(item => fieldEditor(item, value(item.id))).join('') || '<p>Add fields of your own through Template.</p>'}</div></details>`;
}
// When, how and with what words somebody died. Shown once they are marked as dead.
const passingEditor = source => `<div class="ft-passing"><label class="ft-check"><input type="checkbox" name="deceased" ${source.deceased ? 'checked' : ''}><span>Has died</span></label><div class="form-grid ft-passing-more">${field('Date and time of death', input('deceasedAt', source.deceasedAt || '', 'maxlength="120" placeholder="12 Frostmoon, late evening"'))}${field('How (optional)', input('deceasedNote', source.deceasedNote || '', 'maxlength="200"'))}${source.kind === 'custom' ? field('Last words', textarea('lastWords', source.lastWords || '', '', 300)).replace('class="field', 'class="field ft-field-wide') : ''}</div></div>`;
const DETAIL_TABS = [{ id: 'profile', label: 'Profile' }, { id: 'connections', label: 'Connections' }, { id: 'growth', label: 'Growth' }];
function availableDetailTabs(member) { return isProfile(member) ? DETAIL_TABS : DETAIL_TABS.filter(tab => tab.id === 'connections'); }
function activeDetailTab(bot, member) {
  const available = availableDetailTabs(member), remembered = detailTabs.get(portraitKey(bot.id, member.id));
  return available.some(tab => tab.id === remembered) ? remembered : available[0].id;
}
function renderRelations(bot, member) {
  const rows = relationsFor(bot, member.id).filter(item => personFor(bot, item.otherId));
  return `<section class="ft-relations-block"><div class="ft-section-heading"><h3>Family connections</h3>${btn(icon('link') + ' Edit', 'relations', data(bot), 'btn btn-sm btn-subtle')}</div>
    ${rows.length ? `<dl class="ft-relations">${rows.map(item => { const other = personFor(bot, item.otherId); return `<div><dt>${esc(item.label)}</dt><dd>${btn(avatar(other, 'ft-avatar-small') + `<span>${esc(other.name)}</span>`, 'select', `data-id="${esc(other.id)}"`, 'ft-person-link')}</dd></div>`; }).join('')}</dl>` : '<p class="ft-empty-copy">No connections yet. Add a relationship to place this person in the family.</p>'}
  </section>`;
}
function renderHistory(bot, member) {
  // What the story noted about a person stands in the log on their card.
  const mine = item => member.kind === 'pet' || !isStoryChange(item), entries = bot.history.filter(item => item.memberId === member.id && mine(item)).slice().reverse();
  const full = bot.history.length >= FAMILY_LIMITS.history && !bot.history.some(isStoryChange), limit = full ? ' disabled aria-describedby="ft-growth-limit"' : '';
  return `<section class="ft-growth-panel"><div class="ft-section-heading"><h3>Growing through the story</h3>${btn(icon('plus'), 'growth', data(bot, member) + ' aria-label="Record a meaningful change"' + limit, 'ft-square-button')}</div>
    <p class="ft-growth-intro">${member.kind === 'pet' ? 'Keep the milestones: age-ups, lasting changes, and meaningful development.' : 'The milestones you write yourself. What the story changes by itself stands under Background changes on the profile.'}</p>
    ${entries.length ? `<ol class="ft-timeline">${entries.map(entry => `<li><span class="ft-timeline-dot" aria-hidden="true"></span><div class="ft-timeline-heading"><strong>${esc(entry.storyDate || 'Story date not recorded')}</strong><span>${esc(GROWTH_TYPES.find(type => type.id === entry.type)?.label || entry.type)}</span></div><span class="ft-timeline-tools">${btn(icon('pen'), 'growth-edit', `${data(bot, member)} data-entry="${esc(entry.id)}" aria-label="Edit milestone: ${esc(entry.storyDate || 'Story date not recorded')}" title="Edit milestone"`, 'ft-square-button')}${btn(icon('close'), 'growth-remove', `${data(bot, member)} data-entry="${esc(entry.id)}" aria-label="Remove milestone: ${esc(entry.storyDate || 'Story date not recorded')}" title="Remove milestone"`, 'ft-square-button')}</span><p>${esc(entry.summary)}</p><dl>${entry.changes.map(change => `<div><dt>${esc(changedLabel(bot, change.fieldId))}</dt><dd><span class="ft-before">Before: ${esc(change.before || 'Not recorded')}</span><span class="ft-after">After: ${esc(change.after || 'Not recorded')}</span></dd></div>`).join('')}</dl></li>`).join('')}</ol>` : `<div class="ft-timeline-empty">${icon('clock')}<p>No milestones recorded yet.</p><span>A lasting change deserves a place here.</span></div>`}
    ${btn(icon('pen') + ' Record a change', 'growth', data(bot, member) + limit, 'btn btn-sm ft-growth-action')}${full ? `<p class="ft-limit-note" id="ft-growth-limit">${icon('info')}<span>This family has ${FAMILY_LIMITS.history} milestones, the most it can keep. Remove an older one to record another.</span></p>` : ''}
    <p class="ft-growth-policy">Routine outfit changes, meals, and passing moods stay out of the growth history.</p>
  </section>`;
}
// What the story changed about somebody in the background, newest first. Read only: the values themselves are on the card.
function renderLog(bot, member) {
  if (member.kind !== 'custom') return '';
  const entries = bot.history.filter(item => item.memberId === member.id && isStoryChange(item)).reverse(), key = portraitKey(bot.id, member.id), open = openLogs.has(key), id = `family-log-${bot.id}-${member.id}`;
  const moved = ({ before, after }) => { const [was, now] = changedPart(before, after); return !before ? `<ins>${esc(after)}</ins>` : after.startsWith(before) ? `<ins>+ ${esc(after.slice(before.length).replace(/^[;\s]+/, ''))}</ins>` : `<del>${esc(was)}</del> <span aria-hidden="true">→</span><span class="ft-sr-only"> is now </span> <ins>${esc(now || 'nothing')}</ins>`; };
  return `<section class="ft-log">${btn(`<span>Background changes</span><em>${entries.length}</em>${icon('down')}`, 'log', `${data(bot, member)} aria-expanded="${open}" aria-controls="${esc(id)}"`, 'ft-log-toggle')}
    <div class="ft-log-body" id="${esc(id)}" ${open ? '' : 'hidden'}>${entries.length ? `<ol>${entries.map((entry, n) => `<li${n && entry.storyDate === entries[n - 1].storyDate ? ' class="is-same-day">' : `><small>${esc(entry.storyDate || 'Story date not recorded')}</small>`}${entry.summary === UNSAID ? '' : `<p>${esc(entry.summary)}</p>`}${entry.changes.map(change => `<div><b>${esc(changedLabel(bot, change.fieldId))}</b> ${moved(change)}</div>`).join('')}</li>`).join('')}</ol>` : '<p class="ft-empty-copy">Nothing yet. The story notes growth, new marks, skills and the like here, and updates the card above by itself.</p>'}</div></section>`;
}
function renderProfile(bot, member) {
  const fields = memberFields(bot, member), known = fields.filter(item => member.profile[item.id]), open = (member.kind === 'pet' ? fields : FAMILY_SECTIONS.flatMap(section => section.fields)).filter(item => !member.profile[item.id]), log = renderLog(bot, member);
  const closest = member.closest && personFor(bot, member.closest), likes = closest ? `<div><dt>Likes most</dt><dd>${btn(avatar(closest, 'ft-avatar-small') + `<span>${esc(closest.id === bot.rootId ? `${closest.name} (you)` : closest.name)}</span>`, 'select', `data-id="${esc(closest.id)}"`, 'ft-person-link')}${member.closestWhy ? `<small class="ft-why">${esc(member.closestWhy)}</small>` : ''}</dd></div>` : '';
  const missing = open.length ? `<p class="ft-empty-copy ft-open-fields">Not recorded yet: ${esc(open.map((item, index) => { const label = item.label.split('/')[0].trim(); return index ? label.charAt(0).toLowerCase() + label.slice(1) : label; }).join(', '))}.</p>` : '';
  if (!known.length && !likes) return `<section class="ft-profile-section" aria-label="${member.kind === 'pet' ? 'Pet profile' : 'Character profile'}"><p class="ft-empty-copy">${fields.length ? 'Nothing is written down yet. Details join when the story gives them, or add them with Edit.' : 'Add fields to the template to build this profile.'}</p>${log}</section>`;
  return `<section class="ft-profile-section" aria-label="${member.kind === 'pet' ? 'Pet profile' : 'Character profile'}"><dl class="ft-profile-fields">${known.map(definition => `<div class="${SHORT_FIELDS.has(definition.id) ? 'ft-profile-short' : ''}"><dt>${esc(definition.label)}</dt><dd>${esc(member.profile[definition.id])}</dd></div>`).join('')}${likes}</dl>${missing}${log}</section>`;
}
function renderDetails(bot, member) {
  if (!member) return '';
  const full = isProfile(member), available = availableDetailTabs(member), active = activeDetailTab(bot, member);
  const prefix = `family-details-${bot.id}-${member.id}`;
  const pictureLabel = `${member.portrait ? 'Change' : 'Add'} picture for ${member.name}`;
  const pictureAttrs = `${data(bot, member)} aria-label="${esc(pictureLabel)}" aria-describedby="${esc(prefix)}-picture-help" title="${esc(pictureLabel)}"`;
  const existingNote = !full ? `<div class="ft-existing-note">${icon(member.kind === 'user' ? 'user' : 'book')}<p>${member.kind === 'user' ? 'Your character details stay in your own persona.' : 'This character’s profile stays in their card or lorebook. If the story made them up, choose that under Edit.'}</p></div>` : '';
  const contents = active === 'profile' ? renderProfile(bot, member) : active === 'growth' ? renderHistory(bot, member) : renderRelations(bot, member) + existingNote;
  return `<section class="ft-member-panel" aria-label="Selected family member">
    <header class="ft-member-header"><div class="ft-member-identity">${btn(avatar(member, 'ft-avatar-large') + `<span class="ft-portrait-camera" aria-hidden="true">${cameraIcon}</span>`, 'portrait-upload', pictureAttrs, 'ft-portrait-edit')}<div class="ft-member-heading"><span class="ft-eyebrow">${esc(KIND_LABELS[member.kind] || 'Family member')}</span><h2>${esc(member.name)}</h2>${member.also?.length ? `<small class="j-known">Also ${esc(member.also.join(', '))}</small>` : ''}${member.kind === 'user' ? '' : `<p>${esc(relationshipToUser(bot, member.id))}</p>`}${member.deceased ? `<p class="ft-passed"><strong>Deceased</strong>${[member.deceasedAt, member.deceasedNote].filter(Boolean).map(text => ` · ${esc(text)}`).join('')}</p>${member.lastWords ? `<blockquote class="ft-last-words"><small>Last words</small>“${esc(member.lastWords)}”</blockquote>` : ''}` : ''}</div></div><div class="ft-member-tools"><div class="ft-member-actions">${btn(cameraIcon + (member.portrait ? 'Change picture' : 'Add picture'), 'portrait-upload', pictureAttrs, 'btn btn-sm ft-picture-action')}${btn(icon('pen') + ' Edit', 'member-edit', data(bot, member), 'btn btn-sm btn-subtle')}${sameSort(bot, member).length ? btn('Join with…', 'member-join', data(bot, member), 'btn btn-sm btn-subtle') : ''}${member.portrait ? btn(icon('close'), 'portrait-remove', data(bot, member) + ` aria-label="Remove picture of ${esc(member.name)}" title="Remove picture"`, 'ft-square-button ft-remove-picture') : ''}</div><p class="ft-picture-hint" id="${esc(prefix)}-picture-help">PNG, JPEG or WebP · up to 6 MB</p></div></header>
    <div class="ft-detail-tabs" role="tablist" aria-label="${esc(member.name)} details">${available.map(tab => btn(esc(tab.label), 'detail-tab', `${data(bot, member)} data-panel="${tab.id}" role="tab" id="${esc(prefix)}-tab-${tab.id}" aria-controls="${esc(prefix)}-panel-${tab.id}" aria-selected="${active === tab.id}" tabindex="${active === tab.id ? '0' : '-1'}"`, 'ft-detail-tab')).join('')}</div>
    <div class="ft-member-content ${full ? 'has-profile' : 'is-existing'}">${available.map(tab => `<div class="ft-detail-pane" id="${esc(prefix)}-panel-${tab.id}" role="tabpanel" aria-labelledby="${esc(prefix)}-tab-${tab.id}" tabindex="0" ${active === tab.id ? '' : 'hidden'}>${active === tab.id ? contents : ''}</div>`).join('')}</div>
  </section>`;
}
export function renderFamilyTree(state) {
  if (state.nativeMode) return renderStoryPage(state);
  const note = `<p class="ft-preview-note">${icon('info')}<span>Local preview. In a chat, the story adds relatives, births, birthdays and losses by itself.</span></p>`;
  const footer = `<footer class="ft-workspace-footer">${note}</footer>`;
  const bot = getActiveFamily(state);
  if (!bot) return `<div class="ft-workspace"><section class="ft-disabled">${icon('tree')}<h2>A place for your family</h2><p>Create a family to begin.</p>${btn('Create a family', 'bot-new', '', 'btn btn-primary')}</section>${footer}</div>`;
  return renderWorkbench(state, bot, '', footer);
}
function renderWorkbench(state, bot, hint, footer) {
  // The tree calls you by your persona's name, unless you gave yourself another here.
  const user = familyHost(state).user, self = personFor(bot, bot.rootId);
  if (user && self?.name === 'You') bot = { ...bot, members: bot.members.map(item => item === self ? { ...item, name: user } : item) };
  const member = selectedMember(bot), zoom = zooms.get(bot.id) || usualZoom();
  const pets = bot.members.filter(item => item.kind === 'pet').length, membersFull = bot.members.length >= FAMILY_LIMITS.members;
  return `<div class="ft-workspace">
    <div class="ft-toolbar"><div class="ft-bot-scope"><span class="ft-bot-symbol">${icon('book')}</span><div><span>${state.nativeMode ? 'Family' : 'Bot family'}</span>${btn(esc(bot.name) + icon('down'), 'bot-picker', 'aria-label="Choose a family. Current family: ' + esc(bot.name) + '"', 'ft-bot-picker')}</div>${badge(state.nativeMode ? 'This chat' : 'Local preview')}</div><div class="ft-tree-actions">${btn(icon('link') + ' Connections', 'relations', data(bot), 'btn btn-sm btn-subtle')}${btn(icon('sliders') + ' Template', 'template', data(bot), 'btn btn-sm btn-subtle')}${btn(icon('plus') + ' Add member', 'add-menu', data(bot) + (membersFull ? ' disabled aria-describedby="ft-member-limit"' : ''), 'btn btn-sm btn-primary')}</div></div>${membersFull ? `<p class="ft-limit-note" id="ft-member-limit">${icon('info')}<span>This family has ${FAMILY_LIMITS.members} people and pets, the most it can hold. Remove someone to add another.</span></p>` : ''}
    ${hint}<div class="ft-workbench"><section class="ft-canvas-panel" aria-label="Family tree"><h2 class="ft-sr-only">Your family, connected</h2>
      <div class="ft-diagram-toolbar"><div class="ft-tree-count"><span>${bot.members.length - pets} ${bot.members.length - pets === 1 ? 'person' : 'people'}${pets ? ` <span aria-hidden="true">·</span> ${pets} ${pets === 1 ? 'pet' : 'pets'}` : ''}</span><span class="ft-selection-hint">Camera: add a picture</span></div><div class="ft-zoom" role="group" aria-label="Tree zoom">${btn(icon('minus'), 'zoom-out', 'aria-label="Zoom out" ' + (zoom <= .65 ? 'disabled' : ''), 'ft-square-button')}${btn(Math.round(zoom * 100) + '%', 'zoom-reset', 'aria-label="Reset tree zoom to 100 percent"', 'ft-zoom-value')}${btn(icon('plus'), 'zoom-in', 'aria-label="Zoom in" ' + (zoom >= 1.5 ? 'disabled' : ''), 'ft-square-button')}</div></div>
      ${renderFamilyDiagram(bot, { selectedId: member?.id || '', zoom, idPrefix: 'family-' + bot.id })}
    </section>${renderDetails(bot, member)}</div>
    ${footer}
  </div>`;
}
// In a chat: what the story does with the family, and the switch for it.
const status = text => `<p class="ft-status">${icon('info')}<span>${text}</span></p>`;
const SKIPPED = { unclear: name => `it was not clear who ${name} is`, unknown: name => `${name} is not in this family`, outside: name => `${name} belongs to nobody in this family`, conflict: name => `${name} already have another family link`, full: name => `the tree is full, so ${name} could not be added` };
function storyStatus(state, view) {
  if (!state.host) return status('In a chat, each story reply receives your family. This page is a local preview.');
  if (state.host.releaseStatus?.state === 'not-selected') return status('Family Tree is on, but Radiance Within does not run with the preset selected in SillyTavern, so story replies do not receive it yet.');
  const lines = [familyTracking(state.values) ? `Story replies receive your family and may add to it${view.lastUpdate != null ? `: the last change was in reply ${view.lastUpdate}` : ''}.` : 'Story replies receive your family, and only you change it.'];
  const last = view.skipped.at(-1);
  // Said while it is news: not once a later reply changed something else.
  if (last && SKIPPED[last.what] && last.at > (view.lastUpdate ?? 0)) lines.push(`One line of reply ${last.at} was left out: ${SKIPPED[last.what](last.name)}.`);
  return status(esc(lines.join(' ')));
}
function renderStoryPage(state) {
  const view = familyProjection(state), bot = view.active, told = state.values['familyTree.tracking'] !== false;
  const tracked = `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Let the story keep your family</span><p>Relatives, marriages, births, adoptions, pets, birthdays and losses are added when a reply establishes them. A secret stays in the notebook until it comes out.</p></div><button type="button" class="switch ${told ? 'on' : ''}" role="switch" aria-checked="${told}" aria-label="Let the story keep your family" data-action="family:tracking"><span></span></button></div>`;
  const settings = card('Story tracking', '', tracked + storyStatus(state, view) + `<div class="s-card-actions">${btn(`${icon('eye')} See what the AI receives`, 'prompt', '', 'btn secondary')}</div>`, 'ft-story-card');
  const hint = bot.members.length > 1 ? '' : `<p class="ft-limit-note ft-start-hint">${icon('spark')}<span>${told ? 'Relatives, a partner and pets join the tree when the story names them. You can also add someone yourself.' : 'Only you are here so far. Add someone, or let the story keep your family below.'}</span></p>`;
  return renderWorkbench(state, bot, hint, settings);
}
function openBotPicker(api) {
  const bots = getFamilyBots(api.state), active = getActiveFamily(api.state);
  api.modal({ title: api.state.nativeMode ? 'Choose a family' : 'Choose a bot family', body: `<p>${api.state.nativeMode ? 'Each family in this chat keeps its own members, and the story adds to the open one.' : 'Each local bot preview has its own family.'} Changing the selection keeps the others intact.</p>${bots.length >= FAMILY_LIMITS.bots ? `<p class="ft-limit-note" id="ft-bot-limit">${icon('info')}<span>You have ${FAMILY_LIMITS.bots} families, the most Radiance can keep. Remove one to add another.</span></p>` : ''}<div class="ft-bot-list">${bots.map(bot => btn(`<span class="ft-bot-icon">${icon('book')}</span><span><strong>${esc(bot.name)}</strong><small>${bot.members.length} members · ${bot.history.length} milestones</small></span>${active?.id === bot.id ? icon('check') : ''}`, 'bot-switch', `data-bot-id="${esc(bot.id)}" aria-pressed="${active?.id === bot.id}"`, `ft-bot-option ${active?.id === bot.id ? 'is-current' : ''}`)).join('')}</div>`, footer: `${btn(icon('plus') + ' Add a family', 'bot-new', bots.length >= FAMILY_LIMITS.bots ? 'disabled aria-describedby="ft-bot-limit"' : '', 'btn ft-modal-secondary')}${active ? btn('Edit current family', 'bot-edit', data(active), 'btn btn-subtle') : ''}<button class="btn btn-primary" data-action="close-modal">Done</button>` });
}
function openBotEditor(api, bot = null) {
  api.modal({ title: bot ? 'Edit family' : 'Create a family', body: `<div class="ft-editor" data-family-form="bot" data-bot-id="${esc(bot?.id || '')}" data-guard-changes>${field('Family name', input('name', bot?.name || '', 'maxlength="80" placeholder="e.g. Rowan — Autumn House"'))}${field('Card reference (optional)', input('cardRef', bot?.cardRef || '', 'maxlength="160" placeholder="The bot or card this family belongs to"'), api.state.nativeMode ? 'Optional. A note about the card this family belongs to.' : 'This is a local reference until the extension connects to the active bot.')}</div>`, footer: (bot ? btn('Remove family', 'bot-remove', data(bot), 'btn btn-danger ft-modal-secondary') : '') + cancel + btn('Save family', 'bot-save', '', 'btn btn-primary') });
}
function openAddMenu(api, bot) {
  const option = (kind, symbol, title, description) => btn(`<span>${icon(symbol)}</span><div><strong>${title}</strong><small>${description}</small></div>`, 'member-new', `${data(bot)} data-kind="${kind}"`, 'ft-add-option');
  api.modal({ title: 'Add to the family', body: `<div class="ft-add-options">${option('custom', 'spark', 'Create an original family member', 'For a new child or relative with no existing character card. They get a card of their own.') }${option('existing', 'book', 'Add an existing character', 'Already in the bot or lorebook? Keep only their name, picture, and family connections here.') }${option('pet', 'cat', 'Add a pet', 'Place a pet beside the family tree and connect them with their caretaker.') }</div>`, footer: cancel });
}
const sourceDecisions = new WeakMap();
function resolveNewMember(api, bot, form, title) {
  const result = familySourceChoices(api.state.host?.lookupFamilyCards?.(title), bot, title);
  if (result.complete && !result.matches.length) return '';
  const stamp = JSON.stringify([bot.id, title, result]);
  const selected = read(form, 'sourceChoice');
  if (sourceDecisions.get(form) === stamp && selected) {
    if (selected === 'distinct') return '';
    const match = result.matches.find(item => item.ref === selected);
    if (!match) throw new TypeError('Review the matching sources again.');
    if (selected.startsWith('member:') || bot.members.some(person => person.sourceKey === selected || person.kind === 'existing' && person.sourceRef === selected)) throw new TypeError('This person is already tracked here. Add a connection to their existing family member.');
    return selected;
  }
  const slot = form.querySelector('[data-family-source-choice]');
  if (!slot) throw new TypeError('Reopen the member editor to resolve this identity.');
  slot.innerHTML = field('Resolve this identity', select('sourceChoice', [{id:'',label:'Choose a source or confirm a distinct person'},
    ...result.matches.map(item => ({id:item.ref,label:item.label})), {id:'distinct',label:'I confirm this is a distinct person'}], ''),
    (result.complete ? '' : 'The host card list is incomplete. ') + 'Linking a source uses its existing character and omits the draft profile. A matching title or keyword can refer to a different person.');
  sourceDecisions.set(form, stamp);
  slot.querySelector('select')?.focus();
  throw new TypeError('Resolve the character identity before adding this member.');
}
function openMemberEditor(api, bot, member = null, kind = 'custom') {
  const source = member || { id: '', name: '', kind, sourceRef: '', portrait: '', profile: {} };
  const full = isProfile(source), humans = bot.members.filter(item => item.kind !== 'pet');
  const current = selectedMember(bot), anchor = current?.kind !== 'pet' ? current?.id : bot.rootId;
  const fields = full ? memberFields(bot, source) : [];
  api.modal({ title: member ? `Edit ${member.name}` : kind === 'existing' ? 'Add an existing character' : kind === 'pet' ? 'Add a pet' : 'Create a family member', size: full ? 'wide' : '', body: `<div class="ft-editor" data-family-form="member" data-guard-changes data-bot-id="${esc(bot.id)}" data-id="${esc(source.id)}" data-kind="${esc(source.kind)}">
    ${api.state.nativeMode && !member && ['custom','existing'].includes(source.kind) ? '<div data-family-source-choice></div>' : ''}<div class="ft-editor-intro">${member && ['custom', 'existing'].includes(source.kind) && !source.sourceKey ? field('Where they come from', select('origin', [{ id: 'custom', label: 'Made in this story' }, { id: 'existing', label: 'From a card or the lorebook' }], source.kind), source.kind === 'existing' ? 'Someone made in this story has a card of their own, which the story keeps up to date.' : 'Someone from a card or the lorebook keeps only a name and their ties here.') : `${badge(KIND_LABELS[source.kind])}<span>${source.kind === 'existing' ? 'No custom profile is created for existing characters.' : source.kind === 'pet' ? 'A pet with their own small place in the family.' : source.kind === 'user' ? 'Your identity anchors this family tree.' : 'A card of their own. The story keeps it up to date.'}</span>`}</div>
    <div class="form-grid">${field('Name', input('name', source.name, 'maxlength="100" placeholder="Their name"'))}${source.kind === 'existing' ? field('Card or lorebook reference (optional)', input('sourceRef', source.sourceRef, source.sourceKey ? 'readonly' : 'maxlength="300" placeholder="Existing entry name"')) : ''}</div>
    ${!member ? `<div class="ft-connect-fields"><h3>Place them in the family</h3><div class="form-grid">${field(source.kind === 'pet' ? 'Their caretaker' : 'Related to', select('anchor', humans.map(item => ({ id: item.id, label: item.name })), anchor || bot.rootId))}${source.kind !== 'pet' ? field('They are this person’s…', select('role', NEW_ROLES, source.kind === 'custom' ? 'child' : 'none')) : ''}${source.kind === 'custom' ? field('Second parent (optional)', select('secondParent', [{ id: '', label: 'No second parent selected' }, ...humans.map(item => ({ id: item.id, label: item.name }))], ''), 'Used when the new member is a child, son, daughter, or adopted child.') : ''}</div></div>` : ''}
    ${full ? `<div class="ft-profile-editor-heading"><div><h3>${source.kind === 'pet' ? 'Pet details' : 'Character details'}</h3><p>Fill in what is established in your story. Unknown details can stay blank.</p></div>${source.kind === 'custom' && !api.state.nativeMode ? `<div class="ft-profile-example-actions">${btn('Child example', 'member-example', 'data-life-stage="child"', 'btn btn-sm btn-subtle')}${btn('Infant example', 'member-example', 'data-life-stage="infant"', 'btn btn-sm btn-subtle')}</div>` : ''}</div>${source.kind === 'custom' ? cardEditor(bot, source) : `<div class="form-grid ft-profile-editor">${fields.map(definition => fieldEditor(definition, source.profile[definition.id] || '')).join('')}</div>`}` : ''}
    ${member ? alsoField(member) : ''}${member && ['existing', 'pet'].includes(source.kind) ? passingEditor(source) : ''}
  </div>`, footer: `${member && source.kind !== 'user' ? btn('Remove member', 'member-remove', data(bot, member), 'btn btn-danger ft-modal-secondary') : ''}${cancel}${btn(member ? 'Save member' : 'Add member', 'member-save', '', 'btn btn-primary')}` });
}
function exampleProfile(form, bot, stage = 'child') {
  const young = stage === 'infant';
  const examples = {
    age: young ? '1 year' : '6 years',
    species: 'Human',
    hair: young ? 'Soft dark curls' : 'Wavy, chestnut',
    eyes: young ? 'Warm brown' : 'Bright brown',
    appearance: young ? 'Round cheeks. Expressions change quickly while exploring.' : 'A dusting of freckles. Quick, curious expressions.',
    build: young ? 'Sturdy for a one-year-old' : 'Slight and quick',
    height: young ? '75 cm' : '114 cm',
    scent: 'Fresh linen with a faint scent of mild soap.',
    clothing: young ? 'Soft cotton layers and warm knitted socks, comfortable for crawling and play.' : 'A moss-green knitted cardigan, sturdy trousers, and comfortable boots for outdoor play.',
    personality: young ? 'Emerging temperament: curious, soothed by familiar voices, and delighted by gentle games. Preferences are still developing.' : 'Curious, considerate, and quietly determined. Loves asking why, notices when someone is left out, and takes time to trust new people.',
    voice: young ? 'Babbling and simple sounds, with a growing response to familiar words.' : 'Clear, lively speech; speaks softly when unsure and quickly when excited.',
    interests: young ? 'Soft textures, picture books, stacking blocks, and familiar songs.' : 'Pressed leaves, bedtime stories, drawing tiny maps, and helping in the garden.',
    skills: young ? 'Early coordination and communication are developing at their own pace.' : 'Recognizes common garden plants, remembers story details, and is learning to read.',
    background: 'Growing up with this family. Add the established details from your story.',
    needs: young ? 'Close supervision, comfort, rest, and patient age-appropriate care.' : 'Reassurance during change, regular rest, and room to ask questions and learn.',
  };
  for (const definition of fieldsOf(bot)) { const control = form.querySelector(`[name="profile-${definition.id}"]`); if (control && Object.hasOwn(examples, definition.id)) control.value = examples[definition.id]; }
}
function newMemberRelations(bot, member, form) {
  const anchor = read(form, 'anchor'), role = member.kind === 'pet' ? 'pet' : read(form, 'role');
  if (!anchor || role === 'none') return [];
  if (!personFor(bot, anchor) || personFor(bot, anchor).kind === 'pet') throw new TypeError('Choose a person in this family to connect them to.');
  let type = 'parent', from = anchor, to = member.id, fromLabel = 'Parent', toLabel = 'Child';
  if (role === 'pet') { type = 'pet'; fromLabel = 'Caretaker'; toLabel = 'Pet'; }
  else if (['father', 'mother', 'parent'].includes(role)) { from = member.id; to = anchor; fromLabel = role[0].toUpperCase() + role.slice(1); }
  else if (['sister', 'brother', 'sibling'].includes(role)) { type = 'sibling'; from = member.id; to = anchor; fromLabel = role[0].toUpperCase() + role.slice(1); toLabel = 'Sibling'; }
  else if (role === 'partner') { type = 'partner'; fromLabel = 'Partner'; toLabel = 'Partner'; }
  else if (role === 'guardian') { type = 'guardian'; from = member.id; to = anchor; fromLabel = 'Guardian'; toLabel = 'Ward'; }
  else if (role === 'ward') { type = 'guardian'; fromLabel = 'Guardian'; toLabel = 'Ward'; }
  else if (role === 'adopted') { fromLabel = 'Adoptive parent'; toLabel = 'Adopted child'; }
  else if (['child', 'son', 'daughter'].includes(role)) toLabel = role[0].toUpperCase() + role.slice(1);
  else if (relativeTie(role)) { const tie = relativeTie(role); type = 'kin'; from = member.id; to = anchor; fromLabel = tie.mine; toLabel = tie.theirs; }
  else throw new TypeError('Choose a supported family relationship.');
  const edge = { id: unique('relation', bot.relations), from, to, type, fromLabel, toLabel };
  const extra = read(form, 'secondParent');
  if (member.kind === 'custom' && ['child', 'son', 'daughter', 'adopted'].includes(role) && extra) {
    if (extra === anchor || !personFor(bot, extra) || personFor(bot, extra).kind === 'pet') throw new TypeError('Choose a different person for the second parent.');
    return [edge, { ...edge, id: unique('relation', [...bot.relations, edge]), from: extra }];
  }
  return [edge];
}
function openRelations(api, bot) {
  const rows = bot.relations.map(relation => ({ ...relation, first: personFor(bot, relation.from), second: personFor(bot, relation.to) })).filter(row => row.first && row.second);
  api.modal({ title: 'Family connections', size: 'wide', body: `<p>Each connection states who someone is to another person. Parent and guardian links form the branches; partners and siblings stay beside one another.</p>${bot.relations.length >= FAMILY_LIMITS.relations ? `<p class="ft-limit-note" id="ft-relation-limit">${icon('info')}<span>This family has ${FAMILY_LIMITS.relations} connections, the most it can hold. Remove one to add another.</span></p>` : ''}${familyLinkConflicts(bot).map(entry => `<p class="ft-limit-note">${icon('alert')}<span>${esc(entry.names[0])} and ${esc(entry.names[1])} have more than one family link (${esc(entry.links.join(' and '))}). Two people keep one family link, so remove the one that doesn’t fit.</span></p>`).join('')}<div class="ft-connection-list">${rows.map(row => `<div>${avatar(row.first, 'ft-avatar-small')}<span><strong>${esc(row.first.name)}</strong><small>${esc(row.fromLabel)} of <b>${esc(row.second.name)}</b></small></span>${btn('Edit', 'relation-edit', `${data(bot)} data-id="${esc(row.id)}"`)}${btn(icon('close'), 'relation-remove', `${data(bot)} data-id="${esc(row.id)}" aria-label="Remove connection between ${esc(row.first.name)} and ${esc(row.second.name)}"`, 'ft-square-button')}</div>`).join('') || '<p class="ft-empty-copy">No relationships yet. Add a connection to start the branches.</p>'}</div>`, footer: `${btn(icon('plus') + ' Add connection', 'relation-new', data(bot) + (bot.relations.length >= FAMILY_LIMITS.relations ? ' disabled aria-describedby="ft-relation-limit"' : ''), 'btn ft-modal-secondary')}<button class="btn btn-primary" data-action="close-modal">Done</button>` });
}
function relationDraft(form) { return { id: form.dataset.id || '', type: form.dataset.type || 'parent', from: read(form, 'from'), to: read(form, 'to'), fromLabel: read(form, 'fromLabel'), toLabel: read(form, 'toLabel') }; }
function openRelationEditor(api, bot, relation = null) {
  const humans = bot.members.filter(item => item.kind !== 'pet'), pets = bot.members.filter(item => item.kind === 'pet');
  const type = relation?.type || 'parent', defaults = RELATION_TYPES.find(item => item.id === type) || RELATION_TYPES[0];
  const fromOptions = humans.map(item => ({ id: item.id, label: item.name }));
  const toOptions = (type === 'pet' ? pets : humans).map(item => ({ id: item.id, label: item.name }));
  const selected = selectedMember(bot)?.id;
  const source = relation || { id: '', type, from: bot.rootId, to: selected !== bot.rootId ? selected : toOptions.find(item => item.id !== bot.rootId)?.id || '', fromLabel: defaults.fromLabel, toLabel: defaults.toLabel };
  const names = type === 'parent' ? ['Parent', 'Child'] : type === 'guardian' ? ['Guardian', 'Ward'] : type === 'pet' ? ['Caretaker', 'Pet'] : ['First person', 'Second person'];
  api.modal({ title: relation?.id ? 'Edit connection' : 'Add a family connection', body: `<div class="ft-editor" data-family-form="relation" data-guard-changes data-guard-state="${esc(type)}" data-bot-id="${esc(bot.id)}" data-id="${esc(source.id)}" data-type="${esc(type)}"><div class="ft-relation-types" role="group" aria-label="Relationship type">${RELATION_TYPES.map(item => btn(esc(item.label), 'relation-type', `data-type="${esc(item.id)}" aria-pressed="${type === item.id}"`, `ft-type-choice ${type === item.id ? 'selected' : ''}`)).join('')}</div><div class="form-grid">${field(names[0], select('from', fromOptions, fromOptions.some(item => item.id === source.from) ? source.from : bot.rootId))}${field(names[1], select('to', toOptions, toOptions.some(item => item.id === source.to) ? source.to : toOptions.find(item => item.id !== source.from)?.id || ''))}${field(names[0] + '’s role', input('fromLabel', source.fromLabel || defaults.fromLabel, 'maxlength="60"'))}${field(names[1] + '’s role', input('toLabel', source.toLabel || defaults.toLabel, 'maxlength="60"'))}</div><p class="ft-editor-help">Use the role that fits: Mother, Father, Son, Daughter, Sister, Brother, Adoptive parent, Partner, or your own wording.</p>${type === 'pet' && !pets.length ? '<p class="ft-editor-help">Add a pet first, then connect them with their person.</p>' : ''}</div>`, footer: cancel + btn('Save connection', 'relation-save', type === 'pet' && !pets.length ? 'disabled' : '', 'btn btn-primary') });
}
function openTemplate(api, bot, draft = null) {
  templateDraft = draft || { botId: bot.id, fields: clone(bot.template) };
  api.modal({ title: 'Original character template', size: 'wide', body: `<div class="ft-editor" data-family-form="template" data-guard-changes data-bot-id="${esc(bot.id)}"><p class="ft-editor-help">Shape the fields under “More details” on the card of somebody made in this story. The sections above them, such as Appearance and Biography, are on every card.</p><div class="ft-template-list">${templateDraft.fields.map((definition, index) => `<div class="ft-template-row" data-template-id="${esc(definition.id)}" data-guard-key="${esc(definition.id)}"><div class="ft-template-row-fields">${field('Field name', input('label', definition.label, 'maxlength="60"'))}${field('Guidance for this field', input('hint', definition.hint || '', 'maxlength="300" placeholder="What should this detail describe?"'))}</div><div class="ft-template-row-actions">${btn(icon('chevron-up'), 'template-up', `data-id="${esc(definition.id)}" aria-label="Move ${esc(definition.label)} earlier" ${index ? '' : 'disabled'}`, 'ft-square-button')}${btn(icon('chevron-down'), 'template-down', `data-id="${esc(definition.id)}" aria-label="Move ${esc(definition.label)} later" ${index === templateDraft.fields.length - 1 ? 'disabled' : ''}`, 'ft-square-button')}${btn(icon('close'), 'template-remove', `data-id="${esc(definition.id)}" aria-label="Remove ${esc(definition.label)} field"`, 'ft-square-button')}</div></div>`).join('') || '<p class="ft-empty-copy">No fields here. Add one or restore the standard fields.</p>'}</div><div class="ft-template-tools">${btn(icon('plus') + ' Add field', 'template-add', templateDraft.fields.length >= FAMILY_LIMITS.template ? 'disabled aria-describedby="ft-template-limit"' : '')}${templateDraft.fields.length >= FAMILY_LIMITS.template ? `<span class="ft-limit-note" id="ft-template-limit">${FAMILY_LIMITS.template} fields is the most a template can hold.</span>` : ''}${btn('Restore standard fields', 'template-reset', '', 'btn btn-sm btn-subtle')}</div><p class="ft-editor-help">Removing a field hides it from the profile; values already recorded for it are kept. Template changes stay with this family.</p></div>`, footer: cancel + btn('Save template', 'template-save', '', 'btn btn-primary') });
}
function readTemplate(form) {
  return { botId: form.dataset.botId, fields: [...form.querySelectorAll('[data-template-id]')].map(row => ({ id: row.dataset.templateId, label: read(row, 'label'), hint: read(row, 'hint') })) };
}
function openGrowth(api, bot, member) {
  if (!isProfile(member)) return;
  api.modal({ title: `Record growth · ${member.name}`, size: 'wide', body: `<div class="ft-editor" data-family-form="growth" data-guard-changes data-bot-id="${esc(bot.id)}" data-id="${esc(member.id)}"><p class="ft-editor-help">Record an age-up, a lasting change, or a milestone. Routine clothing changes, meals, and momentary moods do not need an entry.</p><div class="form-grid">${field('Kind of meaningful change', select('type', GROWTH_TYPES, 'age'))}${field('When in the story', input('storyDate', '', 'maxlength="100" required placeholder="e.g. Sixth birthday · Early spring"'))}</div>${field('What changed, and why does it matter?', textarea('summary', '', 'A short explanation of the lasting change.', 800))}<div class="ft-profile-editor-heading"><div><h3>Update the affected details</h3><p>Leave the rest as they are. Only changed fields enter the history.</p></div></div><div class="form-grid ft-profile-editor">${memberFields(bot, member).map(definition => fieldEditor(definition, member.profile[definition.id] || '')).join('')}</div></div>`, footer: cancel + btn('Record meaningful change', 'growth-save', '', 'btn btn-primary') });
}
function openGrowthEntry(api, bot, member, entry) {
  api.modal({ title: `Edit milestone · ${member.name}`, body: `<div class="ft-editor" data-family-form="growth-entry" data-guard-changes data-bot-id="${esc(bot.id)}" data-id="${esc(member.id)}" data-entry="${esc(entry.id)}"><p class="ft-editor-help">Correct when this happened or how it is described. The recorded before and after details stay as they are.</p>${field('When in the story', input('storyDate', entry.storyDate || '', 'maxlength="100" required placeholder="e.g. Sixth birthday · Early spring"'))}${field('What changed, and why does it matter?', textarea('summary', entry.summary, 'A short explanation of the lasting change.', 1000))}</div>`, footer: cancel + btn('Save milestone', 'growth-entry-save', '', 'btn btn-primary') });
}
function openGrowthRemoval(api, bot, member, entry) {
  api.modal({ title: 'Remove this milestone?', body: `<p>Remove <strong>${esc(entry.storyDate || 'this milestone')}</strong> from ${esc(member.name)}’s growth history? Their current details stay as they are.</p>`, footer: cancel + btn('Remove milestone', 'growth-remove-confirm', `${data(bot, member)} data-entry="${esc(entry.id)}"`, 'btn btn-danger') });
}
function openBotRemoval(api, bot) {
  const people = bot.members.filter(item => !['pet', 'user'].includes(item.kind)).length, pets = bot.members.filter(item => item.kind === 'pet').length;
  const pictures = bot.members.filter(item => item.portrait).length, count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const parts = [count(people, 'person', 'people'), count(pets, 'pet', 'pets'), count(pictures, 'picture', 'pictures'), count(bot.history.length, 'milestone', 'milestones')];
  api.modal({ title: `Remove ${bot.name}’s family?`, body: `<p>This removes <strong>${esc(bot.name)}</strong> and everything in it: ${esc(parts.slice(0, -1).join(', '))} and ${esc(parts.at(-1))}. Your other families are not affected.</p><p>Export a copy first if you might want it back.</p>`, footer: cancel + btn('Remove family', 'bot-remove-confirm', data(bot), 'btn btn-danger') });
}
function openMemberRemoval(api, bot, member) {
  if (member.kind === 'user') return;
  api.modal({ title: `Remove ${member.name}?`, body: `<p>This removes them from <strong>${esc(bot.name)}</strong>, along with their family connections, picture, and local growth history. Your other families are not affected.</p>`, footer: cancel + btn('Remove member', 'member-remove-confirm', data(bot, member), 'btn btn-danger') });
}
function openRelationRemoval(api, bot, relation) {
  const first = personFor(bot, relation.from), second = personFor(bot, relation.to);
  api.modal({ title: 'Remove this connection?', body: `<p>Remove the <strong>${esc(relation.fromLabel)}</strong> connection between <strong>${esc(first?.name || 'this person')}</strong> and <strong>${esc(second?.name || 'this person')}</strong>? Both family members will remain.</p>`, footer: cancel + btn('Remove connection', 'relation-remove-confirm', `${data(bot)} data-id="${esc(relation.id)}"`, 'btn btn-danger') });
}
async function rasterPortrait(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new TypeError('Choose a PNG, JPEG, or WebP picture.');
  if (file.size > 6000000) throw new TypeError('Choose a picture of up to 6 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new TypeError('That picture could not be read. Try another image.')); image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 40000000) throw new TypeError('Choose a smaller picture for this portrait.');
    for (const [edge, quality] of [[320, .8], [240, .7], [160, .62]]) {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d'); if (!context) throw new TypeError('Picture resizing is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/webp', quality);
      if (portraitSafe(result)) return result;
    }
    throw new TypeError('This portrait is still too large. Try a simpler or smaller picture.');
  } finally { URL.revokeObjectURL(url); }
}
function choosePortrait(api, bot, member) {
  const botId = bot.id, memberId = member.id;
  const key = portraitKey(botId, memberId), token = Symbol('portrait-upload');
  portraitUploads.set(key, token);
  const picker = document.createElement('input'); picker.type = 'file'; picker.accept = 'image/png,image/jpeg,image/webp';
  picker.oncancel = () => { if (portraitUploads.get(key) === token) portraitUploads.delete(key); };
  picker.onchange = async () => {
    try {
      const file = picker.files?.[0]; if (!file) return;
      const portrait = await rasterPortrait(file);
      if (portraitUploads.get(key) !== token) return;
      const current = requireBot(api, botId);
      if (!current || !personFor(current, memberId)) return;
      const next = clone(current); next.members = next.members.map(item => item.id === memberId ? ownMember({ ...item, portrait }) : item);
      if (commitBot(api, botId, next)) finish(api, 'Picture added to this family member.', false);
    } catch (error) { if (portraitUploads.get(key) === token) api.toast(error.message || 'That picture could not be added.', { error: true }); }
    finally { if (portraitUploads.get(key) === token) portraitUploads.delete(key); }
  };
  picker.click();
}

export async function handleFamilyAction(name, el, api) {
  if (!name.startsWith('family:')) return false;
  const action = name.slice(7);
  try {
    if (action === 'bot-picker') { openBotPicker(api); return true; }
    if (action === 'tracking') {
      const v = api.state.values, on = v['familyTree.tracking'] !== false;
      // What the story already reported is kept when it stops reporting.
      if (on) Object.assign(v, familyTakeIn(api.state));
      v['familyTree.tracking'] = !on;
      // Replies written while the story could not report count for nothing.
      const missed = on ? [] : familyHost(api.state).replies.map(reply => reply.key);
      if (missed.length) v['familyTree.absorbed'] = [...new Set([...v['familyTree.absorbed'], ...missed])].slice(-FAMILY_ABSORBED_MAX);
      api.changed(); api.render(); api.toast(on ? 'Only you change your family now.' : 'The story keeps your family again.');
      return true;
    }
    if (action === 'prompt') {
      const v = api.state.values, host = familyHost(api.state), view = familyProjection(api.state), text = familyPrompt(view, { user: host.user, tracking: familyTracking(v), ...host.asks?.(view) });
      api.modal({ title: 'What the AI receives', size: 'wide', body: text ? `<pre class="s-notebook-prompt">${esc(text)}</pre>` : status('Your family tree is empty and the story does not add to it, so replies receive nothing.'), footer: '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>' });
      return true;
    }
    if (action === 'bot-new') { openBotEditor(api); return true; }
    if (action === 'bot-switch') {
      const bot = getFamilyBots(api.state).find(item => item.id === el.dataset.botId);
      if (bot) { Object.assign(api.state.values, familyTakeIn(api.state), { 'familyTree.activeBotId': bot.id }); finish(api, `Now viewing ${bot.name}’s family.`); }
      return true;
    }
    if (action === 'bot-save') {
      const form = formFor(el, 'bot'); if (!form) return true;
      const title = read(form, 'name'); if (!title) throw new TypeError('Give this family a name.');
      const id = form.dataset.botId;
      if (id && !requireBot(api, id)) return true;
      const taken = familyTakeIn(api.state), stored = taken['familyTree.bots'];
      // An untouched family of your own makes room for the one you name.
      const bots = id ? stored : stored.filter(item => item.id !== 'story' || item.members.length > 1 || api.state.values['familyTree.bots'].some(mine => mine.id === item.id));
      const next = id ? { ...bots.find(item => item.id === id), name: title, cardRef: read(form, 'cardRef') } : { ...createFamilyBot(title, unique('bot', bots)), cardRef: read(form, 'cardRef') };
      const saved = normalizeFamilyBots(id ? bots.map(bot => bot.id === id ? next : bot) : [...bots, next], { strict: true });
      Object.assign(api.state.values, taken, { 'familyTree.bots': saved, 'familyTree.activeBotId': next.id }); finish(api, 'Family saved.'); return true;
    }
    const bot = requireBot(api, el.dataset.botId || ''); if (!bot) return true;
    if (action === 'select') { const keyboard = keyboardSelect; keyboardSelect = false; if (personFor(bot, el.dataset.id)) { selection.set(bot.id, el.dataset.id); renderKeepingTreePosition(api); if (!keyboard) revealDetails(); } }
    else if (action === 'log') { const key = portraitKey(bot.id, el.dataset.id); if (!openLogs.delete(key)) openLogs.add(key); renderKeepingTreePosition(api); globalThis.document?.querySelector?.('.ft-log-toggle')?.focus?.({ preventScroll: true }); }
    else if (action === 'detail-tab') { const member = selectedMember(bot); if (member?.id === el.dataset.id && availableDetailTabs(member).some(tab => tab.id === el.dataset.panel)) { detailTabs.set(portraitKey(bot.id, member.id), el.dataset.panel); renderKeepingTreePosition(api); } }
    else if (['zoom-in', 'zoom-out', 'zoom-reset'].includes(action)) { const value = zooms.get(bot.id) || usualZoom(), next = action === 'zoom-reset' ? 1 : Math.max(.65, Math.min(1.5, Math.round((value + (action === 'zoom-in' ? .1 : -.1)) * 100) / 100)); zooms.set(bot.id, next); renderKeepingTreePosition(api, next / value);
      const pressed = globalThis.document?.querySelector?.(`.ft-zoom [data-action="family:${action}"]`);
      if (pressed?.disabled) globalThis.document.querySelector(`.ft-zoom [data-action="family:${action === 'zoom-in' ? 'zoom-out' : 'zoom-in'}"]`)?.focus(); }
    else if (action === 'bot-edit') openBotEditor(api, bot);
    else if (action === 'bot-remove') openBotRemoval(api, bot);
    else if (action === 'bot-remove-confirm') {
      const taken = familyTakeIn(api.state), remaining = taken['familyTree.bots'].filter(item => item.id !== bot.id);
      Object.assign(api.state.values, taken, { 'familyTree.bots': normalizeFamilyBots(remaining, { strict: true }), 'familyTree.activeBotId': remaining[0]?.id || '' });
      Object.assign(api.state.values, forget(api.state.values, 'familyTree'));
      selection.delete(bot.id); zooms.delete(bot.id); templateDraft = null;
      for (const key of [...portraitUploads.keys(), ...detailTabs.keys()]) if (JSON.parse(key)[0] === bot.id) { portraitUploads.delete(key); detailTabs.delete(key); }
      finish(api, `${bot.name}’s family was removed.`);
    }
    else if (action === 'add-menu') openAddMenu(api, bot);
    else if (action === 'member-new') { const kind = ['custom', 'existing', 'pet'].includes(el.dataset.kind) ? el.dataset.kind : 'custom'; openMemberEditor(api, bot, null, kind); }
    else if (action === 'member-edit') { const person = personFor(bot, el.dataset.id); if (person) openMemberEditor(api, bot, person); }
    else if (action === 'member-example') { if(api.state.nativeMode)return true; const form = formFor(el, 'member'); if (form && form.dataset.kind === 'custom' && requireBot(api, form.dataset.botId)) { const stage = el.dataset.lifeStage === 'infant' ? 'infant' : 'child'; exampleProfile(form, bot, stage); api.toast(`${stage === 'infant' ? 'Infant' : 'Child'} example filled in, including age. Review the details before saving.`); } }
    else if (action === 'member-save') {
      const form = formFor(el, 'member'); if (!form || !requireBot(api, form.dataset.botId)) return true;
      const existing = personFor(bot, form.dataset.id), origin = existing && ['custom', 'existing'].includes(existing.kind) && !existing.sourceKey && touched(form, 'origin') ? read(form, 'origin') : '', kind = origin || existing?.kind || form.dataset.kind;
      if (form.dataset.id && !existing) throw new TypeError('This family member changed. Open their profile again.');
      if (!['user', 'existing', 'custom', 'pet'].includes(kind) || !existing && kind === 'user') throw new TypeError('Choose a supported kind of family member.');
      const title = existing && !touched(form, 'name') ? existing.name : read(form, 'name'); if (!title) throw new TypeError('Give this family member a name.');
      const link = api.state.nativeMode && !existing && ['custom','existing'].includes(kind) ? resolveNewMember(api, bot, form, title) : '';
      const member = existing ? clone(existing) : { id: unique('member', bot.members), name: '', kind: link ? 'existing' : kind, sourceRef: '', portrait: '', profile: {} };
      if (existing?.kind === 'custom' && kind === 'existing' && form.dataset.originChecked !== 'yes' && (Object.keys(member.profile).length || bot.history.some(item => item.memberId === member.id))) {
        form.dataset.originChecked = 'yes';
        form.insertAdjacentHTML('afterbegin', `<p class="ft-limit-note ft-growth-warning" role="status">${icon('info')}<span>The details and changes on this card are removed, because a character from a card or the lorebook keeps none here.</span></p>`);
        el.textContent = 'Save anyway'; form.scrollIntoView?.({ block: 'start' });
        return true;
      }
      if (existing) member.kind = kind;
      delete member.guess;
      // What you left as it was keeps what the story wrote while this was open.
      member.name = title;
      if (link) { member.sourceKey = link; member.sourceRef = link; }
      else if (kind === 'existing' && !member.sourceKey) member.sourceRef = read(form, 'sourceRef');
      if (isProfile(member)) { for (const definition of memberFields(bot, member)) { if (existing && !touched(form, 'profile-' + definition.id)) continue; const value = read(form, 'profile-' + definition.id); if (value) member.profile[definition.id] = value; else delete member.profile[definition.id]; } }
      else member.profile = {};
      if (kind !== 'custom') { delete member.closest; delete member.closestWhy; delete member.lastWords; }
      else for (const key of ['closest', 'closestWhy']) if (form.querySelector(`[name="${key}"]`) && (!existing || touched(form, key))) { const value = read(form, key); if (value) member[key] = value; else delete member[key]; }
      if (!member.closest) delete member.closestWhy;
      delete member.story;
      if (existing && kind !== 'user' && ['deceased', 'deceasedAt', 'deceasedNote', 'lastWords'].some(key => touched(form, key))) {
        const died = form.querySelector('[name="deceased"]')?.checked;
        if (died) Object.assign(member, { deceased: true, deceasedNote: read(form, 'deceasedNote') }); else delete member.deceased;
        for (const key of ['deceasedAt', 'deceasedNote', 'lastWords']) { const value = died && form.querySelector(`[name="${key}"]`) ? read(form, key) : ''; if (value || (died && key === 'deceasedNote')) member[key] = value; else delete member[key]; }
      }
      let next = clone(bot); const saved = withAlso(member, existing ? alsoKept(form, existing) : [], 100);
      // A name that is somebody's own from now on leads to them alone.
      next.members = (existing ? next.members : [...next.members, saved]).map(item => item.id === saved.id ? saved : item.also ? withAlso(item, item.also.filter(name => alsoOf([name], saved.name).length), 100) : item);
      if (!isProfile(member)) next.history = next.history.filter(item => item.memberId !== member.id);
      if (!existing) next.relations.push(...newMemberRelations(bot, member, form));
      // Someone you add is welcome again; a name you replaced does not come back beside the new one.
      next = withoutRemoved(next, { person: title });
      if (existing && existing.kind !== 'user' && api.state.nativeMode && removedPerson(existing.name) !== removedPerson(title) && !saysName(title, existing.name)) next = withRemoved(next, [removedPerson(existing.name)]);
      if (commitBot(api, bot.id, next)) { selection.set(bot.id, member.id); finish(api, origin === 'custom' && existing.kind === 'existing' ? `${member.name} has a card of their own now. Fill it in with Edit, or let the story do it.` : existing ? 'Family member updated.' : 'Family member added.'); }
    }
    else if (action === 'member-join') {
      const member = personFor(bot, el.dataset.id); if (!member) return true;
      openJoinPicker(api, { entry: member, what: member.kind === 'pet' ? 'pet' : 'person', action: 'family:member-join-with', others: sameSort(bot, member).map(other => ({ name: other.name, also: other.also, about: other.id === bot.rootId ? 'Your own entry' : relationshipToUser(bot, other.id), data: { botId: bot.id, id: member.id, other: other.id } })) });
    }
    else if (action === 'member-join-with' || action === 'member-join-save') {
      const pair = [el.dataset.id, el.dataset.other].map(id => personFor(bot, id)); if (!pair[0] || !pair[1]) throw new TypeError('One of them is no longer in this family.');
      const names = pair.map(item => item.name), join = (from, name) => names.reduce((next, person) => withoutRemoved(next, { person }), joinMembers(from, pair[0].id, pair[1].id, name, names));
      if (action === 'member-join-with') {
        const joined = join(bot, names[0]), member = joined.members.find(item => pair.some(one => one.id === item.id)), tiesIn = (from, id) => relationsFor(from, id).map(tie => ({ id: tie.id, with: tie.otherId, text: `${tie.from === id ? tie.fromLabel : tie.toLabel} of ${tie.otherId === from.rootId ? 'you' : personFor(from, tie.otherId)?.name}` }));
        const ties = tiesIn(joined, member.id), both = pair.map(item => item.id), gone = pair.flatMap(item => tiesIn(bot, item.id)).filter(tie => !both.includes(tie.with) && !ties.some(one => one.id === tie.id || one.text === tie.text)).map(tie => tie.text);
        const lost = member.kind === 'user' ? pair.find(item => Object.keys(item.profile ?? {}).length) : null;
        openJoinConfirm(api, { names, what: member.kind === 'pet' ? 'pet' : 'person', action: 'family:member-join-save', data: { botId: bot.id, id: pair[0].id, other: pair[1].id }, result: [{ label: 'Connections', value: ties.map(tie => tie.text).join(' · ') || 'None yet' }],
          notes: [...(gone.length ? [`Not kept: ${gone.join(', ')}. Two people have one family tie.`] : []), ...(lost ? [`“You” keeps no profile in the tree, so the details of ${lost.name} are not kept.`] : [])] });
        return true;
      }
      const name = keptName(el.closest('dialog'), names), v = api.state.values, taken = familyTakeIn(api.state), joinIn = bots => bots.map(item => item.id === bot.id ? join(item, name) : item);
      // Checked before anything is written.
      normalizeFamilyBots(joinIn(taken['familyTree.bots']), { strict: true });
      Object.assign(v, taken); Object.assign(v, remade(v, 'familyTree', values => ({ 'familyTree.bots': normalizeFamilyBots(joinIn(values['familyTree.bots'])) })));
      selection.set(bot.id, v['familyTree.bots'].find(item => item.id === bot.id).members.find(item => pair.some(one => one.id === item.id)).id); finish(api, `${names[0]} and ${names[1]} are one family member now: ${name}.`);
    }
    else if (action === 'member-remove') { const member = personFor(bot, el.dataset.id); if (member && member.kind !== 'user') { portraitUploads.delete(portraitKey(bot.id, member.id)); openMemberRemoval(api, bot, member); } }
    else if (action === 'member-remove-confirm') {
      const member = personFor(bot, el.dataset.id); if (!member || member.kind === 'user') return true;
      portraitUploads.delete(portraitKey(bot.id, member.id));
      const next = clone(bot); next.members = next.members.filter(item => item.id !== member.id); next.relations = next.relations.filter(item => item.from !== member.id && item.to !== member.id); next.history = next.history.filter(item => item.memberId !== member.id);
      if (commitBot(api, bot.id, api.state.nativeMode ? withRemoved(next, [removedPerson(member.name)]) : next)) { selection.delete(bot.id); finish(api, 'Member removed from this family.'); }
    }
    else if (action === 'relations') openRelations(api, bot);
    else if (action === 'relation-new') openRelationEditor(api, bot);
    else if (action === 'relation-edit') { const relation = bot.relations.find(item => item.id === el.dataset.id); if (relation) openRelationEditor(api, bot, relation); }
    else if (action === 'relation-type') {
      const form = formFor(el, 'relation'), type = RELATION_TYPES.find(item => item.id === el.dataset.type);
      if (form && type && requireBot(api, form.dataset.botId)) openRelationEditor(api, bot, { ...relationDraft(form), type: type.id, fromLabel: type.fromLabel, toLabel: type.toLabel });
    }
    else if (action === 'relation-save') {
      const form = formFor(el, 'relation'); if (!form || !requireBot(api, form.dataset.botId)) return true;
      const draft = relationDraft(form);
      let next = clone(bot);
      if (!draft.from || !draft.to || !draft.fromLabel || !draft.toLabel) throw new TypeError('Choose both family members and give each role a name.');
      if (draft.id && !bot.relations.some(item => item.id === draft.id)) throw new TypeError('This connection changed. Open it again.');
      const edge = { ...draft, id: draft.id || unique('relation', next.relations) };
      next.relations = draft.id ? next.relations.map(item => item.id === draft.id ? edge : item) : [...next.relations, edge];
      const before = bot.relations.find(item => item.id === draft.id), pair = removedTie(edge.from, edge.to), left = before && removedTie(before.from, before.to);
      next = withoutRemoved(next, { tie: pair });
      if (left && left !== pair && api.state.nativeMode) next = withRemoved(next, [left]);
      if (commitBot(api, bot.id, next)) finish(api, 'Family connection saved.');
    }
    else if (action === 'relation-remove') { const relation = bot.relations.find(item => item.id === el.dataset.id); if (relation) openRelationRemoval(api, bot, relation); }
    else if (action === 'relation-remove-confirm') { const gone = bot.relations.find(item => item.id === el.dataset.id), next = clone(bot); next.relations = next.relations.filter(item => item !== gone && item.id !== el.dataset.id); if (gone && commitBot(api, bot.id, api.state.nativeMode ? withRemoved(next, [removedTie(gone.from, gone.to)]) : next)) finish(api, 'Family connection removed.'); }
    else if (action === 'template') openTemplate(api, bot);
    else if (action.startsWith('template-')) {
      const form = formFor(el, 'template'); if (!form || !requireBot(api, form.dataset.botId)) return true;
      const draft = readTemplate(form), index = draft.fields.findIndex(item => item.id === el.dataset.id);
      if (action === 'template-save') { const next = { ...bot, template: draft.fields }; if (commitBot(api, bot.id, next)) { templateDraft = null; finish(api, 'Character template saved for this family.'); } }
      else {
        if (action === 'template-add') { if (draft.fields.length >= 24) throw new TypeError('This template supports up to 24 fields.'); draft.fields.push({ id: unique('field', draft.fields), label: 'New field', hint: '' }); }
        else if (action === 'template-remove' && index >= 0) draft.fields.splice(index, 1);
        else if (action === 'template-up' && index > 0) [draft.fields[index - 1], draft.fields[index]] = [draft.fields[index], draft.fields[index - 1]];
        else if (action === 'template-down' && index >= 0 && index < draft.fields.length - 1) [draft.fields[index + 1], draft.fields[index]] = [draft.fields[index], draft.fields[index + 1]];
        else if (action === 'template-reset') draft.fields = clone(DEFAULT_FAMILY_TEMPLATE);
        openTemplate(api, bot, draft);
      }
    }
    else if (action === 'growth') { const member = personFor(bot, el.dataset.id); if (member) openGrowth(api, bot, member); }
    else if (action === 'growth-save') {
      const form = formFor(el, 'growth'); if (!form || !requireBot(api, form.dataset.botId)) return true;
      const member = personFor(bot, form.dataset.id); if (!member || !isProfile(member)) throw new TypeError('Growth profiles are only used for original family members and pets.');
      const updates = Object.fromEntries(memberFields(bot, member).map(definition => [definition.id, read(form, 'profile-' + definition.id)]));
      const next = applyFamilyGrowth({ ...bot, members: bot.members.map(item => item.id === member.id ? ownMember(item) : item) }, { memberId: member.id, type: read(form, 'type'), storyDate: read(form, 'storyDate'), summary: read(form, 'summary'), updates, id: unique('growth', bot.history), createdAt: new Date().toISOString() });
      const changed = next.history.at(-1)?.changes.map(change => change.fieldId) || [];
      // Everyday outfits stay out of the history; a lasting change can still be recorded.
      if (changed.length === 1 && changed[0] === 'clothing' && form.dataset.clothingChecked !== 'yes') {
        form.dataset.clothingChecked = 'yes';
        form.insertAdjacentHTML('afterbegin', `<p class="ft-limit-note ft-growth-warning" role="status">${icon('info')}<span>Only clothing changed. Everyday outfits stay out of the growth history, so record this only if it lasts, such as a uniform they now wear every day.</span></p>`);
        el.textContent = 'Record anyway';
        return true;
      }
      if (commitBot(api, bot.id, next)) finish(api, 'Meaningful change recorded.');
    }
    else if (action === 'growth-edit' || action === 'growth-remove') {
      const member = personFor(bot, el.dataset.id), entry = bot.history.find(item => item.id === el.dataset.entry && item.memberId === el.dataset.id);
      if (!member || !entry) throw new TypeError('This milestone is no longer here. Open the Growth tab again.');
      (action === 'growth-edit' ? openGrowthEntry : openGrowthRemoval)(api, bot, member, entry);
    }
    else if (action === 'growth-entry-save') {
      const form = formFor(el, 'growth-entry'); if (!form || !requireBot(api, form.dataset.botId)) return true;
      const next = updateFamilyGrowth(bot, form.dataset.entry, { storyDate: read(form, 'storyDate'), summary: read(form, 'summary') });
      if (commitBot(api, bot.id, next)) finish(api, 'Milestone updated.');
    }
    else if (action === 'growth-remove-confirm') { const next = removeFamilyGrowth(bot, el.dataset.entry); if (commitBot(api, bot.id, next)) finish(api, 'Milestone removed.'); }
    else if (action === 'portrait-upload') {
      const member = personFor(bot, el.dataset.id);
      if (member) {
        if (selectedMember(bot)?.id !== member.id) { selection.set(bot.id, member.id); renderKeepingTreePosition(api); }
        // Open synchronously in this user gesture; decoding happens only after selection.
        choosePortrait(api, bot, member);
      }
    }
    else if (action === 'portrait-remove') { portraitUploads.delete(portraitKey(bot.id, el.dataset.id)); const next = clone(bot); next.members = next.members.map(item => item.id === el.dataset.id ? { ...item, portrait: '' } : item); if (commitBot(api, bot.id, next)) finish(api, 'Picture removed.', false); }
    else return false;
  } catch (error) { api.toast(error.message || 'That family change could not be saved.', { error: true }); }
  return true;
}
export function handleFamilyKeydown(event, api) {
  const tab = event.target.closest?.('[data-action="family:detail-tab"][role="tab"]');
  if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    const bot = getActiveFamily(api.state), member = bot && selectedMember(bot);
    if (!bot || !member || tab.dataset.botId !== bot.id || tab.dataset.id !== member.id) return false;
    const available = availableDetailTabs(member), index = available.findIndex(item => item.id === tab.dataset.panel);
    if (index < 0) return false;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + available.length) % available.length;
    const panel = available[next].id;
    void handleFamilyAction('family:detail-tab', { dataset: { botId: bot.id, id: member.id, panel } }, api).then(() => {
      globalThis.document?.querySelector?.(`[data-action="family:detail-tab"][data-bot-id="${bot.id}"][data-id="${member.id}"][data-panel="${panel}"]`)?.focus?.({ preventScroll: true });
    });
    return true;
  }
  const node = event.target.closest?.('.fd-node[data-action="family:select"]');
  if (node && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    const nodes = [...(node.closest('svg')?.querySelectorAll('.fd-node[data-action="family:select"]') || [])];
    const centre = item => { const box = item.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; };
    const from = centre(node), horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight', sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    let best = null, bestScore = Infinity;
    for (const other of nodes) {
      if (other === node) continue;
      const to = centre(other), ahead = (horizontal ? to.x - from.x : to.y - from.y) * sign, aside = Math.abs(horizontal ? to.y - from.y : to.x - from.x);
      if (ahead > 4 && ahead + aside * 2 < bestScore) { best = other; bestScore = ahead + aside * 2; }
    }
    event.preventDefault(); best?.focus(); return true;
  }
  const target = event.target.closest?.('[data-action="family:select"][role="button"], [data-action="family:portrait-upload"][role="button"]');
  if (!target || !['Enter', ' '].includes(event.key)) return false;
  if (target.dataset.action === 'family:select') keyboardSelect = true;
  event.preventDefault(); void handleFamilyAction(target.dataset.action, target, api); return true;
}

