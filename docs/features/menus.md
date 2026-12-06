# Menus and the HUD (U1, U2)

The first two steps of `docs/ui-flow.md`. The page no longer opens straight into the backyard.

## What there is

- **Title** (`/`): the game's name over a live scene (the four cars in an arc on the backyard patio, the camera drifting round them; no physics, no network). Buttons:
  - **Continue: <map>**, when you have played before (remembered in `blr-last`).
  - **Play**: a list of the maps, plus Your track when you have drawn one.
  - **Play with friends**: Create a room (on the last map) or Join with a code or a pasted link.
  - **Create**: the track editor.
  - **Controls**: every key, grouped.
  - Your driver name, the one rooms show.
- **Loading**: the map's name, a tip and a bar that moves with the real steps (physics, ground, world, grass). It fades on the first drawn frame.
- **Pause** (Esc): Resume, Back to the start (on a drawn track), Play with friends or Invite friends (copies the room link), Controls, Sound, Main menu or Leave the room.
  - Alone the world stops: no physics, no sound, and a test run's clock skips the pause.
  - In a room the world runs on for the others; your car is let go (no keys read) until you resume.
- Arrow keys, Enter and Esc work in every menu.

## Links

| Link | Lands on |
|---|---|
| `/` | Title |
| `?map=<id>` | Loading, then the game on that map |
| `?map=<id>&host=1` | The same, then a new room is opened (the Title's Create a room). The flag is removed at once so a reload does not open a second room. |
| `?room=ABCD`, `?track=...`, `?editor`, `?showcase` | As before |

The routing is `src/client/app-route.ts` (pure, `tests/app-route.test.ts`).

## Cloudflare budget

None. Menus are static files; Create a room makes the same one request it always did.

## The HUD (U2)

Five zones and nothing else:

| Zone | What |
|---|---|
| Top left | One mode panel: the race, the mission or the test run. Nothing in free drive. |
| Top centre | Messages (toasts). |
| Top right | The room chip: code, drivers, ping. Alone it reads "Map and friends". Click it or press Tab for the room box (invite, map, missions, races, radio range). |
| Bottom left | The car: team links, gear, signal, nitro, the car you are in (with its colour) and the ground, speed. One stack, so a hidden line leaves no gap. |
| Bottom right | At most three keys that matter now, then "Esc menu". |

- **Key hints** (`src/client/ui/key-hints.ts`, tested): drive, jump and nitro first; the car's own keys (B charge for the Relay in a room, Z winch for the Hauler in a room, G low range); then drift, change car, ping (in a room), orbit camera. In a race, R (back to the last gate) comes first and the car change is hidden. A hint goes once its key has been used two or three times, remembered in `blr-keys-used`, so a returning player sees only "Esc menu".
- **Gone from the HUD:** the four car buttons (keys 1 to 4, or the row of cars in Pause), the wall of every key (Controls), the FPS counter (F3), the Sound button (Pause, Sound: volumes and mute; M still mutes).
- **The toolbox** shows on the backyard and in a room, where it is any use.

## Next

U3 turns Play's list into map cards and a car choice. U5 moves the room box into a Lobby with a host.
