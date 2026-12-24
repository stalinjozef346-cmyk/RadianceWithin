// The World State as it stood after any message of the chat: the time, the place and the people,
// without the inventory. The story is read once from its start: the world after each message is made
// from the one after the message before it, and kept until something at or before it changes.
import { heldUpdates, normalizeBefore, projectWorld, storedWorld, trackedReplies } from './ui/world-model.js';
import { storyClock } from './ui/world-clock.js';
import { isStoryReply } from './ui/reply-blocks.js';

// What a world is made from besides the chat.
const SETTINGS = /^(?:world\.|demo\.world\.|inventory\.tracking)/;
// How many different saved worlds are kept: the last ones asked for.
const RUNS = 4;
const NONE = Object.freeze([]);

// readWorld, readCard, stampOf: the readers of native-world.js.
export function createWorldHistory({ readWorld, readCard, stampOf }) {
  // The chat as last seen: per message what counts of it, its updates and its time.
  let marks = [], updates = [], stamps = [], runs = [];
  function follow(chat, skip) {
    const own = chat.map(() => NONE);
    for (const reply of readWorld(chat, { skip })) { if (own[reply.index] === NONE) own[reply.index] = []; own[reply.index].push(reply); }
    const seen = chat.map((message, index) => {
      const stamp = index === skip ? NaN : stampOf(message);
      return { reply: index !== skip && isStoryReply(message), text: message?.mes, hidden: !!message?.is_system, persona: message?.is_user === true && typeof message.name === 'string' ? message.name.trim() : '',
        dated: Number.isFinite(stamp), keys: own[index].map(entry => entry.key).join(), stamp };
    });
    const same = (a, b) => a.reply === b.reply && a.text === b.text && a.hidden === b.hidden && a.persona === b.persona && a.dated === b.dated && a.keys === b.keys;
    let first = 0;
    while (first < seen.length && first < marks.length && same(seen[first], marks[first])) first++;
    if (first === seen.length && first === marks.length) return;
    marks = seen; updates = own; stamps = seen.map(mark => mark.stamp);
    for (const run of runs) cut(run, first);
  }
  // Forgets what a run made of this message and those after it.
  function cut(run, first) {
    if (run.people.length <= first) return;
    run.people.length = first; run.found.length = Math.min(run.found.length, first);
    run.spans = run.spans.filter((span, at) => at === 0 || span.start < first);
    for (const span of run.spans) if (span.worlds.length > first) span.worlds.length = first;
    const span = run.spans.at(-1);
    span.open = span.open.filter(reply => reply.index < first);
  }
  function runOf(values, user) {
    const key = JSON.stringify([user, Object.entries(values).filter(([name]) => SETTINGS.test(name))]);
    let run = runs.find(item => item.key === key);
    if (!run) {
      run = { key, user, values, before: normalizeBefore(values['world.before']), people: [], found: [], spans: [] };
      run.spans.push(spanOf(run, 0, { before: run.before, names: [], skip: new Set(Array.isArray(values['world.absorbed']) ? values['world.absorbed'] : []) }));
    }
    runs = [run, ...runs.filter(item => item !== run)].slice(0, RUNS);
    return run;
  }
  // The messages from `start` on that are read the same way: which world the story goes on from
  // (startingWorld), what the player was called, and which updates the save already holds.
  function spanOf(run, start, { before, names, skip }) {
    const span = { start, before, names, skip, open: [], worlds: [], first: null };
    span.first = project(run, span, storedWorld(before ? before.values : run.values), NONE, { partWay: true });
    return span;
  }
  // The clock moves only with the story (runs: false), so of a message's own time it only counts that
  // there is one, and no later message changes what an earlier one left behind.
  function project(run, span, from, replies, more) {
    const v = run.values, savedAt = Number.isSafeInteger(v['world.savedAt']) ? v['world.savedAt'] : -1;
    return projectWorld(from, replies, { playerNames: [run.user, ...span.names], currencies: v['world.currencies'], off: v['world.off'], savedAt, savedCard: Array.isArray(v['world.savedCard']) ? v['world.savedCard'] : null,
      from: span.before ? span.before.index : null, running: { runs: false, savedStamp: v['world.savedStamp'], savedAt: v['world.savedAt'], stamps }, ...more });
  }
  const worldBefore = (span, index) => index > 0 ? span.worlds[index - 1] : span.first;
  // Money and things change nothing about who is where, and when.
  const counted = (run, span, index) => trackedReplies(run.values, updates[index]).filter(reply => reply.part === 'world' && !span.skip.has(reply.key));
  function fill(run, span, from, to) {
    for (let index = from; index <= to; index++) {
      const replies = counted(run, span, index), before = worldBefore(span, index);
      span.worlds[index] = replies.length ? project(run, span, null, replies, { resume: before, partWay: true }) : before;
    }
  }
  const openUpTo = (run, span, index) => updates.slice(0, index + 1).flatMap(list => trackedReplies(run.values, list)).filter(reply => !span.skip.has(reply.key));
  function step(run, index) {
    const old = run.spans.at(-1), { persona } = marks[index], recent = run.people[index - 1] ?? NONE;
    // The names the player had last, newest first (personaNames in native-family.js).
    const people = persona && persona !== run.user ? [persona.slice(0, 80), ...recent.filter(name => name !== persona.slice(0, 80))] : recent;
    const names = people.slice(0, 8).sort(), renamed = names.join('\n') !== old.names.join('\n');
    const back = old.before && updates[index].some(reply => old.before.keys.includes(reply.key));
    const own = trackedReplies(run.values, updates[index]), taken = own.filter(reply => old.skip.has(reply.key));
    // A reply the save holds makes older ones that it does not hold old news.
    let skip = old.skip, redo = renamed || back ? 0 : index;
    if (taken.length && old.open.some(reply => reply.hidden || taken.some(other => other.part === reply.part))) {
      const list = updates.slice(0, index + 1).flatMap(replies => trackedReplies(run.values, replies)), held = heldUpdates(run.values['world.absorbed'], list), changed = list.find(reply => held.has(reply.key) !== old.skip.has(reply.key));
      if (changed) { skip = held; redo = Math.min(redo, changed.index); }
    }
    if (!renamed && !back && skip === old.skip) { old.open.push(...own.filter(reply => !skip.has(reply.key))); fill(run, old, index, index); return people; }
    const next = !renamed && !back ? { ...old, start: index, skip } : spanOf(run, index, { before: back ? null : old.before, names, skip });
    next.worlds = redo ? old.worlds.slice(0, redo) : [];
    next.open = openUpTo(run, next, index);
    run.spans.push(next);
    fill(run, next, redo, index);
    return people;
  }
  // values: the workspace's, with the World State tracked. skip: a reply that does not count.
  return function past(values, chat, { skip = -1, user = '' } = {}) {
    follow(chat, skip);
    let run = runOf(values, user), seen = marks;
    // Somebody else asked about another chat, or this one without its last reply, in between.
    const again = () => { if (marks !== seen) { follow(chat, skip); run = runOf(values, user); seen = marks; } };
    function at(index, whole) {
      again();
      for (let next = run.people.length; next <= index; next++) run.people[next] = step(run, next);
      const span = run.spans.findLast(item => item.start <= index) ?? run.spans[0];
      const card = readCard(chat.slice(0, index + 1), run.values['world.card'], { skip }).filter(entry => entry.feeds);
      // The character's status block counts with its newest readings only, so the story goes on from the oldest of those.
      const from = card.length ? Math.min(...card.map(entry => entry.index)) : index;
      let view = worldBefore(span, from + 1);
      if (whole || card.length) view = project(run, span, null, updates.slice(from + 1, index + 1).flatMap((list, offset) => counted(run, span, from + 1 + offset)), { resume: view, card, latest: index + 1, partWay: !whole });
      const clock = storyClock(view, { runs: false });
      return { ...view, scene: { ...view.scene, date: clock.date, clock: clock.clock } };
    }
    return {
      // The scene and who is in it. People who stepped away are not sorted out yet.
      scene(index) {
        again();
        if (index >= 0 && run.found[index] && run.people.length > index) return run.found[index];
        const view = at(index, false);
        if (index >= 0) run.found[index] = view;
        return view;
      },
      view: index => at(index, true),
    };
  };
}
