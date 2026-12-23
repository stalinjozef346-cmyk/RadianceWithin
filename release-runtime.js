import { releaseName, releaseNames, olderReleaseNames, releaseOptional, releaseSections, inspectMessages, storyTypes } from './release/contract.js';
import { presetHashes } from './release/integrity.js';
import { frameName, matchesFrame, matchesPreset } from './release/frame.js';
import { sha256Hex } from './sha256.js';
import { isMeguminPreset, inspectMegumin } from './megumin-preset.js';

const attached = new WeakMap();
const releasePromises = new Map();
let readObservation = () => null;

// 'release': a fixed preset, one of those shipped or one an earlier version shipped. 'frame': the live frame filled from the active engine version.
// 'megumin': a Megumin Suite preset (V11 Universal), whose [[tags]] are filled from the active
// engine version as Megumin Suite fills them.
export function selectedMode(context) {
  if (context?.mainApi !== 'openai') return null;
  const name = context.chatCompletionSettings?.preset_settings_openai;
  if (releaseNames.includes(name) || olderReleaseNames.includes(name)) return 'release';
  if (name === frameName) return 'frame';
  return isMeguminPreset(context.chatCompletionSettings) ? 'megumin' : null;
}

export function selectedRelease(context) {
  return selectedMode(context) !== null;
}

const presetName = context => context?.chatCompletionSettings?.preset_settings_openai;

async function loadPreset(name) {
  if (!releasePromises.has(name)) {
    releasePromises.set(name, (async () => {
      const response = await fetch(new URL('./release/' + name + '.json', import.meta.url));
      if (!response.ok) throw new Error('Release file unavailable.');
      const bytes = await response.arrayBuffer();
      if (await sha256Hex(bytes) !== presetHashes[name]) {
        throw new Error('Release checksum mismatch.');
      }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    })().catch(error => { releasePromises.delete(name); throw error; }));
  }
  return releasePromises.get(name);
}

export async function matchesRelease(context) {
  const mode = selectedMode(context);
  if (mode === 'frame') return matchesFrame(context.chatCompletionSettings) && selectedMode(context) === 'frame';
  // Your own Megumin preset: there is no shipped copy to compare it with.
  if (mode === 'megumin') return true;
  if (mode !== 'release') return false;
  const name = presetName(context);
  // The same goes for a fixed preset of an earlier version.
  if (olderReleaseNames.includes(name)) return true;
  try {
    const canonical = await loadPreset(name);
    return matchesPreset(context.chatCompletionSettings, canonical, releaseOptional) && presetName(context) === name && selectedMode(context) === 'release';
  } catch {
    return false;
  }
}

// What the trackers go by: a Radiance Within preset is selected by name. An edited copy
// still counts, so changing a card or a prefill never switches every tracker off without
// a word; the first time a chat finds the preset edited, a warning says so once.
const warned = new Set();
export async function radianceActive(context, { warn = message => globalThis.toastr?.warning?.(message, 'Radiance Within', { timeOut: 12000 }) } = {}) {
  if (!selectedRelease(context)) return false;
  const name = context.chatCompletionSettings?.preset_settings_openai;
  if (!warned.has(name) && !await matchesRelease(context) && selectedRelease(context)) {
    warned.add(name);
    const repair = selectedMode(context) === 'frame' ? 'reinstall it in Dev mode' : 'restore it from the banner in the workspace';
    try { warn(`The “${name}” preset has been edited, so it no longer matches the one Radiance Within ships. The trackers keep running. If replies look wrong, ${repair}.`); } catch { /* A missing toast is not an error. */ }
  }
  return selectedRelease(context);
}

