// The Writing Check page: what the quiet check found in this chat's recent
// story replies, which preset rule each habit belongs to, and the reminder
// the next roleplay reply would receive. In the standalone preview it reads
// a short built-in sample instead of a chat.
import { icon, esc, card, toggle, choice, get, badge } from './ui.js';
import { WRITING_KINDS, WRITING_LIMITS, WRITING_SAMPLE, WRITING_WINDOWS, everydayWords, inReminder, ownLine, scanWriting, tiredPhrases, writingNote, writingWindow } from './writing-check-model.js';
import { OWN_PHRASES, cleanPhrase, normalizeOwnPhrases, samePhrase } from './own-phrases.js';

const noteOn = state => get(state, 'writing.note', true) !== false;
const ignored = state => { const list = get(state, 'writing.ignore', []); return Array.isArray(list) ? list.filter(item => typeof item === 'string') : []; };
const ownPhrases = state => normalizeOwnPhrases(get(state, 'writing.own', []));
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
  return { findings: scanWriting(WRITING_SAMPLE, { names: ['Kai', 'Mira'], ignore: ignored(state), own: ownPhrases(state) }), scanned: WRITING_SAMPLE.length, window: writingWindow(get(state, 'writing.window', '10')), chat: false };
}

function finding(item, sent) {
  const kind = WRITING_KINDS[item.kind] ?? { title: 'Finding', rule: '', where: '' };
  return `<article class="wk-finding" data-writing-finding="${esc(item.key)}">
    <header><h3>${esc(kind.title)}</h3>${badge(kind.where)}${sent(item) ? badge('In the reminder', 'success') : ''}</header>
    <p>${esc(item.text)}</p>
    ${item.examples?.length ? `<ul class="wk-examples">${item.examples.map(example => `<li><q>${esc(example)}</q></li>`).join('')}</ul>` : ''}
    <footer><span>${icon(kind.rule ? 'book' : 'pen')}${kind.rule ? `Preset rule: ${esc(kind.rule)}` : 'From your own list'}</span><span>${esc(replyText(item.replies ?? []))}</span>
    <button type="button" class="btn small" data-action="writing:ignore" data-key="${esc(item.key)}">Ignore this</button></footer>
  </article>`;
}

export function renderWritingCheck(state) {
  const settings = card('Writing check', 'Reads this chat’s recent story replies in the background for the habits the Radiance Within Writing Style already names. It runs here in the workspace’s own code: no model is called, nothing is sent anywhere and no reply is ever changed.',
    toggle('writing.note', 'Quiet reminder for the next reply', 'When a habit keeps coming back, the next roleplay reply receives a short note that points to the preset’s own rule. Your own list of tired phrases goes with every reply. It is never shown in the chat, and an OOC reply ignores it.', state, true) +
    `<div class="setting-row"><div class="setting-copy"><span class="setting-label">Replies checked</span><p>How far back the check reads. Most habits count only when they return across these replies.</p></div>${choice('writing.window', WRITING_WINDOWS.map(value => ({ value: String(value), label: `Last ${value}` })), state, '10')}</div>`);
  const own = ownCard(state);
  if (state.host?.hasChat === false) return `<div class="wk-page">${settings}${own}<div class="s-note">${icon('info')}<span>Open a chat to see what the check finds in its replies.</span></div></div>`;
  const found = result(state);
  const list = found.findings ?? [];
  const note = noteOn(state) ? writingNote(list, tiredPhrases(ownPhrases(state), ignored(state))) : '', sent = noteOn(state) ? inReminder(list) : () => false;
  const intro = found.chat
    ? (found.scanned ? `Read the last ${found.scanned} story ${found.scanned === 1 ? 'reply' : 'replies'} of this chat.` : 'This chat has no story replies to read yet.')
    : 'This is the local preview, so the check reads a short built-in sample. In a chat it reads that chat’s own replies.';
  const body = list.length
    ? `<p class="wk-summary">${esc(intro)} ${list.length} ${list.length === 1 ? 'thing stands' : 'things stand'} out.</p><div class="wk-findings">${list.map(item => finding(item, sent)).join('')}</div>`
    : `<div class="s-empty">${icon('check')}<h3>Nothing stands out</h3><p>${esc(intro)} No habit returns often enough to note.</p></div>`;
  const reminder = noteOn(state)
    ? `<details class="s-details wk-note"><summary><span>${note ? 'The reminder the next roleplay reply receives' : 'No reminder is needed now'}</span>${icon('down')}</summary><div class="s-details-body">${note ? `<pre>${esc(note)}</pre>` : '<p>Your own list is empty, and no habit is marked “In the reminder”.</p>'}</div></details>`
    : '';
  const skipList = ignored(state);
  const skipped = skipList.length ? card('Ignored', 'These are left out of the page and the reminder for this chat.',
    `<ul class="wk-ignored">${skipList.map(key => `<li><span>${esc(labelOf(key))}</span><button type="button" class="btn small" data-action="writing:unignore" data-key="${esc(key)}">Check again</button></li>`).join('')}</ul>`) : '';
  return `<div class="wk-page">${settings}${own}${card('What it found', '', body + reminder)}${skipped}${scope()}</div>`;
}

