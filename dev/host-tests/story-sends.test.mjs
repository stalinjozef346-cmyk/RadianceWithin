// What a story reply is sent when other generations start or end inside the send, and when it
// is a group's automatic turn or a Continue. The event order is that of SillyTavern's
// public/script.js: Generate (GENERATION_STARTED, slash commands, the player's message,
// interceptors, the prompt with its slots, CHAT_COMPLETION_SETTINGS_READY, the request) and
// hideStopButton, whose GENERATION_ENDED nobody waits for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { freshState } from '../extension/ui/workspace-state.js';
import { attachWorld } from '../extension/native-world.js';
import { attachBonds } from '../extension/native-bonds.js';
import { attachAbilities } from '../extension/native-abilities.js';
import { attachBody } from '../extension/native-body.js';
import { attachQuests } from '../extension/native-quests.js';
import { attachFamily } from '../extension/native-family.js';
import { attachReputation } from '../extension/native-reputation.js';
import { attachRivals } from '../extension/native-rivals.js';
import { attachRelations } from '../extension/native-relations.js';
import { attachRooms } from '../extension/native-rooms.js';
import { attachSeeds } from '../extension/native-seeds.js';
import { attachNotebook } from '../extension/native-notebook.js';
import { attachLanguage } from '../extension/native-language.js';
import { attachSounds } from '../extension/native-sounds.js';
import { attachWriting } from '../extension/native-writing.js';
import { attachDialoguePrompt } from '../extension/native-dialogue.js';
import { attachScene } from '../extension/native-scene.js';

const ATTACH = [attachWorld, attachBonds, attachAbilities, attachBody, attachQuests, attachFamily, attachReputation, attachRivals, attachRelations,
  attachSeeds, attachRooms, attachNotebook, attachLanguage, attachSounds, attachWriting, attachDialoguePrompt, attachScene];
