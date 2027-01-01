// The preset versions bundled with the extension. The first is the default. Each has an engine,
// chain of thought and writing style of its own.
export const RELEASES = Object.freeze([
  Object.freeze({ id: 'builtin-holo-spectrum-1.5', name: 'Holo Spectrum V1.5', engineName: 'Holo Spectrum V1.5 - Core Engine and CoT.json',
    styleName: 'Holo Spectrum V1.5 - Writing Style.txt', note: 'The full preset' }),
  Object.freeze({ id: 'builtin-radiant-rays-3.4', name: 'Radiant Rays V3.4', engineName: 'Radiant Rays V3.4 - Core Engine and CoT.json',
    styleName: 'Radiant Rays V3.4 - Writing Style.txt', note: 'This preset is a lighter version, aimed at weaker LLMs like GLM' }),
]);
export const releaseName = RELEASES[0].name;
export const engineName = RELEASES[0].engineName;
export const styleName = RELEASES[0].styleName;
export const releaseNames = Object.freeze(RELEASES.map(release => release.name));
// Fixed presets of earlier Radiance Within versions. A chat that still has one selected keeps its trackers.
export const olderReleaseNames = Object.freeze(['Radiance Within Holo Alpha 1', 'Radiance Within Holo Alpha 1 Experimental', 'Radiance Within v3.2.1']);
export const sourceHashes = Object.freeze({
  [engineName]: '98a1535a019c76d0c80a863f849df9c1ec491fbb5aecc8432f512f60222a5fa3',
  [styleName]: '9a3a159c377f103bcd36c85d44d34585bda04821300a2d091fceae76c4516d3a',
  'Radiant Rays V3.4 - Core Engine and CoT.json': 'fc7e8cb998a469ba2910e035f574d5a79f37c143c022e011b028fa168a569cf5',
  'Radiant Rays V3.4 - Writing Style.txt': '6073fdea5e9f95cc99467e6b5948df7ebd9d4550d5aa7ee6c094797e31b72876',
});
export const storyTypes = Object.freeze(['normal', 'continue', 'swipe', 'regenerate']);
const prefix = 'radiance-within-holo-';
// The preset's Dialogue Colors text is an add-on: sent only while it is switched on, as in
// Megumin. In this fixed preset that is its own card, off until switched on in Prompt Manager.
export const releaseOptional = Object.freeze(new Set([prefix + 'dialogueColor']));
// Host macros the preset text may use. SillyTavern fills them in each request.
const HOST_MACROS = ['{{user}}', '{{char}}'];

// These are native Prompt Manager identifiers. Their content comes from the host.
export const markers = {
  worldInfoBefore: 'World Info (before)',
  personaDescription: 'Persona Description',
  charDescription: 'Character Description',
  charPersonality: 'Character Personality',
  scenario: 'Scenario',
  worldInfoAfter: 'World Info (after)',
  dialogueExamples: 'Chat Examples',
  chatHistory: 'Chat History',
};
export const hostPrompts = { main: 'Main Prompt', enhanceDefinitions: 'Enhance Definitions', nsfw: 'Auxiliary Prompt', jailbreak: 'Post-History Instructions' };

