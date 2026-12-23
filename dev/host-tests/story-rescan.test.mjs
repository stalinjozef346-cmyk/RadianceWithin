// Story runtime fixes from the second scan, through the real mountHost and a
// simulator that follows SillyTavern 1.19's event order (st-sim.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boot, makeContext, tick } from './st-sim.mjs';
import { createStoryRequests } from '../extension/story-runtime-requests.js';
import { stripHiddenHistory } from '../extension/history-filter.js';
import { readEnvelope } from '../extension/story-runtime.js';
import { worldProjection, createWorldReader, createCardReader } from '../extension/native-world.js';
import { worldValues } from '../extension/ui/world-model.js';
import { normalizeState, freshState } from '../extension/ui/workspace-state.js';
import { shownBlocks, panelBlocks, panelPrompt, customBlockTags } from '../extension/native-scene.js';
import { RESERVED_BLOCK_TAGS } from '../extension/ui/story-panels.js';
import { ALL_HIDDEN_TAGS, withoutHiddenBlocks } from '../extension/ui/reply-blocks.js';

const say = 'Mira and Tomas got married.\n\n<!--\n<Relations_Update>\nNew: Mira & Tomas | Married, warm | They got married. | Ari knows: yes\n</Relations_Update>\n-->';
// What the open workspace reads from the replies about Mira and Tomas.
const heard = bridge => bridge.readRelations().replies.flatMap(reply => reply.ops).length;
const opening = () => [{ is_user: true, mes: 'I watch.', send_date: '2026-03-01T09:00:00.000Z', extra: {} }];

test('every story reply is read once, streamed or not', async () => {
  for (const streaming of [true, false]) {
    for (const kind of ['normal', 'swipe', 'regenerate', 'continue']) {
      const st = await boot(opening());
      if (kind === 'normal') await st.generate('normal', { streaming, text: say });
      else if (kind === 'continue') { await st.generate('normal', { streaming, text: 'The bells ring.' }); await st.generate('continue', { streaming, text: ' ' + say }); }
      else { await st.generate('normal', { streaming, text: 'The bells ring.' }); if (kind === 'swipe') await st.swipeNew({ streaming, text: say }); else await st.generate('regenerate', { streaming, text: say }); }
      const bridge = await st.bridge();
      assert.equal(heard(bridge), 1, `${streaming ? 'streamed' : 'not streamed'} ${kind}`);
      assert.deepEqual(st.errors, []);
      st.host.dispose();
    }
  }
});

test('a Continue after a reload neither throws nor loses the reply', async () => {
  const st = await boot(opening());
  await st.generate('normal', { text: 'The bells ring.' });
  st.reload();
  st.errors.length = 0;
  await st.generate('continue', { text: ' ' + say });
  assert.deepEqual(st.errors, []);
  assert.equal(heard(await st.bridge()), 1);
  st.host.dispose();
});

const REPLY = 'Mira glares at you.\n\n<!--\n<World_Update>\nLoc: Tavern\nMira.Mood: furious\n</World_Update>\n-->';
async function moodAfter(act) {
  const st = await boot([{ is_user: true, mes: 'I sit.', send_date: '2026-03-01T09:00:00.000Z', extra: {} }]);
  await st.generate('normal', { streaming: false, text: REPLY });
  const readWorld = createWorldReader(), readCard = createCardReader();
  let values = { 'blockStack.order': ['world'], 'world.tracking': true };
  const project = () => worldProjection(values, st.chat, { user: 'Ari', readWorld, readCard });
  const replies = readWorld(st.chat);
  values = { ...values, ...worldValues(project()), 'world.absorbed': replies.map(r => r.key), 'world.tailIndex': 1, 'world.tailKeys': replies.filter(r => r.index === 1).map(r => r.key) };
  values['world.cast'] = values['world.cast'].map(p => p.name === 'Mira' ? { ...p, mood: 'calm' } : p);
  await act(st, project);
  const mood = project().cast.find(p => p.name === 'Mira')?.mood;
  st.host.dispose();
  return mood;
}

