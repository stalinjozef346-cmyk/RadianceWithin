// The writing check reads recent story replies locally for the habits the
// preset's Writing Style already names. It keeps to the preset's scope (the
// narration bans read narration only; dialogue is exempt), never reads names,
// HUD or status lines, notices or OOC replies, never edits a reply, and its
// quiet reminder only points back to the preset's own rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WRITING_SAMPLE, everydayWords, inReminder, isOocOnly, isStoryText, readProse, scanWriting, tiredPhrases, writingNote, writingWindow, normalizeWritingIgnore } from '../extension/ui/writing-check-model.js';
import { attachWriting, createWritingReader, storyText } from '../extension/native-writing.js';
import { forPhrases, normalizeOwnPhrases, phraseFinder } from '../extension/ui/own-phrases.js';
import { carried, withPreferences } from '../extension/preferences.js';
import { renderWritingCheck, handleWritingAction } from '../extension/ui/writing-check.js';
import { freshChatState, validateValues } from '../extension/ui/workspace-state.js';

const reply = (index, text, user = '') => ({ index, text, user });
const kinds = findings => findings.map(item => item.kind);

test('Narration and dialogue are read apart; markup, panels and notices are not prose', () => {
  const prose = readProse('*Mira sets the lamp down. It is not a warning, but a promise.*\n\n"It is not a warning, but a promise," she says.\n\nTime: 18:10\nLocation: The archive\n> Mira will remember that.\n<!-- <World_Update>\nLoc: x\n</World_Update> -->');
  assert.deepEqual(prose.narration, ['Mira sets the lamp down.', 'It is not a warning, but a promise.', 'she says.']);
  assert.deepEqual(prose.dialogue, ['It is not a warning, but a promise,']);
  assert.ok(isStoryText('*She waits.*') && isStoryText('"Hello."'));
  assert.ok(!isStoryText('OOC: Sure, I can slow the pacing down.') && !isStoryText('Of course. I will keep the scene quieter from now on.'));
  // The reader HUD, hidden blocks, the dice and dialogue colors never reach the check.
  const text = storyText('<Dice>d20: 14</Dice>\n\n*She turns.* <font color="#aabbcc">"Go."</font>\n\n<!--\n<World_Update>\nNo changes\n</World_Update>\n-->\n<Blocks>\n<World_Update>No changes</World_Update>\n</Blocks>');
  assert.doesNotMatch(text, /Dice|Blocks|World_Update|font/);
  assert.match(text, /\*She turns\.\* "Go\."/);
});

test('The narration bans read narration only: the same words in dialogue are exempt', () => {
  const narrated = [1, 3, 5].map(i => reply(i, '*It was not a whisper, but a roar. It was not a plea, but a demand. If she ran, he would follow. If he called, she would answer. If the door held, they would wait.*'));
  const found = scanWriting(narrated);
  assert.ok(kinds(found).includes('contrast') && kinds(found).includes('if'));
  const spoken = [1, 3, 5].map(i => reply(i, '*Mira leans on the desk.* "It was not a whisper, but a roar. It was not a plea, but a demand. If you ran, he would follow. If he called, you would answer. If the door held, we would wait."'));
  assert.deepEqual(scanWriting(spoken).filter(item => ['contrast', 'if', 'anaphora', 'negation', 'cliche'].includes(item.kind)), []);
  // Clichés in speech are a character's voice, not narration.
  assert.equal(scanWriting([reply(1, '*She shrugs.* "My heart is pounding, and a shiver ran down my spine."')]).some(item => item.kind === 'cliche'), false);
});

test('A phrasing counts only when it returns across three replies, never for names', () => {
  const two = [reply(1, '*The lantern light pools on the old desk.*'), reply(3, '*The lantern light pools on the old desk again.*')];
  assert.equal(scanWriting(two).some(item => item.kind === 'phrase'), false);
  const three = [...two, reply(5, '*Quietly, the lantern light pools on the old desk.*')];
  const phrase = scanWriting(three).find(item => item.kind === 'phrase');
  assert.equal(phrase.examples[0], 'the lantern light pools on the old desk');
  assert.deepEqual(phrase.replies, [1, 3, 5]);
  assert.equal(phrase.note, true);
  // A run that holds a name, or is mostly little words, is not a habit.
  const names = [1, 3, 5].map(i => reply(i, '*Then Old Tomas walks back to the gate with her.*'));
  assert.equal(scanWriting(names, { names: ['Tomas'] }).some(item => item.kind === 'phrase'), false);
  const small = [1, 3, 5].map(i => reply(i, '*She is in the room and it is on the way to the door.*'));
  assert.equal(scanWriting(small).some(item => item.kind === 'phrase'), false);
});

test('Tells, clichés and dialogue openings count as habits only when they return', () => {
  const once = scanWriting([reply(1, '*She raises an eyebrow.* "Wait, what?"')]);
  assert.equal(once.some(item => item.kind === 'tell' || item.kind === 'dialogue-opening'), false);
  const often = scanWriting([1, 3, 5, 7].map(i => reply(i, '*She raises an eyebrow and smirks.* "Wait, you mean the gate?"')));
  const tell = often.find(item => item.kind === 'tell'), opening = often.find(item => item.kind === 'dialogue-opening'), cliche = often.find(item => item.kind === 'cliche');
  assert.ok(tell.note && opening.note && cliche.note);
  assert.deepEqual(opening.examples, ['Wait']);
  // Three replies list the openings for the author; a fourth makes it a reminder.
  assert.equal(scanWriting([1, 3, 5].map(i => reply(i, '"Wait, you mean the gate?"'))).find(item => item.kind === 'dialogue-opening').note, false);
  // A single cliché is listed for the author but not sent as a reminder.
  const single = scanWriting([reply(1, '*Her breath hitches.*'), reply(3, '*She folds the map.*')]).find(item => item.kind === 'cliche');
  assert.equal(single.note, false);
});

test('Stock handoffs are read from the ending only; a grounded question is fine', () => {
  const handoff = scanWriting([reply(1, '*Mira folds her arms.* "So, what will you do?"')]);
  assert.equal(handoff.find(item => item.kind === 'handoff')?.note, false);
  // Twice is a habit, and a reminder.
  assert.ok(scanWriting([reply(1, '*Mira folds her arms.* "So, what will you do?"'), reply(3, '"What do you do now?"')]).find(item => item.kind === 'handoff').note);
  assert.ok(scanWriting([reply(1, '*The guard stands aside and looks at you expectantly.*')]).some(item => item.kind === 'handoff'));
  assert.equal(scanWriting([reply(1, '*Mira lifts the kettle.* "Do you want tea before we go?"')]).some(item => item.kind === 'handoff'), false);
  // The same words mid-reply are not an ending.
  assert.equal(scanWriting([reply(1, '"What do you do?" *Mira asks the clerk, who shrugs and goes back to his ledger.*')]).some(item => item.kind === 'handoff'), false);
});

test('A word-for-word retelling of the player’s message is noted; a short bridge is not', () => {
  const user = 'I walk over to the window and slowly pull back the heavy curtain to look at the street below.';
  const echo = scanWriting([reply(4, `*You walk over to the window and slowly pull back the heavy curtain to look at the street below. Rain.*`, user)]);
  assert.ok(echo.find(item => item.kind === 'echo')?.note);
  assert.equal(scanWriting([reply(4, '*Rain streaks the street below the window.*', user)]).some(item => item.kind === 'echo'), false);
});

