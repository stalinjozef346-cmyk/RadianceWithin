// How models write a line of a hidden update when they do not keep to the form they were shown:
// quoted, numbered, under headings, in a table, with numbers in words. What every reader of such
// lines needs of it. Pure.
const ONES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const WORD = `(?:(?:${TENS.join('|')})(?:[ -](?:${ONES.slice(0, 9).join('|')}))?|${ONES.join('|')}|a hundred|one hundred|zero)`;
function wordNumber(word) {
  const [first, second = ''] = word.toLowerCase().split(/[ -]/), tens = TENS.indexOf(first);
  if (second === 'hundred') return 100;
  return first === 'zero' ? 0 : tens < 0 ? ONES.indexOf(first) + 1 : (tens + 2) * 10 + ONES.indexOf(second) + 1;
}
const SPELLED = new RegExp(`^${WORD}(?![\\p{L}\\d-])`, 'iu'), SPELLED_LAST = new RegExp(`(?<=[\\s:=])${WORD}$`, 'iu');
// "Affection twenty-five" as "Affection 25".
export const numberAtEnd = text => text.replace(SPELLED_LAST, word => String(wordNumber(word)));

const UP = /^(?:(?:plus|up|(?:has |have )?(?:increas(?:e[sd]?|ing)|ris(?:es?|en)|rose|rais(?:ed?|es)|gain(?:s|ed)?|goes up|went up|grew|grows|climbs?))(?:\s+by)?\s+|[▲△↑⬆🔼📈]\uFE0F?\s*)[+]?\s*/iu;
const DOWN = /^(?:(?:minus|down|(?:has |have )?(?:decreas(?:e[sd]?|ing)|falls?|fell|fallen|drop(?:s|ped)?|lower(?:s|ed)|los(?:es?|t)|goes down|went down|sinks?|sank))(?:\s+by)?\s+|[▼▽↓⬇🔽📉]\uFE0F?\s*)[-−–]?\s*/iu;
// "up 2", "increased by two", "▼ 1" and "+two" as "+2", "+2", "-1" and "+2"; anything else as it is.
export function signedStart(text) {
  const up = UP.exec(text), down = up ? null : DOWN.exec(text), said = up ?? down ?? /^[+\-−–]\s*(?=\p{L})/u.exec(text);
  if (!said) return text;
  const rest = text.slice(said[0].length), number = /^\d/.test(rest) ? rest : rest.replace(SPELLED, word => String(wordNumber(word)));
  return /^\d/.test(number) ? (up || !down && said[0][0] === '+' ? '+' : '-') + number : text;
}

// A line without what only decorates it: a quote mark, a heading's #, a bullet, bold, the bars of a table.
// Nothing a reply says in one line is longer than this, and a longer one must not stall a reader.
const LONGEST = 2400;
export const plainRow = line => bareRow(String(line ?? '').slice(0, LONGEST));
// The same for a line whose parts have limits of their own.
export function bareRow(line) {
  const text = String(line ?? '').replace(/<[^<>]*>/g, '').replace(/\s+/g, ' ');
  if (/^[\s|:=_*+-]*$/.test(text) && !/=/.test(text)) return '';
  return text.replace(/^\s*(?:[>#|]+\s*)*(?:(?:[-*•‣▪◦–]|\d+[.)])\s+)?(?:#+\s+)?/, '').replace(/\*+|__|`/g, '').replace(/\s*\|\s*$/, '').trim();
}
// Nobody in particular, in words a model puts where a name belongs.
const NOBODY = /^(?:no[ -]?(?:one|body)(?: else| new| yet| in particular)?|none|nothing|n\/?a|unknown|unnamed|undisclosed|not (?:applicable|known|yet known)|tbd|-+|\?+|niemand|keiner|nadie|ning[uú]n[oa]?|personne|aucune?|nessuno|ningu[ée]m|nikt|hiç ?kimse|никто|ніхто|誰も|なし|无|無|无人|没有人|沒有人|없음|아무도)$/iu;
export const isNobody = name => NOBODY.test(String(name ?? '').replace(/^[\s("'“‘\[]+|[\s)"'”’\].!]+$/g, ''));
// "No changes this reply.", "Nothing changed": a line that says there is nothing to say.
const NO_NEWS = /^\(?(?:(?:none|nothing|n\/?a|unchanged)(?: (?:new|this|here|yet|in this|for now|so far|changed|happened|to (?:report|note|add))\b[^:=|\d]{0,60})?|(?:the )?same(?: as (?:before|last time|above))?|no[ -]?(?:one|body)(?:\b(?=[^:.|]*\b(?:moved|changed|feels?|felt|new)\b)[^:=|\d]{0,80})?|no(?: (?:new|other|further|more|significant|notable|major|bond|relationship|family|fame|rival)s?)*(?: (?:changes?|updates?|news|rivals?|ties|couples|one new))\b[^:=|\d]{0,60})[.!)\s]*$/iu;
export const saysNoNews = line => NO_NEWS.test(line);
// A sum in words at the start: "five hundred gold" as "500 gold", "two thousand" as "2000", "a hundred and fifty" as "150".
const COUNT = new RegExp(`^(?:(?:about|around|roughly|some|over|up to|at least|almost|nearly)\\s+)?((?:(?:${TENS.join('|')}|${ONES.join('|')}|an?|half an?|hundreds?|thousands?|and)(?:[ -]|$))+)`, 'i');
export function spelledSum(text) {
  const match = COUNT.exec(text);
  if (!match) return text;
  let total = 0, part = 0, any = false;
  for (const word of match[1].toLowerCase().split(/[ -]+/).filter(Boolean)) {
    if (word === 'and' || word === 'a' || word === 'an' || word === 'half') continue;
    any = true;
    if (/^hundreds?$/.test(word)) part = (part || 1) * 100;
    else if (/^thousands?$/.test(word)) { total += (part || 1) * 1000; part = 0; } else part += wordNumber(word);
  }
  return any && !/\bhalf\b/i.test(match[1]) ? `${total + part} ${text.slice(match[0].length)}`.trim() : text;
}
// "Rumoured", "presumed", "not confirmed": a remark that takes back what it stands behind.
const UNSURE = /^(?:(?:only |just )?(?:a )?rumou?r|presumed|believed|supposed|suspected|assumed|reported|allegedly|alleged|apparently|unconfirmed|unproven|not (?:yet )?(?:confirmed|proven|certain|sure)|uncertain|unsure|maybe|perhaps|possibly|probably|likely|so they say)/i;
export const isUnsure = text => UNSURE.test(String(text ?? '').trim());