export function buildReleasePreset(engine, writing) {
  const front = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'writing'];
  // Megumin's order: the thinking, then the formatting section (Dialogue Colors before the rules).
  const back = ['planning', 'dialogueColor', 'formattingRules', 'banlistBuiltIn', 'finalChecks', 'userControl'];
  if (engine.think !== '{Thinking}' || engine.prefill !== '' || engine.p2 !== '' || typeof engine.dialogueColor !== 'string') {
    throw new Error('The supplied files do not match the release contract.');
  }
  const content = { ...engine, writing, planning: engine.think.replace('{Thinking}', () => engine.cot) };
  const labels = { writing: 'Writing Style', planning: 'Roleplay Planning', dialogueColor: 'Dialogue Colors', formattingRules: 'Formatting Rules', banlistBuiltIn: 'Release Prose Rules', finalChecks: 'Final Checks', userControl: 'Player Agency' };
  const prompts = [];
  const order = [];
  function host(identifier, enabled = true) {
    if (Object.hasOwn(markers, identifier)) {
      prompts.push({ identifier, name: markers[identifier], system_prompt: true, marker: true });
    } else {
      prompts.push({ identifier, name: hostPrompts[identifier], system_prompt: true, role: 'system', content: '' });
    }
    order.push({ identifier, enabled });
  }
  function release(key) {
    const value = content[key];
    if (typeof value !== 'string') throw new Error('Missing release field ' + key);
    if (!value.length) return;
    const ownedMacros = HOST_MACROS.reduce((text, macro) => text.replaceAll(macro, ''), value);
    if (/\[\[[^\]\n]+\]\]|\{\{|\{Thinking\}/.test(ownedMacros)) throw new Error('Unowned release macro in ' + key);
    const identifier = prefix + key;
    prompts.push({ identifier, name: labels[key] || 'Core Engine ' + key.slice(1), role: 'system', system_prompt: false, content: value, injection_position: 0, injection_trigger: [...storyTypes] });
    order.push({ identifier, enabled: !releaseOptional.has(identifier) });
  }
  host('main');
  front.forEach(release);
  Object.keys(markers).forEach(key => host(key));
  host('enhanceDefinitions', false);
  host('nsfw', false);
  host('jailbreak');
  back.forEach(release);
  // Explicitly replace prompt-bearing utility fields a previously active preset may have set.
  // Card definitions and host-managed history/lore remain native. No provider/model/sampler settings.
  return {
    prompts, prompt_order: [{ character_id: 100001, order }],
    assistant_prefill: engine.prefill, assistant_impersonation: '', send_if_empty: '',
    new_chat_prompt: '', new_group_chat_prompt: '', new_example_chat_prompt: '',
    continue_nudge_prompt: '[Continue your last message without repeating its original content.]',
    group_nudge_prompt: '[Write the next reply only as {{char}}.]',
    impersonation_prompt: '[Write the next reply as {{user}}.]',
    continue_prefill: false, wi_format: '{0}', scenario_format: '{{scenario}}', personality_format: '{{personality}}',
  };
}

// The sections a story request carries, in order. An optional card counts when the active
// preset has it switched on.
export function releaseSections(preset, active = null) {
  const byId = new Map(preset.prompts.map(prompt => [prompt.identifier, prompt]));
  const on = new Map((active?.prompt_order?.[0]?.order ?? []).map(row => [row?.identifier, row?.enabled === true]));
  return preset.prompt_order[0].order
    .filter(item => item.identifier.startsWith(prefix) && (releaseOptional.has(item.identifier) ? on.get(item.identifier) === true : item.enabled))
    .map(item => byId.get(item.identifier));
}

// Compare complete resolved strings, including the middle. Support native squashing
// of adjacent system messages. Never search for executable macros in arbitrary chat text.
export function inspectMessages(messages, sections, userName, expected, charName = null) {
  // One entry per string content or text block, in message order. A section only matches
  // messages of its own role (system unless the section says otherwise).
  const normalize = value => value.replace(/\r\n?/g, '\n');
  const entries = messages.flatMap(m => !m || typeof m !== 'object' ? [] :
    (typeof m.content === 'string' ? [m.content] : (Array.isArray(m.content) ? m.content.filter(b => b?.type === 'text').map(b => b.text) : []))
      .filter(t => typeof t === 'string').map(text => ({ role: m.role, text: normalize(text) })));
  let lastMessage = -1;
  let lastOffset = -1;
  const failed = [];
  for (const { identifier, content, role = 'system', key } of sections) {
    let resolved = content.replaceAll('{{user}}', () => userName);
    if (typeof charName === 'string') resolved = resolved.replaceAll('{{char}}', () => charName);
    const needle = normalize(resolved);
    let count = 0;
    let foundMessage = -1;
    let foundOffset = -1;
    for (const [i, entry] of entries.entries()) {
      if (entry.role !== role) continue;
      const text = entry.text;
      const start = text.indexOf(needle);
      if (start < 0) continue;
      count++;
      foundMessage = i;
      foundOffset = start;
      if (text.indexOf(needle, start + needle.length) >= 0) count++;
    }
    const inOrder = foundMessage > lastMessage || (foundMessage === lastMessage && foundOffset > lastOffset);
    if (expected ? count !== 1 || !inOrder : count !== 0) failed.push(key ?? identifier.slice(prefix.length));
    if (count && expected) { lastMessage = foundMessage; lastOffset = foundOffset; }
  }
  return { ok: !failed.length, fieldsChecked: sections.length, failed };
}
