// Who a color belongs to, which speakers a reply is told about, and which colors are
// still free. Shared by story replies (native-dialogue.js) and the Dialogue Colors page.
import { compareNames, nameParts } from './family-names.js';

export const SPEAKER_LIMITS = Object.freeze({ prompt: 24, name: 100, free: 4 });
export const isHex = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const squash = value => String(value ?? '').replace(/\s+/g, ' ').trim();
export const foldSpeaker = name => squash(name).toLowerCase().replace(/^the\s+/, '');
// What somebody is, not who: "Bandit" and "Bandit Leader" are two people.
const ROLES = new Set(`man men woman women boy girl child children kid person people stranger traveler traveller passerby figure voice crowd someone somebody everyone male female lad youth beggar
guard guards guardsman watchman sentry soldier soldiers warrior fighter knight squire archer mage wizard witch sorcerer cleric healer nurse medic assassin thief thug thugs robber bandit bandits pirate raider brute mercenary hunter adventurer rogue ranger cultist acolyte monk nun
leader boss chief captain commander general king queen prince princess lord lady master mistress elder noble nobleman noblewoman officer official clerk agent detective policeman cop driver pilot
merchant trader shopkeeper vendor seller peddler innkeeper barkeep bartender barmaid tavernkeeper waiter waitress cook chef baker butcher smith blacksmith farmer fisherman miner carpenter servant maid butler steward messenger courier coachman stablehand gardener customer patron host hostess receptionist secretary student teacher professor doctor scholar librarian apprentice assistant villager townsman peasant slave prisoner
goblin orc ogre troll elf dwarf demon devil angel spirit ghost skeleton zombie vampire dragon golem slime beast monster creature wolf dog cat bird robot android machine system narrator computer clone twin sister brother mother father son daughter wife husband
mężczyzna kobieta chłopiec dziewczyna dziecko strażnik żołnierz kupiec bandyta karczmarz kowal wieśniak nieznajomy głos rycerz służąca kapitan przywódca`.split(/\s+/).map(word => nameParts(word).core[0]));
const JOINED = /\s(?:and|&|\+|i|oraz|und|et|y)\s|[&/+,、，・]/iu;
const unnamed = name => /^(?:the|an?|some|one|another)\s/i.test(name) || !/\p{Lu}|\p{Lo}/u.test(name);
export function sameSpeaker(a, b) {
  if (foldSpeaker(a) === foldSpeaker(b)) return true;
  if (JOINED.test(squash(a)) || JOINED.test(squash(b))) return false;
  const { how, weak, marked } = compareNames(a, b);
  if (!how || weak || marked || unnamed(squash(a)) || unnamed(squash(b))) return false;
  // "Julius" is Julius Juukulius, but "Stark" may be any Stark, and a guard any guard.
  const [short, long] = [a, b].map(name => nameParts(name).core).sort((x, y) => x.length - y.length);
  if (how === 'same') return !short.every(word => ROLES.has(word));
  return !short.some(word => ROLES.has(word)) && !long.some(word => !short.includes(word) && ROLES.has(word)) && !(short.length === 1 && long.at(-1) === short[0]);
}
// The one entry a name means: the same words first, else the only one it fits. "Natsuki"
// fits two Natsukis, so it is neither.
export function findSpeaker(name, rows) {
  const said = foldSpeaker(name);
  if (!said) return null;
  const exact = rows.find(row => foldSpeaker(row.name) === said);
  if (exact) return exact;
  const close = rows.filter(row => sameSpeaker(name, row.name));
  return close.length === 1 ? close[0] : null;
}

const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
// How different two colors look (a weighted distance, 0 to about 765).
export function colorDistance(a, b) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b), mean = (r1 + r2) / 2;
  return Math.sqrt((2 + mean / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - mean) / 256) * (b1 - b2) ** 2);
}
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l), part = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`.toUpperCase();
}
const shades = light => (light ? [[.62, .34], [.45, .42]] : [[.78, .74], [.55, .66]]).flatMap(([s, l]) => Array.from({ length: 24 }, (_, n) => hsl(n * 15, s, l)));
const DARK = shades(false), LIGHT = shades(true);
// A few colors far from every one in use, easy to read on the page they stand on.
export function freeColors(used, { light = false, count = SPEAKER_LIMITS.free } = {}) {
  const near = used.filter(isHex), picked = [];
  if (!near.length) return [];
  const pool = light ? LIGHT : DARK;
  while (picked.length < count) {
    let best = null, most = -1;
    for (const color of pool) {
      const gap = Math.min(...[...near, ...picked].map(other => colorDistance(color, other)));
      if (gap > most) { most = gap; best = color; }
    }
    if (!best || most < 40) break;
    picked.push(best);
  }
  return picked;
}
// The words that tell one speaker, to see whether a text names them.
export const tellingWords = name => nameParts(name).core.filter(word => word.length > 2 || /[^\x00-\x7f]/.test(word));
