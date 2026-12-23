// Megumin engine exports (Dev Mode .json) and a separate writing style (.txt), read the way
// Megumin Suite reads them. Pure functions: shared by the host runtime, the workspace and tests.

// Slots in the order SillyTavern sends them. 'where' places each slot in the frame preset:
// front = after Main Prompt, back = after Post-History Instructions, tail = last (assistant).
export const SLOTS = Object.freeze([
  { key: 'p1', label: 'Core Engine 1', where: 'front' },
  { key: 'p2', label: 'Core Engine 2', where: 'front' },
  { key: 'p3', label: 'Core Engine 3', where: 'front' },
  { key: 'p4', label: 'Core Engine 4', where: 'front' },
  { key: 'p5', label: 'Core Engine 5', where: 'front' },
  { key: 'p6', label: 'Core Engine 6', where: 'front' },
  { key: 'writing', label: 'Writing Style', where: 'front' },
  { key: 'planning', label: 'Roleplay Planning', where: 'back' },
  // The preset's own Dialogue Colors text, sent only while Dialogue Colors is on (Megumin's
  // [[COLOR]], which sits in the formatting section just before the formatting rules).
  { key: 'dialogueColor', label: 'Dialogue Colors', where: 'back', addon: 'addons.color' },
  { key: 'formattingRules', label: 'Formatting Rules', where: 'back' },
  { key: 'banlistBuiltIn', label: 'Release Prose Rules', where: 'back' },
  { key: 'finalChecks', label: 'Final Checks', where: 'back' },
  { key: 'userControl', label: 'Player Agency', where: 'back' },
  { key: 'prefill', label: 'Assistant Prefill', where: 'tail', role: 'assistant' },
].map(slot => Object.freeze({ role: 'system', ...slot })));

// Engine fields read from the .json. 'writing' comes from the style file, 'planning' from think + cot.
export const ENGINE_FIELDS = Object.freeze(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'cot', 'think', 'prefill',
  'formattingRules', 'banlistBuiltIn', 'finalChecks', 'userControl', 'dialogueColor']);
// Text with a place of its own outside the sections: the preset's Inner Chatter, which the
// Character thoughts block asks for.
export const BLOCK_FIELDS = Object.freeze(['npc_inner_chatter']);
// Megumin bookkeeping fields that carry no prompt text for this extension.
const BOOKKEEPING = new Set(['id', 'label', 'name', 'description', 'isCoreClone', 'isV7', 'isV8', 'isV9', 'isV10', 'isV11',
  'version', 'author', 'createdAt', 'updatedAt', 'customToggles']);
export const DEFAULT_THINK_WRAPPER = '<think>\n{Thinking}\n</think>';
export const LIMITS = Object.freeze({ engineFile: 2_000_000, styleFile: 1_000_000, label: 120, versions: 12 });
export const MACRO_PREFIX = 'radiance_';
export const macroName = key => MACRO_PREFIX + key;
export const lf = text => String(text).replace(/\r\n?/g, '\n');

