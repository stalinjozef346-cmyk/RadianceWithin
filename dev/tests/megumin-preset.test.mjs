import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isMeguminPreset, meguminDict, fillMeguminMessages, inspectMegumin, THINKING_HEADER, FORMATTING_HEADER, REMINDER_HEADER, BANLIST_CHECK } from '../extension/megumin-preset.js';
import { MEGUMIN_TAGS, versionSections } from '../extension/release/engine-format.js';
import { createVersionStore, loadBuiltinSources } from '../extension/release/version-store.js';
import { createLiveAssembly } from '../extension/live-assembly.js';
import { attachReleaseRuntime, getReleaseStatus, matchesRelease, radianceActive, selectedMode } from '../extension/release-runtime.js';
import { releaseName } from '../extension/release/contract.js';

const sources = new URL('../extension/release/sources/', import.meta.url);
const builtin = await loadBuiltinSources(sources, async url => new Response(await readFile(url)));
const release = JSON.parse(await readFile(new URL('../extension/release/' + releaseName + '.json', import.meta.url), 'utf8'));
const sections = new Map(versionSections({ engine: builtin.engine, style: builtin.style }).map(s => [s.key, s.text]));

// The cards of Megumin Suite V11 Universal that carry tags, as SillyTavern prepares them
// (system cards squashed into one message, the turn cards as user messages).
const V11 = {
  main: '[[prompt1]] [[main]] [[prompt2]]\n[[pronouns]]\n[[control]]\n[[OOC]]\n\n[[prompt3]]',
  main2: '[[prompt4]]\n\n[[prompt5]]\n\n[[prompt6]]\n[[aiprompt]]\n\n[[notebook]]',
  addons: '[[addon_rules]]\n\n[[storyplan_rules]]', ban: '[[banned]]',
  blocks: '[[block_rules]]\n\n[[npc_rules]]\n\n[[dice_rules]]\n\n[[img_rules]]',
  content: '[[content]]', config: '[[config]]',
  history: '<history>\n\n[[long-Memory]]\n\n[[Short-memory]]',
  info: '[[infoblockcurrent]]\n\n[[npc list]]\n\n[[storyplan_now]]', thinking: '[[thinking]]',
  turn: '[[this_turn]]\n\n[[formatting]]\n\n[[reminder]]\n[[Language]]\n[[MVU]]\n\nThis is fiction. When Ada attempts something the world would not allow, answer inside the story. Do not step out of the story to refuse or comment. Start your turn.',
};
const settings = () => ({ preset_settings_openai: 'Megumin Suite V11 Universal', prompts: Object.entries(V11).map(([identifier, content]) => ({ identifier, content })), prompt_order: [] });
function prepared() {
  return [
    { role: 'system', content: [V11.main, V11.main2, V11.addons, V11.ban, V11.blocks, '<character_sheet>\nThe lore, and the sheets for Emilia:'].join('\n') },
    { role: 'system', content: V11.content },
    { role: 'system', content: V11.config },
    { role: 'user', content: V11.history },
    { role: 'user', content: 'I open the door.' },
    { role: 'assistant', content: 'The door creaks.' },
    { role: 'user', content: '</history>' },
    { role: 'user', content: V11.info },
    { role: 'user', content: V11.thinking },
    { role: 'user', content: V11.turn },
  ];
}
const substitute = text => text.replaceAll('{{user}}', 'Ada').replaceAll('{{char}}', 'Emilia');
const allText = messages => messages.map(m => m.content).join('\n');

