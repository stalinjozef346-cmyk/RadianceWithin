# NPC Relationships

NPC Relationships keeps the love lives of the people around the player: love interests, boyfriends and girlfriends, husbands and wives, and how it ends. In the background, people who keep coming back fall in love, date, become a couple, get engaged, marry, quarrel, make up and part, step by step as story time passes, for reasons that fit what they like, dislike and want. One of the two may be somebody the player has never met: Blake, the player's brother, gets to know Fiona, a baker, and a year later they marry. The player opens the page to see what changed; their character knows only what they saw or were told.

Romance only, by the player's decision of 23 December 2026: friendships, family, service, work and every other tie are left out, in the prompt, in what is read from replies, on the page, and in what older saves hold. It has no World State tab. It belongs to one chat. The player's own ties are in Bonds, their relatives in the Family Tree.

Files: `ui/npc-relationship-model.js` (records, their rules, the two views), `ui/relations-tracking.js` (hidden blocks, projection, prompt), `native-relations.js` (chat reader and prompt slot), `ui/npc-relationships.js` and `.css` (page), `ui/story-people.js` (people World State and Bonds know, shared with Rivals), `ui/family-names.js` (whether two names mean one person, shared with the Family Tree).

## How the story uses it

Each story reply receives `<Current_Relations>` in the slot `radiance-within:relations` (in chat, depth 0, system). It lists every pair, people in the scene first: the step they are on, since how many story days, what happened last, and what the player's character does not know. Below it stands what each of them is like. The pairs stay under about 3,600 characters; the rest is counted.

A reply may end with a hidden block:

```
<Relations_Update>
New: Blake (Subaru's brother) & Fiona (baker in Costuul) | Love interest, warm | They met over a burnt loaf. | Subaru knows: no
Changed: Doran & Lissa | Engaged, warm | He asked her at the well. | Why: a year of courting | Subaru knows: no
Learned: Doran & Lissa | Engaged, warm | Mina saw the ring | How: Mina told him
Person: Fiona | Likes: old songs | Dislikes: broken promises | Wants: to keep her bakery
</Relations_Update>
```

The steps are love interest, dating, couple, engaged, married; two people can also be separated or broken up, and every step has a tone (warm, steady, strained, in conflict, distant, reconciling).

Also read: `Off-screen`, `Ended`, `Removed`, three people on one line, `[New]`, `New tie:`, labels on lines of their own, `Friends → rivals`, `once friends, now enemies`, moods alone (`Colder`).

- A chat with nothing written down asks once for up to three love interests or couples that the card, the lore or the scenes already give. If there are none, somebody who keeps coming back may have met a new person and taken an interest in them. After that a reply reports only a change.
- When three story days pass without a change (or one day and twelve replies; without dates in the story, twelve replies), the next reply is asked for one small thing that happened out of sight: time together, a gift, a quarrel, making up, or one step. With fewer than three romances it may also be somebody new. From six on, none is started without a scene. Romances that are over do not count. Nothing moves while story time stands still.
- "Who keeps coming back" is worked out from the chat: known to World State or Bonds, named in at least three replies over some time, and not the player's partner (`recurring` in `native-relations.js`).
- One step at a time, days or weeks apart, is asked of the AI, not enforced: when the story itself weds two people, that is so.
- Nothing is written to the chat's saved values by a reply. The page and the prompt project the reports over the stored records, so swipes, edits and deleted replies count as shown. A change by the player first takes all reports in (`npcRelations.absorbed` holds their keys), then applies.

## What the character knows

Truth and knowledge are apart. A change counts as unseen unless the line plainly says that the player's character knows; "only Ram knows", "everyone but Subaru" or no word at all mean unseen.

- `Learned` stores the line's own words and the moment they fit. A newer secret between the two is not given away with it.
- Something seen while the character does not know of a secret change is stored twice: what is so, and what the character takes it for.
- A role or fuller name that came with an unseen line is kept in `seen` on the person and stays out of the Known view.
- The prompt says for each couple what is unknown: "does not know", "still believes: Love interest, warm", "does not know this, only: …".
- The blocks are secret text for other extensions: `history-filter.js` takes them out of their requests.

## What a line may change

- A new pair must be a romance (`LOVE_BONDS` in the model). "Colleagues, dating" and "Lord and maid, in love" are; "Friends", "Twin sisters", "Cousins, close friends" and "Sponsor and candidate" are not, and are left out without a message.
- `onlyLove` cuts stored records down in the same way: a pair without romance goes, with the people who were there only for it; what came before the first romantic step goes too; "friends" after a romance reads as broken up.
- "Changed: friends" ends a romance: "Broken up", or "Feelings faded" when it was an interest.
- Love is for adults, and never with the player's partner: such a line is left out, with a note under "NPC Relationships in this chat". When a story romance turns out later to have a child in it, it is removed.
- `Person` fills in likes, dislikes, wants and nature for somebody in a pair. A newer word replaces that part; on a person the player edited it only fills gaps.
- `New` for a couple that is already there only fills in or raises it.
- What the player corrected stays until a `Changed` line moves it.
- Words that name no romance never change what two people are.
- The player can take back what the character knows of a couple, whole or for one moment (`hideRelationship`). What happened stays recorded.
- What the player removed is not brought back (`removed`: `person:…` and `tie:…` marks, at most 60). Adding it by hand lifts the mark.
- A name that could be two people changes nobody and is counted as unclear. Two offices (Captain Voss, Dr. Voss) or a doubled first name (Anna, Anna-Lena) are two people.

## The page

Couples (a map, and for the chosen two the path of steps that led here with their days), What changed (the newest first, with the reason), People (likes, dislikes, wants). "Story overview" shows the truth, "Known to your character" what they learned.

## Records

| Field | Meaning |
|---|---|
| `npcRelations.enabled` | The love lives are used in this chat. Off: nothing is sent or read, everything is kept |
| `npcRelations.tracking` | The story may add and change couples. Follows the player to new chats |
| `npcRelations.data` | `{ actors, connections, removed? }` |
| `npcRelations.absorbed` | Keys of reports already taken in |

- Person: `id`, `name`, `role`, `note` (what they are like: `Likes: … Dislikes: … Wants: …` or the player's own words; the AI reads it, the Known view does not show it), `origin` (`manual`, `story`, `example`), `seen?` (`name`, `role`).
- Tie: `id`, `aId`, `bId`, `origin`, `note`, `baseline` (`visibility`, `storyTime`, `source`, `state`), `events`.
- State: `bond`, `tone`, `summary`, `tie?` (its own name, such as "Childhood sweethearts").
- Change: `id` (`e_…` from the story), `sequence`, `asOf`, `kind`, `visibility`, `storyTime`, `source`, `title`, `summary`, `why`, `state`. A `discovery` points at the moment it is about with `asOf`.

Limits: 60 people, 80 ties, 40 changes for a tie (the oldest unseen ones go first; what is so now and what the character knows stay), 800,000 characters in all. Records from before 23 December 2026 load as they are: personality, likes, context and the like become one note.

## Tests

`tests/relations-tracking.test.mjs` (reading, knowledge, names, prompt, switches, own edits), `tests/npc-relationships-refresh.test.mjs` (records, page, old saves), `host-tests/story-rescan.test.mjs`.
