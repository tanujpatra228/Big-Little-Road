# OpenGame Game Jam #1 entry

Entered 9 December 2026 in **Racing & sports**, models used: Claude Code. Entries close
18 December 2026, 11:59 pm PT; after that the live version is frozen for judging.

| What | Value |
| --- | --- |
| Game page | https://opengame.io/g/i9mq8iaipa |
| Served from (iframe origin) | https://zr4wbnkn5q3v.opengame.gg |
| Game id | bea0ce09-236b-4ec9-9733-1b27be045647 |
| First release | 25954912-f627-422d-a7de-0bf5b0c80514 (SUB-8291, version 1) |
| Jam entry id | 017b4bb8-ddb5-4066-8db6-eebca6587e2f |

## Build and deploy

- `npm run build:jam` builds `dist-jam`: relative paths, and the room server set to the Worker
  (`VITE_SERVER_ORIGIN`). `opengame.json` names it.
- The Worker answers cross-origin requests only for origins in `ALLOWED_ORIGINS` (`wrangler.toml`),
  which holds the exact origin above. Never a pattern on opengame.gg.
- Share links on OpenGame are the SDK's invite links (`?join=` on the game's OpenGame page); tracks go by a short
  id stored on the Worker. See `track-sharing.md`, "Sharing on OpenGame".
- Deploy with the OpenGame CLI (`npm i -g @opengamehq/cli`, `opengame login`, then
  `opengame deploy . --wait`). While the entry is live, a redeploy goes live by itself once review passes.
- The CLI keeps the link to this game in `.opengame/project.json`, which is gitignored. On a new machine
  run `opengame link` to connect the folder to the game id above before deploying, or the deploy makes a second game (and spends
  the second entry).

## Rules it meets

- Draws and plays offline (the review sandbox has no internet): free drive, time trials and the solo
  missions with a crew (see crew.md) need no server. Online rooms need the Worker.
- Desktop, keyboard and mouse, no login, ads or tracking; checked at 1920x1080, 1366x768, 2560x1440,
  3440x1440 and 1024x640.
