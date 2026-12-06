# Track drawing, step E1: a pen stroke becomes a road

The first step of the track editor (PLAN.md section 0f). `compileStroke` in `src/shared/track-draw.ts` takes the path of a pen, in world metres and in the order it was drawn, and returns an ordered road or the reason it cannot be one. No screen, no physics: pure numbers, tested in node, and the room can run the same check later.

## Why the order matters

Every point of the road knows its place along it (`s`, metres from where the pen went down). Where the road crosses itself, the two passes are two different places on the road, not one, so a figure-eight keeps its lap progress. The result lists each crossing as `{ s1, s2, x, z, angle }`.

## What it does

1. **Trims an overshoot.** A circle drawn past its own start is cut where its end crosses its beginning at a shallow angle (under 35 degrees), so it becomes a clean circuit. A steep crossing is left alone: that is a real crossing.
2. **Resamples** every 2 m (the spacing of every track path).
3. **Closes or not.** Lift the pen within 25 m of where it went down and the road is a circuit; otherwise it is an open run, a start line and a separate finish. An open road keeps both end points exactly where the pen put them.
4. **Smooths the hand.** A Gaussian along the path, as narrow as will do: the widths 5, 8, 12, 17, 24, 32 m are tried in turn until no bend is tighter than the limit. A clean stroke uses 5 m; a rough hand uses more.
5. **Checks it can be a road.** Each check has its own failure, with a message the editor can show:

| Failure | When |
|---|---|
| `invalid` | a point is not a number |
| `too-short-stroke` | under 40 m of pen, a dot or a tap |
| `too-short` / `too-long` | the road is under 400 m or over 4 km |
| `out-of-bounds` | within a road width and 12 m of the map edge |
| `too-tight` | a bend tighter than the theme allows: 12 m radius on the Field, 16 m on the Moon (says where and how tight) |
| `shallow-crossing` | the road crosses itself at under 35 degrees |
| `too-many-crossings` | more than 3 |
| `overlap` | two far-apart parts of the road are closer than 0.9 of a road width and are not at a crossing: it runs beside or over itself, or an end touches the middle |

Every limit is an option (`DRAW_DEFAULTS`), so the Moon or a wider road can have its own.

## What it gives back

`DrawnTrack`: `closed`, `points` (each with `x, z, s, k, hx, hz`, the same fields as a `PathPoint` in tracks.ts, so the track code takes them as they are), `spacing`, `length`, `startYaw`, `crossings`, the tightest bend as a radius, and how wide the smoothing had to be.

## Honest limits

- **Smoothing shrinks bends a little.** A Gaussian pulls a circle in by about `sigma squared over twice the radius squared`: 0.1% for a 100 m circle at the narrowest step (sigma 5 m), 5% at the widest (32 m). The test holds a 100 m circle to within 4 m of its radius.
- **A deliberate figure eight that ends near its start at a shallow angle** is trimmed like an overshoot. That is the intended behaviour for circles, and it means a very flat figure eight is read as a circuit with a tail cut off.
- **Not yet in the game.** Open roads and the sprint race are in the track code and the race runtime ([open-tracks.md](open-tracks.md), E2); there is no editor screen yet (E3).

## Tests

`tests/track-draw.test.ts` (28): circles keep their radius, the 2 m spacing, arc length, heading and curvature, the direction the pen went, the start point and yaw, ovals, a pen that stops short, an overshoot trimmed, open runs keep both ends, the closing distance, a figure eight with one steep crossing in the middle, a shallow crossing refused and a steep one allowed in the right place, each failure, determinism, a rough hand (2.5 m of wobble), the narrowest smoothing for a clean stroke, option limits and speed.
