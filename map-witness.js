// Room geometry is a stronger claim than a verbatim substring. The map accepts
// an unambiguous standalone statement in public prose, in addition to the
// request receipt. Other World State observations retain their usual rules.
const speech = /["“”«»]|(?:^|[\s([])['‘]|['’](?:$|[\s),.!?:;])/u;
const ambiguousContext = /\b(?:if|unless|might|would|could|suppos\w*|hypothet\w*|imagin\w*|dream\w*|flashback|reminisc\w*|recall\w*|remember\w*|pretend\w*|rumou?r\w*|speculat\w*|fictional|example|tutorial|quotation|translat\w*|thought|ooc)\b/iu;
const otherMovement = /\byou\s+(?:are\s+(?:outdoors|outside|inside|in\b)|(?:re)?enter(?:ed)?\b|leav(?:e|ing)\b|left\b|exit(?:ed)?\b|(?:walk|step|move)(?:ped|d|ed)?\s+(?:in|into|out|to|away)\b)/iu;
const bare = text => text.trim().replace(/\.$/u, '');
export const locationLabel = text => bare(text).replace(/^(?:Current location|Location): /u, '');

export function readIndoorPair(text) {
  const line = locationLabel(text);
  let match = /^(?:(?:you are|you stand) )?inside (.+?), in (.+)$/iu.exec(line);
  if (match) return { building: match[1], room: match[2], explicit: true };
  match = /^(?:you are in|you enter|you entered|you step into|you stepped into) (.+?) (?:inside|of) (.+)$/iu.exec(line);
  if (match) return { room: match[1], building: match[2], explicit: true };
  match = /^(.+?) (?:\/|—) (.+)$/u.exec(line);
  return match ? { building: match[1], room: match[2], explicit: false } : null;
}

export function isMapLocationWitness(prose, quote, value) {
  if (speech.test(prose) || ambiguousContext.test(prose)) return false;
  const quoted = bare(quote);
  const place = locationLabel(quote);
  if (bare(value) !== place) {
    const pair = readIndoorPair(place);
    const normalize = label => label.normalize('NFC').replace(/^the\s+/iu, '').toLowerCase();
    const allowed = pair ? [pair.building,pair.room] : ['outside','outdoors'];
    if (!allowed.some(label => normalize(label) === normalize(value))) return false;
  }
  const sentences = prose.split(/(?<=[.!?])\s+|[\r\n]+/u).map(line => line.trim()).filter(Boolean);
  const index = sentences.findIndex(line => bare(line) === quoted);
  if (index < 0 || /[:;]$/u.test(sentences[index - 1] ?? '')) return false;
  return !sentences.some((line, i) => i !== index && (bare(line) === quoted || otherMovement.test(line)));
}
