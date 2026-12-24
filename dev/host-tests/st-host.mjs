// A small SillyTavern stand-in that runs the real mountHost (index.js): ST's event
// emitter semantics, a chat context, local storage with an optional quota, and DOM stubs.
import { mountHost } from '../extension/index.js';

export const EVENT_TYPES = {
  APP_READY: 'app_ready', MESSAGE_SENT: 'message_sent', MESSAGE_RECEIVED: 'message_received', MESSAGE_EDITED: 'message_edited',
  MESSAGE_DELETED: 'message_deleted', MESSAGE_UPDATED: 'message_updated', MESSAGE_SWIPED: 'message_swiped', MESSAGE_SWIPE_DELETED: 'message_swipe_deleted',
  MORE_MESSAGES_LOADED: 'more_messages_loaded', CHAT_CHANGED: 'chat_id_changed', CHAT_LOADED: 'chatLoaded', GENERATION_STARTED: 'generation_started',
  GENERATION_STOPPED: 'generation_stopped', GENERATION_ENDED: 'generation_ended', OAI_PRESET_CHANGED_AFTER: 'oai_preset_changed_after',
  CHARACTER_MESSAGE_RENDERED: 'character_message_rendered', CHAT_DELETED: 'chat_deleted', CHAT_CREATED: 'chat_created', CHAT_RENAMED: 'chat_renamed',
  GROUP_CHAT_DELETED: 'group_chat_deleted', GROUP_CHAT_CREATED: 'group_chat_created', CHARACTER_DELETED: 'characterDeleted',
  CHARACTER_RENAMED: 'character_renamed', PERSONA_CHANGED: 'persona_changed', CHAT_COMPLETION_SETTINGS_READY: 'chat_completion_settings_ready',
  CHAT_COMPLETION_PROMPT_READY: 'chat_completion_prompt_ready', WORLD_INFO_ACTIVATED: 'world_info_activated',
};

// Same semantics as SillyTavern public/lib/eventemitter.js (sequential awaited emit, APP_READY auto-fire).
export function emitter() {
  const events = new Map(), last = new Map(), auto = new Set([EVENT_TYPES.APP_READY]);
  return {
    events,
    on(event, listener) { if (!events.has(event)) events.set(event, []); events.get(event).push(listener); if (auto.has(event) && last.has(event)) listener(...last.get(event)); },
    removeListener(event, listener) { const list = events.get(event); if (!list) return; const i = list.indexOf(listener); if (i > -1) list.splice(i, 1); },
    async emit(event, ...args) { for (const l of [...(events.get(event) ?? [])]) { await l(...args); } if (auto.has(event)) last.set(event, args); },
    count() { let n = 0; for (const list of events.values()) n += list.length; return n; },
  };
}

export function memoryStorage(initial = new Map(), { quota = Infinity } = {}) {
  const data = initial;
  const used = () => [...data].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem(key, value) {
      value = String(value);
      const next = used() - (data.has(key) ? key.length + data.get(key).length : 0) + key.length + value.length;
      if (next > quota) { const e = new Error(`Failed to execute 'setItem' on 'Storage': Setting the value of '${key.slice(0, 40)}…' exceeded the quota.`); e.name = 'QuotaExceededError'; throw e; }
      data.set(key, value);
    },
    removeItem: key => data.delete(key),
    get length() { return data.size; },
    key: i => [...data.keys()][i] ?? null,
  };
}

function frameWindow() {
  const listeners = new Map();
  class Event { constructor(type, init = {}) { this.type = type; this.cancelable = !!init.cancelable; this.defaultPrevented = false; } preventDefault() { if (this.cancelable) this.defaultPrevented = true; } }
  return {
    Event, JSON,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    dispatchEvent(event) { for (const fn of listeners.get(event.type) ?? []) fn(event); return !event.defaultPrevented; },
    listeners,
  };
}

