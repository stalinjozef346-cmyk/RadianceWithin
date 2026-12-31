# World State and Inventory

Radiance Within keeps two separate records between story replies:

- **World State** (`world` block, tag `World_State`): the scene and the people in it.
- **Inventory** (`inventory` block, tag `Inventory`): the player character's belongings and the money they carry. It belongs to the player alone.

Both follow the original Megumin Suite World State line format ([render.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/modules/world/render.js)), with these changes requested by the user:

| Original | Radiance Within |
|---|---|
| `{{user}}.Carrying`: hands, pockets, bag | `Hands`: only what is held in the hands, at most one thing per hand, or `Empty`. Applies to the player and to everyone else. |
| Player inventory inside the World State | A separate, player-only Inventory with items and Wealth. |
| NPC belongings could appear in the World State | Never recorded. Other characters' belongings stay unknown until the story shows them. |
| NPC fields Outfit, Position, Mood, Agenda, Secret | Outfit, Position, Condition, Mood, Agenda, Hands and a new **Opinion** (how they see the player now, in a few words). |
| Secret and Seed lines | Secrets are left to the Notebook; events still to come to Planted Seeds ([seeds.md](seeds.md)), a sealed section of the World State page. |
| Off-screen list grows with everyone who ever left | Only people who stepped away and are coming back soon: at most 4, and they drop out after 16 messages. Someone leaving for a long time leaves the World State. |
| One Time line | A Calendar (date) and a separate 24-hour story Clock that moves only with the story. |
| — | A **Season** (the time of year in the story's own calendar), reported in every reply with the date and the time. |
| Arc phase, Scene phase (11.5) | Kept, with the same five steps each, shown as phase bars. |
| — | Switches for every part, and the character card's own visible status block can feed parts so nothing is tracked twice. |

## Stored values (per chat workspace)

| Key | Meaning |
|---|---|
| `demo.world.date`, `demo.world.clock` | The Calendar (free text up to 80 characters, such as `Day 417` or `June 21`) and the Clock (`HH:MM`, 24-hour, or empty). An older single `demo.world.time` is split into both once. |
| `demo.world.season` | The Season (free text up to 60 characters, such as `Late autumn` or `Wet season`). Empty until the story makes it clear: `unknown`, `none`, `unclear` or `not yet established` from a template fill or a status block is not stored. |
| `demo.world.location`, `demo.world.weather`, `demo.world.mood` | The scene: Loc, Wx, and Atmosphere (the scene's mood). |
| `demo.world.pace`, `demo.world.arc` | Scene phase (`Early simmer`, `Building`, `Midpoint tension`, `Climax`, `Breather`) and Arc phase (`Setup`, `Escalation`, `Complication`, `Crisis`, `Resolution`), as in Megumin Suite 11.5. Other text is kept as written. |
| `demo.world.threads` | Open threads, one per line (at most 8). |
| `world.player` | `{ outfit, position, condition, hands }`. |
| `world.cast` | Up to 24 people: `{ name, present, note, outfit, position, mood, agenda, hands, opinion, addedAt?, updatedAt?, awayAt? }`. `present: false` means stepped away and back soon, with `note` saying where and `awayAt` the message they left at. |
| `inventory.items` | Up to 60 kinds of items: `{ name, qty (1 to 9999), note (where it is kept), addedAt? }`. Names are unique, ignoring case and plurals. |
| `inventory.wealth` | Up to 12 currencies: `{ currency, amount }`, amounts from 0 to 10^12 with at most 2 decimals. Only money carried right now. |
| `world.tracking` | Story tracking for this chat. On by default. |
| `world.absorbed` | Keys (`w` + 16 hex digits) of reply blocks already taken into the stored values (newest 20,000). |
| `world.tailIndex`, `world.tailKeys` | The latest reply taken in (its chat index, or -1) and the keys of its Inventory blocks. See "Going back after an edit" below. |
| `world.off` | Parts switched off (see "Parts"). Empty by default. |
| `world.clockRuns` | From older versions, whose clock ran in real time. Ignored. |
| `world.card`, `world.cardTitle` | The character's own status block: up to 24 listed lines `{ label, show, feeds, path? }` and its title (up to 40 characters). See "The character's own status block". |
| `world.savedAt`, `world.savedStamp`, `world.savedCard` | The author's last save: the chat length then, the time (ms), and what the status block said then (one `label|value` reading per line). |

A new chat starts with an empty scene, cast, inventory and wealth. The story currencies (`world.currencies`, Settings) are always listed on the Inventory page, at 0 when none is carried.

## What the story model receives

While tracking is on, the Radiance Within preset is selected, and the World State or Inventory block is in the block stack, each story reply (normal, swipe, regenerate, continue) receives one system prompt at depth 0 (slot `radiance-within:world-state`). It contains only the parts whose blocks are in the stack:

```
World state tracking: this keeps the scene and the people in it, and Kai’s belongings and money between replies. …
<Current_World_State>
Date: Day 3
Clock: 18:10
Loc: The Lantern Archive, old town
Wx: Rain against the windows
Atmosphere: Quiet anticipation
Scene phase: Building
Arc: Setup
Kai.Outfit: …
Kai.Hands: The folded note
The archive keeper.Mood: Guarded
The archive keeper.Agenda: Keep the observatory cabinet closed
The archive keeper.Hands: Empty
The archive keeper.Opinion: Curious about you, not yet trusting
Offscreen: The ferryman = Gone to fetch his lantern from the boat, back soon
Thread: Find the missing atlas.
</Current_World_State>
<Current_Inventory>
Wealth: 14 silver, 2 gold
Items: Folded map (Coat pocket); Lantern (…); Bread x2 (Satchel); …
</Current_Inventory>
```

followed by the update rules and an example hidden block. The player's lines use the persona's name. At most 10 people in the scene and the 4 most recent people who stepped away are listed. A part that is switched off is left out of both the state and the example block. **See what the AI receives** on either page shows the exact text.

The roleplay decides the date, the season and the time, never the record. Replies are asked for all three in every block, changed or not, as the story stands when the reply ends: what is only asked for when it changes stays wrong once it is. Where the chat, the player's newest message or the visible reply says another day, month, year, season or time than the one recorded, the reply writes what the roleplay says. After a save by hand, until the next reply, the AI is told that the record is newer than the chat. `Offscreen` is only for someone who steps out and will be back soon, while someone leaving for a long time gets a `Left:` line.

## What a reply reports

In every roleplay reply (an OOC reply has none), right after the story and before the final `<Blocks>` envelope when the reply has one, since the preset lets nothing follow that envelope, in an HTML comment the reader never sees. This follows the preset's World State modes: a `<World_Update>` holds the date, the season, the time and the fields that changed. With those three switched off or fed by the status block, a reply in which nothing changed has exactly `No changes`. `<Inventory_Update>` is written only when the inventory changed. While nothing is recorded yet, the block is the preset's bootstrap form instead: the same lines inside `<World_State>`, recording the scene, the player and everyone present from what the story has shown; later replies go back to `<World_Update>`:

```
<!--
<World_Update>
Date: …         Season: …      Clock: HH:MM
Loc: …          Wx: …          Atmosphere: …
Scene phase: …  Arc: …
Kai.Outfit: …    Kai.Position: …   Kai.Condition: …  Kai.Hands: …
Name.Outfit: …   Name.Position: …  Name.Condition: …
Name.Mood: …     Name.Agenda: …    Name.Hands: …     Name.Opinion: …
Offscreen: Name = where they went, back soon
Left: Name
Thread+: a new open goal
Thread-: a goal that is settled
</World_Update>
<Inventory_Update>
Item+: item name xN (where it is kept) | About: what it is | Why: how they got it
Item-: item name xN | Why: where it went
Item: item name (new place) | About: its new description
Wealth: 12 silver
</Inventory_Update>
-->
```

Every detail line is in the example of every reply, with what belongs in it (`ASKS` in `ui/world-model.js`). After the rules, whatever the current state still lacks is asked for by name: "Not recorded yet, or too brief: write these in full in this reply, for whoever is still in the scene: Roswaal: Outfit; Tom: Outfit". This covers the scene's own lines, the player and at most six people present, never a part that is switched off or fed by the status block, and never a Condition, since an empty one means that nothing ails them. An outfit of less than 30 letters counts as too brief, unless it says that nothing is worn. Items without a description are asked for in the same way, up to five in a reply. Something still missing after four replies is asked for in every other one only, so a cat is not asked for its clothes for ever.

Reading rules:

- Blocks are found the same way as the Notebook's (`ui/reply-blocks.js`): inside an HTML comment anywhere (so Continue keeps the update), bare at the very end, or inside the final `<Blocks>` envelope. The Notebook and World State may share one comment. A `<World_Update>` whose body is JSON belongs to the one-turn **Request update on next reply** feature and is never read as tracking; that request is not offered while World State tracking is on, so one reply never carries two `<World_Update>` blocks in different forms. A `<World_State>` (the preset's own first-fill form) is read as a world update only inside an HTML comment.
- Each line carries the complete new value. `No changes`, `same` and `unchanged` are ignored.
- `Hands` keeps at most two held things. The value is split into parts (commas, `and a…`, `and the…`; a trailing `held out`, or a part that only says where the last thing went, such as `, sheathed at her hip` or `, in her left hand`, stays with its part). A part that says it is held (hand, palm, grip, holding) is kept. Otherwise a part is dropped when it is put in, on, at or across a container or a place on the body (pocket, bag, belt, hip, waistband, boot, coat, back…), stowed, tucked, slung, sheathed or worn, or when it is a bag listing contents (`backpack (rope, rations)`). Something held that happens to be a container stays (`a pack of cards`). Nothing left means `Empty`; `Her hands are empty` is `Empty`. `Carrying` and `Holding` count as Hands.
- An Outfit (anyone's) and an Offscreen note drop an amount of money or a bag's contents, since belongings are not part of the World State; the garment it was in stays. `3 gold buttons`, `worth 50 gold` and `satchel (brown leather)` describe and stay.
- `Same as before, but the cloak is soaked` and `… → torn at the hem` add to an outfit. An outfit holds 360 characters, a condition and an agenda 240, a position and an opinion 200, a mood 120.
- `About:` on an item line is its description (160 characters). It is shown under the item and can be edited there, and is not sent back to the AI. On a line that names several items it counts only when there is one description for each.
- A line copied from the example block, or a value made only of `[bracketed]` slots and separators (`[item name] x[N] ([where it is kept])`), changes nothing; the name `Name` is ignored. Markdown emphasis (`*`, `_`) around keys is removed before reading.
- Lines for anyone's Inventory, Items, Gold, Wealth or Secret inside `<World_Update>`, and any field the page does not keep, are left out and counted on the page.
- The player is `{{user}}`, `user`, `player`, `you`, `your`, `yourself`, the persona's full name or any word of it (`Kai` for `Kai Tanaka`), unless someone in the cast has that name. Only Outfit, Position, Condition and Hands apply to the player.
- `Thread:` counts as `Thread+:`. `Thread-:` closes the exact matching thread first, and only then a single thread that contains the words.
- A name matches exactly, or a single person whose name contains every word said (`Tomas` finds `Old Tomas`). A field line brings that person into the scene. `Offscreen:` moves someone already recorded out for a short while (it never adds anyone new); `Left:`, `Gone:`, `Departed:`, `Leaves:`, `Leaving:` and `Offscreen-:` take them out of the World State. When 24 people are kept, the person away longest makes room; if everyone is present, the newcomer is left out.
- Stepped away keeps at most 4 people, the most recent first. Anyone not back within 16 messages drops out, as does someone recorded away before away times were kept. While the Stepped away part is switched off nobody is dropped; they are only not shown or sent.
- `Time:` is read as a Clock (`15:55`, `3:55 pm`), a Calendar (`Day 3`), or both (`Day 3 · 18:10`). A day-part word alone (`Afternoon`) sets its default hour, unless the clock is already within that part of the day, in which case the running clock is kept. `Date:`/`Calendar:`/`Day:` set the Calendar (`Day: 12` reads `Day 12`); `Season:`/`Current season:`/`Time of year:` set the Season; `Scene phase:`/`Pace:` and `Arc:`/`Arc phase:` set the phases.
- `Item+` adds or increases (quantity from `x3`, `×3` or a leading `3`); `Item-` decreases or, without a number, removes; `Item:` sets the quantity or note, and without a number keeps the quantity. `Items: rope x2; lantern` sets each listed item the same way (`nothing yet` is ignored). Dotted keys such as `Mira.Items:` are someone else's belongings and are left out. Item names match ignoring case, a leading article and plurals.
- `Wealth:` sets the named currencies' totals; `Wealth+:` and `Wealth-:` change them, never below 0. `Gold: 5`, `$40`, `1,250 credits` and `3 gold coins` are understood; a currency name is at most three words, and `(in her purse)`-style tails are removed. A plain `coins` or `pieces` under a `Gold:`/`Silver:`/`Copper:` key takes that currency. Someone else's money is left out: under a `Gold:`/`Silver:`/`Copper:` key, anything but that currency or plain coins (`Gold: Mira 30`); a "currency" that is a person's name or a word of one (`Wealth: Tomas 9` with Old Tomas in the cast); and a capitalised name before an amount (`Wealth: Rook 7`) unless it is a money word (gold, crowns, credits…), a story currency or one already carried. Story currencies match singular and plural. Spending a currency the player does not carry changes nothing.
- Replies are applied oldest first and counted from 1. Swipes, edits and deleted replies change the projection with them; a swipe or regeneration does not see the reply it replaces.
- Each block in a reply has its own key, so **Continue**, which adds a block to the same reply, does not count the first block twice once it was taken in.
- The story receives item names, counts and where each is kept. Descriptions stay on the Inventory page.
- A chat saved before the Inventory existed tracks it whenever World State is in the stack, matching what its workspace shows.

### Going back after an edit

When the author edits either page, the story's changes so far become stored values. The newest of those replies can still be swiped, rewritten or deleted, so the save also keeps the world without them: `world.before` holds the newest reply taken in (`index`, `keys`) with the world before it, and `earlier` in it the same for the reply before, up to `TAKE_BACK_MAX` (4) in all. The author's edit is made in each of those worlds too (`rebaseWorld`). Once none of a reply's keys is in the chat any more, the story goes on from the world before it, and whatever stands in the chat now counts from there. An earlier world only stores what differs from the one after it (`packedBefore`): in a list, a number is the entry at that place in the list after it, and `[place, fields, gone]` that entry with other fields.

Every other system does the same with `<name>.before` (`ui/last-reply.js`), which notes what each of the last few replies changed instead of whole records. A reply deleted from the middle, or one further back than that, stays counted.

A save from before 0.5.0 has only `world.tailIndex` and `world.tailKeys`: then a new version of the last reply changes the scene, and its item and money changes are not counted again.

## Story clock

The Clock is a 24-hour time of day kept apart from the Calendar. It moves only with the story: a reply, the character's own status block or the author sets it. It never runs in real time.

- **The time a reply gives is the time**, also when it is earlier than the one on record: then the record was wrong. Without a Date line, a time six hours or more back is the next morning, and the calendar moves on a day. From the evening to the small hours it is the next day also when the old date was written again.
- **Dates** may be corrected in either direction. A day and month without a year keep the year, or take the one next to it when that lies nearer (`2 January` after `28 December, Year 417`), and the story's own week goes on (`carryDate`). `Year: 420` alone corrects the year; `Day`, `Month`, `Year` and `Weekday` on lines of their own are one date. `two weeks later`, `+3 days`, `next month` and `a year later` move the date on (`moveDate`). In a story that only counts its days a month is 30 and a year 365; how a month of this world's own goes on nobody knows, so there only the year moves.
- **Rolling on**: `Day N` counts up, weekday names move on, and a month and day (`June 21`, `21st of June`) roll into the next month (February has 28 days, or 29 when the story is already on the 29th).

### What the reply shows its reader

Many characters write a header or a status block of their own (`Friday, 9 June | 08:30 | Early summer`, or `Date: … | Time: … | Season: …`). `visibleScene` in `ui/visible-scene.js` reads the date, the time and the season from one at the top of a reply, and from one at its end once two replies in a row have it. Where it disagrees with the hidden lines of the same reply, the visible one is right (`withVisibleScene`). A header stands at the start of the story and the hidden lines at its end, so hidden lines up to two days later stay. A reply without a hidden update, or cut off inside it, gives an entry of its own (`shown: true`) with these three only: it says nothing about the people, and one from before a save by hand is old news. Notices, letters, dialogue, hidden blocks and the panels of `<Blocks>` are not read. Nothing has to be set up; listing the lines by hand, below, also keeps the AI from tracking them twice.

## Parts

**What the World State tracks** has a switch for each part, grouped as Scene (Calendar, Season, Clock, Location, Weather, Atmosphere, Scene phase, Arc phase, Open threads), People (You, In the scene, Stepped away) and Details (Outfit, Position, Condition, In hands, Mood, Agenda, Opinion of you). A part that is off is left out of what replies receive and of the example block, and story lines for it are ignored. What is saved for it stays for when it is switched back on. A part fed by the status block is marked "from the status block".

## The character's own status block

Some character cards write their own world state in every visible reply, such as:

```
WORLD STATE
Day: 417 | Date: June 21 | Time: 15:55 (Afternoon)
◆ World of Od Lagna → Lugunica → Mathers Domain → Roswaal Manor → Greenhouse
Condition: Dragon's Blood Curse, Dread (Moderate)
Present: Beatrice · Petra
```

**Find it in the last reply** looks through the last five replies for the newest such block (three or more different `Label: value` lines in a row, `|` and ` · ` splitting a line, a line of places joined by arrows read as Location, repeated labels joined; dialogue, scripts and stray prose lines are not blocks) and lists its lines, each with the part it would feed. The author picks lines to list (up to 24) and can then rename a line, add one the character does not write yet, choose what it feeds (Calendar, Season, Clock, Time, Location, Weather, Atmosphere, Scene phase, Arc phase, Your condition, Who is in the scene, or nothing), mark it **Shown** or **Left out**, remove it, or clear the list.

- Replies are told the block's title and lines in order, which lines to leave out, and never to repeat its lines in the hidden update block or write a second status block. The hidden update block no longer asks for a part a shown line feeds, so nothing is tracked twice.
- A shown line that feeds a part gives the World State its value, read from the newest reply that has it (up to 60 replies back, values read the way the page lists them, a closing full stop dropped). Readings apply at their own message, in order with the story's hidden lines: a reply's own hidden lines first, then its block. For Who is in the scene the two readings before the newest are applied too, so someone the story then sends off screen is known; for the clock, the last exact time before a block that only says `Afternoon`.
- A Present value names people (split on `·`, commas, `and`, `&`, `;` and `/`); the player, `you`, and phrasings such as `None`, `N/A`, `No one else` or `Just the two of you` add nobody. Named people are in the scene; anyone else recorded as present has left it; someone who stepped away stays away.
- A line Left out feeds nothing; the World State tracks that part itself from the value shown when it was left out.
- The author's save records what the block said then (`world.savedCard`): the same reading afterwards does not undo the edit, a new one (a swipe, a later reply) does. Pausing tracking, switching parts and the clock's switch keep the values shown.

## History filter

Each story reply ends with hidden update blocks that only the workspace reads. Their results already reach the next reply as the current state, so the old blocks in the history are only weight, and SillyTavern's World Info scan reads them too: a name in an old update (someone off screen) would wake lorebook entries for people who are not in the scene. The extension registers a generate interceptor (`generate_interceptor: radianceWithinHistoryFilter` in `manifest.json`). SillyTavern hands it copies of the chat messages after regex scripts and before the World Info scan and the prompt are built; it replaces each story reply that holds a hidden block with a copy without it. The saved chat is untouched, and the message being continued keeps its text. It only acts while the Radiance Within preset is selected.

## The pages

- **World State**: the overview (Calendar, Season, Clock, Location, Weather and Atmosphere pills, the Arc phase and Scene phase bars, open threads), the **Story clock**, the story tracking switch and status, **You** (Outfit, Position, Condition, In hands), **In the scene** (a card per person with Mood in the header, then Agenda, In hands, Opinion of you, Position, Condition, Outfit), **Stepped away** (where each person went, since which message, and their opinion of you; at most 4), **Planted seeds** (sealed, see [seeds.md](seeds.md)), **The character's own status block** and **What the World State tracks**. Story changes show "Reply N"; the badge clears once the author edits that entry. The status line reports the last reply that changed this page and how many details were left out.
- **Inventory**: money carried per currency, every item with how many, where it is kept, what it is and how it was got, and the same tracking switch.
- **Response preview** (HUD): separate World State and Inventory tabs. The World State tab shows Scene phase and Arc phase bars, a sealed Planted seeds line, and people who stepped away with their opinion of you; the Inventory tab counts kinds of items.
- Names are checked the way the story matches them: `Archive keeper` is refused while `The archive keeper` exists, and `ropes` while `Rope` exists. Removing a person or an item asks first; editors warn before closing with unsaved changes. Money fields refuse text a number field cannot read, a new currency without an amount, a currency already listed, and more than 12 currencies.
- The author's first edit takes the story's changes so far into the stored values and records those reply blocks as taken in, so they count once. Turning tracking off keeps what the story did.

## Older workspaces

A workspace without `inventory.items` is migrated once:

- the `inventory` block is added right after World State when World State is in the stack;
- a custom block using the ID `inventory` becomes `custom_inventory` (order and visibility kept), and a custom tag `Inventory`, `Inventory_Update`, `Current_World_State` or `Current_Inventory` becomes `<tag>_Custom`;
- the Character Sheet's number field `Gold` and list field `Inventory` are removed (later deliberate fields are kept);
- the free-text "People in the scene" becomes people in `world.cast`;
- a single-paragraph thread list is split into one thread per sentence.

Character Sheet meters and numbers now start at numbers; a meter's start stays between 0 and its maximum. Older starts such as `75%` become 75 and `full` becomes the maximum.

## The roleplay comes first

Every record is a memory of the chat and never outweighs it. `ROLEPLAY_FIRST` in `story-language.js` says so once for all systems, in the slot of `native-language.js`, while any tracker is on: where a record disagrees with what the chat has shown, newest messages first, the reply follows the chat and corrects the record if its update has a line for it. What a record keeps hidden (Planted Seeds, a truth in the Notebook) or adds beyond the chat is no disagreement. The World State repeats it for the date, the season and the time, and Body State for wounds. Abilities still outweigh a lorebook entry, which describes them as they were at the start.

## Language

The story language (Settings) is for the roleplay only; every tracker is in English. `story-language.js` holds the rule and says so for all of them at once: in the preset's `[[Language]]`, or beside a preset without that tag (`native-language.js`), where an English story gets one line about the trackers while any is on.

What an older chat holds in another alphabet (`otherAlphabet` in `ui/story-names.js`) is asked for once more: names through `namingRule` ("Лиана.Name: Liana", read by every tracker), scene and person lines with the ones not recorded yet, open threads by closing and opening them again, abilities by `Changed: … | Name: …`. Item names, buildings and the player's own name are left alone.

A story in another language spells names its own way, so `namedInUpdates` (`ui/reply-blocks.js`) takes whoever has a World State line or a thought in such a reply as named by it.
