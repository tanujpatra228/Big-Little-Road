# Sharing a drawn track (E4)

A drawn track is shared as a short piece of text, its **code**. The room holds the code, and a link carries it. Everyone who has the code builds the same road from it.

## The code (`src/shared/track-share.ts`)

- The pen stroke is thinned (Douglas-Peucker, 0.8 m tolerance first) and written as whole half-metres, each point as the difference from the one before, in a compact binary form, then URL-safe base64. The theme, name and stickers go in too.
- A typical track is 100 to 900 characters. The limit is 2800 (`MAX_CODE`).
- `prepareShare(drawing)` is what the editor and the game call. It thins the drawing, writes the code, reads it back and builds it. If the result is a road of about the same length (within 3%) and the same kind (circuit or sprint), that is the track to share. If not, it tries a coarser tolerance (up to 3.2 m). If none works the author is told to draw smoother bends. It returns the drawing as everyone else will get it.
- What you drive is that shared drawing, never your raw stroke. So the author's car and a friend's car are on the same road, with the same stickers.
- `decodeDrawing(code)` checks everything (it is data from outside): version, byte counts, point and sticker limits, no trailing bytes. Bad text gives `null`, never an exception.

## The room

- New message `{type:'track', code}`. The room decodes it and builds it, so it never holds a track that is not a road. Refusals go to the sender only: "That is not a track.", "That track is not a road: ...", "Finish or end the mission first.", "Finish or end the race first.".
- On success the room's map is `custom`, it holds the code, it starts clean (no race, mission, radio rule, a full toolbox) like any map change, and everyone gets `{type:'map', id:'custom', by, track: code}`.
- A joiner's welcome carries `map: 'custom'` and `track: code`.
- The code is saved with the room (`track`), so a hibernated room wakes on the same track. A room saved as `custom` without a good code goes back to the backyard.
- The map list cannot pick `custom` (there would be no track behind it). Any other map change clears the track.
- Frames are limited to 512 bytes, except a `track` frame, which may be up to 4096.

## The game

- **Alone with a drawing**: "Draw" opens the editor, "My track" (next to it) plays your drawing, and "Drive it" in the editor does the same.
- **In a room**: "My track" puts your drawing in the room, and everyone reloads into it. Alone in a new room while on your own track, the room takes your track (as it takes your map).
- **Joining a room on a drawn track** (from the room link): the game keeps the room's code in this tab (`sessionStorage`, so it never overwrites your own drawing) and reloads into `?map=custom&src=shared`. Two players' tracks are both "custom", so they are told apart by their code.
- **Links**: the editor's "Copy link" gives `/?track=CODE`. Opening it keeps the track for the tab and loads it. From there you can start a room and it goes in the room.

## Edit a copy

On a track from a link or a room, the map row has an **Edit copy** button. It adds a copy (named "Copy of ...") to My tracks and opens it in the editor; your own tracks are untouched. Tracks from links and rooms are also listed under Create, Shared with me. The copy is the shared form of the track (thinned to half-metres), so it will need its own test run before it can be shared again.

## Racing on a drawn track (E5a)

- A room on a drawn track offers one race, with the track's name: three laps of a circuit, or one run of an open road (a sprint). Gates are every 50 m, as on the built courses, with a radius of 0.9 times the road width.
- The race is made from the code (`raceFromCode`, `customRace` in `races.ts`), the same in the room and in every browser, so they agree on the gates. The room builds its own per track and never registers it globally (several rooms share one Worker); a browser registers the one race it loaded (`registerRace`).
- A mixed race is scored against pars per class. Until the pace is measured (E5b) the pars are an **estimate** from the length (`estimatePars`: the average speed each class managed on the built courses). It can be a tenth or two off on a road of different bends or surfaces. A class race is not affected.
- The grid is behind the start line, on the road: a circuit has the closing stretch there and an open road has the lead-in (see `track-editor.md`).
- A race belongs to its track: a new track or map ends it, and a room that wakes without its track has no race.

## Sharing on OpenGame (invite links)

On OpenGame the game runs in a frame at `<label>.opengame.gg`, and a link to that address opens a warning page instead of the game, so `?room=` and `?track=` links do not work there. The game uses the OpenGame SDK's invite links instead (`src/client/opengame.ts`, `src/client/share-links.ts`):

- **Rooms:** Copy link and Invite give `og.invite.link(code)`, the game's OpenGame page with `?join=ABCD`. A room code (4 capitals) is a valid invite code.
- **Tracks:** an invite carries at most 22 characters, and a track code is up to 2,800. Copy link first stores the track on the Worker (`POST /api/tracks`, the `Tracks` Durable Object) under a 22-character id (the first 16 bytes of its SHA-256, base64url: `src/shared/track-id.ts`), then shares `?join=<id>`. The same track always gets the same id.
- **Arriving:** the title page reads `og.invite.code`. Four capitals go to `?room=`. A 22-character id is fetched (`GET /api/tracks/<id>`) and opened as a shared track. Each invite is followed once per tab (`blr-invite-done` in sessionStorage), so leaving the room for the title does not pull the player back in.
- On our own site nothing changes: the SDK finds no OpenGame page, and links carry the code as before.
- **Cost (free plan):** each track share and each track opened is one Durable Object request (the GET is also cacheable for a day). The store keeps at most 100,000 tracks (under 300 MB at the largest track size). Nothing runs on a timer.

## Not yet

- No measured pars: E5b. The validation run is in `test-run.md`.
- Nothing stops a room's track from being replaced by anyone in it, like a map change: that is fine for friends.
- Links are not signed or listed anywhere. A public gallery would need moderation and verified runs.

## Tests

`tests/track-share.test.ts` (15: thinning, round trip, bad text, garbage fuzz, same code gives same road), `tests/room-logic.test.ts` (the track in the room, a late joiner, refusals, hibernation), `tests/net-protocol.test.ts` (the long frame), and `scripts/net-smoke.mjs` against the real Worker, including a room waking from hibernation on its track.
