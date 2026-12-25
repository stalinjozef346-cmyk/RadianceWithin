// Reply panels: Character thoughts and your own custom blocks. Megumin Suite asks
// for these in every reply and draws them under it; here each story reply writes
// them in its hidden block. The bar under the reply shows its thoughts, and the
// World State pop-up the custom blocks.
// This file says which blocks a chat keeps, reads them from the replies and
// writes what a story reply is asked for. The thoughts rules follow Megumin
// Suite's (CC BY-NC 4.0; see UPSTREAM_LICENSE and NOTICE.md).
import { ALL_HIDDEN_TAGS, BLOCK_PLACEMENT, fittingBlockTag, isStoryReply, ownTagPlaces, reservedBlockTag } from './reply-blocks.js';
import { latestReply } from './world-changes.js';
import { isPlayerName } from './world-model.js';
import { compareNames } from './family-names.js';
import { systemOf, systemOn } from './systems.js';

export const PANEL_TAGS = Object.freeze({ chatter: 'NPC_Inner_Chatter' });
export const BUILTIN_BLOCKS = Object.freeze(['world', 'inventory', 'quests', 'body', 'chatter', 'bonds']);
const BUILTIN = new Set(BUILTIN_BLOCKS);
const LIMITS = Object.freeze({ chatter: 8, rows: 60, label: 60, text: 400, free: 1200, carried: 700, about: 2000, template: 16000 });

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const squash = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const clip = (value, max = LIMITS.text) => { const text = squash(value); return text.length > max ? text.slice(0, max - 1).trim() + '…' : text; };
const fold = value => squash(value).normalize('NFKC').toLowerCase();
const tagOk = tag => typeof tag === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(tag);
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Free text keeps its lines.
const clipLines = (value, max) => { const text = String(value ?? '').replace(/\r\n?/g, '\n').split('\n').map(line => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim(); return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text; };

// ---------------------------------------------------------------- blocks --
// Each custom block's tag. A chat saved before the tag rule reads its blocks under
// the tags the workspace gives them (fittingBlockTag), so both agree before it saves.
function customTags(custom) {
  const taken = new Set(custom.map(block => String(block.tag ?? '').toLowerCase()));
  return new Map(custom.map(block => [block, typeof block.id === 'string' && !BUILTIN.has(block.id) && typeof block.label === 'string' && block.label.trim()
    ? fittingBlockTag(typeof block.tag === 'string' ? block.tag.trim() : block.tag, taken) : null]));
}
const customOf = values => isRecord(values) && Array.isArray(values['blockStack.custom']) ? values['blockStack.custom'].filter(isRecord) : [];
// Every custom block's tag, shown or hidden, and those of blocks that were deleted or
// got another tag: earlier replies still carry them.
export const customBlockTags = values => [...new Set([...customTags(customOf(values)).values(), ...(isRecord(values) && Array.isArray(values['blockStack.oldTags']) ? values['blockStack.oldTags'] : [])])].filter(tag => tagOk(tag) && !reservedBlockTag(tag));
// The blocks in the block stack, in its order: [{ id, tag, label, kind, custom, hidden }].
// Hidden means the same for each: not in the World State window or the Character State
// bar, while the story still keeps it. Only a block taken out of the stack is not kept.
export function keptBlocks(values) {
  if (!isRecord(values)) return [];
  const order = Array.isArray(values['blockStack.order']) ? values['blockStack.order'] : [], custom = customOf(values), tags = customTags(custom), result = [];
  for (const id of order) {
    if (typeof id !== 'string' || result.some(item => item.id === id)) continue;
    const own = custom.find(item => item.id === id);
    if (!BUILTIN.has(id) && !own) continue;
    // Switched off, a system keeps its place in the stack and nothing else.
    if (!own && systemOf(id) && !systemOn(values, id)) continue;
    const hidden = (values[`blockStack.overrides.${id}.visibility`] ?? own?.visibility ?? 'open') === 'hidden';
    if (own) { const tag = tags.get(own); if (tagOk(tag)) result.push({ id, tag, label: squash(own.label) || tag, kind: own.kind === 'text' ? 'text' : 'fields', content: String(own.content ?? ''), desc: squash(own.desc), custom: true, hidden }); continue; }
    result.push({ id, tag: PANEL_TAGS[id] ?? null, custom: false, hidden });
  }
  return result;
}
export const shownBlocks = values => keptBlocks(values).filter(block => !block.hidden).map(({ hidden, ...block }) => block);
export const inStack = (values, id) => isRecord(values) && Array.isArray(values['blockStack.order']) && values['blockStack.order'].includes(id);
// The blocks each reply writes itself, rather than ones the extension keeps. Nobody
// could read hidden thoughts, so those are not written.
export const panelBlocks = values => keptBlocks(values).filter(block => block.custom || (Object.hasOwn(PANEL_TAGS, block.id) && !block.hidden));

// Shown together as Character State, in this order: in a bar under each reply, or as one tab of the
// window (world-dock.js).
export const BAR_BLOCKS = Object.freeze(['chatter', 'bonds']);
// The tabs of the World State window for the shown blocks, by id. Building Layout and
// Abilities are no blocks, each has its own switch: the floor plan follows the World State,
// and what your body can do comes after how it is. people: Character State is a tab too, after
// the World State.
export function windowTabs(ids, { abilities = false, layout = true, people = false } = {}) {
  const tabs = ids.filter(id => !BAR_BLOCKS.includes(id));
  if (layout && tabs.includes('world')) tabs.splice(tabs.indexOf('world') + 1, 0, 'layout');
  if (abilities) tabs.splice((['body', 'inventory', 'world'].map(id => tabs.indexOf(id)).find(at => at >= 0) ?? tabs.length - 1) + 1, 0, 'abilities');
  if (people && ids.some(id => BAR_BLOCKS.includes(id))) tabs.splice(tabs.indexOf('world') + 1, 0, 'people');
  return tabs;
}

// A tag made from a block's name: "Dziennik podróży" is Dziennik_podrozy, and a name
// with no Latin letters gets a plain one. taken: the lower-case tags in use.
export function tagFromName(name, taken = new Set()) {
  const plain = squash(name).replace(/[łŁ]/g, letter => letter === 'ł' ? 'l' : 'L').replace(/[øØ]/g, letter => letter === 'ø' ? 'o' : 'O').replace(/ß/g, 'ss').normalize('NFKD').replace(/\p{M}+/gu, '');
  const base = plain.replace(/[^A-Za-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 40).replace(/_+$/, '') || 'Block', used = new Set(taken);
  let tag = fittingBlockTag(base, used);
  for (let n = 2; taken.has(tag.toLowerCase()); n++) tag = `${base.slice(0, 36)}_${n}`;
  return tag;
}

// ----------------------------------------------------------------- lines --
// "Label: value" cut at its colon, also the full-width one Japanese and Chinese use. A
// colon in 18:30, in brackets or in an address does not count.
const OPENS = '([{（［【「', CLOSES = ')]}）］】」';
function cutAt(line, marks = ':：') {
  for (let at = 0, depth = 0; at < line.length && at <= 120; at++) {
    const mark = line[at];
    if (OPENS.includes(mark)) depth++;
    else if (CLOSES.includes(mark)) depth = Math.max(0, depth - 1);
    else if (marks.includes(mark) && !depth && at > 0 && !(/\d/.test(line[at - 1]) && /\d/.test(line[at + 1] ?? '')) && !line.startsWith('//', at + 1)) return at;
  }
  return -1;
}
const BULLET = /^\s*(?:[-*•‣◦・>]\s+|\d{1,3}[.)、]\s*(?=\D))+/;
const undressed = text => squash(text.replace(BULLET, '').replace(/\*+|_{2,}|`+/g, ''));
// The same without quotes or brackets around all of it.
const bareLabel = text => { const plain = undressed(text), inner = /^(?:_([^_]+)_|\[([^[\]]+)\]|"([^"]+)"|“([^“”]+)”|「([^「」]+)」|【([^【】]+)】)$/.exec(plain); return inner ? inner.slice(1).find(Boolean).trim() : plain; };
function split(line, marks) {
  // "20:00 - bath" in a schedule.
  const hour = /^\s*(?:[-*•]\s+)?(\d{1,2}[:：]\d{2}(?:\s?[ap]m)?)\s*[-–—=]\s*(\S.*)$/i.exec(line);
  if (hour) return { label: hour[1], value: hour[2].trim() };
  const at = cutAt(line, marks);
  if (at < 0) return null;
  const raw = line.slice(0, at), open = /^\s*(?:[-•‣◦・>]\s+|\d{1,3}[.)]\s+)?([*_`]{1,3})(?!\s)/.exec(raw)?.[1], label = bareLabel(raw);
  let value = line.slice(at + 1).trim();
  // "**Rem:** Dear." closes its mark after the colon.
  if (open && value.startsWith(open) && !raw.trimEnd().endsWith(open)) value = value.slice(open.length).trim();
  // "*Rem: He is late.*" is marked as a whole.
  else if (open && value.endsWith(open) && !raw.trimEnd().endsWith(open) && value.split(open).length === 2) value = value.slice(0, -open.length).trim();
  return label && label.length <= LIMITS.label ? { label, value } : null;
}
const FENCE = /^(?:```|~~~)/;
const lines = body => String(body ?? '').replace(/\r\n?/g, '\n').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('<!--') && !line.endsWith('-->') && !FENCE.test(line));
// A short remark without the marks around it.
const remark = text => text.length > 80 ? null : text.replace(/[\s"'“”()[\]{}（）「」*_.…—–。-]+/g, ' ').trim().toLowerCase();
const NOTHING = /^(?:none|nothing|no ?(?:one|body)(?: else)?(?: (?:is )?(?:here|present|around|nearby|in the (?:scene|room)))?|n\/a|empty|no thoughts?|no (?:other )?(?:npcs?|characters?|others|people)(?: (?:is|are))?(?: (?:here|present|around|nearby|in (?:the|this) (?:scene|room)))?|brak|nikt|nic|なし|無し|无|無|没有|沒有)?$/;
const SAME = /^(?:=|same(?: as (?:before|above|last(?: time)?))?|unchanged|no changes?|as before|bez zmian|変化なし|変わらず|不变|不變|没有变化)$/, REST = /^(?:the )?(?:rest|others?|everything else|all others?)(?: (?:is|are|stays?|remains?))?(?: the)? (?:same|unchanged|as before)$/;
const saysNothing = text => { const said = remark(text); return said !== null && NOTHING.test(said); };
const saysSame = text => { const said = remark(text); return said !== null && SAME.test(said); };

// ---------------------------------------------------------------- fields --
// What a block's own words may not carry into the hidden comment: its ends, and the tags in it.
const COMMENT = /<!--|-->/g;
// {{user}} and {{char}} are filled in here, so a field is found again by the name the reply gives it.
const filled = (text, { user = '', char = '' } = {}) => String(text ?? '').replace(/\{\{\s*(user|char)\s*\}\}/gi, (all, who) => (who.toLowerCase() === 'user' ? user : char) || all);
const plainWords = (text, tag) => String(text ?? '').replace(COMMENT, ' ').replace(new RegExp(`</?(?:${[...ALL_HIDDEN_TAGS, tag].filter(Boolean).map(escape).join('|')}|Blocks)>`, 'gi'), '');
const bracketed = text => /^\[[^\]]*\]$|^<[^>]*>$/.test(text);
// A fields block's template: one field per line, with what it starts at after a colon
// ("Fuel: 40/100"), or a hint in brackets ("Weather: [sun, rain or fog]"). A line such as
// "[Name]: [value]" stands for as many as there are.
export function fieldsOf(content, tag = '', names = {}) {
  let rows = lines(plainWords(filled(content, names), tag));
  // "Fuel, distance, days" on one line are three fields.
  if (rows.length === 1 && cutAt(rows[0], ':：=＝') < 0 && !rows[0].includes('[')) { const parts = rows[0].split(/[,;、，；]/).map(squash).filter(Boolean); if (parts.length > 1 && parts.every(part => part.length <= 30)) rows = parts; }
  else if (rows.length === 1 && !rows[0].includes('[')) { const parts = rows[0].split(/[,;、，；]\s*/).filter(Boolean); if (parts.length > 1 && parts.every(part => cutAt(part, ':：=＝') > 0)) rows = parts; }
  const fields = [];
  for (const row of rows) {
    const own = /^\s*(?:[-*•]\s+)?(\[[^\]]*\]|<[^>]*>)\s*(?:[:：=＝]\s*(.*))?$/.exec(row), cut = own ? { label: own[1], value: own[2] ?? '' } : split(row, ':：=＝');
    const label = cut ? cut.label : clip(undressed(row), LIMITS.label), said = squash(cut?.value);
    if (!label || fields.some(item => fold(item.label) === fold(label))) continue;
    fields.push({ label, start: said && !bracketed(said) ? clip(said) : '', hint: bracketed(said) && said.length > 2 ? clip(said, 160) : '', open: !!own });
    if (fields.length >= LIMITS.rows) break;
  }
  return fields;
}
// Whether the story chooses lines of its own: with no fields named, or beside them.
const isOpen = fields => !fields.length || fields.some(item => item.open);

// ----------------------------------------------------------------- read --
const bodies = new WeakMap();
// The last version of a tag in a reply. What stands in a comment or the final <Blocks>
// is ours; a bare one counts only without such, since a card may draw a panel with that tag.
export function lastTag(text, tag) {
  return typeof text === 'string' && tagOk(tag) ? ownTagPlaces(text, tag).at(-1)?.body ?? null : null;
}
function tagIn(message, tag) {
  let kept = bodies.get(message);
  if (kept?.text !== message.mes) { kept = { text: message.mes, tags: new Map() }; bodies.set(message, kept); }
  if (!kept.tags.has(tag)) kept.tags.set(tag, lastTag(message.mes, tag));
  return kept.tags.get(tag);
}
// A person's name, or the start of a sentence with a colon in it.
const SENTENCE = /(?:^|\s)(?:is|was|are|were|will|would|has|had|have|can|could|must|should|isn't|don't|it's|i'm|i|he|she|they|we|you)(?:\s|$)|\d[:：]\d/i, JOINS = /^(?:and|but|or|so|because|then|yet|still|if|when|though|that|this|there|what|who|why|how|one|well|also|maybe|perhaps|at least|for|with|as|not|no|yes|only|to|in|of|on|ale|bo|więc|że|gdy|jeśli|oraz|lub)\s/i;
// Will, Can and Bo are people too, and so are He Xuan and So Yeon: words with a capital each. "But Ram", or
// "So Ram" after a thought of Ram's, still goes on with the thought above.
const NEVER_NAMES = /^(?:i|you|we|they|she|it|and|but|or|because|then|yet|still|if|when|though|what|why|how|also|maybe|perhaps|at|for|with|as|not|to|is|was|are|were|has|had|have|could|must|should|would|isn't|don't|it's|i'm|więc|że|gdy|jeśli|oraz|lub)$/i, MAYBE_NAMES = /^(?:he|so|that|this|there|who|one|well|no|yes|only|in|of|on)$/i;
function titled(text, known) {
  const [first, ...rest] = text.split(' '), other = rest.join(' ');
  if (rest.length > 4 || !/^\p{Lu}/u.test(first) || NEVER_NAMES.test(first)) return false;
  if (MAYBE_NAMES.test(first)) return rest.length > 0 && rest.every(word => /^\p{Lu}/u.test(word)) && !known.some(name => fold(name) === fold(other));
  return rest.every(word => /^[\p{Lu}\p{N}&]/u.test(word) || /^(?:of|the|von|van|de|der|den|di|da|del|la|le|al|el|bin|ibn|y|and|i)$/.test(word));
}
const nameLike = (text, known = []) => titled(text.replace(/\s*[(（][^()（）]*[)）]$/, ''), known) || /\p{L}/u.test(text) && !/[!?;…]|\.\s+\p{Ll}/u.test(text) && text.split(' ').length <= 8 && !SENTENCE.test(text.replace(/\s*\([^()]*\)$/, '')) && !JOINS.test(`${text} `) && !(/^\p{Ll}/u.test(text) && !/^(?:the|an?)\s/.test(text) && text.split(' ').length > 3);
// "Subaru", "Subaru (to himself)" and "Natsuki Subaru" are all the player's character.
const isPlayer = (name, players) => { const said = name.replace(/\s*[(（][^()（）]*[)）]$/, ''); return isPlayerName(said, players) || players.some(own => { const { how, weak, marked } = compareNames(said, own); return !!how && !weak && !marked; }); };
// "- Rem → He is late." and, where nobody is named with a colon, "- Rem — He is late." name somebody
// as "Rem:" does; "Fine — whatever" does not.
function byDash(line, dashes) {
  const match = /^\s*(?:([-*•])\s+)?([*_]{0,3}\p{Lu}[^:：|→>=–—!?]{0,60}?[*_]{0,3})\s*(?:(->|→|=>|⇒)|\s[-–—=]\s|\s?\|)\s*(\S.*)$/u.exec(line);
  return match && (match[3] || match[1] && (dashes || /^[^-–—=]*\|/.test(line))) && titled(undressed(match[2]).replace(/\s*[(（][^()（）]*[)）]$/, ''), []) ? { label: undressed(match[2]), value: match[4] } : null;
}
// A line with nothing but a name on it: "### Rem", "**Rem**", "[Rem]".
const HEADING = /^\s*(?:[-*•]\s+)?(?:#{1,6}\s+([^#:：]{1,60}?)|\*\*([^*:：]{1,60})\*\*|\[([^\]:：]{1,60})\])\s*$/u;
const headed = line => { const match = HEADING.exec(line), name = match && undressed(match[1] ?? match[2] ?? match[3]); return name && !/[.!?…,]$/.test(name) && titled(name, []) ? name : ''; };
// "- Name: Rem | Thought: He is late." and "Rem thinks: He is late."
const NAMED = /^(\s*(?:[-*•]\s+)?)(?:name|character|npc|who)\s*[:：]\s*([^|:：]{1,60}?)\s*(?:[|,;]\s*(?:(?:inner |private )?thoughts?\s*[:：])|$)\s*/iu, THOUGHT = /^\s*(?:[-*•]\s+)?(?:inner |private )?thoughts?\s*[:：]\s*/iu;
const thinker = label => label.replace(/(?:\s+(?:thinks?|thinking|muses)|['’]s?\s+(?:inner\s+|private\s+)?thoughts?)$/iu, '');
const EXAMPLE = /^\[?what they really think\b/i;
// Who thinks what in a reply. A line without a name goes on with the thought above it.
// players: what your character is called, whose thoughts are yours.
// speaker: who sends the reply, when that is somebody of the story. SillyTavern takes their own "Name:" off the
// start of every line, so while no line names them, one without a name is theirs.
export function parseChatter(body, players = [], speaker = '') {
  // Two on one line: "Rem: He is late; Ram: Hopeless."
  const all = lines(body).map(line => line.replace(NAMED, '$1$2: ')).flatMap(line => line.split(/\s*[;|]\s*(?=\p{Lu}[\p{L}'’-]{0,30}(?: \p{Lu}[\p{L}'’-]{0,30}){0,2}\s*[:：]\s+["“*]?\p{Lu})/u));
  const result = [], dashes = !speaker && !all.some(line => { const cut = split(line); return cut && nameLike(cut.label); }), cutOf = line => split(line) ?? byDash(line, dashes), said = speaker ? all.map(line => cutOf(line)?.label).filter(label => label && nameLike(label)) : [];
  if (said.some(label => compareNames(label, speaker).how)) speaker = '';
  let waiting = '';
  for (let line of all) {
    const heading = headed(line);
    if (heading) { waiting = heading; continue; }
    if (THOUGHT.test(line) && (waiting || result.length)) line = line.replace(THOUGHT, '');
    const cut = cutOf(line), name = cut && nameLike(cut.label, result.map(item => item.name)) ? cut.label : waiting || BULLET.test(line) ? '' : speaker, text = squash(name && name === cut?.label ? cut.value : line.replace(BULLET, ''));
    if (EXAMPLE.test(text) || (name && saysSame(text))) { waiting = ''; continue; }
    if (name && !text) { waiting = saysNothing(name) ? '' : name; continue; }
    if (saysNothing(text) || (name && saysNothing(name))) { waiting = ''; continue; }
    if (!name && !waiting && result.length) { result.at(-1).text = clip(`${result.at(-1).text} ${text}`); continue; }
    result.push({ name: thinker(name || waiting), text: clip(text) });
    waiting = '';
  }
  // The marks around a whole thought say nothing.
  const bare = text => text.replace(/^(\*{1,3}|_{1,3})([^\s*_](?:[^*_]*[^\s*_])?)\1$/, '$2').replace(/^["“「]([^"“”「」]*)["”」]?$/, '$1').replace(/^\[([^[\]]*)\]$/, '$1').trim();
  return result.filter(item => !(item.name && players.length && isPlayer(item.name, players))).slice(0, LIMITS.chatter).map(item => ({ ...item, text: bare(item.text) }));
}
// A block written as JSON: { "Fuel": "30/100" }.
function jsonLines(body) {
  const text = String(body ?? '').replace(/```(?:json)?/gi, '').trim();
  if (!/^\{[^]*\}$/.test(text)) return null;
  try { return Object.entries(JSON.parse(text)).map(([label, value]) => `${label}: ${isRecord(value) || Array.isArray(value) ? Object.values(value).join(', ') : value}`); } catch { return null; }
}
// The lines of a block, cut where a field of its own begins: "Fuel: 30 | Weather: fog", "Fuel - 30",
// "| Fuel | 30 |" and "Fuel 30" are what they look like.
function rowLines(body, labels) {
  const all = jsonLines(body) ?? lines(body).filter(line => !(line.includes('-') && /^[\s|:+-]+$/.test(line))).map(line => line.startsWith('|') ? line.replace(/^\|\s*|\s*\|$/g, '') : line);
  const names = labels.map(escape).sort((a, b) => b.length - a.length).join('|');
  const ahead = names && new RegExp(`\\s*[|;,]\\s*(?=[*"]{0,2}(?:${names})[*"]{0,2}\\s*[:：])`, 'iu'), start = names && new RegExp(`^(?:[-*•]\\s+)?[*"]{0,2}(${names})[*"]{0,2}\\s*(?:[|=＝]|->|→|=>|[-–—](?=\\s)|\\s(?=[\\d+−-]))\\s*(\\S.*)$`, 'iu');
  return all.flatMap(line => ahead ? line.split(ahead) : [line]).map(line => {
    const found = start ? start.exec(line) : null;
    if (found) return `${found[1]}: ${found[2]}`;
    const pair = cutAt(line) < 0 && /^((?:[-*•]\s+)?[^|]{1,60}?)\s*\|\s*([^|]+)$/.exec(line);
    return !pair ? line : /^(?:name|field|item|label|what)$/i.test(undressed(pair[1])) ? '' : `${pair[1]}: ${pair[2]}`;
  }).filter(Boolean);
}
// "Fuel: 30", with a value that goes on below it, and lines without a label. labels: the fields the block has.
export function parseRows(body, labels = []) {
  const rows = [];
  let listed = false;
  for (const line of rowLines(body, labels)) {
    const cut = split(line), last = rows.at(-1);
    if (cut) { rows.push({ label: cut.label, value: clip(cut.value.replace(/^"([^"]*)"\s*,?$/, '$1')) }); listed = !cut.value; continue; }
    const text = clip(undressed(line));
    if (!text) continue;
    if (last?.label && listed) last.value = clip(last.value ? `${last.value}${BULLET.test(line) ? ',' : ''} ${text}` : text);
    else if (last?.label && !BULLET.test(line) && !REST.test(remark(text) ?? '')) last.value = clip(`${last.value} ${text}`);
    else rows.push({ label: '', value: text });
    if (rows.length > LIMITS.rows) break;
  }
  return rows.filter(row => row.value || row.label).slice(0, LIMITS.rows);
}

const storyReply = message => isStoryReply(message) && typeof message.mes === 'string';
const templated = value => bracketed(value) && /value|text/i.test(value);
// A custom block as the replies left it: the newest one that wrote it, with a field it
// left out or called unchanged as an earlier reply had it. Before the first reply, a
// field stands at what you started it at.
function readCustom(chat, block, latest, skip, names) {
  const text = block.kind === 'text', fields = text ? [] : fieldsOf(block.content, block.tag, names), named = fields.filter(item => !item.open), open = !text && isOpen(fields), found = new Map(), labels = named.map(item => item.label);
  // "Crew-mood", "Fuel (liters)" and, where the story adds no lines of its own, "Fuel level" are a field in other words.
  const alone = label => fold(label).replace(/\([^()]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const fieldFor = label => {
    const exact = named.find(item => fold(item.label) === fold(label)) ?? named.find(item => alone(item.label) === alone(label));
    if (exact || open || !alone(label)) return exact ?? null;
    const said = alone(label).split(' '), close = named.filter(item => { const own = alone(item.label).split(' '); return own.every(word => said.includes(word)) || said.every(word => own.includes(word)); });
    return close.length === 1 ? close[0] : null;
  };
  // "40/100 → 30/100" and "30/100 (was 40)" are 30/100, and a hint written back says nothing.
  const newest = value => value.replace(/\s*\((?:was|from|previously|before|formerly)\b[^()]*\)$/i, '').replace(/^[+\-−]?\d[^→>]*(?:->|→|=>)\s*(?=[+\-−]?\d)/, '');
  const hinted = (item, value) => !!item?.hint && fold(value) === fold(item.hint);
  let at = -1, own = null, rest = false;
  const pending = () => text || named.some(item => !found.has(fold(item.label))) || (open && (!own || rest || own.some(row => row.same)));
  for (let index = latest; index >= 0 && pending(); index--) {
    if (index === skip || !storyReply(chat[index])) continue;
    const body = tagIn(chat[index], block.tag);
    if (body === null) continue;
    if (text) { const said = clipLines(body.replace(COMMENT, ' '), LIMITS.free); if (!said || saysSame(said) || templated(said)) continue; return { at: index, rows: null, text: said }; }
    const said = parseRows(body, labels).filter(row => !templated(row.value) && !hinted(fieldFor(row.label), row.value)), told = said.filter(row => row.value && !saysSame(row.value));
    if (at < 0 && told.length) at = index;
    // Written twice, the later line holds; under its very name, a field is not taken from a line like it.
    const here = new Map();
    for (const exact of [false, true]) for (const row of told) { const item = row.label && fieldFor(row.label); if (item && (fold(item.label) === fold(row.label)) === exact) here.set(fold(item.label), newest(row.value)); }
    for (const [label, value] of here) if (!found.has(label)) found.set(label, value);
    if (!open) continue;
    const loose = said.filter(row => row.value && !(row.label && fieldFor(row.label)));
    if (!own) {
      // "(unchanged)" alone says to look further back; "None" that there are none.
      if (!loose.length || loose.every(row => !row.label && saysSame(row.value))) continue;
      rest = loose.some(row => !row.label && REST.test(remark(row.value) ?? ''));
      own = loose.filter(row => row.label ? true : !saysNothing(row.value) && !REST.test(remark(row.value) ?? '')).map(row => ({ ...row, same: saysSame(row.value) }));
      continue;
    }
    for (const row of own) if (row.same) { const before = loose.find(item => fold(item.label) === fold(row.label)); if (before && !saysSame(before.value)) { row.value = before.value; row.same = false; } }
    if (rest) { rest = false; for (const row of loose) if (row.label && !own.some(item => fold(item.label) === fold(row.label))) own.push({ ...row, same: saysSame(row.value) }); }
  }
  if (text || (at < 0 && !own && !named.some(item => item.start))) return null;
  const rows = [...named.map(item => ({ label: item.label, value: found.get(fold(item.label)) ?? item.start })), ...(own ?? []).filter(row => !row.same).map(({ label, value }) => ({ label, value }))].filter(row => row.value);
  return rows.length || own ? { at, rows, text: null } : null;
}
// The thoughts one reply wrote, for the bar under it.
export function replyThoughts(message, players = [], speaker = '') {
  const body = storyReply(message) ? tagIn(message, PANEL_TAGS.chatter) : null;
  return body === null ? [] : parseChatter(body, players, speaker).filter(item => item.text);
}
// Each panel as the story left it. Character thoughts belong to the latest reply
// only; a custom block keeps what it said until a reply writes it again.
// names: { user, char }, for a block that says {{user}} or {{char}}.
export function readPanels(chat, blocks, { skip = -1, players = [], names = {} } = {}) {
  const result = { at: -1, chatter: null, custom: {} };
  const latest = Array.isArray(chat) ? latestReply(chat, { skip }) : -1, read = latest >= 0 && typeof chat[latest].mes === 'string';
  if (read) result.at = latest;
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block.id === 'chatter') { const body = read ? tagIn(chat[latest], PANEL_TAGS.chatter) : null; result.chatter = body === null ? null : parseChatter(body, players); }
    else if (block.custom) result.custom[block.id] = readCustom(read ? chat : [], block, latest, skip, names);
  }
  return result;
}

// --------------------------------------------------------------- prompt --
const rowText = rows => rows.map(row => row.label ? `${row.label}: ${row.value}` : row.value).join('; ');
const sentence = text => /[.!?…]$/.test(text) ? text : `${text}.`;
// What one story reply is asked to write. `previous` is readPanels for the reply before it.
export function panelPrompt(blocks, { user = '', char = '', previous = null, notebook = false, chatter = '' } = {}) {
  const who = squash(user) || '{{user}}', names = { user: squash(user), char: squash(char) }, skeleton = [], rules = [];
  for (const block of blocks) {
    if (block.id === 'chatter') {
      // A preset with Inner Chatter text of its own says how the thoughts are written.
      const own = clipLines(plainWords(filled(chatter, names), PANEL_TAGS.chatter), LIMITS.template);
      skeleton.push('<NPC_Inner_Chatter>', own || `- [Name]: [what they really think, or say behind ${who}'s back]`, '</NPC_Inner_Chatter>');
      if (own) rules.push(`Character thoughts (<NPC_Inner_Chatter>): fill it in as it says, one line for each, and start every line with "- ". Never ${who}'s own thoughts, and nobody acts on these thoughts as if ${who} had heard them. Call everyone what the lists call them, never by a name ${who} has not learned${notebook ? ', and never let one tell a truth the Author\'s Notebook still hides' : ''}.`);
      else rules.push(`Character thoughts (<NPC_Inner_Chatter>): what the characters in the scene really think with their public face dropped: what they feel, want, regret, remember, side with or hold against someone. One line for every one of them, up to ${LIMITS.chatter}, that starts with "- ", 30 words at most, different from what they show. A thought is private: nobody hears it, so none answers another. With nobody there, None. Never ${who}'s own thoughts. Nobody acts on these thoughts as if ${who} had heard them. Call everyone what the lists call them, never by a name ${who} has not learned${notebook ? ', and never let one tell a truth the Author\'s Notebook still hides' : ''}.`);
      const last = previous?.chatter;
      if (Array.isArray(last) && last.length) rules.push(`The thoughts from the last reply, for continuity only; write new ones, never copy or repeat them: ${last.map(item => item.name ? `${item.name}: ${item.text}` : item.text).join(' | ')}`);
    } else if (block.custom) {
      const text = block.kind === 'text', fields = text ? [] : fieldsOf(block.content, block.tag, names), open = isOpen(fields), fixed = fields.filter(item => !item.open), started = fixed.filter(item => item.start).map(item => ({ label: item.label, value: item.start })), last = previous?.custom?.[block.id] ?? (started.length ? { at: -1, rows: started } : null);
      const template = text ? clipLines(plainWords(filled(block.content, names), block.tag), LIMITS.template) || '[text]' : fields.length ? fields.map(item => `${item.label}: ${item.hint || '[value]'}`).join('\n') : '[Name]: [value]';
      skeleton.push(`<${block.tag}>`, template, `</${block.tag}>`);
      const about = clip(plainWords(filled(block.desc, names), block.tag), LIMITS.about), label = squash(plainWords(filled(block.label, names), block.tag)) || block.tag;
      const rule = [`${label} (<${block.tag}>)${about ? `: ${sentence(about)}` : ':'}`];
      if (text) {
        rule.push(block.content.trim() ? 'Fill it in as it says.' : 'A few plain lines.');
        if (last?.text) rule.push(`It last said, to go on from: "${clip(last.text.replace(/\n+/g, ' / '), LIMITS.carried)}"`);
      } else {
        if (fixed.length) rule.push('Write every field each time.');
        if (open) rule.push(`${fixed.length ? 'After them, one' : 'One'} line for each thing it keeps, as "Name: value", under the same names every time${fields.length || about ? '' : `, for whatever "${label}" stands for in this story`}. "None" when there is nothing.`);
        if (last?.rows?.length) rule.push(`Carry each value forward and change it only when the story does. ${last.at < 0 ? 'Starting values' : 'Last values'}: ${sentence(rowText(last.rows))}`);
      }
      rules.push(rule.join(' '));
    }
  }
  if (!skeleton.length) return '';
  return `Reply panels: the reader sees these in panels of their own, never in the story. In every roleplay reply, write them ${BLOCK_PLACEMENT}, each as its own tag, in this order. An OOC reply has none:\n<!--\n${skeleton.join('\n')}\n-->\n${rules.join('\n')}`;
}
