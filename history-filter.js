// Keeps our hidden update blocks out of the chat history a story reply reads.
//
// Each reply ends with hidden blocks (<World_Update>, <Seeds_Update>, …) that
// only the workspace reads. Every block's result already reaches the next
// reply as the current state, so the old blocks in the history are only
// weight: they fill the context, and SillyTavern's World Info scan reads them
// too, so a name in an old update (someone off screen) wakes lorebook entries
// for people who are not in the scene.
//
// SillyTavern hands each generate interceptor its own copies of the chat
// messages, after regex scripts and before the World Info scan and the prompt
// are built, so taking the blocks out here does both and leaves the saved
// chat untouched. The message being continued keeps its text, so a Continue
// carries on from what is there.
import { ALL_HIDDEN_TAGS, BLOCK_PLACEMENT, ownTagPlaces, withoutHiddenBlocks } from './ui/reply-blocks.js';

export const INTERCEPTOR_KEY = 'radianceWithinHistoryFilter';
const CLOSER = new RegExp(`</(?:${ALL_HIDDEN_TAGS.join('|')})>`, 'i');

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const safeTag = tag => typeof tag === 'string' && /^[A-Za-z][\w-]{0,60}$/.test(tag);

// Replaces each story reply that holds a hidden block with a copy without it.
// extraTags: the chat's custom blocks, which go the same way. Returns how many messages changed.
export function stripHiddenHistory(chat, type, extraTags = []) {
  if (!Array.isArray(chat)) return 0;
  const known = new Set(ALL_HIDDEN_TAGS.map(tag => tag.toLowerCase()));
  const extra = [...new Set((Array.isArray(extraTags) ? extraTags : []).filter(safeTag))].filter(tag => !known.has(tag.toLowerCase()));
  const closer = extra.length ? new RegExp(`</(?:${[...ALL_HIDDEN_TAGS, ...extra.map(escape)].join('|')})>`, 'i') : CLOSER;
  const keep = type === 'continue' ? chat.length - 1 : -1;
  let changed = 0;
  for (let index = 0; index < chat.length; index++) {
    const message = chat[index];
    if (index === keep || !message || typeof message !== 'object' || message.is_user || typeof message.mes !== 'string' || !closer.test(message.mes)) continue;
    // A comment of the card's own tags (its hidden state) stays; ours and the chat's custom blocks go.
    let mes = withoutHiddenBlocks(message.mes, { tagComments: false });
    if (extra.length) {
      // A panel the card itself draws with the same tag is part of the story and stays.
      for (const place of extra.flatMap(tag => ownTagPlaces(mes, tag)).sort((a, b) => b.start - a.start)) if (place.end <= mes.length) mes = `${mes.slice(0, place.start)}\n${mes.slice(place.end)}`;
      mes = mes.replace(/<!--\s*-->/g, '\n').replace(/<Blocks>\s*<\/Blocks>/g, '\n');
    }
    mes = mes.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (mes === message.mes) continue;
    chat[index] = { ...message, mes };
    changed++;
  }
  return changed;
}

// Registers the interceptor named in manifest.json; the returned function
// removes it. It only acts while Radiance Within is the selected preset:
// `isActive` resolves true then. With another preset the history is left as
// it is, since that preset may want the blocks.
export function attachHistoryFilter(host = globalThis, { isActive = async () => true, extraTags = () => [] } = {}) {
  const intercept = async (chat, _contextSize, _abort, type) => {
    let active = false;
    try { active = await isActive() === true; } catch { active = false; }
    let extra = [];
    try { extra = extraTags() ?? []; } catch { extra = []; }
    if (active) stripHiddenHistory(chat, type, extra);
  };
  host[INTERCEPTOR_KEY] = intercept;
  return () => { if (host[INTERCEPTOR_KEY] === intercept) delete host[INTERCEPTOR_KEY]; };
}