// Every placeholder Megumin Suite knows (meguminAllSlotTriggers in its data/slots.js). Megumin
// fills these from its own settings and strips any it leaves empty, so no tag reaches the model.
// Radiance Within has none of those settings, so it strips them the same way.
export const MEGUMIN_TAGS = Object.freeze(["[[prompt1]]", "[[prompt2]]", "[[prompt3]]", "[[prompt4]]", "[[prompt5]]", "[[prompt6]]", "[[main]]", "[[AI1]]", "[[AI2]]", "[[content]]", "[[reminder_checks]]", "[[COT]]", "[[prefill]]", "[[THINK]]", "[[death]]", "[[combat]]", "[[html]]", "[[dice]]", "[[user]]", "[[final_checks]]", "[[Direct]]", "[[COLOR]]", "[[onomato]]", "[[DNRATIO]]", "[[banlist]]", "[[banlist_builtin]]", "[[formatting_rules]]", "[[infoblock]]", "[[world_full_rules]]", "[[world_full_template]]", "[[world_update_rules]]", "[[world_update_template]]", "[[bonds_rules]]", "[[sheet_rules]]", "[[cyoa]]", "[[MVU]]", "[[npc_inner_chatter]]", "[[storytracker]]", "[[edit:v11BlockRulesLead]]", "[[edit:v11BlocksHead]]", "[[edit:v11ChoicesRules]]", "[[edit:v11ChatterRules]]", "[[edit:v11ChatterLine]]", "[[edit:v11TrackerRules]]", "[[edit:v11TrackerTemplate]]", "[[edit:v11DiceRulesPlayer]]", "[[edit:v11DiceRulesEveryone]]", "[[edit:v11AddonDeath]]", "[[edit:v11AddonCombat]]", "[[edit:v11AddonOnomato]]", "[[edit:v11AddonOnomatoStyled]]", "[[edit:geminiJB]]", "[[edit:geminiCaret]]", "[[edit:v11NpcDossierRules]]", "[[edit:v11StorySettingsLead]]", "[[edit:v11FinalCheckHead]]", "[[edit:sceneRules]]", "[[edit:sceneTemplate]]", "[[edit:knownNamesLead]]", "[[edit:knownNamesTask]]", "[[edit:blocksCheck]]", "[[edit:blocksCheckScene]]", "[[edit:customChangesLine]]", "[[edit:customFreshFieldsLine]]", "[[edit:customLastNote]]", "[[edit:notebookSetupRules]]", "[[edit:notebookTruthForm]]", "[[edit:notebookUpdateRules]]", "[[edit:notebookUpdateRulesNewOnly]]", "[[edit:worldClerkSystem]]", "[[edit:blocksWorkerSystem]]", "[[edit:blocksWorkerTask]]", "[[edit:notebookWorkerSystem]]", "[[edit:notebookClerkRules]]", "[[edit:notebookSetupSystem]]", "[[edit:notebookSetupClerkRules]]", "[[edit:combinedSystem]]", "[[edit:combinedImageTask]]", "[[edit:imageV2OutfitTask]]", "[[edit:imageV2LooksTask]]", "[[edit:imageV2.system]]", "[[edit:imageV2.style.tags]]", "[[edit:imageV2.style.natural]]", "[[edit:imageV2.style.qwen]]", "[[edit:imageV2.style.krea]]", "[[edit:imageV2.levels]]", "[[edit:imageV2.lookDetail]]", "[[edit:imageV2.artStyleLine]]", "[[edit:imageV2.shotQwen.cinematic]]", "[[edit:imageV2.shotQwen.pov]]", "[[edit:imageV2.shotQwen.portrait]]", "[[edit:imageV2.textInImages]]", "[[edit:imageV2.shotKrea.cinematic]]", "[[edit:imageV2.shotKrea.pov]]", "[[edit:imageV2.shotKrea.portrait]]", "[[edit:imageV2.qwenLook.system]]", "[[edit:imageV2.qwenLook.task]]", "[[edit:imageV2.qwenOutfit.system]]", "[[edit:imageV2.qwenOutfit.task]]", "[[edit:imageV2.shot.cinematic]]", "[[edit:imageV2.shot.pov]]", "[[edit:imageV2.shot.portrait]]", "[[edit:imageV2.reference.head]]", "[[edit:imageV2.reference.tags]]", "[[edit:imageV2.reference.natural]]", "[[edit:imageV2.inEnglish]]", "[[edit:imageV2.tagsInEnglish]]", "[[edit:imageV2.descriptionsInEnglish]]", "[[edit:imageV2.manualTask]]", "[[edit:imageV2.manualTaskWithExtras]]", "[[edit:imageV2.inlineHead]]", "[[edit:imageV2.inlineHeadSplit]]", "[[edit:imageV2.inlineTail]]", "[[Language]]", "[[pronouns]]", "[[count]]", "[[config]]", "[[infoblockcurrent]]", "[[infoblockcorrent]]", "[[GeminiJB]]", "[[notebook]]", "[[blocks]]", "[[thinking]]", "[[formatting]]", "[[banned]]", "[[reminder]]", "[[block_rules]]", "[[dice_rules]]", "[[img_rules]]", "[[npc_rules]]", "[[addon_rules]]", "[[storyplan_rules]]", "[[storyplan_now]]", "[[this_turn]]", "[[long-Memory]]", "[[Short-memory]]", "[[npc list]]", "[[npc_dossier]]", "[[npc_events]]", "[[storyplan]]", "[[img1]]", "[[aiprompt]]", "[[style]]", "[[OOC]]", "[[control]]", "[[infoblock2]]", "[[cyoa2]]", "[[storytracker2]]", "[[npc_inner_chatter2]]", "[[npc_dossier2]]", "[[img2]]", "[[dice_rolls]]", "[[npc_updates]]", "[[order]]", "[[v9_lean_min]]", "[[v9_lean_max]]", "[[v9_full_min]]", "[[v9_full_max]]", "[[DN]]", "[prompt1]", "[prompt2]", "[prompt3]", "[prompt4]", "[prompt5]", "[prompt6]"]);
const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tagPatterns = MEGUMIN_TAGS.map(tag => [tag, new RegExp(`^[ \\t]*${escapeRegex(tag)}[ \\t]*\\r?\\n?`, 'gm'), new RegExp(escapeRegex(tag), 'g')]);

