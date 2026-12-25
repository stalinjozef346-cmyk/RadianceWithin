import { BLOCK_PLACEMENT, isStoryReply, locateHiddenBlocks, withoutHiddenBlocks } from './ui/reply-blocks.js';
import { findSpeaker, foldSpeaker, freeColors, paletteRows, SPEAKER_LIMITS, speakerColors, tellingWords } from './ui/speaker-colors.js';
import { namedIn } from './ui/story-names.js';
import { attachStorySlot } from './native-story-slot.js';
// A multi-speaker roleplay cannot be attributed by the author of a chat turn.
// Restrict automatic display corrections to one bare quoted utterance sent by
// an identified card. Narration, markup, scene panels and mixed voices defer.
export function soleSpeech(text) {
  if (typeof text !== 'string' || text.length > 2500) return null;
  const match = /^(?:"([^"<>\r\n]+)"|“([^“”<>\r\n]+)”)$/u.exec(text.trim());
  return match ? (match[1] ?? match[2]) : null;
}
export function cardSpeaker(ctx, message) {
  if (!isStoryReply(message) || message.extra?.type === 'narrator') return null;
  const avatar = message.original_avatar ?? (ctx.groupId == null ? ctx.characters?.[ctx.characterId]?.avatar : null);
  if (typeof avatar !== 'string' || !avatar.trim() || avatar.length > 512) return null;
  const matches = (ctx.characters ?? []).filter(card => card?.avatar === avatar);
  if (matches.length !== 1) return null;
  return {avatar, name: String(matches[0].name ?? '').slice(0,100)};
}
export function attachDialogue({getContext, currentScope, document, storage, enabledForContext}) {
  const painted = new Set();
  let report = [], reportScope = null;
  function clear() {
    for (const el of painted) {
      el.classList.remove('radiance-card-dialogue');
      el.style.removeProperty('--radiance-card-color');
    }
    painted.clear(); report = []; reportScope = null;
  }
  function refresh() {
    clear();
    const scope = currentScope();
    if (!scope || !enabledForContext()) return;
    let v;
    try { v = JSON.parse(storage.getItem(scope))?.values; } catch { return; }
    if (v?.['addons.color'] !== true || !Array.isArray(v['dialogueColors.assignments'])) return;
    const ctx = getContext();
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
      const index = Number(node.getAttribute('mesid'));
      if (!Number.isSafeInteger(index) || index < 0) continue;
      const msg = ctx.chat?.[index], speaker = cardSpeaker(ctx, msg), speech = soleSpeech(msg?.mes);
      if (!speaker || !speech) continue;
      const assignments = v['dialogueColors.assignments'].filter(row => row.sourceAvatar === speaker.avatar);
      if (assignments.length !== 1 || !/^#[\da-f]{6}$/i.test(assignments[0].color)) continue;
      const q = node.querySelectorAll('.mes_text q');
      if (q.length !== 1 || soleSpeech(q[0].textContent) !== speech) continue;
      const el = q[0], color = assignments[0].color.toUpperCase();
      const observed = document.defaultView?.getComputedStyle?.(el)?.color;
      const triplet = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(observed || '');
      const before = triplet ? '#' + triplet.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('').toUpperCase() : null;
      el.style.setProperty('--radiance-card-color',color);
      el.classList.add('radiance-card-dialogue');
      painted.add(el);
      report.push({assignment:assignments[0].id, index, color, before});
    }
    reportScope = scope;
  }
  return {refresh, dispose:clear,
    inspect() { return reportScope === currentScope() ? report.map(row=>({...row})) : []; },
    currentSpeaker() {
      const ctx = getContext();
      if (!currentScope()) return null;
      if (ctx.groupId == null) return cardSpeaker(ctx,{is_user:false});
      return cardSpeaker(ctx,ctx.chat?.at(-1));
    },
  };
}

