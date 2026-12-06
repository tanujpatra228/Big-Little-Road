# The car bar

A quiet hotbar at the bottom centre. Four small slots, each a picture of a car (rendered once from the
real 3D models) with its number key in the corner. It sits at 42% opacity and brightens for two seconds
after you switch, and while the pointer is over it.

- Keys 1 to 4 pick the car in that slot. Click works too.
- Drag a slot onto another to swap them. The order is saved in settings as `carOrder` (Settings has a
  "Car order: Reset" button).
- In a race the bar shows the lock and the 20 s switch cooldown as a fill, so a refused switch is never a mystery.

Code: rules in `src/shared/car-slots.ts` (parse, swap, key lookup), pictures in
`src/client/render/car-thumbs.ts`, view in `src/client/ui/hotbar.ts`, wiring in `src/client/game/car-bar.ts`.
