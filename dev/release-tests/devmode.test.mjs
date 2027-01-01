import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { releaseName, releaseSections, engineName, styleName, storyTypes, inspectMessages } from '../extension/release/contract.js';
import { SLOTS, planningText, versionSections, checkVersion, parseEngineFile, outline, macroName, sizeGroups, meguminCleanup } from '../extension/release/engine-format.js';
import { buildFramePreset, frameName, frameIdentifier, matchesFrame, enabledSlots } from '../extension/release/frame.js';
import { createVersionStore, loadBuiltinSources, BUILTINS, BUILTIN_ID } from '../extension/release/version-store.js';
import { sha256Hex } from '../extension/sha256.js';
import { createLiveAssembly } from '../extension/live-assembly.js';
import { attachReleaseRuntime, getReleaseStatus, matchesRelease, selectedMode } from '../extension/release-runtime.js';
import { installFrame, frameStatus, createHostVersionStore } from '../extension/engine-versions.js';
import { openWorkspace } from '../extension/host-state.js';
import { publicSectionSizes } from '../extension/ui/token-breakdown.js';

const sources = new URL('../extension/release/sources/', import.meta.url);
const fileFetch = async url => new Response(await readFile(url));
const builtin = await loadBuiltinSources(sources, fileFetch);
const engineText = await readFile(new URL(engineName, sources), 'utf8');
const release = JSON.parse(await readFile(new URL('../extension/release/' + releaseName + '.json', import.meta.url), 'utf8'));
const memoryStore = (initial = null) => {
  let saved = initial;
  let n = 0;
  return createVersionStore({ read: () => structuredClone(saved), write: value => { saved = structuredClone(value); }, loadBuiltin: async () => builtin, makeId: () => 'v-test-' + ++n, now: () => '2026-12-04T18:00:00.000Z' });
};

test('Megumin think rule: wrapper receives the CoT at {Thinking}, default wrapper when empty, appended when the marker is missing', () => {
  assert.equal(planningText('{Thinking}', 'COT'), 'COT');
  assert.equal(planningText('', 'COT'), '<think>\nCOT\n</think>');
  assert.equal(planningText('  ', 'COT'), '<think>\nCOT\n</think>');
  assert.equal(planningText('<plan>', 'COT'), '<plan>\nCOT');
  assert.equal(planningText('A {Thinking} B {Thinking}', 'x'), 'A x B x');
  assert.equal(planningText('<think>{Thinking}</think>', ''), '');
});

test('the built-in version sends the fixed release text, section for section and in the same order', async () => {
  const version = { engine: builtin.engine, style: builtin.style };
  const all = versionSections(version).filter(section => section.text);
  const key = section => section.identifier.replace('radiance-within-holo-', '');
  // Dialogue Colors is an add-on: off by default in both, and in the same place when on.
  const live = all.filter(section => !section.addon);
  const fixed = releaseSections(release);
  assert.deepEqual(live.map(section => section.key), fixed.map(key));
  // Byte for byte, line endings included.
  assert.deepEqual(live.map(section => section.text), fixed.map(section => section.content));
  const colorOn = structuredClone(release);
  colorOn.prompt_order[0].order.find(row => row.identifier === 'radiance-within-holo-dialogueColor').enabled = true;
  const fixedOn = releaseSections(release, colorOn);
  assert.deepEqual(all.map(section => section.key), fixedOn.map(key));
  assert.deepEqual(all.map(section => section.text), fixedOn.map(section => section.content));
  assert.equal(all[all.findIndex(section => section.key === 'formattingRules') - 1].key, 'dialogueColor');
  // The built-in is the supplied files, unchanged.
  const engineFile = JSON.parse(engineText);
  for (const field of ['p1', 'p3', 'p4', 'p5', 'p6', 'cot', 'dialogueColor', 'formattingRules', 'banlistBuiltIn', 'finalChecks', 'userControl']) {
    assert.equal(all.find(section => section.key === (field === 'cot' ? 'planning' : field)).text, engineFile[field], field);
  }
  assert.equal(all.find(section => section.key === 'writing').text, await readFile(new URL(styleName, sources), 'utf8'));
  assert.ok(all.find(section => section.key === 'writing').text.includes('\r\n'), 'the style keeps its own line endings');
  assert.deepEqual(sizeGroups(version), { ...publicSectionSizes });
});

