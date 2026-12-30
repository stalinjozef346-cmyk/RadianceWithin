// What one reply did to what people know of you, for the notices under it: the red one for Infamy
// (ui/infamy-notice.js) and the green one for Fame (ui/fame-notice.js). A new title, what the whole
// world thinks, a nickname, deeds that got around or that only accomplices know of, rumors, a bounty,
// a public tie. It is found by comparing the records of Fame & Infamy before and after the reply, so
// nothing about it is asked for or kept twice. What divides people brings no line of its own, and
// neither does what criminals think of you: that is their standing with you (ui/renown.js).
// Pure: no DOM, no host. reputation-tracking.js projects the records and calls it.
import { FAME_TITLES, INFAMY_TITLES, fading, isFolkAbroad, isOrganization, isSettlement, isWorld, scoresOf, sideByName, sideOf, speaksOf, titleRank, worldStanding } from './renown.js';

export const TURN_KINDS = Object.freeze(['title', 'world', 'nickname', 'deeds', 'secret', 'rumors', 'bounty', 'tie']);
// The first title with a notice, on both sides; one small deed is no reason for one.
const FIRST_RANK = 2;
const TURNS_MAX = 40, LINES_MAX = 16, NAME_MAX = 120;

// ------------------------------------------------------------------- lines --
// Every wording, and what it needs. here: the people it speaks of are where the story is. place: they
// are people of a place, not an order or a circle. wide: the whole world knows.
// girls, men: who admires you. warm: the tie is admired, not only known. {who} is the group, {org} the
// organization, {name} the nickname, {title} the title. The lines have an order of their own, so a saved one keeps its number: add at the end.
export const SAYINGS = Object.freeze({
  deeds: [['Word among the people spreads about the things you’ve done.'], ['News about your recent course of action has caught up with the people.'], ['Conversations stop when you come near.', 'here'], ['The world knows what you did.', 'wide']],
  rumors: [['There are bad rumors circling around you.'], ['{who} are looking away from you and whispering between each other.', 'here'], ['There are bad rumors about you circling among {who}.', 'away']],
  bounty: [['You have a strange feeling of being followed.'], ['You feel people staring at you with odd intents.', 'here'], ['You feel like you’re being watched.'], ['A stranger looks at your face a moment too long.', 'here']],
  secret: [['You did something terrible. Nobody outside {who} knows yet.']],
  world: [['The whole world now sees you as {title}.']], goodWorld: [['The whole world now recognizes you as {title}.']],
  nickname: [['{who} now call you {name}.']], goodNickname: [['{who} now call you {name}.']],
  tie: [['{who} recognize you as a member of {org}.', 'narrow'], ['The world now brands you as an associate of {org}.', 'wide']],
  goodDeeds: [['The good things you’ve done have caught up with the people.'], ['Good news about you spreads like wildfire.'], ['The world seems better today.']],
  goodRumors: [['There is pleasant news surrounding you.'], ['{who} offer you smiles and waves.', 'here place'], ['Girls shyly avert their gaze from you.', 'here place girls'], ['Men offer you winks and adore you.', 'here place men'], ['Children run ahead of you, laughing in joy.', 'here place'], ['There is pleasant news surrounding you among {who}.', 'away']],
  goodBounty: [['You can feel hostile stares from the shadows.'], ['Shady figures look at you before going about their business.'], ['You feel like someone is watching your every move.']],
  goodTie: [['{who} recognize you as an associate of {org} and exchange good words about you with one another.', 'warm'], ['{who} invite you for tea.', 'warm here place'], ['The world knows you work for {org}.', 'wide'], ['{who} recognize you as an associate of {org}.', 'known narrow']],
});
export const sayingsOf = ({ kind, good }) => SAYINGS[good ? `good${kind[0].toUpperCase()}${kind.slice(1)}` : kind] ?? null;
// The next wording that fits after the one said last, so none comes twice in a row while another fits.
function nextSaying(line, has, last) {
  const all = sayingsOf(line), fits = all.map((_, index) => index).filter(index => (all[index][1] ?? '').split(' ').every(need => !need || has.has(need)));
  return fits.find(index => index > last) ?? fits[0];
}

