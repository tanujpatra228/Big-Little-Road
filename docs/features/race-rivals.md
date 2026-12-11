# Race rivals

A solo **Race** mode: three laps against three rival drivers, on every course (Proving Loop, Speedway, Dirt Circuit, Rally Cross, Crater Run, Forest Trails) and on drawn tracks. Chosen on the Title: Play, Race, a track, a car.

No Cloudflare cost: the race runs in a room inside the tab (`LocalRoom`), the same `RoomLogic` the server runs, so countdown, gates, laps, places, resets and results are the multiplayer rules unchanged.

## Why they do not feel scripted

Each rival is a real car on the same physics as the player's. The driver (`src/shared/rival-driver.ts`) only gives the four inputs a player gives (throttle, steer, handbrake, nitro):

- **Racing line**: toward the inside of each bend, eased in and out, not the middle of the road.
- **Speed plan**: pure pursuit and a braking profile from the bends ahead, as the lap simulator that set the pars.
- **Traffic**: it pulls out to pass a slower car on the side with more room, backs off rather than ramming one it cannot pass, and an aggressive driver covers the inside when someone is right behind. Cars bump for real.
- **Mistakes**: one roll per bend for braking too late (runs wide) or lifting, more often for a scrappy driver.
- **Learning**: a bend it ran wide at is taken a little slower on the next laps.
- **Nitro**: on straights, or saved for a pass and the last lap, by personality.
- **Recovery**: reverses out of a wall; flipped, lost or stuck for good, it takes the same reset to the last gate as a player (+5 s).
- **Catch-up**: up to 16% slower when far ahead of the player, up to 6% quicker when far behind. The pack stays in sight without anyone being handed the win.

| Rival | Character |
| --- | --- |
| Turbo Tess (red) | Quick off the line, pushy, boosts every straight |
| Professor Pip (green) | Tidy and patient, saves nitro for the last lap |
| Skidmark (purple) | Fast but scrappy: more mistakes, wobblier line |

The player starts at the back of the grid: overtaking is the game.

## Levels

Easy, Normal (default), Hard set how hard the field dares to corner (0.80, 0.88, 0.96 of the bravest lap that stays on the road). The results card offers **Race again**, **Easier** and **Harder**; the choice is remembered in the browser.

## Tests

- `tests/rivals.test.ts`: the line and plan, a rival lapping the Speedway near par with no reset, a pack of four finishing a lap of the Dirt Circuit close together, the solo room's grid order, and the mode routing.
- `tests/rival-sim.ts`: rivals on the real physics off screen, for tests and tuning.