const NAMES = ['GENERATION_STARTED', 'GENERATION_STOPPED', 'GENERATION_ENDED', 'CHAT_COMPLETION_SETTINGS_READY', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED'];
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
const HABIT = '*She raises an eyebrow.* "Wait, the gate?" *Her breath hitches.*';
const said = mes => ({ is_user: true, mes, send_date: '2026-03-01T09:00:00.000Z', extra: {} });
const reply = mes => ({ is_user: false, mes, swipe_id: 0, send_date: '2026-03-01T09:00:05.000Z', extra: {} });

// Every system on, in a chat where each has something to say.
function open({ ended = 0, slow = false } = {}) {
  const state = freshState();
  Object.assign(state.values, { 'blockStack.order': [...new Set([...state.values['blockStack.order'], 'world', 'inventory', 'quests', 'body', 'bonds', 'chatter'])],
    'onomatopoeia.enabled': true, 'addons.color': true, 'story.language': 'German' });
  const slots = {}, map = new Map(), release = { on: true };
  const list = type => map.get(type) ?? map.set(type, []).get(type);
  // lib/eventemitter.js: listeners run in order, each one awaited.
  const eventSource = { on: (type, fn) => { list(type).push(fn); }, makeFirst: (type, fn) => { list(type).unshift(fn); }, removeListener: (type, fn) => { const all = list(type), at = all.indexOf(fn); if (at >= 0) all.splice(at, 1); },
    async emit(type, ...args) { for (const fn of [...list(type)]) await fn(...args); } };
  // Other extensions that listen to the end of a generation before Radiance Within does.
  for (let n = 0; n < ended; n++) eventSource.on('GENERATION_ENDED', () => {});
  if (slow) eventSource.on('GENERATION_ENDED', () => tick(3));
  const ctx = { chat: [said('Hi.'), reply(HABIT), said('Go on.'), reply(HABIT), said('And?'), reply(HABIT)], name1: 'Ari', name2: 'Mira', characterId: 0, characters: [{ avatar: 'mira.png', name: 'Mira' }], mainApi: 'openai', chatCompletionSettings: {},
    eventTypes: Object.fromEntries(NAMES.map(name => [name, name])), eventSource, setExtensionPrompt(name, value, position, depth, scan, role, filter) { slots[name] = { value, position, filter }; } };
  const scope = { id: 'chat-1' };
  const config = { getContext: () => ctx, currentScope: () => scope.id, storage: { getItem: () => JSON.stringify(state), setItem() {} }, isReleaseSelected: async () => release.on, document: null };
  const attached = ATTACH.map(attach => attach(config));
  const emit = (type, ...args) => eventSource.emit(type, ...args);
  const story = { stop: false };
  // unblockGeneration -> hideStopButton: the end is told once, and nobody waits for it.
  const unblock = () => { if (story.stop) { story.stop = false; emit('GENERATION_ENDED', ctx.chat.length); } };
  // getExtensionPrompt: the slots in the chat whose filter lets them through.
  const prompt = async () => (await Promise.all(Object.entries(slots).map(async ([name, slot]) => slot.position === 1 && slot.value && (!slot.filter || await slot.filter()) ? name.replace('radiance-within:', '') : null))).filter(Boolean).sort();
  // Generate(): returns the slots its request carried. inside: what runs in the send (USER_MESSAGE_RENDERED, the interceptors).
  async function generate(type, { options = {}, user = '', inside = null, answer = '', fail = '', dry = false } = {}) {
    await emit('GENERATION_STARTED', type, options, dry);
    if (dry) return prompt();
    if (fail === 'command') { unblock(); return null; }
    story.stop = true;
    if (user) ctx.chat.push(said(user));
    await inside?.();
    if (fail === 'before') { unblock(); return null; }
    const got = await prompt();
    await emit('CHAT_COMPLETION_SETTINGS_READY', { type, messages: [] });
    if (fail === 'request') { unblock(); return got; }
    await tick();
    if (type === 'continue') ctx.chat.at(-1).mes += answer; else if (type !== 'quiet' && type !== 'impersonate') ctx.chat.push(reply(answer || 'Mira nods.'));
    unblock();
    return got;
  }
  return { ctx, state, slots, scope, release, emit, prompt, generate, unblock, story, quiet: () => generate('quiet', { options: { quiet_prompt: 'One word.' } }), left: () => Object.values(slots).filter(slot => slot.value).length,
    attached, listeners: () => [...map.values()].flat().length, dispose() { for (const item of attached) item.dispose(); } };
}

const ALL = readdirSync(new URL('../extension/', import.meta.url)).filter(name => /^native-.*\.js$/.test(name))
  .map(name => /SLOT = 'radiance-within:([\w-]+)'/.exec(readFileSync(new URL(`../extension/${name}`, import.meta.url), 'utf8'))?.[1]).filter(Boolean).sort();

test('a story reply carries the instruction of every system, once', async () => {
  const h = open();
  assert.equal(ALL.length, ATTACH.length, 'this file attaches every system that has a slot');
  assert.deepEqual(await h.generate('normal', { user: 'I look around.' }), ALL);
  assert.equal(h.left(), 0, 'its own request uses them up');
  for (const type of ['swipe', 'regenerate', 'continue']) assert.deepEqual(await h.generate(type), ALL, type);
  h.dispose();
  assert.equal(h.listeners(), 0);
});

test('another generation inside the send takes nothing out of the story prompt, and gets none of it', async () => {
  const cases = {
    'a quick reply\'s /gen': async h => { assert.deepEqual(await h.quiet(), [], 'the /gen prompt'); },
    'two of them': async h => { assert.deepEqual([await h.quiet(), await h.quiet()], [[], []]); },
    'Vector Storage summing up messages (generateRaw)': h => h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] }),
    'Impersonate': async h => { assert.deepEqual(await h.generate('impersonate'), []); },
    'a quiet generation whose request fails': async h => { assert.deepEqual(await h.generate('quiet', { options: { quiet_prompt: 'One word.' }, fail: 'request' }), []); },
    'the prompt being counted (dry run)': async h => { await h.generate('normal', { dry: true }); },
  };
  for (const type of ['normal', 'swipe', 'regenerate', 'continue']) for (const [name, inside] of Object.entries(cases)) {
    const h = open();
    assert.deepEqual(await h.generate(type, { user: type === 'normal' ? 'I look around.' : '', inside: () => inside(h) }), ALL, `${type}: ${name}`);
    await tick(5);
    assert.equal(h.left(), 0, `${type}: ${name}, nothing left behind`);
    h.dispose();
  }
});

