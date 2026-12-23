// The engine and writing style Megumin Suite has picked for this chat, read from Megumin's own
// saved settings, so Radiance Within sends what Megumin would. Megumin keeps its engines in
// extension_settings["Megumin-Suite"].customModes and one profile per chat, character or group;
// the profile names the engine (mode) and holds the writing style (aiRule) and the switches that
// change what the engine sends. This reads those, the way Megumin's own profile loader and
// prompt builder do (src/core/profile.js, src/core/sharedFragments.js and
// src/engine/buildBaseDict.js, CC BY-NC 4.0, see UPSTREAM_LICENSE), whether or not Megumin
// Suite is switched on. Megumin's custom engines carry their text in the settings; its built-in
// engines (such as V11 Voice), chains of thought and fallback texts come from megumin-builtins.js,
// a copy of Megumin's own files. Pure: no SillyTavern imports.
import { stats } from './release/engine-format.js';
import { MEGUMIN_BUILTINS } from './megumin-builtins.js';

const BUILTIN = MEGUMIN_BUILTINS.text;

export const MEGUMIN_KEY = 'Megumin-Suite';
// Megumin's own words for these lines (buildBaseDict.js).
const USER_LINE = '5. The response does not speak, think, feel, or act for {{user}}, and it shows everything {{user}} reached for.';
const THINK_ONE = '<think>\n{Thinking}\n</think>';
const THINK_THREE = '<think>\n<think>\n<think>\n{Thinking}\n</think>';

const text = value => typeof value === 'string' ? value : '';
const has = value => typeof value === 'string' && value.trim() !== '';
const isEngineGen = (m, n) => String(m?.id ?? '').startsWith(`v${n}`) || m?.[`isV${n}`] === true;
// Megumin's "modern" engines (V8 to V11) carry the style inside their own text.
const isModern = m => [8, 9, 10, 11].some(n => isEngineGen(m, n));
const isCoWriter = m => !!m && (m.isCoWriter === true || String(m.id ?? '').endsWith('-cw'));
const isV7 = m => isEngineGen(m, 7);
// The Lean/Full word counts: V9 only, not V10 (engines.js engineUsesRenderLimits).
const usesRenderLimits = m => isEngineGen(m, 9) && !isEngineGen(m, 10);
// The Thinking Cap's rules, repeated as the last thing the model reads (thinkingNudge.js).
export const CAP_MARK = 'A mental draft is a draft.';
const capNudge = model => /^cot-v11-(voice-|wr-)?cap-/.test(String(model || '')) ? BUILTIN.capNudge : '';
const replaceAll = (value, tag, fill) => value.split(tag).join(fill);
// Megumin's add-on helpers (v11Rules.js): the same text, spacing aside; a body in its own tag.
const sameText = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim();
const wrapAddon = (tag, value) => { const body = String(value || '').trim(); return !body ? '' : /^<[A-Za-z_]+>/.test(body) ? body : `<${tag}>\n${body}\n</${tag}>`; };
// Megumin's V7 and V7.5 wrappers around a picked style (buildBaseDict.js).
const V7_PACING = '  pacing: "Unhurried where it should be. A quiet moment can take a paragraph. A violent one can take a sentence. Match the rhythm to the content."\n  length_directive: "Typical outputs should run 3–6 substantial paragraphs, scaling with scene density. Lean toward the higher end during rich, atmospheric, or multi-character scenes. Go shorter — even a single paragraph — only when the moment genuinely demands economy: a held breath, a door closing, a line that hits harder alone. Never pad, never rush."';
const V75_PERSONA = 'Adopt the narration of an unseen, witty observer who is vividly present in the scene. The narrator has a distinct personality—dry, occasionally judgmental, quietly amused, or sharply critical. Feel free to throw subtle shade at terrible decisions, point out the absurdity of a situation, or comment on the scene\'s chaos with a bit of comedic flair.';
function wrappedStyle(engine, profile) {
  const rule = text(profile.aiRule);
  if (profile.mode === 'v7.5') return `<Narration_style>\n narrator_persona: "${rule || V75_PERSONA}"\n quarantine_rule: "CRITICAL: This opinionated voice applies STRICTLY and EXCLUSIVELY to the narration. It MUST NOT bleed into <NPC_dialogue>. NPCs do not share the narrator's wit or perspective; their dialogue remains entirely bound by their own demographics, stress levels, and individual flaws."\n proportional_prose: "Match narrative intensity to the event. A spilled coffee is just a minor annoyance, not a catalyst for dramatic prose. Zero purple prose. Use grounded metaphors sparingly to anchor a scene, not distract from it."\n</Narration_style>`;
  if (rule && isV7(engine) && !['dir_v7', 'dir_v7_core', 'dir_v7_gentle'].includes(profile.activeStyleId)) return `<narrative_style>\n voice: ${rule}\n${V7_PACING}\n</narrative_style>`;
  return rule;
}

