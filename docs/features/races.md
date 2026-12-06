# Races

Roadmap Step 9b. The race runtime: a countdown, gates, laps, positions and results, played by 1 to 4 drivers in a room. The first course is the **Proving Loop**, laid on the open Proving Ground with no road. It exists to prove the race itself; the built tracks (a paved Speedway, a Dirt Circuit) come next and reuse all of this (`PLAN.md` section 0c).

## How you use it

- Go to the Proving Ground (Map picker in the panel, Tab) and be in a room (even alone). The panel has a **Races** box.
- **Same car** starts a class race: everyone must be in the same kind of car (keys 1, 2, 3), or the room says so. **Mixed cars** lets everyone bring any car.
- Everyone who is in the room when it starts is put on the grid, two abreast behind the line. The car is held until the lights go green: "Ready", 3, 2, 1, GO.
- Drive through the gates in order. The next gate has a tall yellow light over it, the one after it is white, the rest are orange. The chequered banner and line is start and finish. A lap is the gates in order and then the line. **3 laps.**
- **R** puts your car back on the last gate you went through, facing the next one, for **+5 s** (your tank is not refilled by it). R during a race is always this, not the old "flip over" reset.
- When everyone has finished a results card opens: place, driver, total time, best lap, resets. In a mixed race it also shows the **score** (see below). **Close results** (or **End the race** in the panel) clears it.
- A driver who joins during a race watches it. A driver who leaves drops out; the race ends when the last one still driving finishes or leaves.

## The rules that make it a race

- **Personal nitro.** In a room nitro normally spends the shared team battery. In a race everyone has their own tank, kept on their own browser (the room does not touch the battery). A reset keeps the tank where it was. Drifting charges it, as always.
- **Car changes.** In a **class** race the racers keep their car (the car is the class); keys 1 to 3 and the buttons tell you so. In a **mixed** race you may change car with keys 1 to 3: free on the grid, and once the lights are green a change starts a **20 second cooldown** (`CAR_SWITCH_COOLDOWN_MS` in `race-logic.ts`). The board says "1 2 3: change car (ready)" or "car change in N s". The room keeps the cooldown, so a changed client cannot skip it; if the room says no, the car changes back.
- **Class races** need one kind of car. **Mixed races** are scored on **class-adjusted time**: every stretch of the race is counted at the factor of the car that drove it (the clock time times that factor, resets included), so changing car mid-race is fair and each class is measured against its own pace. Those factors come from **measured lap times**: `RaceDef.lapPar` holds each class's plain standing lap on the course from the lap simulator (`lap-simulator.md`), and the factor is Scout par over the class's par (on the Proving Loop Scout 1.00, Relay 0.90, Hauler 0.61). The live order on the board is by distance round the course; the final order is by score.
- The map cannot be changed and a mission cannot be started during a race.

## How it is built

- `shared/races.ts`: `RaceDef` (id, map, laps, gates, start direction), the registry, `lapLength`, the grid slots and the reset pose. A gate is a centre and a radius. Gate 0 is the line.
- `shared/race-logic.ts`: the pure state machine (no sockets, no clock of its own, like the mission runtime). `startRace`, `gatePassed`, `carReset`, `racerLeft`, `standings`, `scoreMs`, `toInfo`. Time travels as `elapsedMs` against the moment the lights go green (negative during the countdown), so no clocks have to agree.
- The room checks every gate report: the lights must be green, it must be the gate that racer is due at, and there must have been time to drive there (the distance between the gates at 70 m/s, which no car reaches). A wrong, repeated or impossibly quick report changes nothing and is not answered. This is a guard against a bug or a casual cheat, not an anti-cheat: a driver's own browser still says where its car is.
- `shared/net/protocol.ts`: client `race` with `start`, `abort`, `gate` (index 0 to 63) and `reset`; server `race` with the whole race info, an `event` (start, lap, finish, complete, abort, refused) and `by`. The welcome carries the race.
- The room persists the race in its own storage row (one small write per message) and restores it after a hibernation. A restored race with nobody left is dropped.
- Client: `game/race.ts` (the controller: grid placement, hold during the countdown, gate reporting, reset), `render/race-gates.ts` (posts, banners, beam, start line), `ui/race-panel.ts` (lights, lap, clock, board, results).

## Budget

Gate reports are one small message each: a 3 lap race is 16 gates x 3 laps = 48 per driver, so 4 drivers add under 200 messages to the poses (10 a second each while moving, which dominate: 4 cars for a 5 minute race is about 12,000 messages, about 600 free-plan requests, since an incoming message counts one request per 20). The race itself costs about 10 requests. One storage row is written per race message, about 200 rows a race, a small fraction of the free day's 100,000.

## Tested

- `tests/race-logic.test.ts` (28): the course data (loop length near a kilometre, inside the map, gates reachable and not overlapping, not in water, grid slots behind the line, reset pose), the countdown, gate order and the speed check, laps and finishing, the events, resets and the penalty, standings (laps then gates then distance, finished first, a penalty can lose), mixed scoring (a slower class can win), players leaving.
- Room (16) and protocol (2): start for everyone, refusal for the wrong map, an unknown course, a race already on, mixed classes in a class race (sender only), gates in order, laps and completion announced, a bad or too fast gate says nothing, resets, the host ends it (since the Lobby, U5), the welcome carries it, no map change or mission during one, a finished race does not block the next, personal nitro (no battery message), a leaver drops out, hibernation.
- Browsers (two separate ones, on the real worker): a race started from the panel puts both cars on the grid, the other browser sees them, the room takes gates, a reset registers, three laps are counted and shown on the other screen, and when both have finished the results card shows (1st 3:15.7, 2nd 3:21.8 in the run). The 5 s penalty and the countdown hold were checked in unit tests and the worker smoke test, not watched in a browser (the software renderer was past green before the check could look). One earlier run saw the race vanish mid-way while the machine was badly overloaded; it did not repeat on a clean rerun and is not explained.

## Not done

- No road, kerbs or barriers: the Proving Loop is gates on open ground. Tracks are 9c to 9e.
- Par times are for a competent scripted driver, not a human, and for one course so far.
- No pit stop, ghost, leaderboards or time trial yet (9c, 9f, and the leaderboard step).
- No AI cars.
- A racer's own browser decides where its car is, so a determined cheater can teleport. The speed check stops the casual version.
