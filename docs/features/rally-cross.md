# Rally Cross

Roadmap Step 9e. The mixed track: it starts and finishes on tarmac and goes off-road in the middle. It is built from the Speedway's and the Dirt Circuit's parts (`speedway.md`, `dirt-circuit.md`): the track data, the paint, the pit box, the jumps, the mud pit and the ford.

## How you use it

Tab, set **Map** to **Rally Cross**, be in a room, then **Same car** or **Mixed cars** under Races. 3 laps. R puts you back on the last gate (+5 s). Nothing in a mixed race stops you changing car (key 1, 2, 3 or 0) when the cooldown allows.

## The lap (1.67 km, metres from the start line)

| From | To | What |
|---|---|---|
| 0 | 380 | **Tarmac**: the start straight with the pit box (a yellow rectangle on the grass, 70 m after the line) and the first corner. Edge lines and kerbs. |
| 380 | 1130 | **Dirt**: the whole right-hand side and the far corners. |
| 420 | 446 | a **mud pit** |
| 520 | 552 | a **table jump** (1.4 m) |
| 620 | 642 | a **ford** (water on the road) |
| 790 | 812 | a **kicker** (1.1 m) |
| 1130 | 1670 | **Tarmac** again: the run home, with paint. |

Road width 13 m, no corner tighter than R30, 5 straights of 100 m or more, 80 m between separate stretches. The surface changes at two seams (380 and 1130), across the road. The paint stops where the tarmac does.

## Why it is a different race

- **The F1** is by far the quickest car overall (65.0 s against the Scout's 80.8 s), and its slicks give some of that back off the paving. The Hauler is slowest at 145.6 s: the simulator does not show it gaining anything in the mud or the ford (the same finding as on the Dirt Circuit).
- The ground changes: a drift that works on tarmac swings differently on dirt, and the F1's slicks lose grip off the paving.
- The pit box refills the nitro tank where the grip is best.

## Numbers (lap simulator, standing lap, plain scripted driver)

| | Scout | Relay | Hauler | F1 |
|---|---|---|---|---|
| Lap | 80.8 s | 92.1 s | 145.6 s | **65.0 s** |
| Drifting its corners | 80.8 s | 92.6 s | 145.5 s | **59.2 s** (8.9% faster) |
| Drifting and boosting | 76.8 s | 90.7 s | 142.3 s | **57.6 s** (11.4%) |

These are the race's par times. As on the Speedway, only the F1 gets faster by drifting: its corners are too fast to grip without losing speed. The others gain about nothing from drifting on this track.

## What changed to make it

- `TrackDef.surfaces`: stretches (metres from the line) made of something other than the track's default surface, and `roadSurfaceAt(def, s)`. The terrain generator and the paint both use it.
- The paint (`render/track-decor.ts`) draws edge lines and kerbs point by point, only where `roadSurfaceAt` says tarmac.
- `RALLY_CROSS` (track), `RALLY_MAP`, `RALLY_RACE` (race), `rallyTrack` in the simulator.

## Tested

- `tests/rally.test.ts` (13): `roadSurfaceAt`, the layout (length, tarmac then dirt then tarmac, features in the dirt and clear of the seams and of each other, stretches 60 m apart, fits the map), the ground (tarmac and dirt where they should be, the two seams, the pit and ford and jump in the dirt, the tarmac flat, builds in under 3 s), the race (gates about 50 m apart, the grid and the spawn on tarmac, the pit box on the paved start straight).
- `tests/lap-sim.test.ts`: the four par laps within 2%, and the class order.
- Browser: the map loads, the tarmac with kerbs ends and the dirt begins at the seam, the mud pit is there, the picker lists it.

## Not done

- The seam is straight across the road. A real rally stage would blend it and leave a rut.
- No gap jump on this one (it is on the Dirt Circuit).
- The four-car race on this track was not run in browsers; the race runtime was, on the others.
