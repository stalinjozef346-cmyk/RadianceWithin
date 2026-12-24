// A small SillyTavern 1.19 simulator for the story runtime: it drives the real
// mountHost() with the event order and message changes of public/script.js
// (Generate, saveReply, StreamingProcessor, swipe, stopGeneration), streamed and
// not streamed. Line numbers refer to SillyTavern 1.19's public/script.js.
export const NAMES = ['APP_READY_X','CHAT_CHANGED','CHAT_LOADED','CHAT_DELETED','CHAT_RENAMED','GROUP_CHAT_DELETED','PERSONA_CHANGED','GENERATION_STARTED','GENERATION_STOPPED','GENERATION_ENDED','MESSAGE_RECEIVED','MESSAGE_SENT','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','CHARACTER_MESSAGE_RENDERED','MORE_MESSAGES_LOADED','OAI_PRESET_CHANGED_AFTER','CHAT_COMPLETION_SETTINGS_READY','CHAT_COMPLETION_PROMPT_READY','GENERATION_AFTER_COMMANDS'];
export function makeEvents() {
  const map = new Map();
  return {
    on(t, f) { (map.get(t) ?? map.set(t, []).get(t)).push(f); }, makeFirst(t, f) { (map.get(t) ?? map.set(t, []).get(t)).unshift(f); },
    removeListener(t, f) { const l = map.get(t); if (l) l.splice(l.indexOf(f) >>> 0, 1); },
    async emit(t, ...a) { for (const f of [...(map.get(t) ?? [])]) await f(...a); },
  };
}
function el(tag) {
  const node = { tagName: tag.toUpperCase(), children: [], attributes: {}, style: {}, dataset: {}, classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    isConnected: true, open: false, textContent: '', id: '',
    setAttribute(k, v) { this.attributes[k] = v; }, getAttribute(k) { return this.attributes[k] ?? null; }, removeAttribute(k) { delete this.attributes[k]; },
    append(...c) { this.children.push(...c); }, remove() { this.isConnected = false; }, addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }, removeEventListener() {}, listeners: {},
    showModal() { this.open = true; }, close() { this.open = false; }, focus() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  if (tag === 'iframe') node.contentWindow = { JSON, Event: class { constructor(t){ this.type=t; } }, dispatchEvent() { return true; } };
  return node;
}
export function makeHost(ctx) {
  const store = new Map();
  const hostWindow = { localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }, addEventListener() {}, removeEventListener() {}, navigator: {} };
  const settings = el('div'); const frames = [];
  const document = { body: el('body'), head: el('head'), getElementById: id => id === 'extensions_settings' ? settings : null, createElement: tag => { const n = el(tag); if (tag === 'iframe') frames.push(n); return n; } };
  hostWindow.openWorkspace = async () => { settings.children.find(c => c.id === 'radiance-within-entry').listeners.click[0](); await new Promise(r => setTimeout(r, 20)); const f = frames.at(-1); return hostWindow.radianceWorkspaceFor(f.contentWindow); };
  return { hostWindow, document, store };
}
export function makeContext(chat) {
  const eventSource = makeEvents();
  const eventTypes = Object.fromEntries(NAMES.map(n => [n, n.toLowerCase()]));
  const ctx = { chat, chatId: 'chat-1', characterId: 0, characters: [{ avatar: 'mira.png', name: 'Mira' }], name1: 'Ari', name2: 'Mira',
    eventSource, eventTypes, extensionSettings: {}, saveSettingsDebounced() {}, setExtensionPrompt() {}, streamingProcessor: null,
    getPresetManager: () => ({ getSelectedPresetName: () => 'Radiance Within v3.2.1' }) };
  return ctx;
}

import { mountHost } from '../extension/index.js';
export const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));
const clone = v => structuredClone(v);

// page: what stands on SillyTavern's page besides the settings (st-page.mjs).
export async function boot(chat = [], { values = null, page = null } = {}) {
  const ctx = makeContext(chat);
  // ST's EventEmitter (lib/eventemitter.js:130): listeners run in order, each awaited, errors caught and logged.
  const map = new Map(); const errors = [];
  ctx.eventSource = { on(t, f) { (map.get(t) ?? map.set(t, []).get(t)).push(f); }, makeFirst(t, f) { (map.get(t) ?? map.set(t, []).get(t)).unshift(f); }, removeListener(t, f) { const l = map.get(t); if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } },
    async emit(t, ...a) { for (const f of [...(map.get(t) ?? [])]) { try { await f(...a); } catch (e) { errors.push(`${t}: ${e.name}: ${e.message}`); } } } };
  const { hostWindow, document, store } = makeHost(ctx);
  document.body.dataset = {};
  hostWindow.document = document;
  page?.install({ ctx, hostWindow, document });
  const host = mountHost({ hostWindow, document, getContext: () => ctx, identityLoader: async () => () => ({ account: 'acct', persona: 'ari.png' }),
    attachRuntime: async () => () => {}, versionStore: { ensureLoaded: async () => {}, list: () => [], get: () => null } });
  await tick(20);
  const st = new Sim(ctx, hostWindow, document, store, host);
  st.errors = errors;
  return st;
}