// Another extension that reads the saved chat itself, such as one that writes
// summaries, sends the hidden blocks along. What the Notebook, Planted Seeds,
// NPC Relationships and the character thoughts keep from the player would then stand in a summary as something that is
// known, so those blocks are taken out of its request on the way. Our own story
// prompts explain the blocks and hold no old ones: they are left alone, and so
// are the story prompts of another preset, which may want its own.
const SECRET_NAMES = 'Notebook(?:[_ -]?Update)?|Author[_ -]?Notebook|Seeds[_ -]?Update|Planted[_ -]?Seeds|Relations[_ -]?Update|Current[_ -]?Relations|(?:NPC[_ -]?)?Inner[_ -]?Chatter';
const SECRET_TAG = new RegExp(`<\\s?(\\/?)\\s?(?:${SECRET_NAMES})\\b[^<>]{0,80}>|<!--|-->`, 'gi'), HAS_SECRET = new RegExp(`<\\s?(?:${SECRET_NAMES})\\b`, 'i');
const SECRET_LINE = /^[\s>*•_#\d.)-]*(?:clue|learn(?:ed|t)?\b\s*(?::|T?\d)|truth|hidden from|comes? out|what it changes|T\d|planted|aware|attended|dismissed|S\d|reply \d|(?:kind|what|when|known|changes it|what can change it)\s*:|(?:new|changed|off-?screen|ended|removed|not true|tie|tone|why|how|since|what connects them|what happened|person|(?:dis)?likes|wants|nature)\s*:|[^|\n]{1,90}(?:&|↔|\band\b)[^|\n]{1,90}\|)/i;
export function withoutSecretBlocks(text) {
  if (typeof text !== 'string' || !HAS_SECRET.test(text)) return text;
  const marks = [...text.matchAll(SECRET_TAG)];
  let result = '', last = 0;
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i], next = marks[i + 1];
    if (mark.index < last || mark[0] === '<!--' || mark[0] === '-->' || mark[1]) continue;
    let end = mark.index + mark[0].length;
    // Up to its own end, or the end of the comment it stands in. A reply that was cut off has
    // neither: only the block's own lines go then, never the story that follows.
    if (next && next[1]) end = next.index + next[0].length;
    else if (next?.[0] === '-->') end = next.index;
    else for (const line of text.slice(end, next?.index).split(/(?<=\n)/)) {
      // Thoughts have no line shape of their own, but end at the first empty line.
      if (/chatter/i.test(mark[0]) ? !line.trim() && end > mark.index + mark[0].length + 1 : line.trim() && !SECRET_LINE.test(line)) break;
      end += line.length;
    }
    result += text.slice(last, mark.index) + '\n';
    last = end;
  }
  return last ? (result + text.slice(last)).replace(/<!--\s*-->/g, '\n').replace(/\n{3,}/g, '\n\n') : text;
}
const ourPrompt = text => typeof text === 'string' && (text.includes(BLOCK_PLACEMENT) || /^<Current_Relations>\nLove interests and couples among /m.test(text));
const textsOf = message => typeof message?.content === 'string' ? [message.content] : Array.isArray(message?.content) ? message.content.map(part => part?.text) : [];
export function attachSecretFilter({ getContext, isActive = async () => true }) {
  const { eventSource, eventTypes, event_types } = getContext(), types = eventTypes ?? event_types, listeners = [];
  const on = (key, fn) => { if (types?.[key]) { listeners.push([types[key], fn]); eventSource.on(types[key], fn); } };
  let story = false;
  on('GENERATION_STARTED', (type, options, dryRun) => { if (dryRun !== true && (!type || ['normal', 'swipe', 'regenerate', 'continue'].includes(type)) && !options?.quiet_prompt) story = true; });
  for (const key of ['GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED']) on(key, () => { story = false; });
  const leave = async texts => texts.some(ourPrompt) || (story && await Promise.resolve(isActive()).catch(() => false) !== true);
  on('CHAT_COMPLETION_PROMPT_READY', async data => {
    if (!Array.isArray(data?.chat) || await leave(data.chat.flatMap(textsOf))) return;
    for (const message of data.chat) {
      if (typeof message?.content === 'string') { const text = withoutSecretBlocks(message.content); if (text !== message.content) message.content = text; }
      else if (Array.isArray(message?.content)) for (const part of message.content) if (typeof part?.text === 'string') part.text = withoutSecretBlocks(part.text);
    }
  });
  on('GENERATE_AFTER_COMBINE_PROMPTS', async data => { if (typeof data?.prompt === 'string' && !await leave([data.prompt])) data.prompt = withoutSecretBlocks(data.prompt); });
  return () => { for (const [type, fn] of listeners) (eventSource.removeListener ?? eventSource.off).call(eventSource, type, fn); };
}
