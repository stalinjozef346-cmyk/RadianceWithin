// The writing check in a chat. It reads the chat's recent story replies on
// its own, locally, whenever a story reply starts and whenever the workspace
// asks: nothing is sent anywhere, no model is called and no reply is ever
// changed. While its reminder is on, a roleplay reply whose recent replies
// show habits the preset's Writing Style already covers receives a short,
// quiet note that points back to those rules (see writing-check-model.js).
import { isOocText, isStoryText, scanWriting, writingNote, writingWindow } from './ui/writing-check-model.js';
import { readProse, withoutComments } from './ui/story-prose.js';
import { withoutNotebookTail } from './ui/notebook-model.js';
import { ALL_HIDDEN_TAGS, isStoryReply, ownTagPlaces, withoutHiddenBlocks } from './ui/reply-blocks.js';
import { customBlockTags } from './ui/reply-panels.js';
import { presetProse } from './story-runtime.js';

const SLOT = 'radiance-within:writing-check';
const STORY_TYPES = ['normal', 'swipe', 'regenerate', 'continue'];
const MAX_REPLY = 100000;

const HIDDEN = new RegExp(`<(${ALL_HIDDEN_TAGS.join('|')})(?:\\s[^<>]*)?>`, 'gi');
// Hidden blocks that stand outside a comment. A reply cut off inside one ends where it begins.
function withoutBareBlocks(text) {
  let result = '', at = 0;
  const lower = text.toLowerCase();
  for (const match of text.matchAll(HIDDEN)) {
    if (match.index < at) continue;
    const close = `</${match[1].toLowerCase()}>`, end = lower.indexOf(close, match.index);
    result += `${text.slice(at, match.index)}\n`;
    if (end < 0) return result;
    at = end + close.length;
  }
  return result + text.slice(at);
}
// The story text of one reply: no reader HUD, hidden blocks, notebook tail,
// dice block, relationship notices or dialogue color wrappers.
export function storyText(mes, tags = []) {
  let raw = withoutHiddenBlocks(withoutNotebookTail(mes).split(/<Blocks(?:\s|>)/i, 1)[0]);
  raw = withoutBareBlocks(withoutComments(raw));
  // A custom block written outside its hidden comment is still no prose.
  for (const tag of tags) for (const place of ownTagPlaces(raw, tag).reverse()) raw = `${raw.slice(0, place.start)}\n${raw.slice(place.end)}`;
  return presetProse(raw) ?? raw.replace(/<\/?font\b[^>]*>/gi, '');
}
// Replies and messages hidden from the AI, as a summary extension does with older ones, still count.
const storied = message => typeof message?.mes === 'string' && !message.extra?.isSmallSys && (isStoryReply(message) || fromPlayer(message));
const fromPlayer = message => message?.is_user === true && !message.extra?.type;

// The latest story replies, oldest first, each with the player's message it answered.
export function createWritingReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1, window = 10, tags = [] } = {}) {
    const replies = [], known = tags.join(' ');
    if (!Array.isArray(chat)) return replies;
    for (let index = chat.length - 1; index >= 0 && replies.length < window; index--) {
      const message = chat[index];
      if (index === skip || !storied(message) || message.is_user !== false || message.mes.length > MAX_REPLY) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id || cached.known !== known) {
        cached = { text: message.mes, swipe: message.swipe_id, known, story: storyText(message.mes, tags) };
        cache.set(message, cached);
      }
      // In a group, several replies answer the same message.
      let user = '';
      for (let back = index - 1; back >= 0; back--) {
        const earlier = chat[back];
        if (storied(earlier) && earlier.is_user === true) { user = earlier.mes.slice(0, 20000); break; }
      }
      // A reply to an out-of-character message is assistant mode, not story.
      if (isOocText(user)) continue;
      replies.unshift({ index, text: cached.story, user });
    }
    return replies;
  };
}

// The player, the character and a group's members: names are never counted as a habit.
function chatNames(ctx) {
  const all = Array.isArray(ctx.characters) ? ctx.characters : [];
  const group = ctx.groupId != null && Array.isArray(ctx.groups) ? ctx.groups.find(item => item?.id === ctx.groupId) : null;
  const members = group && Array.isArray(group.members) ? all.filter(card => group.members.includes(card?.avatar)) : [all[ctx.characterId]];
  return [ctx.name1, ctx.name2, ...members.map(card => card?.name)].filter(name => typeof name === 'string' && name.trim()).map(name => name.trim().slice(0, 80));
}