test('a Continue keeps the author\'s corrections, streamed, not streamed or failed', async () => {
  assert.equal(await moodAfter(async st => { await st.generate('continue', { streaming: true, text: ' She looks away.' }); st.reload(); }), 'calm');
  assert.equal(await moodAfter(async st => { await st.generate('continue', { streaming: false, text: ' She looks away.' }); st.reload(); }), 'calm');
  assert.equal(await moodAfter(async (st, look) => { await st.generate('continue', { streaming: false, error: 'before' }); await st.swipeNew({ text: 'Another take.' }); look(); await st.swipeTo(0); }), 'calm');
});

test('the history a reply reads keeps a card\'s own hidden state', () => {
  const chat = [
    { is_user: false, mes: 'Mira nods.\n<!-- <stats>HP: 10/10 | Day 3</stats> -->\n<!--\n<World_Update>\nLoc: Inn\n</World_Update>\n<Mood>calm</Mood>\n-->' },
    { is_user: false, mes: 'Mira waves.\n<!-- <World_Update>\nLoc: Inn\n</World_Update>\n<stats>HP: 9/10</stats> -->' },
    { is_user: true, mes: 'Hello.' },
  ];
  stripHiddenHistory(chat, 'normal', ['Mood']);
  assert.equal(chat[0].mes, 'Mira nods.\n<!-- <stats>HP: 10/10 | Day 3</stats> -->');
  assert.match(chat[1].mes, /<stats>HP: 9\/10<\/stats>/);
  assert.doesNotMatch(chat[1].mes, /World_Update/);
  // The readers still drop a comment made only of tags: it is never prose.
  assert.equal(withoutHiddenBlocks('Mira nods.\n<!-- <Mood>calm</Mood> -->').trim(), 'Mira nods.');
});

test('a comment full of tags cannot stall the reader', () => {
  const crates = Array.from({ length: 40 }, (_, i) => `<crate>Crate ${i}</crate>`).join('\n');
  const reply = `Mira counts.\n<!--\n${crates}\na note\n-->\n<!-- <World_Update>\nLoc: Dock\n</World_Update> -->`;
  const started = performance.now();
  for (let i = 0; i < 20; i++) { withoutHiddenBlocks(reply); readEnvelope({ mes: reply }); }
  assert.ok(performance.now() - started < 500, 'took ' + (performance.now() - started) + ' ms');
});

test('Impersonate and quiet generations keep a queued update for the next story reply', async () => {
  for (const between of [['impersonate', {}], ['quiet', { quiet_prompt: 'Summarize' }]]) {
    const ctx = makeContext([{ is_user: true, mes: 'hi', send_date: '2026-03-01T09:00:00.000Z' }, { is_user: false, mes: 'Hello.', send_date: '2026-03-01T09:00:05.000Z' }]);
    const slots = [];
    ctx.setExtensionPrompt = (key, text) => slots.push(text);
    const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify({ values: {} }), setItem() {} }, isReleaseSelected: async () => true });
    assert.equal(await requests.queue('quest'), true);
    await ctx.eventSource.emit(ctx.eventTypes.GENERATION_STARTED, between[0], between[1], false);
    await ctx.eventSource.emit(ctx.eventTypes.GENERATION_ENDED, 2);
    await ctx.eventSource.emit(ctx.eventTypes.GENERATION_STARTED, 'normal', {}, false);
    assert.ok(slots.some(text => /Quest_Log/.test(text)), between[0]);
    requests.dispose();
  }
});

test('custom blocks cannot take a tracker\'s tag, and old tags read the same in the host', () => {
  const reserved = new Set(RESERVED_BLOCK_TAGS.map(tag => tag.toLowerCase()));
  assert.deepEqual(ALL_HIDDEN_TAGS.filter(tag => !reserved.has(tag.toLowerCase())), []);
  const label = 'Relationship status with everyone in the party';
  const stored = { ...freshState().values, 'blockStack.order': ['world', 'c1', 'c2'], 'blockStack.custom': [
    { id: 'c1', label, tag: label.replace(/\s+/g, '_'), kind: 'fields', content: 'Mira: [value]' },
    { id: 'c2', label: 'Body', tag: 'Body_Update', kind: 'text', content: 'x' }] };
  const loaded = normalizeState({ schemaVersion: 3, values: stored }, { strict: false, nativeMode: true }).values;
  const workspaceTags = loaded['blockStack.custom'].map(block => block.tag);
  assert.deepEqual(shownBlocks(stored).filter(block => block.custom).map(block => block.tag), workspaceTags);
  assert.deepEqual(customBlockTags(stored), workspaceTags);
  assert.ok(panelPrompt(panelBlocks(stored), { user: 'Ari' }).includes(`<${workspaceTags[0]}>`));
  assert.equal(workspaceTags[1], 'Body_Update_Custom');
  // A save made before a tracker took the tag still opens in strict mode.
  for (const tag of ['Body_Update', 'Colors_Update', 'Current_Body', 'Dialogue_Colors']) {
    const old = { ...freshState().values, 'blockStack.order': ['world', 'c9'], 'blockStack.custom': [{ id: 'c9', label: 'Mine', tag, kind: 'text', content: 'x' }] };
    const strict = normalizeState({ schemaVersion: 3, values: old }, { strict: true, nativeMode: true }).values;
    assert.equal(strict['blockStack.custom'][0].tag, `${tag}_Custom`);
  }
});

