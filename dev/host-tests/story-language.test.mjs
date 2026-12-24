// The story language in a running extension: the open chat's own, or the carried settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount, EVENT_TYPES } from './st-host.mjs';

const SLOT = 'radiance-within:story-language';
const settings = { preset_settings_openai: 'My tags', prompts: [{ identifier: 'main', content: '[[prompt1]]\n[[Language]]\n[[pronouns]]' }], prompt_order: [] };
async function start() {
  let live = null;
  const version = { id: 'mine', label: 'Mine', engine: { p1: 'Tell the story.' }, style: '' };
  const h = await mount({
    characters: [{ avatar: 'Alice.png', name: 'Alice', chat: 'Alice 1' }, { avatar: 'Bob.png', name: 'Bob', chat: 'Bob 1' }],
    attachRuntime: async (ctx, given) => { live = given.live; return () => {}; },
    versionStore: { ensureLoaded: async () => {}, state: () => ({}), get: () => null, active: () => version },
  });
  for (let i = 0; i < 5; i++) await new Promise(resolve => setTimeout(resolve, 0));
  Object.assign(h.st, { mainApi: 'openai', chatCompletionSettings: settings });
  return {
    ...h,
    async change(values) { const { bridge } = await h.open(); const state = bridge.load(); Object.assign(state.values, values); bridge.save(state); h.close(); },
    async tags() { const messages = [{ role: 'system', content: settings.prompts[0].content }]; await live.fillMegumin(messages); return messages[0].content; },
  };
}

test('the tags follow the open chat, a new chat starts with what was set last, and without a chat the carried settings count', async () => {
  const h = await start();
  assert.match(await h.tags(), /MUST BE IN ENGLISH ONLY\.\s*$/);
  await h.change({ 'story.language': 'Polish', 'story.pronouns': 'she' });
  assert.match(await h.tags(), /IN POLISH ONLY[\s\S]*\{\{user\}\} is female/);
  h.st.characterId = 1;
  assert.match(await h.tags(), /IN POLISH ONLY/, 'a new chat');
  await h.change({ 'story.language': 'Klingon', 'story.pronouns': 'he' });
  assert.match(await h.tags(), /IN KLINGON ONLY[\s\S]*is male/);
  h.st.characterId = 0;
  assert.match(await h.tags(), /IN POLISH ONLY[\s\S]*is female/, 'the first chat keeps its own');
  h.st.characterId = undefined; h.st.chat = [];
  assert.match(await h.tags(), /IN KLINGON ONLY/, 'no chat');
});

test('one set of settings gives every chat the same language', async () => {
  const h = await start();
  await h.change({ 'story.language': 'French' });
  h.st.characterId = 1;
  await h.change({ 'story.language': 'Thai' });
  const { bridge } = await h.open(); bridge.load(); assert.equal(bridge.setSharing(true), true); h.close();
  h.st.characterId = 0;
  assert.match(await h.tags(), /IN THAI ONLY/);
});

test('Radiance Within Live gets the rule beside it, and another preset gets nothing', async () => {
  const h = await start(), slots = new Map();
  h.st.onPrompt = (key, text) => { if (text) slots.set(key, text); else slots.delete(key); };
  await h.change({ 'story.language': 'Polish' });
  h.st.chatCompletionSettings = { preset_settings_openai: 'Radiance Within Live', prompts: [] };
  await h.eventSource.emit(EVENT_TYPES.GENERATION_STARTED, 'normal', {}, false);
  assert.match(slots.get(SLOT), /IN POLISH ONLY/);
  h.st.chatCompletionSettings = { preset_settings_openai: 'Default', prompts: [] };
  await h.eventSource.emit(EVENT_TYPES.GENERATION_STARTED, 'normal', {}, false);
  assert.equal(slots.has(SLOT), false);
  h.host.dispose?.();
});
