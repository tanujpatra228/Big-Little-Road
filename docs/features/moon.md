# The Moon

A second, very different world: a cratered grey plain under a black sky at a sixth of Earth's gravity, driven in lunar rovers. Pick it in the map panel like any other map (`?map=moon`). Steps L1 to L4 of PLAN.md section 0e are built, and so is Crater Run (L6, [crater-run.md](crater-run.md)); the line-of-sight radio (L5) is not.

## Gravity is a property of the ground

`Terrain.gravity` (1.62 on the Moon, 9.81 when missing) is read by the physics world, so everything downstream follows: the cars, the hop, the air levelling and the dust. Particles take `gravityScale` from the terrain, so dust thrown up arcs high and falls slowly. A hop with the same take-off speed hangs in the air about two and a half times as long (a test measures it).

## The rovers

The same four roles as on Earth, so pings, battery, winch, toolbox and the mixed race all work unchanged, with lunar names, skins and tuning from `src/shared/lunar-cars.ts`:

| Key | Earth car | Rover |
|---|---|---|
| 1 | Scout | Lunar Buggy (open frame, dish) |
| 2 | Hauler | Cargo Rover (flat deck, crates, winch) |
| 3 | Relay | Comms Rover (mast, big dish, beacon) |
| 4 | F1 | Sprint Rover (low wedge, solar wings) |

`lunarSpec(base, tune)` builds each rover from the Earth car with one table of multipliers (`LUNAR_TUNE`): springs scale with the gravity ratio, damping halves, grip doubles, power drops, the weight sits lower. Earth specs are never changed.

### The handling assist

Tyre grip scales with weight, so a car with Earth grip skates on the Moon. Tuning the tyres alone made cars either slide or roll over, so a rover has a small assist (`CarSpec.lunar`, `Vehicle.lunarAssist`): while at least three wheels touch and no drift is active, the nose and the velocity swing together toward where the wheel points, limited by a per-role yaw rate, and sideways speed is damped. The two are swung together on purpose: forcing yaw alone made rovers roll. It is off in the air and in a drift.

### Acceptance tests (real physics, `tests/moon.test.ts`)

- 0 to 10 m/s takes 1.3 to 2.5 times the Earth time, and the rover still reaches nearly its top speed.
- A full-lock turn at 70% of top speed neither rolls the rover nor turns a huge arc.
- Braking takes at most 2.6 times the Earth distance, without tipping.
- A 20 m fall lands on the wheels and never falls through the ground.

## The ground

`generateMoon` (in `terrain.ts`) makes a 450 m map: low rolling noise, up to 34 craters from the seed (a bowl, a raised rim, a skirt of ejecta; many small, a few big), a flat landing pad of 40 m at the spawn, and a wall rising round the edge. Crater rims are Rock, everything else is the new **Regolith** surface (grip 0.9, drag 0.1, nearly full traction), with its own dust, tyre marks and sound entries. `Terrain.fenced` adds invisible fence walls to the physics world, since there is no hedge to stop a car.

## The look

A lunar sky branch (`uLunar`): black, stars, a hard sun disc and the Earth. No fog, because there is no air. `Stage.setAtmosphere('earth' | 'moon')` swaps the light: one hard sun with sharp shadows, a weak cold fill. The terrain shader gets a third weight channel for regolith. The rover models are procedural like every other car: white paint, the role colour as the accent, mesh wheels, a gold foil underside.

## The sound

`GameAudio.setVacuum(on)`: no wind, no birds, no ambience; the engine is a quiet hum (`VACUUM_ENGINE` 0.16) and the tyres a rumble through the chassis (`VACUUM_TYRE` 0.4). Silence is the point.

## Other players

`RemoteCar` takes the map's spec table, so friends on the Moon are drawn as rovers, not Earth cars. A room holds one map, so everyone in it is on the same one.

## What is not here yet

- Races on the free Moon map: the race is on its own map, `crater-run`; `racesOn('moon')` is empty.
- Line-of-sight radio and lunar missions (L5).
- Measured limits: the Comms Rover has a high centre of mass, so it is held low and brakes gently or it tips.

## Tests

`tests/moon.test.ts` (gravity, rover tuning and driving), `tests/moon-terrain.test.ts` (map, craters, pad, surfaces, edge wall, Earth maps untouched), `tests/car-parts.test.ts` (rover models have the five frames and fit the car).
