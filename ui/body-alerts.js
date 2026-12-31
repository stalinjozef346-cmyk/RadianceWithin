// Which replies have a Body State notice under them (ui/body-notice.js), how grave it is and what it
// says. It is told from the injuries the replies report anyway, compared before and after each reply,
// so the story is asked for nothing more. A notice comes only with a wound that is new, changes for the
// worse or gets graver, never as a reminder of one already told. A reply has one at most, for the worst of these.
// Pure: no DOM, no host. native-body.js reads the replies and calls it.
import { BODY_ORGANS, BODY_REGIONS, INJURY_LEVELS } from './body-state-model.js';
import { applyBodyReply, bodyCopy, careIn, conditionsOf, countedReplies, storedBody } from './body-tracking.js';
import { bloodTracker } from './blood-loss.js';

// How much blood is left, as a share of all of it, below which its loss alone counts as a stage.
export const BLOOD_BELOW = Object.freeze([[.6, 3], [.7, 2], [.85, 1]]);

const RANK = Object.fromEntries(INJURY_LEVELS.map((level, rank) => [level.id, rank]));
const PLACES = [...BODY_REGIONS.map(part => ({ ...part, kind: 'regions' })), ...BODY_ORGANS.map(part => ({ ...part, kind: 'organs' }))];
const HARM = ['bleeding', 'fracture', 'infection', 'poisoned', 'burn'], CARE = ['bandaged', 'healing', 'treated'];
// Nobody lives without one of these.
const VITAL = new Set(['head', 'thorax', 'stomach', 'brain', 'heart', 'liver', 'right_lung', 'left_lung']);
const INSIDE = /\binternal(?:ly)?\b[^.;]*\bbleed|\bbleed\w*\b[^.;]*\b(?:inside|internally)\b|\bha?emorrhag/i, OUT = /\bdislocat|\bout of (?:its |the |his |her |their |your )?(?:socket|joint|place)\b|\bpopped out\b/i, IN_AGAIN = /\b(?:back in(?:to)?|reset|relocated|(?:put|set|popped) back|no longer|(?:not|never)|old)\b|n[’']t\b/i;

// ------------------------------------------------------------------- stages --
// 0 nothing to tell, 1 worth knowing, 2 serious, 3 it can kill within days or hours.
export function woundStage({ kind, id, severity, conditions = [], note = '' }) {
  const has = condition => conditions.includes(condition), eye = EYE.test(id);
  // A part that is gone, or an eye that is blind, kills nobody by itself: it is told once.
  if ((severity === 'lost' && !VITAL.has(id)) || (eye && RANK[severity] > 0)) {
    if (!GRAVE.some(has)) return tended(conditions) || (eye && severity === 'light') ? 0 : 1;
    if (eye) return severity === 'light' ? 1 : tended(conditions) ? 0 : 2;
    if (has('bleeding')) return 3;
  }
  if (severity === 'critical' || (severity === 'lost' && VITAL.has(id))) return 3;
  if (!(RANK[severity] > 0) || tended(conditions) || (!GRAVE.some(has) && careIn(note))) return 0;
  // An organ breaks no bone, and a finger, a toe or a nose that broke is no danger.
  const bone = has('fracture') && kind !== 'organs' && !(['light', 'injured'].includes(severity) && SMALL_BONE.test(note));
  if (['severe', 'lost'].includes(severity) || bone || ['infection', 'poisoned'].some(has)) return 2;
  if (severity === 'injured') return kind === 'organs' || bleedsInside(note) ? 2 : 1;
  return kind === 'organs' || (has('fracture') && kind !== 'organs') ? 1 : 0;
}
// How grave a wound still is that was told of before. The loss of a part alone (stage 1) never heals, so it is over once told.
const goesOn = part => { const stage = woundStage(part); return part.severity === 'lost' && stage === 1 ? 0 : stage; };
const EYE = /_eye$/, GRAVE = ['bleeding', 'infection', 'poisoned'], SMALL_BONE = /\b(?:finger|thumb|pinky|knuckle|toe|nose|tooth|teeth)s?\b/i;
// "No internal bleeding" and "internal bleeding stopped" are none.
const bleedsInside = note => String(note).split(/[.;,]/).some(piece => INSIDE.test(piece) && conditionsOf(piece).includes('bleeding'));
// Looked after, and it does not bleed any more.
const tended = conditions => !conditions.includes('bleeding') && CARE.some(id => conditions.includes(id));
const bloodOf = view => { const blood = bloodTracker(view); return blood?.max > 0 ? blood.value / blood.max : 1; };
const bloodStage = share => BLOOD_BELOW.find(([below]) => share < below)?.[1] ?? 0;
// Worse than it was: a graver level, or something new wrong with it. Tags of care that a reply leaves out make no wound worse,
// and neither does what the part had all along (had): a break, bleeding or a loss that a reply in between did not name.
const worse = (now, was, had) => (!(now.severity === 'lost' && had?.has('lost')) && (RANK[now.severity] ?? 0) > (RANK[was?.severity] ?? 0)) || HARM.some(id => now.conditions.includes(id) && !was?.conditions.includes(id) && !had?.has(id));

// ------------------------------------------------------------------ wording --
// Every wording, and what it needs: words that must all be true of the wound, with | between ways to meet it.
// {part} is the limb or organ, {joint} what is out of place, {move} what hurts a broken bone. A saying
// keeps its number: add at the end.
export const BODY_SAYINGS = Object.freeze({
  1: [['You can taste your own blood.', 'bleeding trunk'], ['You can feel your {part} trying to refuse your commands.', 'limb|organ'], ['You start to feel like your blood is in a place it isn’t supposed to be.', 'bleeding'],
    ['You’re starting to feel nauseous.', 'head|belly|poison|blood'], ['Your body starts to feel heavier.'], ['Something in your {joint} isn’t sitting where it should.', 'out'],
    ['Every breath comes a little shorter than the last.', 'chest'], ['Your vision blurs at the edges.', 'head|eye']],
  2: [['You can feel blood streaming out of your body.', 'bleeding'], ['You can feel your {part} starting to fail you.', 'limb|organ'], ['Your consciousness fades in and out; you find it hard to focus.', 'head|blood'],
    ['Your whole body feels like it’s about to collapse in on itself.'], ['The world around you starts to spin, and objects feel as if they could move.', 'head|poison|blood'], ['You feel like you could die at any moment.'],
    ['Bone grinds against bone every time you {move}.', 'bone'], ['Something foul is spreading through your veins.', 'poison|infection'], ['Each breath rattles, and none of them is enough.', 'chest']],
  3: [['You are dying.'], ['Your heart stumbles, and every beat comes later than the last.', 'chest|blood'], ['You can’t feel your {part} anymore.', 'limb'], ['All you can hear is your own blood leaving you.', 'bleeding'],
    ['Your sight narrows to a single point of light.', 'head|eye'], ['The poison has reached your heart.', 'poison'], ['The cold is already in your chest. There isn’t much time.']],
});
const JOINTS = { head: /\b(jaw|neck)\b/i, arm: /\b(shoulder|elbow|wrist|thumb|fingers?|hand)\b/i, leg: /\b(hip|knee|ankle|toes?|foot)\b/i };
const LIMB = /_(arm|leg)$/, nameOf = id => (PLACES.find(part => part.id === id)?.label ?? '').toLowerCase();
const PLAIN = { head: 'head', thorax: 'chest', stomach: 'belly' };
function saidOf(wound) {
  const { kind, id, conditions = [], note = '' } = wound, limb = LIMB.exec(id ?? '')?.[1], has = new Set(wound.blood ? ['blood'] : []);
  if (!id) return { has, words: {} };
  const joint = JOINTS[limb ?? id]?.exec(note)?.[1].toLowerCase(), area = { head: 'head', brain: 'head', thorax: 'chest', right_lung: 'chest', left_lung: 'chest', heart: 'chest' }[id] ?? (/_eye$/.test(id) ? 'eye' : limb ? 'limb' : 'belly');
  has.add(area); has.add(limb ? 'limb' : 'trunk');
  if (kind === 'organs') has.add('organ');
  for (const [condition, word] of [['bleeding', 'bleeding'], ['fracture', 'bone'], ['infection', 'infection'], ['poisoned', 'poison']]) if (conditions.includes(condition)) has.add(word);
  if (OUT.test(note) && !IN_AGAIN.test(note) && (limb || joint)) has.add('out');
  const part = PLAIN[id] ?? nameOf(id);
  return { has, words: { part, joint: joint ?? part, move: limb ? `move your ${part}` : { head: 'move your head', thorax: 'breathe' }[id] ?? 'move' } };
}
const fits = (needs, has) => !needs || needs.split('|').some(way => way.split(' ').every(need => has.has(need)));
// The wording not heard for the longest; of those never heard, one that is about this wound before one that fits any.
function sayingFor(stage, wound, heard) {
  const { has, words } = saidOf(wound), at = say => heard.get(`${stage}:${say}`) ?? -1;
  const say = BODY_SAYINGS[stage].map((_, index) => index).filter(index => fits(BODY_SAYINGS[stage][index][1], has))
    .sort((a, b) => at(a) - at(b) || !BODY_SAYINGS[stage][a][1] - !BODY_SAYINGS[stage][b][1] || a - b)[0];
  heard.set(`${stage}:${say}`, heard.size ? Math.max(...heard.values()) + 1 : 0);
  return BODY_SAYINGS[stage][say][0].replace(/\{(\w+)\}/g, (_, word) => words[word]);
}

// -------------------------------------------------------------- the replies --
const key = ({ kind, id }) => `${kind}:${id}`;
const partsOf = view => [['regions', view.regions], ['organs', view.organs]].flatMap(([kind, list]) => list.map(({ id, severity, conditions, note, treatment }) => ({ kind, id, severity, conditions: [...conditions], note, cared: !!treatment?.trim() && !conditions.includes('bleeding') })));
// stored, replies, absorbed, tail: as for projectBody.
// Returns the notices by the number of the reply's message: { stage, text }. beats: the number of the one whose heart
// goes on: the newest, while the body is still in as bad a way as it says; 0 for none.
export function bodyAlerts(stored, replies, { absorbed = [], tail = null } = {}) {
  const out = Object.assign(new Map(), { beats: 0 }), counted = countedReplies(replies, { absorbed, tail }).filter(({ counts }) => counts);
  if (!counted.length) return out;
  // The replies the author's record already holds happened to a body told from them alone; the record goes on from there.
  const taken = counted.findLast(({ counts }) => counts === 'taken')?.reply.index ?? -1, byPlace = new Map();
  for (const { reply, counts } of counted) { if (!byPlace.has(reply.index)) byPlace.set(reply.index, []); byPlace.get(reply.index).push({ reply, counts }); }
  // had: what is known to be wrong with each part. low: the gravest loss of blood told of since the blood was last well.
  const now = bodyCopy(stored && typeof stored === 'object' ? stored : storedBody({})), heard = new Map(), had = new Map();
  // It starts unhurt, with the resources of the record, all of them full.
  let view = taken < 0 ? now : bodyCopy({ ...storedBody({}), trackers: now.trackers.map(item => ({ ...item, value: item.max })) }), low = 0;
  // told: the wounds that replies told of and nobody has looked after. drained: blood that a reply took is not back yet.
  const told = new Set();
  let drained = false;
  for (const index of [...byPlace.keys()].sort((a, b) => a - b)) {
    if (index > taken) view = now;
    const news = byPlace.get(index), before = { parts: new Map(partsOf(view).map(part => [key(part), part])), blood: bloodOf(view) }, ended = new Map();
    for (const { reply, counts } of news) {
      if (view !== now) applyBodyReply(view, reply);
      if (counts === true) applyBodyReply(now, reply);
      for (const op of reply.ops) if (op.ends) ended.set(key(op), op.ends);
    }
    const share = bloodOf(view), lost = bloodStage(share), open = partsOf(view).map(part => ({ ...part, blood: lost > 0, stage: woundStage(part) }));
    const fresh = open.filter(part => part.stage > 0 && worse(part, before.parts.get(key(part)), had.get(key(part))))
      .sort((a, b) => b.stage - a.stage || RANK[b.severity] - RANK[a.severity] || VITAL.has(b.id) - VITAL.has(a.id));
    for (const part of fresh) told.add(key(part));
    for (const id of told) if (!open.some(part => part.stage > 0 && key(part) === id)) told.delete(id);
    drained = lost > 0 && (drained || share < before.blood);
    for (const part of open) {
      if (!(RANK[part.severity] > 0)) { had.delete(key(part)); continue; }
      const known = had.get(key(part)) ?? new Set();
      // Over once a reply says so; bleeding also once somebody has seen to it, so a wound that opens again is news.
      for (const id of ended.get(key(part)) ?? []) known.delete(id);
      if (tended(part.conditions) || careIn(part.note)) known.delete('bleeding');
      for (const id of HARM) if (part.conditions.includes(id)) known.add(id);
      if (part.severity === 'lost') known.add('lost');
      had.set(key(part), known);
    }
    // Blood that runs low is news once it is as grave as the wounds nobody has seen to.
    // Going up and down around the same amount is none: it has to be graver than what was told since the blood was last well.
    if (!lost) low = 0;
    const bled = lost > low && share < before.blood && open.every(part => part.stage <= lost || part.cared || tended(part.conditions));
    low = Math.max(low, lost);
    const stage = Math.max(fresh[0]?.stage ?? 0, bled ? lost : 0);
    if (!stage) continue;
    // Where the loss of blood is graver than the wound, it is what the notice speaks of.
    const wound = fresh[0]?.stage === stage ? fresh[0] : { blood: true, ...(open.some(part => part.stage > 0 && part.conditions.includes('bleeding')) ? { conditions: ['bleeding'] } : {}) };
    out.set(index + 1, { stage, text: sayingFor(stage, wound, heard) });
  }
  // now: the body as it stands, with what the author changed by hand.
  const newest = Math.max(0, ...out.keys()), standing = partsOf(now).filter(part => told.has(key(part))).map(goesOn);
  if (newest && Math.max(0, ...standing, drained ? bloodStage(bloodOf(now)) : 0) >= out.get(newest).stage) out.beats = newest;
  return out;
}
