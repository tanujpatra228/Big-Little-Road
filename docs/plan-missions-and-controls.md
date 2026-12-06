# Plan: two-player missions, controls cleanup, a new yard every run

Status: **approved for planning, not started** (waiting for "start").
Single-player play moves to a future **career mode**, which is not part of this plan.

Work ships in three deploys, in this order:

1. **Phase 1, two players only.** Every mission needs 2 players. Small and quick.
2. **Controls.** Instant R reset, a quiet car hotbar, tools as counters in the bottom-right corner, cones removed.
3. **Phase 2, scenarios.** A new yard every run, drowning, Dead Signal and Mud Bog rebuilt for two.

Each deploy follows the usual routine: type checks (client and worker), `vitest`, `npm run build`, `scripts/ci-e2e.sh`, then push the dev branch and `main`, and check the GitHub Actions run.

Current state of the code:

- **Live:** commit 148d0fa. Tutorial, solo versions, Rock Crawl removed.
- **Dev branch only:** commit f9ca731, Phase 2 work in progress. It has the scenario generator, the seed, and the rebuild helpers, plus new Dead Signal and Mud Bog definitions that the client does not use yet. Its unit tests are not updated, so it must not reach `main` as it is.

---

## Engineering standards for this work

These apply to every deploy, and each is checked before the deploy goes out.

1. **Rules are pure, drawing is thin.** Game rules live in `src/shared/` with no `three`, DOM or Rapier imports: `toolbox`, `scenario`, `drown`, `bot`, `mission-logic` and the reset choice. Those are what the unit tests cover. The client controllers in `src/client/game/` only read the world, call the pure rules and apply the result. The room runs the same shared code, so there is one truth.
2. **`main.ts` stops growing.** It is 1,146 lines and holds too much wiring. New features come in as modules with their own deps interface, and each deploy moves some wiring out:
   - **Mission flags:** each mission controller owns its flags through a `flags(): Record<string, () => boolean>` method. `DeadSignalController`, `BotController`, the Tutorial's `LearnTracker` and the plank all do this. `MissionController` merges them. The flag table in `main.ts` goes.
   - **Yard rebuild:** all of it lives in `ScenarioWorld`, with renderer, physics, grass and scene handed in. `main.ts` only calls `apply` and `clear`.
   - **HUD widgets:** `Hotbar` and `ToolTiles` are standalone components with typed props and callbacks, and import nothing from the game.
3. **One way to do each thing.** Today `mud.ts` writes `vehicle.driveScale` directly, and drowning would add a second writer. Instead, mud, drowning and the radio signal all implement one interface: `DriveLimiter { driveFactor: number; banner: string | null; priority: number }`. A small `combineLimits(limiters)` multiplies the factors and picks the banner with the highest priority. A new hazard then means a new limiter, not edits in three places.
4. **Reuse before writing new.**
   - One `DeadCar` view (looks `LOST_CAR` and `MUD_BOT`) for the lost car and the bot.
   - One `addShapes` for every static collider: `createPhysicsWorld`'s scenery loop is changed to use it, removing the copy that exists now.
   - The winch's `chooseTarget` gets the bot as just another hookable.
   - Scenario situations are a registry (`SITUATIONS: Record<Situation, Place>`), so a new situation is one function.
