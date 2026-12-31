# Body State — final UI and adapter contract

Body State is a fictional roleplay interface added to Radiance Within. It is an interactive local preview and editor; it is not a native Megumin module or a medical assessment system.

## Final decisions and visibility

The final “Addition 4 (edit)” supersedes the first injury-only requirement. Body State is a permanent destination with route ID `body`, after Quests & Tasks, near World State under Extension Configuration. The response block uses ID `body` and local draft tag `Body_State`, placed after Quests & Tasks in the default block stack. It remains present for a healthy character while enabled and included in the response layout.

The user explicitly requested an opt-out. `bodyState.enabled` is a third feature switch alongside Dialogue Colors and Cinematic Sounds; the later Family Tree addition has its own fourth switch. These are deliberate exceptions to the earlier toggle cleanup. Disabling Body State hides the HUD and response tab, retains the saved records, and keeps the configuration route available for re-enabling. Healing must not automatically hide the HUD.

Ordinary block membership/order/visibility still applies. Removing or hiding the reply block does not erase the editor's data.

## Composition and interaction

The supplied EFT image is a visual reference, not a template to copy exactly. The HUD uses Radiance Within's navy surfaces and gold accents around a colored front-facing body.

- **Left:** Blood in mL, Mana and Stamina as percentages remaining, plus user-defined resource trackers in their own units. Mana/Stamina use a percentage editor; Blood/custom trackers retain their value/max editors. Trackers can be added or removed.
- **Center:** a body silhouette with refined bone contours. Hover reveals internal organs in the same silhouette. Explicit view controls give touch and keyboard users the same access. Bone and organ renderings should not obscure one another.
- **Right:** protective equipment and its recorded condition, grouped into Head, Torso & arms, and Legs & feet. This space is no longer a second organ diagram. The equipment editor is for armor or other protective gear; ordinary nonprotective clothes are outside its intended contents.
- **Below:** selected anatomy details and brief injury/treatment notes. Examples include “Left lung punctured,” “Right leg missing,” “Left forearm bandaged,” and “Right foot healed with healing magic.”

Do not place permanent name boxes such as “Thorax” or “Left arm” over the body. Accessible names, hover/focus tooltips and selected details may identify anatomy. Conditions are conveyed through small icons near affected regions/organs; names and descriptions remain available outside the silhouette.

The 480 × 800 front view uses the character's anatomical left/right, so their right side appears on the viewer's left. Preserve that mapping in the SVG and in record IDs.

## Resource percentages and protective-equipment placement

The built-in tracker IDs `mana` and `stamina` display `value / max × 100` as a percentage in the HUD, Customize list and accessible labels. Their editor exposes **Remaining (%)**, constrained to 0–100. Saving converts that percentage back to the existing raw scale: `value = percentage / 100 × existing max`. It retains the stored `max` and unit instead of resetting the maximum to 100 or changing the record shape. For example, a tracker stored as 180/400 displays 45%; saving 50% changes its value to 200 while its maximum remains 400. Blood continues to use mL, and custom tracker values, maxima and units retain their existing behavior.

On wider layouts, protective equipment occupies three fixed bands aligned with the diagram's anatomy. Their boundaries correspond to SVG y = 160 and y = 420 in the 800-unit-tall view:

| Band | Portion of diagram height | Slot-based placement |
|---|---|---|
| Head | First 20% | Head/helmet and related head or neck slots |
| Torso & arms | Next 32.5% | Torso, arm/hand, shield and other protective-equipment slots |
| Legs & feet | Final 47.5% | Leg, foot/boot and related lower-limb slots |

Placement uses the equipment record's existing `slot`; an item's name never overrides that slot. Empty bands remain visible to preserve vertical alignment, and each band has an independently scrollable item list. The grouping does not create new equipment records or change their condition values.

At a HUD container width of 780px or less, the body stage appears before the resources and equipment. The equipment bands return to normal grouped flow rather than retaining their desktop heights. This keeps the same slot grouping without forcing a tall aligned column into a narrow layout.

## Refined vector artwork

