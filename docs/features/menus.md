# Menus, the HUD and solo setup (U1 to U3)

The first three steps of `docs/ui-flow.md`. The page no longer opens straight into the backyard.

## What there is

- **Title** (`/`): the game's name over a live scene (the four cars in an arc on the backyard patio, the camera drifting round them; no physics, no network). Buttons:
  - **Continue**, when you have played before: the map, the mode and the car you were last in (remembered in `blr-last`).
  - **Play**: the solo setup below.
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
| `?map=<id>` | Loading, then the game on that map. `&mode=trial` for a time trial, `&car=<role>` for the car. |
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
| Top right | The room chip: code, drivers, ping. Alone it reads "Map and friends". Click it or press Tab for the room box, which in a room is the Lobby (below). |
| Bottom left | The car: team links, gear, signal, nitro, the car you are in (with its colour) and the ground, speed. One stack, so a hidden line leaves no gap. |
| Bottom right | At most three keys that matter now, then "Esc menu". |

- **Key hints** (`src/client/ui/key-hints.ts`, tested): drive, jump and nitro first; the car's own keys (B charge for the Relay in a room, Z winch for the Hauler in a room, G low range); then drift, change car, ping (in a room), orbit camera. In a race, R (back to the last gate) comes first and the car change is hidden. A hint goes once its key has been used two or three times, remembered in `blr-keys-used`, so a returning player sees only "Esc menu".
- **Gone from the HUD:** the four car buttons (keys 1 to 4, or the row of cars in Pause), the wall of every key (Controls), the FPS counter (F3), the Sound button (Pause, Sound: volumes and mute; M still mutes).
- **The toolbox** shows on the backyard and in a room, where it is any use.

## Solo setup (U3)

Play walks through three screens over the live scene. Esc or Back goes one step back.

1. **Mode:** Free drive (every map), Time trial (the maps with a course, and your own track), Missions (they need a friend, so this opens Play with friends on the backyard). Each card has a shot from the game: a Scout in the air off the patio, the F1 under the start gantry, the Hauler at the terrace with the plank. They are rendered by the game, not drawn: `scripts/capture-mode-art.mjs` makes `public/modes/*.jpg` (about 50 KB each) and is run again when the look changes.
2. **Map:** a card per map with a top-down picture drawn from the map's own data (no terrain is built): the yard's zones, the field's patches, the Moon's craters, the road of a track in its surfaces with the start line. Tags say Earth or Moon, the lap length and what the map has. Your drawn track is a card too when it makes a road.
3. **Car:** the four cars (the rovers on a Moon map) with bars for speed, off-road and weight and what each is for. The scene's camera swings round to the car you pick, from outside the line-up so no other car is in the way. Click a car to choose it, click it again (or Drive, or Enter) to go.

The choice is a link: `?map=speedway&mode=trial&car=f1`.

**Time trial on the built-in tracks** (new): one lap of the map's race course from the grid, the same panel as the test run on a drawn track. The best time is kept per car (`trial:<course>:<car>` in the records), so changing car during a lap starts the lap again.

## The Lobby (U5)

A room now has a **host** and two states, **lobby** and **live**, kept by the room (`src/shared/net/room-logic.ts`) and saved across a hibernation.

- **The host** is whoever is in the room longest (the creator, at first). When they leave, the job passes to the next longest, and a toast tells the new host. Only the host changes the map, the drawn track, the radio range, the plan, starts and ends races and missions, and calls everyone back. Anyone else asking is told "Only the host (Name) can do that."
- **The lobby** is the room box (Tab, top right), docked over the live map so nobody waits on a load and everyone can still drive about. It shows the code with Copy link, the players with Host or Ready / Not ready, the map (the host's picker, the others see its name), and **Next up**: Free roam, each race course in same car or mixed cars, each mission.
- **Ready and Start.** Everyone but the host presses Ready. The host's Start reads "Waiting for Bo, Cy" until all are ready. A new plan asks everyone to ready again. Start starts the race or mission for the whole room (a refusal, like two kinds of car in a same-car race, goes to the host and the room stays in the lobby) and the box closes.
- **Back to the lobby.** A race or mission started from the lobby brings the room back when it ends: the last car home, or the mission done or ended. Free roam stays until the host calls everyone back (the box, or Pause, Back to the lobby). The lobby opens itself on the way back, with the race results card still up and a line saying who won.
- **A new map is a new session:** back in the lobby with Free roam.
- **Drop-in:** someone joining a room that is live goes straight into the game; joining one in its lobby opens the lobby.

Tests: room logic (13 new: host, ready, refusals, plan checks, Start waiting, a race from the lobby that comes back when finished, a refused start, Back, a new map, a leaver, hibernation), protocol (2), and `scripts/net-smoke.mjs` against the real Worker (host-only rules, map and race end, a lobby round trip with a 14 s sleep in the middle, the host passing on).

### A quiet lobby while you drive

- The box is compact: the code with Copy link and Leave on one line, one line per player, small section labels.
- While your car is moving the box fades to a third and the chip dims. Hover it (or tab into it) and it is back.
- Once the room is playing, the chip shrinks to a small faint pill with just the code and the driver count, and a race start closes the box so the lights have the screen.
- A mouse click in the box hands the keys back to the car, so W drives instead of pressing Ready again.

## Settings (U4)

From the Title (Settings) and the Esc menu (Settings, which replaced the Sound box). Saved in the browser as `blr-settings` (`src/client/settings.ts`, tested), and every change applies at once.

| Group | Options |
|---|---|
| Graphics | Quality: Auto (the existing ladder), Low or High (pinned; a `?quality=` link still wins). Show FPS (a small readout under the room chip). |
| Camera | Distance: Near, Normal, Far (6, 7.5, 9.5 m). Speed effects: the view widening and dropping back with speed and nitro; off for reduced motion. |
| Gameplay | Speed in km/h or mph. Key hints on or off, and "Show all" brings back the hints you have learned. |
| Accessibility | Larger text: the HUD, panels and menus at 120%, the 3D view untouched. |
| Sound | The volume sliders and mute, the same ones as before. |

Controls (Title and Esc) gained Tab for the room box. Key rebinding, invert orbit and colour-blind gate colours are not built yet.

## Create: My tracks (U6)

Create on the Title (and Draw in the room box) opens **My tracks** (`?editor`) over the title scene; the editor itself is `?editor&edit`.

- **My tracks** is a library of every track you draw, up to 40, newest first (`blr-tracks`, `src/client/game/track-library.ts`, tested). The single drawing from before is moved in as the first track the first time the page loads, then the old key is removed.
- Each card has a top-down picture, the name, Earth or Moon, the length, Circuit or Sprint, and whether it has been driven to the end (with the best time). **Edit**, **Drive**, **Share** (copies the link once a lap is finished; until then it says why), **Copy** (a duplicate to change) and **Delete** (asks first). **New track** opens an empty editor; the track is only kept once you draw.
- **Shared with me** lists tracks that reached you by link or in a room (`blr-shared`, up to 20): **Drive**, **Edit a copy** (a new track in My tracks; yours are never replaced, so the old "it replaces your drawing" question is gone), **Remove**.
- **The editor's top bar:** back to My tracks, the name, Drive it, Share. The tools stay on the side.
- **Play, Map** shows each of your tracks that makes a road as its own card. "Your track" in a game is the one last opened.

## Next

U7: gamepad menus, transitions and sounds, phone layout.
