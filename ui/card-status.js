// The character's own status block: lines some character cards write in every
// visible reply, such as
//   WORLD STATE
//   Day: 417 | Date: June 21 | Time: 15:55 (Afternoon)
//   ◆ World of Od Lagna → Lugunica → Roswaal Manor → Greenhouse
//   [AUTHORITY: Return by Death] · [AUTHORITY: Cor Leonis]
//   Present: Beatrice · Petra
// This finds such a block in a reply, and reads the values of the lines the
// author listed, so the World State can take them instead of tracking the
// same things a second time.
//
// Pure: no host access. Our own hidden update blocks are never read.
import { withoutHiddenBlocks } from './reply-blocks.js';

const MAX_TEXT = 100000;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const fold = text => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}&/ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();

// The reply as the reader sees it, one line per visual line: tags, markdown
// marks and our hidden blocks are gone.
export function visibleLines(text) {
  if (typeof text !== 'string' || !text || text.length > MAX_TEXT) return [];
  let source = withoutHiddenBlocks(text).replace(/\r\n?/g, '\n');
  source = source.replace(/<!--[\s\S]*?-->/g, '\n')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(?:div|p|li|tr|h[1-6]|summary|details|section|header|footer|blockquote|pre|table|ul|ol|dt|dd)\s*>/gi, '\n')
    .replace(/<[^<>]{0,600}>/g, '')
    .replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (whole, entity) => {
      if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()] ?? whole;
      const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      try { return String.fromCodePoint(code); } catch { return whole; }
    });
  return source.split('\n').map(line => line.replace(/```[\w-]*|`/g, '').replace(/\*\*|__|~~/g, '').replace(/^\s*(?:>\s*)+/, '').replace(/^\s*#{1,6}\s+/, '').replace(/^\s*[-*+]\s+/, '').replace(/^\*|\*$/g, '').trim());
}

const LEAD = /^[^\p{L}\p{N}[(]+/u;
const LABEL = /^\[?\(?\s*(\p{L}[\p{L}\p{N}'’&/ .-]{0,38}?)\s*[:：]\s*(\S.*)$/u;
const ARROWS = /\s*(?:→|->|⟶|➔|➜|⇒|»|›)\s*/g;
const DIALOGUE = /^["“”'‘«„]/;
// One "Label: value" part, or null. A value in brackets loses only the
// bracket that closes the line's own opening one.
function pair(part) {
  const clean = part.replace(LEAD, '').trim();
  const match = LABEL.exec(clean);
  if (!match) return null;
  const label = squash(match[1]).replace(/[.\s-]+$/, '');
  let value = squash(match[2]);
  if (!label || label.split(' ').length > 5 || DIALOGUE.test(value) || /^\/\//.test(value)) return null;
  // A sentence after a name is someone speaking, not a status line.
  if (value.split(' ').length > 10 && /[.!?…"”]$/.test(value)) return null;
  const opens = (value.match(/\[/g) || []).length, closes = (value.match(/\]/g) || []).length;
  if (value.endsWith(']') && closes > opens) value = value.slice(0, -1).trim();
  const po = (value.match(/\(/g) || []).length, pc = (value.match(/\)/g) || []).length;
  if (value.endsWith(')') && pc > po) value = value.slice(0, -1).trim();
  return value ? { label, value } : null;
}
// "Magic: Yin | Gate: E-Rank" and "[A: x] · [A: y]" are several parts, but
// "Present: Beatrice · Petra" is one: a dot only splits before a new label.
function linePairs(line) {
  const clean = line.replace(LEAD, '').trim();
  if (!clean) return [];
  if (!LABEL.test(clean) && (clean.match(ARROWS) || []).length >= 2) return [{ label: 'Location', value: squash(clean.replace(ARROWS, ' → ')), path: true }];
  const pairs = [];
  for (const piece of clean.split(/\s*\|\s*/)) {
    const bits = piece.split(/\s+[·•]\s+/);
    let current = null;
    for (const bit of bits) {
      const found = pair(bit);
      if (found) { current = found; pairs.push(found); }
      else if (current && bit.trim()) current.value = `${current.value} · ${bit.trim().replace(/\]$/, '')}`;
    }
  }
  return pairs;
}

// The runs of status lines in a reply: lines of "Label: value" parts, with
// blank lines and short headings allowed in between.
export function statusRuns(lines) {
  const found = [];
  let current = null;
  const close = () => { if (current) found.push(current); current = null; };
  for (const [index, line] of lines.entries()) {
    const pairs = linePairs(line);
    if (pairs.length) {
      if (!current) current = { start: index, pairs: [] };
      current.pairs.push(...pairs);
      current.end = index;
    } else if (line && (line.length > 40 || /[.!?"”]$/.test(line))) close();
  }
  close();
  for (const run of found) run.script = scriptLike(run.pairs);
  for (const run of found) {
    // The title is the short line just above the block, such as "WORLD STATE".
    for (let index = run.start - 1; index >= 0 && index >= run.start - 2; index--) {
      // Decorations such as "### WORLD STATE ###" or "=== STATUS ===" are not part of the name.
      const line = lines[index].replace(LEAD, '').replace(/[\s:#=*_~-]+$/, '').replace(/^[#=*_~-]+\s*/, '').trim();
      if (!line) continue;
      if (line.length <= 40 && !/[:.!?"”]/.test(line)) run.title = line;
      break;
    }
  }
  return found;
}

// Spoken lines ask or exclaim, talk about "I" and "you", run on past a full
// stop, or end a phrase of several words (or one with a comma) with a full
// stop. Status values rarely do: "Clear skies." still reads as a value.
function spoken(value) {
  const text = String(value).trim();
  if (/[!?…]["”’)]*$/.test(text) || /[.!?…]["”’)]*\s+["“‘(]?\p{Lu}/u.test(text)) return true;
  if (/\b(?:I|I'm|I’m|I'll|I’ll|you|you're|you’re|your|me|my|we|us|our)\b/i.test(text)) return true;
  return /\.["”’)]*$/.test(text) && (text.split(/\s+/).length >= 4 || text.includes(','));
}
// A script ("Emilia: Are you alright?" / "Subaru: Fine.") is not a status
// block: most of its values are sentences, or the same few names take turns.
function scriptLike(pairs) {
  if (pairs.length < 3) return false;
  const sentences = pairs.filter(item => !item.path && spoken(item.value)).length;
  const labels = new Set(pairs.map(item => fold(item.label))).size;
  return sentences * 2 > pairs.length || (pairs.length >= 4 && labels / pairs.length < 0.6);
}

// The status block of a reply, if it has one: at least three different
// lines. Repeated labels ("AUTHORITY") become one line with every value.
export function findStatusBlock(text) {
  const best = statusRuns(visibleLines(text)).filter(run => !run.script).map(run => ({ run, lines: merged(run.pairs) })).filter(item => item.lines.length >= 3)
    .sort((a, b) => b.lines.length - a.lines.length)[0];
  return best ? { title: best.run.title || '', lines: best.lines.slice(0, 24) } : null;
}
const trimStop = value => /\.\.$/.test(value) ? value : value.replace(/[.;,]+$/, '').trim() || value;
function merged(pairs) {
  const lines = [], seen = new Map();
  for (const item of pairs) {
    const key = (item.path ? '→' : '') + fold(item.label);
    if (!fold(item.label)) continue;
    const known = seen.get(key);
    if (known) { const value = trimStop(item.value); if (!known.value.split(' · ').includes(value)) known.value = `${known.value} · ${value}`; continue; }
    // "Day: 418." reads as "418": a closing stop or comma is not part of the value.
    const value = trimStop(item.value);
    const line = { label: item.label, value, ...(item.path ? { path: true } : {}) };
    seen.set(key, line); lines.push(line);
  }
  return lines;
}

// What a reply's status block says for each listed line ({ label, path }),
// read from the run of status lines that holds most of them.
export function readStatusValues(text, items = []) {
  const wanted = (Array.isArray(items) ? items : []).filter(item => item && typeof item.label === 'string' && fold(item.label));
  if (!wanted.length) return [];
  const keyOf = item => (item.path ? '→' : '') + fold(item.label);
  const keys = new Set(wanted.map(keyOf));
  let best = null, score = 0;
  for (const run of statusRuns(visibleLines(text))) {
    if (run.script) continue;
    const lines = merged(run.pairs);
    const hits = lines.filter(line => keys.has(keyOf(line))).length;
    // One stray "Mood: grim." in the prose, or a letter's "Date:" header, is
    // not the status block: with two or more lines listed, the run needs two
    // of them; with one, it needs three lines of its own.
    if (wanted.length >= 2 ? hits < 2 : hits < 1 || lines.length < 3) continue;
    if (hits > score) { best = lines; score = hits; }
  }
  if (!best) return [];
  const byKey = new Map(best.map(line => [keyOf(line), line.value]));
  return wanted.map(item => ({ label: item.label, path: item.path === true, value: byKey.get(keyOf(item)) ?? null })).filter(item => item.value !== null);
}
