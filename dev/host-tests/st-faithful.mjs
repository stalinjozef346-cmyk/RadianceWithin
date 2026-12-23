// Boots the real mountHost with ST 1.19 core listeners registered first (reasoning.js:1621 on ENDED,
// tts/index.js:1578-1579 on STARTED/ENDED, macros on STARTED), plus `extraEnded` listeners standing for
// other extensions loaded before Radiance. Emits GENERATION_ENDED without awaiting it, as hideStopButton
// (script.js:3536) does inside unblockGeneration.
import { makeContext, makeHost, Sim, tick } from './st-sim.mjs';
import { mountHost } from '../extension/index.js';
export async function boot2(chat, { extraEnded = 0, extraStarted = 0, slowEnded = false } = {}) {
  const ctx = makeContext(chat);
  const map = new Map(); const errors = [];
  ctx.eventSource = { on(t, f) { (map.get(t) ?? map.set(t, []).get(t)).push(f); }, makeFirst(t, f) { (map.get(t) ?? map.set(t, []).get(t)).unshift(f); }, removeListener(t, f) { const l = map.get(t); if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } },
    async emit(t, ...a) { for (const f of [...(map.get(t) ?? [])]) { try { await f(...a); } catch (e) { errors.push(`${t}: ${e.name}: ${e.message}`); } } } };
  const T = ctx.eventTypes;
  ctx.eventSource.on(T.GENERATION_STARTED, (type, _p, dry) => { if (dry) return; });            // macros.js:728
  ctx.eventSource.on(T.GENERATION_ENDED, () => {});                                               // reasoning.js:1621
  ctx.eventSource.on(T.GENERATION_STARTED, async (type, _a, dry) => { if (dry || ['quiet','impersonate'].includes(type)) return; }); // tts onGenerationStarted
  ctx.eventSource.on(T.GENERATION_ENDED, async () => {});                                         // tts onGenerationEnded
  for (let i = 0; i < extraEnded; i++) ctx.eventSource.on(T.GENERATION_ENDED, () => {});
  if (slowEnded) ctx.eventSource.on(T.GENERATION_ENDED, async () => { await new Promise(r => setTimeout(r, 0)); });   // an extension that awaits I/O on ENDED
  for (let i = 0; i < extraStarted; i++) ctx.eventSource.on(T.GENERATION_STARTED, () => {});
  const { hostWindow, document, store } = makeHost(ctx);
  document.body.dataset = {}; hostWindow.document = document;
  const host = mountHost({ hostWindow, document, getContext: () => ctx, identityLoader: async () => () => ({ account: 'acct', persona: 'ari.png' }),
    attachRuntime: async () => () => {}, versionStore: { ensureLoaded: async () => {}, list: () => [], get: () => null } });
  await tick(20);
  const st = new Sim(ctx, hostWindow, document, store, host); st.errors = errors;
  return st;
}
// unblockGeneration (script.js:5693): activateSendButtons -> hideStopButton emits ENDED, not awaited.
export function unblock(st) { if (st.stopVisible) { st.stopVisible = false; st.emit('GENERATION_ENDED', st.chat.length); } delete st.document.body.dataset.generating; }
// Generate (script.js:4290-4429), non-streamed, onSuccess (5460-5580). onStarted: called right after
// GENERATION_STARTED. Returns once onSuccess has returned (ENDED still in flight).
export async function generateNS(st, type, text, { beforeSave = null } = {}) {
  let started = st.now();
  await (async () => {})();                                   // await unshallowCharacter(this_chid)
  await st.emit('GENERATION_STARTED', type, {}, false);
  await st.emit('GENERATION_AFTER_COMMANDS', type, {}, false);
  const last = st.chat.at(-1);
  if (type === 'continue' && last.gen_finished && last.gen_started) { started = new Date(st.clock - (Number(last.gen_finished) - Number(last.gen_started))); last.gen_started = started; }
  st.deactivate();
  await tick(5);                                               // the request
  if (beforeSave) await beforeSave();
  const cont = type === 'continue' ? last.mes : '';
  await st.saveReply(type === 'continue' ? 'appendFinal' : type, cont + text, false, started);
  await tick(1); st.saveChat();                                // await saveChatConditional()
  unblock(st);
}