export class Sim {
  constructor(ctx, hostWindow, document, store, host) {
    Object.assign(this, { ctx, hostWindow, document, store, host });
    this.clock = Date.parse('2026-03-01T10:00:00Z');
    this.T = ctx.eventTypes;
    this.saved = null;
    this.stopVisible = false;
  }
  get chat() { return this.ctx.chat; }
  emit(name, ...a) { return this.ctx.eventSource.emit(this.T[name], ...a); }
  now() { this.clock += 7000; return new Date(this.clock); }
  stampNow() { return new Date(this.clock).toISOString(); }     // getMessageTimeStamp()
  saveChat() { this.saved = JSON.stringify(this.chat); }          // saveChatConditional (JSON, Dates -> ISO)
  reload() { this.ctx.chat.length = 0; this.ctx.chat.push(...JSON.parse(this.saved)); }
  deactivate() { this.stopVisible = true; this.document.body.dataset.generating = 'true'; }   // 7085
  activate() {                                                                                  // 7075 + 3531
    const p = this.stopVisible ? (this.stopVisible = false, this.emit('GENERATION_ENDED', this.chat.length)) : null;
    delete this.document.body.dataset.generating;
    return p;
  }
  // syncMesToSwipe (6896)
  syncMesToSwipe(m = this.chat.at(-1)) {
    if (typeof m.swipe_id !== 'number' || !Array.isArray(m.swipe_info) || !m.swipe_info[m.swipe_id]) return;
    m.swipes[m.swipe_id] = m.mes;
    Object.assign(m.swipe_info[m.swipe_id], { send_date: m.send_date, gen_started: m.gen_started, gen_finished: m.gen_finished, extra: clone(m.extra) });
  }
  // the tail of saveReply (6787-6805)
  syncSwipeInfo(item) {
    if (item.swipe_info === undefined) item.swipe_info = [];
    if (item.swipe_id !== undefined) { item.swipes[item.swipe_id] = item.mes; item.swipe_info[item.swipe_id] = { send_date: item.send_date, gen_started: item.gen_started, gen_finished: item.gen_finished, extra: clone(item.extra) }; }
    else { item.swipe_id = 0; item.swipes = [item.mes]; item.swipe_info[0] = { send_date: item.send_date, gen_started: item.gen_started, gen_finished: item.gen_finished, extra: clone(item.extra) }; }
  }
  // saveReply (6642). Emits MESSAGE_RECEIVED before the swipe_info sync unless fromStreaming.
  async saveReply(type, getMessage, fromStreaming, started) {
    const last = this.chat.at(-1);
    if (type !== 'append' && type !== 'continue' && type !== 'appendFinal' && this.chat.length && (last.swipe_id === undefined || last.is_user)) type = 'normal';
    if (this.chat.length && (!last.extra || typeof last.extra !== 'object')) last.extra = {};
    const finished = this.now();
    let item;
    if (type === 'swipe') {
      last.swipes.length++;
      if (last.swipe_id === last.swipes.length - 1) Object.assign(last, { mes: getMessage, gen_started: started, gen_finished: finished, send_date: this.stampNow() });
      item = last;
    } else if (type === 'continue') {
      Object.assign(last, { mes: last.mes + getMessage, gen_started: started, gen_finished: finished, send_date: this.stampNow() }); item = last;
    } else if (type === 'appendFinal') {
      Object.assign(last, { mes: getMessage, gen_started: started, gen_finished: finished, send_date: this.stampNow() }); item = last;
    } else {
      item = { extra: {}, name: 'Mira', is_user: false, send_date: this.stampNow(), mes: getMessage.trim(), title: '', gen_started: started, gen_finished: finished };
      this.chat.push(item);
    }
    if (!fromStreaming) { await this.emit('MESSAGE_RECEIVED', this.chat.length - 1, type); await this.emit('CHARACTER_MESSAGE_RENDERED', this.chat.length - 1, type); }
    this.syncSwipeInfo(item);
    return type;
  }
  // Generate (4294) for one character. opts: streaming, text, stop ('mid' | 'early' | false), dry, quiet, impersonate.
  async generate(type, { streaming = true, text = 'More.', stop = false, dry = false, quiet = false, error = false, user = null } = {}) {
    let started = this.now();
    const options = { quiet_prompt: quiet ? 'Summarize' : undefined };
    await this.emit('GENERATION_STARTED', type, options, dry);
    await this.emit('GENERATION_AFTER_COMMANDS', type, options, dry);
    if (dry) return;
    const last = this.chat.at(-1);
    // 4404-4412: regenerate (and normal on an AI last message) removes the last reply
    if (type !== 'quiet' && type !== 'swipe' && type !== 'impersonate' && type !== 'continue' && type !== 'normal' && this.chat.length && !last.is_user) {
      this.chat.length = this.chat.length - 1;
      await this.emit('MESSAGE_DELETED', this.chat.length);
    }
    // 4418-4425: Continue rewrites the generation timer of the last reply
    if (type === 'continue' && this.chat.length) {
      if (last.gen_finished && last.gen_started) { started = new Date(this.clock - (Number(last.gen_finished) - Number(last.gen_started))); last.gen_started = started; }   // NaN after a reload (ISO strings)
    }
    this.deactivate();
    if (user) { this.chat.push({ name: 'Ari', is_user: true, mes: user, send_date: (this.now(), this.stampNow()), extra: {} }); await this.emit('MESSAGE_SENT', this.chat.length - 1); }
    const ctx = this.ctx;
    const continueMag = type === 'continue' ? this.chat.at(-1).mes : '';
    if (error === 'before') {   // request fails before any reply is saved (server error / non-streamed stop)
      if (stop) { ctx.eventSource.emit(this.T.GENERATION_STOPPED); }
      await tick(); await this.activate(); await tick(); return;
    }
    if (!streaming) {
      if (stop) { const p = this.activate(); this.document.body.dataset.generating = 'true'; this.emit('GENERATION_STOPPED'); await p; await tick(); await this.activate(); await tick(); return; }
      const saveType = type === 'continue' ? 'appendFinal' : type;
      const t = await this.saveReply(saveType, type === 'continue' ? continueMag + text : text, false, started);
      this.saveChat();
      await this.activate();
      await tick();
      return t;
    }
    // Streaming (3387 ff.)
    const proc = { type, isStopped: false, isFinished: false, abortController: new AbortController() };
    ctx.streamingProcessor = proc;
    await this.saveReply(type, type === 'continue' ? '' : '...', true, started);   // onStartStreaming
    const id = this.chat.length - 1, m = this.chat[id];
    const progress = (txt) => {                                                   // onProgressStreaming
      m.mes = continueMag + txt; m.gen_started = started; m.gen_finished = this.now(); m.extra ??= {};
      if ((type === 'swipe' || type === 'continue') && Array.isArray(m.swipes)) { m.swipes[m.swipe_id] = m.mes; m.swipe_info[m.swipe_id] = { send_date: m.send_date, gen_started: m.gen_started, gen_finished: m.gen_finished, extra: clone(m.extra) }; }
      if (type !== 'swipe' && m.swipes?.length === 1 && m.swipe_id === 0) { m.swipes[0] = m.mes; m.swipe_info[0] = { send_date: m.send_date, gen_started: m.gen_started, gen_finished: m.gen_finished, extra: clone(m.extra) }; }
    };
    let got = '';
    const half = stop === 'early' ? '' : text.slice(0, Math.ceil(text.length / 2));
    if (half) { got = half; progress(got); }
    if (stop) {                                                                   // stopGeneration (5608)
      proc.abortController.abort(); proc.isFinished = true;
      const p = this.activate(); this.document.body.dataset.generating = 'true';  // hideStopButton emits ENDED
      this.emit('GENERATION_STOPPED');
      await p;
    } else { got = text; progress(got); proc.isFinished = true; }
    // onFinishStreaming -> finalizeIntermediaryMessage (3749)
    progress(got); this.syncMesToSwipe(m);
    await this.activate();
    await this.emit('MESSAGE_RECEIVED', id, type);
    await this.emit('CHARACTER_MESSAGE_RENDERED', id, type);
    this.saveChat();
    ctx.streamingProcessor = null;
    await tick();
    return type;
  }
  // swipe right onto a new swipe (10340 syncMesToSwipe, 10395 overswipe, clearMessageData, animateSwipe -> MESSAGE_SWIPED -> Generate('swipe'))
  async swipeNew(opts = {}) {
    const m = this.chat.at(-1);
    this.syncMesToSwipe(m);
    m.swipe_id = m.swipes.length;
    for (const k of ['memory','display_text','media','inline_image','files','fileLength','generationType','negative','title','append_title']) delete m.extra?.[k];
    delete m.gen_started; delete m.gen_finished;
    await this.emit('MESSAGE_SWIPED', this.chat.length - 1);
    return this.generate('swipe', opts);
  }
  // swipe to an existing swipe (loadFromSwipeId -> syncSwipeToMes)
  async swipeTo(n) {
    const m = this.chat.at(-1);
    this.syncMesToSwipe(m);
    m.swipe_id = n;
    delete m.gen_started; delete m.gen_finished;
    const info = m.swipe_info[n];
    Object.assign(m, { mes: m.swipes[n], send_date: info.send_date, gen_started: info.gen_started, gen_finished: info.gen_finished, extra: clone(info.extra) ?? {} });
    await this.emit('MESSAGE_SWIPED', this.chat.length - 1);
  }
  async userSays(mes) {
    this.chat.push({ name: 'Ari', is_user: true, mes, send_date: (this.now(), this.stampNow()), extra: {} });
    await this.emit('MESSAGE_SENT', this.chat.length - 1);
  }
  async bridge() { return this.hostWindow.openWorkspace(); }
}
