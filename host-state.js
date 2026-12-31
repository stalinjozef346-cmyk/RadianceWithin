import { normalizeOwnPhrases } from './ui/own-phrases.js';

// Stored separately from ST settings, presets, chat files and the standalone preview.
const KEY_PREFIX = 'radiance-within:host-manual:v1:';
const MAX_CODE_UNITS = 4_000_000;
const stateFields = ['schemaVersion', 'values', 'subtabs', 'activeTab', 'tabScopes', 'suiteEnabled', 'lastSaved'];

function identityPart(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (typeof value === 'string' && value.trim() && value.length <= 1024) return value;
  return null;
}

export function scopeKey(context, account, persona) {
  const group = identityPart(context?.groupId);
  const character = context?.characters?.[context?.characterId];
  const owner = group ?? identityPart(character?.avatar);
  const parts = [identityPart(account), group === null ? 'character' : 'group', owner, identityPart(context?.chatId), identityPart(persona)];
  return parts.includes(null) ? null : KEY_PREFIX + JSON.stringify(parts);
}

// A workspace key split back into [account, 'character'|'group', owner, chat, persona], or null.
export function scopeParts(key) {
  if (typeof key !== 'string' || !key.startsWith(KEY_PREFIX)) return null;
  try {
    const parts = JSON.parse(key.slice(KEY_PREFIX.length));
    return Array.isArray(parts) && parts.length === 5 && parts.every(part => typeof part === 'string') ? parts : null;
  } catch { return null; }
}
export const keyFromParts = parts => KEY_PREFIX + JSON.stringify(parts);

function validateState(value) {
  if (!value || value.schemaVersion !== 3 || !value.values || typeof value.values !== 'object' || Array.isArray(value.values)) {
    throw new Error('Unsupported workspace data. The previous save was preserved.');
  }
}

