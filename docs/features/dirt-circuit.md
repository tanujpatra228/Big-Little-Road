# The Dirt Circuit

Roadmap Step 9d. The off-road track: 1.56 km of packed dirt with a mud pit, two jumps, a ford and a boost-only gap jump. It is the second built track (the Speedway is `speedway.md`) and uses the same race runtime, lap simulator and map system.

## How you use it

Tab, set **Map** to **Dirt Circuit**, be in a room, press **Same car** or **Mixed cars** under Races. 3 laps, R puts you back on the last gate (+5 s). Without a race it is a place to drive and jump.

## The lap (distances from the start line)

| At | What |
|---|---|
| 60 m | **Mud pit**, 26 m long and wide enough that the grass beside it is no way round. Slows everything. |
| 150 m | **Kicker**: an 8 m ramp 1.1 m high, a 4 m top, a 10 m landing slope. |
| 400 m | **Ford**: 22 m of water on the road, the slowest ground there is. |
| 915 m | **Gap jump**: see below. |
| 1290 m | **Table jump**: a 12 m ramp 1.7 m high, an 8 m top, a 14 m landing slope. |

Road width 12 m, no corner tighter than R30, 31 gates about 50 m apart. The ground is shaped in the heightfield, so no new collider type: ramps and pits are bumps and dips.

## The boost-only gap jump

A ramp 5 m wide in the middle of a ford, then a 38 m pit, then a bank back up to the road. A Scout at boost speed (about 32 m/s at the lip) clears it. A Scout without a boost, a Relay (even boosted) and a Hauler drop into the water; the F1 is fast enough (38 m/s at the lip) to clear it without a boost: it is not a trap, they drive out up the bank and carry on (a test checks the Hauler gets out), and the rest of the road is the ford, the slow way round. Tested at 22, 30, 38 and 46 m before the speed increase and at 26, 34, 42 and 50 m after it: the gap was widened from 26 m to 38 m so that, again, only a boosted Scout clears it (plus the F1).

## Two physics fixes this needed

1. **Flying over water used to slow the car to a crawl.** An airborne wheel took the surface drag of whatever was under the car, so a car crossing a pond lost about half its speed every 0.5 s. No jump over water or mud could ever have worked. A wheel in the air is now slowed by at most 0.15 a second (the drag of grass), whatever is under it: grass, paving, dirt and rock are unchanged, sand, mud, gravel and water no longer eat a jump. (A first version removed airborne drag altogether and broke a design rule: with it a Relay could hop a 1.1 m boulder at some timings. The cap keeps boulders walls.) All existing tests pass.
2. **The fence's hedge was painted as tarmac on the Speedway.** The hedge used terrain weight slot 7, which is Tarmac's number, so the fence ring on the Speedway was drawn as road. The hedge now has an explicit flag. (Found while adding Dirt as the ninth surface.)

## New surface: Dirt

Grip 0.9, drag 0.1, traction 0.97 (between grass and gravel); it can hold a drift. Its own shader channel (the terrain weights are now a vec2 for Tarmac and Dirt), brown with ruts and stones, dust and tyre marks, a crunchy sound.

## Numbers (lap simulator, standing lap, plain scripted driver)

| | Scout | Relay | Hauler |
|---|---|---|---|
| Lap | 82.9 s | 91.9 s | 140.5 s |

These are the race's par times. Boost on the four long straights is worth 5.8% (Scout), 4.1% (Relay), 2.4% (Hauler).

**What did not come true:** the plan said the Hauler would come into its own in the mud and water. In the simulator it does not: it is 1.7 times slower than the Scout on this circuit, as on the others. The class-adjusted scoring in mixed races is what makes it fair, not a mud advantage. That is measured for one scripted driver on one set of features, not for people.

## Tested

- `tests/dirt.test.ts` (22): the profiles (zero outside, the ramp never dips, a straight slope, mud above the waterline and the ford below it, the gap's lane and ford), the layout (length, features in order, each on a straight, 100 m run-up to the gap), the ground (dirt on the road, mud and water in the pits including 9 m to the side, the jump's height, the gap, gates), **every car lands both jumps on its wheels at 0.6, 1.0 and 1.3 times top speed** (tilt under 45 degrees, level again within 20), and the gap: a boosted Scout flies it, an unboosted Scout and a boosted Hauler fall in, and a car that falls in drives out.
- `tests/lap-sim.test.ts`: the Dirt pars within 2%.
- Browser: the map loads, the dirt, the mud pit and the kicker are as described, the picker lists it.

## Not done

- No rock section (the plan had one): the boulders belong to the backyard's rock field and are not on this map.
- No painted jump markers (chevrons) and no barriers.
- The 4-person race on this track was not run in browsers; the race runtime was, on the other two.
- Tarmac and dirt tyre sounds are first guesses.