test('imports accept a Megumin engine export or a wrapper with one engine, and explain every part', () => {
  const engine0 = JSON.parse(engineText);
  const ok = checkVersion({ engineText, engineFile: engineName, styleText: builtin.style, styleFile: styleName });
  assert.ok(ok.ok, ok.errors.join(' '));
  assert.equal(ok.version.label, 'Holo Spectrum V1.5');
  assert.equal(ok.version.engine.npc_inner_chatter, engine0.npc_inner_chatter, 'the Inner Chatter text is kept for the Character thoughts block');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);
  assert.equal(ok.version.engine.dialogueColor, engine0.dialogueColor, 'the Dialogue Colors text is kept, not dropped');
  assert.ok(ok.notes.some(note => note.includes('{{user}}') && note.includes('{{char}}')));
  assert.ok(ok.notes.some(note => note.includes('Dialogue Colors')));
  assert.ok(ok.notes.some(note => note.includes('Core Engine 2')));
  const engine = JSON.parse(engineText);
  for (const wrapped of [[engine], { modes: [engine] }, { engine }]) {
    assert.equal(parseEngineFile(JSON.stringify(wrapped)).p1, engine.p1);
  }
  assert.throws(() => parseEngineFile(JSON.stringify({ modes: [engine, engine] })), /2 engines/);
  assert.throws(() => parseEngineFile('{"p1":'), /not valid JSON/);
  const bad = (change, pattern) => {
    const result = checkVersion({ engineText: JSON.stringify({ ...engine, ...change }), styleText: '' });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(' '), pattern);
  };
  bad({ p1: 5 }, /"p1" must be text/);
  bad({ p1: '', p3: '', p4: '', p5: '', p6: '' }, /None of p1 to p6/);
  bad({ p6: engine.p6 + ' {{radiance_p1}}' }, /own slot macros/);
  const warned = checkVersion({ engineText: JSON.stringify({ ...engine, p6: engine.p6 + '\n[[aiprompt]]', customToggles: [{ id: 't' }], extraField: 'x', prefill: 'Sure,' }), styleText: null, keptStyle: 'S' });
  assert.ok(warned.ok);
  const text = warned.warnings.join(' ');
  assert.doesNotMatch(text, /\[\[aiprompt\]\]/, 'the style tag is filled, not removed');
  assert.match(warned.notes.join(' '), /style goes inside the engine, where \[\[aiprompt\]\] stands/);
  assert.match(text, /1 custom toggle/);
  assert.match(text, /extraField/);
  assert.match(text, /Assistant Prefill card/);
  assert.doesNotMatch([...warned.warnings, ...warned.notes].join(' '), /megumin/i);
  assert.equal(warned.version.style, 'S');
  assert.match(warned.notes.join(' '), /writing style from the active version is kept/);
  assert.equal(checkVersion({ engineText: JSON.stringify({ ...engine, think: '' }), styleText: '' }).version.engine.think, '');
});

test('Megumin cleanup: known tags and their lines removed, unknown tags kept, long blank runs collapsed', () => {
  assert.equal(meguminCleanup('A\n[[aiprompt]]\nB [[user]] C\n\n\n\nD [[custom]]'), 'A\nB  C\n\nD [[custom]]');
  assert.equal(meguminCleanup('A\r\n  [[style]]  \r\nB'), 'A\r\nB');
  const version = { engine: { p1: 'Rules\n[[aiprompt]]', cot: '' }, style: '' };
  assert.equal(versionSections(version)[0].text, 'Rules\n');
  // Whitespace-only fields count as empty, as in Megumin.
  const spaced = checkVersion({ engineText: JSON.stringify({ p1: 'x', p2: '\n', finalChecks: '  ' }), styleText: '' });
  assert.match(spaced.notes.join(' '), /Empty, so not sent: Core Engine 2,.*Final Checks/);
});

