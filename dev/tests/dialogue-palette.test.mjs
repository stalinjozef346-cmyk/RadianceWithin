// Dialogue Colors: the palette chosen on the page reaches each story reply.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attachDialoguePrompt, createColorsReader, palettePrompt, paletteRows, parseColorsReply } from '../extension/native-dialogue.js';
import { renderDialogueColors } from '../extension/ui/dialogue-colors.js';
import { stripHiddenHistory } from '../extension/history-filter.js';

const assignments = [
  { id: 'a', name: 'Emilia', color: '#c8b5f1', avoid: 'red', traits: '' },
  { id: 'b', name: 'Left Gate Guard', color: '#9CC5FF', avoid: '', traits: '' },
  { id: 'c', name: '', color: '#FFFFFF' },
  { id: 'd', name: 'Broken', color: 'blue' },
];

test('The palette prompt lists each named speaker and their exact color while Dialogue Colors is on', () => {
  assert.equal(palettePrompt({ 'addons.color': false, 'dialogueColors.assignments': assignments }), null);
  // On with nothing chosen yet: the story still picks and reports colors.
  const empty = palettePrompt({ 'addons.color': true, 'dialogueColors.assignments': [] });
  assert.match(empty, /No speaker has a color yet/);
  assert.match(empty, /<Colors_Update>\nName = #RRGGBB\n<\/Colors_Update>/);
  const text = palettePrompt({ 'addons.color': true, 'dialogueColors.assignments': assignments });
  assert.match(text, /^<Dialogue_Colors>/);
  assert.match(text, /- Emilia: <font color="#C8B5F1"> \(never red\)/);
  assert.match(text, /- Left Gate Guard: <font color="#9CC5FF">\n/);
  assert.doesNotMatch(text, /Broken|#FFFFFF/);
});

test('Each story reply gets the palette at depth zero, and it is cleared once the prompt is built', async () => {
  const handlers = new Map(), prompts = [];
  const eventSource = { on: (type, fn) => handlers.set(type, [...(handlers.get(type) ?? []), fn]), removeListener: (type, fn) => handlers.set(type, (handlers.get(type) ?? []).filter(item => item !== fn)) };
  const chat = [];
  const ctx = { eventSource, eventTypes: { GENERATION_STARTED: 'gs', CHAT_COMPLETION_SETTINGS_READY: 'ready', CHAT_CHANGED: 'cc' }, chat, setExtensionPrompt: (...args) => prompts.push(args) };
  const store = { scope: JSON.stringify({ values: { 'addons.color': true, 'dialogueColors.assignments': assignments } }) };
  const handle = attachDialoguePrompt({ getContext: () => ctx, currentScope: () => 'scope', storage: { getItem: key => store[key] ?? null }, isReleaseSelected: async () => true });
  for (const fn of handlers.get('gs')) await fn('normal', {}, false);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0][0], 'radiance-within:dialogue-colors');
  assert.match(prompts[0][1], /Emilia/);
  assert.deepEqual(prompts[0].slice(2, 6), [1, 0, false, 0]);
  for (const fn of handlers.get('ready')) fn();
  assert.deepEqual(prompts.at(-1).slice(0, 2), ['radiance-within:dialogue-colors', '']);
  // A quiet prompt and a dry run get nothing.
  const before = prompts.length;
  for (const fn of handlers.get('gs')) await fn('quiet', { quiet_prompt: 'x' }, false);
  for (const fn of handlers.get('gs')) await fn('normal', {}, true);
  assert.equal(prompts.length, before);
  handle.dispose();
  assert.equal((handlers.get('gs') ?? []).length, 0);
});

