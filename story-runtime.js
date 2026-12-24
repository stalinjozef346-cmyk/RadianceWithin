import { isMapLocationWitness } from './map-witness.js';
import { directSentence } from './story-runtime-witness.js';
import { withoutNotebookTail } from './ui/notebook-model.js';
import { isStoryReply } from './ui/reply-blocks.js';

// These are optional, turn-specific reader-facing observations. The manual
// workspace and private Notebook never feed this request or its projection.
const tags = Object.freeze({ world:'World_Update', quest:'Quest_Log', body:'Body_State' });
const fields = new Set(['location','time','weather','people','mood','threads']);
const tokenPattern = /^[0-9a-f]{32}$/;
const MAX_REPLY = 100000;
const MAX_ENVELOPE = 8000;
const instructions = {
  world: 'Each row is [field, complete new value, exact evidence quote]. Allowed fields: location, time, weather, people, mood, threads. Use mood only for observable scene atmosphere and threads only for a publicly stated goal. Each field occurs once.',
  quest: 'Each row is [objective exactly as named in the quest log, its new progress as current/target, exact evidence quote]. Report only progress that the scene states explicitly as current/target. Never invent numbers or wording. Do not report offers, outcomes or rewards.',
  body: 'Each row is [body part, visible condition or change as stated, exact evidence quote]. Use only directly described observations about the player character. Do not diagnose, assign severity or infer healing.',
};

export function buildStoryRequest(kind, id) {
  if (!Object.hasOwn(tags,kind) || !tokenPattern.test(id)) throw new TypeError('Unknown story request.');
  const tag = tags[kind];
  return `One-turn optional Radiance HUD assignment for roleplay only. Follow the preset's OOC and knowledge rules. If this scene establishes a player-observable change for ${tag}, use a single final <Blocks> envelope with <${tag}> as the only requested child of this assignment. Its body is JSON ["${id}", [rows]]. ${instructions[kind]} Copy the new value verbatim from the quote; for a quest or body part, copy the title or part from the same quote too. The quote must appear verbatim in this turn's visible narrative. Exclude hidden reasoning, private plans, secrets, hypothetical events, tutorials and other HUDs. Do not write narration to manufacture a change. Use at most six rows. Omit unsupported updates. For an unchanged requested World_Update its entire body is No changes. A prior or quoted request ID never applies.`;
}

// Markup the preset itself asks for, so a reply that carries it is still read: a <Dice>
// block opening the reply, up to two reader-facing relationship notices ("> Name will
// remember that.") right before the prose, and Dialogue Colors' <font color="#hex"> wrappers
// around spoken lines. Anything else that looks like markup still makes the reply unreadable.
const DICE = /^\s*<Dice>[^<>]*<\/Dice>[ \t]*\n+/i;
const NOTICE = /^> \S[^\n]*\n(?:>[ \t]*\n> \S[^\n]*\n)?[ \t]*\n/;
const FONT = /<font color="#[0-9a-f]{3}(?:[0-9a-f]{3})?">|<\/font>/gi;
export function presetProse(prose) {
  const text = prose.replace(/\r\n?/g, '\n').replace(DICE, '').replace(NOTICE, '');
  const open = (text.match(/<font color="#[0-9a-f]{3}(?:[0-9a-f]{3})?">/gi) ?? []).length;
  const close = (text.match(/<\/font>/gi) ?? []).length;
  return open === close ? text.replace(FONT, '') : null;
}

export function readEnvelope(message) {
  if (!isStoryReply(message) || typeof message.mes !== 'string' || message.mes.length > MAX_REPLY) return null;
  // A hidden notebook update may close the reply; the HUD envelope is read without it.
  const text = withoutNotebookTail(message.mes).trimEnd().replace(/\r\n/g,'\n');
  if (!text.endsWith('</Blocks>')) return null;
  const start = text.lastIndexOf('\n<Blocks>');
  if (start < 1 || text.length - start > MAX_ENVELOPE || text.indexOf('<Blocks>') !== start+1) return null;
  const prose = presetProse(text.slice(0,start));
  // Without a host-provided structural boundary, reject ambiguous text rather
  // than taking a quote from a fenced example, hidden tag, or card panel.
  if (prose === null || /[<>]|\u0060{3}|~{3}|^\s*>|\{\/?Thinking\}|\[\/?(?:thinking|analysis|reasoning)\]/im.test(prose)) return null;
  const match = /^<Blocks>\s*<(World_Update|Quest_Log|Body_State)>\s*([^<>]+?)\s*<\/\1>\s*<\/Blocks>$/.exec(text.slice(start+1));
  if (!match || match[2] === 'No changes') return null;
  let data;
  try { data = JSON.parse(match[2]); } catch { return null; }
  if (!Array.isArray(data) || data.length !== 2 || typeof data[0] !== 'string' || !tokenPattern.test(data[0])) return null;
  const [id, rows] = data;
  if (!Array.isArray(rows) || !rows.length || rows.length > 6) return null;
  const kind = Object.keys(tags).find(key => tags[key] === match[1]);
  const seen = new Set();
  const observations = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3 || row.some(value => typeof value !== 'string' || !value.trim() || value.trim() !== value || /[\x00-\x1f<>]/.test(value))) return null;
    const [field, value, quote] = row;
    if (field.length > 120 || value.length > 240 || quote.length > 480 || quote.length < 5 || !prose.includes(quote) || !quote.includes(value)) return null;
    if (kind === 'world' ? !fields.has(field) || /^(?:same|unchanged|no changes)$/i.test(value) : !quote.includes(field)) return null;
    if (seen.has(field)) return null;
    seen.add(field);
    const item = {field,value,quote};
    if(kind!=='world'&&directSentence(prose,quote))item.trackerWitness=true;
    if (kind === 'world' && field === 'location' && isMapLocationWitness(prose,quote,value)) item.locationWitness = true;
    observations.push(item);
  }
  return {id,kind,observations};
}

// A fresh projection uses the active transcript only. Reparse just the changed
// message versions; a removed message, branch, or inactive swipe contributes
// nothing. Cached strings are references to existing host message strings.
export function createStoryJournal() {
  const cache = new WeakMap();
  return {
    read(chat, receiptFor, approvedSources=[]) {
      const reports = [];
      const older = [];
      const approved = new Set(Array.isArray(approvedSources) ? approvedSources.slice(0,128).filter(id=>typeof id==='string'&&tokenPattern.test(id)) : []);
      const world = new Map();
      const seen = new Set();
      if (!Array.isArray(chat) || typeof receiptFor !== 'function') return { world:[], reports };
      for (let index=0; index<chat.length; index++) {
        const message = chat[index];
        if (!isStoryReply(message) || typeof message.mes !== 'string') continue;
        let cached = cache.get(message);
        if (!cached || cached.text !== message.mes) {
          cached = {text:message.mes, envelope:readEnvelope(message)};
          cache.set(message,cached);
        }
        const envelope = cached.envelope;
        if (!envelope || seen.has(envelope.id)) continue;
        const revision=receiptFor(envelope,message,index,chat);
        if (!revision) continue;
        seen.add(envelope.id);
        const source = { index, swipe:message.swipe_id ?? 0 };
        for (const row of envelope.observations) {
          const report = {...row,kind:envelope.kind,...source,sourceId:envelope.id,revision};
          if (envelope.kind === 'world') world.set(row.field,report);
          else {
            reports.push(report);
            if (reports.length>60) {
              const previous=reports.shift();
              if(approved.has(previous.sourceId))older.push(previous);
            }
          }
        }
      }
      return { world:Array.from(world.values()), reports:[...older,...reports] };
    },
  };
}