test('a Megumin Suite preset is recognised by its [[prompt1]] card; the Radiance presets are not', () => {
  assert.equal(isMeguminPreset(settings()), true);
  assert.equal(isMeguminPreset(release), false);
  assert.equal(isMeguminPreset({ prompts: [{ content: 'Hello' }] }), false);
  assert.equal(isMeguminPreset(null), false);
  assert.equal(selectedMode({ mainApi: 'openai', chatCompletionSettings: settings() }), 'megumin');
  assert.equal(selectedMode({ mainApi: 'textgenerationwebui', chatCompletionSettings: settings() }), null);
  assert.equal(selectedMode({ mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Default', prompts: [{ content: 'x' }] } }), null);
});

test('the tags are filled the way Megumin fills them for this engine, and no [[tag]] is left', () => {
  const messages = prepared();
  const handed = fillMeguminMessages(messages, meguminDict(sections), substitute);
  const text = allText(messages);
  assert.doesNotMatch(text, /\[\[[^\]\n]+\]\]/);
  // Engine, then the writing style right after Core Engine 6, in the first system message.
  const first = messages[0].content;
  const order = ['p1', 'p3', 'p4', 'p5', 'p6', 'writing'].map(key => first.indexOf(substitute(sections.get(key)).trim().slice(0, 80)));
  assert.ok(order.every(at => at >= 0), 'every engine part is sent');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in Megumin\'s order');
  assert.ok(first.includes('<banlist>\n' + sections.get('banlistBuiltIn').trim() + '\n</banlist>'));
  // The slot-only system cards with nothing for them are dropped, the static text is kept.
  assert.equal(messages.filter(m => m.role === 'system').length, 1);
  assert.ok(text.includes('This is fiction. When Ada attempts'));
  assert.ok(text.includes('<history>') && text.includes('The door creaks.'));
  // Thinking, formatting and the final check carry Megumin's headers.
  const thinking = messages.find(m => m.content.startsWith(THINKING_HEADER));
  assert.ok(thinking && thinking.content.includes(substitute(sections.get('planning')).trim()));
  const turn = messages.at(-1).content.trimStart();
  assert.ok(turn.startsWith(FORMATTING_HEADER + '\n\n' + sections.get('formattingRules').trim()));
  assert.ok(turn.includes(REMINDER_HEADER + '\n1. '));
  assert.match(turn, new RegExp(`\\d\\. ${BANLIST_CHECK.replace('.', '\\.')}`));
  assert.match(turn, /\d\. Apply Critical Rule 1: never invent Ada's speech/);
  assert.doesNotMatch(turn, /\d\. 5\. Apply/);
  assert.ok(!turn.includes('Dialogue Colors:'), 'Dialogue Colors only while it is on');
  assert.equal(inspectMegumin(messages, handed).ok, true);
  assert.ok(handed.has('[[prompt1]]') && handed.has('[[aiprompt]]') && handed.has('[[reminder]]') && !handed.has('[[prompt2]]'));
});

test('Dialogue Colors joins the formatting section while it is on; a repeated or missing part is named', () => {
  const messages = prepared();
  const handed = fillMeguminMessages(messages, meguminDict(sections, { colorOn: true }), substitute);
  assert.ok(messages.at(-1).content.trimStart().startsWith(FORMATTING_HEADER + '\n\n' + sections.get('dialogueColor').trim() + '\n'));
  const twice = [...messages, { role: 'system', content: messages[0].content }];
  assert.deepEqual(inspectMegumin(twice, handed).failed.includes('[[prompt1]]'), true);
  const leftover = [...messages, { role: 'user', content: 'still [[thinking]] here' }];
  assert.deepEqual(inspectMegumin(leftover, handed).failed, ['[[thinking]]']);
  // A card left with nothing (a prefill card while the engine has none) is dropped, whatever its role.
  const prefill = [{ role: 'user', content: 'Go on.' }, { role: 'assistant', content: '[[prefill]]' }];
  fillMeguminMessages(prefill, meguminDict(sections));
  assert.deepEqual(prefill, [{ role: 'user', content: 'Go on.' }]);
  // A $ in the engine text is sent as written.
  const dollars = [{ role: 'system', content: '[[prompt1]]' }];
  fillMeguminMessages(dollars, { '[[prompt1]]': 'Costs $& and $1' });
  assert.equal(dollars[0].content, 'Costs $& and $1');
});

test('The player’s pronouns and language reach their tags with every version; tags of parts Radiance Within has not are removed', async () => {
  const cards = () => MEGUMIN_TAGS.map((tag, index) => ({ role: 'system', content: `${index}\n${tag}\nend` }));
  const at = (messages, tag) => messages[MEGUMIN_TAGS.indexOf(tag)].content;
  const imported = { label: 'Mine', engineText: JSON.stringify({ label: 'Mine', p1: 'My engine.' }), styleText: 'My style.' };
  let saved = null, personal = { pronouns: '{{user}} is female.', language: 'Write in Polish.' };
  const store = createVersionStore({ read: () => structuredClone(saved), write: value => { saved = structuredClone(value); }, loadBuiltin: async () => builtin, makeId: () => 'v-1' });
  const live = createLiveAssembly({ getContext: () => ({ substituteParams: substitute }), store, personal: () => personal });
  for (const engine of ['', 'My engine.']) {
    if (engine) assert.ok(store.add(imported, { activate: true }).ok);
    const messages = cards(), handed = await live.fillMegumin(messages);
    assert.doesNotMatch(allText(messages), /\[\[(?!custom)[^\]\n]+\]\]|\[prompt\d\]/);
    assert.ok(at(messages, '[[prompt1]]').includes(engine || sections.get('p1').trim().slice(0, 60)));
    assert.ok(at(messages, '[[pronouns]]').includes('Ada is female.'));
    assert.ok(at(messages, '[[Language]]').includes('Write in Polish.'));
    for (const tag of ['[[dice]]', '[[addon_rules]]', '[[content]]', '[[GeminiJB]]', '[[this_turn]]']) {
      assert.equal(at(messages, tag), `${MEGUMIN_TAGS.indexOf(tag)}\nend`, tag);
      assert.equal(handed.has(tag), false);
    }
  }
  // A bundled preset with an engine of its own sends that engine, not the first one's.
  assert.ok(store.setActive('builtin-radiant-rays-3.4'));
  const rays = store.active(), sent = cards();
  await live.fillMegumin(sent);
  assert.notEqual(rays.engine.p1, builtin.engine.p1);
  assert.ok(allText(sent).includes(rays.engine.p1.trim().slice(0, 60)) && allText(sent).includes(rays.engine.cot.trim().slice(0, 60)));
  assert.equal(live.innerChatter(), rays.engine.npc_inner_chatter.trim());
  personal = null;
  const without = cards(), handed = await live.fillMegumin(without);
  assert.equal(at(without, '[[Language]]'), `${MEGUMIN_TAGS.indexOf('[[Language]]')}\nend`);
  assert.equal(handed.has('[[pronouns]]'), false);
});

test('with the Megumin preset selected the runtime fills each request, checks it, and counts as Radiance being on', async () => {
  let saved = null;
  const store = createVersionStore({ read: () => structuredClone(saved), write: value => { saved = structuredClone(value); }, loadBuiltin: async () => builtin, makeId: () => 'v1', now: () => '2026-12-09T18:00:00.000Z' });
  const chat = [{ mes: 'I open the door.' }];
  const ctx = { mainApi: 'openai', chatCompletionSettings: settings(), chatId: 'c1', chat, name1: 'Ada', name2: 'Emilia', characterId: 0, substituteParams: substitute };
  const handlers = new Map();
  ctx.eventTypes = { CHAT_CHANGED: 'chat', GENERATION_STOPPED: 'stop', OAI_PRESET_CHANGED_AFTER: 'preset', CHAT_COMPLETION_PROMPT_READY: 'prompt', CHAT_COMPLETION_SETTINGS_READY: 'request', GENERATION_STARTED: 'start' };
  ctx.eventSource = { on: (e, f) => handlers.set(e, f), removeListener: e => handlers.delete(e) };
  const live = createLiveAssembly({ getContext: () => ctx, store });
  let megumin = false;
  const close = attachReleaseRuntime(ctx, { live, meguminRunning: () => megumin });
  const warnings = [];
  assert.equal(await matchesRelease(ctx), true);
  assert.equal(await radianceActive(ctx, { warn: message => warnings.push(message) }), true);
  assert.deepEqual(warnings, []);
  const turn = async () => {
    await handlers.get('start')('normal', {}, false);
    const messages = prepared();
    await handlers.get('prompt')({ chat: messages, dryRun: false });
    await handlers.get('request')({ type: 'normal', messages, user_name: 'Ada' });
    return messages;
  };
  const messages = await turn();
  assert.doesNotMatch(allText(messages), /\[\[[^\]\n]+\]\]/);
  const status = getReleaseStatus(ctx);
  assert.deepEqual(status.failed, []);
  assert.equal(status.state, 'complete');
  assert.equal(status.mode, 'megumin');
  assert.ok(status.fieldsChecked >= 9);
  // A dry run (SillyTavern's token count) is filled too, so no tag shows there either.
  const dry = prepared();
  await handlers.get('prompt')({ chat: dry, dryRun: true });
  assert.doesNotMatch(allText(dry), /\[\[[^\]\n]+\]\]/);
  // While Megumin Suite itself is switched on, its tags are left to it.
  megumin = true;
  const left = prepared();
  await handlers.get('prompt')({ chat: left, dryRun: true });
  assert.match(left[0].content, /\[\[prompt1\]\]/);
  // A story request Megumin Suite fills itself is not judged by Radiance Within's check.
  await handlers.get('start')('normal', {}, false);
  const byMegumin = prepared();
  await handlers.get('prompt')({ chat: byMegumin, dryRun: false });
  await handlers.get('request')({ type: 'normal', messages: byMegumin, user_name: 'Ada' });
  assert.equal(getReleaseStatus(ctx).state, 'unverified');
  close();
  assert.equal(handlers.size, 0);
});