5. **Named constants per feature, no magic numbers.** For example `BRIDGE`, `PIT_DEEP`, `LOST_BAND`, `DROWN`, `BOT` and `RESET_COOLDOWN`, each next to its rules and used by both the code and the tests.
6. **Wire and save formats tolerate the old shape.** Every change to what the room saves or sends reads the previous shape safely (`fromWire`, `restore`), with a test for it.
7. **Types do the checking.** TypeScript strict throughout, unions instead of loose strings (`ItemKind`, `Situation`, the bot's phases), and no `any`.
8. **Tests come with the code.** Every new pure module gets its own test file. Each changed protocol or room behaviour gets a room test and a net smoke check, and UI gets a Playwright check in the e2e run.
9. **Review before each deploy.** I review the whole diff for duplication, dead code and anything left behind by removals (for example cone code, `FLIP_RESET_SECONDS` and the solo stages), then run the full deploy routine.
10. **No new dependencies.** Everything is built with what the project already uses.

---

## Deploy 1: every mission needs two players

### Why
Missions are co-op puzzles. Single player gets career mode later. A mission must also *need* the second car (see Phase 2), not just allow it.

### Changes

| File | Change |
|---|---|
| `src/shared/mission-logic.ts` | Remove `MissionDef.solo`, `MissionState.solo`, `MissionInfo.solo` and `stagesOf()`. `settle`, `report` and `toInfo` read `def.stages` again. New signature: `startMission(def, now, by, rulesBefore = null, seed?)`. `seed` is kept: Phase 2 uses it. |
| `src/shared/missions.ts` | `tutorial`, `deadsignal` and `mudbog` all get `minPlayers: 2`, and their `solo` blocks are deleted. The Tutorial keeps the controls stage (`learn-drive`, `learn-hop`, `learn-boost`, `learn-drift`), then `plank-held`, `plank-ramp`, `reach-terrace`. Until Deploy 3, Dead Signal and Mud Bog go back to the definitions that are live now, so this deploy doesn't depend on Phase 2. |
| `src/shared/net/room-logic.ts` | `beginMission` drops the `players.size === 1` argument. The existing refusal "`<name>` needs 2 players." now covers every mission. |
| `src/client/game/missions.ts` | `stagesOf(def, info)` becomes `def.stages`. The start toast loses " (solo)". |
| `src/client/main.ts` | Remove the `plank-hooked` flag. |
| `src/client/ui/coop-panel.ts` | No change. With one player, each mission's Start already reads "needs 2 players" and is disabled. |

### Tests

| File | Change |
|---|---|
| `tests/room-logic.test.ts` | Remove "one player alone gets the solo version". The "crew too small" case starts `tutorial` with `crew(1)` and expects "Tutorial: The Terrace needs 2 players." |
| `tests/mission-logic.test.ts` | Remove the `solo versions` describe. |
| `tests/mission-defs.test.ts` | Dead Signal: `minPlayers` 2, no `solo`. New check: every mission in `MISSIONS` has `minPlayers === 2`. |
| `scripts/net-smoke.mjs` | The 1-player refusal starts `tutorial`. |

### Docs
- `docs/features/missions.md`: every mission is for two; single player is coming in career mode; remove the solo paragraph.
- `docs/playtest-missions.md`: section 1 says alone, every mission is greyed out. The Tutorial and Dead Signal sections say 2 players.

---

## Deploy 2: controls

### 2a. R puts you back on your wheels at once

**Today:** in `main.ts`, R only works after the car has been flipped for `FLIP_RESET_SECONDS` (10 s, in `physics/vehicle.ts`). The HUD shows a countdown (`hud.ts`: "reset in Ns (R)").

**New behaviour:**
- **Tap R on land:** `vehicle.resetUpright()` puts the car upright where it is.
- **Tap R underwater** (from Deploy 3): superseded by the R rework: a tap repairs (faces the camera), a hold respawns at the map's respawn point. There is no dry-spot return any more.
- **Every reset** calls `missions.reportReset()`, so a mission loses its "no resets" star.
- **In a race:** no change, R goes back to the last gate with the penalty (`raceCtl.resetToGate`).
- **1.5 s cooldown** between resets, so a double tap doesn't cost two resets.

**Files**

| File | Change |
|---|---|
| `src/client/physics/vehicle.ts` | Remove `FLIP_RESET_SECONDS` and `resetSecondsLeft`. Keep `flippedFor` and `isFlipped`; the rescue code still uses them. |
| `src/client/main.ts` | R handler: remove the flipped check. Add `resetCooldownUntil`. Choose between upright and the dry spot. The `debug` and `tune` exceptions go: they're no longer needed. |
| `src/client/ui/hud.ts` | The flipped banner becomes "Flipped. Press R, or a teammate can roll you back over". |
| `src/client/ui/key-hints.ts` | New hint `{ id: 'reset', key: 'R', label: 'back on your wheels' }`, shown only while flipped or drowned. |
| `src/client/ui/controls-sheet.ts` | The R line: "Back on your wheels (out of the water to dry ground). Costs a reset in a mission." |
| `src/client/game/rescue.ts` | No logic change. A flipped car no longer sends the "tow me" ping automatically (it's instant to fix now); stuck in mud and drowned still do. |

**Tests:** a small pure helper `resetAction({ racing, drowned, cooldownLeft })` returns `'gate' | 'dry' | 'upright' | null`, with unit tests.

### 2b. Quiet car hotbar, bottom centre

**Today:** cars are switched with keys 1 to 4 and from the pause menu. There is no car bar on screen. (Settled: whatever bar was at the top, the new one replaces it at the bottom.)

**Goal:** a subtle bar for changing car (transforming), never distracting. Small car pictures with their number key, at the bottom centre.

**New:**
- **Layout:** four small slots (about 52 by 40 px) at the very bottom centre. Each shows a **picture of the car**, drawn from its 3D model, with its key number in the corner.
- **Quiet:** 45% opacity, no names, a thin outline on the current car.
- **Lights up when it matters:**
  - full opacity for 2 s after a switch, or while the mouse is over it;
  - mixed race: a sweep over the slots for the change cooldown;
  - class race: the other cars greyed out.
- **Arranging:** drag one slot onto another to swap them. Number keys follow the slots. The order is saved per player, and Settings gets a "Reset car order" button.
- **On the Moon:** the slots show the lunar rovers.

**Files**

| File | Change |
|---|---|
| New `src/client/render/car-thumbs.ts` | `carThumbs(renderer, specs): Promise<Record<CarRole, string>>`. Builds each `CarMesh` in a small scene with its own light, renders a 3/4 view once into a 128 by 96 render target, reads it back to a canvas, and returns data URLs. Cached per map kind (Earth or Moon). About 4 renders at load. |
| New `src/client/ui/hotbar.ts` | `Hotbar` class: DOM slots, `setCurrent(role)`, `setLocked(roles)`, `setCooldown(frac)`, `flash()`, drag to swap with `onReorder(order)`, click with `onPick(role)`. |
| `src/client/settings.ts` | New `carOrder: CarRole[]` (validated: a permutation of `CAR_ORDER`, else the default). |
| `src/shared/cars.ts` | `CAR_KEYS` and `CAR_KEY_LABEL` stay as the defaults. New `keyForSlot(i)` gives Digit1 to Digit4. |
| `src/client/main.ts` | The car-switch loop reads `settings.carOrder[i]` for `Digit(i+1)`. Wire up the `Hotbar`. The pause menu's `cars()` uses the same order. |
| `src/client/ui/hud.ts` | Bottom-centre prompts move up about 56 px so they sit above the hotbar. |
| `src/client/ui/key-hints.ts` | The "1 to 4: change car" hint stays as it is. |

**Tests:** `settings` validation of `carOrder`. A Playwright check in the e2e run: four `.hotbar .slot` elements with images, and pressing 2 makes slot 2 current.

### 2c. Tools: counters in the bottom-right corner, only what the mission needs, no cones

**Today:**
- `shared/toolbox.ts` has six slots (`DEFAULT_SLOTS`: 2 beacons, 2 stakes, 2 cones) and keys 5 to 9 and 0 (`TOOL_KEYS`).
- `ui/toolbox-bar.ts` draws a bar at the bottom centre.
- The room drops items by slot index.

**New:**
- **Counts, not slots:** the box holds a count per kind, `{ beacon: 2, stake: 2 }`.
- **Cones removed** until a mission needs them.
- **Only the running mission's tools** are on screen and usable. Free roam and the Tutorial show none.
- **Tiles in the bottom-right corner**, just above the controls: one tile per kind with an icon and a big count (×2, ×1, greyed at ×0). The tile pulses when the count changes.
- **Keys:**
  - With one kind, **E** drops it.
  - With two kinds (a future mission), **5** and **6** pick the kind, or click its tile, and E drops it.
  - **X** picks the nearest one back up (count goes up).
  - Keys 7 to 0 are freed.
- **The controls hints get smaller** (13 px to 11 px, slightly faded) and stay bottom right, under the tiles. The top-left corner is the mission checklist and race panel, so the hints don't move there.

**Data and protocol**

| File | Change |
|---|---|
| `src/shared/toolbox.ts` | `ITEM_KINDS = ['beacon', 'stake']`. `Tools = { box: Record<ItemKind, number>; placed: Placed[]; next: number }`. `newTools(start = { beacon: 2, stake: 2 })`. `dropItem(t, kind, at, by)` with errors `'empty' \| 'full' \| 'not-allowed'`. `pickUp(t, id)` adds 1 back to its kind, never above the start count. Wire form `s: 'b2s2'` (letter and count). `fromWire` tolerates the old 6-letter form, so an old saved room isn't broken. Remove `SLOTS`, `TOOL_KEYS`, `TOOL_KEY_LABELS`, `DEFAULT_SLOTS` and `'bad-slot'`. |
| `src/shared/net/protocol.ts` | Client message `{ type: 'tool', op: 'drop', kind: 'beacon' \| 'stake', x, z, yaw }` replaces `slot`. The parser checks `kind` against `ITEM_KINDS`. |
| `src/shared/missions.ts` | `MissionDef.tools?: ItemKind[]`: Dead Signal `['beacon']`, Mud Bog `['stake']`. |
| `src/shared/net/room-logic.ts` | `toolMessage`: refuse a drop whose kind isn't in the running mission's `tools` ("This mission does not use that."). `restore()` reads the new `box` shape, and an old shape becomes `newTools()`. A mission start still refills the box. |
| `src/client/game/tools.ts` | `selected: ItemKind \| null`, set from the mission's tools (`setAllowed(kinds)`). `drop()` sends the kind. `prompt()` unchanged. |
| `src/client/render/placed-objects.ts` | Remove the cone parts. |
| Remove `src/client/ui/toolbox-bar.ts` | |
| New `src/client/ui/tool-tiles.ts` | Bottom-right tiles: `render(allowed, box, selected)`, click to select. |
| `src/client/ui/key-hints.ts` | 11 px, `opacity: .8`. New hints "E: drop a `<tool>`" and "X: pick up", shown only while tools are on screen. |
| `src/client/main.ts` | Replace `ToolboxBar` with `ToolTiles`, and `TOOL_KEYS` handling with 5 and 6 only when two kinds are allowed. Show the tiles only while a mission with `tools` runs. |

**Teaching (text only in this deploy)**
- Dead Signal's first objective: "E drops a beacon (you have 2). Each one carries the radio 30 m. Lay them toward the red beam."
- Mud Bog's objective text: "Stuck yourself? E drops a stake on firm ground; the Hauler winches to it (Z)."

**Tests**

| File | Change |
|---|---|
| `tests/toolbox.test.ts` | Rewrite for counts: drop lowers the count, pick-up restores it and never exceeds the start, the wire round trip, old wire tolerated. |
| `tests/room-logic.test.ts` | Toolbox section uses `kind`. New: a kind the mission doesn't list is refused; free roam refuses drops. "Starting a mission gives a full box" expects `{ beacon: 2, stake: 2 }`. |
| `tests/net-protocol.test.ts` | Drop by kind; a bad kind is rejected. |
| `tests/signal.test.ts`, `tests/f1.test.ts` | Update any `DEFAULT_SLOTS` or slot use. |
| `scripts/net-smoke.mjs` | Toolbox section: welcome `s === 'b2s2'`, drop by kind, counts after drop, pick-up and hibernation. |

**Docs:** `docs/features/toolbox.md` (counts, mission tools, no cones), `docs/features/README.md`, `docs/ui-flow.md` (HUD corners), `docs/playtest-missions.md` (toolbox section).

---

## Deploy 3 (Phase 2): a new yard every run

### 3.1 Seed per run (already written on the dev branch)
- `mission-logic.ts`: `MissionState.seed` and `MissionInfo.seed`.
- `room-logic.ts` `beginMission`: the seed is an FNV-1a hash of `` `${code}:${now}` `` (never 0).
- It is saved with the mission, so it survives the room going to sleep, and it reaches late joiners in the welcome.

### 3.2 Scenario generator (already written: `src/shared/scenario.ts`)
- **`scenarioFor(missionId, seed, terrain, obstacles?)`** returns `Scenario { ponds, bridges, pits, pads, items, deadCar?, bot?, shore? }`, or null for missions without one (the Tutorial). Same seed, same scenario, on every machine.
- **`yardObstacles(terrain)`** collects what new things must avoid:
  - every base scenery footprint (`sceneryFor`), the hose, `YARD_PADS`, 16 m round the spawn, the terrace, the plank start;
  - the zone circles (rock, pond, mud, sand, woodpile), kept separately so a situation may use one;
  - the boulders (`generateBoulders`).
- **Dead Signal situations**, tried in random order; the car is always 58 to 88 m from the base:
  - `island`: a pond of radius 9 to 11.5 with a 3.8 m island, and a bridge in from a random side.
  - `pen`: 14 hay bales in a 6.5 m ring, the gap facing away from the base.
  - `bog`: a stamped pit of radius 8 to 9.5. The deep part is 45% of the radius; the charge reaches 9 m.
  - `hill`: on the woodpile.
  - `rocks`: among the boulders, at least 2.6 m clear of each.
- **Mud Bog:** in 65% of runs a new pit (radius 7.5 to 9.5) 24 to 64 m out; otherwise a spot in the old bog. The shore flag is 9 to 15 m past the pit's edge.
- **Every run:** 1 to 2 decor ponds with a bridge across, and in 70% of runs a row of 2 to 4 hay bales.
- **Helpers:**
  - `stampScenario(terrain, sc)` edits heights and ground types in place: ponds to `WATER_LEVEL - 1.5`, islands, pits, flat pads under bridge ends.
  - `scenarioShapes(sc)`: deck and rail boxes, plus hay bale colliders.
  - `bridgeAt`, `deepPits`, `scenarioClearings`.
- **Measured:** the generator takes about 0.6 ms per scenario plus about 15 ms for `yardObstacles` (computed once). All 5 situations appeared across 200 seeds; none failed.

**Change for two players:** at least half the lost-car spots must sit beyond what the base plus two beacons can cover (about 76 m), so the Relay has to be parked as a link. Add a `needsRelay` preference to `ring()` and choose the band from the seed.

### 3.3 Rebuilding the yard in place

**Already written:**
- `physics/world.ts`: `PhysicsWorld.ground`, `replaceGround(pw)`, `addShapes(pw, shapes)`.
- `render/terrain-mesh.ts`: `disposeTerrainMesh(group)` (frees the baked colour too).
- `render/grass.ts`: `Grass.regrow(extraClearings)`.
- `render/scenario-view.ts`: `ScenarioView` draws the bridges, bales and shore flag.

**To write:**
- **New `src/client/game/scenario-world.ts`:**
  - Constructor: keeps `Float32Array` and `Uint8Array` copies of the original heights and ground types, and works out `yardObstacles` once.
  - `apply(id, seed)`, skipped when the key is unchanged:
    1. Copy the originals back.
    2. `scenarioFor`, then `stampScenario`.
    3. `replaceGround`, then remove the old scenario colliders and add the new ones.
    4. Rebuild the terrain mesh, `grass.regrow(scenarioClearings(sc))`, swap the `ScenarioView`.
    5. If our car is below the new ground, `placeAt` it on top.
  - `clear()` does the same with no scenario.
  - `current: Scenario | null` for the other controllers.
- **Bridges are firm ground:** `pw.terrain` becomes `{ ...terrain, surfaceAt: (x, z) => bridgeAt(sc, x, z) ? Surface.Tarmac : terrain.surfaceAt(x, z) }`. The vehicle reads its ground type from `pw.terrain`.
- **`main.ts`:**
  - `terrainGroup` becomes a variable that can be replaced.
  - `perf.attachTerrain` gets a wrapper that reads the current bake.
  - `scenarioWorld.apply(info.id, info.seed)` runs on welcome and on every mission message; `clear()` runs when the mission is null.
  - A "Rearranging the yard..." toast while it rebuilds.
- **Cost:** the rebuild is measured with `performance.now()`. If it goes over 300 ms, the grass regrow moves to the next frame.

### 3.4 Drowning

**Rule:**
- **Submerged:** the top of the car body is below the water surface (`body.y + spec.half.y < WATER_LEVEL`).
- **While submerged, the electronics are off:** `driveScale = 0`, nitro and jump off, engine sound cut, the Hauler's winch unusable. The car only coasts.
- **Carried through:** a car that leaves the water before stopping is fine.
- **Drowned:** coming to rest while submerged (below 0.6 m/s for 0.8 s) latches drowned.
- **Pulled out:** on dry ground and not submerged, it dries for 2 s, then works.
- **Ways out:**
  - the teammate's Hauler winch, which already pulls a player's car through physics;
  - R, which goes to the last dry spot and costs a reset (Deploy 2a).
- **Ping:** drowning sends the "tow me" ping once.

**Files**

| File | Change |
|---|---|
| New `src/shared/drown.ts` | `DrownState` (pure): `update(dt, { submerged, speed, dry, x, z, yaw })` returns `'drowned' \| 'revived' \| null`. Fields `drowned`, `dryTimer`, `lastDry` (updated every 0.5 s while on dry ground and not drowned). |
| New `src/client/game/drown.ts` | `DrownController`: reads the vehicle each frame and exposes `driveFactor`, `banner` ("DROWNED: electronics off. Get winched out by the Hauler (Z), or press R for dry ground") and `lastDry`. |
| `src/client/game/mud.ts` | Stop writing `vehicle.driveScale` directly. Expose `driveFactor`; `main.ts` sets `driveScale = mud.driveFactor * drown.driveFactor`. |
| `src/client/physics/vehicle.ts` | A `powered` flag. When false: no nitro, no jump, zero drive. |
| `src/client/game/winch.ts` | `toggle()` refuses while our own car is drowned: "Your winch is dead in the water". |
| `src/client/audio/game-audio.ts` | The engine sound goes quiet while unpowered. |
| `src/client/main.ts` | Wiring, banner priority (drowned before stuck in mud), and R's dry-spot path. |

**Applies everywhere (decided):** free roam, missions and races, in every deep water: scenario ponds, the existing big pond, deep water on drawn tracks. The paddling pool is too shallow. In a race, R still goes back to the last gate, which is always on dry ground.

### 3.5 Dead Signal for two

- **Stages:** `link` (`far-linked`), `reach` (`reach-dead`, now a **flag**: a car within 6 m of the scenario spot), `revive` (`car-revived`).
- **Why it needs two:**
  - spots beyond about 76 m need the Relay parked as a link, plus beacons;
  - the island and the pen force a route;
  - deep water around the island punishes a missed bridge.
- **`src/client/game/deadsignal.ts`:**
  - `DeadCar` (already rewritten) is placed with `moveTo(x, z, yaw, sink)` at the scenario spot, sunk 0.35 m in the bog situation, with its 7 m red beam.
  - `onCharge` measures distance to the scenario spot.
- **`main.ts` flags:**
  - `far-linked`: `signal.strengthAt(spot) >= 0.25`.
  - `reach-dead`: distance to the spot of 6 m or less.
- **`celebrate()`:** for `dead-car` and `mud-shore`, fireworks fire at the scenario position.
- **Start toast:** the situation's hint, for example "It went quiet on an island in a pond. Find the bridge."

### 3.6 Mud Bog for two, with a stuck bot

- **Stages:**
  1. `find`: `bot-found`, a car within 14 m.
  2. `hook`: `bot-hooked`, a winch on `bot`.
  3. `free`: `bot-free` (out of the deep part) **and** `relay-charged` (the Relay charged during a bot winch).
  4. `shore`: `bot-ashore`, plus `all-shore` (both cars within 8 m of the flag).
- **Why it needs two:** the bot's dig plus the reel costs more than one full battery (10 s of winching), so the second player must bring the Relay and charge (B) mid-pull.
- **New `src/shared/bot.ts`** (pure): `BotState { x, z, yaw, phase: 'stuck' | 'reel' | 'tow' | 'ashore', dig, towBy }` and `stepBot(state, dt, winch, tow, shore)`.
  - **stuck:** `dig` rises only while a powered winch is hooked (14 s of pull in total, about 1.4 batteries); the bot creeps toward the Hauler.
  - **reel:** 4 m/s toward the Hauler; hitches at 5.5 m.
  - **tow:** follows on a 5.5 m rope behind `towBy`; back to reel if that car stops being a Hauler.
  - **ashore:** within 5 m of the flag.
- **Room (`room-logic.ts`):**
  - `bot` as a winch target is allowed only while Mud Bog runs (written); bot winches stop on abort, completion and Back (written).
  - New: when a Relay charges while a bot winch runs, the room records `relay-charged` itself (no client report needed).
- **`src/client/game/winch.ts`:**
  - `bot: () => Pt | null` dependency; the bot is a hookable car target in `chooseTarget`.
  - The cable draws to it, and the bot never pulls our car.
  - When the bot hitches, the Hauler's client stops the winch and toasts "Hitched! Tow it to the green flag".
  - `powered(now)` getter.
- **New `src/client/game/bot.ts`:**
  - `BotController` draws `DeadCar` with the `MUD_BOT` look and runs `stepBot` each frame from the winch messages and poses.
  - Late joiner past stage 2: the bot is placed on tow behind the nearest Hauler.
- **`src/shared/mud.ts`:** `inDeepMud(x, z, pits)` covers `DEEP_MUD` plus `deepPits(sc)`.
- **Removed:** the old flags `car-stuck`, `winch-on`, `freed-by-winch` and `MudController.freedByWinchLatch`.

### 3.7 Tests (Deploy 3)

| File | What |
|---|---|
| New `tests/scenario.test.ts` | The same seed gives the same scenario. Over 200 seeds: nothing overlaps existing scenery or the spawn; the lost car is 58 to 88 m out; reachable with two beacons plus one Relay (`signalAt`); at least 40% need the Relay; the shore is firm ground; stamped pits are Mud, ponds Water; bridge ends sit on their pads. |
| New `tests/drown.test.ts` | A car that carries through doesn't drown; coming to rest submerged does; throttle does nothing while drowned; it revives only after 2 s dry; `lastDry` only updates on dry ground. |
| New `tests/bot.test.ts` | Digs only with power; reel, hitch, rope length, ashore; drops the tow when the Hauler changes car. |
| `tests/winch-physics.test.ts` | After `stampScenario` and `replaceGround`, a ray finds the new pond floor; a car in the pond comes to rest submerged; a 7 m/s² pull brings it out. |
| `tests/room-logic.test.ts` | `bot` refused outside Mud Bog; bot winch stopped on abort and completion; `relay-charged` only during a bot winch; seed present and kept by `restore`. |
| `tests/mission-defs.test.ts` | New Dead Signal and Mud Bog stages, all flags, `tools` lists. |
| `scripts/net-smoke.mjs` | Mud Bog: start, hook `bot`, charge, flags; Dead Signal flags. |

### 3.8 Docs (Deploy 3)
- New `docs/features/scenarios.md`: the seed, the situations, the stamping, the rebuild, and how to add a situation.
- `docs/features/drowning.md`: the rule, the ways out, the constants.
- Updates to `dead-signal.md`, `winch-and-mud.md`, `missions.md`, `playtest-missions.md` and `README.md`.

---

## Risks and what I'll do about them

| Risk | Handling |
|---|---|
| The yard rebuild causes a short freeze at mission start | Measure it; behind a toast; split the grass regrow onto the next frame if over 300 ms. |
| The bot's position differs slightly between screens | Progress only comes from flags; the rope pulls each copy to the same Hauler. |
| Drowning feels harsh in free roam | Drowning is on everywhere (decided). Instant R to the dry spot is the way out when no Hauler is near. |
| Ponds don't read as deep | Dirt banks plus the existing water plane; check in a playtest and darken deep water if needed. |
| Old saved rooms with the 6-slot toolbox | `fromWire` and `restore` fall back to a fresh box. |
| The car pictures cost load time | 4 small renders once per map kind; cached. |

## Decisions
1. **Car bar:** a new subtle hotbar at the bottom centre, with small pictures of the cars and their number keys, for changing car. Quiet by default (45% opacity, no names), full opacity only briefly after a switch or on hover. No top bar.
2. **Drowning:** on everywhere: free roam, missions, and drawn tracks with deep water.

## Not in this plan
- Career mode (single player).
- New missions that teach the tools one at a time; after them we decide whether tools deserve a more visible place.