// Megumin's cleanup after filling: known tags removed (with their line when alone on it), then
// runs of three or more line breaks collapsed to one blank line.
export function meguminCleanup(text) {
  let out = String(text);
  if (out.includes('[')) {
    for (const [tag, line, inline] of tagPatterns) {
      if (!out.includes(tag)) continue;
      out = out.replace(line, '').replace(inline, '');
    }
  }
  return out.replace(/(?:\r?\n[ \t]*){3,}/g, '\n\n');
}

// Megumin's [[THINK]] rule: the wrapper (or the default one when empty) receives the CoT at
// {Thinking}; a wrapper without {Thinking} gets it appended; no CoT means no planning section.
export function planningText(think, cot) {
  if (!cot) return '';
  let wrapper = typeof think === 'string' && think.trim() !== '' ? think : DEFAULT_THINK_WRAPPER;
  if (!wrapper.includes('{Thinking}')) wrapper += '\n{Thinking}';
  return wrapper.split('{Thinking}').join(cot);
}

// What Megumin fills inside an engine's own parts: its V8 to V11 engines carry the picked
// writing style at [[aiprompt]], and V9 its word counts, here at Megumin's defaults.
export const STYLE_TAG = '[[aiprompt]]';
const WORD_COUNTS = Object.freeze({ '[[v9_lean_min]]': '300', '[[v9_lean_max]]': '400', '[[v9_full_min]]': '700', '[[v9_full_max]]': '1200' });
const PARTS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const styleInside = engine => PARTS.some(key => String(engine?.[key] ?? '').includes(STYLE_TAG));

// Raw (unsubstituted) text for every slot, in send order.
export function versionSections(version) {
  const engine = version?.engine ?? {}, style = String(version?.style ?? ''), inside = styleInside(engine);
  const part = value => {
    let out = String(value ?? '');
    if (!out.includes('[[')) return out;
    for (const [tag, words] of Object.entries(WORD_COUNTS)) out = out.split(tag).join(words);
    // Without a style the tag is left for the cleanup, which removes it with its line.
    return style.trim() ? out.split(STYLE_TAG).join(style) : out;
  };
  // A style that already stands inside the engine is not sent a second time.
  const text = key => key === 'writing' ? (inside ? '' : style)
    : key === 'planning' ? planningText(engine.think, engine.cot) : PARTS.includes(key) ? part(engine[key]) : String(engine[key] ?? '');
  return SLOTS.map(slot => ({ ...slot, text: meguminCleanup(text(slot.key)) }));
}

