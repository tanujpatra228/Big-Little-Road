# A new yard every run

Dead Signal is never the same twice. When a mission starts, the room picks a seed (a hash of the room code and the clock, never 0). It is saved with the mission, so it survives the room sleeping, and it reaches late joiners in the welcome. Every browser turns the same seed into the same yard.

## What a run gets

`shared/scenario.ts`, pure and deterministic: `scenarioFor(missionId, seed, terrain)` returns ponds with bridges, mud pits, hay bales, and for Dead Signal the lost car's spot. The Tutorial has none (`SCENARIO_MISSIONS`).

Dead Signal tries its situations in a seeded order; the lost car is always 58 to 90 m from the base:

| Situation | What it is |
|---|---|
| `island` | A pond with a 3.8 m island and a bridge in from a random side. Miss the bridge and the water stops you. |
| `pen` | A ring of hay bales with one gap, on the far side from the base. |
| `bog` | A fresh mud pit; the car sits sunk 0.35 m. Charge it from the edge or you sink too. |
| `hill` | Up the woodpile. |
| `rocks` | Among the boulders. |

**Why it takes two:** 55% of runs use the far band (76 to 90 m), where two beacons only just reach (they have to be laid in a near-perfect line), so a Relay parked as a link is the way to get coverage there. Tested: every spot is reachable with two beacons and a Relay.

Every run also gets 1 to 2 decoration ponds with a bridge across, and usually a row of hay bales.

## Rebuilding the yard in place

`client/game/scenario-world.ts` (`ScenarioWorld.sync(mission)`, called every frame, does nothing unless the id and seed changed):

1. put the original heights and ground types back, then `stampScenario` digs the ponds, islands, pits and flat pads under bridge ends;
2. `replaceGround` swaps the physics heightfield; the old scenario colliders go, the new bridges and bales are added (`addShapes`);
3. the terrain mesh is rebuilt (`disposeTerrainMesh` frees the old one and its baked colour), the grass regrows (`Grass.regrow`), and `ScenarioView` draws the bridges and bales;
4. bridges drive like tarmac (a `surfaceAt` wrapper on the physics world), and a car that is now in a pond or pit goes back to the patio.

It takes about 150 to 250 ms in a software-rendered browser. Mud pits make the deep middle sink cars (`inDeepMud(x, z, pits)`).

## Adding a situation

Add a name to `Situation`, a function to `SITUATIONS` that places the lost car with `b.ring(...)` and `b.free(...)` and returns `{x, z, yaw, situation, hint}`, and add it to `SITUATION_ORDER`. The seed tests check that every situation turns up and that every spot is inside the yard and reachable.

## Not done yet

Mud Bog Rescue also gets a scenario: the stuck bot sits in the old bog or in a fresh pit, and the green shore flag is on firm sand elsewhere in the yard.
