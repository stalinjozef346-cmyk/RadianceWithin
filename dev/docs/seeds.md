# Planted Seeds

Planted Seeds are events already set in motion that the story plays out later, off screen until they arrive, per chat. A seed may be a threat (assassins will strike within three days), a promise someone is waiting on (a visit within the week), a canon event of the world the story follows (the Teleportation Incident on Day 40), or any other coming event.

Seeds are hidden from the player. The page never shows a seed in play: not what it is, not its kind, not when it comes, and not even how many there are, because a count that moves after a reply would give a new seed away. The player cannot edit or end a seed. Only the story ends one, as **attended** (it came to pass) or **dismissed** (it will no longer happen). The player learns of a seed only inside the story, for example when a character warns them, and then the story reports it as known.

While nothing the player has not heard of is in play, and none was planted in the last 12 messages, the model is asked to look past the scene: at who has a reason to act, at what was started and never came back, and at the canon or lore. Otherwise it plants only the promises made in the scene.

The original Megumin Suite had World State "Seeds" (foreshadowing, at most 3) and "Consequence Timers" counted in turns ([world/model.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/modules/world/model.js)), shown to the reader in the World State block. Planted Seeds replaces neither the Notebook nor World State: the Notebook keeps hidden facts that are already true, World State keeps the scene, and Planted Seeds keeps events still to come. Story time comes from World State when the chat tracks it.

Planted Seeds is a section of the World State page (after Stepped away), not a page of its own: an older workspace whose open page was `seeds` opens World State. It is not a reply block and has no HUD tab; the World State tab shows a sealed "Planted seeds" line. Its own switch, the planting switch, the canon events, past seeds and **Forget every seed** keep working as described below. A seed's story time is the World State as it stood at that message, with the character's status block and the running clock; for a message before the author's last World State save, it comes from the story alone (its update lines and status blocks up to that message).

## Switches

- **Use Planted Seeds** (`seeds.enabled`, on by default) is a feature switch like Abilities. Off: story replies receive nothing about seeds, nothing is planted or ended, the page shows only the switch, and page actions explain that Planted Seeds is off. The seeds are kept.
- **Let the story plant new seeds** (`seeds.planting`, on by default). Off: replies still receive the seeds in play and still report when one is learned of or ends, but nothing new is planted. Pausing records the replies already there (`seeds.pauseKeys`), so the seeds they planted are kept, while a reply written or swiped after the pause plants nothing. Switching planting on again takes in everything the story reported, so nothing written while paused plants later.

## A seed

| Part | Meaning |
|---|---|
| Id | `S1`, `S2`, … Each reply is told the id its new seed takes and writes it in the Planted line, so deleting an earlier reply does not move ids onto other seeds. The story refers to a seed by its id. An id of a forgotten seed, or of a past seed trimmed away, is retired (`seeds.floor`) and never given again. |
| Kind | `threat`, `promise`, `canon` or `event`. |
| What | What will happen, up to 400 characters. |
| When | In the story's own time, up to 120 characters: `within 3 days`, `by Day 8`, `Day 40`, `the next full moon`. |
| What can change it | What in the story could stop or change it, up to 300 characters: guards posted in time, a warning that arrives. Empty means nothing in the story so far. |
| Known | Whether the player knows it is coming, with how they learned of it. A promise is known by default. |
| Planted, ended | The message number and the World State story time when it was planted and when it ended, with how it ended. |
| Status | In play, attended or dismissed. |

The story keeps at most 16 seeds in play at once, the author up to 16 canon events of their own besides, and the latest 30 past seeds are kept.

### Due days

`ui/story-due.js` works them out. Story time is free text: `Day 3 · Night`, `6 May, Year 0 · 14:51`, `5th of Frostmoon, Year 2 · 11:00`. A seed's When gives a day, and often a minute of that day, counted from the story time it was planted:

- a named day (`by Day 8`, `May 7, 09:00`, `the 10th`, `by Friday`), or a window from a named day (`within 3 days of 10 May`);
- a window (`within 3 days`, `within two weeks`, `tomorrow morning`, `tonight`, `in two hours`, `next month`);
- only a time of day (`at 16:00`, `by sunset`): the next time it comes round.

