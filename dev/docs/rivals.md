# Rivals — proposal, character lock and knowledge contract

Rivals is an extension-only `rivals` destination after Fame & Infamy. It is not a World State field, reply HUD or new global switch. In the local preview everything is manual. In an active chat, **Evaluate an opportunity** is an author-started review: the author picks one plain paragraph from the latest finished reply and writes a short setting note, and only those two texts go to the connected model. It never runs on its own, it may answer none or defer, and its proposal opens in the editor unsaved. Lore retrieval, story integration and off-screen simulation are not connected yet.

## Experience and lifecycle

Start empty. **No suitable rival right now** is a valid outcome, not an error or a reason to force a character into the story. Provide Proposals and Established views, a manual Draft proposal action and an explicitly labeled Preview example action. The example appears only in the local preview, never in a real chat, and is not offered again once declined. Never label the manual/sample action as live AI generation.

A proposal is noncanonical until accepted. Its screen explains the proposed character, initial approach, why this opportunity could fit, relevant setting/player facts and declared sources. The user can customize it before accepting. An incomplete proposal can be saved, but acceptance is unavailable until required character and grounding fields are supplied. This completeness gate does not verify the truth of typed lore claims.

Accept moves that exact reviewed profile into Established and removes the draft. The approved character reference is locked: no edit, customize, reopen, reset-profile or disguised event-edit pathway exists for an established rival. Later story developments evolve a separate record of known state and history without rewriting the approved baseline. The approved profile is an out-of-character reference; its existence does not grant the player-character or other NPCs knowledge of every biography detail.

Each proposal has an optional picture. Draft/Customize provides Add picture, Replace picture and Remove picture controls with a preview. The user can choose a PNG, JPEG or WebP file up to 6 MB (6,000,000 bytes); it is decoded locally, limited to 40 million source pixels and resized to a compact embedded raster. The picture is an unsaved editor draft until Save proposal. Cancel leaves the stored proposal unchanged. Source-row edits preserve the draft picture and current text. Acceptance locks the exact picture along with the approved character reference; established rivals have no picture-edit control. Cards, review/acceptance and the established inspector display the picture with an initials fallback. Decline also purges the image. Workspace save/export/import carries the portrait.

## Existing characters as rivals

**Draft proposal** first asks **Who could become a rival?**: **A new character** (the original-character flow below) or **Someone already in the story**. An existing character (the character card, a lorebook entry, an NPC Relationships cast member, a Family Tree member, or a character named in the story so far) is linked, never copied: the proposal stores their name and `existing: { source, reference, relationship, basis, moment }`, leaves every other profile field blank, and their card, lorebook entry or record stays the source of who they are. Nothing there is created, changed or removed, and declining never touches it.

