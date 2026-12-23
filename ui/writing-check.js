// The Writing Check page: what the quiet check found in this chat's recent
// story replies, which preset rule each habit belongs to, and the reminder
// the next roleplay reply would receive. In the standalone preview it reads
// a short built-in sample instead of a chat.
import { icon, esc, card, toggle, choice, get, badge } from './ui.js';
import { WRITING_KINDS, WRITING_LIMITS, WRITING_SAMPLE, WRITING_WINDOWS, scanWriting, writingNote, writingWindow } from './writing-check-model.js';

const on = state => get(state, 'writing.enabled', true) !== false;
const noteOn = state => on(state) && get(state, 'writing.note', true) !== false;
const ignored = state => { const list = get(state, 'writing.ignore', []); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; };
const replyText = list => list.length === 1 ? `Reply ${list[0] + 1}` : `Replies ${list.slice(0, -1).map(index => index + 1).join(', ')} and ${list.at(-1) + 1}`;
const labelOf = key => { const [kind, ...rest] = String(key).split(':'); const text = rest.join(':'); return `${WRITING_KINDS[kind]?.title ?? 'Finding'}${text && text !== 'all' && !/^\d+$/.test(text) ? `: “${text}”` : ''}`; };

// What the check found, from the chat (or the sample), with this page's own
// ignore list applied at once so an unsaved change shows immediately.
function result(state) {
  const skip = new Set(ignored(state).map(item => item.toLowerCase()));
  if (state.nativeMode) {
    const read = state.host?.writing ?? null;
    if (!read) return { findings: [], scanned: 0, window: writingWindow(get(state, 'writing.window', '10')), chat: true };
    return { ...read, findings: (Array.isArray(read.findings) ? read.findings : []).filter(item => !skip.has(String(item.key).toLowerCase())), chat: true };
  }
  return { findings: scanWriting(WRITING_SAMPLE, { names: ['Kai', 'Mira'], ignore: ignored(state) }), scanned: WRITING_SAMPLE.length, window: writingWindow(get(state, 'writing.window', '10')), chat: false };
}

function finding(item, state) {
  const kind = WRITING_KINDS[item.kind] ?? { title: 'Finding', rule: '', where: '' };
  const inNote = item.note && noteOn(state);
  return `<article class="wk-finding" data-writing-finding="${esc(item.key)}">
    <header><h3>${esc(kind.title)}</h3>${badge(kind.where)}${inNote ? badge('In the reminder', 'success') : ''}</header>
    <p>${esc(item.text)}</p>
    ${item.examples?.length ? `<ul class="wk-examples">${item.examples.map(example => `<li><q>${esc(example)}</q></li>`).join('')}</ul>` : ''}
    <footer><span>${icon('book')}Preset rule: ${esc(kind.rule)}</span><span>${esc(replyText(item.replies ?? []))}</span>
    <button type="button" class="btn small" data-action="writing:ignore" data-key="${esc(item.key)}">Ignore this</button></footer>
  </article>`;
}

