# Crater Run

The first race on the Moon: three laps of a 1.55 km course on packed regolith, driven in the lunar rovers. Pick "Crater Run" in the map panel (`?map=crater-run`) and start a race in a room like on any other track.

## The course

`CRATER_RUN` in `src/shared/tracks.ts`, 16 m wide, eight rounded corners of 55 to 80 m radius. The bends are wide on purpose: rovers turn wide and stop slowly. It has three features, all shaped in the ground:

| Where | What |
|---|---|
| 100 m | A low table jump (0.55 m). A rover flies about 40 to 50 m. |
| 955 m | A crater the road runs through: a smooth bowl 1.3 m deep and 100 m long (the new `dip` feature). No water, no mud. |
| 1130 m | A second low jump (0.55 m). |

There is a pit box after the line (stopping in it fills the nitro tank, as on the other tracks), white edge lines, kerbs on the corners and a chequered start line. The road is flat at one level, like the other tracks.

## Why the jumps are so low

At 1.62 m/s squared a jump flies six times as long as on Earth. The first version had a 1.2 m jump and a 2.2 m crater, and the Sprint Rover flew 110 m, landed in a corner and left the road, with air times of 5 to 6 s in the lap simulator. The crater's far lip launched cars as much as the jumps did. The fix was lower ramps, a longer and shallower crater, and keeping all three on the long straights. The track test checks that every feature sits on a straight.

## The ground

`generateMoon` takes the map's track: the ground eases down to the road, the track's craters and jumps are shaped into it, and the road is the Regolith surface. The map's random craters keep off the road (`moonCraters` skips any crater the road would touch), while the plain Moon keeps its landing pad clear instead. Crater rims are still rock, never on the road.

## Par laps (rovers, plain driver, from a standing start)

| Rover | Par |
|---|---|
| Lunar Buggy (Scout) | 70.3 s |
| Comms Rover (Relay) | 76.7 s |
| Cargo Rover (Hauler) | 112.6 s |
| Sprint Rover (F1) | 47.7 s |

Measured by the lap simulator with the rover specs (`SimTrack.fleet`; `craterTrack` in `tests/lap-tracks.ts`), checked to within 2% by `tests/lap-sim.test.ts`. The mixed race class factor comes from these pars, so a Sprint Rover and a Lunar Buggy are scored against their own class pace.

Honest note: the Sprint Rover laps 32% quicker than the Buggy here, against 15% on the Earth Speedway. In low gravity the rover's power matters more and the grip assist covers its cornering. If a mixed race feels lopsided, the class factors correct the score but not the race itself.

## What was not done

- The simulator's boost and drift policies were not measured on the Moon. Only the plain lap sets the pars.
- Line-of-sight radio and lunar missions (L5) are still not built.

## Tests

`tests/crater-run.test.ts` (map, track fits the map, features on straights, flat regolith road, crater and jump heights, no random crater on the road, determinism, race def, grid on the road, par order) and the four rover pars in `tests/lap-sim.test.ts`.