// The phrases the player is tired of, beside the habits the preset names.
function ownCard(state) {
  const list = ownPhrases(state), note = noteOn(state), line = ownLine(tiredPhrases(list, ignored(state)));
  // About four letters to a token in English, fewer in most other alphabets.
  const tokens = Math.round([...line].reduce((sum, letter) => sum + (letter < '\u0250' ? .25 : .4), 0) / 5) * 5;
  const chips = list.length ? `<div class="wc-chips">${list.map(phrase => `<span class="wc-chip">${esc(phrase)}<button type="button" class="wc-remove" data-action="writing:own-remove" data-phrase="${esc(phrase)}" aria-label="Remove ${esc(phrase)}">${icon('close')}</button></span>`).join('')}</div>` : '';
  return card('Your own tired phrases', 'Add wording you have seen too often, once and in any language. The AI leaves out its other forms and its translations too: “smirk” also bans “smirked”, and “ухмылка” in a Russian story.',
    `<div class="wk-own">${chips}<div class="wc-add"><input class="input" name="ownPhrase" data-keep-draft maxlength="${OWN_PHRASES.length}" placeholder="e.g. a beat passes" aria-label="Phrase you are tired of"><button type="button" class="btn" data-action="writing:own-add">${icon('plus')}Add phrase</button></div><p class="wc-note">${note
    ? list.length ? `Every story reply is told to leave ${list.length === 1 ? 'it' : 'all of them'} out, for as long as ${list.length === 1 ? 'it is' : 'they are'} on this list. That costs about ${tokens} tokens a reply. One that slips through is shown below, if it stands there in the language you typed.` : 'Every story reply is told to leave out what is on this list. An empty list costs nothing.'
    : 'The reminder is off, so these are only listed below when they come back. Turn it on to have the AI avoid them.'}${state.nativeMode && state.host?.sharing === false ? ' This list belongs to this chat, and new chats start with it. For chats you already have, turn on “Use the same settings with every bot and chat” in Settings.' : ''}</p></div>`);
}

// How the check keeps to the preset rather than adding rules of its own.
function scope() {
  return card('How it stays out of the preset’s way', '', `<ul class="wk-scope">
    <li>The narration bans (negated contrast, repeated openings, “If” openings, negative description) are read in narration only. Dialogue is exempt, as the Writing Style says.</li>
    <li>Dialogue is read only for what the preset governs there too: habitual “Wait,” openings, stock closing handoffs, and stock lines that keep returning.</li>
    <li>Names, status panels, hidden update blocks, relationship notices and OOC replies are left out.</li>
    <li>The word lists know English. In a story in another language, your own phrases, repeated phrasings, repeated openings and your message retold are still found.</li>
    <li>Apart from your own list, a word is never banned. Most habits count only when they return across several replies; a single cliché or stock ending is listed here but not sent. The reminder restates the preset’s own allowances: motivated repeats and a character’s established tics stay, a real physical effect may still be described, and no gesture or new event is added just to be different.</li>
  </ul>`);
}

export function handleWritingAction(action, el, api) {
  if (!action.startsWith('writing:')) return false;
  const a = action.slice(8), key = String(el?.dataset?.key ?? '').slice(0, WRITING_LIMITS.ignoreLength);
  const list = ignored(api.state), own = ownPhrases(api.state);
  if (a === 'own-add') {
    const control = el?.closest?.('.wk-own')?.querySelector('[name="ownPhrase"]'), phrase = cleanPhrase(control?.value ?? '');
    const wrong = !/[\p{L}\p{N}]/u.test(phrase) ? 'Type a phrase first, such as “a beat passes”.'
      : own.some(item => samePhrase(item, phrase)) ? `“${phrase}” is already on your list.`
        : everydayWords(phrase) ? `“${phrase}” stands in nearly every reply. Add a word or two that make it special.`
          : own.length >= OWN_PHRASES.items ? `Your list can hold ${OWN_PHRASES.items} phrases. Remove one first.` : '';
    if (wrong) { api.toast(wrong); return true; }
    control.value = '';
    api.state.values['writing.own'] = [...own, phrase];
    // Ignored once and added again, it is wanted again.
    api.state.values['writing.ignore'] = list.filter(item => item.toLowerCase() !== `own:${phrase}`.toLowerCase());
    api.changed(); api.render();
    api.toast(`Added “${phrase}”.`);
    return true;
  }
  if (a === 'own-remove') {
    const phrase = String(el?.dataset?.phrase ?? '');
    api.state.values['writing.own'] = own.filter(item => item !== phrase);
    api.changed(); api.render();
    api.toast(`Removed “${phrase}”.`);
    return true;
  }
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
