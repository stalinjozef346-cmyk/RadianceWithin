# Feature removal: dependencies and solutions

## Scope and evidence

The lean interface now has three categories and fifteen destinations: **Preset, Dialogue & Sounds, Dev mode, Response preview, Blocks, World State, Quests & Tasks, Body State, Family Tree, Building Layout, Fame & Infamy, Rivals, NPC Relationships, The Notebook, and Settings**. Response preview is a presentation of the retained configuration and sample scene. The prototype omits Model Setup, Chomusuke, Images, Banned Phrases, the Memory system, NPC Bank, the entire Legacy Tools group, and Story Settings. Preset & Thinking retains only its Preset and Thinking subtabs. The active preset and style catalog is narrowed to the current V11 family.

This report names removed features only to explain their dependencies. It is not an application feature catalog. The shipped interface is a standalone prototype; the official Megumin source was inspected but was not modified, connected or installed. Removing a feature from the prototype does not claim that the corresponding production module has already been removed from a working SillyTavern fork.

All source findings refer to the official repository [Arif-salah/Megumin-Suite](https://github.com/Arif-salah/Megumin-Suite/tree/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d), stable manifest 11.5, commit `215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d`. Function names below identify the concrete evidence; the recommendations are implementation judgments derived from that source.

## Future native architecture

Let the **selected story model write the prose and retained structured updates in the same turn**. Parse those updates into the existing per-chat state journal. Keep direct manual editing as the fallback for state a model omits. Writing-style assistance can later use an explicit task on the current connection, without a separately configured background subsystem.

The existing state journal must remain for World State, Bonds, Character Sheet, Inner Chatter, custom blocks and the Notebook. It tracks current field values and changes tied to messages and swipes. It is distinct from the removed long-term Memory system's summaries, retrieval vault and semantic index. Deleting both would also delete the continuity and rollback behavior of the retained views.

## Dependency map

| Removed feature | Retained surface affected | Concrete risk | Lean solution |
|---|---|---|---|
| Model Setup | Preset, Thinking, Writing Style, rules | Automatic configuration shortcuts disappear | Choose the V11 engine, compatible thinking and style directly in their owning views; use explicit safe defaults |
| Story Settings | Preset subtab, imports, response review and native prompt assembly | Old narrative fields can persist; V11 repetition guidance shares the same native prompt slot | Discard retired fields and saved configurations in the prototype; later separate retained repetition guidance from the removed `[[config]]` contribution |
| Chomusuke | Blocks, World State, Notebook | Old route flags can suppress the story model's structured output | Use inline story-turn output; migrate custom-block writers to `story`; keep manual edits |
| Chomusuke | Writing Style | Generator buttons currently use a shared task wrapper | Keep manual style editing; later execute explicit assistance through the current connection |
| Images | World State source imports | A shared character-context helper lives under the removed feature directory | Extract the helper into a neutral context module if still needed, or remove its obsolete caller |
| Banned Phrases | Prompt assembly and final checks | Hidden built-in and custom lists can remain active after the tab is gone | Remove their dictionary sections, defaults, overrides and final-check references from a future native assembler |
| NPC Bank | Blocks and character context | Automatic dossier/update blocks can remain; broad deletion can accidentally remove ordinary cast tracking | Remove dossier-specific registrations and retrieval; preserve cast names, Bonds and Inner Chatter |
| Memory system | Prompt history and lifecycle hooks | Old summary stripping/retrieval can remain active | Use the host's ordinary conversation context; remove summary/vault interception while retaining field journals |
| Legacy Story Director | Blocks and Current Info | Its system-owned Story Tracker can remain in the reply | Remove planner and tracker registrations, prompt sections and stored configuration |
| Legacy Side Panel | Inline block display | Old visibility settings can hide blocks now that their separate display is gone | Make retained blocks render inline; remove the panel takeover filter |
| Legacy Persona tools | Prompt identity rules | Confusing narrator-persona controls with the host's user-character context would erase useful input | Remove the old narrator control panel; preserve native user/character context in the future adapter |

## 1. Structured state without Chomusuke

The native source already has a usable inline path:

- `worldUpdateMode()` returns `inline` unless manual mode or a ready worker route is active. `worldBlockRequest()` includes the World State request only for that inline path.
- `blocksEnvelopeParts()` skips a retained stat block if `blockViaChomusuke()` says it is routed elsewhere.
- `notebookBlockRequest()` writes normal Notebook change lines when `notebookViaChomusuke()` is false. With the worker route on, the story model is asked only for new truths, leaving other updates to the worker.
- Custom blocks need special migration: `customViaChomusuke()` and the custom-block scheduling code do not guarantee a story-model fallback when a custom block is assigned to an unavailable worker. The source explicitly documents that such a block can remain unwritten.

Therefore a future native lean fork must remove the routing choices and convert persisted route settings, including each custom block's writer. Disabling a visible switch is insufficient if old profile data still suppresses output.

Evidence: [state/index.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js), [blocks/registry.js](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js), [custom model](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/modules/custom/model.js).

### DeepSeek needs an explicit reliability decision

Upstream's description of `v11-deepseek` recommends Chomusuke because DeepSeek can omit structured blocks after the prose. The Fast-model configuration repeats that warning for Blocks, World State and Notebook updates. This is an upstream compatibility warning, not a live benchmark performed for this prototype and not proof that every DeepSeek model is technically incapable of producing updates.

Concrete options are:

1. **Default to the standard V11 engine or V11 Writers' Room**, paired with a model that reliably follows the selected structure.
2. **Keep the DeepSeek-specific variant with a clear warning and manual editing fallback.** Its player/character distinction is still useful, but automatic state updates may be missing. This is the current UI boundary.
3. **Later add validation and an explicit repair request on the same selected model.** Detect missing required updates, retain the last valid state, and let the user request only the missing structure. Do not treat absence as an instruction to clear state.
4. **Consider a generic auxiliary model only in a separately approved future design.** It is optional and is not silently substituted for the removed feature in this revision.

Evidence: [preset descriptions](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/ui/tabs/coreAndCot.js), [tested configuration notes](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/modelsetup/loadouts.js).

## 2. Writing Style can stay

The style editor's AI-assistance actions call `runWithChomusuke("styleGen", task)`. The wrapper in `src/engine/tasks.js` already calls `task()` directly when the worker is disabled, unconfigured or not selected for the feature. Manual style creation, tags, rules and selection do not need a second model.

For a native lean implementation, extract the direct task path from the broad task module; simply leaving that module imported would retain removed connection-switching and other utility code. In this prototype, manual edits are local and assistance controls explain that the engine connection is pending.

Evidence: [Writing Style UI](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/storyconfig/ui.js), [task routing](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/engine/tasks.js).

## 3. Images has a shared-helper import edge

`src/state/index.js` imports `buildCharacterSheets` from `src/features/imagegen/classic/prompt.js`. That helper reads native character and user-character descriptions for an external World State read. The imported module itself also imports picture-generation and NPC-tag code.

Deleting the image directory without changing the retained state adapter would break module loading. If the lean adapter has no separate state-read task, remove that caller and import. If native character-context extraction remains useful elsewhere, move only that generic helper to a neutral module and keep its host-context behavior. The World State reducer, parser, manual editor and inline update path do not inherently require an image generator.

Evidence: [state adapter](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js), [character-context helper](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/imagegen/classic/prompt.js).

## 4. Banned Phrases needs prompt-level removal

`core/profile.js` defaults `banListBuiltIn` to true. `buildBaseDict()` separately builds custom additions, resolves the built-in list, assigns `[[banned]]`, and passes a truthy flag into `reminderSection()`. The latter adds `BANLIST_CHECK`. Deleting only the page would leave the feature active and uneditable.

The native removal must cover defaults, saved flags, custom additions, shared overrides, slot registry metadata, section expansion and final-check text. Any authored engine text that still assumes a supplied list also needs review. General prose quality guidance is separate from a managed phrase-list subsystem, but no dead list references should remain in the final assembled prompt. The current Dev surface shows retained UI structure, not a claim that this native assembler work has been completed.

Evidence: [profile defaults](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/profile.js), [prompt dictionary](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/engine/buildBaseDict.js), [preset sections](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/engine/presetSections.js), [slot registry](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/data/slots.js).

## 5. Character tracking is not NPC Bank

The dossier system contributes `New_NPC` and `NPC_Update` system blocks, retrieved dossiers, rules, updates and optional portrait context. Those contributions can be removed. The retained `knownNamesBlock()` gets names from the World State cast and Bonds state; it does not require the dossier bank. The block registered as `chatter` and parsed under `NPC_Inner_Chatter` is also a separate retained feature.

Do not delete everything whose identifier contains `npc`: that would remove ordinary story characters and private-thought tracking. The prototype can use a neutral display label such as Inner Chatter. A future native adapter must preserve the real parser tag or deliberately migrate it, rather than renaming a tag and assuming compatibility. The same distinction applies to native user-character descriptions versus the removed narrator Persona panel.

Evidence: [known names and state modules](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js), [block registrations](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js), [engine/persona distinction](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/engines.js).

## 6. Remove long-term Memory; retain field journals

The removed Memory feature owns rolling summaries, retrieval, keyword/semantic lookup and `window.megumin_memory_intercept`, named in the extension manifest. Its listeners and prompt slots must be removed or replaced with a plain host-context path in a native fork. Otherwise saved configuration can still cause context stripping or retrieval even with no interface for it.

By contrast, `createStateStore()` in `src/state/store.js` computes current field state from a checkpoint plus active message/swipe journal entries. World, stats, custom blocks and the Notebook use that store. It is necessary for editing, swiping, undoing and branching without corrupting retained state. It does not implement a summary vault or semantic retrieval.

Keep that narrowly scoped journal. If a requirement later becomes “store no story facts between turns,” World State and the Notebook would need to be removed or redesigned too. That is not the scope of this interface revision.

Evidence: [state store](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/store.js), [Memory implementation](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/memory/index.js), [manifest](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/manifest.json).

## 7. Legacy removal also affects retained block visibility

The Story Director automatically owns the `tracker` system block; `statBlockOn("tracker")` follows `storyPlan.enabled`. Remove that registration and its `Current_Info` contribution with the planner.

The Side Panel's `meguminBlocksTakenByPanel()` can suppress inline World State and Inner Chatter cards when saved panel settings say they are displayed elsewhere. Its removal must leave no blocks claimed by an absent panel. `core/profile.js` also imports panel refresh functions, so those imports/callbacks need pruning.

The current prototype also narrows the preset, thinking and style catalogs to V11. Its Dev metadata must therefore be labelled as the retained UI structure, not an exact full-upstream prompt document.

Evidence: [block visibility and system ownership](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/blocks/registry.js), [tracker activation](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/state/index.js), [profile refresh imports](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/core/profile.js).

## 8. Story Settings removal must preserve V11 repetition guidance

The prototype removes the Story Settings tab, its fifteen narrative fields, five templates, saved story-setting configurations and associated actions. There are no replacement controls for point of view, tone, response length or the other retired directions. Writing styles, preset selection, thinking framework/word-target drafts, language and current scene data remain separate retained features. The later UI toggle cleanup removes dialogue/narration balance controls as well. Response preview reviews only those retained choices.

In the pinned native source, `buildBaseDict()` assigns `[[config]]` from `buildConfigBlock(localProfile.storyConfig, { frame })`. For V11 it then appends `wrapRepetition(activeEngine.repetition)` to that same dictionary value. Consequently, deleting the entire native `[[config]]` message without separating its contents would also drop engine-owned repetition guidance. A future lean assembler should remove the optional Story Config block and its persisted controls, then place the retained repetition contribution in an appropriate surviving stage. This is future integration work; the prototype does not run the native assembler.

The nearby legacy `[[count]]` token is already emitted as an empty string by upstream; the source comments explain that response length moved into Story Config. Removing Story Settings should not recreate that old word-target control under a different label.

Evidence: [native prompt dictionary](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/engine/buildBaseDict.js), [Story Config compiler](https://github.com/Arif-salah/Megumin-Suite/blob/215d15b6c8bf5baf70f0f9bd3f18ce66b9cd175d/src/features/storyconfig/config.js).

## 9. Feature-switch removal is UI groundwork

The earlier cleanup left **Dialogue Colors** (`addons.color`) and **Cinematic Sounds** (`onomatopoeia.enabled`). The later Body State addition explicitly requests an opt-out, and the later Family Tree addition explicitly requests the same, so `bodyState.enabled` and `familyTree.enabled` are the third and fourth feature switches. The global preview power switch, custom-thinking enablement, dialogue/narration ratio, Gemini helpers, gameplay add-ons, sound animation, MVU compatibility, historic-block filtering, World State switches, Notebook switches and prompt-review switch are removed. Ordinary tabs, selectors, block membership/visibility and editor actions remain.

Thinking framework and word-target drafts no longer depend on `cotEnabled`; World State and Notebook local editors remain accessible. The response preview and token summary ignore retired optional add-on effects even if an older local save retains their boolean values. Some compatibility keys remain in the local defaults for the later adapter. This is intentionally not a native feature-removal migration.

The new character palette stores sample/local `{ id, name, traits, color, avoid }` records in `dialogueColors.assignments`. It lays out explicit assignments, personality/color guidance and colors to avoid. Tracking reads **Awaiting replies**. There is no automatic assignment, personality classifier, live character matching, drift detector or corrective response processing.

Astra's later system work must inspect actual native contributions before deciding what to prune or connect. Removing switches must not accidentally remove engine-owned guidance or the retained state journal, and a color-layout mockup must not be treated as a working enforcement system. The dependency findings above remain future native work; this UI revision has not changed the official upstream runtime.

## 10. Body State is a new local presentation contract

The new `body` route and reply block are adjacent to World State, with a draft `Body_State` tag. This is an extension of the lean interface, not an upstream feature discovered in the pinned source. Its latest requirements keep it visible when healthy and provide an explicit opt-out; earlier injury-only generation/hide rules are superseded.

Body regions, organs, resources and protective equipment have local records and editors. The default bone diagram, hover/explicit organ view, severity colors, condition icons and treatment summaries are rendering behavior. Injury detection, bleeding/regeneration, resource costs, armor effectiveness, live model parsing and journal-backed state still require deliberate native implementation. Plain clothing is outside the intended protective-equipment list.

A future Body State adapter should use the retained per-chat field journal rather than recreating the removed summary/retrieval Memory subsystem. Preserve record identity and history across edits, swipes, deletions and branches. Do not introduce background worker dependencies or claim that the local `Body_State` tag is already understood by upstream. See [body-state.md](body-state.md) for the explicit local schema and visibility contract.

## Storage and future integration checklist

The prototype continues to use schema 2 and admits only explicitly supported settings and navigation state. Migration and import discard removed-module routes, section IDs, snapshots and drafts so those features cannot reappear from a previous browser save. The later switch cleanup is narrower: some retired boolean defaults remain compatibility data, while their controls and optional preview effects stay absent. Discarded values include all `storyConfig.*` fields and `savedStoryConfigs`; a saved `config` subtab resolves to Preset. The removal does not require a new browser key or schema-version change. This is local prototype migration; it does not delete any live SillyTavern data.

The additional token breakdown is a local estimate over available configured text, with incomplete native-engine and host-context coverage. It is not evidence of a complete prompt assembly or an exact tokenizer count. The transparent lower-sidebar cat is decorative UI artwork and introduces no prompt contribution.

For a production fork, work in a separate checkout and:

1. Define the retained state/settings schema and migrate a copy of existing data.
2. Route structured updates through the main story turn, with manual fallback.
3. Prune module imports, prompt contributions, slot metadata, listeners, UI handlers and defaults together.
4. Retain native character context and the journal-backed state reducers.
5. Compare actual prompt payloads to the intended lean structure and check for dangling tags.
6. Exercise chat changes, swipes, edits, deletes, branches and missing structured output.

No production integration, model reliability benchmark or migration of live chat data has been performed by this UI revision.

## Family Tree is a separate requested addition

The new Family Tree UI does not restore the old NPC Bank, Images feature or long-term Memory subsystem. It is limited to bot-scoped family connections, original-family-member profile drafts, optional member portraits and meaningful growth history. Existing characters remain source references without synthesized profiles. Its own opt-out was explicitly requested. Future live generation and tracking should use a dedicated family adapter with stable source and chat/branch identities; see [family-tree.md](family-tree.md).
