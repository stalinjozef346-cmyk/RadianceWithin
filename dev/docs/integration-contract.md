# Radiance Within — lean integration contract

## Scope

This contract covers the nineteen-destination UI revision based on [Megumin Suite 11.5](https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d), commit `215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d`. The navigation groups the interface into Preset Configuration, Extension Configuration and Settings.

The current deliverable is a standalone interface with local state. It is not an installed extension, a rewritten native prompt assembler or an executed migration of live chat data. The source-derived developer display represents retained UI structure. Native behavior must be connected and verified separately.

## Retained navigation and settings ownership

| Category | ID | View | Native profile concepts to map |
|---|---|---|---|
| Preset Configuration | `preset` | Preset & Thinking | `mode`, `model`, `thinkEffort`, `customThinkEffort`; no enablement switch |
| Preset Configuration | `style` | Writing | `activeStyleId`, `aiRule`, `customStyles`; ratio controls removed |
| Preset Configuration | `addons` | Language & models | `userLanguage`, `userPronouns`, `addons.color`, `onomatopoeia.enabled`, local `dialogueColors.assignments` drafts |
| Preset Configuration | `writing` | Writing Check | `writing.enabled`, `writing.note`, `writing.window`, `writing.ignore`, `writing.own`; findings read from the chat by the host, never written back; see [writing-check.md](writing-check.md) |
| Extension Configuration | `preview` | Response preview | Read-only presentation of existing configuration and scene data; no native profile field |
| Extension Configuration | `blocks` | Blocks | Retained `blockStack`, `statBlocks`, compatibility IDs; no historic-block filtering switch |
| Extension Configuration | `world` | World State | `demo.world.*`, `world.player`, `world.cast`, `world.tracking`, `world.absorbed`, `world.off`, `world.clockRuns`, `world.card`, `world.cardTitle`, `world.savedAt`, `world.savedStamp`, `world.savedCard`; also holds the sealed Planted Seeds section (`seeds.*`); chat-owned; see [world-state.md](world-state.md) |
| Extension Configuration | `inventory` | Inventory | `inventory.items`, `inventory.wealth`; the player's alone, chat-owned |
| Extension Configuration | `bonds` | Bonds | `blockFields.bonds`, `bonds.people`, `bonds.tracking`, `bonds.absorbed`; chat-owned; see [bonds.md](bonds.md) |
| Extension Configuration | `abilities` | Abilities | `abilities.enabled`, `abilities.tracking`, `abilities.items`, `abilities.absorbed`; chat-owned; see [abilities.md](abilities.md) |
| Extension Configuration | `quests` | Quests & Tasks | `questState.records`; reply HUD and local editor; native player/chat/branch ownership later |
| Extension Configuration | `body` | Body State | `bodyState.enabled` display preference; regions, organs, trackers and armor are future chat-owned state |
| Extension Configuration | `family` | Family Tree | `familyTree.enabled`, active local bot ID and isolated family records; no response block |
| Extension Configuration | `layout` | Building Layout | Saved `buildingLayout.locations` and separate `buildingLayout.scene`; no response block |
| Extension Configuration | `reputation` | Fame & Infamy | Public `reputation.records`, audience list/selection and subject name; no response block |
| Extension Configuration | `rivals` | Rivals | `rivalState.data`; proposals, immutable accepted reference, separate known/hidden event records; no reply block |
| Extension Configuration | `relationships` | NPC Relationships | `npcRelations.data`; recurring NPC graph and story journal, separate world/known folds; no reply block |
| Extension Configuration | `notebook` | The Notebook | `notebook` settings and truths are chat-owned |
| Settings | `settings` | Settings | Shared preferences and explicit save-scope mode |

Keep the existing stable IDs and the new `preview` destination. Rail buttons select categories: Preset Configuration lands on `preset`, Extension Configuration on `preview`, and Settings on `settings`. Each category exposes its own sidebar. The only valid `preset` subtabs are `preset` and `thinking`.

