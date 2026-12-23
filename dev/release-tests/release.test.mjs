import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build, root, out, sha } from './build-preset.mjs';
import { RELEASES, buildReleasePreset, engineName, styleName, sourceHashes, releaseName, releaseSections, releaseOptional, inspectMessages, storyTypes } from '../extension/release/contract.js';
import { presetHashes } from '../extension/release/integrity.js';
import { attachReleaseRuntime, matchesRelease, getReleaseStatus } from '../extension/release-runtime.js';

const data = await readFile(new URL(releaseName + '.json', out));
const preset = JSON.parse(data);
const parts = releaseSections(preset);
const name = 'Test $& Persona';
const char = 'Mara $1 Vey';
const wire = (sections = parts) => sections.map(p => ({ role: p.role, content: p.content.replaceAll('{{user}}', () => name).replaceAll('{{char}}', () => char) }));
const native = () => ({ mainApi: 'openai', chatId: 'test', chat: [], name1: name, name2: char, characterId: 0,
  chatCompletionSettings: { ...structuredClone(preset), preset_settings_openai: releaseName } });
const load = async () => new Response(data);

test('both immutable sources, compiled payload and canonical regeneration match their checksums', async () => {
  for (const [file, digest] of Object.entries(sourceHashes)) {
    const bytes = await readFile(new URL('sources/' + file, out));
    assert.equal(sha(bytes), digest);
  }
  const compiled = await build();
  assert.equal(compiled.digest, presetHashes[releaseName]);
  assert.deepEqual(Object.keys(presetHashes), RELEASES.map(release => release.name));
  for (const release of RELEASES) {
    assert.equal((await build(root, release)).digest, presetHashes[release.name]);
    assert.equal(sha(await readFile(new URL(release.name + '.json', out))), presetHashes[release.name]);
  }
  assert.equal(sha(data), compiled.digest);
  // Standalone development kit ships the exact originals inside the extension.
  assert.equal((await build(new URL('no-root-originals/', root))).digest, compiled.digest);
});

test('each supplied field has an explicit placement, owner or intentional empty value', async () => {
  const engine = JSON.parse(await readFile(new URL('sources/' + engineName, out)));
  const style = await readFile(new URL('sources/' + styleName, out), 'utf8');
  assert.deepEqual(Object.keys(engine).sort(), ['id','label','isCoreClone','isV7','p1','p2','p3','p4','p5','p6','cot','think','prefill','userControl','formattingRules','finalChecks','banlistBuiltIn','customToggles','dialogueColor','npc_inner_chatter'].sort());
  assert.deepEqual(engine.customToggles,[]);
  assert.deepEqual(parts.map(p => p.content), [engine.p1, engine.p3, engine.p4, engine.p5, engine.p6, style, engine.cot, engine.formattingRules, engine.banlistBuiltIn, engine.finalChecks, engine.userControl]);
  // Dialogue Colors is its own card, switched off, just before the formatting rules (Megumin's [[COLOR]]).
  const color = preset.prompts.find(p => p.identifier === 'radiance-within-holo-dialogueColor');
  assert.equal(color.content, engine.dialogueColor);
  assert.deepEqual([...releaseOptional], [color.identifier]);
  const order = preset.prompt_order[0].order.map(row => row.identifier);
  assert.equal(order[order.indexOf(color.identifier) + 1], 'radiance-within-holo-formattingRules');
  assert.equal(preset.prompt_order[0].order.find(row => row.identifier === color.identifier).enabled, false);
  assert.equal(engine.think, '{Thinking}');
  assert.equal(engine.p2, '');
  assert.equal(preset.assistant_prefill, engine.prefill);
  assert.deepEqual(new Set(parts.flatMap(p => p.content.match(/\{\{[^}]+\}\}/g) ?? [])), new Set(['{{user}}', '{{char}}']));
  assert.throws(() => buildReleasePreset({ ...engine, p1:'{{unknown}}' }, style));
  assert.ok(Object.keys(preset).every(k => !/model|proxy|endpoint|token|temperature|provider/.test(k)));
});

test('native story triggers include normal, continue, swipe and regenerate and exclude background/impersonate', () => {
  for (const section of parts) {
    assert.deepEqual(section.injection_trigger, storyTypes);
    assert.equal(section.system_prompt, false);
    assert.equal(section.role, 'system');
  }
  const markers = preset.prompts.filter(p => p.marker).map(p => p.identifier);
  assert.deepEqual(markers, ['worldInfoBefore','personaDescription','charDescription','charPersonality','scenario','worldInfoAfter','dialogueExamples','chatHistory']);
  assert.equal(new Set(preset.prompt_order[0].order.map(p => p.identifier)).size, preset.prompts.length);
});

