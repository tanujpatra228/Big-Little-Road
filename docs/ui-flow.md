# Game flow and screens

A design for how the game is entered, set up, played, paused and left. It replaces "the page opens straight into the backyard with every control on screen at once".

## 1. What is wrong today

- **No front door.** The page boots straight into the backyard. There is no title, no choice of what to play, no loading screen.
- **Everything is always on screen.** Car buttons (top centre), a Sound button (top left), the room panel with map picker, Draw, My track, Edit copy, missions, races and the radio rule (top right), an FPS counter, a two-line wall of every key in the game (bottom right), the speed, surface, nitro and signal (bottom left), the toolbox (bottom centre), and a mode panel (top left) that is a mission, a race or a test run depending on what is going on.
- **Setup happens inside play.** Picking a map reloads the page from a dropdown in a side panel. Races and missions start from the same panel.
- **Hidden features.** The editor is a small "Draw" button. Settings exist only as URL flags (`?quality`, `?perf`, `?tune`).
- **No pause.** Esc does nothing. There is no way back to a menu.

## 2. Principles

1. **Menus before the world, HUD during it.** Setup (mode, map, car, friends) happens on menu screens. In play the screen shows only what helps you drive right now.
2. **Three clicks to drive.** Title, Play, Drive (with remembered choices). A returning player is one click from the car.
3. **Links still land you in the right place.** A room link or a track link skips the menus it does not need.
4. **Contextual controls.** Show the 2 or 3 keys that matter for this car, this place, this moment. The full list lives in Controls.
5. **One place per thing.** One toast area, one mode panel, one room chip, one speed cluster.
6. **Keyboard, mouse and gamepad.** Every menu can be driven with arrows, Enter and Esc as well as a mouse.

## 3. The flow

```
                         +--------------------+
     page load --------> |   TITLE (live 3D)  | <------------------------------+
                         +--------------------+                                |
                           |    |    |    |   \                                |
                Play solo  |    |    |    |    \ Settings / Controls / Garage  |
                           v    |    |    |                                    |
                     MODE SELECT |    |    +--> CREATE: My tracks --> EDITOR --+--> test run (game)
                           |    |    |
                           v    |    +--> Play with friends --> ROOM: create / join
                      MAP SELECT |                                   |
                           |    |                                    v
                           v    |                                 LOBBY  <-----------+
                      CAR SELECT|                                    |  start          |
                           |    |                                    v                 |
                           v    |                                 LOADING              |
                        LOADING |                                    |                 |
                           |    |                                    v                 |
                           v    |                                 IN GAME ---> RESULTS-+
                        IN GAME <---------------- Esc ----------> PAUSE ---> Leave ----> TITLE
```

Deep links:

| Link | Lands on |
|---|---|
| `/` | Title |
| `/?room=ABCD` | Name prompt (first time only), then the room's Lobby, or straight into the game if a session is already running there |
| `/?track=CODE` | A track card: name, length, preview, best time. Buttons: Drive it, Race it with friends, Edit a copy |
| `/?editor` | Create (My tracks) |
| `/?map=...` | Kept for tests and for "Leave to the same map": skips to Loading |

## 4. The screens

### 4.1 Title

The game's name over a live scene: a car on a slowly turning plinth, or the camera drifting over the last map played. Light: no physics, few cars, so it is fast on any machine.

- **Play** (solo)
- **Play with friends**
- **Create** (the track editor and your tracks)
- **Garage** (the cars)
- **Settings**, **Controls**
- Your driver name (editable, the one rooms show)
- Small: version, a "what's new" line

A returning player sees **Continue: Speedway, Scout** as the first button: last map, mode and car, one click.

### 4.2 Mode select (solo)

| Mode | What it is | Where |
|---|---|---|
| Free drive | Drive anywhere, the toolbox, stunts | Every map |
| Time trial | Laps against the clock and your best (later your ghost, 9f) | Maps with a track, and drawn tracks |
| Missions | The co-op puzzles. Listed, but marked "needs a friend" with a button to Play with friends | Backyard |

Racing is for rooms. Solo it is the time trial.

### 4.3 Map select

A grid of cards, each with a small top-down picture drawn from the map's own data (the editor already draws roads this way), the name, one line, and tags: Earth or Moon, track length, which modes it has. Tabs: **Built-in**, **My tracks**, **Shared with me** (tracks opened from links). Locked or unsuitable cards say why ("Missions are in the backyard").

### 4.4 Car select

The four cars side by side (the rovers on a Moon map), turning on plinths, with bars for speed, grip, weight and toughness, and their ability in one line ("Relay: charges the team battery"). The last car is preselected. In a race in a room, a class race fixes the car and this screen says so.

### 4.5 Loading

The map's name, its picture, a tip (one of a list, about the car you picked), and a progress bar while the terrain is built and baked. It hides the moment the first frame is ready.

### 4.6 In game: the HUD

Five zones, nothing else:

```
+---------------------------------------------------------------+
| [mode panel]           [toasts, banners]          [room chip] |
|  race / mission /                                  ABCD  2/4   |
|  time trial                                        ping 40 ms  |
|                                                               |
|                                                               |
|                                                               |
|                      [prompt: "F hook plank"]                 |
| [speed]                [toolbox when relevant]   [hints: 2-3] |
| [nitro][signal]                                  [Esc  menu]  |
| [car icon, surface]                                           |
+---------------------------------------------------------------+
```