export function fakeDocument() {
  const frames = [];
  const make = tag => {
    const node = {
      tagName: tag.toUpperCase(), children: [], parent: null, attributes: {}, listeners: {}, dataset: {}, style: {}, textContent: '', className: '', id: '', open: false,
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      toggleAttribute() {},
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
      removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] ?? []).filter(x => x !== fn); },
      append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } },
      appendChild(n) { this.append(n); return n; },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; },
      get isConnected() { let n = this; while (n) { if (n === doc.body) return true; n = n.parent; } return false; },
      showModal() { this.open = true; }, close() { this.open = false; }, focus() {},
      querySelector() { return null; }, querySelectorAll() { return []; },
      click() { for (const fn of this.listeners.click ?? []) fn({ target: this }); },
    };
    if (node.tagName === 'IFRAME') { node.contentWindow = frameWindow(); frames.push(node); }
    return node;
  };
  const settings = make('div');
  const doc = {
    body: null, frames,
    createElement: make,
    getElementById: id => (id === 'extensions_settings2' ? settings : null),
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    settings,
  };
  doc.body = make('body');
  doc.body.append(settings);
  return doc;
}

export async function mount({ storage = memoryStorage(), locks = null, persona = 'user.png', characters, groups = [], account = 'default-user', extensionSettings = {}, server = {}, attachRuntime = async () => () => {},
  versionStore = { ensureLoaded: async () => {}, state: () => ({}), get: () => null } } = {}) {
  const eventSource = emitter();
  const st = {
    characters: characters ?? [{ avatar: 'Alice.png', name: 'Alice', chat: 'Alice - 2026-12-01@10h00m00s' }],
    characterId: 0, groupId: null, groups, chat: [{ is_user: false, mes: 'Hello.', name: 'Alice', send_date: 1 }], name1: 'User', name2: 'Alice',
    extensionSettings, chatMetadata: {}, persona,
  };
  const getContext = () => ({
    ...st,
    chatId: st.groupId ? st.groups.find(x => x.id == st.groupId)?.chat_id : st.characters[st.characterId]?.chat,
    eventSource, eventTypes: EVENT_TYPES, event_types: EVENT_TYPES,
    getRequestHeaders: () => ({ 'Content-Type': 'application/json', 'X-CSRF-Token': 'token' }),
    setExtensionPrompt: (...args) => st.onPrompt?.(...args), saveSettingsDebounced() {}, saveMetadata: async () => {},
    getPresetManager: () => ({ getSelectedPresetName: () => 'Other preset', getAllPresets: () => [] }),
    registerMacro() {}, unregisterMacro() {},
  });
  const document = fakeDocument();
  const winListeners = new Map(), requests = [];
  const hostWindow = {
    localStorage: storage,
    navigator: locks ? { locks } : {},
    addEventListener(type, fn) { (winListeners.get(type) ?? winListeners.set(type, []).get(type)).push(fn); },
    removeEventListener(type, fn) { winListeners.set(type, (winListeners.get(type) ?? []).filter(x => x !== fn)); },
    setTimeout, clearTimeout, setInterval, clearInterval,
    // SillyTavern's server for group chat files (src/endpoints/chats.js): `files` are the ones it still has.
    async fetch(url, options) {
      requests.push([url, JSON.parse(options.body), options.headers]);
      if (server.down) throw new TypeError('Failed to fetch');
      if (url !== '/api/chats/group/info') return { ok: false, status: 404, json: async () => ({}) };
      if (server.status) return { ok: false, status: server.status, json: async () => { throw new SyntaxError('Unexpected token'); } };
      const { id } = JSON.parse(options.body);
      const info = server.files?.includes(id) ? { match: false, file_id: id, file_name: `${id}.jsonl`, file_size: '1 KB', chat_items: 2, mes: 'Hello.' } : { match: false };
      return { ok: true, status: 200, json: async () => info };
    },
  };
  const host = mountHost({
    hostWindow, document, getContext,
    identityLoader: async () => () => ({ account, persona: st.persona }),
    attachRuntime,
    versionStore,
  });
  await eventSource.emit(EVENT_TYPES.APP_READY);
  await new Promise(r => setTimeout(r, 0));
  const entry = document.settings.children.find(c => c.id === 'radiance-within-entry');
  async function open() {
    entry.click();
    for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0));
    const frame = document.frames.at(-1);
    const dialog = document.body.children.find(c => c.id === 'radiance-within-dialog');
    const bridge = frame && frame.isConnected ? hostWindow.radianceWorkspaceFor(frame.contentWindow) : null;
    return { frame, dialog, bridge, status: dialog?.children?.[0]?.children?.[0]?.textContent };
  }
  function close() { const dialog = document.body.children.find(c => c.id === 'radiance-within-dialog'); const btn = dialog?.children?.[0]?.children?.[1]; btn?.click(); }
  return { host, st, getContext, eventSource, document, hostWindow, storage, open, close, winListeners, requests, server };
}
