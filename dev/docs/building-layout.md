# Building Layout — UI and integration contract

Building Layout is the `layout` destination in Extension Configuration. It is separate from the reply-panel stack and the Family Tree. Outside a chat it is an editable browser-local preview. Inside a chat it follows the story: the World State's location says which building and room it is in, and hidden room lines in the replies say what the room is like (see Rooms from the story). It makes no requests of its own.

## Rooms from the story (0.7.0)

- **The lines.** While the Building Layout is on and the World State tracks the location, `native-rooms.js` puts one instruction into each story reply (slot `radiance-within:rooms`). A room without a record is described once, whole, in a hidden `<Room_Update>` block: Room, Size, Shape, Floor, Door, Window, Story, State, Item, and for a room on record only what changed: Item, Moved, Gone, State. The lines are English whatever the story language. The model is told to gather first what the story, the character card and the lore say, and to invent only what they leave open.
- **What goes back.** The record of the current room (with what the player changed by hand), the records of up to two rooms the player's last message names, sizes of the others in one line, and who is close together. About 360 tokens of rules plus the room.
- **Reading.** `ui/rooms-model.js` reads the blocks in the forms models write them (bold labels, bullets, no pipes, feet, several things on one line) and projects one record per room from the active transcript, so swipes, edits and deleted replies count as shown. A thing "brought by NAME" leaves with them, one "left by NAME" stays.
- **Walls** are named as someone sees them who comes in by the main door: near (that door's wall), far, left, right. `readSpot` in `ui/building-rooms.js` reads place phrases ("far left corner", "beside the bed", "on the desk"); `openAs` and `furnishAs` draw doors, windows and furniture there. One plan unit is half a meter and a person is one unit across.
- **Shapes** (`ui/building-shapes.js`): L, U, T, zigzag, cross, triangle, alcove, bay, round, cut corners. A shape takes pieces off the room's rectangle: at its corners, or for a U out of the middle of one side, which leaves that wall in two stretches (`wallSpans`). Nothing stands in what is cut away, and doors and windows keep to what is left. The story's word decides; an undescribed room is a rectangle unless its name or its building says otherwise (`shapeOf` in `ui/building-furnish.js`). Nothing aims for odd shapes.
- **Floors** (`ui/building-floors.js`): `floorsOn` gives a building the floors its rooms are on, those the story tells of (a location line, a staircase or a cellar door in a room's record, "two-story house"), and those between. Only castles, mansions, towers, hotels and townhouses are guessed taller, and an inn has its guest rooms upstairs once one is visited. A basement is never guessed.
- **Floor plans** (`ui/building-plans.js`): `planKind` picks what suits the building: straight, turn, branch, bend, wings, ring (around a courtyard) or hub (no hallway, the rooms open into the largest). A hallway's told shape comes first. The pick and each room's place depend on the building's name and the rooms such a floor usually has, not on what was visited, so a plan holds still while the story explores. `planFloor` returns boxes; the first hallway starts at (0, 0) so that the stairs of all floors line up. Parts of one hallway carry names of their own but no label (`isPart`).
- **The front door** (`frontDoor` in `ui/building-track.js`) goes where the story has it (a main door that leads to the street), else into the entrance hall, the taproom or the room everything opens into, else at the end of a hallway.
- **Secret rooms.** The rules tell the model to leave them out until the player finds them. One that was written down as undiscovered stays in the record for the model and off the plan (`asFound`). A found one, by its name or by a door noted as secret, is put behind the room it is entered from (`secretBeside`, `hideRooms`), on the wall the story says, with a dashed door and no windows. It takes no other room's place.
- **Pieces** (`ui/building-pieces.js`, art in `ui/building-art.js` and `ui/building-art-more.js`): anything the list does not know is a small prop with its name.
- **A room nobody described** gets a guess that is always the same for that room, with its own size, arrangement and extras, as a plain rectangle (`ui/building-furnish.js`).
- **Saved plans** (`ui/building-keep.js`): an unedited one follows the story. In an edited one, pieces, rooms, doors and removals made by hand (`own`, `gone`) stay, and only the story's own pieces are refreshed. Nothing is written until the player saves.
- **Walls and windows.** Left, right, far and near mean the same for people (`stepTo` in `ui/building-people.js`) as for furniture: seen from the main door, whichever way the room faces on the plan. A window goes where its wall looks outside (`openAs`); if another room lies behind all of it, it moves to the next outer wall.
- **A clear way** (`ui/building-ways.js`): nothing is placed where it would close the way from the door to a room's pieces.
- **Decoration** (`ui/building-decor.js`): pictures, plants and small things for a room that has few, by the kind of room.
- **Seats** (`ui/building-seats.js`) are drawn with a backrest; **arrows** (`ui/building-facing.js`) show which way people face, read from their position lines.
- **Pins** (`ui/building-pins.js`): the `Useful:` lines of the newest reply, at most four.
- **The building's body** (`ui/building-mass.js`): one outline with straight walls around all rooms, one roof, courtyards left open.
- **The ground outside** is on record as the room "Outside, <building>". `readGround` in `ui/building-grounds.js` reads a line's place (side, distance, beside or along something), `usualGrounds` lists what such a place usually has, and `layGrounds` in `ui/building-site.js` lays it out like a site plan: frame of 25 m, roads and boundaries, the way to the door, large pieces in line, paths to all of them (a route over a grid), small things, woods, planting. Nothing may lie on something else. Somebody else's house (`strange`) is placed by `atEdge`: a piece with `whole` is drawn cut off by the edge of the map. `ui/building-grounds-art.js` draws it. A yard told like a room, with walls and doors (`yardTold`), is laid before or behind the house and the usual ground around it; a record whose places are mostly sides and distances is all of the ground, even with a size. Places hundreds of meters off are left out (`farOff`), what is told farther out than the road in front lies across it, and a wall told along one side ends the plot there.
- **People close together** share one outline, (oo) or (ooo), from `joinClose` in `ui/building-people.js`.
- **A new chat** takes the records along: `buildingLayout.rooms`, and `buildingLayout.absorbed` for the replies they already hold.
- **The view** opens on the current room; This room / Whole building switches for the session.

## Experience

- Show the top-down plan only while the preview scene is inside a saved building. Outside, show a concise empty state and entry/saved-location actions without rendering a floor plan or creating records.
- Highlight the user's current room with a light orange floor and walls. Other rooms use neutral grey. Selection styling must not be mistaken for current occupancy.
- Draw rooms, doors (including a swing indication), windows and recognizable furniture. Use a simple plan with clear room labels, not a photorealistic image.
- Show people as colored circles with a name initial; an unidentified person uses a question mark. When two people share a first letter, both markers use two letters (first and second letter, then first and last, then a number). The user's marker has a gold ring. The user's own marker keeps its letter even when someone else shares it; the gold ring tells them apart. Put a matching color/letters/name legend beside the plan. Pointing at or focusing a name highlights its marker with a dashed light-blue ring; in edit mode, pointing at or focusing a marker also highlights its name. User, known and unknown are explicit kinds, not inferred from names.
- People never cover each other. New spots keep markers 1.3 grid units apart and 0.75 from the walls. A crowded room packs people down to 1.02 units apart (a marker is one unit, half a meter, wide) and, when needed, spaces everyone in it on an even grid; anyone moved is named. When even that is not enough the room is full: adding, dragging or moving someone into it, or shrinking it, is refused with a message naming who does not fit. When the user moves room they go to the nearest free spot to the room centre that is also clear of furniture; no one else moves, except people an older save left standing on top of each other, who are spread out and named. A new person starts at a free spot with the next unused color. When someone is saved, dragged or sent to a taken spot, they go to the nearest free one and the message says so. When a room, opening, furnishing or the building is changed and people no longer fit, they move to the nearest free spot and the save message names them. As a last safety net for older or in-chat data, the plan fans out any markers that would still be drawn on top of each other, with the user in the middle, past the walls if the room is too small.
- Each room's label shows how many people are in it. Selecting a room that is not the user's shows a **Move me here** button in the room details, and also on the plan when the room has clear space for it away from its label and the people in it. After moving, focus returns to that room on the plan. The plan that follows the story has no Move me here button.
- In edit mode people can be dragged to a new spot or into another room (dropping outside a room is refused with a message; dropping on someone says the spot was taken and uses the nearest free one), or moved with the arrow keys (0.5 units, or 0.1 with Shift). Dragging the user also changes the current room.
- In edit mode furniture can also be dragged to a new spot or into another room (it is kept inside the room; dropping outside a room is refused). Pointing at or focusing a furnishing shows two handles: the corner square resizes it and the round arrow turns it a quarter (its footprint turns with it, around its middle). Doors and windows slide along their own wall. Positions and sizes snap to half squares, or tenths with Shift held. On the keyboard, a focused furnishing moves with the arrow keys, resizes with Alt and the arrow keys and turns with R; a focused door or window slides with the arrow keys. A click without dragging still opens the editor, and the typed fields stay as a fallback.
- Zoom is a percentage of the plan panel's width: 100% fits the panel. The buttons zoom out to 65% and in to 150% in 15% steps; big buildings can zoom further in, in larger steps, until people are drawn at about 1.5 times their normal size. **Fit** picks the largest zoom up to 100% that shows the whole plan without scrolling, down to 20% for very tall plans. At a zoom limit, focus moves to the other zoom button instead of staying on a disabled one.
- Adding a room starts at the first free space (6 × 5, then smaller sizes down to 1 × 1). When the building is full, a message asks the user to make the building larger or a room smaller instead of opening a form that cannot be saved.
- All layout editors ask before closing with unsaved changes.
- Keep saved geometry stable across room changes, leaving and returning. Only explicit layout edits change room dimensions, openings and furniture.
- Provide manual editors for building size/name, rooms, doors/windows, furniture and people. Numeric positions and dimensions use the plan's local grid units; one unit is half a meter.
- Provide a location library and a dedicated JSON location export/import for continuing another chat. Location packs contain geometry, not current people or an instruction to enter a building. Conflicting imports preserve existing layouts by creating separate copies named "Name (copy)", "Name (copy 2)" and so on, and the import message says which name was used. Importing the same copy again is skipped. Importing must not overwrite unrelated workspace preferences.
- Room removal names who is in that room (they leave the scene) and, when it is the user's room, which room the user moves to.
- Mistakes are explained with the building, record and field, for example "Willow House, room 1 (Lounge): the left position (X) must be a number from 0 to 28." Saving errors use the error toast style.
- Keep the four previously requested feature switches. This addition has entry/exit controls, not another global toggle.

## Source modules and contract

- `extension/ui/building-model.js`: defaults, bounded validation with readable messages, stable records, scene normalization, people placement and portable location packs.
- `extension/ui/building-diagram.js` / `.css`: accessible, code-native SVG floor plan, furniture symbols and marker letters.
- `extension/ui/building-layout.js` / `.css`: page, location library, manual editors, file actions, dragging and highlighting.
- `extension/ui/main.js`, `extension/ui/workspace-state.js`, `extension/ui/index.html`: shell integration, persistence and styles.

The state keys are `buildingLayout.locations` (array) and `buildingLayout.scene` (object). `buildingLayout.rooms` and `buildingLayout.absorbed` hold what an earlier chat said of its rooms.

```js
// All IDs are safe strings and unique within their containing records.
location = {
  id, name, description, width, height, revision,
  rooms: [{ id, name, x, y, width, height }],
  openings: [{ id, roomId, type: 'door' | 'window', wall: 'north' | 'east' | 'south' | 'west', offset, width }],
  furniture: [{ id, roomId, type: 'sofa' | 'bed' | 'table' | 'chair' | 'cabinet' | 'desk' | 'counter' | 'plant' | 'stairs', name, x, y, width, height, rotation: 0 | 90 | 180 | 270 }]
};
scene = {
  mode: 'inside' | 'outside', locationId, roomId,
  occupants: [{ id, name, kind: 'user' | 'known' | 'unknown', color, roomId, x, y }]
};
```

Room positions are relative to the building. Furniture and people positions are relative to their room. A door or window on a wall that two rooms share is added once, to either room: a new opening that overlaps one on the other side of the shared wall is refused when it is saved. Older saves that already contain such an overlap still open and can still be edited. Opening offset is measured along its wall from left to right (north/south) or top to bottom (east/west). Furniture dimensions describe its bounding box; rotation changes the symbol inside that box. Each strictly valid saved building keeps at least one room; the final room can be resized or renamed. Rooms must fit the building and must not overlap. Furniture, openings and occupants must fit their room/wall. Empty saved-location arrays are intentional and must not restore samples.

The current room and the single user marker stay aligned. On exit, scene becomes outside with no active room or occupants, while saved geometry remains intact. Entering a saved building reuses geometry and establishes a new local user marker. Changing room moves the user marker without changing the floor plan, and no one else moves. Deleting a room removes its openings, furniture and the people in it; if it was the user's room, the user moves to the nearest free spot to the middle of the first remaining room, clear of furniture. No stale pointers remain.

Model exports for the UI and shell:

```js
buildingDefaults
FURNITURE_TYPES // [{ id, label }]
BUILDING_LIMITS
normalizeBuildingLocations(value, { strict = false } = {})
normalizeBuildingScene(value, locations, { strict = false } = {})
getBuildingLocations(state)
getBuildingScene(state)
getActiveBuilding(state)
createBuildingLocation(name, id = '')
makeLocationPack(locations)
readLocationPack(payload)
mergeLocationPack(existing, incoming) // { locations, added, skipped, renamed: [{ from, to }] }
openingConflicts(location) // [{ key, message }] for openings that overlap across a shared wall
checkNewOpeningConflicts(before, after) // throws only for conflicts that `after` adds
PERSON_SPACING     // 1.3 grid units, for new spots
MIN_PERSON_SPACING // 1.02 grid units, the closest a crowded room packs people
findFreeSpot(location, roomId, target, others = [], { avoidFurniture = true } = {}) // { x, y }, or null when the room is full
settleOccupants(location, scene, movers = {}) // { scene, moved, unplaced }: movers are { [id]: { avoidFurniture } }
placeFurniture(location, id, roomId, x, y) // new location; kept inside the room, refused when too big for it
resizeFurniture(location, id, width, height) // new location; from the top-left corner, kept inside the room
turnFurniture(location, id) // new location; a quarter turn clockwise, footprint swapped around its middle
slideOpening(location, id, offset) // new location; kept on its own wall
```

`settleOccupants` keeps everyone who already stands clear of others and the walls where they are, places `movers` last at the nearest free spot to where they were sent (re-spacing the room on an even grid if needed), and returns the other people it had to move plus anyone it could not place because their room is full. The page refuses a change that would leave someone new without a spot; people an older save already crowded do not block unrelated edits.

Limits are 24 locations, 40 rooms per location, 160 openings, 480 furniture items, 60 scene occupants and 240 × 240 grid units. Names are limited to 80 characters; descriptions to 800. The location-file chooser accepts up to 8 MB, while the model limits normalized location data to 2 million characters. These bounds allow pretty JSON and UTF-8 text without accepting unbounded geometry.

`readLocationPack` returns strictly validated locations. Pack format is `radiance-building-layouts`, schemaVersion `1`. Geometry is preserved; ID collisions with different geometry receive new location IDs, and name clashes receive a "(copy)" name. Export/import is idempotent for identical records, including copies that were already imported.

Renderer API:

```js
renderBuildingDiagram(location, scene, {
  selectedRoomId = '', editing = false, zoom = 1, idPrefix = 'building-plan', moveHere = true
} = {})
zoomLimit(location) // the largest zoom for this building: 1.5, or more for big buildings
```

markerLabels(people) // Map of id -> marker letters, shared by the plan and the legend
markerInk(color)     // readable text color for a marker
```

Interactive SVG controls use separate `role="button" tabindex="0"` groups with `data-action="layout:room-select"`, `layout:room-current` (the Move me here button), `layout:furniture-edit`, `layout:opening-edit`, or `layout:person-edit`. Include `data-location-id`, `data-room-id` where relevant and `data-id` for the record. People markers always carry `data-person-id`; in edit mode they also carry `data-draggable="true"`. In edit mode furnishings and openings carry `data-draggable="true"` too (openings also `data-wall`), and each furnishing is followed by a sibling `.bd-handles` group with a `data-drag="resize"` handle and a `layout:furniture-rotate` handle; handles are pointer-only and never nested in the furnishing's button. The SVG carries `data-unit`, `data-offset-x` and `data-offset-y` so the page can turn a pointer position into grid units. Non-room edit controls are only interactive in edit mode. Do not nest buttons.

Page exports: `renderBuildingLayout(state)`, `handleBuildingAction(name, el, api)`, `handleBuildingKeydown(event, api)`, `invalidateBuildingTransientState()`, `installBuildingInteractions(api)`. The shell calls `installBuildingInteractions` once; it adds the document-level drag and highlight listeners. The shell API is `{ state, render, changed, toast, modal, closeModal, navigate }`. Forms and asynchronous imports must reject stale context after reset or workspace import. Invalidation is called by the shell after either operation.

## Where people stand from reply to reply

`placePeople` (`ui/building-people.js`) reads the newest position line of each person. A line that moves nobody ("propped against the pillows", "stroking her hair") keeps them on the furniture their earlier positions put them on: `earlierPositions` (`ui/world-panels.js`) hands over the newest four since the story came to this place, as `was`. A line that says they got up, went or stand somewhere wins over them. On a bed, sofa or bench for two, the player has the first side and the other person the second.

When the place changes, only the people the reply speaks of come along (`endTurn` in `ui/world-model.js`), or the ones the story spoke of last when it says "the others" or a number that is more than the people it names.
