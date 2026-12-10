# Monster Arena

A stadium map driven in monster trucks. Pick **Monster Arena** in the map list (solo or in a room), or open `?map=arena`. Free drive: no race yet.

## The arena

A rounded floor of packed dirt, 160 by 100 m, inside a padded wall with sponsor boards, a seating bowl of 18 tiers, a crowd of a few thousand, ten light towers on the rim and a big screen over the west end. Traffic runs anticlockwise:

| Where | What |
|---|---|
| South straight (the spawn) | A **tabletop**: up 8 m, flat 12 m, down 8 m, 1.9 m tall. A fast truck flies the whole thing. Tyre stacks mark its corners. |
| East end | **Whoops**: four rollers, 0.7 m tall, 6.5 m apart. |
| North straight | The **car crush**: a ramp up to the roofs of six junk cars in a row, and a ramp down. |
| West end | **The bog**: deep mud, 0.8 m down. |
| Middle | The **mud bowl** (0.55 m down) and a 2.8 m **dirt hill** to jump off or climb. |

The wall's collider is 6 m tall (the wall you see is 2.4 m), so a truck in the air meets it instead of landing in the crowd. The ground stays flat at the wall's foot, so the step up to the walkway is behind the wall, never a ramp in front of it.

## The car crush

Every junk car is a real collider. When a truck's wheels are on one (its body over the roof, low enough that it is not flying over), it is crushed: the model flattens, its collider drops from 0.8 m to 0.38 m, the truck sinks with a crunch and a burst of dust, and the crowd cheers. A car pops back up 35 s later once nobody is near it. Every browser works this out from the cars it can see, so no messages are sent.

## The crowd

Instanced bodies and heads (two draw calls), bobbing in the vertex shader on their own phases. They jump up with their arms in the air for a big landing (more air, louder) and for a crushed car, then settle. The sound is a crowd murmur, two bands of noise on slow swells, which roars on the same moments. Birds are quiet in the arena.

## The monster trucks

The same four roles, so pings, battery, winch, races and the car bar all work. Each is the RC car's own body lifted onto a monster chassis: giant chevron tyres, frame rails, a coil-over at each corner, tube bumpers and a whip flag. Made from the RC car by one table of multipliers (`MONSTER_TUNE` in `shared/monster-cars.ts`); the RC specs never change.

| Key | RC car | Monster truck |
|---|---|---|
| 1 | Scout | Mud Pup (monster buggy) |
| 2 | Hauler | Big Rumble (monster crawler) |
| 3 | Relay | Sky Mast (monster truck) |
| 4 | F1 | Redline (monster racer) |

- **Tyres 1.75 times the size**, a stance 1.4 times as wide, 1.7 times the suspension travel, softer springs.
- **The weight stays low.** Lifting a body onto tall wheels lifts its weight, and a high weight rolls a car. The centre of mass is held down by exactly the height the wheels and shocks added, so it sits where the RC car's did.
- **More inertia** (`CarSpec.inertiaScale`, 2.5). A wide stance on a light body made the suspension solver shake the truck over: the monster F1 flipped in a full-lock turn at 8 m/s. Real monster trucks carry heavy tyres far out, so the inertia is honest, and it fixed it.
- **Paddle tyres for mud.** Mud: grip x1.55, drag x0.22, drive x1.55. Water, sand and gravel are kinder too. Mud still costs 10% of top speed (30% for the racer), so it feels like mud.

### Measured (real physics, flat ground)

| | RC car in mud | Monster in mud | Monster on dirt |
|---|---|---|---|
| Scout | 5.0 m/s | 20.2 m/s | 24.4 m/s |
| Relay | 6.6 m/s | 17.9 m/s | 21.4 m/s |
| Hauler | 11.9 m/s | 11.7 m/s | 13.4 m/s |
| F1 | 8.3 m/s | 27.6 m/s | 38.4 m/s |

All four stay upright in a full-lock circle on dirt at half, 85% and full top speed, and in mud; all four land a 6 m drop on four wheels.

## Files

`shared/arena.ts` (layout, ground, floor ring), `shared/monster-cars.ts`, `shared/fleets.ts` (which cars a map uses: RC, lunar or monster), `shared/crush.ts`, `generateArena` in `shared/terrain.ts`, the wall colliders and light towers in `shared/scenery.ts`, `client/render/arena-decor.ts` (wall, boards, seats, crowd, screen), `client/game/crush.ts`, the monster chassis and tyres in `client/render/car-builder.ts`, the crowd sound in `client/audio/game-audio.ts`.

## Tested

- `tests/arena.test.ts` (20): the layout (map, fleet, spawn, every feature on the floor and clear of the wall, the junk row, the floor ring closes), the ground (dirt and mud, no water, bog depths, tabletop, hill, ramps meet the roofs, whoops roll, flat wall foot, tiers rise), the scenery (light towers on the rim, tyres, the wall closed and taller than it looks), the crush rule, and real physics on the real arena: all four trucks fly the tabletop and land upright; the monster Scout and Relay plough through the deep bog at over 1.6 times their RC cars' speed and come out the far side; the Hauler crushes the row and stays upright; the wall holds the racer driven straight at it.
- `tests/car-parts.test.ts`: each truck has its RC car's five big boxes plus the chassis, giant tyres set wide, and fits front to back.
- `tests/play-setup.test.ts`: the monster fleet's cards.
- Browser (software renderer): the bowl from above, all four trucks, the crush (the Hauler flattened all six cars, stayed upright, the crowd jumped).

## Not done

- No race or freestyle scoring yet. A timed freestyle run (air, crushes, mud) judged by the crowd is the obvious next step.
- Crushed cars are squashed boxes, not dented bodies.
- Fps on a real GPU with the crowd is unmeasured: the software renderer is not a fair test.
