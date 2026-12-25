# Bonds

Bonds track how each other character feels about the player character, per chat. They keep the original Megumin Suite Bonds fields (Affection, Trust, Desire and Tension by default, or any meters, numbers, text or lists the author sets), but change at a believable pace.

## Why the change

In the original suite ([v11Rules.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/prompts/v11Rules.js), [registry.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js)) every reply wrote a full Bonds line for everyone in the scene, and only the prompt asked that a meter "move at most 10 in one reply unless the scene plainly earns more". Nothing enforced it: a written total always won, no reason was required or kept, and +10 every reply took Affection from 20 to 100 within ten replies.

Radiance Within reports only changes, each with its reason, and the extension, not the story, decides how much of a change counts.

## Pace

Each meter or number field has a pace, chosen on the Bonds page or in the Bonds field editor. Steps are for a 0–100 meter; a meter with another maximum scales them.

| Pace | Most per reply (rise) | Rise budget over about ten replies | Most per reply (drop) | Drop budget | Default for |
|---|---|---|---|---|---|
| Slow | +2 | +6 | −5 | −15 | Affection, Trust, Respect, Loyalty, Reputation |
| Steady | +3 | +10 | −8 | −24 | Desire, Fear, Grudge, Suspicion, any other field |
| Quick | +6 | +18 | −12 | −36 | Tension, Anger |

- **One step per reply:** the step is for the whole reply. Several lines or blocks in one reply that move the same field in the same direction share it and are kept as one line with their reasons joined. A meter with a small maximum still moves at least 0.1 a reply, near its top too, with a budget of at least 0.3; the Pace card shows these smallest steps.
- **Budget:** the changes of one person's field over the last 20 chat messages (about ten story replies) share the budget, so steady small gains cannot stack scene after scene.
- **Near the top:** once a meter is past half its maximum, a rise counts for less: ×0.75 from 50%, ×0.5 from 70%, ×0.3 from 85%.
- **Drops:** larger than rises, because trust is lost faster than it is built.
- **Turning points:** a change the story marks `major` (a rescue, a confession, a betrayal) may move 2× the step for a rise or 3× for a drop and skips the budget, once in 40 messages per person and field. Another one within that time counts as an ordinary change.
- **Range:** a meter stays between 0 and its maximum. If the author lowers a maximum below a stored value, the meter reads as full; the stored value is kept for when the maximum goes back up.
- **Reasons:** a change without a reason does not count. A reason has to say something: it needs at least three letters, not one letter repeated, and stand-ins such as `none`, `n/a`, `no reason given`, `ok`, `...` or a template slot do not count. A bracket that holds only `major` marks a turning point and gives no reason, so that change does not count either.
- **Author edits:** numbers the author types on the Bonds page are not held to the pace and do not use the budget. The editor shows one decimal place, and only the fields the author changed are saved and recorded.

A change that counts for less keeps both numbers ("Affection +2 of +6 asked") and says why ("Held back: more than one reply can move it"). A change that counts for nothing is not added to the person's history; the status line reports the latest one.

With the defaults, thirty replies in a row that each ask for +5 Affection take a stranger from 20 to about 38, and 120 such replies reach about 90.

## What the story model receives

While the Bonds block is in the chat's block stack, it has fields, tracking is on (`bonds.tracking`, on by default), and the Radiance Within preset is selected, each story reply (normal, swipe, regenerate, continue) receives one system prompt at depth 0 (slot `radiance-within:bonds`):

```
Bonds tracking: how each other character feels about Kai, carried between replies. Feelings only: never clothing, posture or place.
<Current_Bonds>
The archive keeper: Affection 24/100, Trust 34/100, Desire 0/100, Tension 16/100
- Recent: reply 8 Affection +2 (you asked about her late mentor and listened); reply 8 Trust +1.5 (you kept your word about the cabinet)
</Current_Bonds>
Fields and pace: Affection (slow), Trust (slow), Desire (steady), Tension (quick). Someone new starts at Affection 20, Trust 30, Desire 0, Tension 10.
How bonds move:
…
```

People in the World State scene come first, then whoever changed most recently, at most 10, each with their last 3 changes and reasons. The rules ask for small, reasoned changes and say that the extension limits them as well. **See what the AI receives** on the Bonds page shows the exact text.