// Which of Megumin's saved profiles answers this chat: the chat's own (or its parent's, for a
// branch), else the character's, else "default"; a group chat has its own.
export function meguminProfileKeys(ctx, settings) {
  const saveMode = settings?.globalSettings?.saveMode || 'character';
  const avatar = ctx?.characters?.[ctx?.characterId]?.avatar;
  const keys = [];
  if (ctx?.groupId !== undefined && ctx?.groupId !== null) keys.push(`group_${ctx.groupId}`);
  else {
    const chatId = typeof ctx?.chatId === 'string' && ctx.chatId.trim() ? ctx.chatId : '';
    if (saveMode === 'chat' && chatId) {
      keys.push(`chat::${chatId}`);
      const main = ctx?.chatMetadata?.main_chat;
      const branch = /^(.+?)_([0-9a-f]{8,})$/.exec(chatId);
      if (main) keys.push(`chat::${main}`); else if (branch) keys.push(`chat::${branch[1]}`);
    }
    if (avatar) keys.push(avatar);
  }
  keys.push('default');
  return [...new Set(keys)];
}

export function meguminProfile(ctx, extensionSettings) {
  const settings = extensionSettings?.[MEGUMIN_KEY];
  const profiles = settings?.profiles;
  if (!profiles || typeof profiles !== 'object') return null;
  for (const key of meguminProfileKeys(ctx, settings)) {
    const profile = profiles[key];
    if (profile && typeof profile === 'object') return { key, profile, settings };
  }
  return null;
}

// Megumin's slot lookup: the engine's own text, else the shared edit, else Megumin's built-in text.
const slot = (engine, shared, key, builtin = '') => has(engine?.[key]) ? engine[key] : has(shared?.[key]) ? shared[key] : builtin;
// "ENGLISH" -> "Write the response in English." (V11 Тайна's wording, v11Rules.js languageLine)
const languageLine = lang => { const l = String(lang || 'english').trim().toLowerCase(); return `Write the response in ${l.charAt(0).toUpperCase() + l.slice(1)}.`; };
// The engine a profile names: one of your custom engines, else one Megumin ships.
export function meguminEngine(settings, id) {
  const modes = Array.isArray(settings?.customModes) ? settings.customModes : [];
  return modes.find(mode => mode && mode.id === id) ?? MEGUMIN_BUILTINS.modes.find(mode => mode.id === id) ?? null;
}

// A custom module hangs off a [[tag]]; older engines store "p3" for [[prompt3]].
const moduleKey = attach => { const tag = String(attach ?? ''); const n = /^\[\[prompt([1-6])\]\]$/.exec(tag)?.[1] ?? /^p?([1-6])$/.exec(tag)?.[1]; return n ? `p${n}` : null; };