test('the end of another generation takes nothing out of the story prompt', async () => {
  for (const how of [{}, { ended: 3 }, { ended: 12 }, { slow: true }]) {
    // A quiet generation that began before the send and ends inside it.
    const h = open(how);
    await h.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Summarize' }, false);
    await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
    h.story.stop = true;
    assert.deepEqual(await h.generate('normal', { user: 'I look around.', inside: async () => { h.unblock(); await tick(8); } }), ALL, JSON.stringify(how));
    // Auto-continue, and the next member of a group: the reply before has just ended.
    assert.deepEqual(await h.generate('continue'), ALL, `auto-continue ${JSON.stringify(how)}`);
    assert.deepEqual(await h.generate('normal'), ALL, `the next member ${JSON.stringify(how)}`);
    assert.deepEqual(await h.generate('normal'), ALL, `the member after ${JSON.stringify(how)}`);
    await tick(8);
    assert.equal(h.left(), 0);
    h.dispose();
  }
});

test('a quiet generation that starts while the story reply is being prepared gets none of it', async () => {
  const h = open();
  const started = h.emit('GENERATION_STARTED', 'normal', {}, false);
  await h.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'Classify' }, false);
  await started;
  assert.deepEqual(await h.prompt(), []);
  await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
  assert.deepEqual(await h.prompt(), ALL);
  h.dispose();
});

test('a stopped or failed reply and another chat leave nothing behind', async () => {
  const h = open();
  // Stop while the prompt is built, also during a quiet generation inside the send.
  for (const type of ['normal', 'quiet']) {
    await h.emit('GENERATION_STARTED', 'normal', {}, false);
    if (type === 'quiet') await h.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'x' }, false);
    h.emit('GENERATION_STOPPED');
    await tick();
    assert.equal(h.left(), 0, type);
    await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
    assert.equal(h.left(), 0, `${type}: a stopped reply does not come back`);
  }
  // A stop is read before the next reply starts, even behind an extension that waits.
  assert.deepEqual(await h.generate('normal', { inside: async () => { h.emit('GENERATION_STOPPED'); await h.emit('GENERATION_STARTED', 'normal', {}, false); await tick(5); } }), ALL);
  // The API answers with an error: the request had them, the slots are empty.
  assert.deepEqual(await h.generate('normal', { fail: 'request' }), ALL);
  assert.equal(h.left(), 0);
  // Another chat, also while they are held out of a quiet prompt.
  for (const event of ['CHAT_CHANGED', 'CHAT_DELETED', 'CHAT_RENAMED', 'GROUP_CHAT_DELETED', 'PERSONA_CHANGED']) for (const held of [false, true]) {
    await h.emit('GENERATION_STARTED', 'normal', {}, false);
    if (held) await h.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'x' }, false);
    await h.emit(event);
    if (held) await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
    assert.equal(h.left(), 0, event);
  }
  h.dispose();
});

test('instructions whose reply was never sent stay out of every other generation, and the next story reply gets new ones', async () => {
  for (const fail of ['command', 'before']) {
    const h = open();
    assert.equal(await h.generate('normal', { fail }), null);
    assert.deepEqual(await h.quiet(), [], fail);
    assert.deepEqual(await h.generate('impersonate'), [], fail);
    // Another chat or preset without the event for it: the filters stand guard.
    const chat = h.ctx.chat;
    h.ctx.chat = [said('Elsewhere.')];
    assert.deepEqual(await h.prompt(), [], `${fail}: another chat`);
    h.ctx.chat = chat; h.release.on = false;
    assert.deepEqual(await h.prompt(), [], `${fail}: another preset`);
    h.release.on = true;
    assert.deepEqual(await h.generate('normal', { user: 'Again.' }), ALL, fail);
    assert.equal(h.left(), 0, fail);
    h.dispose();
  }
});

