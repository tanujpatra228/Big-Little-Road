# Drowning

An RC car is not a boat. Under water its electronics are off.

## The rule (`shared/drown.ts`, pure)

- **Submerged:** the top of the body is under the water surface. While submerged the car has no power: no drive, steering, nitro or hop, and the Hauler's winch is dead.
- **Carried through:** a car that leaves the water before it stops is fine. Only a car that comes to rest (under 0.6 m/s for 0.8 s) under water is **drowned**, and it sends the "tow me" ping once.
- **Pulled out:** a drowned car on dry ground dries for 2 s, then works again.
- **Ways out:** the Hauler's winch (the pull already works on a player's car), or **holding R**, which respawns the car at the map's respawn point and costs a reset in a mission. In a race R still goes back to the last gate.
- On everywhere there is deep water: free roam, missions, races, the scenario ponds. Not on the Moon. The paddling pool is too shallow to count.

## Code

`shared/drown.ts` (`DrownState`, `isSubmerged`), `client/game/drown.ts` (`DrownController`: reads the car each frame, sets `Vehicle.powered` and the banner), `Vehicle.powered`, `WinchController` (`powered` dep), the R hint ("hold: back to the start").

## Ponds a winch can empty

A scenario pond is 2.2 m deep with a bank that is 12 m wide, so a 7 m/s2 winch pull drags a drowned car up it (tested in physics, `tests/drown-physics.test.ts`; the bank angle is also tested to stay under 30 degrees).
