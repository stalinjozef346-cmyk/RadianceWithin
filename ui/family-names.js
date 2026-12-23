// Whether two names in a family mean the same person. Relatives share a family
// name, so a shared word alone says little: "Lord Stark" is not "Lady Stark",
// "Robert Jr." is not "Robert", and "Mrs. Natsuki" may be anybody's mother.
const MALE = new Set('mr mister sir lord duke count baron king prince emperor marquis marquess viscount earl father uncle grandpa grandfather brother papa'.split(' '));
const FEMALE = new Set('mrs ms miss lady dame duchess countess baroness queen princess empress marchioness viscountess madam madame mistress mother aunt auntie granny grandma grandmother sister mama'.split(' '));
const TITLES = new Set([...MALE, ...FEMALE, ...'master captain commander general colonel major sergeant lieutenant chief knight doctor dr professor prof instructor teacher saint st bishop archbishop priest priestess margrave capt lt sgt'.split(' ')]);
// Offices one person hardly holds at once: Captain Voss is not Dr. Voss, and
// Prince Aldric is not King Aldric. Other titles say only how somebody is addressed.
const OFFICES = new Map(Object.entries({ arms: 'captain commander general colonel major sergeant lieutenant capt lt sgt', learned: 'doctor dr professor prof instructor teacher', church: 'bishop archbishop priest priestess', ruler: 'king queen emperor empress', heir: 'prince princess' }).flatMap(([office, names]) => names.split(' ').map(name => [name, office])));
const HONORIFICS = new Set('san sama kun chan dono senpai sensei'.split(' '));
const PARTICLES = new Set('the of and van von de der den la le da di du del'.split(' '));
const OLD = new Set(['old', 'elder', 'older', 'senior', 'sr', 'snr']), YOUNG = new Set(['young', 'younger', 'little', 'small', 'junior', 'jr', 'jnr']), NUMBERS = new Set(['ii', 'iii', 'iv']);
const words = name => String(name ?? '').normalize('NFKD').replace(/([a-z])[\u0300-\u036f]+/gi, '$1').normalize('NFC').toLowerCase().replace(/[’']s$/, '').replace(/[’']/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(polite);
// 太郎さん, 李伟先生 and 민준씨 are written in one piece with the polite ending.
const polite = word => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(word) ? word.replace(/^(.+?)(?:さん|さま|様|ちゃん|くん|殿|先生|先輩|せんせい|せんぱい|小姐|女士)$/u, '$1').replace(/^(.{2,})(?:씨|님)$/u, '$1') : word;
// The halves of a first name such as Anna-Lena, which is neither Anna nor Lena.
const LINKS = new Set('al el abd bin ben ibn bint'.split(' '));
function doubled(name) {
  const tokens = String(name ?? '').trim().split(/\s+/).filter(token => !TITLES.has(words(token)[0])), result = new Set();
  tokens.forEach((token, n) => {
    if (!/\p{L}[-‐‑]\p{L}/u.test(token) || (n && n === tokens.length - 1)) return;
    const parts = words(token).filter(word => !HONORIFICS.has(word));
    if (parts.length > 1 && parts.every(part => part.length > 2 && !LINKS.has(part))) for (const part of parts) result.add(part);
  });
  return result;
}

export function nameParts(name) {
  const all = words(name), core = [...all];
  // 王先生 is not 王女士.
  let sex = /.先生$/u.test(String(name ?? '').trim()) ? 'm' : /.(?:小姐|女士)$/u.test(String(name ?? '').trim()) ? 'f' : '', age = '', number = '', junior = false, titled = false, surnamed = false, office = '';
  while (core.length > 1) {
    const last = core.at(-1);
    if (HONORIFICS.has(last)) core.pop();
    else if (NUMBERS.has(last)) { number = last; core.pop(); }
    else if (/^(?:jr|junior|jnr|sr|senior|snr)$/.test(last) || (core.at(-2) === 'the' && (OLD.has(last) || YOUNG.has(last)))) { age = OLD.has(last) ? 'old' : 'young'; junior = age === 'young'; core.pop(); if (core.at(-1) === 'the') core.pop(); }
    else break;
  }
  while (core.length > 1) {
    const first = core[0];
    if (TITLES.has(first)) { titled = true; office ||= OFFICES.get(first) || ''; surnamed ||= /^(?:mr|mrs|ms|miss|mister)$/.test(first); sex ||= MALE.has(first) ? 'm' : FEMALE.has(first) ? 'f' : ''; }
    else if (OLD.has(first) || YOUNG.has(first)) age ||= OLD.has(first) ? 'old' : 'young';
    else if (first !== 'the') break;
    core.shift();
  }
  const own = core.filter(word => !PARTICLES.has(word));
  return { core: own.length ? own : core, sex, age, number, junior, titled, surnamed, office };
}
// How a said name relates to a known one: 'same', 'shorter' (it leaves words
// out), 'longer' (it adds some), or '' for somebody else. `weak`: a title and a
// family name against a full name, which could be any member of that house.
// `marked`: only one of the two is a junior or carries a number.
export function compareNames(said, known) {
  const a = nameParts(said), b = nameParts(known), none = { how: '', weak: false, marked: false };
  if (!a.core.length || !b.core.length || (a.sex && b.sex && a.sex !== b.sex) || (a.age && b.age && a.age !== b.age) || (a.number && b.number && a.number !== b.number)) return none;
  const inB = a.core.every(word => b.core.includes(word)), inA = b.core.every(word => a.core.includes(word)), marks = part => Number(part.junior) + Number(!!part.number), more = marks(a) - marks(b);
  if ((!inA && !inB) || (a.office && b.office && a.office !== b.office && Math.min(a.core.length, b.core.length) === 1)) return none;
  if (inA && inB) return { how: more > 0 ? 'longer' : more < 0 ? 'shorter' : 'same', weak: false, marked: more !== 0 };
  const [short, long] = inB ? [a, b] : [b, a];
  if (short.core.length === 1 && doubled(inB ? known : said).has(short.core[0])) return none;
  return { how: inB ? 'shorter' : 'longer', weak: short.titled && short.core.length === 1 && long.core.at(-1) === short.core[0], marked: more !== 0 };
}
// A word that at least two different longer names share: most likely a family name.
export function isHouseName(word, names) {
  const full = new Set(names.map(name => nameParts(name).core).filter(core => core.length > 1 && core.includes(word)).map(core => core.join(' ')));
  return full.size > 1;
}