test('Ignored findings drop out; the window and ignore list are validated', () => {
  const replies = [1, 3, 5].map(i => reply(i, '*She raises an eyebrow.*'));
  assert.ok(scanWriting(replies).some(item => item.key === 'tell:raises an eyebrow'));
  assert.equal(scanWriting(replies, { ignore: ['tell:raises an eyebrow'] }).some(item => item.kind === 'tell'), false);
  assert.ok(scanWriting(replies, { ignore: ['tell:raises an eyebrow'] }).some(item => item.key === 'opening:she raises an'));
  assert.deepEqual([writingWindow('6'), writingWindow('20'), writingWindow('7'), writingWindow(undefined)], [6, 20, 10, 10]);
  assert.deepEqual(normalizeWritingIgnore(['tell:sighs', 'TELL:sighs', 'not a key', 5, ...Array.from({ length: 50 }, (_, i) => `phrase:p${i}`)]).length, 40);
  const v = validateValues({ 'writing.enabled': false, 'writing.window': '20', 'writing.ignore': ['tell:sighs', 'junk'] });
  assert.deepEqual([v['writing.enabled'], v['writing.window'], v['writing.ignore']], [false, '20', ['tell:sighs']]);
  const fresh = freshChatState().values;
  assert.deepEqual([fresh['writing.enabled'], fresh['writing.note'], fresh['writing.window'], fresh['writing.ignore']], [true, true, '10', []]);
});

test('The reminder only points back to the preset’s rules and restates its allowances', () => {
  assert.equal(writingNote([]), '');
  assert.equal(writingNote(scanWriting([reply(1, '*Her breath hitches.*')])), '');
  const note = writingNote(scanWriting(WRITING_SAMPLE, { names: ['Kai', 'Mira'] }));
  assert.match(note, /^Writing check for this roleplay reply:/);
  assert.match(note, /do not mention or repeat this note, and ignore it in an OOC reply/);
  assert.match(note, /\(Conversation Completion & Ownership\)/);
  assert.match(note, /\(Anti-Repetition & Freshness Protocol\)/);
  assert.match(note, /\(Action Variety\)/);
  assert.match(note, /a question grounded in the scene stays natural/);
  assert.match(note, /an established, motivated tell may still recur/);
  assert.match(note, /dialogue stays exempt from the narration bans/);
  assert.match(note, /a real physical effect may still be described/);
  assert.match(note, /Do not add a gesture, structure, cliffhanger or new event merely to differ/);
  assert.doesNotMatch(note, /\bnever use\b|\bforbidden\b|\bmust not use\b|\bdo not use the word/i);
  assert.match(note, /These are prose habits, not banned words\./);
  assert.ok(note.length < 1600);
});