// Adds the fixed preset to SillyTavern if it is not there and selects it, as an import of its
// file in release/ would: the default one, or the one already selected. The file is checked against its checksum first.
// It holds prompts only: samplers and the connection stay as they are. A saved copy that no
// longer matches the release is only replaced when the person asks (restore).
export async function useRelease(getContext, { restore = false, settle = 4000 } = {}) {
  const ctx = getContext();
  if (ctx?.mainApi !== 'openai') return { state: 'not-chat-completion' };
  const manager = ctx?.getPresetManager?.('openai');
  if (typeof manager?.savePreset !== 'function' || typeof manager?.findPreset !== 'function') return { state: 'unavailable' };
  const name = releaseNames.includes(presetName(ctx)) ? presetName(ctx) : releaseName;
  const selected = () => selectedMode(getContext()) === 'release' && presetName(getContext()) === name;
  let canonical;
  try { canonical = await loadPreset(name); } catch { return { state: 'file-missing' }; }
  const value = manager.findPreset(name);
  const added = value === undefined || restore;
  if (added) await manager.savePreset(name, structuredClone(canonical));
  else if (!selected()) await manager.selectPreset(value);
  // SillyTavern applies a selected preset in its change handler; wait until it is in place.
  const until = Date.now() + settle;
  while (!selected() && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 100));
  if (!selected()) return { state: 'not-selected' };
  return { state: await matchesRelease(getContext()) ? (added ? 'added' : 'selected') : 'changed' };
}

// Megumin Suite's panel button is on the page while its extension is enabled; its own power
// switch marks the button ps-suite-off, and then Megumin sends prompts as SillyTavern builds them.
function meguminSuiteRunning() {
  try {
    const button = globalThis.document?.getElementById?.('prompt-slot-fixed-btn');
    return !!button && !button.classList?.contains('ps-suite-off');
  } catch { return false; }
}

export function getReleaseStatus(context) {
  if (!selectedRelease(context)) return { state: 'not-selected' };
  return readObservation(context) ?? { state: 'selected-awaiting-request' };
}

