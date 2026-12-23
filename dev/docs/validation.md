# Radiance Within — NPC removal and Lorebook navigation verification

Checked 27 November 2026.

## Latest changes

NPC Relationships now provides Remove NPC, Remove connection and Remove entry in Story overview. Each opens a named impact review and requires a final explicit Remove. Known to your character remains read-only. These actions remove local tracking records; they do not create a roleplay death/breakup or change character cards, lorebooks or other modules.

Lorebook Context moved into Preset Configuration immediately after Language & models. Its stable lorebooks route, loreContext.data records, source controls, local scope label and unconnected-host status remain unchanged. The sidebar, breadcrumb, search routing and workspace guide reflect the new category. There are still sixteen destinations, three category-rail buttons and four global feature switches. Reply blocks and their order remain unchanged.

## Current verification

| Check | Result | Scope |
| --- | --- | --- |
| Main-shell integration | 134 passed, 0 failed | 128 retained checks and 6 new removal/navigation cases using actual modules with controlled DOM/storage/file stubs |
| Focused removal model | 15 passed, 0 failed | Exact plan/mutation agreement, dependency cascades, state folds and immutable atomic operations |
| Independent removal/navigation review | 15 passed, 0 failed | Confirmations, cancellation, stale/forged actions, escaping, knowledge boundaries and category placement |
| JavaScript syntax | 33 authored modules passed | All packaged authored JavaScript parses |
| Whitespace | git diff --check passed | No source whitespace errors |
| Source package | 69 files, byte-matched | Source, documentation and assets; no recursive ZIP, Git/Site identity or external harnesses |

The six new main-shell cases cover Lorebook sidebar/breadcrumb/guide placement without data changes; overview-only removal controls; confirmed connection removal and export/import persistence; actor/dependent cascade and canonical retained targets; event/discovery cleanup with later snapshots preserved; and stale confirmation rejection after close, mode change, reset, identical import or record changes. Existing lorebook import, context preview, knowledge isolation, save/restore and prior module cases ran again.

## Removal semantics

The impact preview and mutation share a single model planner. Both validate their inputs, and the result of removal must pass strict normalization. Plans and returned data are detached copies. Invalid or missing targets reject before any stored data changes.

Removing an NPC also removes connected NPC references that rely directly on that recurring anchor, plus every connection incident to an affected NPC and its journal. Confirmations list affected NPCs and pairs and give journal totals. A dependent NPC can be kept by cancelling and assigning a different valid recurring link first. No NPC is silently promoted or reassigned. Other recurring cast remains even if it loses its last connection.

Removing a connection retains the two NPC references and unrelated relationships. Removing a world-event entry also removes disclosures whose asOf points to that event in the same connection. Removing a disclosure removes only that learned record. Baselines, later independent world snapshots, unrelated disclosures and all surviving IDs/sequences remain unchanged. Current world/known views are recalculated from the remaining records.

No action silently reseeds deleted data. Partial examples are not automatically rebuilt by normalization or navigation. User-requested deletion is an explicit editing exception to the append-only automatic event-recording contract; native replay/suppression semantics remain future integration work.

## UI safeguards and scope

The three removal controls appear only in Story overview. Known mode rejects forged removal and confirm actions. Confirmation stores the canonical target in a retained draft with a full NPC-relationship snapshot and epoch; confirm-button IDs cannot redirect the operation. Changed records, mode/panel changes, dialog close and reset/import invalidate previous drafts. Cancel leaves records unchanged.

Confirmations escape names and titles, disclose dependent NPCs/discoveries, and use native buttons with understated removal styling. Buttons and impact sections wrap in responsive CSS. No removal action modifies another module’s records or permits stale selection to disclose private data in Known mode.

The independent review found no product blocker. Its initial modal-title assertion was corrected because the shared main-shell modal escapes the title; the reviewer’s stub had compared the pre-render title argument as though it were already HTML. All final checks passed.

## Historical evidence

The preceding Lorebook Context revision passed 128 integration, 30 focused model and 24 independent checks. Its integration coverage ran again; separate lorebook focused suites are historical for this narrow change. Earlier NPC Relationships, rivals/portraits, quests, reputation, building, family and anatomy focused/static-artwork checks remain historical. They do not establish native LLM reasoning or current physical-device behavior.

## Browser and native-integration limits

The managed preview service’s earlier failure has no observed infrastructure repair. Browser visual QA was not completed and no alternate browser/server path was used. Source-reviewed responsive styles and controlled interaction tests do not establish real browser layout, scrolling or a full accessibility audit.

This remains local UI groundwork. Live SillyTavern lorebook reading, story-time relationship reasoning, native chat/branch ownership and cross-module canonical updates are not connected. Read npc-relationships.md and lorebook-context.md for current contracts and integration boundaries.