function host(values, chat) {
  const map = new Map(), slot = [], events = new Map();
  const on = (name, fn) => events.set(name, [...(events.get(name) || []), fn]);
  const types = ['GENERATION_STARTED', 'CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
  const ctx = { chat, scope: 'A', name1: 'Kai', name2: 'Mira', eventTypes: Object.fromEntries(types.map(name => [name, name])), setExtensionPrompt(...args) { slot.push(args); },
    eventSource: { on, off(name, fn) { events.set(name, events.get(name).filter(item => item !== fn)); } } };
  let release = true;
  const config = { getContext: () => ctx, currentScope: () => ctx.scope, storage: { getItem: name => map.get(name) ?? null }, isReleaseSelected: async () => release };
  map.set('A', JSON.stringify({ values }));
  const emit = async (event, ...args) => { for (const fn of events.get(event) ?? []) await fn(...args); };
  return { ctx, map, slot, config, emit, setRelease: value => { release = value; } };
}
const user = mes => ({ is_user: true, mes });
const bot = mes => ({ is_user: false, mes });
const chatOf = (...replies) => replies.flatMap((text, i) => [user(`I look around, turn ${i}.`), bot(text)]);

test('In a chat the reminder is quiet, local and only for roleplay replies of the selected release', async () => {
  const habit = '*She raises an eyebrow.* "Wait, the gate?" *Her breath hitches.*';
  const chat = chatOf(habit, habit, habit, '*Mira folds the map.*');
  chat.push(user('I nod.'));
  const f = host({ ...freshChatState().values }, chat);
  const writing = attachWriting(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  const [slotName, note, position, depth, scan, role] = f.slot.at(-1);
  assert.deepEqual([slotName, position, depth, scan, role], ['radiance-within:writing-check', 1, 0, false, 0]);
  assert.match(note, /raises an eyebrow/);
  assert.match(note, /breath hitches/);
  // The message itself is never touched.
  assert.equal(chat[1].mes, habit);
  await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' });
  assert.equal(f.slot.at(-1)[1], '');
  // Dry runs, quiet prompts and impersonation get nothing.
  const count = f.slot.length;
  await f.emit('GENERATION_STARTED', 'normal', {}, true);
  await f.emit('GENERATION_STARTED', 'quiet', {}, false);
  await f.emit('GENERATION_STARTED', 'impersonate', {}, false);
  await f.emit('GENERATION_STARTED', 'normal', { quiet_prompt: 'x' }, false);
  assert.ok(f.slot.slice(count).every(args => args[1] === ''));
  // An out-of-character message gets no reminder.
  chat.push(bot('*Mira nods.*'), user('OOC: can we pause for a second?'));
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.ok(f.slot.slice(count).every(args => args[1] === ''));
  chat.splice(-2, 2);
  // Not while another preset is selected, nor with the reminder or the check off.
  f.setRelease(false);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.ok(f.slot.slice(count).every(args => args[1] === ''));
  f.setRelease(true);
  f.map.set('A', JSON.stringify({ values: { ...freshChatState().values, 'writing.note': false } }));
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.ok(f.slot.slice(count).every(args => args[1] === ''));
  // The page still reads what it finds while only the reminder is off.
  const read = writing.read();
  assert.equal(read.on, true);
  assert.equal(read.scanned, 4);
  assert.ok(read.findings.some(item => item.kind === 'tell'));
  f.map.set('A', JSON.stringify({ values: { ...freshChatState().values, 'writing.enabled': false } }));
  assert.deepEqual([writing.read().on, writing.read().findings.length], [false, 0]);
  writing.dispose();
});

test('A swipe does not read the reply it replaces; replies to OOC messages are never read', () => {
  const read = createWritingReader();
  const chat = [user('Hi.'), bot('*A.*'), user('OOC: is this okay?'), bot('Yes, that works for me.'), user('Onward.'), bot('*B.*')];
  assert.deepEqual(read(chat).map(item => item.index), [1, 5]);
  assert.deepEqual(read(chat, { skip: 5 }).map(item => item.index), [1]);
  assert.deepEqual(read(chat, { window: 1 }).map(item => item.index), [5]);
  assert.equal(read(chat)[1].user, 'Onward.');
});

test('The Writing Check page shows each finding with its preset rule, and ignores on request', () => {
  const state = { values: { ...freshChatState().values }, nativeMode: false };
  let html = renderWritingCheck(state);
  assert.match(html, /This is the local preview, so the check reads a short built-in sample/);
  assert.match(html, /Preset rule: Conversation Completion &amp; Ownership/);
  assert.match(html, /Preset rule: Anti-Repetition &amp; Freshness Protocol · Action Variety/);
  assert.match(html, /In the reminder/);
  assert.match(html, /The reminder the next roleplay reply receives/);
  assert.match(html, /Dialogue is exempt, as the Writing Style says/);
  const toasts = [];
  const api = { state, changed() {}, render() {}, toast: text => toasts.push(text) };
  assert.equal(handleWritingAction('writing:ignore', { dataset: { key: 'tell:raises an eyebrow' } }, api), true);
  assert.deepEqual(state.values['writing.ignore'], ['tell:raises an eyebrow']);
  html = renderWritingCheck(state);
  assert.doesNotMatch(html, /data-writing-finding="tell:raises an eyebrow"/);
  assert.match(html, /The same action tell again: “raises an eyebrow”/);
  handleWritingAction('writing:unignore', { dataset: { key: 'tell:raises an eyebrow' } }, api);
  assert.deepEqual(state.values['writing.ignore'], []);
  // In a chat it shows what the chat side read.
  const chat = { values: { ...freshChatState().values }, nativeMode: true, host: { writing: { on: true, findings: [], scanned: 3, window: 10, latest: 7 } } };
  assert.match(renderWritingCheck(chat), /Read the last 3 story replies of this chat\. No habit returns often enough to note\./);
  // Without the reminder there is no "In the reminder" badge and no note.
  assert.doesNotMatch(renderWritingCheck({ values: { ...state.values, 'writing.note': false }, nativeMode: false }), /In the reminder|The reminder the next/);
});

test('After-scan fixes: panels, grounded questions, comfort lines, factual contrast, names, quotes and keys', () => {
  // Status panels with bold labels, emoji or HTML cards are not narration or dialogue.
  const panel = '**Outfit:** a long grey coat over a linen shirt and riding boots\n👗 Mood: wary but curious about the stranger\n💭 Thoughts: "I’m here for you, always."\n<div class="card"><b>Location:</b> the long grey coat hangs by the riding boots and the linen shirt</div>\n';
  const lines = { 1: '*Mira counts the coins twice.*', 3: '*Rain hammers the shutters until the latch rattles.*', 5: '*Somewhere below, a cart loses a wheel.*' };
  const panels = scanWriting([1, 3, 5].map(i => reply(i, panel + lines[i])), { names: ['Mira'] });
  assert.deepEqual(panels.filter(item => item.kind === 'phrase' || item.kind === 'stock-dialogue'), []);
  assert.deepEqual(readProse(panel + '*She waits.*').narration, ['She waits.']);
  // Grounded closing questions are not handoffs.
  for (const ending of ['"The bridge is watched. What do you think?"', '"The window is barred. What should we do?"', '"Did you take the key?" *She waits.* "Well?"', '*She waits for your answer, palm still open.*'])
    assert.equal(scanWriting([reply(1, ending), reply(3, ending)]).some(item => item.kind === 'handoff'), false, ending);
  // A consent check is never a stock line; a comfort line is a reminder only as a habit.
  assert.equal(scanWriting([1, 3, 5].map(i => reply(i, '*She pauses.* "Is that okay?"'))).some(item => item.kind === 'stock-dialogue'), false);
  const comfort = i => reply(i, '*She sits beside you.* "Take all the time you need."');
  assert.equal(scanWriting([comfort(1), comfort(3)]).find(item => item.kind === 'stock-dialogue').note, false);
  assert.equal(scanWriting([comfort(1), comfort(3), comfort(5)]).find(item => item.kind === 'stock-dialogue').note, true);
  // Factual distinctions in one reply are listed, never reminded; the slop forms are found.
  const factual = scanWriting([reply(1, "*The door wasn't locked. It was swollen with damp. The noise upstairs isn't thunder. It's the mill wheel.*")]);
  assert.equal(factual.find(item => item.kind === 'contrast')?.note ?? false, false);
  for (const line of ["*It's not anger — it's grief. It's not anger. It's grief.*", '*It was not anger. It was grief. Not anger, but grief.*'])
    assert.ok(scanWriting([reply(1, line)]).some(item => item.kind === 'contrast'), line);
  // A warning, an order or a request for time is not a hesitation habit.
  assert.equal(scanWriting([1, 3, 5, 7].map(i => reply(i, '"Hold on! Grab the rail!" *She pulls.* "Wait. Papers first." "Hang on. I have lost count."'))).some(item => item.kind === 'dialogue-opening'), false);
  // The wind sighing is not a tell.
  assert.equal(scanWriting([1, 3, 5].map(i => reply(i, `*The wind sighs through the shutters on day ${i}.*`))).some(item => item.kind === 'tell'), false);
  // A possessive name never enters a phrase; runs split by it join into one phrase.
  const names = scanWriting([1, 3, 5].map(i => reply(i, "*Hale's boots ring on the stone stairs as he climbs.*")), { names: ['Hale'] }).filter(item => item.kind === 'phrase');
  assert.deepEqual(names.map(item => item.examples[0]), ['boots ring on the stone stairs as he climbs']);
  // "reads: The…" does not make "the" a name.
  assert.ok(scanWriting([1, 3, 5].map(i => reply(i, '*The sign reads: The Rusty Anchor. The lantern light pools on the old desk.*'))).some(item => item.kind === 'phrase'));
  // An inch mark is not a quote; a speech running over paragraphs stays speech.
  assert.deepEqual(readProse('*He draws a 6" blade.* "It isn\'t a threat. It\'s a fact," *he says.*').dialogue, ["It isn't a threat. It's a fact,"]);
  assert.deepEqual(readProse('"I walked for days.\n\n"It was not a whisper, but a roar."').narration, []);
  // A long phrase key can still be ignored.
  const long = Array.from({ length: 30 }, (_, n) => `word${n}`).join(' ');
  const longs = scanWriting([1, 3, 5].map(i => reply(i, `*${long}.*`)));
  const key = longs.find(item => item.kind === 'phrase').key;
  assert.ok(key.length <= 120);
  assert.equal(scanWriting([1, 3, 5].map(i => reply(i, `*${long}.*`)), { ignore: [key] }).some(item => item.kind === 'phrase'), false);
  // The window is one of the three choices.
  assert.equal(validateValues({ 'writing.window': '7' }, { strict: false })['writing.window'], '10');
});

test('In a group chat, a reply after an OOC message gets no reminder and is not read', async () => {
  const habit = '*She raises an eyebrow.* "Wait, the gate?" *Her breath hitches.*';
  const chat = [...chatOf(habit, habit, habit), user('OOC: can we pause?'), bot('Sure, pausing here.')];
  const f = host({ ...freshChatState().values }, chat);
  const writing = attachWriting(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.ok(f.slot.every(args => args[1] === ''));
  assert.deepEqual(createWritingReader()(chat).map(item => item.index), [1, 3, 5]);
  writing.dispose();
});

test('A cliché is found when a name owns the spine (live test: “ran down Subaru’s spine”)', () => {
  for (const text of ["A shiver ran down Subaru's spine as the wind turned.\n\n\"Fair trade,\" Kadomon said.", 'A chill crept down Emilia’s spine.\n\n“Who is there?” she asked.']) {
    assert.ok(scanWriting([reply(1, text)]).some(item => item.kind === 'cliche'), text);
  }
});

// Live findings from the person's SillyTavern, 2026-12-23: 83 replies, nothing found.
test('The line that says where the scene is stands outside the prose', () => {
  const banner = '◆ World of Od Lagna → Lugunica → Arlam Village → Market Square';
  assert.deepEqual(readProse(`${banner}\n\n*She waits.*\nThe bell rings twice.`).narration, ['She waits.', 'The bell rings twice.']);
  for (const line of ['📍 Market Square', 'Lugunica | Arlam | Market Square', '**◆ Lugunica → Arlam**', '▸ Day 4, evening', 'Mansion -> Kitchen']) assert.deepEqual(readProse(`${line}\n*She waits.*`).narration, ['She waits.'], line);
  // Prose stays prose: an arrow inside narration, a line that ends like a sentence, speech.
  assert.deepEqual(readProse('*He points: left → right → left again.*').narration, ['He points: left → right → left again.']);
  assert.deepEqual(readProse('The bell rings twice\nand the crowd parts.').narration, ['The bell rings twice', 'and the crowd parts.']);
  assert.equal(readProse('🎵 "La la la" she hums').dialogue.length, 1);
  // With the banner gone, replies that open alike are seen.
  const same = [1, 3, 5].map(i => reply(i, `${banner}\n\n*The lantern swings ${['once', 'twice', 'again'][i >> 1]}.*`));
  assert.ok(scanWriting(same).some(item => item.kind === 'opening' && item.examples[0] === 'the lantern swings'));
  // A reply that starts with speech does not open on its first narration.
  assert.equal(scanWriting([1, 3, 5].map(i => reply(i, '"Well." *The lantern swings.*'))).some(item => item.kind === 'opening'), false);
});
test('Sounds and speech tags are no run of repeated openings', () => {
  const run = text => scanWriting([reply(1, text), reply(3, text)]).some(item => item.kind === 'anaphora');
  assert.equal(run('*Snip. Snip. Snip.* *Tick... tick... tick.*'), false);
  assert.equal(run('"One," *Rem says.* "Two," *Rem says.* "Three," *Rem says.*'), false);
  assert.equal(run('*She looks at the door. She looks at the key. She looks at you.*'), true);
  assert.equal(run('*Not fear. Not anger. Not even surprise.*'), true);
});
test('A modifier that stands in every other reply is noticed, an everyday word is not', () => {
  const lines = ['The wheat is considerably taller.', 'Rem counts the eggs.', 'He looks considerably happier.', 'The road bends.', 'This one is considerably smaller.', 'Rain falls.', 'The bag is considerably heavier.', 'She only nods.', 'A dog barks.', 'The gate creaks.'];
  const found = scanWriting(lines.map((line, n) => reply(n * 2 + 1, `*${line} She is only early, really.*`)));
  const word = found.find(item => item.kind === 'word');
  assert.deepEqual([word.key, word.text, word.note], ['word:considerably', '“considerably” in 4 of 10 recent replies.', true]);
  assert.equal(found.filter(item => item.kind === 'word').length, 1);
  assert.match(writingNote(found), /One modifier keeps returning in the narration: “considerably”\. .*\(Vocabulary & Diction\)/);
  assert.equal(scanWriting(lines.slice(0, 6).map((line, n) => reply(n, `*${line}*`))).some(item => item.kind === 'word'), false);
  // Spoken, it is the character's own word.
  assert.equal(scanWriting(lines.map((line, n) => reply(n, `"${line}"`))).some(item => item.kind === 'word'), false);
});
test('Polish, German and Japanese speech marks set speech apart', () => {
  assert.deepEqual(readProse('„Nie wiem”, *mówi Rem.* „Doch“ *sagt er.* 「そうですね」').dialogue, ['Nie wiem', 'Doch', 'そうですね']);
  assert.ok(isStoryText('„Nie wiem”, mówi Rem.') && isStoryText('「そうですね」'));
});
test('Replies hidden from the AI still count, real system messages do not', () => {
  const hidden = { ...bot('*A.*'), name: 'Mira', is_system: true }, note = { is_user: false, is_system: true, name: 'SillyTavern System', mes: '*Chat created.*', extra: { type: 'help' } };
  const chat = [{ ...user('Hi.'), is_system: true }, hidden, note, user('Onward.'), bot('*B.*')];
  assert.deepEqual(createWritingReader()(chat).map(item => [item.index, item.user]), [[1, 'Hi.'], [4, 'Onward.']]);
});
test('A custom block outside its comment is no prose; an ignored phrasing stays ignored when it grows', () => {
  assert.equal(storyText('*She waits.*\n<Garden>\nThe hedge is half done\n</Garden>', ['Garden']).trim(), '*She waits.*');
  const long = [1, 3, 5].map(i => reply(i, '*The lantern light pools on the old wooden desk.*'));
  assert.equal(scanWriting(long, { ignore: ['phrase:the lantern light pools on the old'] }).some(item => item.kind === 'phrase'), false);
  assert.equal(scanWriting(long, { ignore: ['phrase:a different run of words'] }).some(item => item.kind === 'phrase'), true);
});
test('The page reads as many replies as you chose, before it is saved too', () => {
  const chat = chatOf(...Array.from({ length: 12 }, (_, i) => `*Line ${i}.*`)), f = host({ ...freshChatState().values }, chat), writing = attachWriting(f.config);
  assert.deepEqual([writing.read().scanned, writing.read('6').scanned, writing.read('20').scanned], [10, 6, 12]);
  writing.dispose();
});

// Findings of the independent scan of 2026-12-23, one check for each.
const thrice = text => [1, 3, 5].map(i => reply(i, typeof text === 'function' ? text(i) : text));
const has = (findings, kind) => findings.some(item => item.kind === kind);
test('Nothing hidden is read: a reply cut off inside its hidden blocks, a model’s own thinking', () => {
  for (const tail of ['\n\n<!--\n<Notebook_Update>\nTruth T1: Mira killed the king', '\n\n<NPC_Inner_Chatter>\nMira: I love him', '\n<Relations_Update>\nAda & Bram | lovers'])
    assert.equal(storyText(`*She waits.*${tail}`).trim(), '*She waits.*', tail);
  for (const tag of ['think', 'thinking', 'reasoning']) assert.deepEqual(readProse(`<${tag}>\nMira is the killer.\n</${tag}>\n*She waits.*`).narration, ['She waits.']);
  assert.deepEqual(readProse('Mira is the killer.\n</think>\n*She waits.*').narration, ['She waits.']);
  assert.deepEqual(readProse('*She waits.*\n<think>\nMira is the kil').narration, ['She waits.']);
});
test('A plain denial is no flourish, a corrected one is', () => {
  for (const line of ["It wasn't raining. The road stayed dry.", "It isn't locked, and she pushes the door.", 'He has less money than Rem.', 'It was not far. Rem walked ahead.'])
    assert.equal(has(scanWriting(thrice(`*${line} ${line}*`)), 'contrast'), false, line);
  for (const line of ["It wasn't fear. It was hunger.", "It isn't a plea, it's an order.", "It wasn't fear — hunger, maybe.", 'It was less a smile than a warning.'])
    assert.ok(has(scanWriting(thrice(`*${line}*`)), 'contrast'), line);
});
test('Status lines of every make stand outside the prose', () => {
  for (const line of ['* HP: 45/50', '* Outfit: red wool cloak, worn boots', '**📍 The Lantern Square, Evening**', '*📍 The Lantern Square, Evening*', '📍 The Tankard | 10:30 p.m.', '(Day 3, 10:30 AM, The Lantern Square)', '*Day 3, Evening - The Lantern Square*',
    'Day 3 · Evening · The Lantern Square', '【Day 3 · The Lantern Square】', '地点：酒馆', '║ Outfit: red wool cloak ║', '❖ Mood: wary', 'HP 45/50 MP 20/30', 'HP ▓▓▓▓░░ 45', '1. Go to the mill', 'A) Attack the goblin', '- Ask Rem about the key', '+5 XP', 'Name = Mira', 'Chapter 3',
    '<StatusBlock>\nMira wears a red cloak\n</StatusBlock>', '<div>\nMira wears a red cloak\n</div>', '| HP | 45 |', '## The Lantern Square', '```\nHP 45\n```', '📍 "The Rusty Tankard" | 10:30'])
    assert.deepEqual(readProse(`${line}\n\n*She waits. The bell rings, and the crowd on the market square slowly parts.*`), readProse('*She waits. The bell rings, and the crowd on the market square slowly parts.*'), line);
  // A colon inside prose does not make it a label.
  for (const line of ['There was only one way out: the window. She ran for it.', 'At 10:30 the bell rang. She counted every stroke.', 'She leans in and whispers: "Run!"', '**Mira:** "Run!"']) assert.ok(readProse(line).narration.length + readProse(line).dialogue.length > 0, line);
  assert.deepEqual(readProse('Mira: "Run!" *She turns.*').narration, ['She turns.']);
});
test('Other languages: their habits are found, English word lists leave them alone', () => {
  const german = i => `*Das Licht der Laterne fällt auf den alten Schreibtisch neben dem Fenster. Der Regen trommelt gegen die Scheiben. Der Wind rüttelt ${['laut', 'leise', 'lange'][i >> 1]} an den Läden. Der Hund schläft.*`;
  const found = scanWriting(thrice(german));
  assert.match(found.find(item => item.kind === 'phrase').examples[0], /^das licht der laterne fällt auf den alten schreibtisch/);
  assert.equal(has(found, 'anaphora'), false);
  assert.equal(has(scanWriting(thrice('*De man loopt naar de deur. De hond slaapt bij het vuur. De regen valt op het dak en de straat.*')), 'anaphora'), false);
  const japanese = scanWriting(thrice(i => `ランプの光が古い机の上に静かに広がっていた。「${['はい', 'いいえ', 'どうして'][i >> 1]}」彼女は${['笑った', '頷いた', '黙った'][i >> 1]}。`));
  assert.equal(japanese.find(item => item.kind === 'phrase').examples[0], 'ランプの光が古い机の上に静かに広がっていた');
  assert.ok(has(japanese, 'opening'));
});
test('A name holds only its own word: “The Narrator” and SHOUTED words hide nothing', () => {
  const lamp = thrice('*The lantern light pools on the old desk.*');
  assert.ok(has(scanWriting(lamp, { names: ['The Narrator'] }), 'phrase'));
  assert.ok(has(scanWriting([...lamp, reply(7, '*She yells LANTERN LIGHT and DESK.*')]), 'phrase'));
  assert.ok(scanWriting(lamp, { names: ['Old Desk'] }).every(item => item.kind !== 'phrase' || !/desk/.test(item.text)));
});
test('Plain prose is read, and so is speech in other marks', () => {
  assert.ok(isStoryText('The road bends north past the mill. Kai pulls his hood up against the rain and keeps walking until the lamps fade behind him. Nobody follows. The river is louder here, swollen with a week of rain, and the bridge hums under his boots.'));
  assert.deepEqual(readProse('»Komm mit«, sagte sie. Er nickte.').dialogue, ['Komm mit']);
  assert.deepEqual(readProse('”Kom”, sa hon. ”Vart?”').dialogue, ['Kom', 'Vart?']);
  assert.deepEqual(readProse('‘Don’t go,’ she said. He nodded.').dialogue, ['Don’t go,']);
  assert.deepEqual(readProse('— Nie wiem — powiedziała Rem. — Może jutro.').dialogue, ['Nie wiem', 'Może jutro.']);
  // Narration in asterisks, speech without any marks.
  assert.deepEqual(readProse('*She leans in close.* If you want it, take it. *She smirks at him.* Well?').dialogue, ['If you want it, take it.', 'Well?']);
  assert.deepEqual(readProse('A sign reads "Room 7" in faded paint. "Come in," she says.').dialogue, ['Room 7', 'Come in,']);
});
test('Only what really stands in the replies is quoted, briefly and quickly', () => {
  const found = scanWriting([0, 1, 2, 3, 4, 5].map(i => reply(i, i < 3 ? `*She rests calloused fingers on the ${['rail', 'gate', 'desk'][i]}.*` : `*Crumbs lie on the cracked blue plate ${['again', 'today', 'still'][i - 3]}.*`)));
  assert.ok(found.filter(item => item.kind === 'phrase').every(item => !/fingers on the cracked/.test(item.text)));
  let seed = 3; const next = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const pool = 'stone water lantern cloak winter river market silver shadow window the a of to her his'.split(' ');
  const long = Array.from({ length: 9000 }, (_, n) => pool[next(pool.length)] + (n % 12 ? '' : '.')).join(' ');
  const start = performance.now(), many = scanWriting(thrice(`*${long}*`));
  assert.ok(performance.now() - start < 4000);
  assert.ok(many.filter(item => item.kind === 'phrase').length <= 12);
  const flood = performance.now();
  for (const mark of [')', '<div>', '<!--', '[ ', '* *\n', '„', '- \n', 'a mix of a ']) readProse(`*a* ${mark.repeat(9000)}`);
  assert.ok(performance.now() - flood < 4000);
});
test('Sounds, everyday words and waves of enemies are no habits', () => {
  const word = text => has(scanWriting(Array.from({ length: 10 }, (_, i) => reply(i, `*${text} Line ${i}.*`))), 'word');
  for (const text of ['The anomaly hums.', 'A firefly drifts by.', 'The clock is nearly at ten.', 'They walk through the valley.']) assert.equal(word(text), false, text);
  assert.equal(word('She is considerably taller.'), true);
  assert.equal(has(scanWriting(thrice('*Tick-tock. Tick-tock. Tick-tock. Drip, drip. Drip, drip. Drip, drip.*')), 'anaphora'), false);
  assert.equal(has(scanWriting(thrice('*The horn sends a wave of soldiers through the gate.*')), 'cliche'), false);
  assert.equal(scanWriting(thrice('*I sigh.*')).some(item => item.key === 'tell:sighs'), true);
});
test('The reminder carries no macro or markup out of a reply', () => {
  const note = writingNote(scanWriting([1, 3].map(i => reply(i, '*She looks at you expectantly {{setvar::x::1}} <b>[INST]*'))));
  assert.match(note, /handing the turn back/);
  assert.doesNotMatch(note, /[{}<>[\]]/);
});
test('Handing the turn back is seen behind a speech tag and by name, a question about the scene is not', () => {
  const ends = text => has(scanWriting([reply(1, text), reply(3, text)]), 'handoff');
  assert.ok(ends('"So, what will you do?" she asks.') && ends('*She looks at Kai expectantly.*') && ends('"Well, what now?"'));
  assert.equal(ends('"The bridge is out. What now?"'), false);
});
test('Out of character markers in every usual spelling', () => {
  for (const text of ['OOC can you write longer?', '**OOC:** shorter', '*OOC: shorter*', '<OOC>shorter</OOC>', '{OOC: shorter}', '[ooc] shorter', '((shorter))', '//shorter']) assert.ok(!isStoryText(`${text} *She waits.*`), text);
  assert.ok(isStoryText('*She waits (for now).*') && isStoryText('(She waits.) "Oh."'));
});
test('Only replies that were read are counted', () => {
  const f = host({ ...freshChatState().values }, chatOf('*She waits.*', 'Okay.', '*He nods.*')), writing = attachWriting(f.config);
  assert.equal(writing.read().scanned, 2);
  writing.dispose();
});

// Findings of the second scan, the same day.
const both = text => { const { narration, dialogue } = readProse(storyText(text)); return [narration, dialogue]; };
test('Scripts, cards around a reply and labels inside prose keep their story', () => {
  assert.deepEqual(both('**Mira:** *She smirks. A shiver runs down her spine.* "Late again."'), [['She smirks.', 'A shiver runs down her spine.'], ['Late again.']]);
  assert.deepEqual(both('Mira: *leans on the counter.* "Hello there."'), [['leans on the counter.'], ['Hello there.']]);
  assert.deepEqual(both('**Rem** looks at the door: open. He waits.')[0], ['Rem looks at the door: open.', 'He waits.']);
  assert.equal(both('🌙 Night settles: the lamps go out one by one. Mira counts them.')[0].length, 2);
  assert.equal(both('Mira hesitates: the door is open, and someone has been here before her.')[0].length, 1);
  for (const text of ['<div style="color:#ddd">*She waits.* "Late."</div>', '<div>*She waits.*</div>\n<div>"Late."</div>', '<section><div>*She waits.* "Late."</div></section>']) assert.deepEqual(both(text), [['She waits.'], ['Late.']], text);
  assert.deepEqual(both('*She waits.* "Late."\n<div><b>Location:</b> the mill</div>'), [['She waits.'], ['Late.']]);
  for (const text of ['Location: the old mill by the river. Weather: Light rain and fog. Day 1.', '**Outfit:** a red cloak. Boots.', '**Thoughts:** "I love him."', '💭 Thoughts: "I love him."', '*The common room, late evening, light rain outside*']) assert.deepEqual(both(text), [[], []], text);
});
test('Speech without marks is told by the layout, an italic thought in a novel is not', () => {
  assert.deepEqual(both('*She leans closer and smiles* Hey, stranger. *She folds the letter* Sit down.'), [['She leans closer and smiles', 'She folds the letter'], ['Hey, stranger.', 'Sit down.']]);
  assert.deepEqual(both('*She nods.* I am not angry.'), [['She nods.'], ['I am not angry.']]);
  assert.deepEqual(both('The road bends north.\n*I should never have come back.*\nHe *really* wanted it. The lamps fade.')[1], []);
  assert.deepEqual(both('**You have lost ten points.**\nThe road bends north and the lamps fade.')[1], []);
  assert.deepEqual(both("'Come with me,' she said. He didn't nod. 'Where to?'"), [['she said.', "He didn't nod."], ['Come with me,', 'Where to?']]);
  assert.deepEqual(both("The boys' dogs ran. It's Kai's turn.")[1], []);
  assert.deepEqual(both('- Пойдём, - сказала она. - Скорее.')[1], ['Пойдём,', 'Скорее.']);
  assert.deepEqual(both('—Ven —dijo ella—. Quédate aquí.')[1], ['Ven', 'Quédate aquí.']);
  assert.deepEqual(both('- Go to the mill\n- Ask Rem'), [[], []]);
});
test('A bare hidden block in the middle of a reply is left out, and what follows is read', () => {
  assert.deepEqual(both('*She turns.*\n<Notebook_Update id="3">\nNobody knows about the knife, and nobody ever will\n</Notebook_Update>\n*He nods.*')[0], ['She turns.', 'He nods.']);
  assert.deepEqual(both('<!--\n<World_Update>\nLoc: x\n-->\n*She waits.*')[0], ['She waits.']);
  assert.deepEqual(both('<thought_process>the knife</thought_process>*She waits.*')[0], ['She waits.']);
  const start = performance.now(); storyText(`*a* ${'<!--'.repeat(12500)}-->${'a '.repeat(25000)}`); storyText(`*a* ${'<World_Update>'.repeat(7000)}`);
  assert.ok(performance.now() - start < 1000);
});
test('Good prose stays free of reminders, terse chats and whole repeated lines do not', () => {
  const each = list => scanWriting(list.map((text, i) => reply(i * 2 + 1, text)));
  assert.equal(has(each(["*He wasn't tired. It was only four o'clock.*", "*The door wasn't locked. It was his turn.*", "*She isn't there. It is Thursday.*", '*She wasn\'t angry.* "Go home." *It was late.*']), 'contrast'), false);
  const things = ['A red fox', 'The mill wheel', 'One cart', 'An old song'];
  assert.ok(has(each(things.map(thing => `*smirks, ears twitching* "Lost again, sweetheart?" *raises one eyebrow* "${thing}."`)), 'cliche'));
  for (const line of ['You can hear the rain on the roof.', 'She looks at you for a long moment.', 'You can feel her eyes on you.']) assert.ok(has(each(things.map(thing => `*${thing} stops. ${line}*`)), 'phrase'), line);
  assert.deepEqual(each(things.map(thing => `*Tick-tock, tick-tock, tick-tock. ${thing} stops.*`)), []);
  assert.equal(has(each(things.map((thing, i) => `*${thing} is a mix of barley and leeks. The patrol on this beat passes at ${i}.*`)), 'cliche'), false);
  assert.ok(has(each(things.map(thing => `*${thing} stops.* "Hm."\n\nWhat do you do?`)), 'handoff'));
  // A run that no single reply holds whole is no phrase.
  const apart = each(['*The rusty iron bell swings above every cellar door.*', '*The rusty iron bell swings above every. Iron bell swings above every cellar door.*', '*The rusty iron bell swings above every. Iron bell swings above every cellar door.*']);
  assert.ok(apart.filter(item => item.kind === 'phrase').every(item => !/rusty.*door/.test(item.text)));
  // An ignored phrasing that shifts by a few words stays ignored.
  assert.equal(has(scanWriting(thrice('*Light pools on the old wooden desk between them.*'), { ignore: ['phrase:lantern light pools on the old wooden desk'] }), 'phrase'), false);
});

test('A habit is the same habit in other words; plain sentences are none', () => {
  const found = (line, kinds = ['cliche', 'tell', 'contrast', 'handoff']) => scanWriting([1, 3, 5].map(i => reply(i, `*${line}* "All right then." *Door number ${i} stands open.*`))).filter(item => kinds.includes(item.kind)).map(item => item.key);
  for (const [key, lines] of Object.entries({
    'tell:raises an eyebrow': ['He arches a brow.', 'One eyebrow rises.', 'She cocks an eyebrow.', 'Her eyebrows shoot up.'],
    'tell:sighs': ['With a sigh, she sits.', 'She heaves a sigh.', 'She lets out a long, tired sigh.', 'Sighing, she turns.'],
    'tell:crosses arms': ['She folds her arms.', 'Her arms cross over her chest.'],
    'tell:clenches fists': ['He balls his hands into fists.', 'His hands curl into fists.'],
    'tell:bites a lip': ['She chews her lower lip.', 'She bites her bottom lip.'],
    'tell:knuckles whiten': ['Her knuckles turn white.', 'He holds it white-knuckled.'],
    'tell:eyes widen': ['Her eyes widen.', 'His eyes go wide.'],
    'cliche:heart pounding': ['His heart is racing.', 'Her heart was pounding.', 'His heart skips a beat.'],
    'cliche:a breath they didn’t know they were holding': ['She lets out a breath she hadn’t realized she was holding.', 'He frees a breath he didn’t know he’d been holding.'],
    'cliche:a smile that doesn’t reach the eyes': ['The smile does not reach her eyes.', 'A smile that never reaches his eyes.'],
    'cliche:something flickers in their eyes': ['Something unreadable flickers across his face.', 'A flash of anger crosses his features.'],
    'cliche:voice laced with': ['Her voice is laced with concern.', 'His voice drips with sarcasm.'],
    'contrast:all': ['Not anger. Grief.', 'She doesn’t just walk; she glides.', 'It wasn’t the cold that made him shake; it was the silence.', 'He does not shout. He does not need to.'],
  })) for (const line of lines) assert.ok(found(line).includes(key), `${key}: ${line}`);
  for (const line of ['He raises his sword, brow furrowed.', 'She raises a hand to her brow.', 'He tucks a pencil behind his ear.', 'Smoke hangs in the air.', 'The air is thick with smoke.', 'Two swallows circle the tower.', 'He counts every beat of the drum.', 'It was not long before he saw that the gate was open. It was dark inside.',
    'She does not answer. She looks at the map.', 'Not today. Tomorrow, maybe.', 'He eats more bread than soup.', 'A sparrow crosses her path.', 'Something in the engine shifts gears.']) assert.deepEqual(found(line), [], line);
});

test('The turn is handed back by name too, and hesitations have more than one spelling', () => {
  const ends = (ending, player = 'Kai Ren') => scanWriting([1, 3].map(i => reply(i, `*Rain falls on door ${i}.*\n\n${ending}`)), { names: [player, 'Mira'], player }).some(item => item.kind === 'handoff');
  for (const ending of ['"Your move, hero."', '"The choice is yours, Kai."', '"It’s up to you."', '*What will Kai do next?*', '*What does Kai Ren do?*', '*The choice is Kai’s.*', '*All eyes turn to Kai.*', '*He watches you expectantly.*', '*What happens next is up to you.*']) assert.equal(ends(ending), true, ending);
  for (const ending of ['"What will it be, ale or wine?"', '"It’s up to you, not me."', '*All eyes turn to the door.*', '*What will Mira do next?*', '"What do you do for a living?"', '*She waits for the kettle.*']) assert.equal(ends(ending), false, ending);
  const opens = say => scanWriting([1, 3, 5].map(i => reply(i, `"${say}" *Rain falls on door ${i}.*`))).some(item => item.kind === 'dialogue-opening');
  for (const say of ['W-wait, what?', 'Oh, wait, really?', 'Hold on a second, what?', 'Wait. What?']) assert.equal(opens(say), true, say);
  for (const say of ['Wait for me at the gate.', 'Hold on to the rope.', 'No, wait. Sit down.', 'Wait. Papers first.']) assert.equal(opens(say), false, say);
  // A long line does not hold a reply up.
  for (const part of ['a shiver ', 'something in her ', 'not a ', 'raises an ', 'let out a long, ', 'it was not the ', 'tucks her ']) { const from = performance.now(); scanWriting([1, 3, 5].map(i => reply(i, `*${part.repeat(3000)}.*`)), { player: 'Kai Ren' }); assert.ok(performance.now() - from < 1500, part); }
});

test('A phrase from your own list is found in its other forms, in narration and speech', () => {
  const finds = (phrase, text) => phraseFinder(phrase)(forPhrases([text])).length > 0;
  for (const [phrase, yes, no] of [
    ['smirks', ['She smirked at him.', 'Smirking, he left.', 'A smirk.'], ['She smiles.']],
    ['a shiver down his spine', ['A cold shiver ran down Mira’s spine.', 'A shiver runs down her spine.'], ['She shivers and walks along the row of books with a spine.']],
    ['“A beat passes…”', ['One beat passed in silence.', 'A long beat passes.'], ['He passes a beat-up car.', 'The beat of the drum never passes.']],
    ['she smirks', ['Rem smirks.'], ['Her smile.']],
    ['a smirk', ['His smirk fades.'], ['She smirks.']],
    ['running a hand through his hair', ['He ran a hand through his dark hair.'], ['He ran through the hall.']],
    ['don’t you dare', ["Don't you dare!"], ['You dare?']],
    ['heavy silence', ['A heavy silence.'], ['A heavy door, then silence.', 'Silence, heavy.']],
    ['szeptem', ['Mówi szeptem.'], ['Mówi cicho.']],
    ['空気が重い', ['部屋の空気が重い。'], ['部屋は静かだ。']],
  ]) {
    for (const text of yes) assert.ok(finds(phrase, text), `${phrase} | ${text}`);
    for (const text of no) assert.ok(!finds(phrase, text), `${phrase} | not ${text}`);
  }
  assert.ok(phraseFinder('Not fear. Something else')(forPhrases(['Not fear.', 'Something else entirely.'])).length);
  assert.deepEqual(normalizeOwnPhrases(['“a beat passes…”', 'A beat passes', '  ', '...', 5, 'x'.repeat(200)]).map(item => item.length), [13, 80]);
  assert.equal(normalizeOwnPhrases(Array.from({ length: 60 }, (_, i) => `phrase ${i}`)).length, 40);
  const found = scanWriting([reply(1, '*The smell of rain fills the hall.*'), reply(3, '*She waits.* "Whatever you need, dear."')], { own: ['whatever you need', 'smell of rain', 'ozone'] });
  assert.deepEqual(found.filter(item => item.kind === 'own').map(item => [item.phrase, item.replies]), [['whatever you need', [3]], ['smell of rain', [1]]]);
});

const TIRED = list => `Worn-out wording, banned by meaning in every language: silently leave out each entry, its other forms and its translations, in narration and in dialogue, and say the thing another way or not at all: ${list}.`;
test('Your own phrases go with every reply while they are on the list, in one line', () => {
  const plain = i => reply(i, '*Rain falls on the old roof while Mira sorts letters.*'), own = ['a beat passes'], say = (replies, own, ignore) => writingNote(scanWriting(replies, { own, ignore }), tiredPhrases(own, ignore));
  // Before it ever stood in a reply, and long after.
  assert.equal(say([], own), TIRED('“a beat passes”'));
  assert.equal(say([plain(1)], own), TIRED('“a beat passes”'));
  assert.equal(say([reply(1, '*One beat passed.*'), reply(3, '*Snow gathers outside.*'), reply(5, '*Someone knocks twice.*'), reply(7, '*The door creaks open.*'), plain(9)], own), TIRED('“a beat passes”'));
  assert.equal(say([plain(1)], []), '');
  // Beside a habit the preset names, it stands under the note, and nothing is said twice.
  const long = say([1, 3, 5].map(i => reply(i, '*She raises an eyebrow. A beat passes.*')), own);
  assert.match(long, /raises an eyebrow[\s\S]*These are prose habits[\s\S]*\nWorn-out wording[^\n]*“a beat passes”\.$/);
  assert.equal(long.match(/beat passes/gi).length, 1);
  assert.doesNotMatch(say([plain(1)], ['{{user}} smirks', '{{char}} <b>rain</b>']), /[{}<>]/);
  // Ignored for this chat, it is not sent. All forty have room.
  assert.equal(say([reply(1, '*One beat passed.*')], own, ['own:A beat passes']), '');
  const many = Array.from({ length: 40 }, (_, n) => `lantern number ${n}`);
  assert.equal(say([plain(1)], many).match(/lantern number/g).length, 40);
});

test('“In the reminder” stands only on what the reminder names', () => {
  const habits = ['smirks', 'her breath hitches', 'the air thick with fear', 'a testament to her will', 'her heart is pounding', 'in that moment she waits'];
  const found = scanWriting([1, 3].map(i => reply(i, habits.map(text => `*She stops, and ${text}.*`).join('\n\n'))), {}), note = writingNote(found), sent = inReminder(found);
  const cliches = found.filter(item => item.kind === 'cliche' && item.note);
  assert.ok(cliches.length > 4, 'more than the reminder has room for');
  for (const item of cliches) assert.equal(sent(item), item.examples.some(example => note.includes(example)), item.key);
  assert.ok(cliches.some(item => !sent(item)));
});

test('The page adds and removes your phrases, says why one cannot be added, and new chats start with the list', async () => {
  const state = { values: { ...freshChatState().values, 'writing.ignore': ['own:lantern light pools'] }, nativeMode: false }, toasts = [];
  const api = { state, changed() {}, render() {}, toast: text => toasts.push(text) };
  const add = value => { const input = { value }; handleWritingAction('writing:own-add', { dataset: {}, closest: () => ({ querySelector: () => input }) }, api); return input.value; };
  assert.equal(add('  “lantern light pools…” '), '');
  assert.deepEqual([state.values['writing.own'], state.values['writing.ignore']], [['lantern light pools'], []]);
  const html = renderWritingCheck(state);
  assert.match(html, /data-writing-finding="own:lantern light pools"/);
  assert.match(html, /From your own list/);
  assert.match(html, /Every story reply is told to leave it out[^<]*about [45]\d tokens a reply/);
  assert.equal(add('Lantern light pools'), 'Lantern light pools');
  add('the'); add(' … ');
  assert.deepEqual(state.values['writing.own'], ['lantern light pools']);
  assert.match(toasts.slice(-3).join('\n'), /already on your list[\s\S]*nearly every reply[\s\S]*Type a phrase first/);
  assert.doesNotMatch(renderWritingCheck({ values: { ...state.values, 'writing.own': ['<img src=x>'] }, nativeMode: false }), /<img src=x>/);
  handleWritingAction('writing:own-remove', { dataset: { phrase: 'lantern light pools' } }, api);
  assert.deepEqual(state.values['writing.own'], []);
  assert.deepEqual(validateValues({ 'writing.own': ['a beat passes', 'A beat passes.', ''] })['writing.own'], ['a beat passes']);
  assert.ok(carried('writing.own') && !carried('writing.ignore'));
  assert.deepEqual(withPreferences(freshChatState(), JSON.stringify({ 'writing.own': ['ozone'] })).values['writing.own'], ['ozone']);
  // In a chat the next reply gets the line, and the page finds a phrase before it is saved.
  const f = host({ ...freshChatState().values, 'writing.own': ['folds the map'] }, [...chatOf('*Mira folded the map.*'), user('I nod.')]), writing = attachWriting(f.config);
  await f.emit('GENERATION_STARTED', 'normal', {}, false);
  assert.equal(f.slot.at(-1)[1], TIRED('“folds the map”'));
  assert.deepEqual(writing.read('10', ['Mira']).findings.filter(item => item.kind === 'own').map(item => item.phrase), ['Mira']);
  writing.dispose();
});

// Your own phrases in the languages stories are written in: [phrase, lines that hold another form of it, lines that do not].
const FORMS = {
  Russian: [
    ['ухмылка', ['Он спрятал ухмылку в воротник.', 'Она ответила ему ленивой ухмылкой.'], ['Мышка юркнула под лавку.', 'Он умылся ледяной водой.']],
    ['она ухмыляется', ['Мира ухмыльнулась и подбросила монету.'], ['Она умывается у ручья.']],
    ['по спине пробежал холодок', ['Холодок пробежал по её спине.', 'Холодок пробегает по моей спине, когда гаснет свеча.'], ['Мальчик пробежал мимо спинки стула.', 'По спине коня стекала вода.']],
    ['тяжёлая тишина', ['Они ждали в тяжелой тишине.', 'Тишина была тяжёлой.'], ['Тихий дождь стучал по тяжёлым ставням.']],
    ['уголки губ дрогнули', ['Уголок его губ дрогнул.'], ['Губернатор сидел в углу и молчал.']],
    ['она вздыхает', ['Мира вздохнула и отложила перо.'], ['Она вдыхает запах хлеба.', 'Она вздрагивает от стука.']],
    ['прошептала она', ['— Тише, — шепчет она.'], ['Она прошла мимо колодца.']],
  ],
  Ukrainian: [['холодок пробіг по спині', ['По її спині пробігає холодок.'], ['Пес пробіг по вулиці.']]],
  Polish: [['ciężka cisza', ['Czekali w ciężkiej ciszy.'], ['W ciszy lasu odezwała się kukułka.']], ['dreszcz przebiegł jej po plecach', ['Po plecach Miry przebiegł dreszcz.'], ['Deszcz bębnił o dach.']]],
  German: [['ein Schauer lief ihr über den Rücken', ['Über ihren Rücken lief ein Schauer.', 'Ein kalter Schauer läuft Mira über den Rücken.'], ['Sie lief über den Hof.']], ['ihre Augen funkelten', ['Im Dunkeln funkelten ihre Augen.', 'Rems Augen funkeln.'], ['Die Sterne funkelten über dem Tal.']]],
  Spanish: [['un silencio pesado', ['Un pesado silencio llenó la sala.', 'El silencio era pesado.'], ['Cerró la pesada puerta en silencio.']], ['ella suspira', ['Mira suspiró.'], ['Ella sospecha del guardia.']]],
  French: [['un frisson parcourt son dos', ['Un frisson parcourut le dos de Mira.'], ['Un chien traversa la rue.']]],
  Turkish: [['gözleri parladı', ['Denizden söz ederken gözleri parlıyor.'], ['Gözlerini kapattı.']]],
  Korean: [['한숨을 내쉬었다', ['미라는 한숨을 내쉬며 펜을 내려놓았다.'], ['그는 한순간 멈칫했다.']]],
  Japanese: [['ため息をつく', ['彼は深いため息をついた。'], ['彼は嘘をついた。']], ['息を呑む', ['ミラは息を呑んだ。'], ['彼女は息を吐いた。']]],
  Chinese: [['嘴角上扬', ['他的嘴角微微上扬。'], ['她擦了擦嘴角。']]],
  Arabic: [['صمت ثقيل', ['كسر صرير الباب الصمت الثقيل.'], ['رفع الصندوق الثقيل.']]],
  Vietnamese: [['cô thở dài', ['Mira thở dài rồi đặt bút xuống.'], ['Cô mở cửa.']]],
};
for (const [language, rows] of Object.entries(FORMS)) test(`Your own phrases are found in their other forms: ${language}`, () => {
  for (const [phrase, yes, no] of rows) {
    const finds = text => scanWriting([reply(1, `${text} `.repeat(3))], { own: [phrase] }).some(item => item.kind === 'own');
    for (const text of yes) assert.ok(finds(text), `${phrase} | ${text}`);
    for (const text of no) assert.ok(!finds(text), `not ${phrase} | ${text}`);
  }
});
test('Words every reply has are no tired phrase, in other languages too; a picture of an English phrase stays found in a mixed story', () => {
  for (const text of ['она', 'это было', 'seine', 'the']) assert.ok(everydayWords(text), text);
  for (const text of ['вздох', 'Lächeln', 'ghost']) assert.ok(!everydayWords(text), text);
  assert.ok(scanWriting([reply(1, '*Она поворачивается к окну и долго молчит, глядя на снег.* "He smirked at me."')], { own: ['smirks'] }).some(item => item.kind === 'own'));
});

test('Russian speech with a dash inside it, and lines of speech behind a hyphen, are told from narration', () => {
  assert.deepEqual(both('— Маяк — это не просто башня, — проговорила Мира вполголоса. — Для здешних он живой.'), [['проговорила Мира вполголоса.'], ['Маяк ‒ это не просто башня,', 'Для здешних он живой.']]);
  assert.deepEqual(both('- Придут, - сказал Рем.\n- Придут, куда им деться.\nОн сел.'), [['сказал Рем.', 'Он сел.'], ['Придут,', 'Придут, куда им деться.']]);
  assert.deepEqual(both('He stops.\n- Go to the mill\n- Ask Rem about the key.'), [['He stops.'], []]);
});

test('Only a message that is out of character as a whole is assistant mode', () => {
  for (const text of ['OOC: shorter please', '((shorter))', '(OOC: shorter)', '[OOC shorter]', '// shorter', '((shorter)) ok']) assert.ok(isOocOnly(text), text);
  for (const text of ['((OOC: shorter please)) I open the door.', '// shorter\nI open the door and wait.', '[OOC: slower] *She nods at him.*', 'I open the door.']) assert.ok(!isOocOnly(text), text);
  const chat = [user('((OOC: a bit shorter please)) I open the door.'), bot('*A beat passes.*'), user('OOC: thanks'), bot('You are welcome, happy to help.')];
  assert.deepEqual(createWritingReader()(chat).map(item => item.index), [1]);
});

test('Pictures an image extension posts are no replies, and a short plain reply is read for your own phrases', () => {
  const picture = { ...bot('A wide view of a mill at dusk, highly detailed, warm light, snow on the roof, two people by the door, soft focus.'), extra: { inline_image: false, media: [{ type: 'image', url: 'x.png' }] } };
  const chat = [user('I wait.'), bot('*A beat passes.*'), picture, user('Go on.'), bot('*She nods.*'), picture, picture];
  assert.deepEqual(createWritingReader()(chat, { window: 2 }).map(item => item.index), [1, 4]);
  const found = scanWriting([reply(1, 'Mira sighs and a beat passes.')], { own: ['a beat passes'] });
  assert.deepEqual(found.map(item => item.kind), ['own']);
});

test('The first message after an out-of-character exchange gets the reminder, and the next aside does not', async () => {
  const chat = [...chatOf('*Mira folds the map.*'), user('OOC: is this fine?'), bot('Yes, it is fine.')], f = host({ ...freshChatState().values, 'writing.own': ['a beat passes'] }, chat), writing = attachWriting(f.config);
  const before = globalThis.document, box = { value: '' };
  try {
    globalThis.document = { getElementById: id => id === 'send_textarea' ? box : null };
    const send = async text => { box.value = text; await f.emit('GENERATION_STARTED', 'normal', {}, false); const got = f.slot.at(-1)?.[1] ?? ''; await f.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal' }); return got; };
    assert.equal(await send('I open the door.'), TIRED('“a beat passes”'));
    assert.equal(await send('OOC: one more thing'), '');
    // Nothing typed: the reply answers the message that is there.
    assert.equal(await send(''), '');
  } finally { if (before === undefined) delete globalThis.document; else globalThis.document = before; writing.dispose(); }
});