test('a quiet generation ending during a reply that is not streamed does not cut the reply short', async () => {
  const BLOCK = 'Mira glares.\n\n<!--\n<World_Update>\nLoc: Tavern\nMira.Mood: furious\n</World_Update>\n-->';
  const keys = chat => createWorldReader()(chat).filter(row => row.index === 1).map(row => row.key).join(',');
  // A new reply: still read.
  {
    const st = await boot(opening());
    const started = st.now();
    await st.emit('GENERATION_STARTED', 'normal', {}, false); await st.emit('GENERATION_AFTER_COMMANDS', 'normal', {}, false);
    st.deactivate();
    await st.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Classify the emotion' }, false);
    st.deactivate(); await tick(1); await st.activate();
    await st.saveReply('normal', say, false, started);
    st.saveChat(); await st.activate(); await tick(5);
    assert.equal(heard(await st.bridge()), 1);
    st.host.dispose();
  }
  // A Continue: its blocks keep their names after a reload.
  {
    const st = await boot(opening());
    await st.generate('normal', { streaming: false, text: BLOCK });
    const before = keys(st.chat), last = st.chat.at(-1);
    await st.emit('GENERATION_STARTED', 'continue', {}, false); await st.emit('GENERATION_AFTER_COMMANDS', 'continue', {}, false);
    const started = new Date(st.clock - (Number(last.gen_finished) - Number(last.gen_started))); last.gen_started = started;
    st.deactivate();
    await st.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Classify' }, false); await tick(1); await st.activate();
    await st.saveReply('appendFinal', last.mes + ' ' + say, false, started);
    st.saveChat(); await st.activate(); await tick(5);
    assert.equal(heard(await st.bridge()), 1);
    st.reload();
    assert.equal(keys(st.chat), before);
    st.host.dispose();
  }
  // A HUD update the reply carries still gets its receipt.
  const ctx = makeContext([{ is_user: false, mes: 'Hello.', send_date: '2026-03-01T09:00:05.000Z' }, { is_user: true, mes: 'I pick up the stone.', send_date: '2026-03-01T09:01:00.000Z' }]);
  const slot = { value: '' }; ctx.setExtensionPrompt = (key, text) => { slot.value = text; };
  const writes = [];
  const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify({ values: {} }), setItem: key => writes.push(key) }, isReleaseSelected: async () => true });
  const E = (name, ...args) => ctx.eventSource.emit(ctx.eventTypes[name], ...args);
  await requests.queue('quest');
  await E('GENERATION_STARTED', 'normal', {}, false); await tick(5);
  const prompt = slot.value, id = /\["([0-9a-f]{32})"/.exec(prompt)[1];
  await E('CHAT_COMPLETION_SETTINGS_READY', { messages: [{ role: 'user', content: 'I pick up the stone.' }, { role: 'system', content: prompt }] }); await tick(5);
  await E('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Classify' }, false); await E('GENERATION_ENDED', 2); await tick(5);
  ctx.chat.push({ is_user: false, name: 'Mira', mes: 'Mira nods. Gather stones: 2/3 now.\n<Blocks>\n<Quest_Log>' + JSON.stringify([id, [['Gather stones', '2/3', 'Gather stones: 2/3 now.']]]) + '</Quest_Log>\n</Blocks>',
    send_date: '2026-03-01T09:01:09.000Z', gen_started: new Date('2026-03-01T09:01:01Z'), gen_finished: new Date('2026-03-01T09:01:09Z'), extra: {} });
  await E('MESSAGE_RECEIVED', 2, 'normal'); await tick(5);
  assert.ok(writes.some(key => key.includes('hud-receipt')));
  requests.dispose();
});

