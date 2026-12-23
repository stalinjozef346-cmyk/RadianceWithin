import { buildStoryRequest, readEnvelope } from './story-runtime.js';
import { groupSource } from './story-runtime-witness.js';
import { sha256Hex } from './sha256.js';
import { trackedParts } from './native-world.js';
import { questsTracked } from './ui/quest-tracking.js';

const SLOT = 'radiance-within:requested-hud:v1';
const KINDS = new Set(['world','quest','body']);
const receiptKey = (scope,id) => 'radiance-within:hud-receipt:v1:' + JSON.stringify([scope,id]);
function stamp(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
function origin(message) {
  const swipe = message?.swipe_id ?? 0;
  const info = message?.swipe_info?.[swipe];
  const started = stamp(info?.gen_started ?? message?.gen_started);
  const finished = stamp(info?.gen_finished ?? message?.gen_finished);
  const sent = stamp(message?.send_date);
  return started && finished && sent && Number.isSafeInteger(swipe) && swipe >= 0
    ? JSON.stringify([sent,started,finished,swipe,message.original_avatar??null]) : null;
}
function nonce() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
}

export function createStoryRequests({getContext,currentScope,storage,isReleaseSelected,onUpdate}) {
  const {eventSource, eventTypes, event_types} = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const digests = new WeakMap();
  let refresh;
  let queued = null;
  let active = null;
  let epoch = 0;
  let disposed = false;
  function on(type, listener, first = false) {
    if (!types?.[type]) return;
    listeners.push([types[type],listener]);
    // GENERATION_ENDED is not awaited: run first, so it is read before the next generation starts.
    if (first && typeof eventSource.makeFirst === 'function') eventSource.makeFirst(types[type],listener);
    else eventSource.on(types[type],listener);
  }
  function clearSlot() {
    if (!active?.slot) return;
    active.slot = false;
    getContext().setExtensionPrompt(SLOT,'',-1,0,false,0);
  }
  function stop() {
    clearSlot();
    active = null;
    queued = null;
    epoch++;
  }
  // Ends the request in flight, keeping one queued after it was sent.
  function drop(record) {
    if (active !== record) return;
    clearSlot();
    active = null;
  }
  function current(record) {
    return !disposed && record && active === record && currentScope() === record.scope && getContext().chat === record.chat && !record.signal?.aborted && available(record.kind,record.scope);
  }
  // While World State tracking is on, each reply already reports the scene in
  // its own hidden <World_Update>, so a second, one-turn World_Update in another
  // syntax is not asked for in the same reply. Quest tracking is the same.
  function available(kind,scope) {
    try {
      const values=JSON.parse(storage.getItem(scope))?.values;
      return kind==='world'?!trackedParts(values).world:kind==='quest'?!questsTracked(values):values?.['bodyState.enabled']!==false;
    }catch{return false;}
  }
  function messageDigest(parent) {
    if (typeof parent?.mes !== 'string' || parent.mes.length > 100000) return null;
    const old = digests.get(parent);
    if (old?.text === parent.mes) return old;
    const entry = {text:parent.mes,digest:null};
    digests.set(parent,entry);
    entry.ready = sha256Hex(entry.text).then(digest => {
      entry.digest = digest;
      return digest;
    }).catch(() => null);
    return entry;
  }
  async function eligible() {
    try { return await isReleaseSelected() === true; } catch { return false; }
  }
  async function queue(kind) {
    // A request already sent waits only for its own reply; the next one can be queued.
    if (!KINDS.has(kind) || disposed || (active && !active.sent) || !globalThis.crypto?.getRandomValues
      || typeof getContext().setExtensionPrompt !== 'function'
      || !['GENERATION_STARTED','CHAT_COMPLETION_SETTINGS_READY','MESSAGE_RECEIVED','GENERATION_STOPPED','GENERATION_ENDED'].every(key => types?.[key])) return false;
    const scope = currentScope();
    const chat = getContext().chat;
    const started = epoch;
    if (!scope || !Array.isArray(chat) || !(await eligible()) || disposed || started !== epoch || scope !== currentScope() || chat !== getContext().chat || !available(kind,scope)) return false;
    queued = {scope,chat,kind};
    return true;
  }
  // Impersonate and quiet generations write no story reply, so a request waiting for
  // the next one stays queued through them.
  const asideStart = (type, options) => type === 'quiet' || type === 'impersonate' || !!options?.quiet_prompt;
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    if (asideStart(type, options)) {
      if (active) {
        // A request not sent yet stays out of this generation's prompt (a quick reply's
        // /gen, an expression check): its slot comes back once that prompt has gone out.
        if (!active.sent && active.slot) { clearSlot(); active.held = true; }
      }
      return;
    }
    // A request that was never sent (ST starts the group wrapper before the member it
    // runs; a slash command or a failed connection starts no generation) carries over.
    const carried = active && !active.sent && current(active) ? {scope:active.scope,chat:active.chat,kind:active.kind} : null;
    const wanted = queued ?? carried;
    stop();
    if (!wanted || wanted.scope !== currentScope() || wanted.chat !== getContext().chat) return;
    // Only a reply to your own message answers it; a swipe, Continue or automatic reply
    // leaves it waiting for that.
    if (type !== 'normal' || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) { queued = wanted; return; }
    const record = {...wanted, id:nonce(), signal:options?.signal, slot:false, sent:false};
    active = record;
    if (!(await eligible()) || !current(record)) { if (active === record) stop(); return; }
    record.prompt = buildStoryRequest(record.kind,record.id);
    setSlot(record);
  }
  function setSlot(record) {
    record.slot = true;
    // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
    getContext().setExtensionPrompt(SLOT,record.prompt,1,0,false,0,async () => current(record) && await eligible() && current(record));
  }
  async function outgoing(payload) {
    const record = active;
    if (!current(record) || !Array.isArray(payload?.messages)) return;
    // Another generation's request (a quick reply's /gen, an expression check, Impersonate)
    // is not the story's: the slot held back from it goes back in place.
    const aside = payload.type === 'quiet' || payload.type === 'impersonate';
    if (aside || record.held) {
      if (record.held) { record.held = false; setSlot(record); }
      // A story prompt built while the slot was held back goes without it: the request
      // carries over to the next story reply.
      return;
    }
    // A second story request after the one that carried it voids the assignment.
    const copies = payload.messages.reduce((count,item) => count + (typeof item?.content === 'string'
      ? item.content.split(record.prompt).length-1 : 0),0);
    if (copies !== 1 || record.sent) return stop();
    const last = record.chat.at(-1);
    if (last?.is_user !== true || last.is_system || !stamp(last.send_date)) return stop();
    record.parent = last;
    if(getContext().groupId!=null){
      const ctx=getContext(),avatar=ctx.characters?.[ctx.characterId]?.avatar;
      if(!groupSource(ctx,{original_avatar:avatar},true))return stop();
      record.avatar=avatar;
    }
    record.parentText = last.mes;
    record.index = record.chat.length;
    record.sent = true;
    clearSlot();
    record.parentDigest = await messageDigest(last)?.ready;
    if (active === record && !record.parentDigest) stop();
  }
  async function received(index,type) {
    const record = active;
    if (!current(record) || !record.sent || type !== 'normal' || index !== record.index) return;
    const {chat,streamingProcessor} = getContext();
    const msg = chat[index];
    const previous = chat[index-1];
    try {
      if (previous !== record.parent || previous?.mes !== record.parentText || (msg?.swipe_id ?? 0) !== 0
        || !groupSource(getContext(),msg)||(record.avatar&&record.avatar!==msg?.original_avatar)) return;
      if (streamingProcessor && (streamingProcessor.abortController?.signal?.aborted || streamingProcessor.isStopped || !streamingProcessor.isFinished)) return;
      const envelope = readEnvelope(msg);
      const source = origin(msg);
      if (source && envelope?.id === record.id && envelope.kind === record.kind) {
        const reply = messageDigest(msg);
        if (!(await reply?.ready) || !current(record) || chat[index]!==msg || chat[index-1]!==previous
          || origin(msg)!==source || msg.mes!==reply.text || previous.mes!==record.parentText) return;
        storage.setItem(receiptKey(record.scope,record.id), JSON.stringify([record.kind,source,stamp(previous.send_date),record.parentDigest]));
        onUpdate?.();
      }
    } catch {
      // Without a durable host-scoped receipt this reply stays out of the journal.
    } finally {
      drop(record);
    }
  }
  function ended() {
    // An end is not always the story reply's: a quiet generation (a quick reply's /gen, one
    // running across replies) can end while the story prompt is built. A request whose
    // prompt has not gone out keeps its slot for that prompt, or for the next story reply,
    // which carries it over.
    if (!active?.sent) return;
    // A sent one is settled by its reply (received), or by the next story generation: a
    // reply that is not streamed arrives before its end, a streamed one just after it.
    // Only a stopped or aborted stream ends it here.
    const stream = getContext().streamingProcessor;
    if (stream && (stream.isStopped || stream.abortController?.signal?.aborted)) drop(active);
  }
  function receiptFor(envelope,message,index,chat) {
    const scope = currentScope();
    if (!scope || chat !== getContext().chat || chat[index] !== message || chat[index-1]?.is_user !== true ||!groupSource(getContext(),message)) return false;
    const source = origin(message);
    if (!source) return false;
    try {
      const stored = storage.getItem(receiptKey(scope,envelope.id));
      if (!stored) return false;
      const parent=chat[index-1];
      const entries=[messageDigest(parent),messageDigest(message)];
      for (const entry of entries) {
        if (!entry || entry.digest || entry.refreshScheduled) continue;
        entry.refreshScheduled = true;
        entry.ready.then(digest => {
          if (!digest || disposed || scope !== currentScope() || getContext().chat !== chat) return;
          clearTimeout(refresh);
          refresh = setTimeout(() => { if (!disposed) onUpdate?.(); },0);
        });
      }
      return entries[0]?.digest && entries[1]?.digest && stored === JSON.stringify([envelope.kind,source,stamp(parent.send_date),entries[0].digest]) ? entries[1].digest : false;
    } catch { return false; }
  }
  on('GENERATION_STARTED',start);
  on('CHAT_COMPLETION_SETTINGS_READY',outgoing);
  on('MESSAGE_RECEIVED',received);
  on('GENERATION_ENDED',ended,true);
  // Stop ends the reply in flight; a request it had not sent yet, or one queued for the
  // next reply meanwhile, waits for the next story reply.
  on('GENERATION_STOPPED',() => {
    if (!active) return;
    const record = active;
    drop(record);
    if (!record.sent) queued ??= {scope:record.scope,chat:record.chat,kind:record.kind};
  });
  for (const name of ['CHAT_CHANGED','CHAT_LOADED','CHAT_DELETED','CHAT_RENAMED','GROUP_CHAT_DELETED','PERSONA_CHANGED','MESSAGE_SWIPED','MESSAGE_DELETED','MESSAGE_EDITED']) on(name,stop);
  return {
    queue,receiptFor,
    dispose() {
      disposed = true;
      clearTimeout(refresh);
      stop();
      for (const [name,listener] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource,name,listener);
    },
  };
}