export function renderWritingCheck(state) {
  const settings = card('Writing check', 'Reads this chat’s recent story replies in the background for the habits the Radiance Within Writing Style already names. It runs here in the workspace’s own code: no model is called, nothing is sent anywhere and no reply is ever changed.',
    toggle('writing.enabled', 'Check recent replies', 'Looks again whenever a story reply starts and whenever this page opens.', state, true) +
    `<div class="${on(state) ? '' : 's-dimmed'}">` +
    toggle('writing.note', 'Quiet reminder for the next reply', 'When a habit keeps coming back, the next roleplay reply receives a short note that points to the preset’s own rule. It is never shown in the chat, and an OOC reply ignores it.', state, true) +
    `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Replies checked</span><p>How far back the check reads. Most habits count only when they return across these replies.</p></div>${choice('writing.window', WRITING_WINDOWS.map(value => ({ value: String(value), label: `Last ${value}` })), state, '10')}</div></div>`);
  if (!on(state)) return `<div class="wk-page">${settings}<div class="s-note">${icon('info')}<span>The writing check is off for this chat. Nothing is read and no reminder is sent.</span></div>${scope()}</div>`;
  if (state.host?.hasChat === false) return `<div class="wk-page">${settings}<div class="s-note">${icon('info')}<span>Open a chat to see what the check finds in its replies.</span></div></div>`;
  const found = result(state);
  const list = found.findings ?? [];
  const note = noteOn(state) ? writingNote(list) : '';
  const intro = found.chat
    ? (found.scanned ? `Read the last ${found.scanned} story ${found.scanned === 1 ? 'reply' : 'replies'} of this chat.` : 'This chat has no story replies to read yet.')
    : 'This is the local preview, so the check reads a short built-in sample. In a chat it reads that chat’s own replies.';
  const body = list.length
    ? `<p class="wk-summary">${esc(intro)} ${list.length} ${list.length === 1 ? 'thing stands' : 'things stand'} out.</p><div class="wk-findings">${list.map(item => finding(item, state)).join('')}</div>`
    : `<div class="s-empty">${icon('check')}<h3>Nothing stands out</h3><p>${esc(intro)} No habit returns often enough to note.</p></div>`;
  const reminder = noteOn(state)
    ? `<details class="s-details wk-note"><summary><span>${note ? 'The reminder the next roleplay reply receives' : 'No reminder is needed now'}</span>${icon('down')}</summary><div class="s-details-body">${note ? `<pre>${esc(note)}</pre>` : '<p>Only a habit marked “In the reminder” is sent, and none is.</p>'}</div></details>`
    : '';
  const skipList = ignored(state);
  const skipped = skipList.length ? card('Ignored', 'These are left out of the page and the reminder for this chat.',
    `<ul class="wk-ignored">${skipList.map(key => `<li><span>${esc(labelOf(key))}</span><button type="button" class="btn small" data-action="writing:unignore" data-key="${esc(key)}">Check again</button></li>`).join('')}</ul>`) : '';
  return `<div class="wk-page">${settings}${card('What it found', '', body + reminder)}${skipped}${scope()}</div>`;
}

// How the check keeps to the preset rather than adding rules of its own.
function scope() {
  return card('How it stays out of the preset’s way', '', `<ul class="wk-scope">
    <li>The narration bans (negated contrast, repeated openings, “If” openings, negative description) are read in narration only. Dialogue is exempt, as the Writing Style says.</li>
    <li>Dialogue is read only for what the preset governs there too: habitual “Wait,” openings, stock closing handoffs, and stock lines that keep returning.</li>
    <li>Names, status panels, hidden update blocks, relationship notices and OOC replies are left out.</li>
    <li>The word lists know English. In a story in another language, repeated phrasings, repeated openings and your message retold are still found.</li>
    <li>A word is never banned. Most habits count only when they return across several replies; a single cliché or stock ending is listed here but not sent. The reminder restates the preset’s own allowances: motivated repeats and a character’s established tics stay, a real physical effect may still be described, and no gesture or new event is added just to be different.</li>
  </ul>`);
}

export function handleWritingAction(action, el, api) {
  if (!action.startsWith('writing:')) return false;
  const a = action.slice(8), key = String(el?.dataset?.key ?? '').slice(0, WRITING_LIMITS.ignoreLength);
  const list = ignored(api.state);
  if (a === 'ignore' && key) {
    if (!list.some(item => item.toLowerCase() === key.toLowerCase())) {
      if (list.length >= WRITING_LIMITS.ignore) { api.toast(`At most ${WRITING_LIMITS.ignore} findings can be ignored. Check one again first.`); return true; }
      api.state.values['writing.ignore'] = [...list, key];
      api.changed();
    }
    api.render();
    api.toast('Ignored for this chat.');
    return true;
  }
  if (a === 'unignore' && key) {
    api.state.values['writing.ignore'] = list.filter(item => item !== key);
    api.changed(); api.render();
    api.toast('It is checked again.');
    return true;
  }
  return false;
}
