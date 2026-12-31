# Radiance Within — retained interface inventory

This inventory describes the current eighteen-destination UI, organized into Preset Configuration, Extension Configuration and Settings. It supersedes the earlier navigation catalog. Source reference: [Megumin Suite 11.5](https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d), commit `215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d`, inspected on 26 November 2026. Response preview is a local presentation feature of this adaptation.

The interface is a browser-local prototype. A working control changes preview state; it is not evidence that native model execution or host integration is complete.

## Navigation and shared controls

| Category | ID | View | Scope in a future adapter |
|---|---|---|---|
| Preset Configuration | `preset` | Preset & Thinking | Per profile, with an explicit sharing choice |
| Preset Configuration | `style` | Writing | Per profile, with an explicit sharing choice |
| Preset Configuration | `addons` | Language & models | Per profile, with an explicit sharing choice |
| Extension Configuration | `preview` | Response preview | Presentation only; reads current configuration and sample scene |
| Extension Configuration | `blocks` | Blocks | Per profile, with an explicit sharing choice |
| Extension Configuration | `world` | World State | Scene, story clock, cast, the character's own status block, part switches and the sealed Planted Seeds section, per chat; see [world-state.md](world-state.md) |
| Extension Configuration | `inventory` | Inventory | The player's items and money carried, per chat; see [world-state.md](world-state.md) |
| Extension Configuration | `bonds` | Bonds | How each character feels about the player, with reasons and a pace per field, per chat; see [bonds.md](bonds.md) |
| Extension Configuration | `abilities` | Abilities | The player's spells, skills and techniques: what each does, cost, limits, pros, cons, drawbacks, who knows it and a picture, per chat; see [abilities.md](abilities.md) |
| Extension Configuration | `quests` | Quests & Tasks | Local ledger and reply HUD; native assignments/progress/rewards per player/chat/branch |
| Extension Configuration | `body` | Body State | Display preference per profile; actual injuries/resources/equipment per chat |
| Extension Configuration | `family` | Family Tree | Separate local bot families; native history must also respect chat/branch identity |
| Extension Configuration | `layout` | Building Layout | Persistent local geometry; separate current scene; people kept apart on the plan; reported room from replies; native bot/chat/branch binding remains future work |
| Extension Configuration | `reputation` | Fame & Infamy | Public records for explicit audiences; stable native player/chat/branch binding remains future work |
| Extension Configuration | `rivals` | Rivals | Original proposals and accepted reference; future player/bot/chat/branch ownership and separate private narrator state |
| Extension Configuration | `relationships` | NPC Relationships | Recurring NPC anchors, connected cast and journal; independent world and player-knowledge projections |
| Extension Configuration | `notebook` | The Notebook | Settings and truths per chat |
| Settings | `settings` | Settings | Shared workspace preferences |

Preset & Thinking is the initial section. Three rail buttons open the three categories and their respective sidebars: Preset Configuration opens Preset & Thinking, Extension Configuration opens Response preview, and Settings opens workspace preferences. Search and the mobile drawer expose the same seventeen destinations. Save changes, Reset, import/export, Dev and Save & Close remain available. The global preview power switch is removed. The four feature switches are Dialogue Colors, Cinematic Sounds, Body State and Family Tree; ordinary tabs, selectors, block membership/visibility and editor actions remain. Save feedback means browser-local persistence.

## Buttons beside the message box

Two buttons sit right after SillyTavern's own (☰ and the extensions wand) at the left of the message box. Megumin Suite's floating wand is hidden while they are there. Its window holds Megumin's own writing styles, reasoning modules and preset options, which the Radiance Within V 3.2.1 preset replaces, so the workspace does not open it.

- **World State** (globe) opens the panels Megumin Suite draws under a reply (World State, Bonds, NPC Inner Chatter, Notebook…) in a pop-up window, instead of under every reply. The window shows the newest reply's panels and follows new replies, can step to earlier replies, can be moved by its header and resized, and closes with Escape. Its tabs and buttons (Revert, Edit, Read again) keep working, because Megumin's own card is moved into the window and back, not copied; Megumin's tracking reads the reply text, so nothing it tracks changes. A reply's choices stay under it, without the tabs. **Under replies too** shows the panels under each reply again (remembered in this browser). Chomusuke at work shows in the window and as a dot on the button. Without Megumin Suite, the button opens the workspace's World State page.
- **Quick access** (compass) lists the workspace's own systems that are not reply panels, only those switched on: Abilities, Family Tree, Building Layout, Fame & Infamy, Rivals, NPC Relationships. Picking one opens the workspace on that page (`?page=` on the workspace address, accepted only for a known page). It also offers the whole workspace. Arrow keys, Home, End and Escape work in the list; closing the workspace returns focus to Quick access.