The current art revision replaces the earlier schematic shapes with original vector geometry. The skeleton uses tapered open rib sweeps, a restrained skull, articulated vertebrae, curved pelvic wings and sacrum, rounded long-bone ends, and smaller hand/foot bones. The organ layer uses individually shaped organs with fine internal contours and per-organ shading. These are stylized forms for a fictional interface; the refinement makes no medical-accuracy claim.

Selected regions use quieter outlines so they remain distinguishable without overpowering the anatomy. Condition badges are placed in side gutters with collision-aware vertical spacing and leader lines back to the affected part. The two presentation layers lay out their badges separately. Existing explicit lost/unresponsive markings, condition meanings and selected-detail text remain in place.

| Source | Responsibility |
|---|---|
| `dist/body-skeleton-art.js` | Body-region paths, bone artwork, localized fracture paths and region marker anchors |
| `dist/body-organ-art.js` | Organ shapes, internal detail, highlights and organ marker anchors |
| `dist/body-diagram.js` | Stable record-to-art mapping, severity shading, selection and condition-badge placement |
| `dist/body-diagram.css` | Layer visibility, quieter selected states and diagram presentation |

The atlases share the 480 × 800 coordinate system, centered at x = 240. Left limb artwork mirrors the right source geometry across that center; record IDs retain their original anatomical meaning. The refinement does not change the local schema, sample values, editing actions, resource behavior, enable/disable behavior or native integration boundary.

## Severity and conditions

Severity is an explicit recorded UI value. There is no automatic medical threshold, injury calculation or resource-based severity inference.

| ID | Meaning | Color |
|---|---|---|
| `healthy` | Healthy | Bright green `#65E59A` |
| `light` | Lightly injured | Light green `#BEDF85` |
| `injured` | Injured | Light orange `#F1BC7A` |
| `severe` | Greatly injured | Dark orange `#E58442` |
| `critical` | Critical injury | Red `#F1656F` |
| `lost` | Lost / unresponsive | Black `#111820` |

Black anatomy must also carry a distinct cross and an explicit **Lost / unresponsive** marker. Do not rely on black fill alone. Condition icons are separate from severity and support `bleeding`, `fracture`, `infection`, `poisoned`, `bandaged`, `healing`, `burn` and `treated`. Treatment notes record what happened without automatically clearing a wound or replenishing resources.

## Local record schema

`body-state-model.js` owns the metadata, sample scenarios and normalization. The frontend uses these flat preview keys:

| Key | Value |
|---|---|
| `bodyState.enabled` | Boolean display preference |
| `bodyState.regions` | Fixed anatomy records `{ id, severity, conditions, note, treatment }` |
| `bodyState.organs` | Fixed organ records with the same shape |
| `bodyState.trackers` | Editable records `{ id, label, value, max, unit, color }`, and `note` once a reply said why the amount changed and how that shows (160 characters, shown under the trackers; it goes when the amount changes without a new one) |
| `bodyState.armor` | Editable records `{ id, name, slot, condition, max, notes }` |

Region IDs are `head`, `thorax`, `stomach` (displayed as Abdomen), `right_arm`, `left_arm`, `right_leg` and `left_leg`.

Organ IDs are `brain`, `right_eye`, `left_eye`, `right_lung`, `left_lung`, `heart`, `liver`, `stomach_organ`, `intestines`, `right_kidney` and `left_kidney`.

IDs remain stable when descriptive fields change. Injury and condition values use the metadata allowlists. Missing fixed anatomy records normalize to healthy entries. Custom resources are limited to 12 records and equipment to 24. IDs reject reserved/prototype identifiers; duplicate IDs and unsupported anatomy IDs fail strict validation. Strings are bounded and rendered as text. Tracker colors accept only six-digit hex values. Numbers must be finite, maxima must be positive and at most one billion, and current values are clamped between zero and their maxima.

The injured/recovering/healthy scenarios replace local sample arrays only; they do not change the enabled preference. Default sample resources are stored as Blood 4200/5000 mL, Mana 65/100 and Stamina 42/100; the Mana/Stamina display therefore reads 65% and 42%. These are fictional demonstration values, not estimates of the user's health. A healthy sample retains the same anatomy and clears its injury conditions and notes.

