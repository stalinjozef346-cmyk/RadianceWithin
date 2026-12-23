# Quests & Tasks — HUD and tracking contract

Quests & Tasks is a built-in reply HUD beside World State, with an editable `quests` page under Extension Configuration. In a chat, objective progress that a reply states as current/target can be reviewed and approved from the reply panel, and is then saved into the quest (see *Reply progress in a chat*). Automatic quest discovery, offers and outcomes from replies, NPC/guild assignment, native chat binding and actual reward/inventory effects are later Astra integration work.

## Reader experience

Keep a readable, compact list: title, status, giver (NPC or guild), location, description, objective progress, additional information and reward. Use the existing navy/slate/gold design. Use `qt-` classes to avoid shared response/reputation selector collisions. Do not add a global feature switch. The existing Blocks Shown/Hidden control and removal mechanism control this reply HUD.

Default and newly migrated block order puts `quests` immediately after `world`. Preserve deliberate later order, removal and visibility choices. A preexisting custom block named `quests` must be renamed without losing its contents, order or visibility before introducing the new built-in ID. Quests are not nested in World State records.

Use Ongoing, Offered and History filters. Ongoing includes active and ready-to-report quests; History includes completed, failed and abandoned records. Clearly distinguish a job offer from an accepted task. The reader can inspect all supplied details and open the extension editor from the HUD. **Manage quests** in the HUD always opens the page on Ongoing. A small explicit local-preview note belongs in the editor outside a chat; inside a chat it is not shown.

Each filter lists **Ready to report** first, then the most recently changed quests. The saved record order is the recency order: any change (progress, edit, accept, hand-in, fail, abandon, reopen, reply approval or its undo) moves that quest to the front, and a new quest is added at the front. Quick changes inside a card (+, −, the done check, a typed count, Undo) keep the cards where they are on screen until the next filter change or page visit, so a repeated click always lands on the same quest.

Page controls for a quest in progress (active or ready):

- **Type a count**: for a target above 1 the count (for example 37 / 100) is a button that opens **Set progress**, a whole-number field from 0 to the target. Enter saves.
- **Track**: pins one quest to the top of the reply panel HUD, marked **Tracked quest**. It is a toggle (`aria-pressed`). Only an ongoing quest can be tracked; completing, failing, abandoning or removing it clears the pin.
- **Fail** and **Abandon**: each asks for confirmation and takes an optional reason (up to 200 characters) that is added to the notes as `Failed: …` or `Abandoned: …`. Progress and reward details are kept and the quest can be reopened from History.
- The done check of a single-step objective keeps one name (`Done: <objective>`) and reports its state with `aria-pressed`.

Long descriptions and additional information fold to three lines with **Show more** / **Show less** on the page and in the HUD (never in Details). The toggle is hidden after drawing when the text already fits. Once the journal holds 9 or more quests, the page shows a search box that filters the current list by title, giver or location without redrawing, and says how many are shown or that nothing matches.

Keyboard focus stays on the control that was used. When that control disappears or is disabled (for example + at the target, Accept, Mark handed in), focus moves to the nearest sensible control: the other progress button, the next action for that quest, the quest's title, or, after a removal, the next quest's title or the filter.

The quest editor asks **Discard your changes?** before Escape, Cancel, the close button or a backdrop click throws away edits. **Remove** pressed with unsaved edits offers **Keep editing**, which returns to the editor with the typed values. Objective fields are named by number (Objective 2, Objective 2 current progress, Objective 2 target), adding an objective focuses its text, and removing one focuses the next. Errors use the error style, name the objective where one is at fault (for example `Objective 3: the target must be a whole number from 1 to 1,000,000.`), and focus and mark the field (`aria-invalid`) until it is edited. Reward text survives switching the reward terms to another option and back; it is only cleared when the quest is saved without specified terms.

## State

```js
'questState.records': [{
  id,
  kind: 'quest' | 'task',
  title,
  description,
  additionalInfo,
  giver: { kind: 'guild' | 'npc' | 'other', name },
  location,
  deadline, // narrative text; blank means no recorded deadline
  status: 'offered' | 'active' | 'ready' | 'completed' | 'failed' | 'abandoned',
  objectives: [{ id, text, current, target }],
  reward: { mode: 'unspecified' | 'none' | 'specified', text, received: false },
  notes // player-facing progress/turn-in notes only
}],
'questState.tracked': '' // ID of the quest pinned in the reply panel, or ''
```

IDs are safe bounded strings. Maximum 80 quests (tolerant loading skips malformed records before applying the limit, so a broken record never costs a good one), 12 objectives each; maximum normalized JSON size 800,000 characters. Title 140 characters; giver name 120; description and additional information 1,600 each; location 160; deadline 120; notes 1,200; reward text 600; objective text 240; IDs 80. Each quest has at least one objective. Counts must be finite safe integers: target 1–1,000,000; current 0–target. Never accept NaN, Infinity, booleans, arrays or coercible objects as numbers. Messages show large numbers with separators (1,000,000).