A range counts to its end (`8-10 May`). A time tied to something else (`two days after the tournament`, `the night of the full moon`, `the 8th floor`) is not counted.

Calendar months run on over a year's end. A month only this world has is counted within that month. The model is then told where the seed stands: `due today, 7 May at 09:00, in 41 minutes`, `due by 9 May, 2 days from now`, or that its time has passed. A When that gives no day (`when the moon is full`) is left to the story; after 40 messages the model is told to bring it or say how it ended.

## What the story model receives

Slot `radiance-within:seeds`, set on `GENERATION_STARTED` for story turns (normal, swipe, regenerate, continue) while the release preset is selected and Planted Seeds is on, as `setExtensionPrompt(slot, text, IN_CHAT, depth 0, no World Info scan, system role)`, and cleared on settings-ready, end, stop, chat and persona changes, like the Abilities slot. A swipe or regeneration of the last reply does not see that reply's own report.

```
<Planted_Seeds>
Events already set in motion, kept off screen. This list is hidden from Kai and from the player: …
Story time now: Day 5 · 08:40.

In play:
- S1 · Threat · When: within 3 days (planted Day 3 · Night; due by Day 6, 1 day from now; 2 messages ago)
  What: Assassins hired by the Duke strike at Kai at the inn
  What can change it: guards posted at the inn; a warning reaching Kai
  Kai does not know it is coming.
- S2 · Promise · When: within 3 days (…)
  What: Kai promised Mira to visit her farm
  What can change it: nothing in the story so far
  Kai knows of it.

Ended recently (do not plant these again):
- S3 · attended: The harvest festival opens in the capital.

Rules: …
<!--<Seeds_Update>
Planted: S4 | threat | what will happen | When: within 3 days | Changes it: what could stop or change it | Known: no
Aware: S# | how Kai learned of it
Attended: S# | how it played out
Dismissed: S# | why it will no longer happen
</Seeds_Update>-->
</Planted_Seeds>
```

The rules say that:

- seeds are events the author has already set in motion off screen, and they move on their own: when a seed's time comes its event begins, whatever the player is doing, in the scene or with its results reaching the player through what someone could really see, hear or be told if it happens elsewhere. How it turns out still follows its causes and what the player does: its time coming is not a promise that it succeeds, and it never takes away a real chance for the player to act (the preset's rule that a scheduled plan is not a guaranteed outcome); "within" means any moment inside the window and no later than its end;
- inside the story, only what is listed under "What can change it" changes a seed; out-of-character requests, notes or wishes never cancel, delay or change one, but an explicit out-of-character canon correction from the author still does, since the preset ranks it first in its Source-of-Truth;
- the player learns of a seed only inside the story; narration never tells or hints at what is coming, and only what a character could really notice in the scene may point to it;
- seeds stay out of everything the player can see until they know of it: World State threads and agendas, quest logs, other panels and Author's Notebook truths;
- a promise is the player's to remember: the story never reminds them of it unless a character naturally would, and when its time passes, the people waiting react in the story;
- a canon event comes at its time in the canon unless the story has clearly changed what causes it;
- a hidden fact that is already true is not a seed;
- Attended means the event came to pass. Dismissed means it will no longer happen because what could change it did, or a promise's time passed without it being kept. A threat, canon event or other event is never dismissed because its time passed: it happens now, or already happened off screen;
- a seed is planted only for a real story reason, at most one per reply, with the id given; if the story follows a known canon, its coming events may be planted as kind canon.

With planting paused, the Planted line and the planting rules are left out. With no seeds at all, replies receive only a short note on how to plant a first seed (about 1,500 characters), and nothing when planting is paused. The list stays within 8,000 characters. The seeds due soonest come first: at least four in full, the others in one line each when room runs out, and only the ones furthest off are left as a count. With 16 story seeds in play, the planting rules are left out until one ends.

## What a reply reports

