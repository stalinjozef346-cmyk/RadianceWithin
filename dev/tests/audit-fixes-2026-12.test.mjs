// Regression tests for defects confirmed in the December 2026 independent audit.
// Each test reproduces the original failure and asserts the corrected behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { harness } from './shell-fixture.mjs';
import { attachSounds } from '../extension/native-sounds.js';

test('export still produces a file when the draft fails strict validation (save failure path)', async () => {
  const h = harness();
  h.test.saveNow();
  const notebook = h.test.state.values['demo.notebook'];
  h.test.state.values['demo.notebook'] = [...notebook, { id: 'T90', truth: 'x'.repeat(70000), hiddenFrom: '', when: '', changes: '', clueIdeas: '', clues: [], past: false }];
  h.test.changed();
  assert.equal(h.test.saveNow(), false, 'an over-limit draft cannot be saved');
  const before = h.blobs.size;
  await h.click({ action: 'export' });
  assert.equal(h.blobs.size, before + 1, 'export must still create a download');
  const payload = JSON.parse(await [...h.blobs.values()].at(-1).text());
  assert.equal(payload.originalValues['demo.notebook'].at(-1).truth.length, 70000, 'original text is kept in full');
  assert.ok(payload.repairNote, 'the file explains why it was trimmed');
  assert.ok(payload.state.values['demo.notebook'].every(t => t.truth.length <= 65536), 'the importable copy fits the schema');
});

test('Cinematic Sounds applies to every story reply type and the automatic turns of a group, but not to quiet runs', async () => {
  const bus = new EventEmitter();
  const store = new Map([['S', JSON.stringify({ values: { 'onomatopoeia.enabled': true } })]]);
  const calls = [];
  const ctx = { eventSource: bus, eventTypes: new Proxy({}, { get: (_, n) => n }), chat: [], setExtensionPrompt: (...a) => calls.push(a) };
  attachSounds({ getContext: () => ctx, currentScope: () => 'S', storage: { getItem: k => store.get(k) ?? null }, isReleaseSelected: async () => true });
  const injected = async (type, options = {}) => {
    calls.length = 0;
    await Promise.all(bus.listeners('GENERATION_STARTED').map(fn => fn(type, options, false)));
    return calls.some(c => c[0] === 'radiance-within:cinematic-sounds' && c[1].length > 0);
  };
  for (const type of ['normal', 'swipe', 'regenerate', 'continue']) assert.equal(await injected(type), true, type);
  assert.equal(await injected('quiet'), false);
  assert.equal(await injected('impersonate'), false);
  assert.equal(await injected('normal', { automatic_trigger: true }), true, 'a group turn on its own');
});
