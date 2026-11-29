# The Speedway

Roadmap Step 9c. The first built race track: a paved circuit of 1.56 km on its own map. It uses everything the earlier steps made (the race runtime in `races.md`, the lap simulator in `lap-simulator.md`, the maps system in `maps.md`).

## How you use it

- Open the panel (Tab), set **Map** to **Speedway**, be in a room (a room of one is fine), and press **Same car** or **Mixed cars** under Races. It is a 3 lap race, the same flow as the Proving Loop.
- Without a race it is just a place to drive: you spawn on the start straight facing along the road.
- **Pit box:** a yellow rectangle on the grass on the inside of the loop, just after the start line. In a race, stop in it for 2 seconds and your nitro tank is full again. Free, but the seconds you stand there are not spent driving. The next stop counts 8 seconds after the last one.
- **Kerbs** are red and white blocks on the corners, edge lines are white, the start line is chequered. All of it is paint: nothing you can crash into. There are no barriers yet, so a car can drive off the road onto the grass (slower, and the gates 13 m either side of the centreline keep you honest).

## The layout

- Generated from five corner vertices and a radius for each (`shared/tracks.ts`, `SPEEDWAY`). Everything else comes from that: the centreline, its curvature, the straights and corners, the ground, the paint, the gates, the pit box. Nothing is stored twice.
- **1556 m** a lap. **Five straights of 150 m or more**, each long enough for a full Scout boost (a test counts them). A tight corner in the top right (R30), a long start sweeper (R60), a dogleg on the way back. Road width 14 m. No corner tighter than a 28 m radius (tested).
- The road is flat (a set level, with a gently rolling grass verge blended away from it), so nothing in it can launch a car.
- **Tarmac** is a new surface: a little more grip than the patio's pavers (1.2 against 1.1), tyre marks and tyre smoke like paving. It has its own channel in the terrain shader (the eight the terrain already had were full, the last one is the hedge).
- 31 gates, about 50 m apart, 13 m radius, from the start line.
- The map is 560 m with a fence round it.

## Numbers (from the lap simulator, standing lap, plain scripted driver)

| | Scout | Relay | Hauler |
|---|---|---|---|
| Lap | 69.2 s | 81.2 s | 132.2 s |
| With boost on the five straights | 65.8 s (4.9%) | 78.1 s (3.9%) | 129.6 s (2.0%) |

These are the race's par times (`RaceDef.lapPar`), so a mixed race scores the Relay at 0.85 and the Hauler at 0.52 of the Scout's time. A test re-runs each lap and requires it to match within 2%, and requires boost to be worth 3 to 8% of a Scout lap.

## The drift decision (option 1), and what the simulator said about it

The owner chose to keep drift as style plus a nitro source, with 4 to 5 boost straights so the tank is the limit. The simulator does **not** confirm that drift-fed boost pays: over three laps, boost alone saves 5.0%, and boost plus drifting 4.7% to 5.3% even with five times the drift charge, because the plain tank and its refill already cover most of what a straight can use, and a scripted drift costs about as much time as it earns. So drifting here is a style and a reward for good lines, not a measurable shortcut. If you want it to be worth lap time, option 2 (less tyre grip) is the lever, and it changes every car's feel.

## Tested

- `tests/tracks.test.ts` (21): the layout (length, five straights, corner radius floor, clearance between stretches, fits the map, starts on a straight at the line), the track field (on and off the road, which side, far away), the ground (tarmac on the road, grass off it, flat road, builds in under 3 s, deterministic, fence), the race (31 gates about 50 m apart, all on tarmac, the grid on the road behind the line facing along it, the spawn), the pit box (on the inside verge just after the line).
- `tests/pit.test.ts` (7): the box geometry and the stop clock (the time, driving through, moving restarts it, leaving restarts it, the cooldown, a slow frame rate).
- `tests/lap-sim.test.ts`: the Speedway pars and the boost value.
- Browsers (two separate ones, real worker): the panel shows the map picker before a room is joined (it did not, a bug from the maps step), the Speedway loads with tarmac, edge lines, red and white kerbs and a chequered line; a race started on it grids both cars on tarmac behind the line, the other browser sees them, gates register in order (the other screen saw gate 7), and parking in the pit box with a nearly empty tank refilled it to full after 2 s of game time (the headless renderer runs about 1 frame a second, so that took about 10 s real time). The kerbs, gates and board were checked in screenshots.

## Not done

- No barriers or tyre walls, and no pit lane (only a pit box).
- No Dirt Circuit yet (9d), no Rally Cross (9e).
- Tarmac does not get its own sound beyond a slightly lower roar.
- The lap times are for a scripted driver, not a person.