const reply = (mes, extra = {}) => ({ is_user: false, mes, swipe_id: 0, ...extra });
test('The story picks a color for each new speaker and reports it, and every later reply is told to keep it', () => {
  const first = reply('"Halt," the guard barks.\n\n<!--\n<Colors_Update>\nLeft Gate Guard = #5fa8ff\n- Emilia: <font color="#C8B5F1">\nnot a color line\n</Colors_Update>\n-->');
  assert.deepEqual(parseColorsReply(first.mes), [{ name: 'Left Gate Guard', color: '#5FA8FF' }, { name: 'Emilia', color: '#C8B5F1' }]);
  const later = reply('<!--<Colors_Update>\nEmilia = #FF0000\nFelt = #F2D08C\n</Colors_Update>-->');
  const read = createColorsReader();
  const chat = [{ is_user: true, mes: 'hi' }, first, { is_user: true, mes: 'again' }, later];
  // A speaker keeps the first color the story gave them.
  assert.deepEqual(read(chat), [{ name: 'Left Gate Guard', color: '#5FA8FF', index: 1 }, { name: 'Emilia', color: '#C8B5F1', index: 1 }, { name: 'Felt', color: '#F2D08C', index: 3 }]);
  // A swipe of the last reply does not count its own colors yet.
  assert.equal(read(chat, { skip: 3 }).length, 2);
  // Your own choice wins over the story's.
  const rows = paletteRows({ 'dialogueColors.assignments': [{ id: 'x', name: 'emilia', color: '#9CC5FF' }] }, read(chat));
  assert.deepEqual(rows.map(row => [row.name, row.color, row.story]), [['emilia', '#9CC5FF', false], ['Left Gate Guard', '#5FA8FF', true], ['Felt', '#F2D08C', true]]);
  const text = palettePrompt({ 'addons.color': true, 'dialogueColors.assignments': [] }, read(chat));
  assert.match(text, /- Left Gate Guard: <font color="#5FA8FF">/);
  assert.match(text, /- Felt: <font color="#F2D08C">/);
  // The report is hidden from the history replies read.
  const history = [{ is_user: false, mes: first.mes }, { is_user: true, mes: 'next' }];
  assert.ok(stripHiddenHistory(history, 'normal') >= 1);
  assert.doesNotMatch(history[0].mes, /Colors_Update/);
  assert.match(history[0].mes, /the guard barks/);
});

test('The Dialogue Colors page lists the story\'s own picks, which you can change', () => {
  const state = { nativeMode: true, values: { 'addons.color': true, 'dialogueColors.assignments': [{ id: 'a', name: 'Emilia', color: '#C8B5F1', traits: '', avoid: '' }] },
    host: { colors: { story: [{ name: 'emilia', color: '#111111', index: 1 }, { name: 'Left Gate Guard', color: '#5FA8FF', index: 1 }] }, inspectDialogue: () => [] } };
  const html = renderDialogueColors(state);
  assert.match(html, /Left Gate Guard<\/h3><span>Chosen by the story in reply 2/);
  assert.match(html, /data-action="colors:adopt" data-name="Left Gate Guard" data-color="#5FA8FF"/);
  assert.doesNotMatch(html, /#111111/);
});

test('The color of every speaker a reply reports is read, however the line is written', () => {
  const read = lines => parseColorsReply(`"Hello."\n<!--\n<Colors_Update>\n${lines}\n</Colors_Update>\n-->`).map(row => `${row.name} ${row.color}`);
  const both = ['Emilia #C8B5F1', 'Rem #8FB6FF'];
  for (const lines of ['Emilia -> #C8B5F1\nRem => #8FB6FF', 'Emilia - #C8B5F1\nRem – #8FB6FF', '| Emilia | #C8B5F1 |\n| Rem | #8FB6FF |', 'Emilia #C8B5F1\nRem: sky blue (#8FB6FF)', 'Emilia = lavender #C8B5F1\nRem = #8FB6FF (sky blue)', 'Emilia = #C8B5F1, Rem = #8FB6FF', 'Emilia = #C8B5F1 (lavender); Rem = #8FB6FF (blue)', 'Name: Emilia | Color: #C8B5F1\nName: Rem = #8FB6FF', '<font color="#C8B5F1">Emilia</font>\n<font color="#8FB6FF">"Rem"</font>', '{"Emilia": "#C8B5F1", "Rem": "#8FB6FF"}', '#C8B5F1 = Emilia\nNew speaker: Rem = #8FB6FF', 'Emilia (new) = #C8B5F1\n1. Rem = <font color="#8FB6FF">'])
    assert.deepEqual(read(lines), both, lines);
  // A colon in a name stays, and what names nobody is nobody.
  assert.deepEqual(read('The Teacher: Mr. Hale = #C8B5F1\nGuard #2 = #8FB6FF'), ['The Teacher: Mr. Hale #C8B5F1', 'Guard #2 #8FB6FF']);
  assert.deepEqual(read('Unknown = #C8B5F1\nName = #C8B5F1\nI chose a soft color for her #C8B5F1\nEmilia = unchanged\nNone'), []);
  const started = Date.now();
  read(`${'Emilia = '.repeat(9000)}#C8B5F1\n${'#C8B5F1 '.repeat(9000)}`);
  assert.ok(Date.now() - started < 200);
});
