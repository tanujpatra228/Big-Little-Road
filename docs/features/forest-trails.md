# Forest Trails

A new map and race: a narrow dirt trail winding through dense woods. Pick it in the map list (solo or in a room); it has a three-lap race like the other built-in courses.

## The trail

- **1.72 km loop, 9 m wide** (the other courses are 12 to 14 m), on packed dirt, 12 bends with radii of 30 to 40 m, one after another. It starts on a straight with the start line at (-110, -205).
- **Four features:** a creek ford at 190 m, a mud clearing at 430 m, a log jump (1.1 m) at 640 m, and a second ford at 930 m. Fords and mud work like the Dirt Circuit's.
- **Hillier ground:** the land beside the trail rolls about 1.8 times as high as the other maps, and the hills come within 16 m of the trail (30 m elsewhere). The trail itself is flat, so nothing on it launches a car by accident.

## The woods

- About 110 groves of pine, oak and birch plus 160 bushes, so 250 or more trees. Trees stand at least 3 m off the trail edge (a field's stay 7 m back), and there is no grandstand, tent or floodlight.
- A darker, mossier forest floor (`Terrain.forest`, set by the map's `forest` flag) so the woods do not look like a lawn.
- Scenery colliders are the same as everywhere: what you see is what you hit.

## The race

Three laps, 11 m gates every 50 m, par times measured by the lap simulator (plain policy, 2 percent window, in `tests/lap-sim.test.ts`):

| Car | Par lap | Notes |
|---|---|---|
| Scout | 74.7 s | the best line through the bends |
| F1 | 80.2 s | its top speed buys little here, the bends hold it to a low cornering pace |
| Relay | 82.5 s | |
| Hauler | 122.3 s | |

The trail is twisty and narrow, so the F1 barely beats the Relay, unlike on the Speedway.

## Files

`FOREST_TRAILS` in `shared/tracks.ts`; `FOREST_MAP` in `shared/maps.ts`; the race in `shared/races.ts`; the woods in `shared/scenery.ts` (`field`, forest branch); hills in `shared/terrain.ts` (`generateTrackMap`); the floor colour in `client/render/terrain-mesh.ts`.