The native settings map is a selected subset of upstream `src/core/syncKeys.js`; it is not permission to copy every historical field. The active stock engine IDs are `v11-voice`, `v11-writers-room` and `v11-deepseek`. The Gemini switches, global power switch and other optional feature switches are removed. Dialogue Colors and Cinematic Sounds remain; the later Body State and Family Tree requests explicitly add their own enable/disable switches. The thinking framework and word target are local drafts and are no longer gated by `cotEnabled`. Native model behavior must be decided and implemented separately when Astra takes over system work.

Source for retained native concepts: [upstream tab IDs](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/ui/tabList.js), [native scope ownership](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/syncKeys.js). The new preview route and category grouping are local interface additions.

## Current preview persistence

- Browser storage key: `radiance-within:workspace:v2`.
- Export format: `radiance-within-preview`, `schemaVersion: 2`.
- `workspace-state.js` owns validation, allowed keys and migration.
- Previous browser data and schema-1 exports contribute only explicitly retained values and records.
- A successful migrated save can remove the previous browser entry; a failed save must not discard the source copy.
- New exports contain only schema-2 data. Unknown keys, unsupported section IDs and stale draft structures are excluded. Retired switch booleans may still be allowlisted compatibility data; this UI cleanup does not claim to prune a native settings schema.
- Imported records are data: validate their types and escape them before rendering. Never evaluate imported code or HTML.
- The navigation allowlist accepts `preview` and `body`; the storage key and schema version stay the same.
- Old stacks lacking `bodyState.enabled` insert the new `body` block after `world` when World State is present. Once that setting exists, subsequent removal is respected. An older custom block occupying `body` is preserved under a conflict-free `custom_body` ID with its order/visibility references migrated.
- Response preview has no tab-scope entry. Its selected panel and expansion state are presentation-only, and editing links lead to the owning configuration view.
- Story Settings is retired. `storyConfig.*` and `savedStoryConfigs` are outside the allowlist, and a saved `config` subtab falls back to Preset. Restore and both supported import generations discard these values without recreating the feature.
- The Story Settings removal leaves schema version 2 in place. Retained fields remain subject to their existing type validation and cross-view invariants.

Ordinary controls persist locally after a short debounce. Save changes flushes immediately; Save & Close closes only after a successful local save. Reset refreshes the alias snapshot so the first subsequent control change is respected. Storage failure must retain the on-screen state and permit export.

## Cross-view invariants