// Observe host-prepared message objects only. Raw model calls do not pass through
// Prompt Manager. No settings, chat messages, model responses or sources are stored.
export function attachReleaseRuntime(context, { live, meguminRunning = meguminSuiteRunning } = {}) {
  const source = context?.eventSource;
  const events = context?.eventTypes;
  if (!source?.on || !source.removeListener || !events?.CHAT_COMPLETION_SETTINGS_READY || !events.CHAT_COMPLETION_PROMPT_READY) return () => {};
  if (attached.has(source)) return attached.get(source);
  let prepared = new WeakMap();
  const filled = new WeakMap(); // prepared chat → what each Megumin tag received
  let current;
  let epoch = 0;
  let sequence = 0;
  let active = true;
  const fresh = () => globalThis.SillyTavern?.getContext?.() ?? context;
  const sameChat = (stamp, ctx) => stamp.chatId === ctx.chatId && stamp.chat.deref() === ctx.chat &&
    stamp.user === ctx.name1 && stamp.characterId === ctx.characterId && stamp.groupId === ctx.groupId;
  const read = ctx => current && sameChat(current.stamp, ctx) ? structuredClone(current.result) : null;
  readObservation = read;
  const onPrompt = async data => {
    const ctx = fresh();
    // Megumin Suite fills its own tags while it is switched on; Radiance Within leaves them to it.
    if (selectedMode(ctx) === 'megumin' && live && Array.isArray(data?.chat)) {
      if (meguminRunning()) filled.set(data.chat, 'megumin');
      else try { filled.set(data.chat, await live.fillMegumin(data.chat)); } catch (error) { console.warn('[Radiance Within] Could not fill the Megumin preset.', error); }
    }
    if (!selectedRelease(ctx) || !ctx.chatId || !Array.isArray(ctx.chat) || data?.dryRun !== false || !Array.isArray(data.chat)) return;
    const stamp = { epoch, sequence: ++sequence, consumed: false, chatId: ctx.chatId, chat: new WeakRef(ctx.chat), user: ctx.name1, characterId: ctx.characterId, groupId: ctx.groupId, handed: filled.get(data.chat) };
    for (const message of data.chat) if (message && typeof message === 'object') prepared.set(message, stamp);
  };
  const onSettings = async request => {
    const ctx = fresh();
    if (!selectedRelease(ctx) || !Array.isArray(request?.messages)) return;
    const expected = storyTypes.includes(request.type || 'normal');
    if (!expected || request.json_schema) return;
    const mode = selectedMode(ctx);
    const tagged = request.messages.find(message => prepared.has(message));
    const stamp = tagged && prepared.get(tagged);
    if (!stamp || stamp.consumed || !sameChat(stamp, ctx)) return;
    if (request.messages.some(message => prepared.has(message) && prepared.get(message) !== stamp)) return;
    stamp.consumed = true;
    let result;
    try {
      const user = typeof request.user_name === 'string' ? request.user_name : stamp.user;
      if (typeof user !== 'string') throw new Error('Missing host macro owner.');
      // {{char}} is the character SillyTavern wrote this request for (the speaker in a group).
      const char = typeof request.char_name === 'string' ? request.char_name : typeof ctx.name2 === 'string' ? ctx.name2 : null;
      if (mode === 'megumin' && stamp.handed === 'megumin') {
        result = { state: 'unverified', mode }; // Megumin Suite filled this request itself.
      } else if (mode === 'megumin') {
        const handed = stamp.handed instanceof Map ? stamp.handed : new Map();
        const checked = inspectMegumin(request.messages, handed);
        const failed = [...([1, 2, 3, 4, 5, 6].some(n => handed.has(`[[prompt${n}]]`) || handed.has(`[prompt${n}]`)) ? [] : ['engine']), ...checked.failed];
        result = { state: failed.length ? 'incomplete' : 'complete', ok: !failed.length, fieldsChecked: handed.size, failed, mode };
      } else if (mode === 'frame') {
        if (!live) throw new Error('Live assembly unavailable.');
        const { sections, missing } = live.expectedSections(ctx.chatCompletionSettings);
        const checked = inspectMessages(request.messages, sections, user, expected, char);
        const failed = [...missing, ...checked.failed];
        result = { state: failed.length ? 'incomplete' : 'complete', ok: !failed.length, fieldsChecked: sections.length + missing.length, failed, mode };
      } else if (olderReleaseNames.includes(presetName(ctx))) {
        result = { state: 'unverified', mode }; // No shipped copy to compare it with.
      } else {
        const sections = releaseSections(await loadPreset(presetName(ctx)), ctx.chatCompletionSettings);
        const checked = inspectMessages(request.messages, sections, user, expected, char);
        result = { state: checked.ok ? 'complete' : 'incomplete', ...checked, mode };
      }
    } catch {
      result = { state: 'unverified' };
    }
    if (!active || stamp.epoch !== epoch || (current && current.stamp.sequence > stamp.sequence) ||
      selectedMode(fresh()) !== mode || !sameChat(stamp, fresh())) return;
    current = { stamp, result };
    if (result.state === 'incomplete') {
      globalThis.toastr?.warning?.(mode === 'megumin'
        ? 'Radiance Within could not fill every part of your Megumin Suite preset in this request. Check that the engine version is active in Dev mode and that Megumin Suite is switched off.'
        : mode === 'frame'
        ? 'Radiance Within found a missing, repeated, or reordered engine section in this request. Check the Radiance Within Live preset in Prompt Manager and the active version in Dev mode.'
        : 'Radiance Within found a missing, repeated, unexpected, or reordered release section. Check the context budget and imported preset.');
    }
  };
  const clear = () => { epoch++; current = undefined; prepared = new WeakMap(); };
  // Awaited by SillyTavern before the prompt is built: the active text must be loaded first.
  const onStart = async () => { if (live && ['frame', 'megumin'].includes(selectedMode(fresh()))) await live.prepare(); };
  const pairs = [
    [events.GENERATION_STARTED, onStart],
    [events.CHAT_COMPLETION_PROMPT_READY, onPrompt],
    [events.CHAT_COMPLETION_SETTINGS_READY, onSettings],
    [events.CHAT_CHANGED, clear],
    [events.OAI_PRESET_CHANGED_AFTER, clear],
    [events.GENERATION_STOPPED, clear],
  ].filter(([event]) => event);
  pairs.forEach(([event, listener]) => source.on(event, listener));
  const cleanup = () => {
    if (!active) return;
    active = false;
    pairs.forEach(([event, listener]) => source.removeListener(event, listener));
    clear();
    if (readObservation === read) readObservation = () => null;
    attached.delete(source);
  };
  attached.set(source, cleanup);
  return cleanup;
}
