# Playtest list: the missions and everything since the first kit

Run `playtest-2p.md` first (the plank gate, ping wheel, battery, radio, rescue, F3 numbers). This list covers what was built after it. You need **two players** for most of it (open the invite link in a second browser or send it to a friend). One-player tests are marked **solo**.

For each item write **worked**, **awkward** or **broken** and one sentence. What I most need is the **feel** items (marked with a star), because the tests cannot judge them.

## Keys

W A S D drive, Space jump, Shift nitro, **C handbrake**, V orbit camera, 1 2 3 4 switch car, F plank, T return plank, Q ping wheel, **G low range (Hauler, Relay)**, **4 to 9 pick a toolbox slot, E drop, X pick up**, **B Relay charges the battery**, **Z Hauler winch**, M mute, F3 performance panel, Tab the co-op panel (missions are started here). Add `&debug` to the link for K (flip) and R (reset at once).

## 1. Missions in general (2 players)

1. Open the co-op panel (Tab). Alone, every mission button should say it needs 2 players and be greyed out.
2. With two players, start any mission. **Both** screens should show the same checklist, the same clock, and a toast saying who started it.
3. Finish one. Both should get a results card with stars (finish, under the par time, no resets) and the clock should stop. The card goes away by itself after about 14 s.
4. Press "End the mission" part way. Both should be told it ended. Start another straight away.

## 2. Tutorial: The Terrace (2 players)

Start **Tutorial: The Terrace**. First tick off the controls: drive off the patio, jump (Space), nitro (Shift), drift (hold C in a turn). Then the plank: with two, hook one end each (F), carry it to the raised platform's wall and set it down (F, both). Alone, hook one end and drag it, plank pointing at the wall, and let go. Drive up. Reset costs a star: press R while flipped (with `&debug`) and check "no resets" is lost.

- ★ Does the controls stage teach without nagging?

## 3. The toolbox (solo or 2 players)

- The bottom of the screen shows six slots (2 beacons, 2 stakes, 2 cones). Press **5 to 9 or 0** or click to pick one, **E** to drop it in front of the car, **X** next to it to pick it up. A prompt "X: pick up the ..." should appear when you are close.
- With two players, the other player should see the item appear and get a toast. They can pick it up too. Each of you has your own selected slot.
- Reload one browser: the box and the items should still be there. Leave the room empty for a minute and come back: it should be fresh.
- ★ Do the models read clearly (teal pole, wooden stake, orange cone)? Are the keys easy to hit while driving?

## 4. Dead Signal (2 players)

Start **Dead Signal**. It turns the radio range on by itself.

- The lost car is far to the **north east** (about 87 m from the start). Without help you cannot drive that far: your throttle cuts at the edge of the base's reach (48 m).
- Drop **beacons** (they carry the signal 30 m each, and must be linked to the base or to each other) or park a Relay. Two beacons, spaced about 25 to 30 m apart heading out, are enough. Rings on the ground show the coverage (dim means not linked).
- A small list under the signal bars shows your teammate's signal (red "NO SIGNAL" if they are out of range).
- Drive out, then the **Relay (key 3) parks next to the lost car and presses B**. It should wake up (red light turns green) and the mission completes. Press B twice quickly: the second should be refused (20 s cooldown).
- ★ Is the Relay's job fun, or a chore? Is B easy to find? Does the radio lag feel right at the edge?

## 5. Mud Bog Rescue and the winch (2 players)

Start **Mud Bog Rescue**. A little yellow bot car is stuck in the mud somewhere new each run, with an amber beam over it.

- The first stage ticks when either car drives within a few metres of the bot. Do not drive into the deep middle: it will swallow your car too (a stake, E, gives the Hauler something to winch to).
- The Hauler (key 2) parks on firm ground within 25 m and presses **Z**: it should say "Z: winch the bot". A cable shows, the team battery reads "1 boosting", and the bot rocks slowly toward you.
- ★ It needs about 14 s of winching, more than one full battery. The battery will run dry: the Relay (key 3) tops it up with **B**. Is the Relay's job obvious?
- Once it is out it comes to you by itself and hitches ("Hitched!"), the winch lets go, and you tow it to the green flag. The bot trails on a short rope.
- ★ Does the tow feel good? Does the bot get stuck behind trees or fences?
- Known limit: someone who joins mid-run will not see the bot's progress.
- Try without a Hauler: the stuck player should be able to **dig out alone** by holding the throttle (14 s for the Scout).
- ★ Does the winch pull feel good, or does the car get thrown about? Does the battery run out too fast (a full battery is 10 s of reeling)? The Relay can top it up with B.
- A stake works as an anchor: drop a stake from the toolbox, then press Z as the Hauler near it to pull yourself to it.

## 6. Effects (solo)

Drive on each surface at speed. You should see: dust on grass and patio, big tan puffs on sand, dark chunks in mud, white spray in the pond, grey flicks on gravel. Sliding on the patio leaves **tyre smoke and dark tyre marks** that fade after about 20 s. Hops and landings throw a puff. Nitro leaves orange sparks. Other players' cars throw dust too.

- ★ Are they too big, too faint, too many? Do they hide the car?
- **F3 has a "Dust, spray, tyre marks" switch.** Note the fps, the `JS` and `submit` lines with it on and then off, in the grass and on the patio. This is the number I need.

## 7. The drift (solo)

At speed (above about 5 m/s), hold **C** while steering, or steer hard into a turn. Let go of C and straighten and it should recover by itself.

- ★ This is the one I could only test in physics. Does it feel good? Is the Scout's slide too wild or too tame? Does the car fight you (the front wheels counter-steer toward where you are going)? Does the Hauler feel like a controlled pivot? The Relay in between?
- Does it ever spin out or flip? (It should not.) Does it speed up too much or lose too much speed?
- The squeal should follow the slide. The nitro bar should fill while you drift (alone only).
- Mud and water should never drift.

## What to send me

- worked, awkward or broken for each section, and the starred answers.
- The F3 numbers with effects on and off (section 7), and the plank gate result from `playtest-2p.md`.
- Anything that confused you without being asked, and anything that looked wrong.
