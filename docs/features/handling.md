# Tighter turns and the NFS-style drift

Owner request: "make the turns tighter", and "for drifting the turns should be tighter and take reference from NFS for the drift".

## Tighter turns

The cars were limited at speed by two things: the steering lock faded quickly with speed (`steerFalloffSpeed`), and the front wheels swung slowly toward where you pointed (3.2 rad/s). Both changed, with a little more grip so the extra steering has something to push against.

| | Scout | Relay | Hauler |
|---|---|---|---|
| steering lock | 0.52 to 0.58 | 0.48 to 0.54 | 0.45 to 0.50 |
| falloff speed (m/s) | 14 to 20 | 12 to 17 | 9 to 12 |
| tyre grip (frictionSlip) | 2.6 to 3.2 | 2.8 to 3.4 | unchanged (3.4) |
| side grip | 1.0 to 1.2 | 0.95 to 1.15 | 1.2 to 1.3 |

Front wheels swing at 5 rad/s now (was 3.2). Low range steers a bit more to keep its tighter crawling circle (1.25 to 1.8). The Hauler's tyre grip stays where it was: more of it let a Hauler climb over a boulder that is meant to stop it (a design rule, tested).

**Measured** (steady circle, full lock, flat tarmac, real physics, `tests/turn-sim.ts`): a Scout at 90% of its top speed was round in 16.9 m and is now under 10.1 m; at 60% 8.6 m to 7.9 m; the Relay at 90% 13.7 m to about 8 m (it nearly stops dead if you hold full lock at speed, which a driver does not do). A cornering limit of about 2 to 2.4 g (20 to 24 m/s squared) was found in the original cars whatever the steering did; the grip raise lifts it a little.

## The drift, the way NFS does it

What NFS does: tap the handbrake going into a corner, the tail swings out, then the **steering sets the slide angle**, the car holds a tight, steady arc through the corner on the throttle, and straightens when you let go of the wheel. What the old drift did: a kick of the tail, then a short slide that ended as soon as the car straightened, on a wide arc with speed lost.

New rules (`shared/drift.ts`, `physics/vehicle.ts`):

1. **Hold the wheel to hold the slide.** An established drift ends only when the car has straightened, the handbrake is off and the wheel is under 0.25. A held wheel keeps it going.
2. **The wheel asks for a slide angle**: full steer asks for 60% of the car's slip cap, and the nose is pushed toward that angle (`slideHold`). Let go and it straightens.
3. **The tail stays loose while you hold the wheel** (rear grip held low, easing back to full grip near the slip cap so it still cannot spin).
4. **The whole car swings round on a tight arc**: the car and its direction of travel are rotated together at a rate set by the steering (`turnRate`, at most speed over `minRadius`), so the arc belongs to the car and not to what the tyres can hold. Slide angle is unchanged by the swing.
5. A stronger **handbrake kick** (rear grip 0.3 Scout, 0.28 Relay, 0.2 Hauler while it is held) because the tyres are grippier now.

**Measured** (steady circle at 90% of top speed, a 0.45 s handbrake tap then the wheel held): the Scout's drift is **6.8 m round at 18 m/s** against **10.1 m at 15.3 m/s** for gripping it, tighter and faster; it slides about 5 to 8 degrees. A deeper slide is tighter and slower (slip 17 degrees: 3.7 m at 11.5 m/s), so the tuning stops short of it.

## What it does and does not do for lap time

The lap simulator's scripted driver still finds drifting worth about nothing on the three tracks (0.1 to 0.4% of a lap): their corners are wide enough that gripping them costs no speed. The drift's benefit is in tight corners (the circle tests above), in style, and in the nitro it charges. Lap par times were re-measured after the handling change (Proving Loop Scout 62.9 s, Speedway 69.0 s, Dirt Circuit 82.1 s) and moved by 0.1 to 1 s: the laps are straight-limited, which is also why the tighter cornering does not shorten them much.

## Tested

- `tests/turning.test.ts` (13): the circle radii (Scout 90% under 12 m, 60% under 9 m, Relay and Hauler tighter, nobody spins out or stops), the drift (a tap starts a drift that lasts while the wheel is held, it is tighter and keeps more speed than gripping, slides visibly and under the cap, a Relay's too), and the rules (turn direction and limits, held wheel keeps it going, releasing ends it, the wheel asks for a slide angle).
- `tests/drift.test.ts`: the Relay now keeps 70% of its speed through the standard slide (it was 80%: a tighter arc costs more); the rest unchanged.
- `tests/gear.test.ts`, `tests/boulders.test.ts`: low range still turns tighter than high range, a boulder still stops a Hauler.

## Not done

- Not play-tested by a person. The numbers come from the simulator; the feel (how much slide angle, how tight) is for you to judge and the constants are one place each (`DRIFT` in `drift.ts`, the car specs in `cars.ts`).
- No drift score or exit boost (NFS has both).
- The Hauler barely slides (its cap is tight by design).

## Faster cars (owner request: +25%, the Scout +20%)

| Top speed (m/s) | Before | Now |
|---|---|---|
| Scout | 24 | **28.8** (+20%) |
| Relay | 20 | **25** (+25%) |
| Hauler | 12 | **15** (+25%) |
| F1 | 38 | **47.5** (+25%) |

Engine power went up by the same factor, so the cars reach their new top speed in about the time they used to reach the old one. Consequences that were fixed:

- **Low range** crawls at the same absolute speed it did (top factor 0.42 to 0.35), and its steering is wider.
- **The Hauler's boost force** (power times nitro force) stays where it was (nitro force 1.9 to 1.5): more tipped its nose up and it lost the drive.
- **The Dirt Circuit's gap jump** went from 26 m to 38 m: the faster Scout cleared the old gap without a boost. Now only a boosted Scout clears it (plus the F1, which clears it plain).
- **Par laps** were re-measured on all four courses (Proving Loop Scout 53.1 s, Speedway 57.9 s, Dirt Circuit 71.2 s, Rally Cross 68.4 s).
- The tests that measured circles at "90% of top speed" now use fixed speeds; at the new speeds a Scout grips a corner at 25 m/s squared and a drift takes it far tighter (6.1 m against 17.1 m) for a speed cost of about a fifth.
- The F1's plain-driver par is conservative (the scripted driver runs wide at 47 m/s: its plain lap is 49.5 s on the Speedway while a drifting lap is 40.8 s), so its class factor in a mixed race is smaller than its true speed would give.
