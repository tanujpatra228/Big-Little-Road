# Maps

Roadmap Step 9a. The game had one place, the backyard, and a lot of code assumed it: where cars start, where the radio base is, where the terrace and the rock field are. A **map** is the data that says what a place is, so a second place can exist without the first one's parts being in the way. This is the groundwork for the race tracks (`PLAN.md` section 0c).

## What there is

| Map | Size | Terrain points | What |
|---|---|---|---|
| **The Backyard** (default) | 160 m | 257 (0.6 m cells) | exactly what it was: patio, terrace, rock field, mud bog, pond, missions, radio |
| **Proving Ground** | 450 m | 513 (0.9 m cells) | a big open field: a paved apron where you start, a sand patch, a mud patch, gentle hills, a fence. No missions, no radio, no mud trap. The ground race tracks will be built on |

Every map has scenery on it: trees, toys, buildings, a lander on the Moon. See [scenery.md](scenery.md).

## How you use it

- The co-op panel (Tab) has a **Map** picker.
- **Alone**, picking a map reloads the game into it (`?map=field` in the address does the same).
- **In a room**, picking a map changes it for everyone: they all get "Loading ..." and reload into the new map, and rejoin the same room (same code, same seat).
- The room owns the map. Someone who opens an invite link on the wrong map ends up on the room's map. If you start a new room while on the Proving Ground, the room becomes a Proving Ground room.
- You cannot change the map while a mission is running.
- A new map starts clean: no mission, the radio rule off, a full toolbox, the plank back where it starts.
- Missions and the radio rule are refused on a map that has none (the panel hides them).

## How it is built

- `shared/maps.ts`: `MapDef` (id, name, size, terrain points, seed, spawn, and `features`: terrace, boulders, missions, radio, mudTrap), the registry, `parseMapId` (an unknown id means the default), and a few helpers.
- `shared/terrain.ts`: `generateTerrain(seed, map?)`. With no map it is the backyard, byte for byte as before (a test compares them). The field has its own generator. Both use one shared height and surface sampler.
- Big maps keep grass to a **region** (`terrain.grassRegion`, a circle round the start), so a 450 m map does not plant a million tufts.
- The network position limit went from 100 m to **300 m** either way (a big map needs it). The room's toolbox bound follows the map's size.
- The room keeps the map, persists it with the rest (so a room that slept wakes on the same ground), tells every new joiner in the welcome, and handles a `map` message: refused for an unknown map or during a mission, otherwise broadcast to all.
- The client builds its world from the map: the terrain (and its bake and physics collider), the camera's far plane (a big map needs a longer view), the terrace (only where there is one), the boulders, the mud trap (off where there is no bog), and where cars spawn.

## Cost and budget

A map change is one rare message (1/20 of a free-plan request) and one storage write. After it every client reloads, which is a page load and a rejoin (a handful of messages). Nothing runs on a timer.

The Proving Ground is a bigger world: 263,000 terrain points (a coarser LOD is worth doing before tracks add to it). The terrain bake covers 450 m at 22 cm a pixel, so fine lane lines will be ribbons, not terrain colour (see the plan).

## Tested

- `tests/maps.test.ts` (15): definitions are valid, the backyard is unchanged by the maps system (identical heights and surfaces with or without a map), the field has its size and detail, is deterministic and builds in under 2.5 s, the spawn is a flat paved apron, it has grass, sand and mud and no water, the edge rises into a fence, grass and flowers stay inside their region, and in **real physics** a Scout settles at the spawn, drives a long way to its top speed and the fence holds it in.
- Room (8) and protocol (2): the welcome carries the map; the host changes it (since the Lobby, U5) and everyone is told who; unknown map refused to the sender only; refused during a mission; a new place starts clean; missions and the radio rule refused where there are none; the toolbox reaches a big map but not past it; a hibernation keeps the map and a bad saved map falls back to the backyard; positions out to 300 m are accepted.
- Real worker (CI): the map is in the welcome, an unknown map is refused, a guest cannot change it and the host can, a mission is refused on the field, a position 200 m out is accepted, a room that slept wakes on the field, and it can be changed back.
- Pose wire format (1): a pose 150 to 250 m out survives quantize and dequantize. A bug here clamped every remote car to 100 m on the field; the browser run below caught it.
- Browsers (two separate ones): a map change keeps the room code and moves both players, the panel hides missions and the radio tick on the field, and a car driven 150 m out is drawn in the right place on the other screen.

## Finding a teammate

On a 450 m field a friend a few hundred metres away is a few pixels. `ui/team-markers.ts` puts a pill with the name and distance over a car more than 30 m away, and at the screen edge, with an arrow, when it is off to the side, behind you or out of view. Close cars get no marker (their own name tag does it).

## Not done

- Only two maps. The race tracks (Speedway, Dirt Circuit, Rally Cross) are 9c to 9e.
- The plank still exists on every map (it is a prop at a fixed spot); a race map will drop it.
- No terrain LOD, no streaming. The 513-point field is about 524,000 triangles of terrain.
- The Proving Ground has no minimap or landmarks; it is plain on purpose.