## Preset & Thinking

The current catalog contains three native IDs:

| ID | Display name |
|---|---|
| `v11-voice` | V11 Тайна |
| `v11-writers-room` | V11 Тайна · Writers’ Room |
| `v11-deepseek` | V11 Тайна DeepSeek |

Choose the engine directly, inspect its description and create a named local draft where the editor permits it. This page contains only the Preset and Thinking subtabs. Thinking settings include the compatible framework, supported Thinking Cap and reasoning-length choice. These local drafts are accessible without a custom-thinking switch or a `cotEnabled` gate. Gemini-specific switches have been removed. Switching compatible engines should preserve a valid custom writing style and a supported cap.

The approved FullPanorama header follows example 2: the original radiant cat and gold title are fully visible above the heading, description, help link and tabs. A seamless navy fade blends the artwork into the page without a framed border. Artwork and copy remain stacked responsively, so the content does not cover the cat or title. Other destinations keep the subdued ambient background.

Story Settings and its narrative fields, templates and reusable saved configurations have been removed. Their earlier values are discarded during restore and import. Writing and the retained preset/thinking controls remain available. The later toggle cleanup separately removes dialogue/narration balance controls.

**DeepSeek reliability note:** upstream warns that the model may omit structured updates after the prose. The lean interface keeps direct state editing and does not imply that automatic tracking has been verified for this variant.

Sources for retained engine concepts: [preset UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/ui/tabs/coreAndCot.js), [engine compatibility](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/engines.js).

## Writing

V11 Default and V11 Inside provide the current engine voices. Nine style templates and a local custom library remain available. Users can create a style, select tags, add inspiration notes, write a rule, edit a copy and delete their own drafts. Built-in choices remain distinct from editable local copies.

The sidebar name is Writing; the page continues to use writing-style terminology where it describes the library and editors.

The dialogue/narration ratio switch and percentage control are removed. Any assistance action is explicitly unconnected in this phase and must preserve unsaved editor content when explaining that limit. The production option is a direct, explicitly requested task using the selected connection.

Sources: [Writing Style UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/storyconfig/ui.js), [built-in styles](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/data/directStyles.js).

## Writing Check

A page under Preset & Context. It reads the chat's recent story replies locally (no model call, no edits) for the prose habits the Radiance Within Writing Style already names: repeated narration phrasing and openings, clichéd wording, repeated action tells, negated-contrast flourishes, anaphora, "If" openings, negation as atmosphere, retelling the player's message, habitual "Wait," openings in dialogue, stock closing handoffs and stock comfort lines. The narration bans read narration only; dialogue is exempt, as the style says. Each finding names its preset rule and can be ignored. An optional quiet reminder for the next roleplay reply points back to those rules and restates their allowances. See [writing-check.md](writing-check.md).

## Language & models

Retained controls cover output language, user pronouns, **Dialogue Colors** (`addons.color`) and **Cinematic Sounds** (`onomatopoeia.enabled`). These are the two feature switches in Language & models. Body State and Family Tree have their separately requested enable/disable controls. The former gameplay tiles, dice, immersive HTML, death/combat rules, direct-language switch, Gemini helpers, sound animation and MVU compatibility switch are removed. Selecting the actual model connection belongs to the future host integration.

The character palette provides local sample drafts stored in `dialogueColors.assignments`: each record has `id`, `name`, `traits`, `color` and `avoid`. The fields let the user describe personality/color guidance, select an assigned color and note colors to avoid. Draft editing is local; the sample preview can use the selected colors.

The tracking layout is labelled **Awaiting replies**. No automatic personality inference, color assignment, character matching or drift detection is implemented. Astra will connect actual systems later. Switching colors or sounds in this preview sends no model request.

Sources: [rules UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/ui/tabs/globalAndBlocks.js), [add-on definitions](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/data/addons.js).

## Response preview

Response preview is the first destination under Extension Configuration. It presents an illustrative story reply followed by the collapsible end-of-response panel pattern shown in the user's reference. The visible tabs follow the selected block order and visibility. The preview reads current sample scene data and field configurations for the relevant panels; changing the configuration is reflected when the preview renders again.

