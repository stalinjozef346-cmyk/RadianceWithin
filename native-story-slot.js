// The hidden instruction a system adds to each story reply, in a prompt slot of its own.
// It is placed when a story reply starts and used up by that reply's own request; a stop
// or another chat takes it away.
// SillyTavern runs other generations inside a send (a quick reply's /gen, a summary, an
// expression check) and does not wait for the end of one, so two events that look like
// the story reply's are not taken for it:
// - The request of a quiet generation or Impersonate. The instructions leave their slots
//   when one of those starts and are back once its request has gone out.
// - The end of a generation. It can be the reply before this one's, or that of a quiet
//   generation which ends while the story prompt is built.
// Instructions whose reply was never sent (a slash command, no connection) stay until the
// next story reply replaces them, and are held out of every other generation.
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];
const isAside = type => type === 'quiet' || type === 'impersonate';
// All systems share one set of listeners: SillyTavern takes turns between listeners, and a
// reply can start before the last of sixteen has heard of the stop before it.
const hubs = new WeakMap();

function hubOf(eventSource, types) {
  if (hubs.has(eventSource)) return hubs.get(eventSource);
  const slots = new Set(), listeners = [];
  // run: the story reply being prepared. aside: a quiet generation or Impersonate has
  // started and not sent its request yet.
  let run = 0, aside = false;
  const on = (key, fn, first = false) => {
    if (!types?.[key]) return;
    listeners.push([types[key], fn]);
    if (first && typeof eventSource.makeFirst === 'function') eventSource.makeFirst(types[key], fn); else eventSource.on(types[key], fn);
  };
  function clear() {
    run++;
    aside = false;
    for (const slot of slots) slot.clear();
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    const kind = type || 'normal';
    if (isAside(kind) || options?.quiet_prompt || options?.quietToLoud) { aside = true; for (const slot of slots) slot.lift(); return; }
    clear();
    // A group's automatic turns are story replies like any other.
    if (!STORY_TYPES.includes(kind) || options?.signal?.aborted) return;
    const mine = run;
    for (const slot of [...slots]) {
      await slot.prepare(kind, options?.signal, () => run === mine);
      if (run !== mine) return;
      if (!aside) slot.place();
    }
  }
  function sent(data) {
    if (!isAside(data?.type)) { clear(); return; }
    aside = false;
    for (const slot of slots) slot.place();
  }
  const reset = () => clear();
  on('GENERATION_STARTED', start);
  on('CHAT_COMPLETION_SETTINGS_READY', sent);
  // First, because SillyTavern does not wait for it.
  on('GENERATION_STOPPED', reset, true);
  for (const type of ['CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, reset);
  const hub = {
    add: slot => slots.add(slot),
    remove(slot) {
      slots.delete(slot);
      if (slots.size) return;
      hubs.delete(eventSource);
      for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn);
    },
  };
  hubs.set(eventSource, hub);
  return hub;
}

// name: the prompt slot. isOn(scope, kind, text): whether the system still wants it there.
// write(scope, kind): the instruction for this reply, or nothing.
export function attachStorySlot({ getContext, currentScope, isReleaseSelected, name, isOn, write }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const hub = hubOf(eventSource, eventTypes ?? event_types);
  // entry: the instruction of the reply being made. placed: it is in its slot now.
  let entry = null, placed = false, disposed = false;
  const slot = {
    lift() { if (placed) { placed = false; getContext().setExtensionPrompt(name, '', -1, 0, false, 0); } },
    place() {
      if (!entry || placed) return;
      placed = true;
      // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
      getContext().setExtensionPrompt(name, entry.text, 1, 0, false, 0, entry.filter);
    },
    clear() { entry = null; slot.lift(); },
    // still(): this is still the reply being made.
    async prepare(kind, signal, still) {
      try {
        const scope = currentScope(), chat = getContext().chat;
        const current = text => !disposed && still() && getContext().chat === chat && !signal?.aborted && isOn(scope, kind, text);
        if (!current() || await isReleaseSelected() !== true || !current()) return;
        const text = write(scope, kind);
        if (!text || !current(text)) return;
        const made = { scope, kind, text, filter: async () => entry === made && current(text) && await isReleaseSelected() === true && entry === made && current(text) };
        entry = made;
      } catch { /* A system that cannot say what it needs asks for nothing. */ }
    },
  };
  hub.add(slot);
  return {
    // A changed setting takes effect with the next reply.
    refresh() { if (entry && !isOn(entry.scope, entry.kind, entry.text)) slot.clear(); },
    dispose() { if (disposed) return; disposed = true; slot.clear(); hub.remove(slot); },
  };
}