Text fields refuse control characters and invisible text-direction overrides (U+0000–U+0008, U+000B, U+000C, U+000E–U+001F, U+007F–U+009F, U+061C, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069). Line breaks and tabs are allowed. Strict import/save rejects them; tolerant loading and the editor remove them.

All fields have appropriate strict shape/type validation and tolerant local recovery. Strict import/save validates atomically and rejects malformed records; tolerant local normalization drops irrecoverably malformed records without invented content. Missing state getters return empty lists. Explicit empty collections remain empty. Names, notes and other free text are escaped at render time.

Unspecified reward renders **Not specified**. Explicit no-reward terms render **No reward offered**. Specified terms show the recorded text (e.g. 5 gold) without converting currencies or inventing quantities. Only specified rewards may have `received: true`. Reward receipt is an explicit local edit/action, independent of numerical objective completion, and never alters inventory. A specified reward may be marked received in any status, including Offered and Failed, because payment in advance is normal in roleplay.

## Status and progress

- `offered` is not accepted automatically. The user can explicitly accept it.
- Updating the objective progress of an active/ready quest makes it `ready` once every objective is met, and `active` again if a correction makes an objective incomplete.
- Normalization projects an `active` record with every objective met to `ready`; this reflects readiness only, never hand-in or payment.
- `ready` and `completed` require all objectives met. Strict import/save rejects an incomplete ready/completed record. Tolerant recovery may restore it as active rather than claiming completion.
- Completing/handing in a quest is explicit, available after objectives are met. It never marks the reward received. A later explicit reward-receipt action only changes the local reward marker.
- Failed/abandoned/completed records remain in History. Editing or reopening is explicit. Offered/history records have no enabled quick progress controls.
- Fail and Abandon are available for active and ready quests, each with a confirmation and an optional reason saved to the notes. A reason that would push the notes past 1,200 characters is refused with the room left.
- Rendering, filtering and opening details never change quest data. Repeat display of a reply never increments counters.

## Reply progress in a chat

With the Radiance Within preset, **Request update on next reply** asks the model for `Quest_Log` rows of the form [objective exactly as named in the quest log, new progress as current/target, exact evidence quote], and only for progress the scene states explicitly. It does not ask for offers, outcomes or rewards (those are later work).

A reported row becomes a proposed change only when all of these hold: the reply is the active one, the quote is exactly `<objective> is|now reads|stands at|now stands at|: N/M.` and is the whole reply (a later revision may look for the sentence inside a longer reply), exactly one quest **in progress** has an objective with that text (completed or failed quests with the same objective, such as an earlier bounty, are ignored), M equals the target, and N is above the current count and not above the target.

**Approve change** saves the new count into the quest, so every button, Edit, Details and hand-in work on it normally, and the approval keeps a link: `applied` = JSON `[questId, objectiveId, from, to, message index or null, swipe or null]`. The objective shows a **From reply** tag whose tooltip names the message and swipe and the change (for example `Approved from message 5, swipe 1. It moved this objective from 2 to 3.`). While the objective still shows the approved count, the quest is in progress and its target is unchanged, the page offers **Undo** beside the tag, and the reply panel's **Withdraw approval** puts the earlier count back. After any later change the progress is kept and only the approval is withdrawn, with a message that says so. **Manage approvals** → **Withdraw tracker approvals** steps saved changes back newest first where nothing else changed, and reports how many objectives were put back and how many changes were kept.

Saved progress stays when the reply is later swiped or edited; undoing per swipe or branch is later work. Approvals saved before this behaviour (without `applied`) are shown as before and are saved into the quest on the first quest action that can change data (not filtering, Show more, Manage quests or Details) or on a reply-panel review, under the same rules. At most 128 approvals are kept; at the limit the oldest saved (`applied`) approval makes room, because its progress is already in the quest. Body State approvals are unchanged: they remain a display layer over the manual record.

## Block order and tags

Older saves without Body State get it right after Quests when Quests sits right after World State, otherwise right after World State. Custom blocks cannot use a tag of a built-in block or reply update (`Blocks`, `CYOA`, `World_State`, `World_Update`, `Quest_Log`, `Body_State`, `NPC_Inner_Chatter`, `Bonds`, `Character_Sheet`, compared without letter case). Saving such a block is refused with a suggestion; an older saved block keeps its content under `<tag>_Custom` (or `<tag>_Custom_2` and so on when that tag is taken).

## Source modules and API

