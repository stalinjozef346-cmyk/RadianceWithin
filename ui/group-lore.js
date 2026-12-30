// Finds what a lorebook says about one organization. native-group-lore.js brings the entries.
// Pure: no DOM, no host.
const LENGTH = 260;
const plain = text => String(text ?? '').replace(/<[^<>]{1,80}>|\*+|__+|`+|^#{1,6}\s+/gm, ' ').replace(/\s+/g, ' ').trim();
const fold = text => String(text ?? '').normalize('NFKC').toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '');
// "The Moretti mafia" is found as "Moretti" too, but no word that any group has is a name.
const COMMON = new Set('the a an of in at from and all people members member group guild order gang mafia clan family house company army guards guard watch knights council court cult faction organization organisation syndicate cartel party camp union royal city town village local residents villagers merchants nobles'.split(' '));
const clip = text => text.length > LENGTH ? `${text.slice(0, LENGTH - 1).replace(/\s+\S*$/, '')}…` : text;

// How well an entry's name or one of its keys fits: 3 for the same name, 2 for a key, 1 for a longer name that has it.
function fitOf(entry, name) {
  const title = fold(entry.comment), keys = (Array.isArray(entry.key) ? entry.key : []).filter(key => typeof key === 'string' && !/^\/.*\/[a-z]*$/i.test(key)).map(fold);
  if (title === name) return 3;
  if (keys.includes(name)) return 2;
  return ` ${title} `.includes(` ${name} `) ? 1 : 0;
}
export function loreAbout(group, entries) {
  const full = fold(group), own = full.split(' ').filter(word => word.length > 2 && !COMMON.has(word)).join(' ');
  if (!full) return '';
  for (const name of new Set([full, own])) {
    if (!name) continue;
    let best = null, fit = 0;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || entry.disable === true || typeof entry.content !== 'string' || !entry.content.trim()) continue;
      const now = fitOf(entry, name);
      // A key opens many an entry; the one that speaks of it first is about it.
      if (now > fit) { best = entry; fit = now; if (fit === 3) break; }
    }
    if (!best) continue;
    const text = plain(best.content), at = fold(text).includes(name) ? text.split(/(?<=[.!?:])\s+/).findIndex(sentence => fold(sentence).includes(name)) : -1;
    // Named after it, the entry opens with what it is; in any other, the sentence that names it says so.
    if (fit === 3 || at === 0) return clip(text);
    if (at > 0) return clip(text.split(/(?<=[.!?:])\s+/).slice(at).join(' '));
  }
  return '';
}