test('a send that never became a generation keeps its HUD request out of Impersonate and quiet prompts', async () => {
  for (const between of [['impersonate', {}], ['quiet', { quiet_prompt: 'Classify the emotion of the last message' }]]) {
    const ctx = makeContext([{ is_user: true, mes: 'hi', send_date: '2026-03-01T09:00:00.000Z' }, { is_user: false, mes: 'Hello.', send_date: '2026-03-01T09:00:05.000Z', gen_started: '2026-03-01T09:00:01.000Z', gen_finished: '2026-03-01T09:00:05.000Z', swipe_id: 0, swipes: ['Hello.'], swipe_info: [{}] }]);
    const slot = { value: '' }; ctx.setExtensionPrompt = (key, text) => { slot.value = text; };
    const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify({ values: {} }), setItem() {} }, isReleaseSelected: async () => true });
    const E = (name, ...args) => ctx.eventSource.emit(ctx.eventTypes[name], ...args);
    await requests.queue('quest');
    await E('GENERATION_STARTED', 'normal', {}, false); await tick(5);   // a slash command: no generation follows
    await E('GENERATION_STARTED', between[0], between[1], false); await tick(5);
    assert.doesNotMatch(slot.value, /Quest_Log/, between[0]);
    await E('GENERATION_ENDED', 2); await tick(5);
    ctx.chat.push({ is_user: true, mes: 'I open the door.', send_date: '2026-03-01T09:01:00.000Z' });
    await E('GENERATION_STARTED', 'normal', {}, false); await tick(5);
    assert.match(slot.value, /Quest_Log/, 'the next story reply asks for it');
    requests.dispose();
  }
});

test('an end SillyTavern does not wait for is read before the next generation starts', async () => {
  const { boot2, generateNS } = await import('./st-faithful.mjs');
  const BLOCK = 'Mira glares.\n\n<!--\n<World_Update>\nLoc: Tavern\nMira.Mood: furious\n</World_Update>\n-->';
  const keys = chat => createWorldReader()(chat).filter(row => row.index === 1).map(row => row.key).join(',');
  for (const opts of [{ extraEnded: 3 }, { slowEnded: true }]) {
    // Auto-continue right after a reply that is not streamed.
    const st = await boot2(opening(), opts);
    await generateNS(st, 'normal', BLOCK);
    const before = keys(st.chat);
    await generateNS(st, 'continue', ' ' + say); await tick(20);
    assert.equal(heard(await st.bridge()), 1, JSON.stringify(opts));
    st.reload();
    assert.equal(keys(st.chat), before, JSON.stringify(opts));
    st.host.dispose();
  }
});

test('a quiet generation inside or just before a send leaves the reply panels and HUD request in its story prompt', async () => {
  const { attachScene } = await import('../extension/native-scene.js');
  for (const mode of ['quick reply /gen inside the send', 'quiet that began before the send', 'generateRaw']) {
    const ctx = makeContext([{ is_user: false, mes: 'Hello.', send_date: '2026-03-01T09:00:05.000Z' }]);
    const slots = new Map(); ctx.setExtensionPrompt = (key, value) => { slots.set(key, value); };
    const state = freshState(); state.values['blockStack.order'] = [...state.values['blockStack.order'], 'chatter'];
    const storage = { getItem: () => JSON.stringify(state), setItem() {} };
    const scene = attachScene({ getContext: () => ctx, currentScope: () => 'S', storage, isReleaseSelected: async () => true });
    const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify({ values: {} }), setItem() {} }, isReleaseSelected: async () => true });
    const E = (name, ...args) => ctx.eventSource.emit(ctx.eventTypes[name], ...args);
    await requests.queue('quest');
    if (mode.startsWith('quiet')) { await E('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Summarize' }, false); await tick(5); }
    await E('GENERATION_STARTED', 'normal', {}, false); await tick(5);
    ctx.chat.push({ is_user: true, mes: 'I look around.', send_date: '2026-03-01T09:01:00.000Z', extra: {} });
    if (mode.startsWith('quick')) {
      await E('GENERATION_STARTED', 'quiet', { quiet_prompt: 'One word.' }, false); await tick(5);
      assert.equal(slots.get('radiance-within:reply-panels') || '', '', 'the /gen prompt has no panels');
      await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] }); await tick(5);
    }
    if (mode.startsWith('generateRaw')) { await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] }); await tick(5); }
    if (!mode.startsWith('generateRaw')) { await E('GENERATION_ENDED', 2); await tick(5); }   // the quiet generation's own end
    assert.ok(slots.get('radiance-within:reply-panels'), mode);
    assert.ok([...slots.values()].some(v => /Quest_Log/.test(v)), mode);
    await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal', messages: [] }); await tick(5);
    assert.equal(slots.get('radiance-within:reply-panels'), '', 'the story request uses them up');
    scene.dispose(); requests.dispose();
  }
});

