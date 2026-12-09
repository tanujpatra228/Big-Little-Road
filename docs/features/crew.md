# Playing the missions alone: your crew

Every mission is built for two cars working together (a plank needs a car on each end, a winch needs
a Relay charging the battery). Alone, you run a **crew**: three RC cars, one driven and two parked.
The number keys **1, 2, 3** hop you into the Scout, the Hauler or the Relay wherever it is parked; the
car you leave stays exactly where you left it, still doing its job.

## How to play it

- Title, Play, **Missions**: opens the backyard with your crew on the patio and the Lobby open. Pick a
  mission and Start. The crew is always ready.
- A tip for the mission's two-car step shows a few seconds after it starts.
- Tutorial: hook one plank end (F), press 2, hook the other end with the Hauler. Then let go with one
  car and drag the plank to the Terrace wall with the other; letting go near the wall leans it there.
- Dead Signal: chain both beacons out toward the red beam (or park the Relay as a link), find the
  lost car with the Scout, then drive the Relay up to it, staying in signal, and charge it (B).
  Scripted run: base, beacon, beacon reached a lost car 83 m out with signal 0.38.
- Mud Bog Rescue: hook the bot with the Hauler (Z), hop into the Relay and charge (B) while the parked
  Hauler keeps reeling, then hop back into the Hauler to tow it to the flag.

## Cloudflare budget

None. A crew room runs entirely in the tab: no requests, no Durable Object, no GB-s.

## How it works

- `src/client/net/local-room.ts`: a room in the tab. It runs the same `RoomLogic` the server runs,
  behind a fake WebSocket, so the missions, team battery, winch, plank and toolbox all work offline
  with no server. Crew cars are real players to the room: each has a connection, says hello, and
  repeats its parked pose four times a second.
- Hopping hands the player's socket to the crew car's connection. The room logic never changes; only
  which connection the socket speaks for. Everything keyed by player id (plank holders, a running
  winch, a radio link) stays with the car, so the parked car keeps holding, reeling and linking.
- The player's name moves with them; a parked car is labelled by what it is. The host moves too, so
  the Lobby stays in the player's hands.
- The winch hooks whatever is closest, crew cars included, so a crew car sunk in the pond can be
  winched out. Nobody drives a parked car, so the player's browser reels it in itself: it slides
  toward the Hauler at the bot's reel speed (4 m/s), sitting on the ground, and the local room sends
  its pose at most ten times a second. Every pose a crew car sends goes through one clock, because two
  poses a few ms apart used to read as a leap and snap the cable.
- The player's browser applies a parked Hauler's stop rules (cable too long, reel done, bot hitched).
  A parked Hauler reels on through a flat battery and picks up again when the Relay charges it.
- `src/client/game/crew.ts`: the small pure parts: which cars make the crew, where they park (in a row
  beside the player), how high a parked car sits, crew tips.

## Tests

- `tests/crew.test.ts`: crew roles, parking row and heading, a tip per mission; the local room welcomes
  the player as host, crew join ready, a two-player mission starts solo, a hop hands the seat over
  (names, host, the left car's pose, the new car can winch), a parked Hauler's winch can be stopped,
  a reeled crew car moves at the reel speed without overshooting and never sends two poses at once.
- `tests/snapshot-buffer.test.ts`: two frames a few ms apart never fling a remote car forward.
