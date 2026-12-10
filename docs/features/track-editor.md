# Track editor (E3)

Draw a road with a pen, lay stickers on it, and drive it. Open it with the blue **Draw** button next to the map picker, or with `?editor`.

## How it works

- **Pen.** Press and drag on the top-down map (280 m each way from the centre). The stroke is recorded in order, so the road has a direction. Lift near the start to close a circuit, anywhere else for an open start-to-finish run (see `track-draw.md` and `open-tracks.md`). Drawing again starts over and clears the stickers, with a message.
- **Surface stickers.** Tarmac, dirt, sand (Field) or regolith, tarmac (Moon). Click the road: a stretch (30 to 400 m, set by the slider) is painted, later stickers over earlier ones.
- **Feature stickers.** Two groups. **Jumps and ramps** (both themes, each chip shows the ramp's side view to one scale, its tooltip the height and length): small jump, big jump, mega jump, kicker, launch ramp, step-up, double, whoops, and the water gap (Field only). **Hazards**: mud, water (Field), crater (Moon). Click a straight. A feature is refused with a reason when the road bends there, it is within 40 m of the start, the finish or another feature (20 m between two ramps, so a run of jumps fits), 30 m of a crossing, or near another part of the road.
- **Erase.** The erase tool, or right-click a sticker.
- **Undo.** Ctrl+Z, 60 steps. **Clear** empties the drawing.
- **Theme.** Field (width 14 m, tightest bend 4 m) or Moon (width 16 m, 6 m, lunar gravity). Very tight bends are allowed: the road is everything near its centre line, so a bend tighter than half the road's width just fills in its inside edge. Two legs of road closer than the road is wide are still refused (overlap). Switching drops stickers the theme cannot hold.
- **Info panel.** Circuit or Sprint, length, tightest bend, crossings, sticker count, and warnings.
- **Back from driving.** On your own track, the test run box and the Esc menu have **Edit track**, which opens the editor on that track. On someone else's it is **Edit a copy**.
- **Drive it.** Saves the drawing and loads `?map=custom`. The drawing is one track of your library in `localStorage` (`blr-tracks`, see My tracks in `menus.md`) and is built by `src/shared/track-build.ts`. It is driven in its shared form (see `track-sharing.md`), so you drive the road your friends get.
- **Copy link.** Puts a link on the clipboard that opens the track for anyone.

## Jumps and ramps

Each sticker is a shape cut into the road (`featureFor` in `track-build.ts`, profiles in `featureHeight` in `tracks.ts`). The Moon's are lower and longer, because a car flies about six times as far there.

| Sticker | What it is | Field | Moon |
|---|---|---|---|
| Small jump | Table jump (the one drawings always had) | 1.0 m, 27 m | 0.55 m, 32 m |
| Big jump | Table jump | 1.8 m, 38 m | 0.9 m, 42 m |
| Mega jump | Long table, big air | 3.0 m, 56 m | 1.4 m, 88 m |
| Kicker | Short steep ramp, almost no table: pops the car up | 1.1 m, 11 m | 0.55 m, 9 m |
| Launch ramp | Long ramp to a lip, then a drop to flat road: the longest flight | 2.4 m, 20 m | 1.2 m, 22 m |
| Step-up | Ramp up to a long raised deck, gentle way down | 1.6 m, 56 m | 0.6 m, 68 m |
| Double | Take-off, a gap of flat road, a landing ramp. Too slow and you land in the gap and climb the face | 1.4 m, 39 m | 0.6 m, 64 m |
| Whoops | Rollers: slow they rock the car, fast it skims the tops | 7 x 0.55 m, 42 m | 6 x 0.3 m, 66 m |
| Water gap | A ramp in the middle lane over a ford: fly it or splash through | 1.6 m, 40 m | (none) |

Every ramp is landed upright by all four cars at half, 0.8 and full top speed, on both themes, in real physics (`tests/ramps.test.ts`). The first cut failed six of those runs: a Scout looped on the kicker at full speed, slow cars rolled on a steep double face, and on the Moon the Scout rolled on the step-up, the whoops and the mega jump. Those shapes were made gentler until every run passed.

Share codes keep each feature's number: the new ones are added after jump, mud, water and crater, so older links still open (`FEATURES` in `track-share.ts`, append only).

## The lead-in

An open road gets up to 30 m of straight road laid behind the point where the pen went down, so the cars stand on tarmac, not grass. The start line is that far along (the editor's green Start flag, the chequered line in the game, gate 0 of the race). Distances along the road, and so the sticker positions, count from the start of the lead-in, and a feature needs 40 m of road after the line. The lead-in is shorter, or absent, if it would leave the map or run into another part of the road. A circuit has none: the road behind its line is the closing stretch. The length shown is the run, without the lead-in. (`withRunup` in `track-build.ts`; the same on every client and in the room, because it is built from the code.)

## What it does not do yet

- **No live 3D preview.** The editor is a 2D map; "Drive it" is the preview. Planned as a later polish step.
- **Pars are an estimate.** A race on a drawn track works (see `track-sharing.md`), but its mixed-race pars come from the length, not a measurement. Sharing needs a finished test run (`test-run.md`).
- **No mud or water on the Moon.** The Moon generator has no such surfaces, so those stickers are hidden there.

## Tests

The room, link and codec are in `track-sharing.md`. `tests/track-build.test.ts` (30): stickers to surfaces and features, every sticker on a straight on both themes, the ground following each ramp's profile, ramp spacing, placement refusals, theme limits, parsing of untrusted data, round trip. `tests/ramps.test.ts` (17): every car over every ramp at three speeds, in physics, and the sizes in order. `tests/track-share.test.ts` checks old codes still open and every new ramp survives a code.

## Straight lines, a ruler, and the validated prompt

- **Shift draws straight, snapped to 15 degrees.** Hold Shift while the pen is down and the road runs as a straight line from where the pen was when Shift went down towards the cursor, turned to the nearest multiple of 15 degrees (so dead horizontal, vertical, 45 and so on) with the cursor's distance. A line that would leave the map is shortened, not bent. Let go of Shift and the pen carries on freehand from the end of the line. Press and release Shift as often as you like in one stroke (the pure part is `shared/pen-line.ts`).
- **A ruler on the green.** Along the top and left edges of the map a tick marks every 10 m, with a number every 50 m (0, 50 m, 100 m ...) and the full width, 560 m, at the end, so you can see how big the area is and how long a straight is.
- **Validated prompt.** When you finish a lap of your own track in the game, a prompt says **Track validated** (the first time) with your time, that it can now be shared and played with friends, and two buttons: **Back to edit** (the editor with this track) and **Save and exit** (My tracks; the track is saved as you draw). Escape or a click outside closes it to keep driving. On a later lap it says "Lap done" with your best. Tracks from friends show no prompt (`client/ui/validated-prompt.ts`).