// ------------------------------------------------------------------ names --
const FOLK = /^(?:people|folks?|residents?|citizens?|villagers?|townsfolk|townspeople|townsmen|inhabitants|locals|commoners|peasants|farmers|merchants|traders|vendors|shopkeepers|guests|patrons|knights|guards|guardsmen|watchmen|soldiers|sailors|mercenaries|adventurers|hunters|bandits|thieves|nobles|nobility|clergy|priests|monks|mages|students|teachers|servants|maids|workers|refugees|travell?ers|onlookers|bystanders|witnesses|elders|children|members|worshippers|cultists|dwellers|beggars|orphans|regulars|customers|passengers|candidates|followers|fans|supporters|classmates|schoolmates|colleagues|co-?workers|neighbou?rs|friends|allies|enemies|pirates|smugglers|thugs|gangsters|criminals|prisoners|slaves|pilgrims|nuns|sisters|brothers|healers|doctors|nurses|scholars|smiths|craftsmen|fishermen|men|women|noble(?:men|women)|officers|officials|troops|rebels|crowds|elves|dwarves|goblins|demi-?humans|beastfolk|shinobi|ninjas?|samurai|brokers|associates|henchmen|enforcers|lieutenants|accomplices|dealers|informants|agents|clerks|receptionists|players|viewers|watchers|spectators|users|streamers|reporters|journalists|detectives|policemen|cops|marines|rangers|raiders|colonists|settlers|islanders|disciples|inmates|crewmates|survivors|scavengers|nomads|miners)$/i;
// Names that need "the" before them: the Adventurers' Guild, the capital.
const NEEDS_THE = /\b(?:guild|order|watch|guard|church|cult|clan|faction|army|company|court|council|crew|gang|syndicate|academy|school|police|agency|association|alliance|union|party|camp|corps|patrol|garrison|division|fleet|caravan|pack|temple|tribe|militia|household|staff|family|slums?|market|district|quarter|quarters|docks|domain|region|province|empire|kingdom|capital|neighbou?rhood|underworld|public|press|group|familia|leadership|playerbase|fanbase|community|network|organi[sz]ation|black market|mafia|cartel|yakuza|mob|triad|brotherhood|sisterhood|government|ministry|legion|senate|league|department|bureau|office|service|force|navy|battalion|regiment|brigade|squad|unit|team|club|society|sect|resistance|federation|republic|corporation|institute|inquisition|[a-z]{1,3}pd|fbi|cia|dea)$/i;
// A place without a name of its own, or named after its kind: "the village", "the City of Priestella".
const PLAIN_PLACE = /^(?:village|town|city|mansion|manor|castle|palace|estate|inn|tavern|harbou?r|port|island|sanctuary)$|^(?:village|town|city|house|isle|island|port|land)\s+of\s/i;
// "Emilia's camp" and "Captain Holt's men" are somebody's own; "Witch's Cult" and "Adventurers' Guild" are what they are called.
const OWNED = /^(?:(?:(?!of\s)\S+\s){0,2}?(?!(?:witch|king|queen|knight|merchant|thief|hunter|lord|emperor|dragon|adventurer|sinner|god|devil|demon|captain|elder|mansion|manor|castle|village|town|city|capital|kingdom|guild|church|academy|school|sheriff|attorney|mayor|governor|president|prosecutor)['’]s\b)\S+['’]s|my|his|her|their|our)\s/i;
// The words that say what it is: "Order" of "Order of the Silver Rose".
const headOf = name => name.split(/\s+(?:of|at|in|on|from|near|around|who|that)\s/i)[0];
// "The whole village", "the local police".
const isPlain = name => /^(?:whole|entire|local|nearby|neighbou?ring|surrounding|rest)\s/i.test(name);
const withThe = name => /^the\s/i.test(name) ? `the ${name.slice(4)}` : (NEEDS_THE.test(headOf(name)) || PLAIN_PLACE.test(name) || isPlain(name)) && !OWNED.test(name) && !/^house\s(?!of\s)/i.test(name) ? `the ${isPlain(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name}` : name;
// An organization inside a sentence: "the Royal Knights", "the Witch's Cult", "House Astrea".
const nameOf = name => [name, headOf(name)].some(part => FOLK.test(part.split(/\s+/).at(-1))) && !/^the\s/i.test(name) && !OWNED.test(name) ? `the ${name}` : withThe(name);
export const listed = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
// A group inside a sentence, always more than one person: "the Arlam villagers", "the people of Arlam Village".
export function peopleOf(name) {
  if (/^the public$/i.test(name)) return 'people everywhere';
  if (isFolkAbroad(name)) return name;
  const plain = name.replace(/^the\s+/i, ''), head = headOf(plain), last = head.split(/\s+/).at(-1);
  if (!FOLK.test(last)) return `the people of ${withThe(name)}`;
  return OWNED.test(plain) ? plain : `the ${head === last || isPlain(plain) ? plain.charAt(0).toLowerCase() + plain.slice(1) : plain}`;
}

// ------------------------------------------------------------- comparing --
// Which notice a record can cause, on which side, and with which groups. An unknown doer, or a masked one, is not
// known to be you. groups: the audiences by id.
function newsOf(record, groups) {
  if (record.attribution !== 'identified' || record.certainty === 'debunked') return null;
  const reached = record.audienceIds.filter(id => groups.has(id)), ordinary = reached.filter(id => sideOf(groups.get(id)) !== 'criminal');
  if (record.kind === 'bounty') return record.bounty.status === 'active' && record.certainty === 'confirmed' ? { kind: 'bounty', good: record.bounty.side === 'enemies', reached } : null;
  if (record.kind === 'profile') {
    const { organization, side = sideByName(organization ?? '') } = record.profile, warm = record.impact === 'positive';
    // An ordinary tie is no bad news: the green notice names it without the good words. One with criminals is.
    return record.impact === 'mixed' || !organization || !ordinary.length ? null : { kind: 'tie', good: warm || (record.impact !== 'negative' && side !== 'criminal'), warm, organization, reached: ordinary };
  }
  // Those who wanted a bad deed done think well of it, and nobody else has heard.
  if (record.kind === 'deed' && record.public === 'bad' && record.impact === 'positive' && reached.length && reached.every(id => isOrganization(groups.get(id)) || !ordinary.includes(id))) return { kind: 'secret', good: false, reached };
  const at = side => ordinary.filter(id => speaksOf(record, groups.get(id)) === side), bad = at('infamy'), told = bad.length ? bad : at('fame');
  return told.length ? { kind: record.certainty === 'confirmed' ? 'deeds' : 'rumors', good: !bad.length, reached: told } : null;
}
// What is known at one moment, small enough to take before and after each reply.
const markOf = ({ kind, impact, public: said, significance, certainty, attribution, bounty, profile, audienceIds }) => [kind, impact, said, significance, certainty, attribution, bounty?.status, bounty?.side, profile?.organization, profile?.side, audienceIds].join('|');
export function namesNow(records, audiences) {
  return { records: records.map(record => ({ ...record, audienceIds: [...record.audienceIds] })), marks: new Map(records.map(record => [record.id, markOf(record)])), nicknames: new Map(audiences.map(group => [group.id, group.nickname?.text ?? ''])) };
}
// A group is told of on one side in one reply: the higher title, and of two alike the bad one. Before 0.6.17 a
// deed that divided a group brought both, and saved replies still have them: such a green title has no good deed beside it.
const oneSide = lines => {
  const rank = line => (line.good ? FAME_TITLES : INFAMY_TITLES).indexOf(line.title), did = lines.some(line => line.kind === 'deeds' && line.good);
  const isOver = (other, line) => !other.good === !line.good ? rank(other) > rank(line) || (rank(other) === rank(line) && lines.indexOf(other) < lines.indexOf(line)) : other.good ? did && rank(other) > rank(line) : !did || rank(other) >= rank(line);
  return lines.filter(line => line.kind !== 'title' || !lines.some(other => other !== line && other.kind === 'title' && other.group === line.group && isOver(other, line)));
};
// The lines with every group as it is called now, by any name it has or had.
const bareName = text => text.toLowerCase().replace(/^(?:the )?(?:people of )?(?:the )?/, '');
export function renamedTurns(turns, audiences) {
  const names = new Map([...audiences.flatMap(({ name, also = [] }) => also.map(own => [own, name])), ...audiences.map(({ name }) => [name, name])].map(([own, name]) => [bareName(own), peopleOf(name)]));
  return turns.map(turn => ({ ...turn, lines: oneSide(turn.lines.map(line => line.kind === 'secret' ? line : ({ ...line, group: names.get(bareName(line.group)) ?? line.group }))) }));
}
// What changed from one moment to a later one, line by line; [] for nothing.
// audiences: the groups. now: the story time. isHere(group): whether the story is where that group is.
// admirers: 'girls', 'men' or ''. turns: what earlier replies did, for the wording.
export function turnLines(before, after, audiences, { now = '', isHere = () => false, admirers = '', turns = [] } = {}) {
  const lines = [], groups = new Map(audiences.map(item => [item.id, item])), isNew = record => before.marks.get(record.id) !== after.marks.get(record.id);
  const changed = after.records.filter(isNew), was = new Map(before.records.map(record => [record.id, record])), touched = new Set([...changed, ...changed.map(record => was.get(record.id)).filter(Boolean)].flatMap(record => record.audienceIds));
  if (changed.length) {
    // Both are counted for the same day, so what faded meanwhile is no news and a title that comes back is.
    const fades = [before, after].map(moment => fading(moment.records, now)), sides = [['infamy', INFAMY_TITLES, false], ['fame', FAME_TITLES, true]];
    const rises = (from, to, side) => titleRank(to[side]) >= FIRST_RANK && titleRank(to[side]) > titleRank(from[side]);
    const near = [...touched].map(id => groups.get(id)).filter(group => group && !isWorld(group) && sideOf(group) !== 'criminal').map(group => [group, scoresOf(before.records, group, fades[0]), scoresOf(after.records, group, fades[1])]);
    for (const [side, titles, good] of sides) for (const [group, from, to] of near) {
      // An organization that trusts you all the same does not see you as Distrusted.
      if (rises(from, to, side) && !(isOrganization(group) && (good ? to.standing < 0 : to.standing > 0))) lines.push({ kind: 'title', ...(good ? { good } : {}), group: peopleOf(group.name), title: titles[titleRank(to[side])] });
    }
    if (near.some(([group]) => isSettlement(group)) || changed.some(record => record.significance === 'legendary')) {
      const [from, to] = [before, after].map((moment, index) => worldStanding(audiences, moment.records, fades[index]));
      for (const [side, titles, good] of sides) if (rises(from, to, side)) lines.push({ kind: 'world', ...(good ? { good } : {}), group: 'people everywhere', title: titles[titleRank(to[side])], say: 0 });
    }
  }
  for (const group of audiences) if (group.nickname?.text && group.nickname.text !== (before.nicknames.get(group.id) ?? '')) lines.push({ kind: 'nickname', ...(group.nickname.good ? { good: true } : {}), group: peopleOf(group.name), name: group.nickname.text, say: 0 });
  // What anybody else has heard of too is no secret.
  const isOut = record => after.records.some(item => item.eventId === record.eventId && item.audienceIds.some(id => groups.has(id) && sideOf(groups.get(id)) !== 'criminal' && !(isOrganization(groups.get(id)) && item.impact === 'positive')));
  const isWide = ids => ids.some(id => isWorld(groups.get(id))), heard = new Map();
  const say = (line, ids, more = []) => {
    const near = ids.map(id => groups.get(id)).filter(isHere), who = near.find(group => group.kind === 'place') ?? near[0], wide = isWide(ids);
    const last = [...turns, { lines }].flatMap(turn => turn.lines).findLast(item => item.kind === line.kind && !!item.good === !!line.good)?.say ?? -1;
    const saying = nextSaying(line, new Set([who ? 'here' : 'away', who?.kind === 'place' && 'place', wide ? 'wide' : 'narrow', admirers, ...more]), last);
    if (saying !== undefined) lines.push({ ...line, say: saying, group: peopleOf((who ?? groups.get(ids[0])).name) });
  };
  for (const record of changed) {
    const news = newsOf(record, groups), known = was.has(record.id) ? newsOf(was.get(record.id), groups) : null;
    if (!news) continue;
    const { kind, good, warm, organization, reached } = news;
    // Somebody doubting a deed that was certain is no new rumor.
    if (kind === 'rumors' && known?.kind === 'deeds' && known.good === good) continue;
    const fresh = reached.filter(group => !(known?.kind === kind && known.good === good && known.reached.includes(group)));
    if (!fresh.length) continue;
    if (kind === 'tie') say({ kind, ...(good ? { good } : {}), organization: nameOf(organization) }, fresh, [warm ? 'warm' : 'known']);
    // Everybody who does know is named: the rivals of the family too, who were told of it.
    else if (kind === 'secret') { if (!isOut(record)) { const all = [...new Set([...reached, ...after.records.filter(item => item.eventId === record.eventId).flatMap(item => item.audienceIds)])].filter(id => groups.has(id)).map(id => nameOf(groups.get(id).name)); lines.push({ kind, group: listed(all.length > 3 ? [...all.slice(0, 2), `${all.length - 2} other groups`] : all), say: 0 }); } }
    else heard.set(`${good}${kind}`, { line: { kind, ...(good ? { good } : {}) }, ids: new Set([...heard.get(`${good}${kind}`)?.ids ?? [], ...fresh]) });
  }
  for (const { line, ids } of heard.values()) say(line, [...ids]);
  return oneSide(lines).sort((a, b) => !!a.good - !!b.good || TURN_KINDS.indexOf(a.kind) - TURN_KINDS.indexOf(b.kind)).slice(0, LINES_MAX);
}

// What the persona says of its own gender: 'he', 'she' or ''. "Non-binary" is an answer too, and another
// person's "a kind girl" is none where the text goes on with "he".
function sexIn(text) {
  for (const label of ['gender', 'pronouns?', 'sex']) {
    const [, mark, value] = new RegExp(`\\b${label}\\b(["'*)\\]]*\\s*[:=(\\[>|]\\W*|\\W{1,8})([^\\n.;)\\]}<"]{0,60})`, 'i').exec(text) ?? [], stated = /[:=([>|]/.test(mark ?? '');
    const said = (stated ? /^(?:f|m)\b|\b(?:(?:fe)?male|man|boy|he|woman|girl|she|they|none|non-?binary|gender-?(?:fluid|queer|less)|agender)\b/i : /^(?:(?:fe)?male|man|boy|he|woman|girl|she)\b/i).exec(value ?? '')?.[0].toLowerCase();
    if (said) return /^(?:f|female|woman|girl|she)$/.test(said) ? 'she' : /^(?:they|non|gender|agender)/.test(said) ? '' : 'he';
    if (stated && label !== 'sex') return '';
  }
  const male = /\b(?:male|man|boy)\b/i.test(text), female = /\b(?:female|woman|girl)\b/i.test(text), first = /\b(?:(he|him|his|himself)|she|hers?|herself)\b/i.exec(text);
  return male === female || /\b(?:non-?binary|gender-?(?:fluid|queer)|agender|they\/them)\b/i.test(text) || (first && !!first[1] !== male) ? '' : male ? 'he' : 'she';
}
// Whether a girl may be under 18. Only an age that is said counts as grown up; without one, any number that
// could be her age does not. The line it keeps away is missed less than it would hurt.
function mayBeMinor(said) {
  const text = said.replace(/(\d)[.,](?=\d{3}\b)/g, '$1');
  const ages = [...text.matchAll(/\bage[ds]?\b(?:\W|\b(?:is|about|around|only|just|roughly|nearly|almost|looks?|appears?|seems?)\b){0,8}(\d{1,4})|\byears?\W{0,4}(\d{1,3})\b|\b(\d{1,4})\W{0,2}(?:years?\b|yrs?\b|y\W?o\b)|\b(?:is|am|i['’]m|turn(?:s|ed|ing)|looks?|appears?|seems?)\s+(?:[a-z]+\s+){0,2}(\d{1,3})\b(?!\s?(?:['’.]|f(?:ee|oo)?t))|[,(|]\s*(\d{1,2})\s*(?=[,)|]|$)/gi)].map(match => Number(match.slice(1).find(Boolean)));
  return ages.some(age => age < 18) || (!ages.length && /(?<![\d.,'’])(?:[1-9]|1[0-7])(?![\d'’]|[.,]\d)/.test(text))
    || /\b(?:(?:pre-?)?teen\w*|tween|underage|minor|child|kid|loli|(?:little|young) girl|school-?girl|(?:high|middle|elementary|primary)[ -]school(?:er|girl| student)|(?:thir|four|fif|six|seven)teen|(?:five|six|seven|eight|nine|ten|eleven|twelve)[ -]years?[ -](?:old|of age))\b/i.test(text);
}
// Who admires the player: by the pronouns on the Settings page ('he', 'she', 'they' or ''), and
// without them by what the persona says. '' when neither tells, and for a girl who is not grown up.
export function admirersOf(pronouns, persona = '') {
  const text = String(persona ?? '').slice(0, 20000).normalize('NFKC'), sex = pronouns || sexIn(text);
  return sex === 'he' ? 'girls' : sex === 'she' && !mayBeMinor(text) ? 'men' : '';
}

// ---------------------------------------------------------------- keeping --
// Once a reply is taken into the stored records it is no longer compared, so its lines are kept, by the reply's key.
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const short = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
export function normalizeTurns(value, isKey = () => true) {
  const turns = [];
  for (const turn of Array.isArray(value) ? value : []) {
    if (!isRecord(turn) || typeof turn.key !== 'string' || !isKey(turn.key) || !Array.isArray(turn.lines)) continue;
    const lines = turn.lines.filter(line => isRecord(line) && TURN_KINDS.includes(line.kind) && short(line.group)).slice(0, LINES_MAX).map(({ kind, good, group, title, organization, name, say }) => ({
      kind, ...(good === true ? { good } : {}), group: short(group), ...((good === true ? FAME_TITLES : INFAMY_TITLES).includes(title) ? { title } : {}), ...(short(organization) ? { organization: short(organization) } : {}), ...(short(name) ? { name: short(name) } : {}), ...(Number.isSafeInteger(say) ? { say } : {}) }))
      .filter(line => line.kind === 'title' ? line.title : sayingsOf(line)?.[line.say] && (line.kind !== 'tie' || line.organization) && (line.kind !== 'nickname' || line.name) && (line.kind !== 'world' || line.title));
    if (lines.length) turns.push({ key: turn.key, lines: oneSide(lines) });
  }
  return turns.slice(-TURNS_MAX);
}