test('the frame has the release layout, one macro per card, and the same exact gate except the prefill switch', () => {
  const frame = buildFramePreset();
  const ids = frame.prompt_order[0].order.map(row => row.identifier);
  const releaseIds = release.prompt_order[0].order.map(row => row.identifier.replace('radiance-within-holo-', 'radiance-within-live-'));
  // The release leaves out its empty p2 card; the frame keeps p2 and adds the (switched off) prefill card last.
  assert.deepEqual(ids.filter(id => ![frameIdentifier('prefill'), frameIdentifier('p2')].includes(id)), releaseIds);
  assert.equal(ids.at(-1), frameIdentifier('prefill'));
  assert.equal(ids[ids.indexOf(frameIdentifier('p1')) + 1], frameIdentifier('p2'));
  const enabled = order => Object.fromEntries(order.map(row => [row.identifier.replace('radiance-within-holo-', 'radiance-within-live-'), row.enabled]));
  const frameEnabled = enabled(frame.prompt_order[0].order);
  // The fixed release's Dialogue Colors card is off until switched on; the frame's card stays on
  // and its macro follows the switch in Dialogue & Sounds.
  const color = frameIdentifier('dialogueColor');
  assert.equal(enabled(release.prompt_order[0].order)[color], false);
  assert.equal(frameEnabled[color], true);
  for (const [id, on] of Object.entries(enabled(release.prompt_order[0].order))) if (id !== color) assert.equal(frameEnabled[id], on, id);
  for (const slot of SLOTS) {
    const card = frame.prompts.find(prompt => prompt.identifier === frameIdentifier(slot.key));
    assert.equal(card.content, `{{${macroName(slot.key)}}}`);
    assert.equal(card.role, slot.role);
    assert.deepEqual(card.injection_trigger, storyTypes);
  }
  assert.equal(frame.prompt_order[0].order.find(row => row.identifier === frameIdentifier('prefill')).enabled, false);
  assert.ok(Object.keys(frame).every(key => !/model|proxy|endpoint|token|temperature|provider/.test(key)));
  assert.ok(matchesFrame(structuredClone(frame)));
  const prefillOn = structuredClone(frame);
  prefillOn.prompt_order[0].order.find(row => row.identifier === frameIdentifier('prefill')).enabled = true;
  assert.ok(matchesFrame(prefillOn));
  assert.ok(enabledSlots(prefillOn).includes('prefill'));
  for (const change of [
    f => { f.prompts[1].content += 'x'; }, f => { f.prompt_order[0].order[1].enabled = false; }, f => f.prompts.push({ identifier: 'extra' }),
    f => { f.assistant_prefill = 'x'; }, f => f.prompt_order[0].order.reverse(),
  ]) { const copy = structuredClone(frame); change(copy); assert.equal(matchesFrame(copy), false); }
});

test('versions: built-in by default, import, switch, rename, keep the style, delete back to built-in, limit', async () => {
  const store = memoryStore();
  assert.equal(store.active(), null);
  await store.ensureLoaded();
  assert.equal(store.activeId(), BUILTIN_ID);
  assert.equal(store.active().engine.p1, builtin.engine.p1);
  const engine = JSON.parse(engineText);
  const added = store.add({ engineText: JSON.stringify({ ...engine, label: 'Next', p2: 'New section' }), engineFile: 'next.json', styleText: null });
  assert.ok(added.ok);
  assert.equal(store.activeId(), BUILTIN_ID);
  assert.equal(store.get(added.id).style, builtin.style, 'no style file keeps the active style');
  assert.ok(store.setActive(added.id));
  assert.equal(store.active().engine.p2, 'New section');
  assert.ok(store.rename(added.id, '  Renamed\u0000 one  '));
  assert.equal(store.state().versions.find(v => v.id === added.id).label, 'Renamed one');
  assert.equal(store.setActive('v-missing'), false);
  const files = store.exportFiles(added.id);
  assert.equal(JSON.parse(files.engineText).p2, 'New section');
  assert.ok(store.remove(added.id));
  assert.equal(store.activeId(), BUILTIN_ID);
  assert.equal(store.remove(BUILTIN_ID), false);
  for (let i = 0; i < 12; i++) assert.ok(store.add({ engineText, styleText: '' }).ok);
  const full = store.add({ engineText, styleText: '' });
  assert.equal(full.ok, false);
  assert.match(full.errors[0], /up to 12/);
  // Damaged storage is ignored rather than trusted.
  const damaged = memoryStore({ versions: [{ id: '../x', engine: {} }, { id: 'v-ok', label: 'OK', engine: { p1: 'a', p2: 5 } }, { id: 'v-ok', label: 'Copy', engine: {} }], activeId: 'v-ok' });
  await damaged.ensureLoaded();
  assert.deepEqual(damaged.state().versions.map(v => v.label), [...BUILTINS.map(item => item.label), 'OK']);
  assert.deepEqual(damaged.state().versions.map(v => v.id), [...BUILTINS.map(item => item.id), 'v-ok']);
  assert.equal(damaged.active().engine.p2, '');
});