// The version this chat's Megumin profile sends, shaped like an imported version
// ({ label, engine, style }), with what the profile changes already applied, plus the lines
// Megumin adds around it (extras). Null when Megumin has no saved profile or its engine is
// not one of Megumin's custom engines.
export function meguminVersion(ctx, extensionSettings) {
  const found = meguminProfile(ctx, extensionSettings);
  if (!found) return null;
  const { key, profile, settings } = found;
  const engine = meguminEngine(settings, profile.mode);
  if (!engine || ![1, 2, 3, 4, 5, 6].some(n => has(engine[`p${n}`]))) return null;
  // V11 Тайна and its copies word the parts around the turn their own way.
  const frame = engine.turnFrame === 'v11' ? 'v11' : '';
  const shared = settings.sharedFragments && typeof settings.sharedFragments === 'object' ? settings.sharedFragments : {};
  const toggles = profile.toggles && typeof profile.toggles === 'object' ? profile.toggles : {};
  const out = {};
  // Enhanced Dialogue (a switch on Megumin's engine card, kept per engine) swaps the
  // engine's <dialogue> section for Megumin's longer one.
  const enhanced = !!(profile.enhancedDialogue && typeof profile.enhancedDialogue === 'object' && profile.enhancedDialogue[engine.id]);
  for (let n = 1; n <= 6; n++) {
    out[`p${n}`] = text(engine[`p${n}`]);
    if (enhanced && out[`p${n}`]) out[`p${n}`] = out[`p${n}`].replace(/<dialogue>[\s\S]*?<\/dialogue>/gi, () => BUILTIN.enhancedDialogue);
  }
  // Modules the profile switched on, added under the part they belong to.
  const modules = [];
  for (const module of Array.isArray(engine.customToggles) ? engine.customToggles : []) {
    if (!module || !toggles[module.id] || !has(module.content)) continue;
    const part = moduleKey(module.attachPoint);
    if (part) { out[part] += `\n\n${module.content}`; modules.push(String(module.name ?? module.label ?? module.id ?? '')); }
  }
  // A V7 engine drops the sections the profile switched off.
  if (isV7(engine)) {
    if (!toggles.v7_ooc) out.p1 = out.p1.replace(/<ooc_protocol>[\s\S]*?<\/ooc_protocol>/g, '');
    if (!toggles.v7_pcsolo) out.p4 = out.p4.replace(/<pc_solo_physicality[\s\S]*?<\/pc_solo_physicality>/g, '');
    if (!toggles.v7_culture) out.p4 = out.p4.replace(/<cultural_anchoring>[\s\S]*?<\/cultural_anchoring>/g, '');
    if (!toggles.v7_scene) out.p4 = out.p4.replace(/<scene_choreography>[\s\S]*?<\/scene_choreography>/g, '');
    if (!toggles.v7_intro) out.p4 = out.p4.replace(/\s*introduction_protocol:\s*"[^"]*"/g, '');
  }
  // The writing style: as picked (inside Megumin's wrapper on V7 engines). A modern engine
  // takes it inside its own text instead, and V11 Тайна's text always names its narrator:
  // V11 Default when no style is picked. [[style]] is the picked style as written, for a
  // preset card that carries it (Megumin removes it from an engine's own text).
  let style = wrappedStyle(engine, profile);
  const plainStyle = text(profile.aiRule).trim() || BUILTIN.styleV11;
  let picked = style;
  if (isModern(engine)) {
    const inside = style || (frame ? plainStyle : '');
    picked = inside;
    for (let n = 1; n <= 6; n++) out[`p${n}`] = replaceAll(out[`p${n}`], '[[aiprompt]]', inside);
    style = '';
  }
  // V9's Lean/Full word counts, from the profile.
  if (usesRenderLimits(engine)) {
    const limits = profile.v9Limits && typeof profile.v9Limits === 'object' ? profile.v9Limits : {};
    const fill = { '[[v9_lean_min]]': limits.leanMin || 300, '[[v9_lean_max]]': limits.leanMax || 400, '[[v9_full_min]]': limits.fullMin || 700, '[[v9_full_max]]': limits.fullMax || 1200 };
    for (let n = 1; n <= 6; n++) for (const [tag, value] of Object.entries(fill)) out[`p${n}`] = replaceAll(out[`p${n}`], tag, String(value));
  }
  // The narrator persona of the oldest engines ([[main]]): gone from V6 Dream Team, V7 and the
  // modern engines, and from an engine you built from scratch.
  const custom = Array.isArray(settings.customModes) && settings.customModes.some(mode => mode?.id === engine.id);
  const keepsMain = !String(profile.mode ?? '').includes('v6-dream-team') && !isV7(engine) && !isModern(engine) && !(custom && engine.isCoreClone !== true);
  const main = keepsMain ? (MEGUMIN_BUILTINS.personalities.find(item => item.id === profile.personality)?.content ?? '') : '';
  // Megumin sends it only from the preset card's [[main]]; inside an engine's text it is removed.
  // An engine that places [[pronouns]] in its own text (V11 Тайна, inside <reader>) has it
  // filled there, and the preset's copy stays empty.
  // Your Dev Mode edit of "Your Pronouns" (the engine's or the shared one) wins, as in Megumin.
  const pronounLine = slot(engine, shared, 'pronouns', profile.userPronouns === 'male' ? '{{user}} is male. Always portray and address him as such.'
    : profile.userPronouns === 'female' ? '{{user}} is female. Always portray and address her as such.' : '');
  // Decided from the engine's own text, before Enhanced Dialogue swaps a section, as Megumin does.
  const ownPronouns = [1, 2, 3, 4, 5, 6].some(n => text(engine[`p${n}`]).includes('[[pronouns]]'));
  // Megumin fills it wherever it is written (its early tokens), modules included.
  for (let n = 1; n <= 6; n++) out[`p${n}`] = replaceAll(out[`p${n}`], '[[pronouns]]', pronounLine);
  // Reasoning: the engine's chain of thought, inside its think wrapper, unless the profile
  // switched thinking off; a word limit goes on top when the profile sets one.
  // The chain of thought the profile picked (Megumin's CoT library), unless the engine or a
  // shared edit carries its own.
  const thinking = profile.cotEnabled !== false;
  const chain = MEGUMIN_BUILTINS.cot.find(item => item.id === profile.model) ?? null;
  let cot = thinking ? slot(engine, shared, 'cot', chain?.content ?? '') : '';
  const effort = profile.thinkEffort || 'unspecified';
  if (cot && effort !== 'unspecified' && !/^cot-.+-cap-/.test(profile.model || '')) {
    cot = `Your Thinking must not be more than ${effort === 'custom' ? (profile.customThinkEffort || '100') : effort} words.\n\n${cot}`;
  }
  out.cot = cot;
  out.think = cot ? (slot(engine, shared, 'think') || (profile.thinkingV2 ? THINK_THREE : THINK_ONE)) : '';
  out.prefill = thinking || has(engine.prefill) || has(shared.prefill) ? slot(engine, shared, 'prefill', chain?.prefill ?? '') : '';
  // Thinking V2 opens the prefill's thinking the same way as its wrapper.
  if (profile.thinkingV2 && out.prefill) out.prefill = out.prefill.replace(/\n<think>[\s\S]*/, '\n<think>\n<think>');
  out.formattingRules = slot(engine, shared, 'formattingRules', BUILTIN.formattingRules);
  // The built-in ban list, unless switched off: the short list when picked, and V11 Тайна's own
  // wording on its engines (or your edit of it).
  let ban = profile.banListBuiltIn !== false ? slot(engine, shared, 'banlistBuiltIn', BUILTIN.banlistBuiltIn) : '';
  if (ban && profile.banListShort) ban = BUILTIN.shortBanList;
  else if (ban && frame) ban = has(shared.banlistBuiltInV11) ? shared.banlistBuiltInV11 : BUILTIN.v11BanList;
  out.banlistBuiltIn = ban;
  out.finalChecks = slot(engine, shared, 'finalChecks', BUILTIN.finalChecks);
  out.userControl = isCoWriter(engine) ? '' : slot(engine, shared, 'userControl', USER_LINE);
  out.dialogueColor = slot(engine, shared, 'dialogueColor', BUILTIN.dialogueColor);
  // An engine's own Inner Chatter text, for the Character thoughts block.
  const innerChatter = slot(engine, shared, 'npc_inner_chatter');
  if (innerChatter) out.npc_inner_chatter = innerChatter;
  const addons = Array.isArray(profile.addons) ? profile.addons : [];
  const share = Number(profile.dnRatio?.dialogue);
  const dialogue = Number.isFinite(share) ? Math.min(100, Math.max(0, Math.round(share))) : 50;
  const ratio = profile.dnRatio?.enabled ? slot(engine, shared, 'dnratio', `- Ratio: Maintain a balance of ${dialogue}% Dialogue and ${100 - dialogue}% Narration.`) : '';
  const language = has(profile.userLanguage) ? profile.userLanguage.trim().toUpperCase() : 'ENGLISH';
  // Your Dev Mode edit of "Language Rule" (the engine's or the shared one) wins, as in Megumin.
  const languageRule = slot(engine, shared, 'language', frame ? `\n${languageLine(language)}` : `[LANGUAGE RULE]\nALL OUTPUT EXCEPT THINKING MUST BE IN ${language} ONLY.`);
  // Tags Megumin fills inside an engine's own text too: the language rule and the ratio
  // first (its early tokens), then the line that keeps the story off {{user}}.
  for (let n = 1; n <= 6; n++) {
    out[`p${n}`] = replaceAll(replaceAll(out[`p${n}`], '[[Language]]', languageRule), '[[DNRATIO]]', ratio);
    out[`p${n}`] = replaceAll(out[`p${n}`], '[[user]]', out.userControl);
  }
  // Megumin's add-ons and persona switches, as its profile has them: the add-on's text, or
  // your Dev Mode edit of it (the engine's, else the shared one).
  const addon = (id, key, builtin) => addons.includes(id) ? (key ? slot(engine, shared, key, builtin) : builtin) : '';
  // Immersive HTML and Onomatopoeia are not sent. Radiance Within has no HTML panels or
  // animated sound words (they were removed from it), its own Cinematic Sounds switch decides
  // the sound rule, as its Dialogue Colors switch decides the colour rule, and a reply whose
  // prose carries HTML has its tracker updates ignored.
  const parts = {
    death: addon('death', 'death', BUILTIN.death),
    combat: addon('combat', 'combat', BUILTIN.combat),
    html: '',
    npcEvents: addon('npc_events', '', BUILTIN.npcEvents),
    onomato: '',
  };
  // The V11 preset's [[addon_rules]]: a built-in text in its V11 wording (or your edit of
  // that wording), one you edited kept as written in its own tag.
  const v11Text = (key, builtin) => has(shared[key]) ? shared[key] : builtin;
  const addonRules = [
    [parts.death, 'death', BUILTIN.death, v11Text('v11AddonDeath', BUILTIN.v11Death)],
    [parts.combat, 'combat', BUILTIN.combat, v11Text('v11AddonCombat', BUILTIN.v11Combat)],
  ].map(([now, tag, builtin, v11]) => !has(now) ? '' : v11 && sameText(now, builtin) ? v11 : wrapAddon(tag, now)).filter(Boolean).join('\n\n');
  // Dice: the rules, and how many d20s to roll; the numbers are rolled for each request.
  const diceId = addons.filter(id => id === 'dice' || id === 'dice_all').pop();
  let dice = null;
  if (diceId) {
    const builtin = diceId === 'dice_all' ? BUILTIN.diceAll : BUILTIN.dice;
    const rules = slot(engine, shared, 'dice', builtin);
    dice = {
      text: rules,
      rolls: MEGUMIN_BUILTINS.diceRolls?.[diceId] || (diceId === 'dice_all' ? 6 : 3),
      v11: sameText(rules, builtin)
        ? (diceId === 'dice_all' ? v11Text('v11DiceRulesEveryone', BUILTIN.diceRulesEveryone) : v11Text('v11DiceRulesPlayer', BUILTIN.diceRulesPlayer))
        : rules.replace('[[dice_rolls]]', () => BUILTIN.diceRollsPointer),
    };
  }
  // The older engines' persona switches; Megumin blanks them on V8 to V11.
  const persona = key => !isModern(engine) && toggles[key] ? text(BUILTIN[key]) : '';
  // Your Banned Phrases, after the built-in list inside <banlist>.
  const phrases = (Array.isArray(profile.banList) ? profile.banList : []).filter(has).map(item => `- ${item.trim()}`).join('\n');
  // Megumin always sends your phrases here, whatever an edit of this box says.
  let banAdditions = '';
  if (phrases) {
    const own = profile.banListCustomPromptsEnabled ? profile.banListCustomPrompts?.injectionTemplate : '';
    let template = has(own) ? own : BUILTIN.banTemplate;
    if (frame && template.trim() === BUILTIN.banTemplate.trim()) template = BUILTIN.banAdditions;
    banAdditions = template.replace('{{banItems}}', () => phrases);
  }
  const extras = {
    frame,
    pronouns: ownPronouns ? '' : pronounLine,
    main,
    style: plainStyle,
    language: languageRule,
    content: slot(engine, shared, 'contentRules'),
    reminderChecks: slot(engine, shared, 'reminderChecks'),
    dnratio: ratio,
    direct: addons.includes('direct') ? slot(engine, shared, 'direct', BUILTIN.direct) : '',
    banAdditions,
    ...parts,
    addonRules,
    dice,
    ooc: persona('ooc'),
    control: persona('control'),
    // Dev Mode edits of these lines (shared fragments) count, as in Megumin.
    geminiJB: addons.includes('gemini_jb') ? (has(shared.geminiJB) ? shared.geminiJB : BUILTIN.geminiJB) : '',
    finalCheckHead: has(shared.v11FinalCheckHead) ? shared.v11FinalCheckHead : '',
    // Megumin sends the Thinking Cap's rules again as the last message while the cap is picked.
    nudge: out.cot ? capNudge(profile.model) : '',
    // The V10 preset's separate tags take only an engine's or shared edit, as Megumin does.
    own: { formattingRules: has(engine.formattingRules) || has(shared.formattingRules), banlistBuiltIn: has(engine.banlistBuiltIn) || has(shared.banlistBuiltIn), finalChecks: has(engine.finalChecks) || has(shared.finalChecks) },
    config: frame && has(engine.repetition) ? `<repetition>\n${engine.repetition.trim()}\n</repetition>` : '',
  };
  // Megumin fills its language rule, pronouns and ratio inside every text it sends (its early
  // tokens), so an edited text that names them gets them too.
  const early = value => typeof value !== 'string' || !value.includes('[[') ? value
    : replaceAll(replaceAll(replaceAll(value, '[[Language]]', languageRule), '[[pronouns]]', pronounLine), '[[DNRATIO]]', ratio);
  for (const key of ['cot', 'think', 'prefill', 'formattingRules', 'banlistBuiltIn', 'finalChecks', 'userControl', 'dialogueColor']) out[key] = early(out[key]);
  for (const key of Object.keys(extras)) if (!['language', 'pronouns', 'dnratio'].includes(key)) extras[key] = early(extras[key]);
  if (extras.dice) extras.dice = { ...extras.dice, text: early(extras.dice.text), v11: early(extras.dice.v11) };
  const builtin = !custom;
  // pickedStyle: the style the profile picked, also when the engine carries it in its own text.
  return { id: `megumin:${engine.id}`, source: 'megumin', label: text(engine.label) || 'Megumin engine', engineId: String(engine.id), builtin,
    profileKey: key, styleId: profile.activeStyleId ?? null, modules, engine: out, style, pickedStyle: picked, extras };
}