// The character palette for story replies. While Dialogue Colors is on, each
// story reply is told the speakers' colors: the ones you chose on the
// Dialogue Colors page, then the ones the story chose itself. When the story
// colors someone new, it reports the color in a hidden <Colors_Update> block,
// so that speaker keeps it for the rest of the chat. Nothing is written back:
// the colors the story chose are read from the active transcript, so a swipe,
// edit or deleted reply changes them with it.
export { paletteRows };
const PALETTE_SLOT = 'radiance-within:dialogue-colors';
const oneLine = (value, size) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
// "Emilia = #C8B5F1", "Emilia: `#c8b5f1`", "1. Emilia -> <font color="#C8B5F1">", "Guard #1 (#AA0000)",
// "Emilia: lavender (#C8B5F1)", several of them on one line, and "<font color="#C8B5F1">Emilia</font>".
const HEX = /#[\da-f]{6}(?![\da-f])/gi, LEAD = /^(?:[\s>*•·|,;.)\]}{"'`-]+|\d{1,3}[.)]\s+)+/, MARKS = /^[\s"“'`[*_]+|[\s"”'`\]*_]+$/g;
const EXAMPLE = /^(?:\[?name\]?|speaker|character|(?:new |unknown )?speaker|unknown|none|nobody)$/i;
function colorPicks(line) {
  const text = line.slice(0, 4000), picks = [];
  let from = 0;
  for (const hex of text.matchAll(HEX)) {
    const before = text.slice(from, hex.index).slice(-300).replace(/<font\s+color\s*=\s*["']?$/i, '').replace(/[\s"'`“*_]+$/, ''), after = text.slice(hex.index + hex[0].length, hex.index + 200);
    from = hex.index + hex[0].length;
    const sign = /\s*(?:->|=>|[=:：＝→⇒(（|]|(?<=\s)[-–—])$/.exec(before);
    // What stands between two colors but names nobody, such as "(lavender)", is about the one before.
    let name = (sign ? before.slice(0, sign.index) : before).replace(/^\s*(?:\([^()]*\)|<\/font>)/i, '').replace(LEAD, '');
    if (!sign && !(name && name.split(/\s+/).length <= 3 && /^\p{Lu}|^\p{Lo}/u.test(name)) && !/[=:：]/.test(name)) name = '';
    // "Emilia: lavender (#…)" tells what the color is called.
    if (!sign || /[(（]$/.test(sign[0])) name = name.replace(/\s*[=:：][^=:：]*$/, '');
    name = name.replace(/^(?:name|(?:new )?speaker|character)\s*[=:：]\s*/i, '').replace(/\s*[|,;=:：]?\s*(?:colou?r|hex)$/i, '').replace(/\s*\(new(?: speaker)?\)$/i, '');
    if (!name && !before.trim()) name = /^["'\s]*>\s*([^<>]{1,100})<\/font>/i.exec(after)?.[1] ?? /^[\s"'`]*[=:：→]\s*([^=:：#<>]{1,100})$/.exec(after)?.[1] ?? '';
    name = name.replace(MARKS, '');
    if (name && name.length <= SPEAKER_LIMITS.name && /\p{L}/u.test(name) && !/[<>=]/.test(name) && !EXAMPLE.test(name)) picks.push({ name: oneLine(name, SPEAKER_LIMITS.name), color: hex[0].toUpperCase() });
  }
  return picks;
}
export function parseColorsReply(text) {
  const located = locateHiddenBlocks(text);
  const found = located?.found.filter(item => item.name === 'Colors_Update') ?? [];
  const colors = [];
  for (const block of found) {
    for (const line of String(block.body).split('\n')) colors.push(...colorPicks(line));
  }
  return colors;
}
const FONT = /<font\s+color\s*=\s*["']?(#[\da-f]{6})\b/gi;
// Every color the story chose, oldest first; a speaker keeps their first one, also
// when a later reply knows their full name. `last` is the last reply that used it.
export function createColorsReader() {
  const cache = new WeakMap();
  return function read(chat, { skip = -1 } = {}) {
    const picks = [], used = new Map();
    if (!Array.isArray(chat)) return picks;
    for (let index = 0; index < chat.length; index++) {
      const message = chat[index];
      if (index === skip || !isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > 100000) continue;
      let cached = cache.get(message);
      if (!cached || cached.text !== message.mes || cached.swipe !== message.swipe_id) {
        cached = { text: message.mes, swipe: message.swipe_id, named: namedIn(message.mes), colors: /Colors_Update|Dialogue_Colors/i.test(message.mes) ? parseColorsReply(message.mes) : [], used: [...new Set([...message.mes.matchAll(FONT)].map(match => match[1].toUpperCase()))] };
        cache.set(message, cached);
      }
      for (const color of cached.used) used.set(color, index);
      // Somebody known by a description keeps their color under the name they turn out to have.
      for (const { name, to } of cached.named) {
        const pick = picks.find(item => foldSpeaker(item.name) === foldSpeaker(name)), other = findSpeaker(to, picks);
        if (!pick) continue;
        if (other && other !== pick) picks.splice(picks.indexOf(other), 1);
        pick.was = [...(pick.was ?? []), pick.name, ...(other && other !== pick ? other.was ?? [] : [])]; pick.name = to;
      }
      for (const pick of cached.colors) {
        const known = findSpeaker(cached.named.find(item => foldSpeaker(item.name) === foldSpeaker(pick.name))?.to ?? pick.name, picks);
        if (!known) picks.push({ ...pick, index });
        else if (pick.name.length > known.name.length && foldSpeaker(pick.name) !== foldSpeaker(known.name)) known.name = pick.name;
      }
    }
    return picks.map(pick => used.has(pick.color) && used.get(pick.color) > pick.index ? { ...pick, last: used.get(pick.color) } : pick);
  };
}
// The speakers one reply hears about when there are more than fit: whoever the last
// messages name, then your own choices, then whoever spoke last.
export function paletteFor(rows, recent = '') {
  if (rows.length <= SPEAKER_LIMITS.prompt) return rows;
  const lower = recent.toLowerCase(), shared = new Map();
  for (const row of rows) for (const word of new Set(tellingWords(row.name))) shared.set(word, (shared.get(word) ?? 0) + 1);
  const words = new Set(tellingWords(recent.replace(/['’]s\b/g, ' '))), said = word => words.has(word) || (/[^\x00-\x7f]/.test(word) && lower.includes(word));
  // One word of the name is enough, unless other speakers have it too.
  const near = row => { const own = tellingWords(row.name); return own.length > 0 && (own.every(said) || own.some(word => shared.get(word) === 1 && said(word))); };
  const rank = row => (near(row) ? 2 : 0) + (row.story ? 0 : 1), order = rows.map((row, n) => ({ row, n, rank: rank(row) })).sort((a, b) => b.rank - a.rank || (b.row.last ?? -1) - (a.row.last ?? -1) || a.n - b.n);
  return order.slice(0, SPEAKER_LIMITS.prompt).sort((a, b) => a.n - b.n).map(entry => entry.row);
}
export function palettePrompt(values, story = [], { recent = '', light = false } = {}) {
  if (!values || typeof values !== 'object' || values['addons.color'] !== true) return null;
  const all = paletteRows(values, story), rows = paletteFor(all, recent), free = freeColors(all.map(row => row.color), { light });
  const lines = rows.map(row => `- ${row.name}: <font color="${row.color}">${row.avoid ? ` (never ${row.avoid})` : ''}`);
  return ['<Dialogue_Colors>',
    ...(rows.length ? ['These speakers already have a color. Wrap their quoted speech in exactly that color whenever the scene shows who speaks:', ...lines] : ['No speaker has a color yet. Wrap every spoken quotation whose speaker is clear in <font color="#RRGGBB">"…"</font>, with a color of its own for each speaker.']),
    `When this reply gives a color to a speaker who is not listed here, keep the one they already have in the replies above. Without one, choose a color that suits them, reads well on a ${light ? 'light' : 'dark'} background and is easy to tell from everyone else's${free.length ? ` (${free.join(', ')} are still far from all of them)` : ''}. Report it either way ${BLOCK_PLACEMENT}, one line per new speaker, using the name the story knows them by:`,
    '<!--', '<Colors_Update>', 'Name = #RRGGBB', '</Colors_Update>', '-->',
    'Leave the block out when nobody new is colored.', '</Dialogue_Colors>'].join('\n');
}
const shade = text => { const parts = (/^rgba?\(([^)]*)\)/.exec(text)?.[1].match(/[\d.]+/g) ?? []).map(Number); return parts.length < 3 ? null : { light: parts[0] * .299 + parts[1] * .587 + parts[2] * .114, solid: parts[3] ?? 1 }; };
// Whether story text stands on a light page. The text color alone does not say: many dark
// themes write in a dim one. So this lays the message's backgrounds over each other.
export function lightPage(doc) {
  try {
    const style = el => doc.defaultView.getComputedStyle(el);
    const start = [...doc.querySelectorAll('#chat .mes .mes_text')].at(-1) ?? doc.querySelector('#chat');
    let page = shade(style(start).color)?.light < 70 ? 255 : 0;
    const layers = [];
    for (let el = start; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) layers.unshift(shade(style(el).backgroundColor));
    for (const layer of layers) if (layer) page = page * (1 - layer.solid) + layer.light * layer.solid;
    return page > 140;
  } catch { return false; }
}
export function attachDialoguePrompt({ getContext, currentScope, storage, isReleaseSelected, document: doc = globalThis.document }) {
  const readColors = createColorsReader();
  function values(scope) {
    if (!scope || currentScope() !== scope) return null;
    try { const v = JSON.parse(storage.getItem(scope))?.values; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  // Everyone's dialogue color as it is now: the same function until one of them changes.
  let now = { from: null, colorOf: null };
  function speakers() {
    const v = values(currentScope()), on = v?.['addons.color'] === true, story = on ? readColors(getContext().chat) : [];
    const from = on ? JSON.stringify([v['dialogueColors.assignments'], story.map(({ name, color, was }) => [name, color, was])]) : '';
    if (now.from !== from) now = { from, colorOf: speakerColors(v, story) };
    return now.colorOf;
  }
  // A swipe or regeneration replaces the last reply, so its own colors do not count yet.
  function promptFor(scope, type) {
    const v = values(scope), chat = getContext().chat;
    if (v?.['addons.color'] !== true) return null;
    const last = Array.isArray(chat) ? chat.length - 1 : -1;
    const skip = ['swipe', 'regenerate'].includes(type) && chat?.[last]?.is_user === false ? last : -1;
    const recent = (Array.isArray(chat) ? chat : []).slice(-6).filter((message, at, list) => typeof message?.mes === 'string' && !(skip >= 0 && at === list.length - 1)).map(message => withoutHiddenBlocks(message.mes.slice(0, 100000)).replace(/<[^>]{0,200}>/g, ' ')).join(' ');
    return palettePrompt(v, readColors(chat, { skip }), { recent, light: lightPage(doc) });
  }
  const slot = attachStorySlot({ getContext, currentScope, isReleaseSelected, name: PALETTE_SLOT, isOn: scope => values(scope)?.['addons.color'] === true, write: promptFor });
  return {
    // The colors the story chose in the active transcript, for the Dialogue Colors page.
    read() { return { story: readColors(getContext().chat) }; },
    // The same with your own choices, for whatever shows somebody in their color.
    speakers,
    dispose: slot.dispose,
  };
}