test('the two bundled versions can be used, the first one by default, each with its own style and engine', async () => {
  const store = memoryStore();
  await store.ensureLoaded();
  const [full, rays] = BUILTINS;
  assert.deepEqual(store.state().versions.map(v => [v.label, v.active]), [['Holo Spectrum V1.5', true], ['Radiant Rays V3.4', false]]);
  // Radiant Rays is a preset of its own: its engine, its reasoning and its style, and it leaves as its own files.
  assert.ok(store.setActive(rays.id));
  assert.match(rays.note, /lighter version, aimed at weaker LLMs like GLM/);
  for (const key of ['p1', 'p3', 'p4', 'p5', 'p6', 'cot']) assert.notEqual(store.active().engine[key], builtin.engine[key], key);
  assert.ok(store.state().versions[1].stats.tokens < store.state().versions[0].stats.tokens * 0.9);
  const files = store.exportFiles(rays.id);
  assert.deepEqual([files.engineName, files.styleName, JSON.parse(files.engineText).label], [rays.engineFile, rays.styleFile, rays.label]);
  for (const [name, text] of [[files.engineName, files.engineText], [files.styleName, files.styleText]]) assert.equal(text, await readFile(new URL(name, sources), 'utf8'));
  assert.equal(store.remove(rays.id), false);
  assert.ok(store.setActive(full.id));
  assert.equal(store.active().engine, builtin.engine);
  // A choice saved by an earlier Radiance Within, whose built-in is gone, goes to the default: the preset and the style.
  const mine = { id: 'v-a', label: 'A', engine: { p1: 'a' }, style: 'words', styleFile: 'a.txt' };
  for (const [saved, preset, style] of [
    [{ activeId: 'builtin-3.2.1' }, full.id, builtin.style],
    [{ activeId: 'builtin-holo-alpha-1' }, full.id, builtin.style],
    [{ activeId: 'builtin-holo-alpha-1-experimental', styleId: 'builtin-holo-alpha-1' }, full.id, builtin.style],
    [{ activeId: rays.id, styleId: 'builtin-holo-alpha-1' }, rays.id, builtin.style],
    [{ activeId: 'v-a', styleId: 'builtin-holo-alpha-1-experimental' }, 'v-a', builtin.style],
    [{ activeId: 'v-a' }, 'v-a', 'words'],
  ]) {
    const older = memoryStore({ versions: [mine], ...saved });
    await older.ensureLoaded();
    assert.deepEqual([older.activeId(), older.active().style], [preset, style], JSON.stringify(saved));
    assert.equal(older.get('v-a').style, 'words', 'your own is never touched');
  }
});

