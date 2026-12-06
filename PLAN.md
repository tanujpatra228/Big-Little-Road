# Implementation Plan: Co-op RC Car Browser Game

Source: "Co-op RC Car Browser Game: Design Proposal" (Claude Docs). Name: Big Little Road (decided; the doc's top pick, Underfoot, is dropped). Check the domain and store conflicts before any public asset ships.

## 0. Where we are (read this first)

- **Built and live:** scaffold and deploy; the three cars with surfaces, boulders and the Terrace; jump and nitro; transformation between cars; chase and orbit cameras; rooms, remote cars, the rigid plank and the Terrace puzzle; ping wheel; shared team battery; signal web behind a room switch; procedural audio; toy-diorama art through G3; automatic quality and the F3 panel. Each has a doc in `docs/features/`.
- **Player baseline: two players.** The owner usually tests with one other person. Design for 2 and scale up to 3 or 4 (the same rule the RC Car Rescue doc already states). Anything that needs a third person is a bonus, not the core.
- **Two human gates are still open** (phase 1 with outside testers, week 4 with two real players on the plank at 150 ms). Section 0b is ordered so that nothing expensive depends on a gate that might still fail.
- `propwash-fpv` (the doc's source of reusable modules) was never attached, so the doc's reuse estimates are void: treat everything as built from scratch. Dropped as an action item.
- The MVP in the doc is too big for 12 weeks and one developer. Section 6 pre-decides the cuts.

## 0b. Roadmap in dependency order

This is the order to build in. Each step lists what it depends on (so it can start) and what it unlocks (so it matters). If two steps look independent, the earlier one is cheaper or reduces risk for what follows. The phases in section 2 remain as the original structure; this section supersedes their order where they differ.

**Why this order, in five implications**
1. Every mission implies a **mission runtime** (objectives, rules, stars, restart). Today the Terrace is hard-coded, so nothing after it can be built cleanly until the runtime exists. That makes it step 1.
2. Beacons and winch stakes are both **placeable objects**, and the toolbox is where players carry them. Build placeables once (step 3), then both exist.
3. The winch implies a real **stuck state** in mud (today mud only slows a car) and a **battery spend**. Both come with step 5, after the runtime and the placeables.
4. Drift implies **particles** (smoke, tyre marks). Particles also serve hop dust, mud spray and splashes, so they come first, then drift.
5. Big content (NPC cars, more missions, Free Roam) implies **performance headroom** and **owned-object sync**, so those come immediately before it.

| Step | What | Depends on | Unlocks | Players |
|---|---|---|---|---|
| 0 | Evidence and safety net: two-player playtest kit and the plank gate (human), real-server smoke in CI, rescue-not-reset check, F3 numbers (human) | nothing | decides whether the plank stays, what to optimise, and guards every later server rule | 2 |
| 1 | **Mission runtime:** pure state machine, data-driven definitions, room-held state that survives hibernation, objective HUD, rules set by the mission (radio on or off), checkpoints, stars (complete, time, no resets), restart; the Terrace migrated in as mission 1 | room rules, goals, props (all built) | every mission, the Phase 3 gate, stars, Free Roam progress | 2 |
| 2 | **Rock Crawl:** split vision (only the Scout sees the safe line), an authored crawl line through the rock field, the ping wheel as the voice, and the Hauler's low-range gear | step 1, ping wheel (built) | first real mission that needs both players and fails solo (the Phase 3 gate) | 2 |
| 3 | **Placeable objects and the toolbox:** generic owned props that can be dropped and picked up, synced by the room, surviving hibernation; a shared 6-slot toolbox | step 1, the prop system the plank uses | beacons, stakes, later chargers | 2 |
| 4 | **Dead Signal:** droppable beacons, the Relay topping up battery, the mission turning radio range on, teammates' link status, coverage display | steps 1 and 3, signal web, shared battery (built) | the radio system finally has a job; fixes the parked-Relay problem at 2 players | 2 (Relay plus any) |
| 5 | **Winch and the mud trap:** a real stuck state in deep mud, winch with anchors (roots, stakes, teammate), car trains, spends the shared battery; **Mud Bog Rescue** | steps 1 and 3, the plank's leash code, shared battery | the battery matters; the rescue fantasy | 2 (a player's car is stuck) |
| 6 | **Particles (G4), then drift:** instanced particles keyed to surface (dust, mud spray, splash, tyre marks, hop dust, nitro trail), then the handbrake drift with counter-steer assist that charges nitro | ability framework (built) | feel and feedback for every car; re-measure performance after | any |
| 7 | **Performance headroom (first change built: baked terrain colour, `docs/features/terrain-bake.md`; waits on the owner's F3 numbers for the next):** from the F3 numbers: terrain colour bake, cheaper terrain lighting, fewer blades, smaller shadow window | the owner's F3 numbers, step 6 (particles add cost) | room in the budget for step 8 | any |
| 8 | **Big content:** owned-object sync for NPC cars; the **RC Car Rescue** generator; more missions (Plank Bridge, Egg Delivery, Lawnmower Escape with room-clock hazards, Night Run, the Summit Run expedition); Free Roam (garage-door ready-up, secrets, stunt spots, collectibles); local save and cosmetics | steps 1 to 7 | the Phase 4 gate, adapted to 2 players | 2 to 4 |
| 9 | **Race and tracks** (requested by the owner, so promoted ahead of step 8; see section 0c): a maps system, a race runtime (laps, gates, countdown, results), then three tracks: the Speedway (normal paved), the Dirt Circuit (off-road with jumps and pits) and Rally Cross (paved plus off-road), with a time trial and ghost | step 7 (the terrain bake), mission runtime (pattern), signal and battery rules | a second kind of play for the same cars; the maps system also serves Free Roam later | 1 to 4 |
| 9L | **The Moon** (requested by the owner; section 0e): per-map gravity (1.62 m/s squared), a lunar rover fleet tuned for it, craters and regolith, black sky and Earth, vacuum sound, line-of-sight radio, then missions and a race | step 9a (done); L5 and L6 need the mission runtime and the race steps | a second, very different world that shows what the maps system is for | 1 to 4 |
| 10 | **Hardening and launch:** budget guard ("Co-op is busy"), load and 4-player budget tests, WebRTC for poses, mobile decision, remaining audio and music, domain and trademark check, 5-group playtests, top 10 fixes | everything above | launch | all |

**Parked until their trigger (do not build earlier)**
- Plank polish (the swing-over smoothing): only after the week-4 gate passes. If it fails, the plank is cut and this work would be wasted.
- Hold-to-charge jump: only when a puzzle needs it (for example Egg Delivery ledges).
- Boosted yard crossing (about 6 s): decide after a playtest whether to lower boosted speed or grow the map.
- Real recorded sounds: blocked by network access; audio stays procedural.
- Fenders: revisit with G5.
- Mobile touch controls: designed in step 10, after the core loop is proven.

**Rules for every step:** pure logic first with tests, then wired in; a real two-browser run; a feature doc with its Cloudflare budget note; deploy; the next step does not start until the previous one is verified.

## 0c. Race and tracks plan

**What was asked:** more tracks: an off-road race track with jumps and pits, a normal (paved) race track, and a track that mixes off-road and paved. This is a plan, not built. Nothing here starts until you say so.

**The three tracks**

| Track | Surface | Features | Feel |
|---|---|---|---|
| **Speedway** (normal) | paved all the way | a fast oval with a chicane and a hairpin, kerbs, tyre-wall barriers, a start grid, an optional pit lane | grip, drifting into corners, slipstream-free racing line |
| **Dirt Circuit** (off-road) | dirt, sand, gravel, mud | big and small **jumps**, **pits** (mud pits, a water splash, a ditch you must cross or go round), a rock section, a shortcut with a risk | air, landings, picking the line, the Hauler comes into its own |
| **Rally Cross** (mixed) | starts paved, goes off-road, comes back | a paved straight into a dirt section with a jump and a pit, a paved finish | tyre-grip change at the transitions, which car is best where |

**"Pits" is ambiguous, so the plan covers both**
- **Pits as hazards** (dips full of mud or water, ditches): in the Dirt Circuit. They reuse the mud rules (slowing, and the mud trap in the deep ones).
- **A pit lane** (a stop to refill): on the Speedway and Rally Cross. Stopping in the pit box for about 2 s refills your nitro tank. That gives a race a strategic choice, and it echoes the Relay's charge.
Tell me if you only meant one of them.

**Decision 1: separate race maps, not tracks inside the backyard.** Recommended, for four reasons.
1. A track has to reshape the ground (flat tarmac, ramps, pits). In the backyard that would change every mission, the radio coverage and the rock-field line for everyone, forever.
2. Race maps can be smaller and bare (little grass), which helps frame rate.
3. A track of 450 to 700 m does not fit between the backyard's zones without bulldozing them.
4. The same maps system later serves other places (Free Roam variants, a night map).
The cost: the game assumes one yard in many places (`SPAWN`, `ZONES`, `ROCK`, the radio base, the goals, the boulders). Step 9a moves those into a per-map definition. This is the biggest piece of work in the plan.

**Decision 2: races use personal nitro tanks.** In a room the nitro bar is the shared team battery, which is wrong for racers who compete. A race sets a room rule so each driver has their own tank (missions already set rules and put them back).

**Architecture**
- **`MapDef`** (data): id, size, seed, zones, spawn, grass density, boulders, a list of track features, and which modes it allows. The backyard becomes `MapDef 'backyard'`. The room stores the chosen map (persisted, in the welcome); a client builds the world for it. Switching map reloads the world with `?map=` while keeping the room.
- **Track data** (pure `shared/tracks.ts`): control points, width and surface per segment, jump and pit features, kerbs and barriers, the pit lane, and the start grid. A generator turns it into the centreline, the gates, the terrain shaping (flatten along the ribbon, ramps, pits) and the surface weights. Everything is deterministic from the data, so every browser builds the same track, and the terrain bake paints it for free.
- **New surfaces**: `Tarmac` (grip above paving, tyre marks, no dust) and `Dirt` (between grass and gravel). Kerbs are a thin rumble strip. Barriers are instanced tyre walls with colliders.
- **Race runtime** (pure `shared/race-logic.ts`, like the mission runtime): lobby, countdown (3, 2, 1, go on the room clock), racing, finished. Laps and gates in order; the room checks each gate report is the next one and is not impossibly fast. Positions from laps, gates and distance to the next gate. Results with each lap time. A car sent back to its last gate costs a time penalty. Time travels as `elapsedMs`, like missions, with no clock agreement between browsers.
- **Net**: a few rare messages (ready, gate, finish). Poses are as today. The room cap stays 4 for racing at first: 4 cars at 10 poses a second is about 2 free-plan requests a second, so a 5 minute race is about 600 requests. 8 cars doubles that and waits for the budget guard (step 10).
- **Modes**: **Classic** (first to finish N laps, 2 to 4 players), **Time Trial** (solo or together, with your **ghost** of your best lap, which is a local recording and costs nothing on the network). **Signal Relay** (teams of 2 with the radio rule) stays a later option.
- **Opponents for one or two players**: the ghost first. AI cars wait for the NPC work in step 8.

**Physics risks, and how they are checked**
- Jumps: tests launch every car off each ramp at several speeds and require a landing on the wheels (no flips), the same way the drift and braking tests work. Ramps are tuned from those results, not by eye.
- Lap times per car on each track are simulated, so one car is not hopeless: the Hauler is slow on tarmac but should win a mud pit; the Scout is the opposite. A track note lists the expected order.
- The ramp and pit shapes are heightfield bumps and dips, so the physics collider needs no new object type.

**Steps and size** (S is one sitting, M is two or three, L is four to six; for scale the toolbox was an M)

| Step | What | Size | Needs |
|---|---|---|---|
| 9a | **Maps system**: `MapDef` (size, points, zones, spawn, features), the backyard as the first map, room-held map choice, world built per map including big maps (about 450 m, 513 points, raised position limit), a map picker in the panel | L | terrain bake (done) |
| 9b (built) | **Race runtime**: pure state machine, room integration and persistence, countdown, lap and gate HUD, positions, results, class races and mixed races with class-adjusted scoring, personal nitro rule, reset to last gate | M to L | 9a for map choice, mission runtime as the pattern |
| 9c-0 (built, drift finding open) | **Lap simulator and the drift and boost tuning** (section 0d): scripted drivers on the real physics, lap times per car and per policy, the acceptance rules for a track, par times, and the tuning of the drift's speed loss if the simulator says it is needed | M | 9b, existing cars |
| 9c (built) | **Track generator and the Speedway** (about 1.2 km lap): tracks data, terrain shaping, Tarmac, kerbs, lane lines and start line as ribbons, barriers, start grid, pit lane (refill), a two-browser race | M | 9a, 9b |
| 9d (built) | **Dirt Circuit**: jump ramps and the landing tests, mud and water pits, a rock section, a shortcut, Dirt surface | M | 9c |
| 9e (built) | **Rally Cross**: the mixed track built from 9c and 9d parts, surface transitions | S | 9c, 9d |
| 9f | **Time Trial and ghost**: record the best lap, replay it as a ghost car, a local best-times list | S | 9b |
| 9g | **Polish**: a minimap, start lights and race sounds, late joiners and spectating, a rematch button | S to M | all |
| 9h | **Track editor** (later): draw a track on a top-down view, test-drive it, share it by code, validation; the file format is the track data from 9c | M to L | 9c to 9g |

**Where it goes in the roadmap.** Race was the last item and the first cut. Since you asked for it, it moves ahead of step 8: step 7 (performance, waiting on your numbers), then 9a to 9g, then step 8 (big content), then step 10. The cut order in section 6 keeps race first, but only after you decide.

**Decisions (from the owner, 29 Nov)**
1. **Pits: both.** Pit hazards (mud and water dips, ditches) on the Dirt Circuit and Rally Cross, and a pit lane with a refill stop on the Speedway and Rally Cross.
2. **Laps: about 90 s, three laps.**
3. **Car classes: both.** A **class race** (Scouts only, Haulers only, Relays only) and a **mixed race** with everyone together on tracks that are balanced.
4. **Players: 2 is enough for now.** Everything is designed and tested for 2; the room cap stays at 4, and 8 is off the table until the budget guard exists.

**What those decisions cost (worked out, not guessed)**
- **Track length and map size.** The cars are fast: top speeds are Scout 24, Relay 20 and Hauler 12 m/s, and about 60% of that on average round a track. A 90 s lap for the middle car (the Relay, about 14 m/s on average) is **about 1.2 km**. The Scout would lap the same track in about 60 s, the Hauler in about 110 s. The backyard is 160 m across, so race maps must be **about 400 to 500 m square**. That means the terrain needs about **513 points a side** (a cell under 1 m, so ramps and pits have real shape) instead of 129, and the terrain bake (2048 pixels, 22 cm a pixel over 450 m) cannot carry fine lane markings: **kerbs, lane lines and the start line are drawn as flat ribbons along the track**, not as terrain colour. The network's position limit (now 100 m either way) must be raised to about 300 m. A map's size and point count become part of its `MapDef`.
- **Mixed races need balancing across a 2 to 1 speed gap.** The plan: tracks where the Hauler gains (the mud pit and rock section reward grip and low range) and the Scout gains (the paved straights and jumps), plus **class-adjusted scoring**: each class has a par lap time per track, and the mixed result is ranked by finishing time as a percentage of par. The raw finishing order is shown as well. A class race simply ranks by time.
- **Lap length per class** means three laps is 3 to 6 minutes of racing depending on the car. A class race is the shorter experience for the Scout.
- **2 players.** Time Trial with a ghost is the solo and the two-player warm-up; the real race is you against one other player, or against your own ghost. The ghost makes an empty grid worth racing.

**Answered after that** (29 Nov)
1. **Leaderboards: more than one.** A mixed race shows two: raw finishing time and percent of par. A class race ranks by time. Best laps are kept per track and per class.
2. **Pit stop: free.** Stopping in the pit box for about 2 s refills the nitro tank, and the cost is the lost time. No limited tank.
3. **Track editor: yes, eventually.** Not in 9a to 9g. The track data format (control points, widths, surfaces, features) is the editor's file format from the start, so an editor later only needs a drawing screen and a share code. Planned as **9h** (after 9g): a simple editor, test-drive it in place, share by code, validate it (the track must close, be wide enough for the widest car, have gates in order, and pass the same jump-landing check).

## 0d. Tracks where boost and drift are actually used

**The problem.** Boost and drift exist, but a track only makes them matter if they buy time. Three facts from the code and the first playtest set the design:
- **The nitro tank** is 4 s of boost, refills at 1/16 a second (64 s from empty) after a 1 s pause, and boost is 1.4 times top speed at most. Alone it gives about 1.4 full boosts a 90 s lap.
- **A drift charges the tank**: 10% a second for the Scout, 8% Relay, 6% Hauler (about 10 s of drifting for a full tank). So drifting is what keeps the boost coming.
- **A deep drift currently costs speed**: in the physics tests a full-lock Scout slide at top speed drops to about 40% of its speed at the worst moment. A track that asks for drifting is only fair if drifting is not slower than gripping.

**The skill loop to build the tracks around:** drift through a corner, which charges the tank, then use the boost on the straight that follows, then drift the next corner. Every track gets this rhythm.

**Design rules (each one is measurable, see the lap simulator below)**
1. **Boost straights.** Boost builds over about 0.25 s and lasts 4 s, so a straight pays only if it is long enough at that car's speed: at least 150 m for the Scout, 120 m for the Relay, 70 m for the Hauler. Each track has three to five, each worth about 1 s a use.
2. **A drift corner before every boost straight.** Wide sweepers (a radius where the grip line is at the limit and a drift line is faster) and a few hairpins, marked with chevrons on the road so drifting is a visible choice. Each gives 3 to 4 s of drifting, which is about a third of a tank.
3. **Boost-only shortcuts.** A gap jump on the Dirt Circuit that only clears at boost speed: the Scout (24 m/s, 33 boosted) can make it, the Hauler (12, 17 boosted) cannot and takes the mud pit instead, where its grip wins. That balances the classes by design, not by handicap.
4. **The pit lane** (free stop, about 2 s, refills the tank) is a real choice: worth it when the tank is empty just before a boost straight.
5. **Corners are not boost places.** Boosting into a corner wastes the tank, so the tracks give no reason to.

**The lap simulator (a prerequisite, step 9c-0).** A pure harness that drives a car along a track's centreline with a scripted driver and a policy: **plain** (no boost, no drift), **boost** (boost on the marked straights), **drift** (drift in the marked zones) and **skilled** (both). It runs the real car physics, so it gives lap times per car and per policy. It is used three ways:
- **Acceptance of a track:** the skilled lap must be 8 to 12% faster than the plain lap (boost at least 4%, drift at least 3%), no policy may be more than 20% faster (that would be an exploit), and each class must be within a few percent of the others once its own strengths are used.
- **Par times** for the class-adjusted mixed-race scoring come from the simulator, per class and per track.
- **It tells us if drift needs tuning first.** If a drifted corner is slower than a gripped one in the simulator, the drift's speed loss is fixed (a lower slip cap, more drag relief, or more charge) before any track is authored. That tuning pass is part of 9c-0.

**Steps:** 9c-0 (lap simulator and the drift and boost tuning it demands, size M) comes before 9c. The Speedway (9c) then has the sweepers and a long back straight; the Dirt Circuit (9d) has the boost-only gap jump and the mud pit; Rally Cross (9e) mixes them.

## 0e. The Moon: a lunar map with space rovers

**What was asked:** a lunar map, with space rovers as the vehicles, and the real gravity difference between Earth and the Moon. **L1 to L4 and L6 (Crater Run, `docs/features/crater-run.md`) are built; L5 is not.** It follows the same maps system as the Proving Ground (step 9a, done).

**The real numbers.** Lunar gravity is 1.62 m/s squared, 1/6.05 of Earth's 9.81. There is no air, so no air drag, no wind, and no sound outside the rover.

**A probe with the current cars at lunar gravity (flat paving, physics only; the numbers that shape the plan)**

| | Earth (9.81) | Moon (1.62) |
|---|---|---|
| Scout, 0 to 10 m/s | 1.0 s | 4.2 s |
| Relay, 0 to 10 m/s | 1.1 s | 5.4 s |
| Scout top speed | 23.3 m/s | 19.3 m/s |
| Relay top speed | 19.6 m/s | 14.7 m/s |
| Scout braking | 27 m from 23 m/s | 80 m from 12 m/s |
| Hauler braking | 34 m from 12 m/s | 5 m from 12 m/s, which is not believable (the car was already tipping and dragging); the probe is not trusted for this row |
| Hard steady turn | stays upright | **the Scout and the Relay roll over** (lowest upright 0.12 and -0.16), the Hauler nearly (0.24) |
| Hop height | 0.54 m | 0.54 m (the jump code compensates the gravity; real physics would be about six times higher) |

What it means: tyre grip and acceleration scale with weight, so everything is slower to start and stop, and the cars flip because their suspension springs were tuned for Earth: at one sixth of the weight the springs push far harder than the cars weigh in a turn. So the Moon needs its **own vehicle tuning**, not just a gravity switch.

**Design**
- **Gravity per map** (`MapDef.gravity`, 1.62 for the Moon). Everything that reads gravity reads the map's: the physics world, the hop and the air levelling, and the particles (dust thrown up arcs six times higher and takes six times longer to fall, which looks wonderful). **Hops use a fixed take-off speed, so the hop is about six times higher** (3 to 5 m), because you asked for the real difference; it is a tuning knob if it is too much.
- **The rover fleet.** The same three roles so every system (pings, battery, radio, winch) keeps working, with lunar skins and tuning: the **Lunar Buggy** (the Scout, an open light rover), the **Cargo Rover** (the Hauler, heavy, six wheels), the **Comms Rover** (the Relay, with a dish). Each has its own spec: suspension stiffness and maximum force scaled by the gravity ratio, longer wheel travel, more tyre grip and engine tuned so 0 to 10 m/s takes about 2.5 s. The cars should feel floaty, with long stopping distances and long jumps, and still be drivable. Speeds stay game speeds, not the real 13 km/h of the Apollo rover.
- **Acceptance tests in real physics (the same way as drift):** no roll-over in a steady full-lock turn at 80% of top speed, braking within 2.5 times the Earth distance, stable landings from 20 m falls and from the new hops, nothing falls through.
- **Terrain:** craters (a bowl and a raised rim, many sizes, from the seed), regolith plains, ridges, boulder fields, a landing site as the spawn. A new surface, **Regolith**: a fine dust that holds a track. Tyre tracks last for minutes there, which is a nice effect for free.
- **Look:** a black sky with stars and the Earth, **no fog** (no air), one hard sun with sharp shadows and a faint Earthshine fill, grey-brown ground from the terrain bake with crater occlusion, and rover models.
- **Sound:** a vacuum. No engine sound outside; a cabin hum, a chassis rumble through the wheels when they touch ground, and radio beeps. Silence is the point.
- **Rules that fit the place:** the shared battery becomes power cells. The radio becomes **line of sight**: a hill or a crater rim blocks it (a terrain ray test), so the Relay climbs a rim to link two craters. That is a new rule, and it makes the Relay's job a real puzzle.
- **Missions and racing on the Moon** (later): a sample run, a relay on the rim, a rover rescue with the winch in a crater, and **Crater Run**, a track of enormous low-gravity jumps and slides, where boost and drift would mean something different.

**Steps and size** (S one sitting, M two or three, L four to six)

| Step | What | Size | Needs |
|---|---|---|---|
| L1 | Per-map gravity and the lunar vehicle tuning, with the physics acceptance tests | M | 9a (done) |
| L2 | Lunar terrain: craters, ridges, the Regolith surface, boulders, the landing site | M | 9a |
| L3 | The look: sky, Earth, no fog, hard light, rover models, ballistic dust | L | L2 |
| L4 | Vacuum sound and the gravity readout | S | L1 |
| L5 | Line-of-sight radio, and the first lunar mission | L | L1 to L3, mission runtime |
| L6 | Crater Run, a race track on the Moon | M | L1 to L3, race steps |

**Order.** The Moon's driving (L1 to L4) only needs the maps system, so it can be done any time after the race runtime. The recommendation is: 9b (race runtime), 9c-0 and 9c (Speedway), 9d (Dirt Circuit), then the Moon L1 to L4 (a self-contained driving map), then 9e, 9f and L5, L6. If you would rather have the Moon first (it is the more novel thing), L1 to L4 can go right after 9b without breaking anything.

## 0f. The track editor: draw a track with a pen

**What was asked:** players draw a track on a 2D surface and the game builds it. The pen is recorded, so the stroke has a direction and an order. Lifting the pen ends the track, so it can be a loop or a start-to-finish run. Colours or stickers set the surface (brown dirt, black tarmac, yellow sand, blue water) and stamps place jumps, the start and the finish. A track must be driven to the end once (a validation run) before it can be saved or shared. Planned, not built.

**What the code already does for this.** A track is data (a loop of points, a width, surface stretches, features), and the gates, the road paint, the pit box and the terrain carving are all built from it. The editor compiles a pen stroke into the same data.

**Design decisions**
- **One ordered stroke, not a raster.** The pen path gives the centreline and its direction. Reading arbitrary painted blobs is ambiguous, a stroke is not.
- **Crossings follow the order.** At a figure-eight crossing the car is on the pass its last position was on, and gates taken in order give the lap progress. The surface and wrong-way checks use the same continuity. Shallow crossings (under about 35 degrees) and retracing are refused.
- **Closing rule.** Lift the pen within about 25 m of the start and the track closes into a circuit. Otherwise it is a one-lap sprint with a separate finish gate (a new race kind: the track code and race runtime currently assume a loop).
- **Stickers snap to the road.** Sand is a new road stretch, water is a ford, mud, jump and gap are the existing features. Off-road ponds are out of scope for v1.
- **Limits.** Resample the stroke at fixed spacing, smooth it, refuse corners the car cannot turn, and cap the length and the map size.
- **Validation run.** The player drives the track to the end. The run is saved as the author's time (and later the first ghost for 9f). It proves the track can be finished. It is trust-based, fine for a friends' room; a public gallery would need replay verification and moderation, so v1 shares tracks by link (about 600 characters).
- **Pars.** Mixed-race scoring needs a par per class, which the lap simulator can compute in the editor (optional, not the gate for saving).

| Step | What | Size |
|---|---|---|
| E1 | Stroke to ordered path: smoothing, limits, crossing rules (pure, tested). **Built, `docs/features/track-draw.md`.** | M |
| E2 | Open paths and the sprint race kind. **Built, `docs/features/open-tracks.md`.** | M |
| E3 | Editor: pen, stickers, undo, theme (Earth field or Moon), drive it. **Built, `docs/features/track-editor.md`.** The live 3D preview became a 2D map plus "Drive it". | L |
| E4 | Custom map held by the room, tracks shared by link. **Built, `docs/features/track-sharing.md`.** | M |
| E5 | Race on drawn tracks (**built**, E5a), validation run and time trial (**built**, E5c, `docs/features/test-run.md`), simulator pars (E5b, not yet: the pars are an estimate from the length) | M |

## 0g. Game flow and screens (UI)

The page opens straight into the backyard with every control on screen. The plan is a front door (Title), setup screens (mode, map, car, friends), a clean in-game HUD in five zones with contextual hints, a Pause menu, a room Lobby with a host, Results, Settings and Controls, and a library of your drawn tracks. Full design, screen by screen: `docs/ui-flow.md`.

| Step | What | Size |
|---|---|---|
| U1 | App shell, Title, Loading, Pause (Esc), Leave. Deep links keep working. **Built, `docs/features/menus.md`.** | M |
| U2 | HUD cleanup: five zones, contextual hints, room chip, car icon; remove the clutter. **Built, `docs/features/menus.md`.** | M |
| U3 | Solo setup: Mode, Map cards with pictures, Car select, Continue. **Built, `docs/features/menus.md`**, with a solo time trial on the built-in tracks. | M |
| U4 | Settings and Controls screens. **Built, `docs/features/menus.md`**; key rebinding, invert orbit and colour-blind gates are left for later. | M |
| U5 | Friends: Create or Join, Lobby with host, ready and Start, Results back to the Lobby. **Built, `docs/features/menus.md`.** | L |
| U6 | Create: My tracks library, Shared with me, the editor's top bar. **Built, `docs/features/menus.md`.** | M |
| U7 | Gamepad menus, transitions and sounds, phone layout | M |

## 1. Stack and repo layout

Three.js, TypeScript, Vite, Rapier (`@dimforge/rapier3d-compat`), plain DOM menus, Vitest, Playwright, Wrangler. Cloudflare Workers static assets plus one SQLite-backed Durable Object per room.

```
src/
  client/
    main.ts              boot, scene switching
    render/              Three.js scene, chase cam, low-poly assets, UI overlays
    physics/             Rapier world, raycast vehicle, terrain collider, tether
    game/                car roles, abilities, signal, battery, winch, mission runtime
    net/                 transport interface, relay transport, p2p transport, snapshot buffer
    ui/                  join screen, ping wheel, HUD, garage-door ready-up
  shared/                runs in browser and Worker
    protocol.ts          message types, validation, 512-byte frame cap
    mission-logic.ts     pure state machine (no sockets, no Rapier)
    signal.ts battery.ts pure rules, unit tested
    constants.ts         tuning numbers
  worker/
    index.ts             routes /api/* only
    room.ts              Durable Object, Hibernation API, SQLite state
docs/features/           one doc per feature, each with a Cloudflare budget note (house rule)
tests/                   vitest unit, playwright two-client smoke
```

Rules: `shared/` has zero DOM and zero Rapier imports. Poses go through one `PoseTransport` interface so relay to WebRTC is a one-module swap.

## 2. Phases and gates

No phase starts until the previous gate passes.

### Phase 0: Scaffold (days 1 to 3)
- Vite + TS + Three + Rapier + Vitest + Wrangler; lint, typecheck, CI.
- Deploy an empty scene to Workers static assets.
- Gate: a public URL renders a spinning cube in under 10 s cold.

### Phase 1: Car feel (week 1)
Status: code complete, gate pending human playtest. Protocol in `docs/phase-1-playtest.md`.
- Heightfield terrain from a seed and small heightmap; terrain surface types (grass, sand, mud, rock, water) as a lookup on the heightfield.
- Rapier raycast vehicle with soft suspension; per-surface grip and drag; Scout, Hauler, Relay as parameter sets, not separate code.
- Chase camera, keyboard and gamepad input, flip detection.
- Gate: 5 outside testers drive each car for 3 minutes and describe it as fun, not floaty or stuck. If not, spend more time here. Everything else depends on it.

### Phase 2: Netcode spike (weeks 2 to 3)
Status: first slice done (rooms, join by link, smoothed remote cars, car and horn sync). Second slice done: solid remote cars, the plank with rope carrying that is stable under delay, a `?lag=` switch. The first real puzzle exists on top of it: the Terrace (`docs/features/terrace-puzzle.md`), a walled platform reachable only by carrying the plank over as a ramp, with a goal, fireworks and a return-plank key. Remaining: run the week-4 gate with two real players at 150 ms. See `docs/features/multiplayer.md`.
- Worker + Durable Object room: join by 4-letter code and link, guest identity, slot reclaim after reload.
- `protocol.ts` with validation and per-connection rate limits.
- Relay `PoseTransport`: 10 Hz moving, 2 Hz nearly still, 0 parked. Remote cars drawn at now minus 100 ms, extrapolate up to 250 ms.
- Shared-object ownership: room assigns owner on touch; owner simulates and sends pose only while it moves.
- Tether carry: plank placed between the two cars' latest poses, not simulated; room confirms drops.
- Latency harness: injectable delay, jitter and loss in the transport so every test runs at 150 and 250 ms.
- Gate (week 4 kill switch from the doc): two real players carry a plank over a river at 150 ms ping and it feels good. If not, drop tether carry from the MVP and weight the puzzles toward signal and split vision.

### Phase 3: Co-op systems (weeks 4 to 5)
Status: items 1, 2 and 5 built; 3, 4, 6 and 7 not yet. The build order for what remains is section 0b, not this list's order.
Build in this order, each as pure logic in `shared/` first, then wired in:
1. Shared battery: clients send boost start/stop; room computes drain from its own clock. Status: built and live for nitro (`docs/features/shared-battery.md`); the winch and drift do not use it yet (steps 5 and 6).
2. Signal web: range from base and Relay beacons, lag, then failsafe stop. Computed locally from teammate poses. Status: built, behind a room switch (`docs/features/signal-web.md`); beacons and a mission that turns it on are step 4.
3. Winch with anchors (roots, stakes, teammates), car trains. Step 5.
4. Rescue not reset: flipped car waits for a nudge, solo reset after 10 s. Status: built (`docs/features/rescue.md`). Pushing alone righted a car in only 5 of 36 simulated tries, so a teammate who stays close for a second now rolls it over, and the team is pinged automatically.
5. Ping wheel: go here, wait, tow me, low battery, look; plus horn emote. Status: built and live (`docs/features/ping-wheel.md`); gamepad and the horn emote remain.
6. Split vision: Scout UV marks visible only to the Scout. Step 2 (Rock Crawl).
7. Low range gear for Hauler and Relay, crew toolbox (6 slots). Gear in step 2, toolbox in step 3.
- Gate: a throwaway test mission using three of these needs all 3 players, and a solo brute force attempt fails. Rock Crawl (step 2) meets this with two players.

### Phase 4: Backyard content (weeks 6 to 8)
- Seven zones around the patio spawn: sandpit, flowerbed, mud bog, hose river, woodpile, deck underside, lawn.
- Free Roam as lobby: garage-door ready-up, secrets, stunt spots, collectibles, lawnmower and sprinkler on room clock.
- Missions: Mud Bog Rescue, Plank Bridge, Rock Crawl, Dead Signal, then the Summit Run expedition. The randomized RC Car Rescue Mission (`docs/features/rc-car-rescue-mission.md`) generalizes Mud Bog Rescue: build it as a scenario generator on top of these systems, three scenarios first, not before Phase 3 is done. Mission runtime is data-driven (JSON definitions driving `mission-logic.ts`).
- Stars: complete, time, no resets. Late joiners enter at next checkpoint.
- Every puzzle must pass the doc's tests: two-verb, solo, no waiting chores over 10 s, lag at 250 ms with 2 s windows, role swap.
- Gate: a fresh group (2 players is the baseline, 3 where the mission needs it) finishes the first mission in under 15 minutes with no verbal coaching from you.

### Phase 5: Race (week 9, cuttable)
- Signal Relay (teams of 2) and Classic (2 to 8) on two tracks (sandpit dunes, mud-and-river cross).
- Reuses the Phase 3 signal system and Phase 2 netcode; mostly track authoring and a lap/checkpoint state machine.

### Phase 6: Hardening and launch (weeks 10 to 12)
- WebRTC unordered/unreliable data channels for poses behind `PoseTransport`; Cloudflare STUN; automatic fallback to room relay.
- Budget guard: on DO limit, show "Co-op is busy", keep solo modes working; cap rooms at 4 until P2P is proven.
- Local save, cosmetics from collectibles, ability side-grades only if time remains.
- Load budget: first load under 10 s, terrain built from seed in-browser, no large meshes.
- Playtest rounds with 5 groups; fix top 10 issues; launch.

## 2b. Graphics track (added after the first playtest)

Feedback: driving feels good, graphics need to be good. The original plan had one line on art ("low-poly toy art") and no work item. That was a gap. Graphics are a track that runs beside the phases, with its own budget:

- Decision made: zero art budget, everything generated in code. Full direction, techniques, milestones and budgets are in `docs/features/art-direction.md`.
- Art direction first (1 to 2 days): pick one reference look for "toy-scale backyard" (warm light, shallow depth of field feel, big soft shadows, saturated toy plastics against realistic grass and dirt). Write it down with 5 reference images. Do not model anything before this exists.
- Look-dev spike at the start of Phase 4: one finished corner of the yard (patio, deck edge, flowerbed) at final quality. If that looks right, scale it. If not, change the direction before building seven zones.
- Pipeline: procedural generators in code, one function per asset class, so a modeled GLB can replace any of them later without touching gameplay. No model or texture downloads in the first release.
- Rendering upgrades in priority order: sky and lighting (HDR environment, tuned sun and fog), terrain splat textures instead of vertex colors, proper grass, car models with real detail (wheel wells, antennas, decals), contact shadows and dust or mud particles driven by surface type, post-processing (tone mapping, light bloom, subtle SSAO) behind a quality setting.
- Budgets: first load under 10 s on a mid laptop on broadband, 60 fps on integrated graphics at the default setting, art payload under 12 MB total before lazy zones. Good graphics that miss these lose the no-install join flow, which is the growth engine.
- Honest limit: procedural art has a detail ceiling, so the style is a stylized toy diorama and lighting carries the quality.

## 3. Testing

- `mission-logic`, `signal`, `battery`, `protocol`: pure unit tests, no sockets. This is where most bugs get caught cheaply.
- Latency harness runs the same scenarios at 0, 150 and 250 ms.
- Playwright: two browser contexts join one room by code, drive, complete a trivial mission. Runs in CI.
- Budget test: simulate a 4-player 20-minute session and assert request count stays under 1,200 (adaptive relay) or under 50 (P2P).
- Manual: a weekly 3-person playtest from week 4 onward. Calendar it now.

## 4. Cloudflare free-plan guardrails

- Worker runs only on `/api/*`; game files are static assets.
- No physics tick or alarms on the server; room is event-driven so it can hibernate.
- Each feature doc states its request and GB-s cost before code is merged.
- Free Durable Objects allow 100,000 requests and 13,000 GB-s per day; incoming WebSocket messages count 20 to 1. Fixed 10 Hz relay only supports about 40 missions a day, so adaptive rate is mandatory from the first playtest.

## 5. Risks

| Risk | Mitigation |
|---|---|
| Off-road feel is hard to tune | Phase 1 gate, nothing else starts until it passes |
| Tethered carry is bad over network | Week 4 kill switch, puzzle mix shifts to signal and split vision |
| Strangers do not talk | Ping wheel in Phase 3, not later |
| Daily DO limit hit during a launch spike | Budget guard, P2P poses, cap rooms at 4 |
| Reuse from propwash-fpv unavailable | Attach the repo now; otherwise add 2 to 3 weeks |
| Scope creep | Section 6 cut order |

## 6. Pre-decided cuts (in this order)

1. Race mode (whole Phase 5, now section 0c). Requested by the owner, so it is built before the other big content; if the schedule slips it is still the first thing to cut.
2. Cosmetics and ability side-grades.
3. Two of the seven zones and the matching missions.
4. WebRTC; stay on adaptive relay with rooms capped at 4 and a smaller launch.
5. Tether carry (if the week 4 gate fails).

Do not cut: ping wheel, shared battery, signal web, join-in-10-seconds flow. They are the product.

## 7. Next actions

Follow section 0b. Right now:

1. **Step 0:** done on my side: the two-player playtest kit (`docs/playtest-2p.md`), the real-server checks running in CI before every deploy, and rescue-not-reset built and verified. Waiting on you: run the kit (the plank gate needs two humans) and send the F3 numbers.
2. **Step 1:** built (`docs/features/missions.md`): the mission runtime with the Terrace as mission 1.
3. **Step 2:** built and verified in two browsers (`docs/features/rock-crawl.md`): Rock Crawl with split vision and low range.
4. **Step 3:** built and verified in two browsers (`docs/features/toolbox.md`): placeable objects and the toolbox.
5. **Step 4:** built and verified in two browsers (`docs/features/dead-signal.md`): Dead Signal, beacons as radio sources, the Relay's charge.
6. **Step 5:** built and verified in two browsers (`docs/features/winch-and-mud.md`): the winch, the mud trap, Mud Bog Rescue.
7. **Step 6a:** built and verified in a browser (`docs/features/effects.md`): particles (G4). **Step 6b:** the handbrake drift, built and verified (`docs/features/drift.md`): physics tests for every car and surface, wiring checked in a browser; the feel is yours to judge.
8. **Step 7:** performance headroom. First change built: the baked terrain colour (`docs/features/terrain-bake.md`), switchable in F3. The bake gave 27 to 33 fps on the owner's laptop. The benchmark table showed the 4x multisampled 16 bit scene buffer is nearly the whole post cost (MSAA off: 31 to 60 fps). The compact scene buffer is now the default (see performance.md; its real speed on that laptop still has to be measured with the benchmark).
9. **Step 9 (race and tracks):** planned in section 0c. 9a (the maps system) is built (`docs/features/maps.md`): the backyard plus a 450 m Proving Ground, held by the room. 9b (the race runtime) is built (`docs/features/races.md`): countdown, gates, 3 laps, positions, results, class and mixed races and personal nitro tanks, on a road-less Proving Loop. 9c-0 (the lap simulator) is built (`docs/features/lap-simulator.md`): measured par times replaced the placeholder class factors, and it found that drifting is never faster than gripping with this much grip. 9c (the Speedway) is built (`docs/features/speedway.md`): 1.56 km, five boost straights, tarmac, kerbs, pit box. Option 1 for drift was taken and the simulator does not show drift-fed boost paying. 9d (the Dirt Circuit) is built (`docs/features/dirt-circuit.md`). 9e (Rally Cross) is built (`docs/features/rally-cross.md`), and so are the F1 car (`f1.md`), car changes in mixed races and the NFS-style drift (`handling.md`). The Moon is built as a drivable map (L1 to L4, `docs/features/moon.md`). Crater Run (L6, `docs/features/crater-run.md`) is built too. Next is the track editor (section 0f), then Moon L5 (line-of-sight radio) and the time trial with a ghost (9f).
3. Check the Big Little Road domain and trademark conflicts before any public asset ships (human, step 10 at the latest).

## 0f. Findings from the lap simulator (9c-0), and the decision they need

- **Lap sizes.** The 90 s lap target needs about 1.9 km for the Scout, 1.65 km for the Relay and 1.05 km for the Hauler on paving. The Speedway should be 1.5 to 1.7 km (about 72, 81 and 127 s). The Hauler's laps are long on every track, so mixed races are scored on class par (`RaceDef.lapPar`).
- **Boost is worth 2 to 6% a lap** on two 300 m straights (Scout 6.0, Relay 4.9, Hauler 2.6).
- **Drift is never faster than gripping** in this physics (the cars corner at 1.6 to 3 g). A drift is a style and a nitro source. If tracks are to reward it, the time has to come through the tank.
- **Decision for the Speedway:** (1) keep drift as style plus nitro source and give tracks 4 to 5 boost straights so the tank is the limit (recommended, then judge by playing it); (2) lower the tyres' cornering grip so fast corners need a slide (changes the feel of every car and mission); (3) a small speed bonus out of a drift corner. The first job of 9c is to build the four-straight test circuit properly and measure option 1.