The data boundary remains `radiance-within:workspace:v2`, export marker `radiance-within-preview`, schema 2. An old saved stack lacking `bodyState.enabled` gains `body` after `world` only when World State is present. This is a one-time shape migration; later explicit removal is respected. A pre-existing custom block using `body` is renamed to a conflict-free `custom_body` ID, preserving its content and order/visibility references.

## Future native implementation

The current package supplies rendering, manual editors, safe local persistence and sample scenarios. It does not implement injury extraction from prose, bleeding, infection progression, regeneration, magic costs, stamina use, armor effectiveness, model-output parsing or journal-backed updates.

A later Astra task must define the native contract and map these preview records deliberately. Current injury/resource/equipment values should belong to the active chat and participate in message/swipe/edit/delete/branch history. The display preference may be shared separately. Preserve last valid data when an update is missing or malformed, and preserve manual corrections without silently overwriting them.

The local `Body_State` tag is a design placeholder, not evidence that the pinned upstream parser already supports it. Do not restore removed combat/death add-ons, background-worker routing or long-term summary/retrieval Memory merely to supply this display. Use the retained field-state journal when implementing native Body State history.

Verification for the current revision is recorded in [validation.md](validation.md).

## Pausing (2026-12-23)

`switchBodyTracking(state, on)` in `ui/body-state.js`: switching "Let the story keep track" off first takes everything reported so far into the stored records, so the page, the pop-up and the AI keep the wounds. Reports that come while it is paused count for nothing when it is switched on again. The injury history stays visible.

## Blood, Stamina and Mana (2026-12-28)

- `ui/blood-loss.js` holds the scale, as shares of the most there is: `BLOOD_AT_ONCE` for a wound that lands and `BLOOD_A_MINUTE` while it stays open. `lossScale(trackers)` puts it into words for the story AI, about 120 tokens, only for the resources on record.
- What a reply writes about the blood stands. When it writes nothing, `applyBodyReply` takes off what the open wounds cost (`bloodLost`) and says so in the note, "Estimated, bleeding: Abdomen". A wound is open while it has the condition bleeding and is not bandaged, treated or healing. An organ and the part around it count as one wound.
- `native-body.js` gives each update the story minutes since the reply before (`minutes`, from the time of day in the reply; one without a time, ten at most). A reply without an update gets an entry of its own while a wound told in the chat is open (`onlyTime`), so taking in, swiping and deleting work as for every other update.
- Five replies without a word of the wound or the blood end it (`QUIET_MAX`). By itself the blood stops at 30% (`BLOOD_FLOOR`): whether somebody dies is for the story to say.
- Blood that runs low brings a notice only when it is as grave as the wounds already told of.

## Notes of a wound (2026-12-28)

- A line with one field after its level, such as `Abdomen | critical | deep stab wound bleeding between your fingers`, gives the condition and, when the phrase has more than three words, the note as well (`partSaid`).
- A part that was healthy, or becomes healthy, starts without its old note (`applyBodyReply`).

## The notices under a reply (2026-12-27)

- `ui/body-alerts.js` finds them, `ui/body-notice.js` writes the notice, `host-character-state.js` puts it right below the rival notices and above every other one, those of Stamina and Mana included. One for a reply, for the gravest of what is new in it. The story AI is asked for nothing more, apart from the word poison in the list of conditions.
- `woundStage(id, record)` sorts a wound:
  - Stage 1: an Injured region, light trouble in an organ, a part that is lost or a wounded eye without bleeding, infection or poison, blood below 85%.
  - Stage 2: a Severe region or organ, an Injured organ, a fracture (a finger, a toe or a nose is stage 1), an eye that bleeds, is infected or poisoned, an infection, poison, bleeding inside, a lost part that is infected or poisoned, blood below 70%.
  - Stage 3: anything Critical, a part that is lost and still bleeds, a vital organ that is lost, blood below 60%.
  - A Lightly injured region stays silent, and so does a wound that is treated and no longer bleeds, unless it is Critical, and one whose note says that it has healed or scarred over.