test('a preset brings its own writing style, and another one can be used with it', async () => {
  const store = memoryStore(), [holo, rays] = BUILTINS;
  await store.ensureLoaded();
  const inUse = () => store.state().styles.filter(style => style.active).map(style => style.id);
  const names = () => store.state().styles.map(style => [style.label, style.builtin]);
  assert.deepEqual(names(), BUILTINS.map(item => [item.label, true]));
  assert.deepEqual(inUse(), [holo.id]);
  assert.ok(store.setStyle(rays.id));
  assert.equal(store.activeId(), holo.id);
  assert.equal(store.active().engine.p1, builtin.engine.p1);
  assert.equal(store.active().style, builtin.styles[rays.id]);
  assert.deepEqual(inUse(), [rays.id]);
  const state = store.state();
  assert.deepEqual([state.inUse.styleId, state.inUse.styleFile, state.inUse.picked], [rays.id, rays.styleFile, true]);
  assert.ok(state.inUse.stats.tokens < state.versions[0].stats.tokens, 'the size is that of what is sent');
  assert.equal(store.get(holo.id).style, builtin.style, 'the preset itself keeps its own');
  // Back to its own style, by the style or by the preset.
  assert.ok(store.setStyle(holo.id));
  assert.equal(store.state().inUse.picked, false);
  store.setActive(rays.id);
  store.setStyle(holo.id);
  store.setActive(holo.id);
  assert.equal(store.active().style, builtin.style);
  // Your own: listed after the bundled ones, the style under its file name.
  const mine = store.add({ engineText: JSON.stringify({ label: 'Mine', p1: 'My rules' }), engineFile: 'mine.json', styleText: 'My words', styleFile: 'My voice.txt' });
  assert.deepEqual(names().at(-1), ['My voice', false]);
  assert.equal(store.state().styles.at(-1).from, 'Mine');
  assert.deepEqual(inUse(), [holo.id]);
  assert.ok(store.setStyle(mine.id));
  assert.equal(store.active().style, 'My words');
  assert.equal(store.active().label, holo.label);
  for (const [file, label] of [['Mine - Writing Style.txt', 'Mine'], ['writing_style.md', 'Named'], ['', 'Named'], ['Quiet.md', 'Quiet']]) {
    const named = memoryStore({ versions: [{ id: 'v-n', label: 'Named', engine: { p1: 'n' }, style: 'n', styleFile: file }] });
    await named.ensureLoaded();
    assert.equal(named.state().styles.at(-1).label, label, file);
  }
  // The same file in a second preset is the same style; one imported without a style brings none.
  const again = store.add({ engineText: JSON.stringify({ label: 'Mine 2', p1: 'My rules 2' }), engineFile: 'mine2.json', styleText: 'My words', styleFile: 'My voice.txt' }, { activate: true });
  assert.deepEqual(inUse(), [mine.id]);
  assert.equal(store.state().inUse.picked, false);
  store.setActive(rays.id);
  const bare = store.add({ engineText: JSON.stringify({ label: 'Bare', p1: 'Bare rules' }), engineFile: 'bare.json' }, { activate: true });
  assert.equal(store.state().styles.length, BUILTINS.length + 1);
  assert.deepEqual(inUse(), [rays.id], 'it kept the one in use');
  assert.equal(store.state().inUse.styleFile, rays.styleFile);
  // Deleting the version a style came from.
  store.setStyle(again.id);
  assert.ok(store.remove(again.id));
  assert.equal(store.active().style, builtin.styles[rays.id]);
  assert.deepEqual(inUse(), [rays.id]);
  store.setStyle(mine.id);
  store.remove(bare.id);
  assert.deepEqual([store.activeId(), store.active().style], [holo.id, builtin.style]);
  // Nothing to use: no such version, or one with no style at all.
  const plain = store.add({ engineText: JSON.stringify({ label: 'Plain', p1: 'Plain rules' }), styleText: '' }, { activate: true });
  assert.equal(store.setStyle(plain.id), false);
  assert.equal(store.setStyle('v-missing'), false);
  assert.deepEqual(inUse(), []);
  assert.equal(store.state().inUse.styleFile, '');
});

test('a writing style kept from one that is gone is listed under its own preset; a stored choice of a missing one is dropped', async () => {
  const entry = (id, more) => ({ id, label: id, engine: { p1: id }, engineFile: '', styleFile: 'kept from the active version', style: 'Old words', ...more });
  const store = memoryStore({ versions: [entry('v-a'), entry('v-b')], activeId: 'v-b', styleId: 'v-gone' });
  await store.ensureLoaded();
  assert.deepEqual(store.state().styles.slice(BUILTINS.length).map(style => [style.id, style.label, style.active]), [['v-a', 'v-a', true]]);
  assert.equal(store.state().inUse.picked, false);
  assert.equal(store.active().style, 'Old words');
});

test('a request reads your own version once, and a save that fails changes nothing', async () => {
  const settings = { versions: [{ id: 'v-a', label: 'A', engine: { p1: 'a' }, style: 'words', styleFile: 'a.txt' }], activeId: 'v-a', styleId: BUILTIN_ID };
  let full = false;
  const host = { raw: settings };
  const store = createVersionStore({ read: () => host.raw, write: value => { if (full) throw new Error('no room'); host.raw = value; }, loadBuiltin: async () => builtin });
  await store.ensureLoaded();
  assert.equal(store.active(), store.active(), 'the same object for every section of a request');
  assert.equal(store.active().style, builtin.style);
  full = true;
  for (const change of [() => store.setActive(BUILTIN_ID), () => store.setStyle('v-a'), () => store.rename('v-a', 'B'), () => store.remove('v-a')]) assert.throws(change, /no room/);
  assert.deepEqual([store.activeId(), store.state().versions.at(-1).label, store.active().style], ['v-a', 'A', builtin.style]);
  full = false;
  store.rename('v-a', 'B');
  assert.deepEqual([store.state().versions.at(-1).label, host.raw.styleId, host.raw.schema], ['B', BUILTIN_ID, 1]);
  store.setStyle('v-a');
  assert.equal('styleId' in host.raw, false);
});

