// Radiance Within follows the engine and writing style Megumin Suite's own profile picks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { meguminProfileKeys, meguminVersion, createMeguminSource, followingStore } from '../extension/megumin-source.js';
import { versionSections } from '../extension/release/engine-format.js';
import { meguminDict, fillMeguminMessages, inspectMegumin, rollD20s } from '../extension/megumin-preset.js';
import { MEGUMIN_BUILTINS } from '../extension/megumin-builtins.js';

const engine = (extra = {}) => ({ id: 'custom_1', label: 'Radiance Within V 3.2.10', isCoreClone: false, isV7: false,
  p1: 'Rules one.', p2: '', p3: 'Rules three.', p4: 'Prose.', p5: 'People.', p6: 'OOC.', cot: 'Plan the turn.', think: '{Thinking}', prefill: '',
  customToggles: [{ id: 'mod_a', name: 'Grim mode', attachPoint: '[[prompt3]]', content: 'Be grim.' }, { id: 'mod_b', name: 'Unused', attachPoint: 'p5', content: 'Never sent.' }],
  userControl: '5. Never write for {{user}}.', formattingRules: '- Vary openings.', finalChecks: 'Check the HUD.', banlistBuiltIn: 'No purple prose.', dialogueColor: '- Colour speech.', ...extra });
const settings = (profile = {}, more = {}) => ({ 'Megumin-Suite': { globalSettings: { saveMode: 'character' }, customModes: [engine(more)], sharedFragments: {},
  profiles: { default: { mode: 'v11-voice', aiRule: 'Default style' }, 'rezero.png': { mode: 'custom_1', aiRule: 'Write like a novel.', toggles: { mod_a: true }, userPronouns: 'male', userLanguage: '', ...profile } } } });
const ctx = (s, extra = {}) => ({ characters: [{ avatar: 'rezero.png' }], characterId: 0, chatId: 'ReZero - 2026-12-15', extensionSettings: s, ...extra });

test('Megumin’s profile chain: chat, its parent, the character, then default', () => {
  const s = { globalSettings: { saveMode: 'chat' } };
  assert.deepEqual(meguminProfileKeys({ chatId: 'Chat_0123456789ab', characters: [{ avatar: 'a.png' }], characterId: 0 }, s), ['chat::Chat_0123456789ab', 'chat::Chat', 'a.png', 'default']);
  assert.deepEqual(meguminProfileKeys({ chatId: 'x', characters: [{ avatar: 'a.png' }], characterId: 0 }, { globalSettings: { saveMode: 'character' } }), ['a.png', 'default']);
  assert.deepEqual(meguminProfileKeys({ groupId: 'g1', chatId: 'x' }, s), ['group_g1', 'default']);
});

