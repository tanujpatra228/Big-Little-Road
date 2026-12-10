# Track editor (E3)

Draw a road with a pen, lay stickers on it, and drive it. Open it from Create on the title screen (My tracks), or with `?editor&edit`.

## The screen

- **Top bar.** Back to My tracks, the track's name, the theme (a Field / Moon toggle), Undo and Redo, and the three steps to a shared track: **1 Draw**, **2 Drive it**, **3 Share**. Each step turns green with a tick when done; the next one to do is yellow. Step 2 shows the best test-run time once there is one. The steps are buttons: Drive it loads the track, Share copies the link (and says why not, before the test run).
- **Tool panel.** Draw (Pen, Erase), Paint the road (surfaces and the stretch length), Jumps and ramps (tiles with the side view to scale, keys 1 to 9), Hazards. At the bottom: what the road is (circuit or sprint, length, tightest bend, crossings, sticker counts), any warnings, and **Clear road**.
- **Map.** The 560 m square, a ruler along the top and left that follows the zoom, the wall as a red dashed line. A line over the map says what the tool in hand does. Messages (a sticker refused, the road not a road, a link copied) show as a toast at the top of the map, not at the foot of the panel.
- **Side view.** Under the map, the whole road from start to finish seen from the side: every jump and hazard filled in its colour and named, the surface as a stripe, the start, the finish and the lead-in. Pointing at it marks that spot on the map; clicking it places the sticker in hand there (or erases the one there).
- **Starting points.** An empty map offers Oval, Figure eight, Sprint and Jump park (an oval with a kicker, a big jump, whoops and a mega jump). Each is a drawing like any other (`shared/track-templates.ts`).
- **Phone.** The map on top, the side view, then the panel below; the steps show their numbers only.

## How it works

- **Pen.** Press and drag on the map. The stroke is recorded in order, so the road has a direction. Lift near the start to close a circuit (a green ring shows there when lifting would close it), anywhere else for an open start-to-finish run (see `track-draw.md` and `open-tracks.md`). Hold Shift for straight lines snapped to 15 degrees.
- **Draw on from the end.** An open road's end has a yellow ring. Dragging from inside it draws the road on, keeping every sticker; reaching the start closes it into a circuit (the lead-in goes, and the stickers move back by its length). Dragging anywhere else draws a new road, which clears the stickers, with a toast saying Undo brings them back (`extendDrawing` in `track-build.ts`).
- **Preview before the click.** With a sticker in hand, the road under the pointer shows where it would go: outlined green if it fits, red if not, with the reason by the pointer (too close to the start, another feature, a crossing, a bend). The eraser outlines in red the sticker it would take. Jumps and hazards win over paint when both are under the pointer.
- **Surface stickers.** Tarmac, dirt, sand (Field) or regolith, tarmac (Moon). Click the road: a stretch (30 to 400 m, set by the slider) is painted, later stickers over earlier ones.
- **Feature stickers.** Two groups. **Jumps and ramps** (both themes): small jump, big jump, mega jump, kicker, launch ramp, step-up, double, whoops, and the water gap (Field only). **Hazards**: mud, water (Field), crater (Moon). Click a straight. A feature is refused with a reason when the road bends there, it is within 40 m of the start, the finish or another feature (20 m between two ramps, so a run of jumps fits), 30 m of a crossing, or near another part of the road.
- **Erase.** The erase tool, or right-click a sticker with any tool.
- **Zoom and pan.** Mouse wheel or trackpad pinch zooms at the pointer (100% to 800%); + and - buttons or keys; **Fit** or F shows the whole map. Space-drag or middle-drag pans; on a touch screen, two fingers pan and pinch. Zoomed in, the jumps are named on the map (`client/ui/map-view.ts`, tested in `tests/map-view.test.ts`).
- **Undo and Redo.** Ctrl+Z, Ctrl+Shift+Z (or Ctrl+Y), 80 steps. A new change ends the redo trail.
- **Keys.** P pen, E erase, Esc back to the pen, 1 to 9 the jumps, F fit, + and - zoom.
- **Theme.** Field (width 14 m, tightest bend 4 m) or Moon (width 16 m, 6 m, lunar gravity). Very tight bends are allowed: the road is everything near its centre line, so a bend tighter than half the road's width just fills in its inside edge. Two legs of road closer than the road is wide are still refused (overlap). Switching drops stickers the theme cannot hold, with a toast.
- **Back from driving.** On your own track, the test run box and the Esc menu have **Edit track**, which opens the editor on that track. On someone else's it is **Edit a copy**.
- **Drive it.** Saves the drawing and loads `?map=custom`. The drawing is one track of your library in `localStorage` (`blr-tracks`, see My tracks in `menus.md`) and is built by `src/shared/track-build.ts`. It is driven in its shared form (see `track-sharing.md`), so you drive the road your friends get.
- **Share.** Puts a link on the clipboard that opens the track for anyone, once it has been driven to the end.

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

- **No live 3D preview.** The editor is a 2D map and a side view; "Drive it" is the 3D preview.
- **No moving a road.** A road can be drawn on from its end, not bent or dragged; redrawing a stretch in the middle means a new road.
- **Pars are an estimate.** A race on a drawn track works (see `track-sharing.md`), but its mixed-race pars come from the length, not a measurement. Sharing needs a finished test run (`test-run.md`).
- **No mud or water on the Moon.** The Moon generator has no such surfaces, so those stickers are hidden there.

## Tests

The room, link and codec are in `track-sharing.md`. `tests/track-build.test.ts` (30): stickers to surfaces and features, every sticker on a straight on both themes, the ground following each ramp's profile, ramp spacing, placement refusals, theme limits, parsing of untrusted data, round trip. `tests/ramps.test.ts` (17): every car over every ramp at three speeds, in physics, and the sizes in order. `tests/track-share.test.ts` checks old codes still open and every new ramp survives a code. `tests/track-templates.test.ts` (13): every starting point builds and shares on both themes, and drawing on from the end (stickers kept, a circuit never extended, closing a loop moves the stickers back). `tests/map-view.test.ts` (6): zoom at the pointer, pan limits, fit.

## Straight lines, a ruler, and the validated prompt

- **Shift draws straight, snapped to 15 degrees.** Hold Shift while the pen is down and the road runs as a straight line from where the pen was when Shift went down towards the cursor, turned to the nearest multiple of 15 degrees (so dead horizontal, vertical, 45 and so on) with the cursor's distance. A line that would leave the map is shortened, not bent. Let go of Shift and the pen carries on freehand from the end of the line. Press and release Shift as often as you like in one stroke (the pure part is `shared/pen-line.ts`).
- **A ruler.** Along the top and left edges of the map view, in metres across the map. The step follows the zoom: a number every 50 or 100 m on the whole map, every 10 or 20 m zoomed in, with four ticks between, so you can see how long a straight is at any zoom.
- **Validated prompt.** When you finish a lap of your own track in the game, a prompt says **Track validated** (the first time) with your time, that it can now be shared and played with friends, and two buttons: **Back to edit** (the editor with this track) and **Save and exit** (My tracks; the track is saved as you draw). Escape or a click outside closes it to keep driving. On a later lap it says "Lap done" with your best. Tracks from friends show no prompt (`client/ui/validated-prompt.ts`).
