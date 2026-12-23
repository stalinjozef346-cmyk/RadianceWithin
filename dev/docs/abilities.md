# Abilities

Abilities are the player character's own spells, skills, techniques and the like, per chat. The page lets the author describe each one, and every story reply receives what each ability does, what it costs, its limits, pros, cons and drawbacks, and who in the story knows about it. The original Megumin Suite has no such system: its only related piece is a free "Skills" list field in the Character Sheet pack ([registry.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js)).

Abilities sits in Extension Configuration after Bonds. It is not a reply block and has no HUD tab: it is extension-side context, like the Notebook.

## Switches

- **Use Abilities** (`abilities.enabled`, on by default) is a feature switch like Body State and Family Tree. Off: story replies receive nothing about abilities, the story cannot add or reveal any, the page shows only the switch, and page actions explain that Abilities is off. The abilities are kept.
- **Let the story add and reveal abilities** (`abilities.tracking`, on by default). Off: replies still receive the abilities, without the reporting instructions, and only the author changes them. Switching it off first takes in everything the story reported so far.

## An ability

| Part | Meaning |
|---|---|
| Name | Up to 80 characters, used once per chat (ignoring case and a leading "the"). |
| Type, Level | Optional short labels: Spell, Skill, Technique, Passive, Talent, Ritual or anything else; Novice, rank 2… |
| What it does | Up to 1,200 characters. |
| Cost, Limits | What using it costs (mana, blood, a use per day) and its cooldown, range or conditions. |
| Pros, Cons, Drawbacks | One per line. Drawbacks are what using it takes from the player. |
| Who knows | Only the player (default), the player and named people, or everyone (the names already listed are kept). |
| Can be used now | Ready, or lost or sealed. |
| Picture | Optional PNG, JPEG or WebP, resized in the browser to WebP of at most 256 px and 60,000 characters; 1,200,000 characters for all ability pictures in a chat. Shown on the far side of the ability's description. Never sent to the model. |

Only the player's abilities are tracked. Other characters' abilities are not part of this list.

## What the story model receives

Slot `radiance-within:abilities`, set on `GENERATION_STARTED` for story turns (normal, swipe, regenerate, continue) while the release preset is selected and Abilities is on, as `setExtensionPrompt(slot, text, IN_CHAT, depth 0, no World Info scan, system role)`, and cleared on settings-ready, end, stop, chat and persona changes, like the World State and Bonds slots.

```
<Player_Abilities>
Kai's own abilities: spells, skills, techniques and the like. …
- Frost Lance (Spell, Adept)
  What it does: …
  Cost: 10 Mana
  Limits: …
  Pros: Strong at range; Can pin someone who runs
  Cons: …
  Drawbacks: …
  Who knows: Kai and The archive keeper
  Lorebook entry: "Frost Lance"
Rules: …
<!--<Abilities_Update>
Revealed: Ability name -> Character name (how they learned of it)
Learned: New ability | Type: Spell | Does: … | Cost: … | Drawbacks: …
Changed: Ability name | Cost: the new cost | Why: what changed it
Lost: Ability name (why)
</Abilities_Update>-->
</Player_Abilities>
```

The rules say that an ability works exactly as written (its cost is paid, its drawbacks happen and its limits hold), that this list wins over a lorebook entry that describes it differently, that a character not listed under "Who knows" does not know the ability exists and only reacts to what they see, that the player uses an ability only when the player's message says so, and that a lost ability cannot be used. Lost abilities are listed last. A full entry names at most eight people who know it ("and 3 more"). The text stays near 9,000 characters: abilities past that get one line each (name, type and how many know it), and past about 10,500 characters the rest are only counted. With no abilities, replies receive only a short note on how to report a first ability (under 600 characters), and nothing at all when story updates are off.

## What a reply reports

- The block is found as the Notebook's, World State's and Bonds' blocks are (`ui/reply-blocks.js`); the reader never sees it.
- Bold, italic and code marks around verbs, labels and names are ignored, and several reports on one line separated by `;` are read one by one. `None` or `No changes` in an empty block changes nothing.
- `Learned: Name | Type: … | Does: … | Cost: … | Limits: … | Pros: … | Cons: … | Drawbacks: … | Level: …` adds an ability, known only to the player, marked "Added by the story in reply N". `Learned: Name - what it does` or `Learned: Name: what it does` also works. `Learned: Name (Spell)` sets the type when the brackets hold a kind of ability, and gives the reason otherwise (`(taught by Mira)`). Only an ability with the same name counts as already recorded ("Heal" is not "Greater Heal"); it only gets its empty parts filled, and the author's text is never rewritten by a repeat. A story-added ability keeps the same id every time the chat is read, so it can be edited, given a picture or removed at once.
- `Revealed: Name -> Mira, Old Tomas (how)` or `Revealed: Name to everyone` adds people to who knows. With `to`, a name that itself holds "to" (`Path to Ruin to Mira`) is matched against the recorded abilities. A clause (`who saw it in the hall`) or anything longer than four words is not a person. The player (their name, or one word of it), `you` and repeats are left out; a group such as `the whole village` or `the crowd` means everyone.
- `Changed: Name | Part: new text | Why: reason` replaces the named parts.
- `Lost: Name (why)` (or `Lost: Name - why`) and `Regained: Name (why)` mark it lost or ready again.
- A line about an ability the player does not have, template lines from the example, and unreadable lines change nothing and are counted on the page.
- Each change keeps a short history (the last 12) with the reply number and reason; the card shows the latest one.
- As for World State and Bonds, the author's first edit takes the story's reports so far into the stored list (`abilities.absorbed`, keys `a` + 16 hex digits, up to 20,000), and a later swipe of the last reply taken in does not count its reports again.

## Lorebooks

**Add from a lorebook** lists the enabled, not excluded entries of the SillyTavern lorebooks that apply to the open chat: books with the Persona scope first, then entries that read like an ability (spell, skill, technique, magic, cost, cooldown…). Each chosen entry becomes an ability named after the entry. Labelled lines in its content (`Cost:`, `Drawbacks:`, `Pros:` with a list under it, `Limits:`, `Type:`, `Level:`…, bold or not) fill those parts; lines under a label with nothing after it belong to that label up to a blank line; the rest becomes what it does. The ability keeps a reference to the entry, the card shows where it came from, and **Update from lorebook** asks first, then copies the parts the entry describes in again. While included entries from the persona's lorebook or entries that read like an ability are not added yet, the page says how many. An entry already added cannot be added twice. Without lorebooks that apply to the chat, the picker says so. SillyTavern's own World Info engine still decides when lorebook entries are sent; the ability's text is sent with Abilities either way, and its model text names the entry.

## Stored values (per chat workspace)

| Key | Meaning |
|---|---|
| `abilities.enabled` | Feature switch, on by default. |
| `abilities.tracking` | Story updates, on by default. |
| `abilities.items` | Up to 60: `{ id, name, type, level, does, cost, limits, pros, cons, drawbacks, everyone, knownBy:[names], lost, image, source:'you'|'story'|'lore', lore?:{bookId, entryId, book, title}, history:[{kind, at?, text, reason?}], addedAt?, updatedAt? }`. |
| `abilities.absorbed`, `abilities.tailIndex`, `abilities.tailKeys` | Reply blocks already taken in, and the latest one, as for Bonds. |

The standalone preview shows two sample abilities; a new chat starts with none. A custom block that used the tag `Abilities_Update` or `Player_Abilities` is renamed `<tag>_Custom` once. Imported backups have ability pictures decode-checked like family and rival portraits.
