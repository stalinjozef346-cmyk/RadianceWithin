import { keyFromParts, openWorkspace, scopeKey, scopeParts, selectedPresetName } from './host-state.js';
import { attachReleaseRuntime, getReleaseStatus, matchesRelease, radianceActive, selectedMode, selectedRelease, useRelease } from './release-runtime.js';
import { attachScene, customBlockTags } from './native-scene.js';
import { attachRivals } from './native-rivals.js';
import { attachFamily } from './native-family.js';
import { attachRelations } from './native-relations.js';
import { readActiveLore } from './native-active-lore.js';
import { createStoryJournal } from './story-runtime.js';
import { createStoryRequests } from './story-runtime-requests.js';
import { lookupFamilyCards } from './family-identity.js';
import { attachDialogue, attachDialoguePrompt } from './native-dialogue.js';
import { attachSounds } from './native-sounds.js';
import { attachLanguage } from './native-language.js';
import { tagRules } from './story-language.js';
import { attachNotebook } from './native-notebook.js';
import { attachWorld } from './native-world.js';
import { attachBonds } from './native-bonds.js';
import { attachAbilities } from './native-abilities.js';
import { attachReputation } from './native-reputation.js';
import { textAsKept, textToKeep } from './ui/reputation-model.js';
import { attachRooms } from './native-rooms.js';
import { attachSeeds } from './native-seeds.js';
import { attachBody } from './native-body.js';
import { attachQuests } from './native-quests.js';
import { attachWriting } from './native-writing.js';
import { attachHistoryFilter, attachSecretFilter } from './history-filter.js';
import { attachReplyVeil } from './ui/reply-veil.js';
import { attachHostButtons } from './host-buttons.js';
import { attachCharacterState } from './host-character-state.js';
import { freshChatState, normalizeState } from './ui/workspace-state.js';
import { attachSummaryRule } from './summary-rule.js';
import { continueInNewChat, nextChatPlan } from './next-chat.js';
import { dockSettings, peopleInWindow } from './ui/world-dock.js';
import { isStoryReply, replyStamps, stamp } from './ui/reply-blocks.js';
import { PREFERENCES_KEY, keepOwnSettings, keepStarts, preferencesKey, preferencesOf, sameSettings, shareSettings, withPreferences, withStarts } from './preferences.js';
import { branchLeft, branchValues } from './chat-branch.js';
import { createPublicContext } from './story-runtime-context.js';
import { createHostVersionStore, frameStatus, installFrame } from './engine-versions.js';
import { createLiveAssembly } from './live-assembly.js';

const instanceKey = Symbol.for('radiance-within.host.instance.v1');
// What the workspace asks of the open chat.
const CHAT_READERS = ['readStoryUpdates', 'requestStoryUpdate', 'queuePublicContext', 'publicContextStatus', 'currentSpeaker', 'inspectDialogue',
  'readNotebook', 'readWorldState', 'readWorldChanges', 'readBonds', 'readAbilities', 'readReputation', 'readRivals', 'readFamily', 'readRelations', 'readSeeds', 'readRooms',
  'readBody', 'readQuests', 'readColors', 'readBlocks', 'readWriting', 'readActiveLore'];
const editorUrl = new URL('./ui/index.html?host=1', import.meta.url);

// getContext exposes a character array index but no active persona filename.
// Resolve the two read-only host bindings only when opening the native editor.
async function loadIdentity() {
  const [users, personas] = await Promise.all([
    import(new URL('../../../user.js', import.meta.url).href),
    import(new URL('../../../personas.js', import.meta.url).href),
  ]);
  return () => ({
    account: users.accountsEnabled === false ? 'default-user' : users.currentUser?.handle,
    persona: personas.user_avatar,
  });
}

