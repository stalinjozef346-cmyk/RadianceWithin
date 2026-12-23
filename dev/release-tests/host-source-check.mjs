// Run against a trusted, local SillyTavern source checkout with its dependencies installed.
// Runs original host method bodies. No user data, DOM, event bus, network or model is involved.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { out, sha } from './build-preset.mjs';
import { releaseName, releaseSections, inspectMessages, storyTypes } from '../extension/release/contract.js';

if (!process.argv[2]) throw new Error('Pass the path to a trusted SillyTavern source checkout.');
const host = resolve(process.argv[2]);
const require = createRequire(join(host, 'package.json'));
const { parse } = require('acorn');
const preset = JSON.parse(await readFile(new URL(releaseName + '.json',out)));
const persona = 'Fixture Person';
const character = 'Fixture Character';
const macros = value => String(value ?? '').replaceAll('{{user}}',persona).replaceAll('{{char}}',character)
  .replaceAll('{{scenario}}','fixture scenario').replaceAll('{{personality}}','fixture personality');
const context = vm.createContext({
  structuredClone, console, debounce: f => f, debounce_timeout: {}, selected_group: null,
  DEFAULT_ORDER: 100, INJECTION_POSITION: { RELATIVE:0, ABSOLUTE:1 }, oai_settings: preset,
  power_user: { persona_description:'fixture persona',persona_description_position:0 }, persona_description_positions: {IN_PROMPT:0},
  substituteParams:macros, substituteParamsExtended:macros, formatWorldInfo:x=>x, name1:persona,name2:character,
  ToolManager: { canPerformToolCalls:()=>false,isToolCallingSupported:()=>false }, t: strings=>strings.join(''),
  tokenHandler:{countAsync: async message => Math.ceil(JSON.stringify(message).length/4) },
  isImageInliningSupported:()=>false,isVideoInliningSupported:()=>false,isAudioInliningSupported:()=>false,
  isReasoningSignatureSupported:()=>false, interleaved_reasoning_providers:[], tool_reasoning_modes:{ DISABLED:0 },
  character_names_behavior:{COMPLETION:1}, DEFAULT_DEPTH:4, MAX_INJECTION_DEPTH:100, chat:[],
  extension_prompt_types: { BEFORE_PROMPT:0, IN_PROMPT:1, IN_CHAT:2 },
  extension_prompt_roles: { SYSTEM:0,USER:1,ASSISTANT:2 }, getExtensionPromptMaxDepth:()=>0, getExtensionPrompt:async ()=>'',
});
const files = {};
async function definitions(file,names) {
  const source = await readFile(join(host,'public/scripts',file),'utf8');
  files[file] = sha(source);
  const program = parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const declarations = program.body.map(item=>item.type === 'ExportNamedDeclaration' ? item.declaration : item).filter(Boolean);
  for (const n of names.split(' ')) {
    const item = declarations.find(item=>item.id?.name===n);
    assert.ok(item,'Missing host declaration '+n);
    vm.runInContext(source.slice(item.start,item.end),context,{filename:file});
  }
}
await definitions('PromptManager.js','Prompt PromptManager PromptCollection');
await definitions('openai.js','IdentifierNotFoundError TokenBudgetExceededError InvalidCharacterNameError Message MessageCollection ChatCompletion populationInjectionPrompts populateChatHistory populateDialogueExamples populateChatCompletion preparePromptsForChatCompletion');
vm.runInContext('var promptManager = new PromptManager(); promptManager.serviceSettings = oai_settings; promptManager.activeCharacter = {id:100001};',context);
const run = vm.runInContext(`(async (type, budget) => {
  const options = { type, name2, charDescription:'fixture card', charPersonality:'fixture personality', scenario:'fixture scenario', worldInfoBefore:'fixture lore before', worldInfoAfter:'fixture lore after',
    extensionPrompts:{}, bias:'', quietPrompt:type === 'quiet' ? 'fixture side request' : '', messageExamples:[], messages:[{role:'user',content:'fixture chat turn'}], cyclePrompt:'' };
  const prepared = await preparePromptsForChatCompletion(options);
  const assembled = new ChatCompletion(); assembled.setTokenBudget(budget,100);
  await populateChatCompletion(prepared,assembled,options);
  return assembled.getChat();
})`,context);
const report = {
  version: JSON.parse(await readFile(join(host,'package.json'))).version, sources:files,
  environment:'Original Prompt Manager and Chat Completion assembly methods in a Node VM. Controlled host macro substitution, approximate token counter and synthetic context; no browser or provider.',
  results:[],
};
for (const type of [...storyTypes,'quiet','impersonate','unknown']) {
  const messages = await run(type,125000);
  const check = inspectMessages(messages,releaseSections(preset),persona,storyTypes.includes(type));
  assert.ok(check.ok, type+': '+check.failed.join(','));
  for (const value of ['fixture card','fixture persona','fixture scenario','fixture personality','fixture lore before','fixture lore after','fixture chat turn']) {
    assert.equal(messages.filter(m=>m.content === value).length,1,'Missing or duplicate marker '+value);
  }
  assert.ok(messages.every(m => !m.content.includes('{{user}}') && !m.content.includes('{Thinking}')));
  report.results.push({type,exactReleaseSections:storyTypes.includes(type)?check.fieldsChecked:0,contextMarkersAndHistory:7});
}
await assert.rejects(run('normal',200),e=>e.name==='TokenBudgetExceededError'||/budget|tokens|TokenBudgetExceeded/i.test(e.message)||e.constructor.name==='TokenBudgetExceededError');
report.insufficientBudgetDetected = true;
await writeFile(new URL('./host-source-results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
