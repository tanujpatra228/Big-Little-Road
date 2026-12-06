# Scenery

Every map now has things standing on it. The backyard is a real family garden; the Proving Ground and the race tracks
have groves, a barn, grandstands and floodlights; the Moon has a lander, a small base and boulders.

## How it works

- `src/shared/scenery.ts` is the data: each map gets a list of items (kind, position, yaw, scale) and the collider
  shapes for them, from the same numbers (`DIM`). Placement is deterministic per map, so every player sees and hits
  the same yard.
- `src/shared/yard-layout.ts` holds the backyard's hand-placed play things. The terrain reads it too: the ground is
  levelled under each one (a pad at the lawn's own height), the sandpit is Sand and the paddling pool is Water.
- `src/client/render/scenery-models.ts` has one small generator per kind, built from chunky bevelled parts with their
  colours baked into the vertices (`scenery-kit.ts`). A model is one geometry and one material.
- `src/client/render/scenery.ts` draws them: kinds with three or more copies are instanced (trees and bushes get a
  slight per-copy tint), one-offs are merged into a single mesh. It also animates the moving parts.
- `src/client/physics/world.ts` adds the static colliders; `src/client/physics/yard-bodies.ts` adds the two loose
  things in the yard: the seesaw's plank on a hinge and a football.

## The backyard

| Thing | What it does |
|---|---|
| Slide | Drive up the chute from the lawn and fly off the top toward the fence. You can drive under the deck. |
| Seesaw | A real hinged plank. It rests with one end down: drive up, it tips, drive down the other side. |
| Swings and the tyre swing | Drive through and the seats swing away from you. |
| Sandpit | Sand to drive in, a low log frame to bump over, a bucket, a spade and a sandcastle. |
| Paddling pool | An inflatable ring (bouncy) with water inside, a rubber duck and a beach ball. |
| Football and goal | A loose ball you can push into the net. |
| Picnic table | Drive under it, crosswise. |
| Shed, kennel | Solid; their roofs are colliders, so a jump can land on them. A dog asleep by the kennel. |
| Garden hose | Runs from a reel at the patio's edge to an oscillating sprinkler. A small bump to drive over. |
| Lamps | Four lamp posts at the patio's corners strung with fairy lights, and solar path lights along a stepping-stone path. |
| Also | Rotary washing line (it turns in the wind), raised vegetable beds, a watering can, a wheelbarrow, a trike, gnomes, a bird bath with a robin, trees with fallen leaves, bushes along the fence. |

Kept clear, and checked by `tests/scenery.test.ts`: the spawn, the terrace and its apron, the plank, the dead car,
the mud shore, every goal, the rock field and the crawl line, the pond and the bog. No pad reaches a mission spot.

## The other maps

- **Proving Ground:** groves of oak, pine, birch and apple trees, thicker toward the fence so the middle stays open;
  a barn with hay, floodlights, a windsock and a marquee round the apron. Nothing stands in a lake.
- **Race tracks:** a grandstand with a crowd at the start, marquees behind the pit, floodlights every 110 m, tyre
  stacks (hay on the Dirt Circuit and Rally Cross) on the outside of tight bends, and groves beyond. Everything keeps
  at least 7 m off the road edge.
- **The Moon and Crater Run:** a lander's descent stage with its flag near the spawn, a habitat module with a dish
  and solar panels further out, and boulders mostly on crater rims. The Moon no longer shows a water plane in its
  crater floors.

## Budget

Instancing keeps it to roughly one draw call per kind: about 54 draw calls in the backyard view, about 110 on the
Proving Ground (grass included). No textures are downloaded.

## Not yet

- The seesaw and the football run in each browser on their own: in a room they do not sync. Other players' cars still
  push them, because remote cars are kinematic bodies.
- The Proving Ground's and the tracks' lakes are drawn but are not a Water surface off the road.

## Scale: the yard is an RC car's yard

The cars are about 1.7 m long, standing in for a 45 cm RC car, so a real thing is about 4 times its real size next to them (a real 12 m tree is 27 car lengths, a 2.2 m lamp is 5, a 1.8 m picnic table is 4). `KIND_SCALE` in `shared/scenery.ts` makes each kind that came out too small bigger (trees x2.4 to 2.6, bushes and path lights x1.6, lamps and the slide x1.3, the shed x1.25, the kennel and small garden things x1.5 to 1.8). It is applied once, when an item is added, so the drawing, the collider, the footprint and the keep-clear tests all agree. The play things that were already about right (swings, seesaw, picnic table, goal, pool) are unchanged. When adding a kind, check its size against a real object divided by 0.45 m, then multiply by 1.7 m.
