# Baked terrain colour

Roadmap Step 7, first change. The terrain's colour (grass mottling, paver grout, sand ripples, mud, rock cracks, gravel) was worked out by a shader that ran about 15 noise patterns for every pixel, every frame, even with no grass drawn. Now it is rendered once, from above, into a texture, and each frame reads that.

## What changed

- At start the game draws the terrain mesh once with an orthographic camera looking straight down, using the very same colour code as before, into a 2048 by 2048 texture (about 21 MB with mipmaps, 7.8 cm of yard per pixel). It takes a moment once, not per frame. The card's texture limit is respected, and the size never exceeds 4096.
- Each frame a pixel does one texture read plus three things that need to stay live: a fine grain up close (it fades with distance so it never shimmers), the patio's grout lines (too thin for the picture), and the hedge up the fence (a picture from above cannot hold a wall).
- Lighting, shadows, the baked vertex occlusion and the mud's wet shine still work as before.
- Mipmaps and 8x anisotropic filtering mean the distant ground is smoother than before, not shimmering noise.
- `?terrain=live` starts without the bake. The F3 panel has a **"Baked terrain colour"** switch and a line saying which one is on, so you can flip between the two and read the fps.

## Why it matters for the tracks

Race tracks will be roads and dirt ribbons laid into the terrain. They are just more surface weights on the mesh, so they get baked for free and cost nothing extra to draw. Doing the bake first means track paint does not add a single per-pixel noise call.

## Tested

- `tests/terrain-bake.test.ts`: where each corner of the yard lands in the picture, direction of x and z, sizes and memory, the size picked for a card.
- Browser (software renderer): **the baked and live terrain have the same average colour in all four views (patio, mud, sand, rocks), within one level of 255.** Side by side the pavers, grout, sand ripples and the grass edge match. The per-pixel difference (4 to 7 of 255 on average) is mostly the grass blades and the auto quality moving between two screenshots.
- **Not proven: the speed.** My test machine draws with a software renderer, which does arithmetic cheaply and texture reads slowly, the opposite of a laptop graphics chip, and there the bake was 3 to 10% slower, not faster. Whether it helps on your laptop is for your F3 numbers to say.

## How to read it on your machine

Open F3 with Auto quality off, high tier, grass 0, then tick and untick "Baked terrain colour" and note the fps. If baked is not faster, say so and I will take it out of the default.

## Not done

- No 4096 picture on big cards, no virtual (streamed) texture. The yard is small enough for one picture.
- The baked colour does not change at run time, so nothing may recolour the terrain while playing (tracks are part of the terrain, so they are fine; skid marks are separate decals).