test('the built-in loader checks the release checksums, with a pure SHA-256 where Web Crypto is missing', async () => {
  const bad = async url => new Response(String(url).includes('Style') ? 'changed' : await readFile(url));
  const store = createVersionStore({ read: () => null, write: () => {}, loadBuiltin: () => loadBuiltinSources(sources, bad) });
  assert.equal(await store.ensureLoaded(), false);
  assert.match(store.state().builtinError, /checksum/);
  // A missing file of another preset leaves only that one out, and Dev mode names it.
  const partly = createVersionStore({ read: () => ({ activeId: 'builtin-radiant-rays-3.4' }), write: () => {}, loadBuiltin: () => loadBuiltinSources(sources, async url => String(url).includes('Radiant%20Rays') ? new Response('', { status: 404 }) : fileFetch(url)) });
  assert.equal(await partly.ensureLoaded(), true);
  assert.deepEqual(partly.state().versions.map(v => v.id), ['builtin-holo-spectrum-1.5']);
  assert.match(partly.state().builtinError, /^Radiant Rays V3\.4 could not be read/);
  assert.equal(partly.active().label, 'Holo Spectrum V1.5');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try {
    for (const bytes of [Buffer.alloc(0), Buffer.from('abc'), Buffer.alloc(119, 9), await readFile(new URL(styleName, sources))]) {
      assert.equal(await sha256Hex(bytes), createHash('sha256').update(bytes).digest('hex'));
    }
    assert.deepEqual(await loadBuiltinSources(sources, fileFetch), builtin);
  } finally {
    Object.defineProperty(globalThis, 'crypto', original);
  }
});

function host({ experimental = false } = {}) {
  const legacy = new Map();
  const registry = new Map();
  const ctx = {
    name1: 'Ada', mainApi: 'openai', chatId: 'c1', chat: [], characterId: 0,
    powerUserSettings: { experimental_macro_engine: experimental },
    substituteParams: text => text.replaceAll('{{user}}', ctx.name1).replaceAll('{{char}}', 'Mara'),
    registerMacro: (name, fn) => legacy.set(name, fn),
    unregisterMacro: name => legacy.delete(name),
    macros: { register: (name, options) => registry.set(name, options.handler), registry: { unregisterMacro: name => registry.delete(name) } },
    chatCompletionSettings: { ...buildFramePreset(), preset_settings_openai: frameName },
  };
  return { ctx, legacy, registry };
}
// SillyTavern's own step: each card's macro is replaced through the registered handler.
const assemble = (ctx, handlers) => buildFramePreset().prompt_order[0].order
  .filter(row => ctx.chatCompletionSettings.prompt_order[0].order.find(item => item.identifier === row.identifier)?.enabled)
  .map(row => ctx.chatCompletionSettings.prompts.find(p => p.identifier === row.identifier))
  .filter(prompt => prompt.content)
  .map(prompt => ({ role: prompt.role, content: prompt.content.replace(/\{\{(\w+)\}\}/g, (all, name) => handlers.get(name)?.() ?? all) }))
  .filter(message => message.content);

test('live assembly fills each slot like Megumin, resolves {{user}}, leaves empty slots out and registers with the macro system in use', async () => {
  const { ctx, legacy, registry } = host();
  const store = memoryStore();
  const live = createLiveAssembly({ getContext: () => ctx, store });
  await live.prepare();
  assert.equal(legacy.size, SLOTS.length);
  assert.equal(registry.size, 0);
  const messages = assemble(ctx, legacy);
  const expected = versionSections({ engine: builtin.engine, style: builtin.style }).filter(s => s.text && s.key !== 'prefill' && !s.addon);
  assert.deepEqual(messages.map(m => m.content), expected.map(s => s.text.replaceAll('{{user}}', 'Ada').replaceAll('{{char}}', 'Mara')));
  assert.ok(messages.every(m => !m.content.includes('{{')));
  const { sections, missing } = live.expectedSections(ctx.chatCompletionSettings);
  assert.deepEqual(missing, []);
  assert.equal(inspectMessages(messages, sections, 'Ada', true).ok, true);
  // A slot macro inside engine text cannot recurse.
  ctx.substituteParams = text => text.replace('{{user}}', () => legacy.get(macroName('p1'))());
  assert.equal(legacy.get(macroName('p3'))().includes(builtin.engine.p1.slice(0, 50)), false);
  // Switching to the experimental engine moves the macros to its registry; dispose removes them.
  ctx.substituteParams = text => text.replaceAll('{{user}}', ctx.name1).replaceAll('{{char}}', 'Mara');
  ctx.powerUserSettings.experimental_macro_engine = true;
  await live.prepare();
  assert.equal(legacy.size, 0);
  assert.equal(registry.size, SLOTS.length);
  // That engine unescapes \{ once more after the macro returns, so the handler protects it.
  store.add({ engineText: JSON.stringify({ p1: 'x', p2: 'a \\{b\\} c' }), styleText: '' }, { activate: true });
  await live.prepare();
  assert.equal(registry.get(macroName('p2'))(), 'a \\\\{b\\\\} c');
  assert.equal(live.expectedSections(ctx.chatCompletionSettings).sections.find(s => s.key === 'p2').content, 'a \\{b\\} c');
  live.dispose();
  assert.equal(legacy.size + registry.size, 0);
});

