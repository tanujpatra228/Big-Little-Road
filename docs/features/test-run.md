# Test run and time trial (E5c)

A drawn track is driven round on your own. On your own track it is the **test run**: finishing it proves the track can be finished, and only then can the track be shared. On a track from a friend it is a **time trial**.

## How it works

- A box at the top left shows the clock, the gates taken, your best time and one button, **Back to the start**, which puts the car on the grid behind the line. The clock starts when the car first moves, not when you press the button, so there is no rush.
- The run is the race's own gates (see `track-sharing.md`), taken in order: a circuit is every gate and then the line again, a sprint ends at the finish gate. Gates out of order do not count. The next gate is shown by the usual gate markers.
- The box hides while a race is on in the room.
- `src/shared/test-run.ts` is the pure part (`TestRun`, `clock`), tested in node. `src/client/ui/test-run-panel.ts` is the box.

- On your own track, finishing also opens the **validated prompt**: a card with your time and two buttons, Back to edit and Save and exit (see `track-editor.md`).

## What it unlocks

- **Best times** are kept in this browser (`blr-records`, newest sixty), under a short key of the track's code. Change the track in any way and the code changes, so the proof does not carry over: drive it again.
- The editor says "Test run: 0:39.7. Ready to share." or "Not driven to the end yet." and **Copy link** only works for a track with a time.
- **My track** in a room, and starting a room while on your own unfinished track, are refused with a message: finish a lap first. Playing your own track alone is never gated: that is how you prove it.
- A friend's track from a link or a room is not gated at all.

## Honest limits

- **Trust, not proof.** The time lives in the browser and the run can be faked (teleporting, editing storage). That is fine between friends. A public gallery would need replays checked on a server.
- A private window or full storage cannot keep the time, so sharing stays locked there.
- The time is not shared: a friend does not see the author's time. The room's race results are the shared record.
- The run counts one lap of a circuit, whatever the race's lap count.

## Tests

`tests/test-run.test.ts` (6: the clock waits for movement, a full circuit, order, a sprint, reset), `tests/custom-records.test.ts` (6: keys, best only, sixty kept, damaged storage). In a real browser: a car teleported gate to gate finishes the run, saves the time, and the editor then unlocks the link, and a changed track locks it again.