- `source`: `character_card` | `lorebook` | `npc` | `family` | `story`; `reference` says where to find them (400 characters).
- `relationship` to the player-character before the rivalry: `none`, `acquaintance`, `friend`, `colleague` (classmate, teammate or colleague), `mentor` (mentor, student or senior), `family` or `romantic`.
- `basis`, what set the rivalry up in the story: `declared` (an open rivalry or challenge, including a friendly vow such as "I bet I'm going to be better than you"), `envy` (envies the player's accomplishments), `competition` (competing for the same goal), `grudge` or `opposition` (opposed goals or beliefs).
- `moment` (1,200 characters): what they said or did, ideally quoted.

Teasing, banter, flirting, a joke or a one-off boast is not a rivalry. **A romantic partner cannot become a rival**: the proposal can be saved but never accepted, and the review says why. This holds when the proposal says Romantic partner, and also when the Family Tree links that name to the player as a partner, whatever relationship the proposal gives; the Family Tree wins in the editor, the review and on accept. Family rivalries (siblings, for example) are allowed when the story sets them up. The initial approach is friendly rivalry, envious or hostile; "Seeking friendship" is not offered for someone already in the story.

Acceptance needs the name, where to find them, a relationship other than romantic partner, a basis, the moment, a fitting approach, the same grounding fields as an original proposal and at least one source. Only the name is needed from the profile, and only the name is kept: an import that carries other profile fields for an existing character is refused, and a tolerant load blanks them. A proposal cannot switch between a new and an existing character after it is saved. Each existing character can have only one rival proposal or record at a time (compared by name); after a decline, a later opportunity may link them again.

The editor's **Pick someone from this workspace** list fills in the name, source and reference from the NPC Relationships cast and Family Tree members (never "You" or pets). A Family Tree partner of the player is marked "(partner)" and fills in Romantic partner; a parent, sibling or guardian fills in Family; anyone else clears the relationship so it is chosen again. When the same person appears in several Family Trees, the strongest tie is shown (partner, then family). Cards, the review and the established Character reference show the link, relationship, basis and moment instead of a biography; Last known shows skills, appearance and affiliation as where they live (their character card, their lorebook entry, NPC Relationships, the Family Tree or the story so far) until the story records otherwise.

In chat, **Evaluate an opportunity** may also answer `propose_existing` with the name as the passage gives it, relationship, basis, an exact quote and grounding. Only the chosen paragraph and setting note are sent, never the workspace's character list. The answer is linked only when the name appears as a whole word in the chosen passage and matches this chat's character card (or a member of this chat's group, never a card that is only in the library) or a character the workspace listed; the player's own name is never linked. Otherwise it is deferred ("not a known character"). It is also deferred when the character is the player's romantic partner (a Family Tree partner link wins over the model's reading, and partner wording such as girlfriend, husband or lover counts as romantic) or already has a rival proposal or record. The quoted moment must appear in the passage. The draft opens unsaved in the same editor as any story proposal.

Decline removes the proposed character and every draft/profile/grounding/portrait payload. It adds only an opaque trigger ID to internal suppression data to prevent automatic re-proposal of the same opportunity. No declined archive, names, reasons, counts or character details appear in the UI. Do not create lorebook, Family Tree, reputation, quest, World State or story references before acceptance; there is then no invented character to undo elsewhere. The original-character flow creates characters grounded in the setting, not replacements for canon NPCs; existing characters use the linked flow above. Rejecting any proposal never deletes an existing lorebook/card character.

## State and metadata

```js
'rivalState.data': {
  proposals: [{
    id, triggerId, origin: 'manual' | 'example' | 'story',
    portrait: '', // optional embedded PNG/JPEG/WebP data URL
    profile: {
      name, age, pronouns, species, appearance, clothing,
      occupation, affiliation, personality, values, goals,
      skills, weaknesses, voice
    },
    approach: 'friendly' | 'envious' | 'hostile' | 'friendship',
    grounding: {
      setting, location, playerContext, knownReputation, knownSkills,
      opportunity, motive, connection, powerFit, loreLimits,
      sources: [{ kind: 'scene' | 'lorebook' | 'character_card' | 'public_report' | 'user' | 'example', label, reference, note }]
    }
  }],
  established: [{
    id, triggerId, origin, profile, portrait, grounding, initialApproach,
    events: [{
      id,
      kind: 'encounter' | 'training' | 'relationship' | 'aid' | 'conflict' | 'revelation' | 'loss' | 'sacrifice',
      visibility: 'known' | 'hidden',
      title, summary, storyTime, source,
      basis: { cause, opportunity, capability, continuity },
      delta: { // all optional; strictly allowlisted
        approach: 'unknown' | 'friendly' | 'envious' | 'hostile' | 'friendship',
        role: 'unknown' | 'rival' | 'ally' | 'antagonist' | 'villain',
        condition: 'unknown' | 'active' | 'injured' | 'missing' | 'deceased' | 'retired',
        skills, appearance, affiliation, lastSeen
      }
    }]
  }],
  dismissedTriggers: []
}
```

Use safe IDs (1–80 characters, ASCII letters/digits/underscore/hyphen, excluding prototype keys). IDs must not encode hidden motives, factions or character names. At most 8 proposals, 12 established rivals, 80 events per established rival, 12 source references per proposal, 256 dismissed triggers and 1,500,000 normalized JSON characters. Keep `dismissedTriggers.length + proposals.length <= 256` so a pending proposal can always be declined. When room is needed, the oldest decline markers age out first; a recently declined opportunity still cannot recreate its character, and no declined character's details are ever kept.

The optional top-level portrait is separate from the text profile. Missing values migrate to an empty string. Limit each normalized portrait to 90,000 characters and all rival portraits to 1,200,000 characters within the existing total-size limit. Accept only embedded PNG/JPEG/WebP data URLs with valid base64 and matching raster signatures. Strict saves/imports reject invalid or oversized data atomically. Tolerant recovery clears invalid/excess portraits before discarding whole character records; an invalid optional picture must not erase an accepted biography. Remote URLs and SVG are not accepted. A stored raster header check is not a full browser decoding test.

All profile fields are strings. Name/age/pronouns/species/occupation/affiliation are limited to 160 characters; remaining profile fields to 1,200. Required at acceptance: name, species, appearance, clothing, occupation, personality, values, goals, skills and weaknesses. Optional/unknown age, pronouns, affiliation and voice must not be invented. Drafts may leave fields blank.

Each grounding text field is limited to 1,200 characters and is required at acceptance. An explicitly stated lack of known reputation/skills is valid; unknown information is not a license to invent achievements. Require at least one source with nonempty kind/label/reference. Source label 160, reference 400, note 1,200 characters. Source references are plain escaped text; no fetched URLs or fabricated verification claims.

Event title 160, summary 1,600, storyTime 120, source 400, each basis field 1,200 and text delta fields 1,200. Known events require an explicit disclosure source and story time, as do stored hidden events for narrative provenance. Every event needs nonempty cause/opportunity/capability/continuity text; these are declared narrative constraints, not proof of correctness. Unknown delta keys, including profile/name/trigger changes, are rejected by strict validation. Duplicate event IDs cannot replay state changes. Do not silently drop malformed objectives, events or source relationships in a way that produces a false public development.

Use strict atomic save/import validation and tolerant local recovery, with independent returned copies. An established record must satisfy the accepted-profile completeness gate. Deduplicate IDs and triggers across proposals/established and reject blocked/reused triggers on strict operations. Explicit empty stores remain empty and missing-state getters return empty stores. Do not restore examples during migration or normalization.

## Shared source API

```js
// dist/rival-model.js
rivalDefaults
RIVAL_LIMITS
RIVAL_APPROACHES // [{id,label}], four proposal approaches
RIVAL_PROFILE_FIELDS // [{id,label,required,max}]
RIVAL_GROUNDING_FIELDS // [{id,label,max}]
RIVAL_SOURCE_TYPES // [{id,label}]
RIVAL_EVENT_KINDS
RIVAL_ROLES
RIVAL_CONDITIONS
normalizeRivalData(value, {strict=false}={})
normalizeRivalPortrait(value, {strict=false}={})
getRivalData(state) // full internal store, including hidden events; never render directly
rivalProposalIssues(proposal) // fixed field issues, never private-state contents
addRivalProposal(data, proposal) // new-only immutable validated store
updateRivalProposal(data, proposal) // pending-only; cannot change trigger/origin/ID
acceptRivalProposal(data, proposalId) // atomic move; completeness gate
declineRivalProposal(data, proposalId) // purge payload + suppress trigger
applyRivalEvent(data, rivalId, event) // append-only native adapter seam; no player UI action
rivalView(state) // explicit public projection below
exampleRivalProposal() // independent copy of one clearly labeled, grounded local example

// public view only:
// {proposals:[{id,origin,profile,portrait,approach,grounding,issues}],
//  established:[{id,origin,profile,portrait,grounding,initialApproach,
//    known:{approach,role,condition,skills,appearance,affiliation,lastSeen},
//    history:[{id,kind,title,summary,storyTime,source}]}]}

// dist/rivals.js / rivals.css
renderRivals(state)
handleRivalAction(name, element, api)
invalidateRivalTransientState()
invalidateRivalDialogState() // discard modal drafts and pending uploads without changing the active section
```

Actions use `rival:*` and the existing shell API. Profile and grounding form sections may use metadata for consistent labels/limits. Use `rv-` CSS classes. The shell owns route/search/scope, normalization, import/reset invalidation and CSS registration. There is no Blocks registration or response-preview import.

UI proposal stamps and draft guards use only public proposal/review data plus a reset/import epoch. Never include hidden events, full raw store hashes, hidden timestamps or secret counts in DOM attributes or visible stale-form messages. A secret event must not make byte-identical public content render differently. Recheck pending status and trigger suppression at action time. An edit opened before acceptance/decline/import/reset must not restore or change a retired proposal or established profile.

Portrait upload completion must still match the current editor draft, public snapshot and pending proposal. A newer picker, replaced/closed dialog, acceptance, decline, reset or import invalidates stale completion. Preserve live text/source edits made while image decoding is pending. Object URLs must be revoked on completion/failure, and rejected files must not overwrite the previous image. Portraits cannot be changed by story-event deltas. In the native adapter, store image assets separately from prompt text; do not inject raw base64 into narration/model context.

## Known state and off-screen privacy

Initialize known state from the approved reference: initial approach, role rival, condition active, approved skills/appearance/affiliation and blank lastSeen. Label it **Last known**, not an omniscient live view. Only known event deltas update that public state, in recorded order. Filter hidden events before deriving history length, sorting, timestamps, status, strength/skill summaries, filters and badges. No hidden-event count or 'secret activity' indicator exists.

Hidden events can be stored for the future narrator but must not update the approved reference or public projection. If the rival is manipulated, trains, travels or dies off-screen, the player UI remains at its last known state until a separate known discovery/revelation is recorded. Do not flip an entire hidden event public: record a new known revelation with only what was actually learned. One discovery may reveal only part of the hidden event.

No established-rival editing or manual event buttons are supplied in the UI. `applyRivalEvent` is an adapter/test boundary that validates shape, causality fields and allowlisted deltas. It does not run an LLM or prove the story account. Persisting these records in a local backup is not cryptographic secrecy from the workspace owner; the reader-facing projection and future in-character prompts must enforce the narrative knowledge boundary. Native private state should be separated from player-facing data and logs.

## Native LLM suitability and generation

Evaluate only on meaningful relevant story changes, not every reply or on a fixed spawn schedule. Returning **none** or **defer** is normal. Consider at least:

- Current setting, genre, canon timeline, lorebook/card facts, institutions, geography and actual location.
- Who the player is, their identity/disguise, social position, recent actions, demonstrated skills, goals and public reputation known to this candidate. Private feats do not become known automatically.
- A credible mutual stake: competition, conflicting values/interests, professional overlap, a shared pursuit or a meaningful personal encounter. Attention alone does not justify obsession.
- Whether the candidate can plausibly meet or learn about the player through established people, events and communication. Respect distance, access, travel, schedules and other obligations.
- Narrative timing, unresolved arcs, existing relationships, the user's boundaries and whether another rival would add meaningful development. Do not manufacture one during an unrelated intimate scene, isolated travel or quiet period merely because the feature exists.
- A balanced independent character with their own goals, limits, resources, relationships and vulnerabilities. Do not match or exceed the player's strength automatically. Capabilities and growth must fit the world and their history.

Retrieve and cite actual available source IDs before drafting; do not invent lorebook entries. Prefer established canon when sources conflict with an invented detail. Proposed characters are original and may connect to existing lore without overwriting an existing character. Expose only suitable out-of-character proposal material; keep later plot secrets out of the review. Capture player/bot/chat/branch/context revision and reject stale asynchronous generation/acceptance if those inputs changed. No story side effects occur until explicit acceptance commits the approved original character exactly once.

## Native development and agency

An initial friendly, envious, hostile or friendship-seeking approach is a starting tendency, not a permanent script. Change requires established experiences and a believable emotional path. Rivals have independent objectives and can disagree, reconcile, cooperate, become an antagonist/villain or remain a friendly competitor. Friendship is not automatic romance. Do not guarantee betrayal, redemption, rescue or sacrifice.

Growth requires story time, training, experience, resources, mentors or established exceptional mechanisms. Include costs, setbacks, injuries and limits. Off-screen developments need plausible access and elapsed time and must be journaled/deduplicated across swipes, edits, deleted messages and branches. They never retroactively change prior events to force a dramatic outcome.

Manipulation requires an actual setting-appropriate actor or organization, a credible contact route, motive and leverage (belief, fear, debt, loyalty, payment, deception or an established supernatural mechanism). Consider the rival's values and resistance; a personality reversal cannot be assumed. The user's Mushoku Tensei, Re:Zero and criminal-organization examples illustrate possible mechanisms only in a setting where their actors/rules exist. Never import a named faction or deity into an unrelated world.

Aid, protection or sacrifice requires plausible knowledge of the danger, presence or reachable travel time, a reason to intervene, sufficient ability/equipment and a believable cost/risk. A low-health player does not summon a rival automatically. Do not teleport an absent character, resurrect a dead one, overwrite another character's agency or force the player's survival. Native Body State can inform established danger, but is not an unconditional rescue trigger.

Established events affecting family, friends, quests, Body State, inventory or public reputation must share one authoritative event identity and consistent journal transaction. A hidden off-screen event must not leak through another module: an unlearned death, allegiance or attack cannot silently change a player-facing family/status badge. Canonical narrator state and each reader-facing projection may legitimately differ until discovery.

Keep personal truth, rival knowledge, player-character knowledge and out-of-character reference data separate. Public Fame & Infamy may inform only what this rival's reached audience knows; private Notebook/family/quest information is not available by default. Feed each actor only its justified knowledge. Unknown motives and manipulation remain hidden until a supported discovery. This contract is the future behavior specification; the current UI implements proposals, locking, storage and the known-state projection.