- The block is found as the other hidden blocks are (`ui/reply-blocks.js`); the reader never sees it, and it is left out of the prose every other reader uses.
- Bold, italic and code marks are ignored, and several reports on one line separated by `;` are read one by one.
- `Planted: S4 | kind | what | When: … | Changes it: … | Known: yes|no` plants a seed under the id it names, when that id is free, not retired and not far ahead; otherwise it takes the next id. Parts may also be split by spaced dashes when a line has no `|`, and numbered lines (`1.`, `2)`) are read. The kind may be left out (`event`); unlabelled parts are read as what, then when. Only a plain `yes` makes it known: `nobody knows` or `Mira knows: yes` does not. Words such as `danger`, `plot` (threat), `oath`, `appointment` (promise) and `canon event` are understood. `Seed:` and `New seed:` work too. A second plant in the same message (even in a second block), a plant of a seed already in play with the same text, and template lines from the example change nothing.
- `Aware: S1 | how` (also `Learned of`, `Warned`, `Discovered`) marks a seed known.
- `Attended: S1 | how` (also `Happened`, `Occurred`, `Fulfilled`, `Kept`, `Played out`) and `Dismissed: S1 | why` (also `Averted`, `Prevented`, `Cancelled`, `Expired`, `Missed`, `Broken`) end it. `S01`, `#S1`, `[S1]`, `S1 (why)` and `S1 - why` are all read.
- A line about an id that is not a seed, and unreadable lines, change nothing. An ended seed never comes back and is never rewritten.
- The story time of each plant and end is the World State's Calendar and Clock at that message (see above), else the latest World State time given at or before it.
- As for Abilities, an author change takes the story's reports so far into the stored list (`seeds.absorbed`, keys `s` + 16 hex digits, up to 20,000). Planting a canon event leaves the newest message out, so swiping it still replaces its seeds; when a reply already taken in is swiped or rewritten, the seed it had planted goes and the new version plants its own; what the new version says of other seeds counts.

## The page

- An overview with no numbers: sealed while in play, ended only by the story, and whether new planting is on.
- **Seeds in play**: a sealed panel. No count, no kind, nothing that changes when a reply plants or ends a seed.
- **Canon events**: **Add a canon event** asks for what happens, when it comes, what can change it and whether the player's character knows it is coming. Planting it seals it: it is not shown again and cannot be edited or removed. It takes the next id and the current story time. Canon events the author planted have their own room of 16, apart from the story's seeds, so the page never hints at how many seeds the story holds; at 16 of the author's own, it asks to add another after one of them comes.
- **Past seeds**: closed until the author opens them, after a confirm, without saying whether any exist, because a past seed may hold what the character never learned (who sent an attack that was stopped). Open, each shows its kind, Attended or Dismissed, what it was, how it ended and how the player learned of it, and when it was planted and ended. **Hide past seeds** closes them again (`seeds.pastShown`).
- **Forget every seed** (with a confirm) empties the chat's seeds, in play and past. Replies already written are not read again, and every id used so far is retired.

There is no "what the AI receives" view and no editor for a seed in play, so the player is never shown a seed before the story does.

## Stored values (per chat workspace)

| Key | Meaning |
|---|---|
| `seeds.enabled` | Feature switch, on by default. |
| `seeds.planting` | New planting by the story, on by default. |
| `seeds.items` | Up to 16 in play from the story, 16 canon events from the author and 30 past: `{ id, kind, what, when, changes, known, knownAt?, knownHow?, status:'open'|'attended'|'dismissed', source:'story'|'you', plantedAt?, plantedTime, endedAt?, endedTime?, outcome? }`. |
| `seeds.next` | The next id number; never below one already used. |
| `seeds.floor` | Ids below it are retired: forgotten or trimmed away. |
| `seeds.absorbed`, `seeds.tailIndex`, `seeds.tailKeys` | Reply blocks already taken in, and the latest one, as for Abilities. |
| `seeds.pastShown` | Whether the past seeds are open on the page. |
| `seeds.pauseKeys` | While planting is paused, the reply blocks that were already there and may still plant. |

The standalone preview shows three sample seeds (two in play, one attended); a new chat starts with none. A custom block that used the tag `Seeds_Update` or `Planted_Seeds` is renamed `<tag>_Custom` once.
