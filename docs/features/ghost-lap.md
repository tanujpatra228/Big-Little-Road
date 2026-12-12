# Ghost lap

In a **Time trial** (a built-in track, or a drawn one) you race a see-through replay of your best lap in that car.

- **Recording.** Every run is recorded from the moment the clock starts: the car's pose 20 times a second, blended to the exact tick whatever the frame rate, plus the clock at every gate. `src/shared/ghost.ts` (`GhostRecorder`).
- **Keeping.** At the finish, a new best (or the first lap, when there is no ghost yet) is kept in this browser under `blr-ghost:<trial key>`, the same key as the best time: `trial:<race>:<car>` on a built-in track, the track code on a drawn one. A minute of driving is about 60 KB. When storage is full, older ghosts make room. Runs over ten minutes are not kept.
- **Replay.** `GhostCar` (`src/client/game/ghost.ts`) draws the car in pale blue glass with a "Best 0:55.1" tag, no shadow and no body, so nothing can hit it. It waits on the grid, starts with your clock, and fades when it is right on top of your car. A new best replaces it the next time you go back to the start, so the old ghost finishes its lap first.
- **Splits.** At each gate the panel shows how far ahead (green, `-0.42`) or behind (red, `+1.30`) the ghost you are, for four seconds; the one at the finish stays.
- **Format.** `encodeGhost` and `decodeGhost` turn a run into text and back (little-endian floats in base64), refusing anything that is not a whole, sane run. The same text is meant for a server later: global ghosts of other players and a leaderboard.

Tests: `tests/ghost.test.ts`.

## The finish card

A finished time trial opens a card with the time, the gap to the ghost, and **Retry**, **Change car** and **Change map**. A shared drawn track has **Retry** and **Main menu** instead, since it is not on the map pick. A test run of your own track keeps its own prompt (validated, back to edit). Escape or a click outside closes the card to keep driving.