The response panel supports tab selection and collapse/expand. The settings review covers retained preset, writing, language, dialogue color, sound and extension choices. Retired optional flags do not revive removed add-on effects in the sample or review. It does not recreate the removed point-of-view, tone or response-length controls. Editing links return to the owning configuration page so the preview does not introduce a competing copy of the settings.

The prose is explicitly a sample, not a model-generated response. Layout and data binding do not establish that arbitrary language, custom writing rules, reasoning instructions or other prompt directions have been faithfully simulated. Preview tab and expansion state are presentation-only, with no separate profile-sharing scope. Hidden Notebook truths remain managed in their own editor.

## Blocks

The Blocks page chooses what the story keeps in this chat (World State, Inventory, Quests & Tasks, Body State, Bonds, Character thoughts and the player's own custom blocks), their order and which of them are tabs in the World State window. Choices and the Character Sheet are gone. See [blocks.md](blocks.md).

Sources: [block UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/ui.js), [block registry](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js), [custom state model](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/modules/custom/model.js).

## World State

The page shows the scene (calendar, season, a 24-hour story clock that moves with the story, location, weather, atmosphere, the Arc phase and Scene phase bars, open threads), the player character (outfit, position, condition, what is in their hands) and everyone else in the scene with their mood, agenda, what is in their hands and their opinion of the player, plus up to four people who stepped away and are coming back soon (someone leaving for a long time leaves the World State). Every part can be switched off. If the character card writes its own visible status block, its lines can be listed, each marked shown or left out and set to feed a part, so nothing is tracked twice. Old hidden update blocks are kept out of the history replies read, so they cannot wake lorebook entries. Planted Seeds is a sealed section of this page. Carrying is limited to the hands for everyone, and nobody's inventory is part of the World State; the player's belongings and money are on the separate Inventory page and HUD tab. Other characters' belongings are never tracked.

While story tracking is on (the default, pausable per chat), each story reply receives the current scene and inventory in the original line form and reports only changes in a hidden `<World_Update>` / `<Inventory_Update>` block; swipes, edits and deleted replies are followed, and the author's edits win. Each part is sent only while its block is in the stack; there is no separate enablement switch. A missing model update keeps the last valid state. See [world-state.md](world-state.md).

## Inventory

The `inventory` block and page list every item the player character owns and has on them, with quantities and where each is kept (up to 60 kinds), and Wealth: the money carried right now, per story currency. It is the player's alone. The Character Sheet no longer has Gold or Inventory fields; older workspaces move them here once.

Sources: [World State UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/worldstate/ui.js), [state adapter](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js).


## Bonds

The `bonds` block and page track how each other character feels about the player (Affection, Trust, Desire and Tension by default). The story reports only changes, each with a reason, in a hidden `<Bonds_Update>` block; the extension holds each change to its field's pace (slow, steady or quick), with a step per reply, a budget over about ten replies, smaller rises near the top and rare turning points. The original suite's 10-per-reply rule was a prompt request only. See [bonds.md](bonds.md).

## Abilities

The `abilities` page keeps the player's own spells, skills and techniques. Story replies receive what each does, its cost, limits, pros, cons and drawbacks, and who knows about it: only the player until the story or the author reveals it. Replies may report reveals, new abilities, changes and losses in a hidden `<Abilities_Update>` block. Abilities can be brought in from lorebook entries, carry a picture on the far side of the description, and have their own feature switch. See [abilities.md](abilities.md).

## Planted Seeds

The Planted Seeds section of the World State page (no longer a page of its own) keeps events already set in motion: a threat on its way, a promise someone is waiting on, a canon event of the world the story follows. Story replies receive the seeds in play with when they come, what can change them and whether the player knows of them, and plant, mark known and end seeds (attended or dismissed) in a hidden `<Seeds_Update>` block. The page shows no seed in play and no count of them; the player cannot read, edit or end a seed in play. The author may plant a sealed canon event, open past seeds after a confirm, pause new planting, or forget every seed. It has its own feature switch. See [seeds.md](seeds.md).

## Quests & Tasks

Quests & Tasks uses route/reply-block ID `quests` and the local draft tag `Quest_Log`. The default HUD sits immediately after World State. Its cards show title, status, NPC/guild giver, location, description, objective progress, additional information and reward. Ongoing, Offered and History filters keep different stages distinct. The extension page edits the same records.

An offered job needs explicit acceptance. Finishing the counted objectives changes an active quest to ready-to-report; handing in/completing it and receiving a reward are separate explicit steps. Unspecified rewards never become guessed gold amounts. Local progress corrections, editing, removal and history work with browser persistence. In a chat, progress a reply states as current/target can be approved from the reply panel and is then saved into the quest, marked **From reply** with an Undo while it is the latest change; no other story extraction or inventory change occurs. Quick Fail and Abandon (with an optional reason in the notes), a typed count, a tracked quest pinned in the reply panel, Show more for long text, search from 9 quests, Ready-first then most-recent ordering, an unsaved-changes guard in the editor, kept keyboard focus and field-specific error messages complete the page. Existing Blocks controls manage membership and visibility without another feature switch. See [quests-tasks.md](quests-tasks.md).

## Body State

Body State is the permanent `body` destination after Quests & Tasks, near World State. The user's final edit cancels the earlier injury-only trigger and auto-hide-on-healing behavior. The enabled HUD and response tab remain available when the character is healthy. Disabling `bodyState.enabled` hides both displays while keeping their local records and the configuration route available for re-enabling.

The layout takes inspiration from the supplied EFT reference while retaining Radiance Within's navy/gold interface. A front-facing body shows basic bones by default and internal organs on hover, with explicit layer selection for touch and keyboard. The diagram has no permanent name boxes; accessible names, tooltips and selected detail text still identify regions. Black parts have a cross and explicit Lost / unresponsive marker in addition to their color.

Severity levels are healthy, lightly injured, injured, greatly injured, critical injury and lost/unresponsive. Icons show bleeding, fracture, infection, bandaged, healing, burn and treated conditions. Injury and treatment notes below the diagram can describe details such as a punctured lung, missing leg, bandaged forearm or magical healing.

Editable Blood (mL), Mana and Stamina trackers sit on the left, with controls to add/remove trackers. Protective equipment occupies the right side; ordinary clothes are excluded from the intended equipment list. Sample scenarios and manual record editors are local UI behavior. No injury extraction, physiology, resource regeneration, armor-effectiveness calculation or live state journal is connected. Full details are in [body-state.md](body-state.md).

## Family Tree

Family Tree is the `family` destination under Extension Configuration, separate from World State and response blocks. It groups local family records by bot, draws compact portrait-based nodes and explicit relationship lines over an actual tree illustration with a trunk, roots and leafy branches, and places pets beside the lower-right of the tree. Optional portraits belong to individual members. Every member, including the provided characters and pets, has a direct camera control; the selected portrait and Add picture / Change picture button provide the same action. A single toolbar and a tabbed character inspector reduce the amount of content shown at once; the inspector is beside the tree when the workspace is at least 1000 pixels wide and below it on narrower ones. Siblings, guardians and pets have their own legend entries, people with no connection wait in a “Not connected yet” area, and every Family editor asks before discarding unsaved changes. Original members and pets use Profile, Connections and Growth tabs, while existing characters and the user expose Connections only.

Existing characters retain names and relations without generated template fields. Original members use a customizable profile template and a meaningful-change history. Local editors demonstrate relationship assignment, profile editing, significant growth, and bot isolation. The explicit opt-out keeps saved records while hiding the feature. Live lorebook resolution, AI character drafting and automatic change classification are not connected. See [family-tree.md](family-tree.md).

## Building Layout

Building Layout is the `layout` destination under Extension Configuration and is never a World State field or response block. Its current local scene controls whether an indoor floor plan is visible. Outside mode renders no map or people and creates no location. Saved geometry remains available for entry and export.

The map uses warm light orange for the user’s current room, grey for other rooms, clear wall/door/window symbols, recognizable furniture and colored people markers with initials (two letters when first letters clash, a gold ring for the user). Markers never cover each other: people keep about 2 grid units apart, anyone moved to make room is named, and a room with no space left says it is full instead of stacking people. A matching side legend identifies each person and highlights their marker. Room selection is distinct from moving the user; a selected room offers Move me here. In edit mode people can be dragged or moved with the arrow keys. Editors cover room dimensions and positions, furniture, openings, people and the building itself. Stable records retain geometry across visits. Dedicated location JSON packs include geometry only, validate imported data, preserve existing conflicts as separate copies and do not replace whole-workspace preferences. See [building-layout.md](building-layout.md).

## Fame & Infamy

Fame & Infamy is the `reputation` destination, separate from World State and response blocks. Its audience selector filters every public deed, rumor/news item, bounty and public profile entry. The overview separates Fame and Infamy, with a distinct local recognition index. Public ties cover occupation, family and connections without reading private records from other modules.

Records need identified or explicitly alleged attribution, a named source, a disclosure channel and an audience that actually received the information. Unwitnessed/unshared/source-free events do not enter the public feed. Confirmed deeds and profiles require credible declared sources and identified attribution. Hearsay/self-claims cannot promote themselves to facts; bounties establish notices, not guilt. The local manual editors and publication gates do not perform live narrative verification. See [fame-infamy.md](fame-infamy.md).

## Rivals

Rivals is the `rivals` destination after Fame & Infamy, outside World State and the reply-panel stack. Empty initial data means no forced rival. The user can draft/review a proposal, inspect declared grounding and sources, customize a full character and choose an initial friendly, envious, hostile or friendship-seeking approach. The labeled example is local demonstration data.

Acceptance requires complete character/grounding fields, commits the exact proposal and locks the approved baseline. Decline purges the candidate/profile/grounding and stores only an opaque suppression trigger, with no visible rejection archive. Accepted rivals have read-only reference, Last known state and Known history. Separate known story events can evolve their relationship, skills, condition and role; private events affect none of the public view. There are no accepted-character editing or manual hidden-event controls.

Optional rival pictures can be uploaded/replaced/removed in the proposal editor and are shown on cards, reviews and established profiles. They save with the workspace, are purged on decline and lock with the accepted reference. Only local resized PNG/JPEG/WebP raster data is stored.

An existing character from the card, lorebooks, NPC cast or Family Tree can also be linked as a rival when the story shows a real rivalry (a declared challenge, envy, competition, a grudge or opposed goals); their details stay in their own source, teasing does not count and a romantic partner is never accepted.

In an active chat, Evaluate an opportunity sends one author-chosen paragraph and a setting note to the connected model, only when clicked, and opens any proposal unsaved for review. The code does not perform lore retrieval or off-screen simulation. Native behavior must consider context, independent motivation, knowledge, time, resources and causality, including the valid no-rival outcome. Rescues and manipulation require believable in-world causes and cannot be automatic dramatic conveniences. See [rivals.md](rivals.md).

## NPC Relationships

NPC Relationships is a separate extension destination for recurring NPC-to-NPC ties. Story overview intentionally shows this module's off-screen relationship developments as out-of-character information. Known to your character independently projects only disclosed identities, ties and changes; opening the overview never teaches the player-character anything and never exposes secret records from other modules.

Track recurring anchors and people with a meaningful continuing connection to them. An unseen Fiona may qualify through Blake, the player's recurring brother; one-time passersby are excluded. The UI separates the relationship bond from its current tone, so an argument can leave a marriage strained without inventing a breakup. Local cast, connection and development editors keep events, sources, motives, opportunity, agency and continuity together. A labeled example demonstrates friendship/partnership/marriage and conflict/separation.

World changes and discoveries have separate effects. A discovery of an old relationship cannot roll back the current world state or a newer known state. The model validates IDs, sources, eligibility, pair uniqueness, event replay and bounded records; it does not prove story truth. Story overview supports confirmed NPC, connection and journal-entry removal, including dependent-record cleanup shown in the confirmation. Known mode remains read-only. Editors ask before discarding typed changes, errors name and focus the field, the map labels every connection, and the selected connection stays in view. In chat, one Review latest reply lists narrated relationship sentences for every tracked pair, and a saved one can be marked as seen by your character. Story overview shows what your character believes beside the truth, each journal starts with the starting relationship, and an off-screen entry can be revealed as a pre-filled discovery. The journal has search and filters, the map shows small casts on a circle or one person's ties on their own, and counters show the room left. Actual background reasoning, canon retrieval and native story-time updates remain the later integration. See [docs/npc-relationships.md](npc-relationships.md).

## Lorebook Context (removed)

The page was removed on 2026-12-23 at the user's request: it changed nothing in the story. SillyTavern activates lorebooks itself. Abilities and story currencies read the entries of lorebooks that apply to the open chat (`native-active-lore.js`, `ui/story-lore.js`).

## The Notebook

The Notebook retains the live-truth cap (3 by default, 1 to 10), Active and Filed away views, spoiler reveal/hide, truth editing, clue history and filing a truth away. Its enablement and World State secrets/seeds coordination switches are removed. Sample entries remain explicitly labelled.

Per-chat story tracking (on by default, with a switch to pause it) gives each story reply the live truths in the original `<Author_Notebook>` form and reads clues, reveals and new truths back from a hidden `<Notebook_Update>` block. Resolved truths are filed away with how they were resolved (by the player's character, off screen, in the story, or once everyone learned them), and a new truth may take their place within the limit. Lowering the cap never destroys existing truths. See [notebook.md](notebook.md).

Sources: [Notebook UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/notebook/ui.js), [Notebook state model](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/modules/notebook/model.js).

## Settings and Dev

Settings contains the local preview explanation, current export/import/reset actions, settings-by-chat or character, and project attribution. The story-prompt visibility switch is removed. The existing About content and credits remain in place. Workspace appearance follows the established Radiance Within theme, with the transparent `radiance-sidebar-cat-doodle.webp` decorating the lower sidebar alongside the full-workspace background artwork.

The lower-sidebar doodle remains the approved corrected asset; the FullPanorama header change does not replace or alter it.

Dev exposes a reduced V11-oriented structure, retained metadata drafts and local engine drafts. It is labelled as a UI structure, not a real assembled payload. Native character context and retained character-thought metadata can appear without implying additional application modules.

## Token breakdown

Hovering or focusing the sidebar token counter opens a compact Payload Breakdown with Engine Core, CoT / Logic, Style & Config and Add-ons/Blocks. Clicking or tapping pins the popover; Escape or an outside interaction closes it. The More menu opens the same view, including from the mobile drawer. Unknown native text displays an em dash. Reasoning draft estimates no longer depend on the retired custom-thinking switch; retired optional add-on effects are ignored.

The token breakdown estimates the contribution of known configured text in the local prototype. Its coverage is incomplete because full native engine prompts, actual host context and a complete assembled request are unavailable. The result is a local heuristic estimate, not an exact count from the connected model's tokenizer, a complete request total or a measured context-window budget. Unknown material must remain clearly distinguished from the material included in the estimate.

## Data boundary

Current data uses schema 3 (schema 1 and 2 saves are still read) and the `radiance-within-preview` export marker. The allowlist admits only retained settings, record fields, V11 engine references and the seventeen valid navigation destinations. Adding `preview`, `inventory`, `quests`, `body`, `family`, `layout`, `reputation`, `rivals`, `relationships` and `lorebooks` did not change the schema version. Body State has its own local display preference and sample record arrays; native chat ownership remains future work. Prior saves pass through the same migration. Unknown keys and removed-module state must not survive a new export. Some retired switch booleans remain as allowlisted compatibility data for the future adapter; their presence does not expose controls or restore the old preview effects.

Color drafts use validated `{ id, name, traits, color, avoid }` records. They remain sample/local configuration rather than live character tracking.

The retired `storyConfig.*` fields and `savedStoryConfigs` bundles are no longer allowed, including when an older export supplies them. A saved `config` preset subtab falls back to Preset. Malformed obsolete fields are discarded; malformed retained fields continue to fail strict import validation.

Older stacks without a `bodyState.enabled` field receive Body State after World State only when the latter is present. Later explicit removals are respected. Any older custom `body` block is renamed to a conflict-free `custom_body` ID so its content is preserved.

The separate [integration contract](integration-contract.md) defines the future adapter. The [dependency report](removal-dependencies.md) explains the intentionally narrowed scope and source-level follow-up work.

Older stacks without `questState.records` receive Quests & Tasks immediately after World State when present, and an older stack without Body State receives it after Quests when Quests directly follows World State. Custom blocks cannot take a built-in or reply-update tag such as `Quest_Log`; an older one keeps its content under `<tag>_Custom`. An older custom `quests` block is renamed to an unused `custom_quests` ID while preserving its contents, order and visibility. Later explicit removal/hidden state and empty ledgers remain intact. New-format strict imports reject a custom block that conflicts with the built-in quest ID.

Rival data uses one validated `rivalState.data` object. New or older workspaces receive an empty store, never an automatic example. Accepted reference data and opaque dismissal suppression persist in workspace backups. The public UI always uses the explicit known-state projection.

NPC relationship records use the validated `npcRelations.data` object. Defaults and migration remain empty. Only its own declared records feed the authorized OOC overview; Known to your character filters unknown identities and off-screen developments before layout, selection, counts and history. No response block is registered.