test('Dialogue Colors sends the preset\'s own text before the formatting rules only while it is switched on', async () => {
  const { ctx, legacy } = host();
  let colors = false;
  const seen = [];
  const live = createLiveAssembly({ getContext: () => ctx, store: memoryStore(), addonOn: key => { seen.push(key); return colors; } });
  await live.prepare();
  const off = assemble(ctx, legacy);
  assert.equal(off.some(m => m.content === builtin.engine.dialogueColor), false);
  let check = live.expectedSections(ctx.chatCompletionSettings);
  assert.deepEqual(check.missing, []);
  assert.equal(check.sections.some(section => section.key === 'dialogueColor'), false);
  assert.equal(inspectMessages(off, check.sections, 'Ada', true).ok, true);
  colors = true;
  await live.prepare();
  const on = assemble(ctx, legacy);
  const at = on.findIndex(m => m.content === builtin.engine.dialogueColor);
  assert.ok(at > 0);
  assert.equal(on[at + 1].content, builtin.engine.formattingRules);
  assert.equal(on[at - 1].content, builtin.engine.cot.replaceAll('{{user}}', 'Ada'));
  check = live.expectedSections(ctx.chatCompletionSettings);
  assert.ok(check.sections.some(section => section.key === 'dialogueColor'));
  assert.equal(inspectMessages(on, check.sections, 'Ada', true).ok, true);
  // Switched on but missing from the request: named.
  assert.deepEqual(inspectMessages(on.filter((m, i) => i !== at), check.sections, 'Ada', true).failed, ['dialogueColor']);
  assert.ok(seen.every(key => key === 'addons.color'));
  // A failing switch read counts as off.
  const broken = createLiveAssembly({ getContext: () => ctx, store: memoryStore(), addonOn: () => { throw new Error('storage'); } });
  await broken.prepare();
  assert.equal(assemble(ctx, legacy).some(m => m.content === builtin.engine.dialogueColor), false);
  live.dispose(); broken.dispose();
});

test('the request check follows the frame: complete, then missing or repeated sections are named', async t => {
  const { ctx, legacy } = host();
  const store = memoryStore();
  const live = createLiveAssembly({ getContext: () => ctx, store });
  const handlers = new Map();
  const events = { CHAT_CHANGED: 'chat', GENERATION_STOPPED: 'stop', OAI_PRESET_CHANGED_AFTER: 'preset', CHAT_COMPLETION_PROMPT_READY: 'prompt', CHAT_COMPLETION_SETTINGS_READY: 'request', GENERATION_STARTED: 'start' };
  ctx.eventTypes = events;
  ctx.eventSource = { on: (e, f) => handlers.set(e, f), removeListener: (e, f) => handlers.delete(e) };
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('the frame never fetches the fixed release'); });
  const close = attachReleaseRuntime(ctx, { live });
  assert.equal(selectedMode(ctx), 'frame');
  assert.equal(await matchesRelease(ctx), true);
  const turn = async change => {
    await handlers.get('start')('normal', {}, false);
    const messages = assemble(ctx, legacy);
    change?.(messages);
    handlers.get('prompt')({ chat: messages, dryRun: false });
    await handlers.get('request')({ type: 'normal', messages, user_name: 'Ada' });
    return getReleaseStatus(ctx);
  };
  assert.equal((await turn()).state, 'complete');
  assert.equal(getReleaseStatus(ctx).fieldsChecked, 11);
  let status = await turn(messages => messages.splice(2, 1)); // p1, p3, p4…: the third message is p4
  assert.equal(status.state, 'incomplete');
  assert.deepEqual(status.failed, ['p4']);
  status = await turn(messages => messages.push({ ...messages[1] }));
  assert.equal(status.state, 'incomplete');
  // A version switch reaches the very next request.
  const engine = JSON.parse(engineText);
  const added = store.add({ engineText: JSON.stringify({ ...engine, p2: 'Hello {{user}}' }), styleText: null }, { activate: true });
  assert.ok(added.ok);
  assert.equal((await turn()).state, 'complete');
  assert.equal(getReleaseStatus(ctx).fieldsChecked, 12);
  assert.ok(assemble(ctx, legacy).some(m => m.content === 'Hello Ada'));
  // Switching a slot card off in Prompt Manager breaks the exact gate, and the check names it.
  ctx.chatCompletionSettings.prompt_order[0].order.find(row => row.identifier === frameIdentifier('p3')).enabled = false;
  assert.equal(await matchesRelease(ctx), false);
  status = await turn();
  assert.equal(status.state, 'incomplete');
  assert.deepEqual(status.failed, ['p3']);
  close();
  assert.equal(handlers.size, 0);
});