- A part that was lost before and is called lost again after another level is no news (`had`), until it was healthy in between.
- A notice comes only when a wound is new, gets graver, or has a condition it did not have. There are no reminders. `had` keeps what is known to be wrong with a part, so a reply that leaves a condition out and names it again later brings nothing. It is forgotten when a reply says that it is over; bleeding also once somebody has seen to it, so a wound that opens again is news.
- A notice speaks of the worst of what is new in its reply, not of the worst wound there is. Blood loss is told once for each stage until the blood is well again (`low`), and only when it is as grave as the wounds nobody has seen to.
- `BODY_SAYINGS` holds every line with what it needs (a limb, an organ, a break, poison, …). The line fits the wound and is never the same twice in a row. New lines go at the end of a list.
- `native-body.js` projects them (`bodyNotices(values)`) from the same reports as the page, so a swipe, an edit or a deleted reply changes or removes its notice.
- `'bodyState.notices'` (default true) is the switch, next to "Let the story update your body". With Body State off, paused or out of the block stack there are none.
- It is drawn as one smear of black ink with a heartbeat on it, the same at every stage; what changes is how much red is in it and how the heart goes: calm, racing, then wild with a stop in it. The pictures are `ui/assets/body-ink.webp` (the smear), `body-bleed-1..3.webp` (its red, one for each stage), `body-heart.webp` and `body-glow.webp`. The browser loads a bleed only when that stage shows. The smear is stretched when the text needs more room. The trace is a drawing inside the style sheet.
- Under the newest reply only (`.last_mes`) it moves: the trace runs and wipes the last round ahead of itself, the red goes a shade darker on each spike, the heart swells slowly, and at stages 2 and 3 the signal slips now and then. The times in the `radiance-body-beat-*` and `radiance-body-pump-*` keyframes are the places of the spikes along the trace, so change them together. `--sweep` is the length of one round. With `is-new` the ink is painted in once. Everything stands still with `prefers-reduced-motion`.
- It has a layout of its own up to 560px and up to 356px wide, and one from 760px (`@container radiance-notices`): the width of the notices counts, not the window's. `--heart-most` keeps the heart from growing into the words of a tall one.
- The pictures were painted by a script for this look; nothing in them comes from another picture. The title of the old panes is gone; screen readers still hear "Body State".

## The notices of Stamina and Mana (2026-12-31)

- `ui/meter-alerts.js` tells when one comes, `ui/meter-notice.js` writes it. `bodyAlerts` walks the replies once for both kinds and returns `{ wounds, meters }`; `meters` holds a list for each reply, Stamina before Mana. The story AI is asked for nothing more: `lossScale` already has it write both whenever they change.
- A stage begins at 60, 30 and 10 percent (`METER_STAGES`), in whole percent. Only a meter that is full counts as 100. A fall through several lines tells the gravest.
- A line that was told is told again only after the meter stood `METER_CLEAR` (10) points above it, and "full" only after it had been 10 points below that. So 58, 62, 58 tells nothing new, and 60, 72, 55 does.
- A greater most with as much in the meter as before ("100/100", then "100/200") is nothing spent and tells nothing.
- The meter is found by its name (Stamina, Mana, Mana pool). One renamed to something else has none, because the lines would not fit it.
- What you set by hand is no news. The replies already taken into your record keep their notices, as with wounds.
- `METER_SAYINGS` holds the lines. They take turns, so none comes again before the others of its stage did. New ones go at the end of a list.
- The switch is `'bodyState.notices'`, the same as for wounds.
- The styles stand right below those of the wounds in `host-character-state.css`. `stamina-smear.webp` and `mana-smear.webp` are only shapes, used as masks; the colors of each stage are the variables `--tone`, `--ink` and `--foot`. The lungs (`stamina-lungs.webp`) and the crystals (`mana-crystal.webp`, `-2` and `-3` with cracks) are pictures with a glow of their own (`stamina-glow.webp`, `mana-glow.webp`), dimmed by `--wash`.
- They move under the newest reply only. The times in `radiance-lungs-*` are the places of the breaths along the trace, so change them together. `--sweep` is one round of the trace, `--flow` one round of the strands.
