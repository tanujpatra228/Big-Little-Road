# The lap simulator

Roadmap Step 9c-0. A scripted driver on the **real car physics** (the same Rapier raycast vehicle the game uses), so questions about tracks, boost and drift get numbers instead of opinions. It lives in `tests/lap-sim.ts` (the harness), `tests/lap-tracks.ts` (two test courses) and `tests/lap-sim.test.ts` (12 tests, about 15 s). A slow report prints the tables below: `LAPSIM=1 npx vitest run tests/lap-report.test.ts --reporter=verbose`.

## How it works

- **Paths**: `closedPath` (a smooth loop through waypoints, resampled every 2 m, with curvature at each point) and `lineArcLine` (a straight, an arc and a straight, for corner experiments). `straightZones` finds the straights long enough for a boost, `cornerZones` the corners.
- **The driver**: pure pursuit steering plus a speed profile. The profile limits each point to what the planned cornering grip `aLat` allows, and brakes early enough for the next corner. It drives from a standing start and the lap is timed.
- **Policies**: `plain` (no boost, no drift), `boost` (nitro held on the boost straights), `drift` (handbrake kicked in the marked corners), `skilled` (both).
- **`bestLap`** searches the bravest `aLat` that still stays inside the corridor and finishes, so each car's lap is its own best plain lap, not one fixed script.
- Deterministic: the same lap twice gives the same time (tested).

## What it measured

**Plain standing lap, best cornering plan, on the real physics.**

| Course | Length | Scout | Relay | Hauler |
|---|---|---|---|---|
| Reference stadium (paved, flat, two 300 m straights, two R60 ends) | 982 m | 47.0 s (20.9 m/s) | 52.9 s (18.6 m/s) | 83.4 s (11.8 m/s) |
| Proving Loop (the field: grass, sand corner, mud rim) | 1022 m | 63.2 s | 70.5 s | 104.3 s |

- **Class factors are now measured**, not guessed. A mixed race scores time times `lapPar.scout / lapPar[class]` for the course (`RaceDef.lapPar`). On the Proving Loop that is Scout 1.00, Relay 0.90, Hauler 0.61 (the old placeholders were 1, 0.85, 0.6). A test re-runs each class's lap and requires it to match the recorded par within 2%.
- **Lap length for a 90 s lap.** The plan said about 1.2 km. The numbers say a paved lap at 90 s is about **1.9 km for the Scout, 1.65 km for the Relay and 1.05 km for the Hauler**. A 1.5 km track gives about 72 s, 81 s and 127 s. The Speedway should be 1.5 to 1.7 km; the Hauler laps will be long on any track, which is why mixed races are scored against class par.
- **What boost buys** (boost on every straight at least as long as the plan's minimum: 150 m Scout, 120 m Relay, 70 m Hauler): the stadium's two straights give the Scout **6.0%** of the lap, the Relay 4.9%, the Hauler 2.6%. The Proving Loop has one long straight: 2.3%, 2.2%, 1.7%. A boost on a 600 m straight saves a Scout more than half a second and uses a whole tank (tested).

## The drift finding (it changes the plan)

The plan assumed a drifted corner should be faster than a gripped one and said to tune the drift's speed loss if it was not. The numbers:

- **The cars grip far more than the plan assumed.** The braver-driver search is still finding faster laps at 16 m/s squared (1.6 g) and the tight corners take 26 to 30 (about 3 g). A gripped corner is a very fast corner.
- **A scripted drift is never faster than gripping it.** Over corner radii 12 to 60 m, 90 and 180 degrees, the Scout's drift is 4 to 8% slower at R20 to R30 and level (0 to 0.4% slower) at R40 and wider; at R12 to R16 it cannot stay in the corridor at all. The Relay is the same, a little closer. The Hauler hardly drifts (its slide cap is tight): level with gripping, and it does not slide.
- Changing the drift's drag relief, rear grip and slip cap changed lap times by under 0.01 s on the stadium (the stadium corners are wide enough that the slide is shallow). So tuning those numbers is not the lever.
- **What it means:** with this much grip, a drift is **a style and a nitro source, not a faster line.** Its time value has to come through the tank: a drift charges 10% a second (Scout), so about 13 s of drifting a lap refills well over a tank. That only pays if the track has more boost straights than the plain tank can feed (the plan said 4 to 5, and the stadium has 2, which a single tank covers).
- **Not resolved:** whether a track with four or five boost straights makes drift-fed boost worth a few percent. A first four-straight test circuit was built wrong (the cars ran 28 m off the line, so the plain and boost laps did not finish) and was discarded. That experiment is the first job of the Speedway step.
- **Options for the Speedway step** (decision needed from the owner, see PLAN.md): (1) keep drift as style plus a nitro source and give tracks 4 to 5 boost straights so the charge matters; (2) lower the tyres' cornering grip so fast corners need a slide, which changes how every car feels and every mission; (3) make drifting add a small speed bonus out of the corner. The recommendation is 1, then judge by playing it.

## Tested

`tests/lap-sim.test.ts` (12): the stadium is a closed loop of about 980 m with two straights and two ends, curvature matches the radius, the arc builder turns the right way, the straight finder keeps clear of corners, the speed profile brakes early enough, a Scout finishes a corner upright inside the corridor, the lap is deterministic, the classes rank Scout, Relay, Hauler, boost saves half a second on a long straight and uses a tank, and each class's Proving Loop lap matches its recorded par.

## Not done

- A drift driver that is skilled: the scripted one kicks the tail out and follows the path, and it runs wide (3 to 9 m). A better driver might find a small gain; the measurements here are for a competent but not expert one.
- Surfaces other than paving and the Proving Loop's grass, sand and mud.
- Jumps (the Dirt Circuit step will need them).
- Lap times of the built tracks: there are none yet.
