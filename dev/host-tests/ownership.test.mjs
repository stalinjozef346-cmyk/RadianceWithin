import assert from 'node:assert/strict';
import test from 'node:test';
import {openWorkspace, scopeKey, selectedPresetName} from '../extension/host-state.js';

function context() {
  return {
    chatId: 'original',
    characters: [{avatar: '001.png', name: 'Alex'}, {avatar: '002.png', name: 'Alex'}],
    characterId: 0,
    chat: [{is_user: true, mes: 'I leave.', send_date: 1}, {mes: 'The door closes.', swipe_id: 0, send_date: 2}],
  };
}

test('scope separates accounts, identical character names, chat branches, personas and groups', () => {
  const ctx = context();
  const scopes = [scopeKey(ctx, 'acct', 'one'), scopeKey(ctx, 'acct', 'two'), scopeKey(ctx, 'other', 'one')];
  scopes.push(scopeKey({...ctx, chatId: 'branch'}, 'acct', 'one'));
  scopes.push(scopeKey({...ctx, characterId: 1}, 'acct', 'one'));
  scopes.push(scopeKey({...ctx, groupId: '001.png'}, 'acct', 'one'));
  assert.equal(new Set(scopes).size, 6);
  assert.equal(scopeKey({...ctx, characterId: undefined}, 'acct', 'one'), null);
  assert.equal(scopeKey(ctx, undefined, 'one'), null);
  assert.equal(scopeKey(ctx, 'acct', ''), null);
  assert.equal(scopeKey({...ctx, chatId: ''}, 'acct', 'one'), null);
});

test('manual snapshots are atomic, scope-bound and exclude ephemeral host data', () => {
  const data = new Map();
  let quota = false;
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem(key, value) { if (quota) throw new Error('quota'); data.set(key, value); },
  };
  let scope = 'A';
  const open = key => openWorkspace({key, storage, isCurrent: () => scope === key});
  const first = open('A');
  const second = open('A');
  assert.equal(first.load(), null);
  assert.equal(second.load(), null);
  const state = {schemaVersion: 3, values: {draft: 'A private manual record'}, host: {secret: 'example'}, nativeMode: true};
  first.save(state);
  assert.equal(first.load().values.draft, state.values.draft);
  assert.equal(first.load().host, undefined);
  assert.equal(first.load().nativeMode, undefined);
  assert.throws(() => second.save(state), /newer/);
  const before = data.get('A');
  quota = true;
  assert.throws(() => first.save({...state, values: {draft: 'replacement'}}), /quota/);
  assert.equal(data.get('A'), before);
  scope = 'B';
  assert.throws(() => first.load(), /changed/);
  assert.throws(() => first.save(state), /changed/);
  assert.equal(open('B').load(), null);
  assert.equal(data.size, 1);
});

test('corrupt or oversized manual saves cannot be overwritten by an empty state', () => {
  for (const original of ['{bad', '{"schemaVersion":77,"values":{}}', 'x'.repeat(4_000_001)]) {
    let written = false;
    const api = openWorkspace({key: 'A', storage: {getItem: () => original, setItem: () => { written = true; }}, isCurrent: () => true});
    assert.throws(() => api.load(), /preserved/);
    assert.throws(() => api.save({schemaVersion: 3, values: {}}), /load/);
    assert.equal(written, false);
  }
});

test('preset observation reads only the selected display name', () => {
  const methods = [];
  const manager = new Proxy({getSelectedPresetName: () => 'User preset'}, {get(target, prop) { methods.push(prop); return target[prop]; }});
  assert.equal(selectedPresetName({getPresetManager: () => manager}), 'User preset');
  assert.deepEqual(methods, ['getSelectedPresetName']);
  assert.equal(selectedPresetName({}), undefined);
});