```js
// dist/quest-model.js
questDefaults
QUEST_LIMITS
QUEST_STATUSES // [{id, label}]
QUEST_KINDS
GIVER_KINDS
REWARD_MODES
normalizeQuests(value, { strict = false } = {})
getQuests(state)
questProgress(record) // {current, target, percent, met, total, allMet}
questView(state, { filter = 'ongoing' } = {})
// { records, visible, counts:{ongoing, offered, history, ready} }; records and visible list Ready to report first, then saved order
withQuestProgress(record, objectiveId, current) // validated immutable record; active/ready only
cleanQuestText(value) // removes control and text-direction characters

// story-runtime-approvals.js (shared with Body State)
reportCandidate(state, row) // matches quests in progress only
approveReport(state, row) // saves quest progress and the `applied` link
withdrawReport(state, row) // 'reverted' | 'kept' | 'none' | null
withdrawTrackerReports(state, kind) // {reverted, kept}
foldQuestApprovals(state) // saves older quest approvals; true when anything changed
questReplyMarks(state) // Map "questId/objectiveId" -> {from, to, index, swipe, sourceId, field, undo}
canUndoApplied(state, approval)
parseApplied(text)
withApprovedReports(state) // display layer for body and not-yet-saved quest approvals

// dist/quest-state.js and quest-state.css
renderQuests(state) // extension editor page
renderQuestHUD(state, { compact = false, idPrefix = 'quests' } = {})
handleQuestAction(name, element, api)
handleQuestKeydown(event, api) // only if a dedicated keyboard behavior is needed
invalidateQuestTransientState() // also clears folds and searches
installQuestInteractions(api) // search typing, Enter in Set progress, refolding on resize
measureQuestFolds(root) // hides Show more where the text already fits; called after each draw
releaseQuestOrder() // the shell calls it on navigation, so held card positions catch up
```

Quest controls carry `data-focus-key` (`<view>:<questId>:<part>` or `<view>:<questId>:<objectiveId>:<part>`), which the shell prefers when it restores focus after a redraw. The shell `modal()` accepts `dirty: true` or an explicit `baseline` to reopen an editor whose edits are still unsaved, and the API exposes `guardDirty()`, `guardBaseline()` and `lastEditedField()` so **Keep editing** restores the original comparison and the last edited field.

Use `quest:*` actions and existing shell API `{state,render,changed,toast,modal,closeModal,navigate,guardDirty}`. The main shell owns route registration, imports, response-tab wiring, block catalog/order/migration and full-workspace persistence. Captured record snapshots and an invalidation epoch guard edit/remove/progress/reward confirmations. Workspace reset and successful import invalidate stale forms. Use independent transient filters for page and HUD, without writing filter changes into story data.

## Local samples

Use three clearly illustrative records:

1. An accepted guild quest, **Kill 5 goblins**, in **Blue Forest**, progress **2/5**. Description: the guild master asked the player to kill five goblins there. Additional information: the goblins reportedly ambush lone adventurers for loot. Reward is **Not specified**.
2. An NPC task, **Return Mira's lost satchel**, objectives met and **Ready to report**, with a specified **5 gold** reward still unreceived.
3. An **Offered** guild task for a different location, with no accepted progress and explicit no-reward terms or unspecified reward. No automatic acceptance on render.

These records are demonstration data, not facts extracted from the user's roleplay. Prior workspace migration can add samples once, as with other preview tools. Later empty/reset choices must remain meaningful.

## Native integration requirements

Bind the ledger to stable player, bot, chat and branch identities. Capture quests only from an actual communicated request, guild posting or agreed task. Do not treat a rumor, hypothetical goal, NPC intention or player speculation as an accepted assignment. Require established acceptance before active tracking; preserve the offered state when uncertain.

Record the exact known giver, location, objective, terms, extra information and deadlines. Distinguish the giver's warning from verified world truth. Leave unspecified information unknown. Track numerical progress only from established qualifying events, with scope such as target type, location, proof requirements and who gets credit. Deduplicate source events across reply replay, regeneration and repeated summaries. Defeating unrelated goblins elsewhere must not fulfill the Blue Forest objective automatically.

Objective fulfillment does not prove hand-in, giver acceptance, quest completion or reward payment. Require the relevant established interaction/event for each transition. Do not inject secret quest outcomes, hidden rewards, uncommunicated deadlines or private NPC plans into the reader HUD. Corrections should retain last valid data, preserve manual edits and journal state across swipes, deletes and branches. Reward receipt can later integrate with inventory only through an explicit authoritative event, once per source event.

## Changed goals (2026-12-23)

`Updated:` with a goal in other words renames the goal it matches ("Goal now: …" in the journal). When the same line also names the listed goal, the other one is added as a new goal. A shorter form of the listed goal is no change.