test('The profile’s custom engine is read with its modules, style, thinking and the lines Megumin adds', () => {
  const version = meguminVersion(ctx(settings()), settings());
  assert.equal(version.label, 'Radiance Within V 3.2.10');
  assert.equal(version.profileKey, 'rezero.png');
  assert.equal(version.engine.p3, 'Rules three.\n\nBe grim.');
  assert.equal(version.engine.p5, 'People.');
  assert.deepEqual(version.modules, ['Grim mode']);
  assert.equal(version.style, 'Write like a novel.');
  const sections = new Map(versionSections(version).map(section => [section.key, section.text]));
  assert.equal(sections.get('planning'), 'Plan the turn.');
  const dict = meguminDict(sections, { colorOn: true, extras: version.extras });
  assert.equal(dict['[[pronouns]]'], '{{user}} is male. Always portray and address him as such.');
  assert.equal(dict['[[Language]]'], '[LANGUAGE RULE]\nALL OUTPUT EXCEPT THINKING MUST BE IN ENGLISH ONLY.');
  assert.match(dict['[[formatting]]'], /- Colour speech\.\n- Vary openings\./);
  assert.match(dict['[[reminder]]'], /1\. Check the HUD\.\n2\. Nothing in the response is on the banlist\.\n3\. Never write for \{\{user\}\}\./);
  const messages = [{ role: 'system', content: '[[prompt1]]\n[[pronouns]]\n[[prompt3]]' }, { role: 'user', content: '[[this_turn]]\n[[formatting]]\n[[reminder]]\n[[Language]]' }];
  fillMeguminMessages(messages, dict, text => text.replaceAll('{{user}}', 'Subaru'));
  assert.equal(messages[0].content, 'Rules one.\nSubaru is male. Always portray and address him as such.\nRules three.\n\nBe grim.');
  assert.match(messages[1].content, /\[LANGUAGE RULE\]/);
  assert.doesNotMatch(messages.map(m => m.content).join('\n'), /\[\[/);
});

test('Profile switches: thinking off, a word limit, a language, ratio, a modern engine and shared edits', () => {
  const off = meguminVersion(ctx(settings({ cotEnabled: false })), settings({ cotEnabled: false }));
  assert.equal(off.engine.cot, ''); assert.equal(off.engine.think, '');
  const limited = meguminVersion(ctx(settings({ thinkEffort: '300', userLanguage: 'polish', dnRatio: { enabled: true, dialogue: 60 } })), settings({ thinkEffort: '300', userLanguage: 'polish', dnRatio: { enabled: true, dialogue: 60 } }));
  assert.equal(limited.engine.cot, 'Your Thinking must not be more than 300 words.\n\nPlan the turn.');
  assert.match(limited.extras.language, /IN POLISH ONLY/);
  assert.equal(limited.extras.dnratio, '- Ratio: Maintain a balance of 60% Dialogue and 40% Narration.');
  const modernSettings = settings({}, { id: 'custom_1', isV11: true, p6: 'Narrate as [[aiprompt]].' });
  const modern = meguminVersion(ctx(modernSettings), modernSettings);
  assert.equal(modern.engine.p6, 'Narrate as Write like a novel..');
  assert.equal(modern.style, '');
  const shared = settings({}, { finalChecks: '' });
  shared['Megumin-Suite'].sharedFragments = { finalChecks: 'Shared check.' };
  assert.equal(meguminVersion(ctx(shared), shared).engine.finalChecks, 'Shared check.');
});

test('No Megumin settings leaves the Dev mode version in use; a built-in Megumin engine is followed from Megumin’s own text', () => {
  assert.equal(meguminVersion(ctx({}), {}), null);
  const builtIn = settings({ mode: 'v11-voice', model: 'cot-v11-voice-english', banList: ['ozone'], addons: ['direct', 'gemini_jb'] });
  const version = meguminVersion(ctx(builtIn), builtIn);
  assert.equal(version.id, 'megumin:v11-voice');
  assert.equal(version.builtin, true);
  assert.equal(version.extras.frame, 'v11');
  assert.ok(version.engine.p1.length > 1000);
  assert.ok(version.engine.cot.length > 100, 'the CoT the profile picked');
  assert.match(version.extras.banAdditions, /^Also avoid these:\n- ozone$/);
  assert.ok(version.extras.direct && version.extras.geminiJB);
  assert.match(version.extras.language, /Write the response in English\./);
  const unknown = settings({ mode: 'no-such-engine' });
  assert.equal(meguminVersion(ctx(unknown), unknown), null);
});

test('The source rebuilds only when Megumin’s settings change, and Dev mode lists the pick as in use', () => {
  const s = settings();
  const context = ctx(s);
  const current = createMeguminSource(() => context);
  const first = current();
  assert.equal(current(), first);
  s['Megumin-Suite'].profiles['rezero.png'].aiRule = 'A new style.';
  assert.notEqual(current(), first);
  assert.equal(current().style, 'A new style.');
  let following = true;
  const base = { state: () => ({ activeId: 'builtin', versions: [{ id: 'builtin', label: 'Built-in', builtin: true, active: true }] }), get: id => ({ id }), activeId: () => 'builtin', active: () => ({ id: 'builtin' }), setActive: () => true, add: () => ({ ok: true, id: 'v2' }), exportFiles: () => null };
  const store = followingStore(base, { followed: () => following ? current() : null, available: current, following: () => following, setFollow: on => { following = on; return true; } });
  const state = store.state();
  assert.equal(state.activeId, current().id);
  assert.equal(state.versions[0].megumin, true); assert.equal(state.versions[0].active, true); assert.equal(state.versions[1].active, false);
  assert.equal(store.active().label, 'Radiance Within V 3.2.10');
  store.setActive('builtin');
  assert.equal(following, false);
  assert.equal(store.state().megumin.available, true);
  assert.equal(store.state().versions[0].active, false);
  store.setActive(current().id);
  assert.equal(following, true);
  assert.match(store.exportFiles(current().id).engineText, /"p3": "Rules three\.\\n\\nBe grim\."/);
});

test('Parts a custom engine leaves empty get Megumin’s built-in text; 0% dialogue stays 0%; no [[tag]] is left', async () => {
  const { meguminDict, fillMeguminMessages, inspectMegumin } = await import('../extension/megumin-preset.js');
  const { versionSections } = await import('../extension/release/engine-format.js');
  const s = settings({ model: 'cot-v11-english', dnRatio: { enabled: true, dialogue: 0 }, addons: ['direct'], banList: ['ozone'] });
  delete s['Megumin-Suite'].customModes[0].cot;
  const version = meguminVersion(ctx(s), s);
  assert.ok(version.engine.cot.length > 100, 'the profile’s chain of thought');
  assert.ok(version.engine.formattingRules && version.engine.finalChecks && version.engine.banlistBuiltIn);
  assert.match(version.extras.dnratio, /0% Dialogue and 100% Narration/);
  const sections = new Map(versionSections(version).map(section => [section.key, section.text]));
  const dict = meguminDict(sections, { extras: version.extras });
  const messages = [{ role: 'system', content: '[[prompt1]]\n\n[[thinking]]\n\n[[banned]]' }, { role: 'user', content: 'Hi' }, { role: 'user', content: '[[formatting]]\n\n[[reminder]]\n\n[[Language]]\n\nStart your turn.\n\n[[GeminiJB]]' }];
  const handed = fillMeguminMessages(messages, dict);
  const text = messages.map(message => message.content).join('\n');
  assert.doesNotMatch(text, /\[\[/);
  assert.match(text, /- ozone/);
  assert.match(text, /## FORMATTING RULES:/);
  assert.deepEqual(inspectMegumin(messages, handed), { ok: true, failed: [] });
  // A tag the fill does not know is still flagged by the check.
  assert.equal(inspectMegumin([{ role: 'user', content: 'x [[GeminiJB]]' }], new Map()).ok, false);
});

// Second-scan parity with Megumin's buildBaseDict for its built-in engines.
const builtinSettings = (profile = {}, shared = {}) => ({ 'Megumin-Suite': { globalSettings: { saveMode: 'character' }, customModes: [], sharedFragments: shared,
  profiles: { default: { mode: 'v11-voice', aiRule: '', activeStyleId: null, model: 'cot-v11-voice-english', cotEnabled: true, addons: [], toggles: {}, banList: [], ...profile } } } });
const all = version => Object.values(version.engine).join('\n');
test('Built-in engines are filled the way Megumin fills them', async () => {
  const { MEGUMIN_BUILTINS } = await import('../extension/megumin-builtins.js');
  // A V11 engine with no style picked names Megumin's V11 Default narrator; Dev mode still shows a style.
  const voice = meguminVersion(ctx(builtinSettings()), builtinSettings());
  assert.ok(all(voice).includes(`You narrate as ${MEGUMIN_BUILTINS.text.styleV11}`));
  assert.equal(voice.style, '');
  assert.ok(voice.pickedStyle);
  // Pronouns go inside the engine's <reader>, and not again in the preset.
  const male = meguminVersion(ctx(builtinSettings({ userPronouns: 'male' })), builtinSettings({ userPronouns: 'male' }));
  assert.ok(all(male).includes('{{user}} is male.'));
  assert.equal(male.extras.pronouns, '');
  // Enhanced Dialogue swaps the <dialogue> section.
  const enhanced = meguminVersion(ctx(builtinSettings({ enhancedDialogue: { 'v11-voice': true } })), builtinSettings({ enhancedDialogue: { 'v11-voice': true } }));
  assert.ok(all(enhanced).includes(MEGUMIN_BUILTINS.text.enhancedDialogue));
  // V9's word counts.
  const v9 = meguminVersion(ctx(builtinSettings({ mode: 'v9-core', model: 'cot-v9-english' })), builtinSettings({ mode: 'v9-core', model: 'cot-v9-english' }));
  assert.doesNotMatch(all(v9), /\[\[v9_/);
  assert.match(all(v9), /700 to 1200/);
  // The oldest engines keep their narrator persona.
  const legacy = meguminVersion(ctx(builtinSettings({ mode: 'balance', model: 'cot-v1-english', personality: 'engine' })), builtinSettings({ mode: 'balance', model: 'cot-v1-english', personality: 'engine' }));
  assert.equal(legacy.extras.main, 'the engine.');
  // Your Banned Phrases go out whatever an edit of the shared box says; Dev Mode edits of the Gemini line count.
  const s = builtinSettings({ banList: ['ozone'], addons: ['gemini_jb'] }, { banlist: 'OLD BOX', geminiJB: 'MY GEMINI LINE', v11FinalCheckHead: 'MY HEAD:' });
  const edited = meguminVersion(ctx(s), s);
  assert.match(edited.extras.banAdditions, /- ozone/);
  assert.equal(edited.extras.geminiJB, 'MY GEMINI LINE');
  const dict = meguminDict(versionSections(edited), { extras: edited.extras });
  assert.match(dict['[[reminder]]'], /^<final_check>\nMY HEAD:/);
  // Thinking V2 opens the prefill's thinking like its wrapper.
  const v2 = meguminVersion(ctx(builtinSettings({ thinkingV2: true })), builtinSettings({ thinkingV2: true }));
  assert.match(v2.engine.prefill, /<think>\n<think>$/);
});

test('The Thinking Cap reminder goes last, before a prefill, only when the cap was sent', async () => {
  const { addThinkingNudge } = await import('../extension/megumin-preset.js');
  const { CAP_MARK } = await import('../extension/megumin-source.js');
  const s = builtinSettings({ model: 'cot-v11-voice-cap-english' });
  const version = meguminVersion(ctx(s), s);
  assert.ok(version.extras.nudge.startsWith('<thinking_rules>'));
  assert.ok(version.engine.cot.includes(CAP_MARK));
  const messages = [{ role: 'system', content: version.engine.cot }, { role: 'user', content: 'Hi' }, { role: 'assistant', content: '<think>' }];
  assert.equal(addThinkingNudge(messages, version.extras.nudge, CAP_MARK), true);
  assert.deepEqual(messages.map(m => m.role), ['system', 'user', 'user', 'assistant']);
  assert.equal(messages[2].content, version.extras.nudge);
  assert.equal(addThinkingNudge([{ role: 'user', content: 'no cap here' }], version.extras.nudge, CAP_MARK), false);
});

test('Megumin’s add-ons, persona switches and Dev Mode edits of the language and pronoun lines are sent', () => {
  const B = MEGUMIN_BUILTINS.text;
  const on = { addons: ['death', 'combat', 'html', 'npc_events', 'dice'], onomatopoeia: { enabled: true, useStyling: false }, toggles: { mod_a: true, ooc: true, control: true } };
  const version = meguminVersion(ctx(settings(on)), settings(on));
  const sections = new Map(versionSections(version).map(section => [section.key, section.text]));
  const dict = meguminDict(sections, { extras: version.extras, roll: n => Array.from({ length: n }, (_, i) => i + 4) });
  // Each add-on on its own tag (older presets), and in their V11 wording inside [[addon_rules]].
  assert.equal(dict['[[death]]'], B.death);
  assert.equal(dict['[[npc_events]]'], B.npcEvents);
  assert.equal(dict['[[addon_rules]]'], `${B.v11Death}\n\n${B.v11Combat}`);
  // Immersive HTML and Onomatopoeia stay out: Radiance's own switches decide those, and HTML
  // in a reply would keep its tracker updates from being read.
  assert.equal(dict['[[html]]'], '');
  assert.equal(dict['[[onomato]]'], '');
  // Dice: the rules up top, this turn's numbers in the turn notes and inside the older tag.
  assert.equal(dict['[[dice_rules]]'], B.diceRulesPlayer);
  assert.equal(dict['[[this_turn]]'], '<turn_notes>\nDice rolls: 4, 5, 6\n</turn_notes>');
  assert.ok(dict['[[dice]]'].includes('4, 5, 6') && !dict['[[dice]]'].includes('[[dice_rolls]]'));
  assert.equal(dict['[[OOC]]'], B.ooc);
  assert.equal(dict['[[control]]'], B.control);
  // A modern engine leaves the persona switches out, as Megumin does; nothing is on by default.
  const modern = { 'Megumin-Suite': { ...settings()['Megumin-Suite'], profiles: { 'rezero.png': { mode: 'v11-voice', toggles: { ooc: true, control: true } } } } };
  const modernDict = meguminDict(new Map(versionSections(meguminVersion(ctx(modern), modern)).map(s => [s.key, s.text])), { extras: meguminVersion(ctx(modern), modern).extras });
  for (const tag of ['[[OOC]]', '[[control]]', '[[death]]', '[[dice]]', '[[dice_rules]]', '[[this_turn]]', '[[addon_rules]]']) assert.equal(modernDict[tag], '', tag);
  // An edited add-on is kept as written, in its own tag; your own dice rules point at the turn notes.
  const shared = { death: 'Nobody is safe. [[Language]]', dice: 'Roll high: [[dice_rolls]].', language: 'Write in Old English.', pronouns: '{{user}} is a they.' };
  const edited = { 'Megumin-Suite': { ...settings(on)['Megumin-Suite'], sharedFragments: shared } };
  const editedVersion = meguminVersion(ctx(edited), edited);
  const editedDict = meguminDict(new Map(versionSections(editedVersion).map(s => [s.key, s.text])), { extras: editedVersion.extras, roll: () => [20, 1, 9] });
  // Megumin's language rule is filled inside an edited text that names it.
  assert.ok(editedDict['[[addon_rules]]'].includes('<death>\nNobody is safe. Write in Old English.\n</death>'));
  assert.equal(editedDict['[[dice_rules]]'], `Roll high: ${B.diceRollsPointer}.`);
  assert.equal(editedDict['[[dice]]'], 'Roll high: 20, 1, 9.');
  assert.equal(editedDict['[[Language]]'], 'Write in Old English.');
  assert.equal(editedDict['[[pronouns]]'], '{{user}} is a they.');
  // [[style]] in a preset card is the style as written.
  assert.equal(editedDict['[[style]]'], 'Write like a novel.');
  // The dice are fair d20s.
  const rolls = rollD20s(200);
  assert.equal(rolls.length, 10);
  assert.ok(rollD20s(6).every(n => Number.isInteger(n) && n >= 1 && n <= 20));
});

test('Tags in an engine’s own text and the pronoun check follow Megumin; the request check reads parts after cleanup', () => {
  const own = { p1: 'LANG: [[Language]]\nRATIO: [[DNRATIO]]\nUSER: [[user]]\nSTYLE: [[style]]', p3: '<dialogue>old</dialogue>\n<reader>[[pronouns]]</reader>' };
  const s = settings({ dnRatio: { enabled: true, dialogue: 30 }, userLanguage: 'german', enhancedDialogue: { custom_1: true } }, own);
  const version = meguminVersion(ctx(s), s);
  assert.match(version.engine.p1, /^LANG: \[LANGUAGE RULE\]\nALL OUTPUT EXCEPT THINKING MUST BE IN GERMAN ONLY\.\nRATIO: - Ratio: Maintain a balance of 30% Dialogue and 70% Narration\.\nUSER: 5\. Never write for \{\{user\}\}\.\nSTYLE: \[\[style\]\]/);
  // The engine carried [[pronouns]] before Enhanced Dialogue swapped its <dialogue>, so the preset's copy stays empty.
  assert.equal(version.extras.pronouns, '');
  // A part holding blank lines that the card's cleanup collapses, or a tag of its own, still counts as sent.
  const dict = { '[[content]]': 'Rule A.\n\n\n\nRule B. [[style]]', '[[style]]': 'MY STYLE' };
  const messages = [{ role: 'system', content: 'Top\n[[content]]\nEnd' }];
  const handed = fillMeguminMessages(messages, dict);
  assert.deepEqual(inspectMegumin(messages, handed), { ok: true, failed: [] });
  assert.equal(messages[0].content, 'Top\nRule A.\n\nRule B. \nEnd');
});