const count = (text, pattern) => (text.match(pattern) ?? []).length;
const unique = list => [...new Set(list)];

// Accept a Megumin engine export: one engine object, or a wrapper holding exactly one.
export function parseEngineFile(raw) {
  if (typeof raw !== 'string') throw new Error('The engine file could not be read as text.');
  if (raw.length > LIMITS.engineFile) throw new Error('The engine file is larger than 2 MB. Choose a Megumin engine export.');
  let data;
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { throw new Error('The engine file is not valid JSON.'); }
  if (Array.isArray(data) && data.length === 1) data = data[0];
  else if (data && typeof data === 'object' && !Array.isArray(data) && !hasEngineText(data)) {
    const nested = ['engine', 'mode', 'data'].map(key => data[key]).find(value => value && typeof value === 'object' && !Array.isArray(value));
    const modes = Array.isArray(data.modes) ? data.modes : Array.isArray(data.customModes) ? data.customModes : null;
    if (nested) data = nested;
    else if (modes?.length === 1) data = modes[0];
    else if (modes?.length > 1) throw new Error(`The file holds ${modes.length} engines. Export one engine from Megumin's Dev Mode and import that file.`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The engine file does not hold a Megumin engine.');
  return data;
}
function hasEngineText(data) {
  return ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].some(key => typeof data[key] === 'string' && data[key].trim());
}

// Build a candidate version from file text and report what will happen to each part.
// Errors block the import; warnings and notes explain how the text will be sent.
export function checkVersion({ engineText, engineFile = '', styleText = null, styleFile = '', keptStyle = null, label = '' }) {
  const errors = [], warnings = [], notes = [];
  let source;
  try { source = parseEngineFile(engineText); } catch (error) { return { ok: false, errors: [error.message], warnings, notes, version: null }; }
  const engine = {};
  for (const key of ENGINE_FIELDS) {
    const value = source[key];
    if (value === undefined || value === null) { engine[key] = ''; continue; }
    if (typeof value !== 'string') { errors.push(`"${key}" must be text, but the file has ${Array.isArray(value) ? 'a list' : typeof value}.`); continue; }
    engine[key] = value; // Sent as supplied, line endings included, as Megumin sends stored text.
  }
  const ownBlock = key => BLOCK_FIELDS.includes(key) && typeof source[key] === 'string';
  for (const key of BLOCK_FIELDS) if (ownBlock(key) && source[key].trim()) engine[key] = source[key];
  if (!hasEngineText(engine)) errors.push('None of p1 to p6 has any text. This does not look like a Megumin engine export.');
  const missing = ENGINE_FIELDS.filter(key => !(key in source));
  if (missing.length && missing.length < ENGINE_FIELDS.length) notes.push(`Not in the file, so left empty: ${missing.join(', ')}.`);
  const ignored = Object.keys(source).filter(key => !ENGINE_FIELDS.includes(key) && !BOOKKEEPING.has(key) && !ownBlock(key));
  if (ignored.length) warnings.push(`Not used by Radiance Within: ${ignored.join(', ')}. Megumin may fill these from its own settings.`);
  if (Array.isArray(source.customToggles) && source.customToggles.length) {
    warnings.push(`${source.customToggles.length} custom toggle${source.customToggles.length === 1 ? '' : 's'} not used. Megumin adds toggle text only when you switch a toggle on in its panel.`);
  }

  let style = '';
  if (typeof styleText === 'string') {
    if (styleText.length > LIMITS.styleFile) errors.push('The writing style file is larger than 1 MB.');
    else style = styleText.replace(/^\uFEFF/, '');
  } else if (typeof keptStyle === 'string') {
    style = keptStyle;
    notes.push('No style file chosen, so the writing style from the active version is kept.');
  } else {
    warnings.push('No writing style. The Writing Style section will be left out.');
  }

  if (engine.cot && engine.think && !engine.think.includes('{Thinking}')) notes.push('The think wrapper has no {Thinking} marker, so the CoT goes after it, as Megumin does.');
  if (engine.cot && !engine.think.trim()) notes.push('The think wrapper is empty, so the CoT is wrapped in <think> tags, as Megumin does.');
  if (!engine.cot) notes.push('No CoT, so the Roleplay Planning section is left out.');
  if (engine.dialogueColor) notes.push('Dialogue Colors text is sent only while Dialogue Colors is switched on in Dialogue & Sounds.');
  if (engine.npc_inner_chatter) notes.push('The Character thoughts block asks for thoughts in the preset’s own Inner Chatter words.');
  if (engine.prefill) warnings.push('This engine has a prefill. As in Megumin, it is only sent if you turn on the Assistant Prefill card in SillyTavern\'s Prompt Manager.');

  const version = { label: cleanLabel(label || source.label || source.name || engineFile || 'Imported engine'),
    engineFile: String(engineFile).slice(0, 200), styleFile: typeof styleText === 'string' ? String(styleFile).slice(0, 200) : (keptStyle !== null ? 'kept from the active version' : ''),
    sourceId: typeof source.id === 'string' ? source.id.slice(0, 120) : '', engine, style };
  const sections = versionSections(version);
  const raw = [...ENGINE_FIELDS.map(key => engine[key]), style].join('\n');
  const all = sections.map(section => section.text).join('\n');
  const list = items => `${items.slice(0, 8).join(', ')}${items.length > 8 ? ` and ${items.length - 8} more` : ''}`;
  const found = unique(raw.match(/\[\[[^\]\n]{1,60}\]\]|\[prompt[1-6]\]/g) ?? []);
  const inParts = PARTS.map(key => engine[key]).join('\n');
  const isFilled = tag => (tag === STYLE_TAG || Object.hasOwn(WORD_COUNTS, tag)) && inParts.includes(tag);
  const known = found.filter(tag => MEGUMIN_TAGS.includes(tag) && !isFilled(tag));
  if (styleInside(engine)) notes.push('The writing style goes inside the engine, where [[aiprompt]] stands, as in Megumin.');
  if (Object.keys(WORD_COUNTS).some(isFilled)) notes.push('The word counts are Megumin’s defaults: 300 to 400 words for a lean reply, 700 to 1200 for a full one.');
  const unknown = found.filter(tag => !MEGUMIN_TAGS.includes(tag));
  if (known.length) warnings.push(`Megumin tags removed before sending: ${list(known)}. Megumin fills these from its own settings; Radiance Within has none, so it removes them as Megumin removes the ones it leaves empty.`);
  if (unknown.length) warnings.push(`Unknown [[tags]] sent exactly as written: ${list(unknown)}.`);
  const own = unique(all.match(new RegExp(`\\{\\{\\s*${MACRO_PREFIX}[\\w-]*\\s*\\}\\}`, 'gi')) ?? []);
  if (own.length) errors.push(`The text uses Radiance Within's own slot macros (${own.join(', ')}). Remove them; they would repeat whole sections.`);
  const macros = unique((all.match(/\{\{[^{}\n]{1,60}\}\}/g) ?? []).map(m => m.replace(/\s+/g, '')));
  const filled = macros.filter(m => !own.includes(m));
  if (filled.length) notes.push(`SillyTavern fills these macros in each request: ${list(filled)}.`);
  const empty = sections.filter(section => section.key !== 'prefill' && !section.addon && !(section.key === 'writing' && styleInside(engine)) && !section.text.trim()).map(section => section.label);
  if (empty.length) notes.push(`Empty, so not sent: ${empty.join(', ')}.`);
  return { ok: errors.length === 0, errors, warnings, notes, version: errors.length ? null : version, stats: stats(version) };
}