## What a reply reports

Only when a number moved, right after the story and before the final `<Blocks>` envelope when the reply has one, since the preset lets nothing follow that envelope, in an HTML comment the reader never sees:

```
<!--
<Bonds_Update>
Mira.Affection: +1 (she laughed at your joke about the ferry)
Mira.Trust: -4 major (you sold her brother out to the guard)
Old Tomas.Known: Affection 60, Trust 55 (he raised you after the fire)
</Bonds_Update>
-->
```

Reading rules:

- Blocks are found as the Notebook's and World State's are (`ui/reply-blocks.js`); the reader never sees them. A block written inside a block of another kind (a `<Bonds_Update>` inside a `<World_Update>`) is read on its own, and both are hidden; the same kind inside itself is not read.
- `Name.Field: +N (reason)` or `-N (reason)`; also `Name: Field +N (reason) | Field -N (reason)`, as the original lines read. A total such as `45/100` becomes the change from the current value; a change in the brackets (`45/100 (+5 reason)`) wins over the total. `=`, `same` and `unchanged` change nothing.
- The reason is the text in brackets, or after a dash or colon. Template lines from the example (`Name.Field`, `what in this reply moved them`) change nothing.
- `major` (or a trailing `!`) marks a turning point.
- `Name.Known: Field N, Field N (reason)` sets starting numbers for someone with a history from before the story, once, only before anything else is recorded for them, and only with a reason. A meter starts at most at 80% of its maximum (a history earns a head start, not the top); a number stays within ±1,000,000. A name that is a longer or shorter form of someone already tracked ("Mira Vale" when "Mira" is tracked) is not a new person, so its starting numbers are left out.
- A text or list field is set as written: `Mira.Status: friends (after the duel)`.
- Lines about the player are left out and counted: `{{user}}`, `you`, a name followed by `(you)` or `(me)`, the persona's name in any word order, with or without a title (`Mr. Kai Tanaka`), or one of its words alone (`Kai`), also with a possessive or an honorific suffix (`Kai’s`, `Kai-kun`, `Tanaka-san`). A title with only part of the persona's name (`Mrs. Tanaka`) can be a relative, so it stays a person. Fields Bonds does not have are left out and counted as well.
- A name matches exactly (ignoring a leading "the"), or the single person whose name holds every word said. Up to 40 people.
- The player can join two entries of one person (`joinPeople`). The joined one keeps the other name in `also`, up to 8, and a line under any of these names finds it. Whoever was known first keeps their numbers, with what the other gained on top; a number set by hand stands.
- Each block has its own key. The author's first edit on the page takes the story's changes so far into the stored values; a later swipe or regeneration of the last reply taken in does not count its changes again.

## Stored values (per chat workspace)

| Key | Meaning |
|---|---|
| `blockFields.bonds` | The fields: `{ label, type, max?, start, pace? }`, pace `slow`, `steady` or `quick` for meters and numbers. |
| `bonds.people` | Up to 40: `{ name, also?, values: { field: number or text }, log: [{ at, kind, field, requested?, applied?, from?, to?, text?, reason, major?, limit? }] }`, each person's changes from the last 40 messages, which the pace reads, and the 40 newest before them, at most 300; past 300 the oldest go first, but never a turning point still in its cooldown, and changes the budget reads go last. |
| `bonds.tracking` | Story tracking for this chat. On by default. |
| `bonds.absorbed`, `bonds.tailIndex`, `bonds.tailKeys` | Reply blocks already taken in (`b` + 16 hex digits, up to 20,000, so a long chat never counts an old reply twice), and the latest one, as for World State. |

A new chat starts with the default fields and nobody. Older chats keep their fields; a chat whose Bonds has no fields tracks nothing until fields are added. A custom block that used the tag `Bonds_Update` or `Current_Bonds` is renamed `<tag>_Custom` once.

## The pages

- **Bonds** (Extension Configuration, after Inventory): story tracking switch and status, **Pace** per field, and a card per person (people in the scene first) with meters, the last four changes with reasons and what was held back, Edit and Remove (asks first).
- **Response preview** (HUD): the Bonds tab shows up to six people with their meters and their latest change and reason.
- **Blocks:** the Bonds row opens the page and the field editor, which has a Pace column.