- **Top left, mode panel.** One at a time: race standings, the mission, the time trial clock. Nothing in Free drive.
- **Top centre, toasts.** All messages, stacked, one style.
- **Top right, room chip.** Room code, players, ping. Click or hold Tab for the scoreboard and the invite link. Absent when alone.
- **Bottom left, the car.** Speed, nitro, signal, surface, low range, and a small icon of the car you are in (replaces the four car buttons at the top; 1 to 4 still switch, and the Garage and Pause menus show them).
- **Bottom right, hints.** At most three keys that matter now: "Space jump", "Shift nitro", and "B charge" only for the Relay near a team mate. A hint fades after you have used its key a few times. "Esc menu" always.
- **Gone from the HUD:** the Sound button (to Settings; M still mutes), the FPS counter (a Settings toggle), the wall of keys (to Controls), the map picker and room options (to Pause and Lobby).

### 4.7 Pause (Esc)

The world keeps running in a room (others are still driving) and freezes when alone.

- Resume
- Back to the start (time trial) / Restart race (host)
- Change car
- Invite friends (copies the room link; shows the code)
- Settings, Controls
- Leave (to the Lobby in a room, to the Title alone)

### 4.8 Play with friends

- **Create a room.** Makes a code and goes to the Lobby.
- **Join a room.** Four letters, or a pasted link.
- (Later: recent rooms, and friends' rooms.)

### 4.9 Lobby

The room before and between sessions, as an overlay on the live map so it never needs its own load.

- The code, big, with Copy link.
- Players: name, car, ready tick, ping. Up to four.
- **Host** (whoever made the room, passed on if they leave) picks: map (the same cards as 4.3), mode (Free roam, Race class or mixed, a Mission), laps where it applies.
- Everyone picks their car and presses Ready. The host presses Start when all are ready (or after a countdown).
- After a race or a mission everyone returns here with the results on the side.

This is the "garage-door ready-up" of the plan, given a screen.

### 4.10 Results

One layout for a race, a mission and a time trial: places, times, best laps, for a mixed race the scored time, then **Again**, **Lobby** (or **Back to the start** solo), **Leave**.

### 4.11 Create

- **My tracks**: a library of your drawings (the editor keeps one today), each a card with its picture, length, Circuit or Sprint, and whether it has a test run. New, Edit, Duplicate, Delete, Share link.
- **Shared with me**: tracks opened from links. Drive, Edit a copy.
- The editor itself stays as it is, with a top bar: Back to My tracks, the name, Test run, Share.

### 4.12 Garage

The cars to look at, turn and read about, with their abilities and controls. Later: colours and cosmetics (plan step 8).

### 4.13 Settings

Saved in the browser.

| Group | Options |
|---|---|
| Graphics | Quality (Auto, Low, Medium, High), render scale, grass, shadows, show FPS |
| Audio | Master, engine, effects, horn, mute |
| Controls | Key bindings, camera distance, invert orbit, gamepad on/off |
| Gameplay | km/h or mph, show hints, camera shake |
| Accessibility | Reduced motion, colour-blind gate colours, larger text |

### 4.14 Controls

Grouped and illustrated, with the current car's keys first:

- **Driving:** W/S, A/D, Space jump, Shift nitro, C handbrake, R reset
- **Your car:** G low range (Hauler, Relay), B charge (Relay), Z winch (Hauler)
- **Team:** Q ping wheel, H horn, F hook plank, T return plank
- **Tools:** 5 and 6 choose a kind (when two are on offer), E drop, X pick up
- **Camera and system:** V orbit camera, M mute, Esc menu, Tab scoreboard

## 5. How it is built

- **An app shell** with screens as states (title, setup, lobby, game, pause, results), plain DOM over the canvas, like the rest of the UI. One style sheet with shared tokens (panel, button, card) so every screen looks the same.
- **The world is built when you press Play**, not on page load. Changing map still reloads the page (the world is built once per load and that is reliable), now behind the Loading screen, and the page comes back to the right screen from its URL.
- **The title scene** reuses the existing showcase renderer: no physics.
- **Settings** in one module, read at boot and applied live where possible (quality, audio, hints).
- **Input**: one menu navigator (arrows, Enter, Esc, gamepad) shared by every screen.

## 6. Steps

| Step | What | Size |
|---|---|---|
| U1 | App shell, Title, Loading, Pause (Esc), Leave. Deep links keep working. | M |
| U2 | HUD cleanup: the five zones, contextual hints, room chip, car icon; remove the clutter | M |
| U3 | Solo setup: Mode, Map cards with pictures, Car select, Continue | M |
| U4 | Settings and Controls screens (key binding later) | M |
| U5 | Friends: Create or Join, the Lobby with host, ready and Start, Results back to the Lobby | L |
| U6 | Create: My tracks library, Shared with me, the editor's top bar | M |
| U7 | Gamepad menus, transitions and sounds, phone layout | M |

U1 and U2 fix most of what is wrong today and can ship on their own.

## 7. Decisions needed

1. **Who sets up a room.** Recommended: the host (room maker, passed on when they leave). Today anyone can change the map or start a race, which is chaos with four players.
2. **Lobby or drop-in.** Recommended: a Lobby before the first session and between sessions, and drop-in (straight into the game) for someone joining a session already running.
3. **Title scene.** Recommended: live but light (a car on a plinth over the last map). The alternative is a still picture, which loads faster but sells the game less.
