# Open tracks and the sprint race (editor step E2)

Step E2 of the track editor (PLAN.md section 0f). A road no longer has to be a loop, and a race no longer has to be laps. Nothing in the shipped game uses it yet: the five built-in tracks are loops and the editor (E3) is not built. This step makes the machinery ready, with tests that drive a drawn open road through every system.

## Roads from points

- `TrackPath.closed` is now a flag (`boolean`, it was always `true`). An open path has a first and a last point and no stretch between them; its length is the distance along it.
- `TrackDef.drawn` holds a road from the pen (`{ points, closed }`, from `compileStroke` in track-draw.ts). When it is set, those points are the road: distance 0 is where the pen went down, and `vertices` and `start` are ignored.
- `pathFromPoints(points, closed, spacing)` resamples any point list into a path with heading and curvature. `trackPath` and `startPath` use it for a drawn track.
- `straights()` and `corners()` do not wrap round the seam on an open road.
- `registerTrack(def)` and `unregisterTrack(id)` add a track while the game runs (a track someone drew). `trackById` finds built-in tracks first and cannot be shadowed: registering a built-in id throws. The terrain generators look tracks up through `trackById`, so a registered open track gets its road, craters and jumps, on Earth maps and on the Moon.

## The sprint race

`RaceDef.kind` is `'circuit'` (the default) or `'sprint'`. In a sprint:

- Gate 0 is the start line and the last gate is the finish, a different place. Racers start due at gate 1, take the gates in order, and finish on the last one. It is one run whatever `laps` says (the runtime treats a sprint as one lap).
- Gate 0 is never taken. Everything else works as in a circuit: gates out of order refused, the speed check between gates, resets (5 s, back to the last gate, the start before any), class and mixed scoring, standings by how far along the road a racer is, results when everyone has finished.
- `gatesAlong` puts one more gate on an open road (the finish at its last point). `lapLength` leaves out the stretch from the finish back to the start. A car reset on the last gate faces back along the road it came by.

## On screen

- Gates: the finish gate carries the chequered banner like the start, and there is a chequered line across the road at the finish. The gate after the finish is not lit (there is none).
- Road paint: the edge lines and kerbs stop at the ends of an open road instead of joining the finish back to the start (a test builds the paint and checks that no stripe is longer than a few metres), and there is a chequered finish line.
- Race panel and toasts: a sprint shows its name instead of "Lap 1 / 3", "racing" instead of "L1" in the standings, no "Lap 1 of 1" toast, and "one run to the finish" in the start message.

## What is not done

- No par times for an open road: the lap simulator assumes a loop (E5 computes pars for drawn tracks).
- The race list is still static (`raceById`), and the room only knows built-in races. Races on a drawn track need E4.
- A pit box on an open road is placed on the right of the road, as on a loop; the editor will not offer one at first.

## Tests

`tests/open-track.test.ts` (22): paths from points open and closed, the start at the pen-down point, the track field at the ends, the registry, terrain under an open road on the field and on the Moon (flat, the right surface, not road past the ends), gates along an open road, the sprint race (one run, finish on the last gate, gate 0 refused, order, standings, resets, length, grid and reset poses) and the paint (no stripe joining the ends, a finish line). The stripe test was checked by breaking the fix and watching it fail.