// One atomic value per scope; an open panel refuses to overwrite an intervening edit.
export function openWorkspace({key, storage, rawStorage = storage, isCurrent, hasChat = true, sharing, setSharing, dock, setDock, summaries, setSummaries, nextChat, continueChat, parseForFrame = JSON.parse, readPresetName, readPresetMode, readReleaseStatus,
  readStoryUpdates, requestStoryUpdate,
  lookupFamilyCards,
  currentSpeaker, inspectDialogue, didSave, queuePublicContext, publicContextStatus, readNotebook, readWorldState, readWorldChanges, readBonds, readAbilities, readReputation, readRivals, readFamily, readRelations, readSeeds, readRooms, readBody, readQuests, readColors, readBlocks, readWriting, useRelease, presetEdited, readActiveLore, dev, freshState, closeWorkspace}) {
  let previous;
  let read = false;
  let damaged = false;
  function assertCurrent() {
    if (!key || !isCurrent()) throw new Error('This workspace has closed or its chat has changed.');
  }
  // What this window shows was changed elsewhere since: nothing of it is saved over the newer one.
  function assertLatest() {
    if (storage.getItem(key) === previous) return;
    throw new Error(hasChat ? 'A newer workspace exists. Export this draft and reopen.' : 'These settings were changed in another tab. Close Radiance Within and open it again to see them.');
  }
  const copy = value => parseForFrame(JSON.stringify(value ?? null));
  // Dev mode input crosses from the workspace frame: keep only the expected text fields.
  const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
  const versionInput = input => ({
    engineText: text(input?.engineText, 2_000_001), engineFile: text(input?.engineFile, 200),
    styleText: typeof input?.styleText === 'string' ? input.styleText.slice(0, 1_000_001) : null,
    styleFile: text(input?.styleFile, 200), label: text(input?.label, 200),
  });
  function needDev() {
    assertCurrent();
    if (!dev) throw new Error('Dev mode is unavailable in this host.');
    return dev;
  }
  return Object.freeze({
    // false while the workspace shows the settings of new chats, with no chat open.
    get hasChat() { assertCurrent(); return hasChat === true; },
    // One set of settings for every bot and chat.
    get sharing() { assertCurrent(); return sharing?.() === true; },
    setSharing(on) {
      assertCurrent();
      if (!read || damaged) return false;
      assertLatest();
      const done = setSharing?.(on === true) === true;
      if (done) previous = storage.getItem(key);
      return done;
    },
    // "Open in the Background": the choices, and what the window finds beside the chat.
    get dock() { assertCurrent(); return copy(dock?.() ?? null); },
    setDock(patch) { assertCurrent(); return setDock?.(JSON.parse(JSON.stringify(patch ?? null))) === true; },
    // Whether Summaryception gets our notes: { on, why }, or null without it.
    get summaries() { assertCurrent(); return copy(summaries?.() ?? null); },
    setSummaries(on) { assertCurrent(); return setSummaries?.(on === true) === true; },
    // What "Continue in a new chat" would take along, or null; and doing it.
    get nextChat() { assertCurrent(); return copy(nextChat?.() ?? null); },
    async continueChat(state, count) {
      assertCurrent();
      if (!read || damaged) throw new Error('This chat’s workspace could not be read, so it cannot go along.');
      return continueChat?.(JSON.parse(JSON.stringify(state)), Number(count));
    },
    get presetName() {
      assertCurrent();
      return readPresetName?.();
    },
    // 'release', 'frame', 'megumin' (a Megumin Suite preset) or null.
    get presetMode() {
      assertCurrent();
      const mode = readPresetMode?.();
      return ['release', 'frame', 'megumin'].includes(mode) ? mode : null;
    },
    readStoryUpdates(sourceIds) {
      assertCurrent();
      return parseForFrame(JSON.stringify(readStoryUpdates?.(sourceIds) ?? null));
    },
    readNotebook() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readNotebook?.() ?? null));
    },
    readWorldState() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readWorldState?.() ?? null));
    },
    readWorldChanges() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readWorldChanges?.() ?? null));
    },
    readBonds() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readBonds?.() ?? null));
    },
    readAbilities() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readAbilities?.() ?? null));
    },
    readReputation() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readReputation?.() ?? null));
    },
    readRivals() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readRivals?.() ?? null));
    },
    readFamily() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readFamily?.() ?? null));
    },
    readBlocks() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readBlocks?.() ?? null));
    },
    readRelations() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readRelations?.() ?? null));
    },
    readRooms() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readRooms?.() ?? null));
    },
    readSeeds() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readSeeds?.() ?? null));
    },
    readBody() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readBody?.() ?? null));
    },
    readQuests() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readQuests?.() ?? null));
    },
    readColors() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readColors?.() ?? null));
    },
    readWriting(window, own) {
      assertCurrent();
      return parseForFrame(JSON.stringify(readWriting?.(['6', '10', '20'].includes(window) ? window : undefined, Array.isArray(own) ? normalizeOwnPhrases(own) : undefined) ?? null));
    },
    // Adds and selects the Radiance Within preset (Prompts only; samplers stay as they are).
    // The SillyTavern lore this chat is reading, for Abilities and story currencies.
    async readActiveLore() {
      assertCurrent();
      let result = null;
      try { result = await readActiveLore?.(); } catch { result = null; }
      assertCurrent();
      return parseForFrame(JSON.stringify(result && Array.isArray(result.books) ? result : { books: [] }));
    },
    // Whether the selected fixed Radiance Within preset differs from the one shipped.
    async presetEdited() {
      assertCurrent();
      return await presetEdited?.() === true;
    },
    async useRelease(options) {
      assertCurrent();
      const result = await useRelease?.({ restore: options?.restore === true });
      return parseForFrame(JSON.stringify(result ?? { state: 'unavailable' }));
    },
    async queuePublicContext(selection) {
      assertCurrent();
      const accepted = await queuePublicContext?.(selection);
      assertCurrent();
      return accepted === true;
    },
    publicContextStatus() {
      assertCurrent();
      return parseForFrame(JSON.stringify(publicContextStatus?.() ?? null));
    },
    lookupFamilyCards(name) { assertCurrent(); return parseForFrame(JSON.stringify(lookupFamilyCards?.(name) ?? {complete:false,matches:[]})); },
    currentSpeaker() { assertCurrent(); return parseForFrame(JSON.stringify(currentSpeaker?.() ?? null)); },
    inspectDialogue() { assertCurrent(); return parseForFrame(JSON.stringify(inspectDialogue?.() ?? [])); },
    async devLoad() { const store = needDev().store; await store.ensureLoaded(); assertCurrent(); return copy(store.state()); },
    devState() { return copy(needDev().store.state()); },
    devVersion(id) { return copy(needDev().store.get(String(id))); },
    devCheck(input) { return copy(needDev().store.check(versionInput(input))); },
    devAdd(input, options) { return copy(needDev().store.add(versionInput(input), { activate: options?.activate === true })); },
    devSetActive(id) { return needDev().store.setActive(String(id)) === true; },
    devSetStyle(id) { return needDev().store.setStyle(String(id)) === true; },
    devRename(id, label) { return needDev().store.rename(String(id), text(label, 200)) === true; },
    devRemove(id) { return needDev().store.remove(String(id)) === true; },
    devExport(id) { return copy(needDev().store.exportFiles(String(id))); },
    devFrameStatus() { return copy(needDev().frameStatus()); },
    async devInstallFrame(options) { const result = await needDev().installFrame({ overwrite: options?.overwrite === true }); assertCurrent(); return copy(result); },
    readReleaseStatus() {
      assertCurrent();
      return parseForFrame(JSON.stringify(readReleaseStatus?.() ?? null));
    },
    requestStoryUpdate(kind) {
      assertCurrent();
      return requestStoryUpdate?.(kind) ?? false;
    },
    // Closes the workspace window, after Save & Close.
    close() { assertCurrent(); return closeWorkspace?.() !== undefined; },
    // The workspace a never-used chat starts from (your carried settings), for Reset.
    // alone: only those settings, also in a branch, which otherwise starts from its parent.
    fresh(options) {
      assertCurrent();
      return parseForFrame(typeof freshState === 'function' ? freshState(options?.alone === true) : 'null');
    },
    // A save that could not be read stays untouched until you choose to start over:
    // its text can be downloaded first.
    // Read from what is actually stored: a chat that never saved has nothing to recover.
    damagedText() {
      assertCurrent();
      return damaged ? rawStorage.getItem(key) : null;
    },
    // The workspace frame can refuse a save that parsed here but fails its stricter
    // check; it is then kept and offered for recovery the same way.
    markDamaged() {
      assertCurrent();
      if (read && previous !== null && storage.getItem(key) === previous && rawStorage.getItem(key) === previous) damaged = true;
      return damaged;
    },
    startOver() {
      assertCurrent();
      if (!damaged) return false;
      damaged = false;
      read = true;
      previous = storage.getItem(key);
      return true;
    },
    load() {
      assertCurrent();
      const stored = storage.getItem(key);
      if (read && previous !== stored) throw new Error('The saved workspace changed. Reopen it before editing.');
      read = true;
      previous = stored;
      if (stored === null) return null;
      try {
        if (stored.length > MAX_CODE_UNITS) throw new Error('Workspace exceeds its supported size.');
        const result = parseForFrame(stored);
        validateState(result);
        return result;
      } catch {
        damaged = true;
        throw new Error('Unable to restore this workspace. Its original data was preserved.');
      }
    },
    save(state) {
      assertCurrent();
      if (!read || damaged) throw new Error('The saved workspace must load successfully before editing.');
      validateState(state);
      const persisted = Object.fromEntries(stateFields.filter(key => Object.hasOwn(state, key)).map(key => [key, state[key]]));
      const serialized = JSON.stringify(persisted);
      if (serialized.length > MAX_CODE_UNITS) throw new Error('Workspace too large for this browser. Export a copy.');
      assertLatest();
      storage.setItem(key, serialized);
      previous = serialized;
      try { didSave?.(); } catch { /* Presentation can refresh on the next render. The save succeeded. */ }
    },
  });
}

export function selectedPresetName(context) {
  try {
    const name = context?.getPresetManager?.()?.getSelectedPresetName?.();
    return typeof name === 'string' && name.trim() ? name.slice(0, 256) : undefined;
  } catch {
    return undefined;
  }
}