export function cleanLabel(label) {
  return String(label).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.label) || 'Imported engine';
}

export function stats(version) {
  const sections = versionSections(version);
  const chars = sections.reduce((sum, section) => sum + [...section.text].length, 0);
  return { chars, tokens: Math.ceil(chars / 4), sections: sections.filter(section => section.text.trim()).length };
}

// Headings inside a section, for the reader outline: Markdown headings and ALL-CAPS lines.
export function outline(text) {
  const items = [];
  const lines = lf(text).split('\n');
  lines.forEach((line, index) => {
    const md = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (md) { items.push({ level: md[1].length, title: md[2], line: index + 1 }); return; }
    const caps = line.trim();
    if (caps.length >= 6 && caps.length <= 80 && /^[A-Z][A-Z0-9 &/,'()-]+:?$/.test(caps) && /[A-Z]{3}/.test(caps)) items.push({ level: 5, title: caps.replace(/:$/, ''), line: index + 1 });
  });
  return items;
}

// Line diff (LCS) between two texts. Returns counts and a list of changed hunks with context.
export function diffLines(before, after, { context = 1, maxCells = 4_000_000 } = {}) {
  before = lf(before); after = lf(after);
  const lines = text => text === '' ? [] : text.split('\n');
  const a = lines(before), b = lines(after);
  if (before === after) return { same: true, added: 0, removed: 0, hunks: [] };
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const midA = a.slice(start, endA), midB = b.slice(start, endB);
  let ops;
  if (midA.length * midB.length > maxCells) {
    ops = [...midA.map(text => ({ type: '-', text })), ...midB.map(text => ({ type: '+', text }))];
  } else {
    const n = midA.length, m = midB.length;
    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      table[i][j] = midA[i] === midB[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
    ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { ops.push({ type: '=', text: midA[i] }); i++; j++; }
      else if (table[i + 1][j] >= table[i][j + 1]) ops.push({ type: '-', text: midA[i++] });
      else ops.push({ type: '+', text: midB[j++] });
    }
    while (i < n) ops.push({ type: '-', text: midA[i++] });
    while (j < m) ops.push({ type: '+', text: midB[j++] });
  }
  const full = [...a.slice(0, start).map(text => ({ type: '=', text })), ...ops, ...a.slice(endA).map(text => ({ type: '=', text }))];
  let lineA = 0, lineB = 0;
  full.forEach(op => { op.a = op.type === '+' ? null : ++lineA; op.b = op.type === '-' ? null : ++lineB; });
  const changed = full.map((op, index) => op.type === '=' ? -1 : index).filter(index => index >= 0);
  const hunks = [];
  for (const index of changed) {
    const from = Math.max(0, index - context), to = Math.min(full.length - 1, index + context);
    const last = hunks.at(-1);
    if (last && from <= last.to + 1) last.to = Math.max(last.to, to);
    else hunks.push({ from, to });
  }
  return {
    same: false,
    added: full.filter(op => op.type === '+').length,
    removed: full.filter(op => op.type === '-').length,
    hunks: hunks.map(({ from, to }) => full.slice(from, to + 1)),
  };
}

// Section-by-section comparison of two versions, for "What changed".
export function compareVersions(base, next) {
  const before = versionSections(base), after = versionSections(next);
  return after.map((section, index) => {
    const old = before[index].text;
    const diff = diffLines(old, section.text);
    const state = diff.same ? 'same' : !old.trim() ? 'added' : !section.text.trim() ? 'removed' : 'changed';
    return { key: section.key, label: section.label, state, added: diff.added, removed: diff.removed, hunks: diff.hunks,
      beforeChars: [...old].length, afterChars: [...section.text].length };
  });
}

// Size groups used by the token popover (code points): engine core, planning, style & format.
// An add-on section (Dialogue Colors) is sent only while switched on, so it is left out here.
export function sizeGroups(version) {
  const groups = { core: 0, planning: 0, style: 0 };
  for (const section of versionSections(version)) {
    if (section.addon) continue;
    const group = ['writing', 'formattingRules', 'banlistBuiltIn'].includes(section.key) ? 'style' : section.key === 'planning' ? 'planning' : 'core';
    groups[group] += [...section.text].length;
  }
  return groups;
}