export function mountHost({hostWindow, document, getContext, identityLoader = loadIdentity, attachRuntime = attachReleaseRuntime,
  versionStore = createHostVersionStore(getContext)}) {
  let disposed = false;
  let identity = null;
  let active = null;
  let dialog = null;
  let entry = null;
  let status = null;
  let releaseLock = null;
  let opening = 0;
  let initialized = false;
  let releaseCleanup = null;
  let requests = null;
  let dialogue = null;
  let sounds = null;
  let language = null;
  let notebook = null;
  let worldState = null;
  let historyFilter = null, secretFilter = null, replyVeil = null, summaryRule = null;
  let buttons = null;
  let characterState = null;
  let returnTo = null;
  let bonds = null;
  let abilities = null;
  let fame = null;
  let seeds = null;
  let rooms = null;
  let body = null;
  let quests = null;
  let palette = null;
  let scene = null;
  let rivals = null;
  let family = null;
  let relations = null;
  let writing = null;
  let publicContext = null;
  const story = createStoryJournal();
  // Dev mode: imported engine versions, and the live frame's slot macros filled from the one in use.
  // An add-on section of the preset (Dialogue Colors) follows that chat's switch in Dialogue & Sounds.
  const live = createLiveAssembly({getContext, store: versionStore,
    personal: () => { let values = null; try { values = JSON.parse(settled.getItem(workspaceScope()))?.values; } catch { /* English, no pronouns. */ } return tagRules(values); }, addonOn: key => {
    const scope = currentScope();
    if (!scope) return false;
    try { return JSON.parse(settled.getItem(scope))?.values?.[key] === true; } catch { return false; }
  }});
  const dev = {store: versionStore,
    frameStatus: () => frameStatus(getContext), installFrame: options => installFrame(getContext, options)};
  // A workspace that could not move to a renamed chat's or card's new name (storage full)
  // waits under its old key and is read and saved there as the new name's, so the renamed
  // chat keeps working. rewriteScopes reads it as if it were under the new name, so later
  // renames and deletes follow it and a leftover clean-up never removes it. It moves when
  // a chat opens or is renamed and there is room; renaming back to its old name settles it.
  // The record is kept with the extension's SillyTavern settings, outside browser storage,
  // so it is there after a reload even when browser storage has no room for it.
  let waiting = null;
  function waitingMoves() {
    if (waiting) return waiting;
    const settings = getContext()?.extensionSettings, moves = new Map();
    const saved = settings?.radianceWithin?.waitingMoves;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) for (const [from, to] of Object.entries(saved)) if (typeof to === 'string' && to && to !== from) moves.set(from, to);
    if (settings && typeof settings === 'object') waiting = moves;
    return moves;
  }
  function keepWaitingMoves() {
    try {
      const ctx = getContext(), settings = ctx?.extensionSettings;
      if (!waiting || !settings || typeof settings !== 'object') return;
      const next = waiting.size ? Object.fromEntries(waiting) : undefined;
      if (JSON.stringify(next) === JSON.stringify(settings.radianceWithin?.waitingMoves)) return;
      const root = (settings.radianceWithin ??= {});
      if (next) root.waitingMoves = next; else delete root.waitingMoves;
      ctx.saveSettingsDebounced?.();
    } catch { /* Kept in memory for this session. */ }
  }
  // Where a key's workspace is really kept: null for an old name whose workspace waits to
  // move away (another chat given that name later neither reads it nor saves over it).
  function physicalKey(key) {
    const moves = waitingMoves();
    if (!moves.size) return key;
    if (!moves.has(key) && hostWindow.localStorage.getItem(key) !== null) return key;
    for (const [from, to] of moves) if (to === key) return from;
    return moves.has(key) ? null : key;
  }
  const storage = {
    getItem: key => { const at = physicalKey(key); return at === null ? null : textAsKept(hostWindow.localStorage.getItem(at)); },
    setItem: (key, value) => {
      if (waitingMoves().size) retryWaitingMoves();
      const at = physicalKey(key);
      if (at === null) throw new Error('Browser storage is full: a renamed chat’s Radiance workspace is still waiting to move away from this name.');
      hostWindow.localStorage.setItem(at, textToKeep(value));
    },
  };
  // A chat whose workspace was never saved runs on the defaults the workspace shows for it,
  // so tracking that reads as on is on from the first reply, before anything is saved.
  // Your choices carry over: a new chat starts from the settings last saved in any chat of
  // your SillyTavern account (blocks, fields, switches, Writing Check),
  // with nothing tracked yet. A copy an earlier version kept for every account goes to the
  // first account that reads it.
  // A branch or checkpoint starts from the chat it was made from instead: its settings and
  // everything set by hand there (chat-branch.js). What the replies tracked is rebuilt from
  // its own when the other chat's records already hold later replies.
  // The text is kept per chat until the chat or the open workspace changes, so another
  // tab saving its own chat never makes this one look changed.
  const ownPreferencesKey = key => { const account = scopeParts(key)?.[0]; return account ? preferencesKey(account) : null; };
  function ownPreferences(key) {
    const own = ownPreferencesKey(key);
    if (!own) return null;
    const stored = storage.getItem(own);
    if (stored !== null) return stored;
    const shared = storage.getItem(PREFERENCES_KEY);
    if (shared !== null) try { storage.setItem(own, shared); hostWindow.localStorage.removeItem?.(PREFERENCES_KEY); } catch { /* Read again next time. */ }
    return shared;
  }
  let freshTexts = new Map();
  const freshState = (key = currentScope(), alone = false) => {
    if (alone) {
      const text = JSON.stringify(withPreferences(freshChatState(), ownPreferences(key)));
      try { normalizeState(JSON.parse(text), {strict: true, nativeMode: true}); return text; } catch { return JSON.stringify(freshChatState()); }
    }
    if (freshTexts.has(key)) return freshTexts.get(key);
    const own = ownPreferences(key);
    let prefs = own, parentValues = null;
    const parent = getContext()?.chatMetadata?.main_chat, parts = scopeParts(key);
    if (parts && typeof parent === 'string' && parent && parent !== parts[3]) {
      try {
        const raw = storage.getItem(keyFromParts([...parts.slice(0, 3), parent, parts[4]]));
        if (raw !== null) { prefs = preferencesOf(raw) ?? prefs; parentValues = JSON.parse(raw)?.values ?? null; if (parentValues) keepStarts(parentValues, sharing() && own ? JSON.parse(own) : {}); }
      } catch { parentValues = null; }
    }
    const build = (base, names) => {
      const state = withPreferences(freshChatState(), base);
      for (const name of names) if (parentValues?.[name] != null && typeof parentValues[name] === typeof state.values[name] && Array.isArray(parentValues[name]) === Array.isArray(state.values[name])) state.values[name] = parentValues[name];
      if (parentValues) state.values['systems.left'] = branchLeft(parentValues, names);
      return JSON.stringify(state);
    };
    // What is carried must pass the check every save passes, or the chat would open as
    // unreadable with nothing saved. A carried item that fails is left out; then the
    // settings alone, then your own carried settings, then the defaults.
    const passes = candidate => { try { normalizeState(JSON.parse(candidate), {strict: true, nativeMode: true}); return true; } catch { return false; } };
    const chat = getContext()?.chat, groups = parentValues ? branchValues(parentValues, chat) : [];
    let text = build(prefs, groups.flat());
    if (!passes(text)) {
      const kept = groups.filter(names => passes(build(prefs, names))).flat();
      text = [build(prefs, kept), build(prefs, []), build(own, []), JSON.stringify(freshChatState())].find(passes) ?? JSON.stringify(freshChatState());
    }
    if (key) freshTexts.set(key, text);
    // Kept at once: the chat it came from goes its own way from here.
    if (parentValues && key === currentScope() && Array.isArray(chat) && chat.length && storage.getItem(key) === null) try { storage.setItem(key, text); } catch { /* Read again next time. */ }
    return text;
  };
  // Without a chat the workspace opens on the settings new chats start from. Its key is never
  // stored: a save there keeps the carried settings only. Its text lasts until they change
  // elsewhere, in another tab: a window that still shows the old ones cannot save over them.
  let homeText = null, homeFrom = null;
  const isHome = key => scopeParts(key)?.[1] === 'home';
  // One set of settings for every bot and chat, chosen on the Settings page and kept with the
  // extension's SillyTavern settings.
  const sharing = () => getContext()?.extensionSettings?.radianceWithin?.sharedSettings === true;
  let sharedTexts = new Map();
  function sharedText(key, text) {
    if (typeof text !== 'string' || !sharing() || !scopeParts(key)) return text;
    const prefs = ownPreferences(key), known = sharedTexts.get(key);
    if (prefs === null) return text;
    if (known?.from === text && known.prefs === prefs) return known.text;
    let result = shareSettings(text, prefs);
    if (result !== text) try { normalizeState(JSON.parse(result), {strict: true, nativeMode: true}); } catch { result = text; }
    if (sharedTexts.size > 20) sharedTexts.clear();
    sharedTexts.set(key, {from: text, prefs, text: result});
    return result;
  }
  // The settings a saved chat goes by. One an earlier version saved lacks what was added since,
  // so it is read the way its pages read it.
  function settingsOf(text) {
    try { return preferencesOf(JSON.stringify(normalizeState(JSON.parse(text), {nativeMode: true}))); } catch { return preferencesOf(text); }
  }
  const settled = {
    getItem: key => {
      if (isHome(key)) {
        const prefs = ownPreferences(key);
        if (homeText === null || prefs !== homeFrom) { homeText = freshState(key, true); homeFrom = prefs; }
        return homeText;
      }
      const stored = storage.getItem(key);
      return sharedText(key, stored === null && typeof key === 'string' && key === currentScope() ? freshState(key) : stored);
    },
    setItem: (key, value) => {
      const prefs = preferencesOf(value), own = ownPreferencesKey(key);
      if (isHome(key)) {
        if (prefs && own) storage.setItem(own, sharing() ? withStarts(prefs, storage.getItem(own)) : prefs);
        homeText = value; homeFrom = ownPreferences(key);
        freshTexts = new Map();
        return;
      }
      if (prefs && own && sharing()) {
        // Every chat reads these, so the chat is saved only once they are. What was changed is
        // everyone's: the chat's own settings stay in its save as they were.
        const before = storage.getItem(own), shared = withStarts(prefs, before), kept = keepOwnSettings(value, settingsOf(storage.getItem(key) ?? freshState(key)));
        storage.setItem(own, shared);
        try { storage.setItem(key, kept); } catch (error) {
          if (before !== null) try { storage.setItem(own, before); } catch { /* The newer settings stay. */ }
          throw error;
        }
        freshTexts = new Map();
        // Read back as it was saved, so the open workspace knows it.
        sharedTexts.set(key, {from: kept, prefs: shared, text: value});
        return;
      }
      // Only a changed setting reaches new chats: opening a page in an older chat saves it too.
      const last = prefs && own ? settled.getItem(key) : null;
      const same = last !== null && (preferencesOf(last) === prefs || sameSettings(settingsOf(last), prefs));
      storage.setItem(key, value);
      freshTexts = new Map();
      if (prefs && own && !same) try { storage.setItem(own, prefs); } catch { /* The chat itself was saved. */ }
    },
  };
  // On: what this chat uses becomes everyone's. Off: this chat keeps what it shows, and the
  // others go back to their own.
  function setSharing(on, key) {
    const ctx = getContext(), own = ownPreferencesKey(key);
    if (!ctx?.extensionSettings || !own) return false;
    if (on === sharing()) return true;
    const text = settled.getItem(key);
    if (on) { const prefs = preferencesOf(text); if (prefs) storage.setItem(own, prefs); }
    else if (!isHome(key) && storage.getItem(key) !== null) storage.setItem(key, text);
    (ctx.extensionSettings.radianceWithin ??= {}).sharedSettings = on;
    freshTexts = new Map(); sharedTexts = new Map();
    ctx.saveSettingsDebounced?.();
    return true;
  }
  // From its first story reply on, a chat keeps the settings it is played with, also when its
  // workspace was never opened: later changes in other chats leave it alone.
  function keepPlayed() {
    const scope = currentScope();
    if (!scope || !selectedRelease(getContext()) || storage.getItem(scope) !== null) return;
    try { const text = freshState(scope); if (storage.getItem(scope) === null) storage.setItem(scope, text); } catch { /* Tried again at the next reply. */ }
  }
  // "Open in the Background" (ui/world-dock.js): yours for the whole account, the same in every chat.
  const dock = () => dockSettings(getContext()?.extensionSettings?.radianceWithin?.dock);
  function setDock(patch) {
    const ctx = getContext();
    if (!ctx?.extensionSettings || !patch || typeof patch !== 'object') return false;
    (ctx.extensionSettings.radianceWithin ??= {}).dock = dockSettings({...dock(), ...patch});
    ctx.saveSettingsDebounced?.();
    buttons?.dockChanged?.();
    buttons?.refresh?.();
    characterState?.refresh();
    return true;
  }
  // What the trackers read the story from. A swipe or a regeneration is told the story without the
  // reply it replaces, so while that state is read for the window that reply stands empty.
  let toldChat = null;
  const storyContext = () => toldChat ? {...getContext(), chat: toldChat} : getContext();
  function replyStarting(mode) {
    const chat = getContext().chat;
    if (mode && ['swipe', 'regenerate'].includes(mode) && chat?.[chat.length - 1]?.is_user === false) toldChat = [...chat.slice(0, -1), {is_user: true, is_system: true, name: '', mes: ''}];
    try { buttons?.replyStarting?.(!!mode); } finally { toldChat = null; }
  }
  const listeners = [];
  const context = getContext();
  const types = context.eventTypes ?? context.event_types ?? {};
  const events = context.eventSource;
  const removeEvent = events?.removeListener ?? events?.off;
  if (typeof events?.on !== 'function' || typeof removeEvent !== 'function') {
    throw new Error('SillyTavern event lifecycle unavailable.');
  }
  function on(type, callback) {
    if (!types[type]) return;
    listeners.push([types[type], callback]);
    events.on(types[type], callback);
  }
  // SillyTavern does not wait for GENERATION_ENDED, and starts an auto-continue or the
  // next group member right after it. Running first, before any listener that waits,
  // keeps that end from being read after the next generation has started.
  function onFirst(type, callback) {
    if (!types[type]) return;
    listeners.push([types[type], callback]);
    if (typeof events.makeFirst === 'function') events.makeFirst(types[type], callback); else events.on(types[type], callback);
  }
  function currentScope() {
    const ids = identity?.();
    return ids ? scopeKey(getContext(), ids.account, ids.persona) : null;
  }
  // What the workspace window works on: the open chat, or, with no chat open, the settings new
  // chats start from. Only the window uses this one, so nothing is ever tracked without a chat.
  function workspaceScope() {
    const scope = currentScope();
    if (scope) return scope;
    const ctx = getContext(), account = currentAccount();
    return account && (ctx?.chatId ?? '') === '' ? keyFromParts([account, 'home', '', '', '']) : null;
  }
  function workspaceFor(frameWindow) {
    return active && frameWindow === active.frame.contentWindow && active.scope === workspaceScope()
      && active.frame.isConnected && !disposed ? active.bridge : null;
  }
  if ('radianceWorkspaceFor' in hostWindow) throw new Error('Radiance workspace bridge already in use.');
  Object.defineProperty(hostWindow, 'radianceWorkspaceFor', {configurable: true, value: workspaceFor});

  // The workspace's window, or null while the browser shows an error page there instead (SillyTavern's
  // server was off): that page belongs to nobody here, and reading anything of it throws.
  function windowOf(frame) {
    try { return typeof frame.contentWindow.Event === 'function' ? frame.contentWindow : null; } catch { return null; }
  }
  function dismiss(force = false) {
    const frameWindow = active && !force ? windowOf(active.frame) : null;
    if (frameWindow) {
      const closing = new frameWindow.Event('radiance-before-close', {cancelable: true});
      if (!frameWindow.dispatchEvent(closing)) return;
    }
    opening++;
    active = null;
    if (releaseLock) releaseLock();
    releaseLock = null;
    if (dialog?.open) dialog.close();
    dialog?.remove();
    dialog = null;
    status = null;
    // Back to the button that opened the workspace: Quick access, or the Extensions entry.
    const back = returnTo?.isConnected ? returnTo : entry;
    returnTo = null;
    if (!disposed) back?.focus();
  }
  function changedOwner() {
    freshTexts = new Map();
    dialogue?.refresh();
    // Emitters may fire after redisplaying the same file. A freshly loaded
    // chat still invalidates every old callback, including A -> B -> A.
    if (dialog) dismiss(true);
    buttons?.chatChanged();
  }
  // After a chat's workspace was saved.
  function didSave() {
    summaryRule?.refresh(); dialogue?.refresh(); sounds?.refresh(); language?.refresh(); notebook?.refresh(); worldState?.refresh(); bonds?.refresh(); abilities?.refresh(); fame?.refresh(); rivals?.refresh(); family?.refresh(); relations?.refresh(); quests?.refresh(); seeds?.refresh(); rooms?.refresh(); writing?.refresh(); buttons?.refresh?.(); characterState?.refresh();
  }
  function addFrame(scope, page = null) {
    freshTexts = new Map();
    homeText = null;
    const home = isHome(scope);
    const frame = document.createElement('iframe');
    frame.title = 'Radiance Within workspace';
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const session = {scope, frame, bridge: null};
    const frameCurrent = () => !disposed && active === session && frame.isConnected && workspaceScope() === scope;
    session.bridge = openWorkspace({
      key: scope,
      storage: settled,
      rawStorage: storage,
      isCurrent: frameCurrent,
      parseForFrame: raw => frame.contentWindow.JSON.parse(raw),
      readPresetName: () => selectedPresetName(getContext()),
      readPresetMode: () => selectedMode(getContext()),
      readReleaseStatus: () => getReleaseStatus(getContext()),
      readStoryUpdates: sourceIds => story.read(getContext().chat, requests?.receiptFor, sourceIds),
      requestStoryUpdate: kind => requests?.queue(kind),
      queuePublicContext: selection => publicContext?.queue(selection),
      publicContextStatus: () => publicContext?.status(),
      lookupFamilyCards: name => lookupFamilyCards(getContext(),name),
      currentSpeaker: () => dialogue?.currentSpeaker(),
      inspectDialogue: () => dialogue?.inspect(),
      readNotebook: () => notebook?.read(),
      readWorldState: () => worldState?.read(),
      readWorldChanges: () => worldState?.view()?.changes ?? null,
      readBonds: () => bonds?.read(),
      readAbilities: () => abilities?.read(),
      readReputation: () => fame?.read(),
      readRivals: () => rivals?.read(),
      readFamily: () => family?.read(),
      readRelations: () => relations?.read(),
      readSeeds: () => seeds?.read(),
      readRooms: () => rooms?.read(),
      readBody: () => body?.read(),
      readQuests: () => quests?.read(),
      readColors: () => palette?.read(),
      readBlocks: () => scene?.read() ?? null,
      readWriting: (window, own) => writing?.read(window, own),
      useRelease: options => useRelease(getContext, options),
      presetEdited: async () => selectedMode(getContext()) === 'release' && !await matchesRelease(getContext()),
      readActiveLore: () => readActiveLore(getContext),
      freshState: alone => freshState(scope, alone),
      closeWorkspace: () => setTimeout(() => { if (active?.scope === scope) dismiss(); }, 0),
      didSave,
      dev,
      hasChat: !home,
      dock: () => ({...dock(), room: buttons?.dockRoom?.() ?? 'none'}), setDock,
      summaries: () => summaryRule?.read() ?? null, setSummaries: on => summaryRule?.set(on) ?? false,
      nextChat: () => home ? null : nextChatPlan(getContext()),
      // The window closes when the new chat opens, so SillyTavern's own message says that it did.
      continueChat: async (state, count) => {
        await continueInNewChat({ getContext, scope, storage: { setItem: storage.setItem, removeItem: key => hostWindow.localStorage.removeItem(key) }, state, count, fetch: (...args) => hostWindow.fetch(...args), busy: () => Boolean(document.body?.dataset?.generating) || !frameCurrent() });
        hostWindow.toastr?.success?.('Your story goes on here. The old chat is still in your chat list.', 'Radiance Within', { timeOut: 9000 });
      },
      sharing, setSharing: on => { const done = setSharing(on === true, scope); if (done) { notifyFrame(); buttons?.refresh?.(); characterState?.refresh(); } return done; },
      // Without a chat there are no replies, records or speakers to read.
      ...(home ? Object.fromEntries(CHAT_READERS.map(name => [name, () => null])) : {}),
    });
    active = session;
    frame.addEventListener('load', () => {
      if (active === session && status && !windowOf(frame)) status.textContent = 'The workspace could not load. Check that SillyTavern is still running, then close this window and open it again.';
    });
    // Quick access opens the workspace on the page picked there.
    frame.src = page ? `${editorUrl.href}&page=${encodeURIComponent(page)}` : editorUrl.href;
    status.textContent = 'Radiance Within';
    dialog.append(frame);
  }
  async function openEditor(page = null, from = null) {
    if (dialog || disposed) return;
    returnTo = from && typeof from.focus === 'function' ? from : null;
    buttons?.workspaceOpening();
    const request = ++opening;
    dialog = document.createElement('dialog');
    dialog.id = 'radiance-within-dialog';
    dialog.setAttribute('aria-label', 'Radiance Within');
    const header = document.createElement('header');
    status = document.createElement('span');
    status.id = 'radiance-within-status';
    status.setAttribute('role', 'status');
    status.textContent = 'Opening workspace…';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'menu_button';
    close.textContent = 'Close';
    close.addEventListener('click', () => dismiss());
    header.append(status, close);
    dialog.append(header);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    // Chrome can close a modal dialog on a repeated Esc without a cancel event; tidy up then.
    const own = dialog;
    dialog.addEventListener('close', () => { if (dialog === own) dismiss(true); });
    document.body.append(dialog);
    dialog.showModal();
    try {
      if (!identity) identity = await identityLoader();
      if (disposed || request !== opening) return;
      const scope = workspaceScope();
      if (!scope) {
        status.textContent = 'Open a SillyTavern chat with an active persona to use this workspace.';
        return;
      }
      if (hostWindow.navigator?.locks?.request) {
        await hostWindow.navigator.locks.request(scope, {ifAvailable: true}, async lock => {
          if (disposed || request !== opening || scope !== workspaceScope()) return;
          if (!lock) {
            status.textContent = 'This workspace is open in another tab. Close it there and reopen here.';
            return;
          }
          const held = new Promise(resolve => { releaseLock = resolve; });
          addFrame(scope, page);
          await held;
        });
      } else {
        addFrame(scope, page);
      }
    } catch {
      if (!disposed && request === opening && status) status.textContent = 'Unable to open the workspace. Check the host version, active chat, and browser storage.';
    }
  }
  async function ready() {
    if (initialized || disposed) return;
    initialized = true;
    // A choice from before (following another extension's preset) no longer means anything.
    const own = getContext()?.extensionSettings?.radianceWithin;
    if (own && 'followMegumin' in own) { delete own.followMegumin; getContext().saveSettingsDebounced?.(); }
    try { identity = await identityLoader(); } catch { /* Retry on explicit open. */ }
    if (disposed) return;
    dialogue = attachDialogue({getContext,currentScope,document,storage:settled,
      enabledForContext: () => selectedRelease(getContext())});
    dialogue.refresh();
    const nativeServices = {getContext:storyContext,currentScope,storage:settled,isReleaseSelected:()=>radianceActive(getContext()),onUpdate:notifyFrame};
    requests = createStoryRequests(nativeServices);
    sounds = attachSounds(nativeServices);
    language = attachLanguage(nativeServices);
    notebook = attachNotebook(nativeServices);
    worldState = attachWorld({ ...nativeServices, known: () => bonds?.names() });
    bonds = attachBonds({ ...nativeServices, askers: last => quests?.askers(last) ?? [] });
    abilities = attachAbilities(nativeServices);
    fame = attachReputation(nativeServices);
    seeds = attachSeeds(nativeServices);
    // The rooms of the Building Layout: replies describe the one they enter, and are shown the one they are in.
    rooms = attachRooms(nativeServices);
    body = attachBody(nativeServices);
    quests = attachQuests(nativeServices);
    palette = attachDialoguePrompt(nativeServices);
    // Character thoughts and custom blocks, read from the latest reply.
    scene = attachScene({...nativeServices, innerChatter: () => live.innerChatter()});
    // Accepted rivals reach each story reply, and replies report what happens with them.
    rivals = attachRivals({...nativeServices, readFamily: () => family?.read()});
    // The family reaches each story reply, and replies report who joins it and what changes.
    family = attachFamily(nativeServices);
    // How the people around the player stand with each other, on stage and off.
    relations = attachRelations(nativeServices);
    // The writing check reads recent replies locally; it never edits one or calls a model.
    writing = attachWriting(nativeServices);
    const chatTags = () => { const scope = currentScope(); if (!scope) return []; try { return customBlockTags(JSON.parse(settled.getItem(scope))?.values); } catch { return []; } };
    // Old hidden update blocks stay out of the history replies read and the lorebook scan.
    historyFilter = attachHistoryFilter(hostWindow, { isActive: () => radianceActive(getContext()),
      // The chat's custom blocks are reply panels too, and leave the history the same way.
      extraTags: chatTags });
    // Truths and seeds stay out of what other extensions send, such as a summary of the chat.
    secretFilter = attachSecretFilter({ getContext, isActive: () => radianceActive(getContext()) });
    // Every hidden block stays out of the summaries Summaryception writes.
    summaryRule = attachSummaryRule({ getContext, isActive: () => selectedRelease(getContext()), extraTags: chatTags,
      isLoaded: () => Boolean(document.querySelector('script[src*="ummaryception/"]') || document.getElementById('sc_enabled')) });
    summaryRule.refresh();
    // The hidden blocks of a reply stay unread while it streams in.
    replyVeil = attachReplyVeil({ getContext });
    publicContext = createPublicContext({...nativeServices,readWorld:()=>story.read(getContext().chat,requests.receiptFor).world});
    const target = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (target) {
      entry = document.createElement('button');
      entry.id = 'radiance-within-entry';
      entry.className = 'menu_button';
      entry.type = 'button';
      entry.textContent = 'Open Radiance Within';
      entry.addEventListener('click', () => openEditor());
      target.append(entry);
    }
    // World State and Quick access beside SillyTavern's buttons by the message box.
    buttons = attachHostButtons({document, hostWindow, local: storage,
      readValues: () => { const scope = workspaceScope(); if (!scope) return {}; try { return JSON.parse(settled.getItem(scope))?.values ?? {}; } catch { return {}; } },
      openWorkspace: (page, from) => { void openEditor(typeof page === 'string' && page ? page : null, from); },
      releaseActive: () => selectedRelease(getContext()),
      useRelease: () => useRelease(getContext),
      readWorld: () => worldState?.view() ?? null,
      readScene: () => scene?.view() ?? null,
      readBody: () => body?.view() ?? null,
      readQuests: () => quests?.view() ?? null,
      readAbilities: () => abilities?.view() ?? null,
      readLayout: () => ({worldState: worldState?.read(), rooms: rooms?.read(), colors: palette?.read()}),
      readColors: () => palette?.speakers() ?? null,
      readPeople: () => characterState?.panel() ?? null,
      presetName: () => selectedPresetName(getContext()),
      readDock: dock, chatKey: currentScope});
    // Character thoughts and Bonds in a bar at the end of each reply, or in a tab of the window. The
    // tab is read at that moment of a swipe or regeneration too; the bars are drawn later, from the chat as it is.
    characterState = attachCharacterState({document, hostWindow, local: storage, getContext: storyContext,
      // Without the time of the save: every page opened in the workspace saves it anew.
      readState: () => { const scope = currentScope(); return scope ? `${scope}\n${settled.getItem(scope)?.replace(/"lastSaved":"[^"]*",?/, '')}` : null; },
      openWorkspace: (page, from) => { void openEditor(page, from); }, scene, bonds, quests, rivals, fame, body, world: worldState, palette, inWindow: () => peopleInWindow(dock()),
      // Your answer in a rival's notice. With the workspace open, that has the say.
      answerRival: (id, accepted) => { if (dialog || !rivals.answer(id, accepted)) return false; didSave(); return true; }});
    void versionStore.ensureLoaded();
    try { live.register(); } catch { /* The section check reports a missing slot. */ }
    const cleanup = await attachRuntime(getContext(), {live});
    if (disposed) cleanup?.();
    else releaseCleanup = cleanup;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const [type, callback] of listeners) removeEvent.call(events, type, callback);
    hostWindow.removeEventListener('pagehide', dispose);
    if (hostWindow.radianceWorkspaceFor === workspaceFor) delete hostWindow.radianceWorkspaceFor;
    dismiss(true);
    entry?.remove();
    buttons?.dispose();
    characterState?.dispose();
    requests?.dispose();
    dialogue?.dispose();
    sounds?.dispose();
    language?.dispose();
    notebook?.dispose();
    worldState?.dispose();
    bonds?.dispose();
    abilities?.dispose();
    fame?.dispose();
    seeds?.dispose();
    rooms?.dispose();
    body?.dispose();
    quests?.dispose();
    palette?.dispose();
    scene?.dispose();
    rivals?.dispose();
    family?.dispose();
    relations?.dispose();
    writing?.dispose();
    historyFilter?.();
    secretFilter?.();
    replyVeil?.();
    publicContext?.dispose();
    releaseCleanup?.();
    live.dispose();
  }
  // Workspaces are kept by account, chat file and character file. Renaming either moves
  // the workspace with it; deleting a chat deletes its workspace and reply receipts.
  // Only this account's workspaces change, and a chat is matched with its own
  // character or group: character chats live in one folder per character, so another
  // character can have a chat with the same name.
  const RECEIPT_PREFIX = 'radiance-within:hud-receipt:v1:';
  const fileName = name => typeof name === 'string' ? name.replace(/\.jsonl$/i, '') : '';
  // SillyTavern's server cleans a new chat name (sanitize-filename) and keeps the file
  // under the cleaned name, while the rename event carries the name as typed.
  const cleanFile = name => name.replace(/[\/?<>\\:*|"]/g, '').replace(/[\x00-\x1f\x80-\x9f]/g, '').replace(/^\.+$/, '')
    .replace(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i, '').replace(/[. ]+$/, '');
  const currentAccount = () => { const scope = scopeParts(currentScope()); if (scope) return scope[0]; try { const account = identity?.()?.account; return typeof account === 'number' ? String(account) : typeof account === 'string' && account.trim() ? account : null; } catch { return null; } };
  const currentCharacter = () => { const ctx = getContext(); if (ctx?.groupId != null) return null; const avatar = ctx?.characters?.[ctx?.characterId]?.avatar; return typeof avatar === 'string' && avatar ? avatar : null; };
  const currentGroup = () => { const id = getContext()?.groupId; return id != null && id !== '' ? String(id) : null; };
  // Retried when a chat opens or is renamed, and before a save.
  function retryWaitingMoves() {
    const local = hostWindow.localStorage, moves = waitingMoves();
    if (!moves.size || !local) return;
    for (let progress = true; progress && moves.size;) {
      progress = false;
      for (const [from, to] of [...moves]) {
        try {
          const value = local.getItem(from);
          if (value === null) { moves.delete(from); continue; }
          if (local.getItem(to) !== null) continue;
          local.removeItem(from);
          try { local.setItem(to, value); moves.delete(from); progress = true; }
          catch { try { local.setItem(from, value); } catch { /* Nothing more can be done here. */ } }
        } catch { /* Storage unavailable. */ }
      }
    }
    keepWaitingMoves();
  }
  // change(parts) gives the new parts, null to delete, or undefined to leave the key.
  // A moved workspace replaces an old one under the new name: that one belonged to
  // a chat that is gone. One waiting to move never replaces another.
  function rewriteScopes(change) {
    const local = hostWindow.localStorage, account = currentAccount();
    if (!local || typeof local.key !== 'function' || !account) return [];
    const plan = [], moves = waitingMoves();
    const target = key => {
      if (key.startsWith(RECEIPT_PREFIX)) {
        let pair = null;
        try { pair = JSON.parse(key.slice(RECEIPT_PREFIX.length)); } catch { return undefined; }
        const parts = Array.isArray(pair) && pair.length === 2 ? scopeParts(pair[0]) : null;
        const next = parts && parts[0] === account ? change(parts) : undefined;
        return next === undefined ? undefined : next && RECEIPT_PREFIX + JSON.stringify([keyFromParts(next), pair[1]]);
      }
      const parts = scopeParts(key), next = parts && parts[0] === account ? change(parts) : undefined;
      return next === undefined ? undefined : next && keyFromParts(next);
    };
    try {
      for (let i = 0; i < local.length; i++) {
        const key = local.key(i);
        if (typeof key !== 'string') continue;
        const next = target(moves.get(key) ?? key);
        if (next !== undefined) plan.push([key, next]);
      }
      let stuck = 0;
      const home = new Set(plan.filter(([from, to]) => to === from).map(([from]) => from));
      // Workspaces waiting from an earlier rename move last.
      plan.sort((a, b) => moves.has(a[0]) - moves.has(b[0]));
      for (const [from, to] of plan) {
        const value = local.getItem(from);
        if (!to || value === null) { local.removeItem?.(from); moves.delete(from); continue; }
        if (to === from) { moves.delete(from); continue; }
        // Renamed back to the name its workspace waits under: that one stays.
        if (home.has(to)) continue;
        // Never over a workspace still waiting there, or, while waiting, over any.
        if (local.getItem(to) !== null && (moves.has(to) || moves.has(from))) { moves.set(from, to); continue; }
        // The old key goes first, so a nearly full storage still has room for the new
        // one; if it does not, the old key is put back to wait, and the rest still move.
        local.removeItem?.(from);
        try { local.setItem(to, value); moves.delete(from); }
        catch { stuck++; moves.set(from, to); try { local.setItem(from, value); } catch { /* Nothing more can be done here. */ } }
      }
      keepWaitingMoves();
      retryWaitingMoves();
      if (stuck) globalThis.toastr?.warning?.('Browser storage is full, so a renamed chat’s or character’s Radiance workspace is still kept under its old name. It keeps working, and moves on its own once there is room.', 'Radiance Within');
    } catch { /* Storage unavailable: nothing is moved or removed. */ }
    return plan;
  }
  // Each dialogue colour names the card it belongs to by its file, in every chat.
  function renameColorCards(oldAvatar, newAvatar) {
    const local = hostWindow.localStorage, account = currentAccount();
    if (!local || typeof local.key !== 'function' || !account) return;
    try {
      const keys = [];
      for (let i = 0; i < local.length; i++) { const key = local.key(i); if (scopeParts(key)?.[0] === account) keys.push(key); }
      for (const key of keys) {
        const raw = local.getItem(key);
        if (typeof raw !== 'string' || !raw.includes(JSON.stringify(oldAvatar))) continue;
        let state;
        try { state = JSON.parse(raw); } catch { continue; }
        const rows = state?.values?.['dialogueColors.assignments'];
        if (!Array.isArray(rows) || !rows.some(row => row?.sourceAvatar === oldAvatar)) continue;
        state.values['dialogueColors.assignments'] = rows.map(row => row?.sourceAvatar === oldAvatar ? {...row, sourceAvatar: newAvatar} : row);
        local.setItem(key, JSON.stringify(state));
      }
    } catch { /* Storage unavailable: the colours keep the old card file. */ }
  }
  on('CHAT_RENAMED', data => {
    retryWaitingMoves();
    const from = fileName(data?.oldFileName), to = fileName(typeof data?.newFileName === 'string' ? cleanFile(data.newFileName) : '');
    if (from && to && from !== to) {
      const group = data?.groupId != null ? String(data.groupId) : null;
      const sameOwner = (kind, owner) => group ? kind === 'group' && owner === group : kind === 'character' && owner === data?.avatarId;
      // SillyTavern refuses a name another chat has, so workspaces under the new name are
      // left from a chat deleted from the welcome screen: they go, for every persona.
      rewriteScopes(([, kind, owner, chat]) => chat === to && sameOwner(kind, owner) ? null : undefined);
      rewriteScopes(([account, kind, owner, chat, persona]) => chat === from && sameOwner(kind, owner) ? [account, kind, owner, to, persona] : undefined);
    }
    changedOwner();
  });
  on('CHARACTER_RENAMED', (oldAvatar, newAvatar) => {
    retryWaitingMoves();
    if (typeof oldAvatar === 'string' && typeof newAvatar === 'string' && oldAvatar && newAvatar && oldAvatar !== newAvatar) {
      rewriteScopes(([account, kind, owner, chat, persona]) => kind === 'character' && owner === oldAvatar ? [account, kind, newAvatar, chat, persona] : undefined);
      renameColorCards(oldAvatar, newAvatar);
    }
    changedOwner();
  });
  // SillyTavern names only the chat. From the chat list it is the open character's;
  // while a character is deleted with its chats no character is open, and the
  // character follows in CHARACTER_DELETED, so those names wait for it. A chat
  // deleted from the welcome screen names no character and keeps its workspace.
  // Deleting a character first closes its chat (CHAT_CHANGED), then deletes its chats one
  // by one, awaiting every listener, so the window runs from the last delete.
  let unclaimed = [], unclaimedAt = 0;
  on('CHAT_CHANGED', () => { unclaimed = []; retryWaitingMoves(); });
  on('CHAT_DELETED', name => {
    const chat = fileName(name), owner = currentCharacter();
    if (chat && owner) { rewriteScopes(parts => parts[1] === 'character' && parts[2] === owner && parts[3] === chat ? null : undefined); }
    else if (chat) { unclaimed = [...(Date.now() - unclaimedAt < 10000 ? unclaimed : []), chat].slice(-5000); unclaimedAt = Date.now(); }
    changedOwner();
  });
  on('CHARACTER_DELETED', data => {
    const owner = data?.character?.avatar, chats = new Set(Date.now() - unclaimedAt < 10000 ? unclaimed : []);
    unclaimed = [];
    if (typeof owner === 'string' && owner && chats.size) rewriteScopes(parts => parts[1] === 'character' && parts[2] === owner && chats.has(parts[3]) ? null : undefined);
  });
  // SillyTavern says a group's chats are deleted even when deleting the group failed,
  // so the server is asked first: it names the file of a chat it still has, and answers
  // only { match: false } for one that is gone. Without that answer the workspace stays.
  async function groupChatGone(chat) {
    try {
      const response = await hostWindow.fetch('/api/chats/group/info', {
        method: 'POST', headers: getContext().getRequestHeaders(), body: JSON.stringify({id: chat}), cache: 'no-store', signal: AbortSignal.timeout(15000)});
      const info = response.ok ? await response.json() : null;
      return info?.match === false && info.file_id === undefined && info.file_name === undefined;
    } catch { return false; }
  }
  // Not awaited by SillyTavern: a slow answer never holds up its own deleting.
  async function forgetGroupChat(chat, group) {
    if (!await groupChatGone(chat) || disposed) return;
    rewriteScopes(parts => parts[1] === 'group' && (!group || parts[2] === group) && parts[3] === chat ? null : undefined);
  }
  on('GROUP_CHAT_DELETED', name => {
    const chat = fileName(name);
    if (chat) void forgetGroupChat(chat, currentGroup());
    changedOwner();
  });
  for (const event of ['CHAT_CHANGED', 'CHAT_LOADED', 'PERSONA_CHANGED']) on(event, changedOwner);
  function notifyFrame() {
    if (active && active.scope === currentScope()) {
      const frame = windowOf(active.frame);
      frame?.dispatchEvent(new frame.Event('radiance-story-updated'));
    }
  }
  // Continue rewrites the continued reply's dates, which name its blocks. Keep the
  // dates it had before in the reply itself, so blocks the author already took in
  // keep their names (see replyStamps).
  let continuing = null;
  function startContinue() {
    const chat = getContext().chat, last = Array.isArray(chat) ? chat[chat.length - 1] : null;
    continuing = isStoryReply(last) && typeof last.mes === 'string'
      ? {message: last, swipe: last.swipe_id, stamps: replyStamps(last), sent: stamp(last.send_date), started: last.gen_started} : null;
  }
  // SillyTavern gives the reply a new send date when the continued text is saved: at
  // the start of a stream, or just before MESSAGE_RECEIVED ('appendFinal') when the
  // reply is not streamed, which is before it copies the reply into its swipe data and
  // saves the chat. A Continue that saved nothing has still moved the start time, so
  // an end puts that back. An end may also be a quiet generation's (another extension's)
  // that ends meanwhile, so only the reply's arrival, a stop or the next story generation
  // closes a Continue that saved nothing yet ('final'); an end ('end') puts the start back
  // and keeps waiting.
  function settleContinue(last = false) {
    const pending = continuing;
    if (!pending) return;
    const {message, swipe, stamps: [send, started]} = pending;
    if (message.swipe_id !== swipe || !send) { continuing = null; return; }
    const after = stamp(message.send_date);
    if (!after || after === pending.sent) {
      if (last) {
        if (after && after === pending.sent && message.gen_started !== pending.started) message.gen_started = pending.started;
        if (last === 'final') continuing = null;
      }
      return;
    }
    const origin = {send_date: send, gen_started: started, after};
    if (!message.extra || typeof message.extra !== 'object') message.extra = {};
    message.extra.radiance_origin = origin;
    const info = Array.isArray(message.swipe_info) ? message.swipe_info[Number.isSafeInteger(swipe) ? swipe : 0] : null;
    if (info && typeof info === 'object') {
      if (!info.extra || typeof info.extra !== 'object') info.extra = {};
      info.extra.radiance_origin = {...origin};
    }
    if (last) continuing = null;
  }
  // Only story generations change the transcript. The Prompt Manager's dry run about a
  // second after every reply, quiet generations from other extensions and impersonation
  // leave it as it is.
  on('GENERATION_STARTED', (type, options, dryRun) => {
    const mode = type || 'normal';
    if (dryRun) return;
    if (options?.quiet_prompt || !['normal', 'continue', 'regenerate', 'swipe'].includes(mode)) { replyStarting(null); return; }
    // Auto-continue and group chats start the next generation as soon as a reply is
    // saved: a Continue still waiting for its end is settled first.
    settleContinue('final');
    if (mode === 'continue') startContinue(); else continuing = null;
    replyStarting(mode);
  });
  on('GENERATION_STOPPED', () => {
    settleContinue(); notifyFrame();
    // A stopped stream saves its text after this event.
    setTimeout(() => settleContinue('final'), 0);
  });
  on('MESSAGE_RECEIVED', (index, type) => {
    // The continued text is saved: its dates are final.
    if (type === 'continue' || type === 'appendFinal') settleContinue('final');
    // A greeting, a line sent by a command or a picture is no story reply yet.
    if (!['first_message', 'command', 'extension'].includes(type)) { keepPlayed(); characterState?.arrived(index); }
    notifyFrame();
  });
  onFirst('GENERATION_ENDED', () => { settleContinue('end'); notifyFrame(); });
  for (const event of ['MESSAGE_SENT', 'MESSAGE_SWIPED', 'MESSAGE_SWIPE_DELETED', 'MESSAGE_EDITED', 'MESSAGE_UPDATED', 'MESSAGE_DELETED']) {
    on(event, notifyFrame);
  }
  hostWindow.addEventListener('pagehide', dispose);
  for (const event of ['CHARACTER_MESSAGE_RENDERED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_DELETED','MORE_MESSAGES_LOADED','OAI_PRESET_CHANGED_AFTER']) on(event,()=>dialogue?.refresh());
  for (const event of ['CHAT_CHANGED','OAI_PRESET_CHANGED_AFTER','MAIN_API_CHANGED']) on(event,()=>summaryRule?.refresh());
  // The World State pop-up follows replies, edits, swipes and the preset in use.
  for (const event of ['MESSAGE_RECEIVED','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','OAI_PRESET_CHANGED_AFTER','GENERATION_ENDED']) on(event,()=>buttons?.refresh?.());
  // The bar under each reply follows the same, and what SillyTavern draws again without saying so.
  for (const event of ['CHAT_CHANGED','CHAT_LOADED','PERSONA_CHANGED','MESSAGE_RECEIVED','CHARACTER_MESSAGE_RENDERED','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','MORE_MESSAGES_LOADED','GENERATION_ENDED','GENERATION_STOPPED']) on(event,()=>characterState?.refresh());
  if (types.APP_READY) on('APP_READY', ready);
  else void ready();
  return {dispose, leave: () => summaryRule?.leave(), get disposed() { return disposed; }};
}

// A page restored from the browser's back-forward cache was put away with the host
// disposed (pagehide); it mounts again.
let pageShowBound = false;
export function activate() {
  if (globalThis[instanceKey] && !globalThis[instanceKey].disposed) return;
  globalThis[instanceKey] = mountHost({hostWindow: window, document, getContext: () => window.SillyTavern.getContext()});
  if (!pageShowBound) {
    pageShowBound = true;
    window.addEventListener('pageshow', event => { if (event.persisted && globalThis[instanceKey]?.disposed) activate(); });
  }
}
export function deactivate() {
  globalThis[instanceKey]?.leave?.();
  globalThis[instanceKey]?.dispose();
  delete globalThis[instanceKey];
}
