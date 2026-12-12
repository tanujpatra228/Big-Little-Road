# Feature docs

House rule: every feature that touches Cloudflare gets a doc here with a budget note
(requests per session, GB-s, and which free-plan limit binds) before code is merged.

## Index

- [RC Car Rescue Mission](rc-car-rescue-mission.md): randomized two-player rescue and revival missions (design captured, not scheduled).
- [Art direction](art-direction.md): toy-diorama style, all art generated in code, milestones G1 to G5 and budgets.
- [Audio](audio.md): all sound synthesized live with Web Audio, engine voices per car, surface-driven tyre noise, impacts, horn, ambience.
- [Multiplayer](multiplayer.md): rooms on Durable Objects, join by link, smoothed remote cars, message budget, tests.
- [Car abilities](car-abilities.md): plan for drift, jump and nitro on all cars, with per-car tuning, guard rails, controls and order of work.
- [Rescue, not reset](rescue.md): R puts a flipped car back on its wheels at once (a reset in a mission), and a teammate who drives up can roll it back over for free; why plain pushing was not enough.
- [Mission runtime](missions.md): data-driven missions run by the room, persisted, with a shared checklist, clock and stars; every mission is for two players; the Tutorial (the Terrace) comes first.
- [The crew toolbox](toolbox.md): a shared stock (a count per kind, only what the mission needs) and things to put down in the yard and pick up again; beacons and stakes get their jobs in the next steps.
- [Dead Signal, beacons and the Relay's charge](dead-signal.md): a lost car out past the radio; beacons carry the signal, the Relay tops up the team battery and wakes the car.
- [The winch, the mud trap and Mud Bog Rescue](winch-and-mud.md): the middle of the bog sinks cars, the Hauler's winch pulls them out and spends the team battery.
- [Effects](effects.md): dust, sand, mud, splash and gravel per surface, tyre smoke, tyre marks, hop dust and the nitro trail; scaled by the quality ladder.
- [The F1 car](f1.md): a fourth car with the highest top speed and acceleration, on key 4; best on tarmac, the first car where drifting is faster than gripping.
- [Car sizes and the Hauler](car-scale.md): each car has its own size; the Hauler is the biggest and climbs best; no unplanned wheelies on nitro; a bigger trike.
- [Forest Trails](forest-trails.md): a narrow dirt trail through dense woods with two fords, a mud clearing and a log jump; a three-lap race.
- [Monster Arena](monster-arena.md): a packed stadium with a dirt floor, two mud bogs, a tabletop, whoops, a hill and junk cars to crush, driven in monster truck versions of all four cars.
- [A new yard every run](scenarios.md): the room's seed turns into a fresh yard for each Dead Signal run: ponds with bridges, mud pits, hay bales, and a lost car in a new kind of trouble.
- [Drowning](drowning.md): under water the electronics are off until the Hauler winches the car out or you hold R to respawn.
- [The car bar](car-bar.md): a quiet bottom-centre hotbar of car pictures with number keys; drag to reorder, order saved in settings.
- [Tighter turns and the NFS-style drift](handling.md): steering that does not fade as much with speed, grippier tyres, and a drift you hold with the wheel that turns on a tight arc.
- [The handbrake drift](drift.md): a held slide with counter-steer assist, a slip cap, per-car tuning and a nitro charge; the squeal follows slides too.
- [Baked terrain colour](terrain-bake.md): the ground's colour is drawn once into a texture instead of per pixel per frame; switchable in F3 to compare.
- [Scenery](scenery.md): every map gets things to look at and hit: a real family backyard (slide, hinged seesaw, swings, sandpit, paddling pool, football, hose and sprinkler, fairy lights), groves and a barn on the field, grandstands by the tracks, a lander and a base on the Moon.
- [Race rivals](race-rivals.md): a solo Race mode against three rival drivers on real physics: racing line, overtakes, mistakes, learning, recovery, levels.
- [Ghost lap](ghost-lap.md): a time trial races a see-through replay of your best lap, with a split at every gate.
- [Key remapping](key-remapping.md): Controls lets the player put every action on the keys they want, two per action, swapping on conflict.
- [Maps](maps.md): the game can have more than one place; the backyard plus a big Proving Ground, chosen in the panel and held by the room.
- [The Moon](moon.md): a cratered map at 1.62 m/s squared gravity with lunar rovers, regolith, a black sky and a silent vacuum; drivable, no races yet.
- [Crater Run](crater-run.md): the Moon's race: 1.55 km of regolith with a crater in the road and two long jumps, rover pars from the simulator.
- [Track drawing (E1)](track-draw.md): a pen stroke becomes an ordered road: smoothing, circuit or open run, crossings at steep angles, and the reasons a drawing cannot be a road.
- [Open tracks and the sprint race (E2)](open-tracks.md): roads from points, open or closed; a one-run race with a separate finish; the paint and gates for open roads.
- [Track editor (E3)](track-editor.md): draw a road with the pen, lay stickers on it, pick Field or Moon, and drive it.
- [Sharing a drawn track (E4)](track-sharing.md): the track as a short code, held by the room and carried by a link; the race on it.
- [Test run and time trial (E5c)](test-run.md): drive a drawn track round on your own; finishing your own proves it and unlocks sharing.
- [Menus, the HUD, solo setup, Settings, the Lobby and My tracks (U1 to U6)](menus.md): the Title over a live scene, Loading, the Esc pause menu; the HUD in five zones with key hints that fade once learned; mode, map cards and car select, and a solo time trial on every course; a room Lobby with a host, Ready and Start, and back to the Lobby after a race or mission, that fades while you drive; Settings for quality, FPS, camera, units, hints, larger text and sound; My tracks, a library of your drawn tracks, and Shared with me.
- [Races](races.md): the race runtime on the Proving Ground: countdown, gates, 3 laps, positions, results, personal nitro tanks, class and mixed races.
- [Rally Cross](rally-cross.md): the mixed track: tarmac, then dirt with a mud pit, a ford and jumps, then tarmac; the surface changes at two seams.
- [The Dirt Circuit](dirt-circuit.md): the off-road track: a mud pit, two jumps, a ford and a boost-only gap jump, on a new Dirt surface; plus the fix that lets cars keep their speed flying over water.
- [The Speedway](speedway.md): the first built track, 1.56 km of tarmac with five boost straights, kerbs, a start line, a pit box, par laps from the simulator.
- [The lap simulator](lap-simulator.md): a scripted driver on the real physics: par lap times per car, what boost buys, and the finding that drifting is never faster than gripping here.
- [Signal web](signal-web.md): radio range from the base and Relay trucks, lag, failsafe, the room switch, and the hibernation bug it found.
- [Shared battery](shared-battery.md): one team power meter in a room that boosting drains, run-dry lockout, how it is kept without timers.
- [Performance](performance.md): what costs frames (grass, terrain, effects), what changed, automatic quality, the F3 panel, next levers.
- [Ping wheel](ping-wheel.md): hold Q, flick to Go here, Wait, Tow me, Low battery or Look; markers, edge arrows, cooldown, budget.
- [Cameras](camera.md): the chase camera and the orbit camera (V, drag to look, wheel to zoom).
- [Switching cars](car-transform.md): momentum carried across a switch, the transformation animation and sound, how to preview it.
- [OpenGame jam entry](opengame-jam.md): where the entry lives, the jam build, the Worker's origin allow-list, how to redeploy.
- [Your crew: the missions alone](crew.md): a room in the tab, three cars, 1 2 3 hop between them; the parked car keeps holding, reeling and linking.
- [The Terrace puzzle](terrace-puzzle.md): the end of the Tutorial, a walled platform reachable only by carrying the plank over as a ramp.