test('a quiet generation\'s end never takes the panels or HUD request out of a story prompt being built', async () => {
  const { attachScene } = await import('../extension/native-scene.js');
  for (const mode of ['group: quiet began before the wrapper', 'quiet spans replies A and B', 'stop keeps a request queued during the reply']) {
    const ctx = makeContext([{ is_user: false, mes: 'Hello.', send_date: '2026-03-01T09:00:05.000Z' }]);
    const slots = new Map(); ctx.setExtensionPrompt = (key, value) => { slots.set(key, value); };
    const state = freshState(); state.values['blockStack.order'] = [...state.values['blockStack.order'], 'chatter'];
    const scene = attachScene({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify(state), setItem() {} }, isReleaseSelected: async () => true });
    const requests = createStoryRequests({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: () => JSON.stringify({ values: {} }), setItem() {} }, isReleaseSelected: async () => true });
    const E = async (name, ...args) => { await ctx.eventSource.emit(ctx.eventTypes[name], ...args); await tick(5); };
    const hud = () => [...slots.values()].some(v => /Quest_Log/.test(v));
    await requests.queue('quest');
    if (mode.startsWith('group')) {
      await E('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Summarize' }, false);
      await E('GENERATION_STARTED', 'normal', {}, false);   // the group wrapper
      await E('GENERATION_STARTED', 'normal', {}, false);   // its member
      ctx.chat.push({ is_user: true, mes: 'I look around.', send_date: '2026-03-01T09:01:00.000Z', extra: {} });
      await E('GENERATION_ENDED', 2);                       // the quiet generation's end
    } else if (mode.startsWith('quiet spans')) {
      await E('GENERATION_STARTED', 'normal', {}, false);   // reply A, which sends the request
      ctx.chat.push({ is_user: true, mes: 'A', send_date: '2026-03-01T09:01:00.000Z', extra: {} });
      await E('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Summarize' }, false);
      await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
      await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal', messages: [{ role: 'system', content: [...slots.values()].join('\n') }] });
      await E('GENERATION_ENDED', 2);                       // reply A's end
      await requests.queue('quest');
      ctx.chat.push({ is_user: false, mes: 'Mira nods.', send_date: '2026-03-01T09:01:09.000Z', extra: {} });
      await E('GENERATION_STARTED', 'normal', {}, false);   // reply B
      ctx.chat.push({ is_user: true, mes: 'B', send_date: '2026-03-01T09:02:00.000Z', extra: {} });
      await E('GENERATION_ENDED', 4);                       // the quiet generation ends while B's prompt is built
    } else {
      await E('GENERATION_STARTED', 'normal', {}, false);
      ctx.chat.push({ is_user: true, mes: 'A', send_date: '2026-03-01T09:01:00.000Z', extra: {} });
      await E('CHAT_COMPLETION_SETTINGS_READY', { type: 'normal', messages: [{ role: 'system', content: [...slots.values()].join('\n') }] });
      assert.equal(await requests.queue('quest'), true, 'a second request is taken while the first reply runs');
      await E('GENERATION_STOPPED');
      await E('GENERATION_ENDED', 2);
      ctx.chat.push({ is_user: false, mes: 'Mira…', send_date: '2026-03-01T09:01:09.000Z', extra: {} });
      await E('GENERATION_STARTED', 'normal', {}, false);
      ctx.chat.push({ is_user: true, mes: 'B', send_date: '2026-03-01T09:02:00.000Z', extra: {} });
    }
    assert.ok(slots.get('radiance-within:reply-panels'), mode);
    assert.ok(hud(), mode);
    scene.dispose(); requests.dispose();
  }
});
