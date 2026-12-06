# Menus: Title, Loading, Pause (U1)

The first step of `docs/ui-flow.md`. The page no longer opens straight into the backyard.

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

## Next

U2 clears the in-game HUD into five zones. U3 turns Play's list into map cards and a car choice.
