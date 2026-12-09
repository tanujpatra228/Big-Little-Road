# Car sizes, the Hauler's reach and no unplanned wheelies

## Sizes

The four cars were close to the same size. Now each looks like what it is (half sizes, so double for the real box):

| Car | Length | Width | Height | Tyre radius | Mass |
|---|---|---|---|---|---|
| Scout | 1.70 m | 0.90 m | 0.44 m | 0.32 | light |
| Relay | 1.90 m | 1.04 m | 0.52 m | 0.36 | medium |
| F1 | 2.30 m | 0.68 m | 0.32 m | 0.31 | light, long and low |
| Hauler | 2.60 m | 1.44 m | 0.72 m | 0.50 | 30 (more than twice any other) |

The Hauler is the biggest on every axis: longest, widest, tallest, on the biggest tyres, the heaviest, with a long suspension and a lower centre of mass. It is a crawler: it steers a little less sharply (`maxSteer` 0.58) and barely hops (`jumpApex` 0.2), so it steps over things instead. Its engine is stronger to push the extra weight, so top speed and acceleration feel like before. **No car got slower**; this change only moved sizes, mass and the Hauler's climbing.

## Climbing

A square step driven into (`tests/car-scale.test.ts`, a crawl at 5 m/s and a run at 12 m/s): Scout 0.45 m, Relay 0.5 to 0.55 m, F1 0.75 m, Hauler 0.85 to 0.9 m. Every other car is below the Hauler by at least a margin.

The Hauler stays under the design rule: nothing climbs or hops a boulder. Boulders are now taller (top at least 1.3 m, was 1.1 m) and set 2.7 m apart (was 2.3 m) so the Hauler fits between them. The Terrace plank is 2.3 m wide (was 1.9 m) so the Hauler fits on it.

## No unplanned wheelies

Cars that are long, light and fast lifted their nose at a standing launch or on nitro. Only the nitro case is fixed in code; speeds are untouched.

- `shared/pitch.ts` has `wheelieBrake(pitch, rate)`: a nose-down torque that grows with the pitch above 3 degrees and with how fast the nose is rising.
- `Vehicle.keepNoseDown` applies it only to cars with `noseGuard` (Scout and Relay; the Hauler and the F1 never rear up, and on rough ground the guard made the F1's wheels dig in), only while nitro is active, all four wheels are touching, the car is moving at 30 percent of top speed or more, and the pitch is measured against the ground's own tilt. So a ramp or a hill is never pushed down, and climbing is unchanged.

Measured on flat tarmac with nitro, from a standing start: every car stays below 3.5 degrees of nose pitch after the launch. The launch squat itself (Relay about 20 degrees, Scout about 11) is a separate effect and is not fixed; if it still feels wrong it needs a throttle ramp at standing starts.

## The trike

The backyard tricycle was about the Hauler's size. Its scale is now 2.0 (was 1.5): about 4.4 m long with a front wheel over 2 m across, so it towers over the Hauler like a kid's trike over a toy truck.

## Wheels sinking into the ground

Reported after the size change: wheels drawn partly under the ground. Measured by driving every car over the rock field and the woodpile hill and checking each grounded wheel's rim against the terrain.

- **The ground and the body were fine.** The visible terrain matches the collider to within 3.5 cm, and the chassis never sank (worst 0.9 cm).
- **The cause was suspension that ran out of travel.** A raycast wheel is a ray, so on a bump or a slope the wheel bottoms out and its rim is drawn into the ground. The Relay had by far the worst of it: a wheel sunk more than 15 cm in about 20 percent of grounded frames (more than 5 cm in 35 percent), because its travel (0.32 m) was well under its rest length (0.42 m). Its travel is now 0.40 m, and the F1's 0.24 m (was 0.20 m), the most the bump-stop rule allows (travel can go up to the rest length without a wheel rising into the body). Relay: about 5 to 6 percent of frames sunk more than 15 cm (more than 5 cm: 11 to 14 percent, was 35 to 41). F1: about 1 to 2 percent.
- **My nitro guard made the F1 worse** (nose pitch was never a problem for it, but the push loaded its front suspension), so it is now only for Scout and Relay. Without it Scout reaches 8.6 degrees of nose pitch on nitro and Relay 11.1 degrees.
- A test (`tests/wheel-travel.test.ts`) fails if a car draws a wheel more than 15 cm into the terrain in more than 8 percent of grounded frames on rough ground.