test('install saves the frame through the preset manager and asks before replacing it', async () => {
  const saved = [];
  let names = ['Default'];
  const ctx = { mainApi: 'openai', chatCompletionSettings: { preset_settings_openai: 'Default' },
    getPresetManager: api => api === 'openai' ? { getAllPresets: () => names, savePreset: async (name, preset) => { saved.push([name, preset]); names = [...names, name]; } } : null };
  assert.equal(frameStatus(() => ctx).installed, false);
  assert.deepEqual(await installFrame(() => ctx), { state: 'installed' });
  assert.equal(saved[0][0], frameName);
  assert.deepEqual(saved[0][1], buildFramePreset());
  assert.deepEqual(await installFrame(() => ctx), { state: 'exists' });
  assert.deepEqual(await installFrame(() => ctx, { overwrite: true }), { state: 'installed' });
  assert.equal(saved.length, 2);
  assert.deepEqual(await installFrame(() => ({})), { state: 'unavailable' });
  const settings = { extensionSettings: {}, saveSettingsDebounced: () => { settings.saves = (settings.saves ?? 0) + 1; } };
  const hostStore = createHostVersionStore(() => settings, async () => builtin);
  await hostStore.ensureLoaded();
  assert.ok(hostStore.add({ engineText, styleText: '' }, { activate: true }).ok);
  assert.equal(settings.saves, 1);
  assert.equal(settings.extensionSettings.radianceWithin.devMode.versions.length, 1);
});

test('the workspace bridge copies Dev mode results and passes only expected text fields', async () => {
  const calls = [];
  const store = { ensureLoaded: async () => true, state: () => ({ activeId: 'x', versions: [] }), get: id => ({ id }),
    check: input => { calls.push(input); return { ok: true }; }, add: (input, options) => { calls.push([input, options]); return { ok: true, id: 'v-1' }; },
    setActive: () => true, setStyle: id => id === 'a', rename: () => true, remove: () => true, exportFiles: () => null };
  const bridge = openWorkspace({ key: 'k', storage: {}, isCurrent: () => true, dev: { store, frameStatus: () => ({ installed: true }), installFrame: async options => ({ state: options.overwrite ? 'installed' : 'exists' }) } });
  assert.deepEqual(await bridge.devLoad(), { activeId: 'x', versions: [] });
  bridge.devCheck({ engineText: 'e', styleText: 5, label: 'L', extra: 'drop', engineFile: { toString: () => 'x' } });
  assert.deepEqual(calls[0], { engineText: 'e', engineFile: '', styleText: null, styleFile: '', label: 'L' });
  bridge.devAdd({ engineText: 'e' }, { activate: 'yes' });
  assert.equal(calls[1][1].activate, false);
  assert.deepEqual(await bridge.devInstallFrame({ overwrite: true }), { state: 'installed' });
  assert.equal(bridge.devSetActive('a'), true);
  assert.deepEqual([bridge.devSetStyle('a'), bridge.devSetStyle('b')], [true, false]);
  const closed = openWorkspace({ key: 'k', storage: {}, isCurrent: () => false, dev: { store } });
  assert.throws(() => closed.devState(), /closed/);
  const without = openWorkspace({ key: 'k', storage: {}, isCurrent: () => true });
  assert.throws(() => without.devState(), /unavailable/);
});

test('reader outline', () => {
  const heads = outline('## Critical Rules\ntext\n### Rule Priority\nFORMATTING PROTOCOL\nnot a HEADING here');
  assert.deepEqual(heads.map(h => [h.level, h.title, h.line]), [[2, 'Critical Rules', 1], [3, 'Rule Priority', 3], [5, 'FORMATTING PROTOCOL', 4]]);
});
