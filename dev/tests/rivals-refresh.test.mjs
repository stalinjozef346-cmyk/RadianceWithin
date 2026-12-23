// Rivals review fixes: plain-http hashing, decline capacity, labelled imports
// and page states.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256Bytes, sha256Hex, randomId } from '../extension/sha256.js';
import {
  RIVAL_LIMITS, addRivalProposal, declineRivalProposal, acceptRivalProposal,
  exampleRivalProposal, normalizeRivalData,
} from '../extension/ui/rival-model.js';
import { renderRivals, handleRivalAction, invalidateRivalTransientState } from '../extension/ui/rivals.js';
import { normalizeState } from '../extension/ui/workspace-state.js';

test('The built-in SHA-256 matches Web Crypto, and ids work without randomUUID', async () => {
  for (const text of ['', 'abc', 'é漢字😀', 'x'.repeat(1000)]) {
    assert.equal(Buffer.from(sha256Bytes(new TextEncoder().encode(text))).toString('hex'), createHash('sha256').update(text).digest('hex'));
  }
  const subtle = Object.getOwnPropertyDescriptor(globalThis.crypto, 'subtle'), uuid = globalThis.crypto.randomUUID;
  Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined, configurable: true });
  globalThis.crypto.randomUUID = undefined;
  try {
    assert.equal(await sha256Hex('abc'), createHash('sha256').update('abc').digest('hex'));
    assert.match(randomId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  } finally {
    if (subtle) Object.defineProperty(globalThis.crypto, 'subtle', subtle); else delete globalThis.crypto.subtle;
    globalThis.crypto.randomUUID = uuid;
  }
});

const empty = () => ({ proposals: [], established: [], dismissedTriggers: [] });
const proposal = n => ({ ...exampleRivalProposal(), id: `rival_${n}`, triggerId: `trigger_${n}`, origin: 'manual' });

test('Declines never use up the room for new proposals', () => {
  let data = { ...empty(), dismissedTriggers: Array.from({ length: RIVAL_LIMITS.dismissedTriggers }, (_, i) => `old_${i}`) };
  data = addRivalProposal(data, proposal(1));
  assert.equal(data.proposals.length, 1);
  assert.equal(data.dismissedTriggers.length + data.proposals.length, RIVAL_LIMITS.dismissedTriggers);
  assert.ok(!data.dismissedTriggers.includes('old_0'));
  assert.ok(data.dismissedTriggers.includes('old_255'));
  data = declineRivalProposal(data, 'rival_1');
  assert.ok(data.dismissedTriggers.includes('trigger_1'));
  assert.throws(() => addRivalProposal(data, proposal(1)), /already declined/);
  // A saved workspace with full declines keeps its pending proposal on load.
  const loaded = normalizeRivalData({ proposals: [proposal(9)], established: [], dismissedTriggers: Array.from({ length: 256 }, (_, i) => `old_${i}`) });
  assert.equal(loaded.proposals.length, 1);
  assert.throws(() => { let full = empty(); for (let i = 0; i < 9; i++) full = addRivalProposal(full, proposal(i)); }, /at most 8 pending proposals/);
});

test('Imported Rivals errors name the part that failed without echoing private text', () => {
  const accepted = acceptRivalProposal(addRivalProposal(empty(), proposal(3)), 'rival_3');
  const broken = structuredClone(accepted);
  broken.established[0].id = 'bad id!';
  broken.established[0].profile.name = 'SECRET_NAME';
  assert.throws(() => normalizeState({ values: { 'rivalState.data': broken } }, { strict: true }), error => {
    assert.match(error.message, /^Rivals, established rival 1: Rival ID needs a safe/);
    assert.doesNotMatch(error.message, /SECRET_NAME/);
    return true;
  });
  assert.throws(() => normalizeState({ values: { 'rivalState.data': { ...empty(), proposals: [{ ...proposal(4), approach: 'rival' }] } } }, { strict: true }), /^TypeError: Rivals, proposal 1: Initial approach/);
});

test('The example is only offered in the local preview, and its button follows its state', async () => {
  invalidateRivalTransientState();
  const state = { nativeMode: false, values: { 'rivalState.data': empty() } };
  assert.match(renderRivals(state), /data-action="rival:example"/);
  assert.doesNotMatch(renderRivals({ ...state, nativeMode: true }), /data-action="rival:example"/);
  assert.match(renderRivals({ ...state, nativeMode: true }), /When someone in the story sets out to be your rival, they appear here/);
  const toasts = [];
  const api = { state: { ...state, nativeMode: true }, toast: text => toasts.push(text), render() {}, modal() {}, closeModal() {}, changed() {} };
  await handleRivalAction('rival:example', { dataset: {} }, api);
  assert.match(toasts.at(-1), /only shown in the local preview/);
  const accepted = acceptRivalProposal(addRivalProposal(empty(), exampleRivalProposal()), exampleRivalProposal().id);
  state.values['rivalState.data'] = accepted;
  assert.match(renderRivals(state), /View example rival/);
  state.values['rivalState.data'] = declineRivalProposal(addRivalProposal(empty(), exampleRivalProposal()), exampleRivalProposal().id);
  assert.doesNotMatch(renderRivals(state), /data-action="rival:example"/);
});

test('Limits are shown before anyone starts a draft', () => {
  invalidateRivalTransientState();
  let data = empty();
  for (let i = 0; i < RIVAL_LIMITS.proposals; i++) data = addRivalProposal(data, proposal(i));
  const html = renderRivals({ nativeMode: true, values: { 'rivalState.data': data } });
  assert.match(html, /rv-limit-note/);
  assert.match(html, /data-action="rival:new" disabled/);
});