test('full-string verification tolerates native squashing, mixed content and CRLF but rejects alterations, duplicate or reversed fields', () => {
  const check = (msgs, expected = true) => inspectMessages(msgs, parts, name, expected, char).ok;
  // {{char}} is the request's character: without it, or with another name, the style is not found.
  assert.deepEqual(inspectMessages(wire(), parts, name, true).failed, ['writing']);
  assert.deepEqual(inspectMessages(wire(), parts, name, true, 'Someone else').failed, ['writing']);
  assert.ok(check(wire()));
  assert.ok(check([{ role:'system', content: [{ type:'text', text:wire().map(m => m.content.replaceAll('\r\n','\n')).join('\n\n') }] }]));
  assert.ok(check(wire().map(m => ({ ...m, content: m.content.replace(/\r?\n/g, '\r\n') }))));
  assert.ok(check([{ role:'user', content:parts[0].content }], false));
  for (const change of [
    m => m.splice(2,1), m => m.push(m[0]), m => m.reverse(), m => { m[5].content = m[5].content.slice(0,100) + m[5].content.slice(200); },
    m => { m[0].role = 'user'; }, m => { m[0].content = parts[0].content; },
  ]) { const m = wire(); change(m); assert.equal(check(m),false); }
});

test('exact release gate rejects inherited utility prompts, extra orders and modified content; standalone preset is independent', async t => {
  t.mock.method(globalThis, 'fetch', load);
  assert.ok(await matchesRelease(native()));
  for (const change of [
    a => { a.assistant_prefill='extra'; }, a => { a.group_nudge_prompt='changed'; }, a => { a.wi_format='changed'; },
    a => a.prompt_order.push({ character_id:0,order:[] }), a => a.prompts.push({identifier:'surprise'}),
    a => { a.prompts[1].content += 'x'; }, a => { a.prompts[1].injection_trigger=[]; },
    a => { a.prompt_order[0].order[1].enabled=false; },
  ]) { const ctx = native(); change(ctx.chatCompletionSettings); assert.equal(await matchesRelease(ctx),false); }
  // Switching the Dialogue Colors card on in Prompt Manager keeps the preset intact.
  const colorOn = native();
  colorOn.chatCompletionSettings.prompt_order[0].order.find(row => row.identifier === 'radiance-within-holo-dialogueColor').enabled = true;
  assert.ok(await matchesRelease(colorOn));
  assert.equal(releaseSections(preset, colorOn.chatCompletionSettings).length, 12);
  const count = parts.length;
  assert.equal(count, 11);
  const ctx = native(); ctx.mainApi='textgenerationwebui'; assert.equal(await matchesRelease(ctx),false);
});

test('read-only observer ignores quiet/raw/dry run, invalidates in-flight work on scope/preset/cancel and detaches', async t => {
  t.mock.method(globalThis, 'fetch', load);
  const ctx = native();
  const handlers = new Map();
  const events = { CHAT_CHANGED:'chat', GENERATION_STOPPED:'stop', OAI_PRESET_CHANGED_AFTER:'preset', CHAT_COMPLETION_PROMPT_READY:'prompt', CHAT_COMPLETION_SETTINGS_READY:'request' };
  ctx.eventTypes = events;
  ctx.eventSource = { on: (e,f) => handlers.set(e,f), removeListener: (e,f) => { assert.equal(handlers.get(e),f);handlers.delete(e); } };
  const close = attachReleaseRuntime(ctx);
  assert.equal(attachReleaseRuntime(ctx),close);
  const msgs = wire();
  const req = {type:'normal', messages:msgs,user_name:name,char_name:char};
  const check = () => getReleaseStatus(ctx).state;
  const prompt = (dryRun=false) => handlers.get('prompt')({chat:msgs,dryRun});
  const send = data => handlers.get('request')(data);
  assert.equal(check(),'selected-awaiting-request');
  prompt(true); await send(req); assert.equal(check(),'selected-awaiting-request');
  for (const event of ['chat','preset','stop']) {
    prompt(); const late = send(req); handlers.get(event)(); await late; assert.equal(check(),'selected-awaiting-request');
  }
  prompt(); await send(req); assert.equal(check(),'complete');
  await send({...req,messages:[msgs[0]]}); assert.equal(check(),'complete');
  prompt(); await send({...req,type:'quiet',messages:[msgs[0]]}); assert.equal(check(),'complete');
  await send({...req,messages:[{role:'system',content:'arbitrary raw request'}]}); assert.equal(check(),'complete');
  prompt(); await send({...req,messages:msgs.slice(1)}); assert.equal(check(),'incomplete');
  assert.deepEqual(getReleaseStatus(ctx).failed,['p1']);
  const other = { ...ctx, chatId:'other' }; assert.equal(getReleaseStatus(other).state,'selected-awaiting-request');
  ctx.chatCompletionSettings.preset_settings_openai='Other'; assert.equal(check(),'not-selected');
  close(); close(); assert.equal(handlers.size,0);
});