1. World State and Inventory tracking follow the presence of `world` and `inventory` in the block stack, with one pause switch per chat (`world.tracking`, on by default). The page editors remain usable.
2. Story tracking belongs to the story turn: one hidden `<World_Update>` / `<Inventory_Update>` block per reply, carrying only changes. Carrying is limited to the hands; nobody's inventory enters the World State; World State may also be edited manually. See [world-state.md](world-state.md). The extension's `manifest.json` declares `generate_interceptor: radianceWithinHistoryFilter`. While the Radiance Within preset is selected, it gives SillyTavern copies of story replies without their hidden update blocks, before the World Info scan and the prompt are built, so old off-screen names cannot wake lorebook entries; the saved chat is untouched and the message being continued keeps its text. See [world-state.md](world-state.md#history-filter).
3. Bonds tracking follows the presence of `bonds` in the block stack and at least one Bonds field, with a pause switch per chat (`bonds.tracking`). The story reports only changes with reasons in a hidden `<Bonds_Update>` block; the extension holds every change to its field's pace. See [bonds.md](bonds.md).
   Abilities is not a block: its feature switch (`abilities.enabled`) decides whether story replies receive the player's abilities, and `abilities.tracking` whether they may report reveals, new abilities, changes and losses in a hidden `<Abilities_Update>` block. See [abilities.md](abilities.md).
   Planted Seeds is not a block either: its feature switch (`seeds.enabled`, on the World State page) decides whether story replies receive the seeds in play (events still to come, hidden from the player), and `seeds.planting` whether the story may plant new ones. Replies plant, mark known and end seeds (attended or dismissed) in a hidden `<Seeds_Update>` block; the player cannot read or change a seed in play. See [seeds.md](seeds.md).
4. A custom block's writer is the story model. Its context-retention value is one of `fresh`, `chat` or `info`.
5. Choosing a compatible V11 engine preserves a valid custom style; the thinking framework and cap stay consistent.
6. Notebook editing remains usable without an enablement or secrets/seeds switch. Story tracking is on by default and can be paused per chat (`notebook.tracking`); see [notebook.md](notebook.md).
7. Selecting a different section, importing, restoring or resetting cannot leave stale scope or alias state behind.
8. Shared configuration and chat-owned story data remain conceptually separate, even though the preview has one local workspace.
9. A backend-dependent action must not report a generated result in this phase or replace an unsaved editor with a help dialog.
10. The response preview follows selected block order and visibility without mutating configuration, revealing hidden Notebook truths or creating a second scene store.
11. Only `addons.color`, `onomatopoeia.enabled`, `bodyState.enabled`, `familyTree.enabled`, `abilities.enabled`, `seeds.enabled`, `writing.enabled` and `writing.note` expose the explicitly requested feature switches. Retired flags cannot restore removed controls or optional effects in the response preview/token summary; ordinary selectors and editing actions remain.

## Dialogue color UI groundwork

`dist/dialogue-colors.js` and `.css` own the local assignment interface. The `dialogueColors.assignments` array contains `{ id, name, traits, color, avoid }` records. IDs are stable within the local draft; strings are escaped, and assigned colors are validated six-digit hex values. The personality/color-guidance and colors-to-avoid fields record the user's intent; they are not inputs to an implemented classifier.

The sample preview may render its known sample characters using the matching local draft colors. The tracking area shows **Awaiting replies** and has no live observations. No automatic assignment, personality inference, character resolution, drift detection, response interception or correction system is included. Astra's later native work must define those behaviors explicitly rather than interpreting this layout as a completed system.

This revision removes feature switches from the interface. Tabs, selectors, style-tag choices, block membership/visibility and editor actions remain. Retired compatibility flags may remain in defaults or imported local state; the preview and token summary ignore their removed optional effects. Do not treat UI removal as proof that upstream prompt contributions or runtime listeners have already been pruned.

## Quests & Tasks UI groundwork

The route/reply-block ID is `quests`, with local draft tag `Quest_Log`. The default HUD sits immediately after World State; the extension editor manages the same `questState.records`. Cards expose only recorded quest information: title, giver, location, description, objectives/progress, extra information and known reward terms. Offered/ongoing/history views keep assignment stages clear.

Acceptance, objectives met, hand-in/completion and reward receipt are separate. Active/ready progress corrections are local explicit updates; rendering/filtering never increments counts. In a chat, an approved reply row (exact objective, current/target, quest in progress) is saved into the quest with an `applied` link so Withdraw/Undo can restore the earlier count while nothing else changed; the one-turn `Quest_Log` request asks only for such progress. A future adapter adding offers or outcomes from replies must present them as proposals the user approves. Unspecified reward remains unknown, and a local received marker never changes currency/inventory. Future native tracking must require actual communicated assignments and established acceptance, qualify progress by objective/location/credit, deduplicate events, and preserve corrections across chat branches. Never reveal hidden NPC plans or fabricate rewards/deadlines. See [quests-tasks.md](quests-tasks.md).

One-time migration adds the HUD after World State for older workspaces and preserves a conflicting old custom block under a unique ID. Deliberate later removal, hiding or empty records are respected. Use the existing block visibility control, without another feature switch or global preset scope.

## Body State UI groundwork

The stable route and reply-block ID is `body`; the local draft parser tag is `Body_State`. It is a permanent tab near World State, after Quests & Tasks in the current default layout, including for healthy characters. The latest request supersedes injury-only visibility and auto-hiding on full healing. `bodyState.enabled: false` hides the HUD and reply tab without discarding records or removing the route needed to re-enable it.

`body-state-model.js` owns the metadata, safe local scenarios and normalization. `body-state.js`/`.css` own the HUD and record editors; `body-diagram.js`/`.css` own the bone/organ view. The original geometry is separated into `body-skeleton-art.js` and `body-organ-art.js`. Flat preview keys are `bodyState.regions`, `.organs`, `.trackers` and `.armor`, plus `.enabled`. Anatomy records carry `{ id, severity, conditions, note, treatment }`. Resource records carry `{ id, label, value, max, unit, color }`; equipment records carry `{ id, name, slot, condition, max, notes }`. See [body-state.md](body-state.md) for fixed IDs, severity colors, validation and UI behavior.

The art refinement uses a shared 480 × 800 front view with anatomical right on the viewer's left. Refined bone contours, individual organ forms and shading, quieter selection outlines and collision-aware side badges are presentation changes. Preserve the seven region IDs, eleven organ IDs, severity/condition metadata, editor actions and persisted data when mapping the atlases to native state. Neither the new geometry nor its shading implies medical accuracy, injury inference or a new native calculation.

These sample values and editors are not native simulation. A future adapter must define valid story-turn updates, authority for injury/treatment changes, resource adjustments and protective-equipment effects; record them in per-chat journal state; and retain last valid values if output is absent or malformed. Disabling presentation must not delete history. Never infer actual physiology or model reliability from a colored body diagram.

## Building Layout UI groundwork

Building Layout is extension-only, route `layout`. The preview stores stable room/opening/furniture geometry in `buildingLayout.locations` and current indoor context/people in `buildingLayout.scene`. Outside mode has no rendered plan and does not create records. Room changes and return visits must not regenerate existing geometry. The current user room receives the orange occupancy treatment; selecting a room for inspection is a separate UI state.

Local form editors and geometry-only location packs demonstrate correction, retention and continuation in another workspace. Import merges without overwriting a conflicting saved location or unrelated settings, and does not import current people as story facts. Native integration must resolve stable building identities from established evidence, respect bot/chat/branch ownership, preserve manual edits and journal meaningful geometry changes. Do not generate plans outside or infer unseen rooms as established facts. See [building-layout.md](building-layout.md).

## Family Tree UI groundwork

Rivals may link an existing character (card, lorebook entry, NPC cast or Family Tree member) instead of creating an original one. The link stores only the name, where to find them, their relationship to the player-character, what set up the rivalry and the story moment; it never copies or edits the source, a romantic partner is never accepted, and teasing is not a rivalry. See [rivals.md](rivals.md).

Family Tree is extension-only, route `family`, with flat preview values `familyTree.enabled`, `familyTree.activeBotId` and `familyTree.bots`. It must not become a World State field or response block. Bot records own their template, members, relationships and meaningful-change history. Existing character sources keep identity/relations and an optional portrait without receiving generated profile fields.

The local implementation demonstrates tree editing, original-member profiles, optional portraits and user-recorded lasting growth. Future source resolution must prefer an existing bot/card/lorebook identity before creating an original member. Generation and update extraction should run only for the active bot and story branch, preserve manual corrections, ignore mundane/no-op changes, and stop while disabled. A bot-level template may be shared, but independent roleplays must not overwrite one another's evolving families. See [family-tree.md](family-tree.md) for the detailed adapter contract.

## Fame & Infamy UI groundwork

Fame & Infamy is extension-only, route `reputation`. Public records are projected only to explicit audiences that received them. Strict saves/imports reject private, unshared, unattributed or source-free records; tolerant display drops them without revealing names or hidden counts. A lone unwitnessed deed is absent until an established later evidence/attribution/reporting path makes it public.

Fame and Infamy derive from confirmed deeds separately for each audience, deduplicated by event identity. Rumors/news repeats, profile claims and bounty notices do not add confirmed deed scores. Bounty totals keep currencies separate and include only confirmed active notices; an official accusation is not a conviction. Public family/occupation/connections never auto-import private Family Tree or Notebook records. Manual metadata validation does not prove its narrative content; the native adapter must verify witness knowledge, identity, communication, story-time reach and corrections before storing or injecting a public projection. See [fame-infamy.md](fame-infamy.md).

## NPC Relationships UI groundwork

NPC Relationships (`relationships`) stores local recurring NPC references, connections and meaningful development events in `npcRelations.data`. Recurring anchors may bring in an unseen ongoing connection; one-off actors, self-relations and duplicate unordered pairs are rejected. Bond and current tone are independent. Strict imports are atomic, records are bounded, and duplicate event IDs/sequences cannot replay.

The user explicitly requested an out-of-character overview of this module's off-screen relationship changes. Known to your character is a separate projection: unknown identities and undisclosed events are removed before visible layout, selection, counts or stamps. Discoveries update only knowledge, never world truth; as-of revisions prevent old discoveries rolling back newer known facts. Never dereference hidden event metadata for a public time/location label. Other modules' secrets remain outside this permission.

Local cast/connection/event editors, labeled examples and explicit user-confirmed removal work in this UI. Removal affects this module only: anchored dependent NPCs and incident connections are disclosed before NPC removal; world-event removal also removes its dependent disclosures. Later snapshots and surviving sequence IDs remain intact. Known mode is read-only. Editors are guarded against discarding typed changes; recovery clears an invalid optional note rather than dropping its record; discoveries need no causal basis; in chat one Review latest reply checks every pair and saves only manual, off-screen developments, then offers a known discovery when the player-character saw it. Story overview may show the player-character's belief beside the truth, and Reveal pre-fills a discovery; the starting relationship, journal filters and search work inside each projection and never surface hidden records in Known to your character. A closed dialog keeps no content, so Story overview text cannot linger in the page after switching to Known. Actual simulation must use story time, plausible opportunity, preferences, agency, canon, schedules, commitments and meaningful events, not browser time or a forced romance ladder. Keep identities/events bound to the native bot/chat/branch, with consistent cross-module journal commits. Read [npc-relationships.md](npc-relationships.md).

## Rivals UI groundwork

Rivals is extension-only (`rivals`), backed by `rivalState.data`. It starts with no proposed or established rival. Proposals remain noncanonical and editable until explicit acceptance. Acceptance commits exactly the reviewed profile and locks the baseline; later story developments belong to separate events/known-state overlays. Decline removes the proposal payload and suppresses its opaque trigger. No other module receives provisional characters or links. This original-character flow never deletes or rewrites canon lorebook NPCs.

Rival records also carry an optional top-level portrait. Uploads are local proposal-editor drafts; Save commits them and acceptance locks them. Image decoding must respect editor/dialog lifecycle and newer upload tokens. Older records default to no image. Strict import validates embedded raster data and quotas; tolerant recovery clears invalid pictures without losing biographies. Portraits are not an event-delta field or raw prompt content.

The local model validates character/grounding completeness, bounded records, pending-only edits, duplicate triggers/events and allowlisted event deltas. That does not prove actual lore consistency or provide live generation. Native suitability must allow none/defer, use actual setting/lore/player knowledge, respect context revisions, avoid forced power scaling, and require causal time/access/motive/capability for rivalry, growth, manipulation and aid. See [rivals.md](rivals.md).

Only known events change player-facing state/history. Private events are filtered before visible counts, sorting, timestamps, statuses, skill summaries and DOM stamps. Do not expose a secret through an updated profile or changed badge. A discovery must create a separate known event limited to what was learned. The approved OOC reference is not automatically in-character knowledge. Production private state and per-actor prompt projections must preserve that distinction.

## Response presentation boundary

The dedicated preview reads the existing configuration and sample scene. It renders an illustrative reply above end-of-response panels, with tab selection and collapse/expand. Block order, hidden/shown choices and field configuration must match their owning editors; the preview handles an empty visible stack without inventing enabled blocks. A settings review exposes retained preset, writing, language, dialogue color, sound and extension selections without restoring removed narrative controls or retired optional add-on effects.

Sample prose must remain labelled illustrative. A static layout preview cannot establish that arbitrary writing rules, language, reasoning preferences or narrative constraints were actually followed by a model. When native integration is implemented, actual parsed reply data should feed the response presentation through the existing state boundary. Expanding a panel or switching its tab must not trigger a model request or modify profile-sharing scope.

## Token-estimate boundary

The local token breakdown may estimate known configured text, but it must label the result as an estimate and disclose incomplete coverage. Full native engine text and host-supplied content are unavailable here. Unknown content must not be treated as a zero-cost contribution to a supposedly complete request, and the estimate must not be presented as an exact model-tokenizer measurement.

Retired optional add-on contributions are excluded, and local reasoning drafts are not gated by the removed custom-thinking switch. The compact hover/focus/tap presentation has four categories: Engine Core, CoT / Logic, Style & Config and Add-ons/Blocks. Any future counts must preserve this total-to-category relationship and must not expose hidden Notebook content in labels or tooltips.

A future native adapter can replace the estimate with a count over the actual assembled request using the appropriate tokenizer or host counting service. The decorative lower-sidebar cat (`dist/assets/radiance-sidebar-cat-doodle.png`) is a UI asset and is not prompt content.

## Native state boundary

The preview's flattened keys are not the native schema. A future adapter must use an explicit mapping and the existing editor/reducer functions.

Upstream stores selected profile settings in `extension_settings["Megumin-Suite"].profiles`. Keys can identify a chat, character, group or default profile. A renamed interface is not a storage migration by itself. Keep the original namespace or implement a deliberate migration in the future fork.

Retained structured state lives in `chat_metadata.megumin_state`: a checkpoint plus journal entries tied to stable message IDs and swipes. The Notebook also keeps auxiliary cap metadata. (This describes the upstream suite. Radiance Within's Notebook keeps its truths in the per-chat workspace and re-reads story changes from the active transcript instead; see [notebook.md](notebook.md).) Message identities include `extra.megumin_uid` and `extra.megumin_seq`.

Use journal-backed edits such as `worldEdit`, `notebookEdit`, `statsEdit` and `customEdit`; direct assignments to a rendered snapshot bypass rollback. Configuration sharing must never broadcast actual world fields or truths to other chats.

Source: [profile persistence](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/profile.js), [profile identity](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/keys.js), [journal](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/store.js).

## Main-turn output and missing updates

A future adapter should request supported scene, stat, custom-block and Notebook updates with the normal story response (the Notebook already does, while its tracking is on). The existing inline path can parse them and populate Current Info on the next turn. Manual mode must remain an explicit choice.

The DeepSeek variant requires a visible reliability caveat: upstream reports omitted structured output. Keep the last valid state when a reply lacks an expected update. Manual editing is available; a later explicit retry of missing structure on the selected connection is a possible enhancement, not an implemented capability.

Source: [inline state requests and recording](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js), [block-envelope construction](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js).

## Host integration rules

Retain the host import shim, profile identity protections and retained state lifecycle events. A chat switch must flush pending settings to the profile they belong to, without writing old story data into the new chat. Preserve the behavior of message receipt, editing, deletion, swiping and branch checkpoints.

Construct a deliberate lean prompt. The new request is narrower than upstream, so full-payload equality with the original suite is not the acceptance target. Instead verify that every retained contribution appears as intended and no dangling or unsupported slot survives. Metadata labels are not a substitute for this runtime check.

Native user-character context remains distinct from optional UI panels. Display labels may change; parser tags and host macros require deliberate compatibility decisions. Do not mechanically rename them to match branding.

Story Settings removal has an upstream coupling: V11 appends engine repetition guidance to `[[config]]` after compiling the optional Story Config block. A native adapter must preserve that engine-owned contribution in an appropriate retained stage while eliminating the configurable narrative fields. See the pinned evidence and migration notes in [removal-dependencies.md](removal-dependencies.md).

## Message box buttons

`host-buttons.js` adds World State and Quick access to SillyTavern's `#leftSendForm`, after its own buttons, and hides Megumin Suite's floating wand (`#prompt-slot-fixed-btn`) with a body class. Nothing in the extension opens Megumin's window: its writing styles, reasoning modules and preset options are replaced by the Radiance Within V 3.2.1 preset.

World State moves Megumin's reply card (`.meg-blocks`, not an empty one) into a non-modal window, so SillyTavern popups and Megumin's overlay stay above and usable. An empty card of Megumin's kind (`.meg-blocks.meg-blocks-empty`, hidden) stands in for it in the reply, so Megumin's redraw check treats the reply as drawn and leaves the card (and its open tab) alone. When Megumin does draw the reply again, it removes the stand-in with its cards; the window then takes the new card. If no new card comes within 0.4 s (a swipe to a version without blocks, a block switched off), the window lets the panels go and they are not put back. A body class hides cards under replies (choices excepted) unless **Under replies too** is on (`radiance-within:hud-inline` in browser storage). A chat change, opening the workspace and unloading close the window and give the card back.

Quick access reads the chat workspace's switches (`familyTree.enabled`, `abilities.enabled`) and opens the workspace with `&page=<id>`; the workspace accepts only a known page id.

## Future acceptance gate

1. Only the nineteen supported destinations are discoverable through navigation, search, shortcuts, import and restore, organized under the three category buttons.
2. The active engine/thinking/style catalog and all local drafts satisfy the current allowlist.
3. Save, import, reset and reopen preserve retained settings without reviving unsupported state.
4. Main-turn structured output and manual edits produce valid World State, Quests & Tasks, Body State, stats, custom blocks and Notebook entries.
5. Missing or malformed model output never silently erases last valid state.
6. Chat changes and asynchronous completion cannot move data into the wrong chat.
7. Swipes, edits, deletes and branches preserve the retained journal semantics.
8. The final native prompt contains the intended lean contributions and no dead tags.
9. Keyboard navigation, focus, readable controls and narrow-screen access work in a real browser.
10. Response panels preserve selected order and visibility, display valid data from their owning state, and keep presentation interactions separate from profile and chat edits.
11. Family Tree stays outside the reply stack, preserves separate bot/branch ownership, keeps existing characters free of generated templates, and records only supported meaningful changes.
12. Enabled Body State remains visible while healthy; opt-out preserves data, bone/organ views remain accessible without hover, and lost parts have explicit markers beyond color.

These are future native acceptance criteria, not a claim that a live SillyTavern instance has passed them. See [removal-dependencies.md](removal-dependencies.md) for concrete source dependencies and implementation solutions.

13. Building Layout stays outside World State and reply blocks, renders only indoors, retains geometry across visits, and exports locations separately from current occupants.

14. Fame & Infamy projects only publicly attributable records to their reached audiences, excludes unshared events, distinguishes rumors/accusations from proven deeds and never leaks private module data.

15. Quests & Tasks retains recorded assignment terms, separates acceptance/progress/hand-in/payment, never fabricates unspecified rewards or secret objectives, and counts each qualifying story event once within its player/chat/branch.

16. Rivals remain optional, original proposals stay noncanonical until accepted, declined candidates disappear without resurrection, accepted baseline profiles cannot be customized, and hidden off-screen developments do not leak into the reader view. Evolution must follow actual lore, knowledge, time, motive, opportunity and capacity.

17. NPC Relationships tracks only recurring/relevantly connected NPCs, separates bond from tension, keeps world truth separate from disclosures, and permits the explicit OOC journal without teaching the player-character or exposing unrelated secrets. Background changes require meaningful story-time causes and independent NPC agency.

18. (Lorebook Context was removed on 2026-12-23.)

## One person, one name (2026-12-23)

`ui/story-names.js` owns this. A reply that learns the name of somebody listed by a description writes `The scarred merchant.Name: Kadomon Risch` once, in `World_Update`, or in `Bonds_Update` while the World State does not keep the cast. `namedBlocks(text)` turns the line into a `named` entry in front of a tracker's own lines, so World State, Bonds, Dialogue Colors, Quests (who asked), Abilities (known by) and NPC Relationships rename or merge that person together. The rule is only sent while somebody is listed by a description. Tests: `tests/story-names.test.mjs`.

## Branches and checkpoints (2026-12-23)

`chat-branch.js` decides what a branch takes along. Families, NPC Relationships, dialogue colors, saved floor plans, the tags of deleted blocks and what the Writing Check ignores always come along. Each tracker (World State with Inventory, Bonds, Quests, Body State, Abilities, Fame & Infamy, Rivals, Notebook, Seeds) comes along with its stored records when every reply taken into them is in the branch too, in any swipe; otherwise it is rebuilt from the branch's own replies. The result is saved for the branch as soon as it is opened. Tests: `host-tests/core-fixes.test.mjs`, `tests/full-test.test.mjs`.