test('a system switched off while its instruction waits does not come back', async () => {
  const h = open();
  const off = { 'bonds.tracking': 'bonds', 'seeds.enabled': 'seeds', 'story.language': 'story-language', 'addons.color': 'dialogue-colors', 'bodyState.enabled': 'body-state' };
  const got = await h.generate('normal', { user: 'I look around.', inside: async () => {
    await h.emit('GENERATION_STARTED', 'quiet', { quiet_prompt: 'x' }, false);
    for (const key of Object.keys(off)) h.state.values[key] = key === 'story.language' ? 'English' : false;
    for (const item of h.attached) item.refresh?.();
    await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'quiet', messages: [] });
  } });
  assert.deepEqual(got, ALL.filter(name => !Object.values(off).includes(name)));
  h.dispose();
});

test('the automatic turns of a group are story replies like any other', async () => {
  const h = open();
  assert.deepEqual(await h.generate('normal', { options: { automatic_trigger: true } }), ALL);
  assert.deepEqual(await h.generate('continue', { options: { automatic_trigger: true } }), ALL);
  assert.equal(h.left(), 0);
  h.dispose();
});

test('a Continue asks for the reply panels the reply does not hold yet, and for no other', async () => {
  const thoughts = '<NPC_Inner_Chatter>\nMira: He means it.\n</NPC_Inner_Chatter>', mood = '<Weather>\nSky: rain\nWind: none\n</Weather>', story = '*Mira sits down. She hands you two app';
  const h = open();
  h.state.values['blockStack.custom'] = [{ id: 'custom-1', label: 'Weather', tag: 'Weather', kind: 'fields', content: 'Sky\nWind', desc: '', visibility: 'open' }];
  h.state.values['blockStack.order'] = [...h.state.values['blockStack.order'], 'custom-1'];
  const base = [said('Hi.'), reply(`*Mira waves.*\n<!--\n<NPC_Inner_Chatter>\nMira: A stranger.\n</NPC_Inner_Chatter>\n<Weather>\nSky: clear\nWind: soft\n</Weather>\n-->`), said('Go on.')];
  const asked = async message => {
    h.ctx.chat = [...base, message];
    await h.emit('GENERATION_STARTED', 'continue', {}, false);
    const text = h.slots['radiance-within:reply-panels']?.value ?? '';
    await h.emit('CHAT_COMPLETION_SETTINGS_READY', { type: 'continue', messages: [] });
    return { text, tags: ['NPC_Inner_Chatter', 'Weather'].filter(tag => text.includes(`</${tag}>`)) };
  };
  const cut = await asked(reply(story));
  assert.deepEqual(cut.tags, ['NPC_Inner_Chatter', 'Weather'], 'cut off in the story');
  assert.match(cut.text, /Mira: A stranger\./, 'the reply before gives the last thoughts');
  assert.match(cut.text, /Sky: clear; Wind: soft/, 'and the last values');
  assert.deepEqual((await asked(reply(`${story}les.*\n<!--\n<NPC_Inner_Chatter>\nMira: He me`))).tags, ['NPC_Inner_Chatter', 'Weather'], 'cut off inside the thoughts');
  assert.deepEqual((await asked(reply(`${story}les.*\n<!--\n${thoughts}\n<Wea`))).tags, ['Weather'], 'cut off after the thoughts');
  assert.equal((await asked(reply(`${story}les.*\n<!--\n${thoughts}\n${mood}\n-->`))).text, '', 'a complete reply');
  assert.equal((await asked(said('I wal'))).text, '', 'your own message');
  h.dispose();
});