const holdsProse = text => { const { narration, dialogue } = readProse(text); return narration.length + dialogue.length > 0; };
export const writingOn = values => !!values && typeof values === 'object' && values['writing.enabled'] !== false;
export const writingNoteOn = values => writingOn(values) && values['writing.note'] !== false;

export function attachWriting({ getContext, currentScope, storage, isReleaseSelected }) {
  const { eventSource, eventTypes, event_types } = getContext();
  const types = eventTypes ?? event_types;
  const listeners = [];
  const read = createWritingReader();
  let epoch = 0, slot = false, owner = null, disposed = false;
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  function findings(v, chat, skip, window = writingWindow(v?.['writing.window'])) {
    const ignore = Array.isArray(v?.['writing.ignore']) ? v['writing.ignore'] : [];
    return scanWriting(read(chat, { skip, window, tags: customBlockTags(v) }), { names: chatNames(getContext()), ignore });
  }
  function clear() {
    epoch++;
    owner = null;
    if (slot) { slot = false; getContext().setExtensionPrompt(SLOT, '', -1, 0, false, 0); }
  }
  // The note this reply should see. A swipe or regeneration replaces the
  // last reply, so that reply is not read; nor is anything when the player's
  // message is out of character.
  function noteFor(scope, type) {
    const v = values(scope);
    if (!writingNoteOn(v)) return '';
    const chat = getContext().chat;
    if (!Array.isArray(chat)) return '';
    const last = chat.length - 1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat[last]?.is_user === false ? last : -1;
    // The player's latest message, also when group members answered it first.
    for (let index = (skip >= 0 ? skip : chat.length) - 1; index >= 0; index--) {
      const message = chat[index];
      if (storied(message) && message.is_user === true) { if (isOocText(message.mes)) return ''; break; }
    }
    return writingNote(findings(v, chat, skip));
  }
  async function start(type, options, dryRun) {
    if (dryRun !== false) return;
    clear();
    const kind = type || 'normal';
    if (!STORY_TYPES.includes(kind) || options?.automatic_trigger || options?.quiet_prompt || options?.quietToLoud || options?.signal?.aborted) return;
    const scope = currentScope(), chat = getContext().chat, version = epoch;
    const current = () => !disposed && version === epoch && getContext().chat === chat && writingNoteOn(values(scope)) && !options?.signal?.aborted;
    if (!current()) return;
    try {
      if (await isReleaseSelected() !== true || !current()) return;
      const note = noteFor(scope, kind);
      if (!note || !current()) return;
      owner = scope; slot = true;
      // ST 1.19 IN_CHAT, depth zero, system role. Excluded from World Info scanning.
      getContext().setExtensionPrompt(SLOT, note, 1, 0, false, 0, async () => current() && await isReleaseSelected() === true && current());
    } catch { if (version === epoch) clear(); }
  }
  on('GENERATION_STARTED', start);
  for (const type of ['CHAT_COMPLETION_SETTINGS_READY', 'GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED', 'CHAT_LOADED', 'CHAT_DELETED', 'GROUP_CHAT_DELETED', 'CHAT_RENAMED', 'PERSONA_CHANGED']) on(type, clear);
  return {
    // What the check finds in the active transcript now, for the workspace page.
    // asked: the number of replies chosen on the page, also before it is saved.
    read(asked) {
      const v = values(currentScope()), chat = getContext().chat;
      const window = writingWindow(asked ?? v?.['writing.window']);
      if (!writingOn(v) || !Array.isArray(chat)) return { on: writingOn(v), findings: [], scanned: 0, window, latest: Array.isArray(chat) ? chat.length : 0 };
      const replies = read(chat, { window, tags: customBlockTags(v) });
      return { on: true, findings: findings(v, chat, -1, window), scanned: replies.filter(reply => isStoryText(reply.text) && holdsProse(reply.text)).length, window, latest: chat.length, note: writingNoteOn(v) };
    },
    refresh() { if (slot && !writingNoteOn(values(owner))) clear(); },
    dispose() { disposed = true; clear(); for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); },
  };
}
