// When a reply brings a notice for Stamina or Mana (ui/meter-notice.js), which stage it is and what it says.
// It is told from the amounts the replies report anyway, so the story is asked for nothing more. A notice
// comes as a meter falls past 60, 30 or 10 percent, the gravest one it passed, and as it is full again.
// Pure: no DOM, no host. ui/body-alerts.js walks the replies and asks here what each one did.

// Percent left, at or below which a stage begins, the gravest first.
export const METER_STAGES = Object.freeze([[10, 3], [30, 2], [60, 1]]);
// A stage told of is told again only once the meter had climbed this many points clear of it, and that it
// is full only after it was as far from it. Going up and down around a line is no news.
export const METER_CLEAR = 10;
const FULL = 100;

// In the order they stand under a reply. A saying keeps its number: add at the end.
export const METER_SAYINGS = Object.freeze({
  stamina: {
    1: ['You can feel your muscles starting to feel sore.', 'You can feel your heart rate increasing with each breath.', 'You feel slightly exhausted.', 'Your breaths are starting to become heavier.'],
    2: ['You feel like you can barely keep going.', 'You can feel your limbs lagging behind.', 'You start sweating heavily.', 'Your lungs are starting to hurt and feel heavy.', 'Each movement takes great effort.'],
    3: ['It starts to hurt between breaths. Your throat feels like barbed wire.', 'It hurts to move your limbs.', 'You doubt you can lift anything.', 'You feel like your body is giving up.'],
    full: ['You’re at your full strength.'],
  },
  mana: {
    1: ['You can feel your magic energy draining from you.', 'You’re starting to feel as if your power is growing weak.', 'Your mana levels are swaying.'],
    2: ['It takes great effort to cast even a basic spell.', 'Your arcane fuel is down to its last reserves.', 'Your magical mastery is growing dimmer.', 'You can feel your hand shake between spells.'],
    3: ['You feel like you can’t cast anything.', 'The arcane power you once had feels like a distant memory.', 'You used to be a mage.', 'The arcane fuel is at the brink of being lost.'],
    full: ['Your arcane fuel is back at full capacity.'],
  },
});

// The resource of that name, whatever else its name says ("Mana pool"); one renamed to something else has no notices.
const meterOf = (view, kind) => { const named = (view?.trackers ?? []).filter(item => new RegExp(`\\b${kind}\\b`, 'i').test(item.label ?? '')); return named.find(item => item.id === kind) ?? named[0]; };
// How full it is, in whole percent. Only a meter that is full counts as 100.
function percentOf(meter) {
  if (!(meter?.max > 0)) return null;
  return meter.value >= meter.max ? FULL : Math.max(0, Math.min(FULL - 1, Math.round(meter.value / meter.max * 100)));
}

// Follows both meters through the replies: next(before, after) returns the notices of the reply between
// the two views of the body, as { kind, stage, percent, text }, with stage 1 to 3 or 'full'.
export function followMeters() {
  // told: the lines a meter is past, by meter. said: how often each stage was told, for its next wording.
  const told = new Map(), said = new Map();
  return function next(before, after) {
    const news = [];
    for (const kind of Object.keys(METER_SAYINGS)) {
      const was = meterOf(before, kind), now = meterOf(after, kind), from = percentOf(was), percent = percentOf(now);
      if (from === null || percent === null) continue;
      if (!told.has(kind)) told.set(kind, new Set([...METER_STAGES.filter(([line]) => from <= line).map(([, stage]) => stage), ...(from > FULL - METER_CLEAR ? ['full'] : [])]));
      const known = told.get(kind);
      const passed = METER_STAGES.filter(([line, stage]) => percent <= line && !known.has(stage)).map(([, stage]) => stage);
      // A greater most, with as much in it as before, is nothing you spent.
      const stage = percent === FULL ? (known.has('full') ? null : 'full') : now.value < was.value ? passed[0] : null;
      for (const [line, id] of METER_STAGES) if (percent <= line) known.add(id); else if (percent >= line + METER_CLEAR) known.delete(id);
      if (percent === FULL) known.add('full'); else if (percent <= FULL - METER_CLEAR) known.delete('full');
      if (!stage) continue;
      const list = METER_SAYINGS[kind][stage], key = `${kind}:${stage}`, turn = said.get(key) ?? 0;
      said.set(key, turn + 1);
      news.push({ kind, stage, percent, text: list[turn % list.length] });
    }
    return news;
  };
}