// Remembers the last version while nothing it is made from changed, so a request that reads
// it many times builds it once.
export function createMeguminSource(getContext) {
  let last = { signature: null, version: null };
  return function current() {
    let ctx;
    try { ctx = getContext(); } catch { return null; }
    const settings = ctx?.extensionSettings;
    const found = meguminProfile(ctx, settings);
    if (!found) return null;
    const engine = meguminEngine(found.settings, found.profile.mode);
    let signature;
    try { signature = JSON.stringify([found.key, found.profile, engine ?? null, found.settings.sharedFragments ?? null]); } catch { return null; }
    if (signature !== last.signature) last = { signature, version: meguminVersion(ctx, settings) };
    return last.version;
  };
}

// Dev mode's view of the versions while Radiance Within follows Megumin: the engine Megumin's
// profile picks is listed first and is the one in use; picking a stored version stops
// following Megumin, and picking the Megumin entry follows it again. Everything else is the
// store's own.
// followed(): the Megumin version while following, else null. available(): Megumin's pick
// whether or not it is followed. following(): the switch. setFollow(on): sets it.
export function followingStore(store, { followed, available, following, setFollow }) {
  const safe = fn => { try { return fn() ?? null; } catch { return null; } };
  const summary = (version, active) => ({ id: version.id, label: version.label, builtin: false, megumin: true,
    engineFile: 'From Megumin Suite', styleFile: version.style || version.pickedStyle ? 'From the Megumin profile' : 'None', importedAt: '', active,
    stats: stats(version), profileKey: version.profileKey, modules: version.modules ?? [] });
  return {
    ...store,
    state() {
      const base = store.state();
      const on = safe(following) === true, version = safe(followed), pick = version ?? safe(available);
      const megumin = { following: on, available: !!pick, label: pick?.label ?? '', profileKey: pick?.profileKey ?? '', id: pick?.id ?? '' };
      if (!version) return { ...base, megumin, versions: pick ? [summary(pick, false), ...base.versions] : base.versions };
      return { ...base, megumin, activeId: version.id, versions: [summary(version, true), ...base.versions.map(item => ({ ...item, active: false }))] };
    },
    get(id) {
      const pick = String(id).startsWith('megumin:') ? safe(available) : null;
      if (pick && pick.id === id) return structuredClone(pick);
      return store.get(id);
    },
    // An import without a style keeps the style of the version in use: Megumin's while following it.
    check(input) {
      const version = safe(followed);
      return store.check(version && input?.styleText == null ? { ...input, keptStyle: version.style || version.pickedStyle || '' } : input);
    },
    // A new import that is made the one in use stops following Megumin.
    add(input, options = {}) {
      const version = safe(followed);
      if (version && input?.styleText == null) input = { ...input, keptStyle: version.style || version.pickedStyle || '' };
      const result = store.add(input, options);
      if (options?.activate && result?.ok !== false && result?.id) safe(() => setFollow(false));
      return result;
    },
    activeId() { return safe(followed)?.id ?? store.activeId(); },
    active() { return safe(followed) ?? store.active(); },
    setActive(id) {
      if (String(id).startsWith('megumin:')) return safe(() => setFollow(true)) === true;
      safe(() => setFollow(false));
      return store.setActive(id);
    },
    exportFiles(id) {
      if (!String(id).startsWith('megumin:')) return store.exportFiles(id);
      const pick = safe(available);
      if (!pick || pick.id !== id) return null;
      return { engineName: `${pick.label}.json`, engineText: JSON.stringify({ id: pick.engineId, label: pick.label, ...pick.engine, customToggles: [] }, null, 2) + '\n',
        styleName: `${pick.label} - Writing Style.txt`,
        // A style the engine already carries in its own text would be sent twice after a re-import.
        styleText: pick.style || '', styleInside: !pick.style && !!pick.pickedStyle };
    },
  };
}
