# Key remapping

Settings and the pause menu both open **Controls**, which lists every action with two key slots (a main key and a spare, as W and the up arrow). Click a slot, press the new key:

- **Esc** cancels, **Backspace** or **Delete** clears the slot.
- A key another action had **swaps over**: that action gets this slot's old key, so two actions never share one. The line under the list says what moved.
- An action left with no key at all shows **none** in red, and the line warns about it.
- **Esc, Tab, F3 and 1 to 6** stay where they are (menu, room box, performance panel, car and tool slots).
- **Reset to defaults** puts every key back.

The map is kept in this browser (`blr-keymap`) and applies at once, in play and in both screens.

Code:
- `src/shared/keymap.ts`: the actions, defaults, `bindKey` (with the swap), `clearKey`, `parseKeymap` (mends stored junk, drops reserved keys and repeats), key names.
- `src/client/keymap-store.ts`: the current map, saved and shared; `keyFor(action)` for text that names a key.
- `InputDevices.down(action)` and `pressedAction(action)` read through it. The key hints, the loading tips, the HUD (flipped, hold to restart, muted), the drowning banner and the orbit camera toast name the player's own keys.

Mission objective texts in `src/shared/missions.ts` name the default keys; the mission panel swaps in the player's own (E and X for the beacons).

Not remappable yet: gamepad buttons.

Tests: `tests/keymap.test.ts`.
