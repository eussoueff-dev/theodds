# Tasks: Roulette Mode

Work one task at a time. Finish and test each task before starting the next. Each task ends with a "Test" list for the host, then a commit and push to GitHub (`origin/master`).

- [x] 1. Roulette sounds and loop control in `core/sound.js`
  - [x] 1.1 Generate `roll` (a seamless loop), `clack` and `drop`, the same way as the existing sounds.
  - [x] 1.2 `startLoop`, `setLoopRate`, `setLoopVolume` and `stopLoop`. Loop calls do nothing while sound is off. Rate-limit `clack` to one every 40 ms.
  - [x] 1.3 Add `--roulette-red` and `--roulette-black` to `theme.css`.
  - **Test:** All existing tests pass. Crate, Wheel and Cards sound the same as before. A temporary console hook plays each new sound and the roll loop at different speeds (removed in Task 3).
  - _Requirements: 3.1–3.5, 1.6_

- [x] 2. Pure helpers, with unit tests
  - [x] 2.1 `buildPockets(names, winner, random)` and `pocketColor(i)`.
  - [x] 2.2 `relativeTravel(start, target, minTurns)`.
  - [x] 2.3 `ballPlan(random)`: keyframes for the ball's distance from the center, the wobble and the hit times.
  - [x] 2.4 `src/modes/roulette.test.js` covering every case in the design's testing strategy, including the 10,000-spin capture check.
  - **Test:** `npm test` passes the new Roulette tests and all the old ones.
  - _Requirements: 1.2, 1.3, 1.6, 2.3–2.5, 2.7, 4.1–4.5_

- [x] 3. Waiting wheel (`mount`, `preview`, drawing, sizing)
  - [x] 3.1 Elements and styles: the call row, the wheel square, the ball. Theme tokens only.
  - [x] 3.2 `drawBowl()` and `drawFace()`: red and black pockets, gold frets, labels (hidden when too small), hub and turret, placeholder. Sharp at `devicePixelRatio` up to 2.
  - [x] 3.3 `preview(names)`: build the pockets, redraw, put the ball on the track, show "Place your bets".
  - [x] 3.4 `ResizeObserver` sizing.
  - [x] 3.5 Add Roulette to `MODES`, with a `play()` stub that resolves straight away. Remove the Task 1 console hook.
  - **Test:** Switch to Roulette. You see the bowl, the gold deflectors, 36 red and black pockets with names, the ball on the track and "Place your bets". With 0–1 names the pockets are blank. With 12 names every name appears 3 times, never side by side. With 100 names there are 36 different names. The wheel stays sharp and round when resized. The other modes still work.
  - _Requirements: 1.1–1.10, 5.1, 5.5_

- [ ] 4. The spin (`play`, `destroy`)
  - [ ] 4.1 Rotor tween, the ball's relative angle with `relativeTravel` and `power3.out`, the wobble, and the distance keyframes from `ballPlan`, all in one GSAP timeline.
  - [ ] 4.2 The all-at-once relabel for 36 or more names.
  - [ ] 4.3 Sounds: the roll loop with its rate following the ball, a clack on every hit, the drop at capture. Croupier calls.
  - [ ] 4.4 Highlight and hold, then resolve.
  - [ ] 4.5 Reduced motion (about 3 s).
  - [ ] 4.6 `destroy()`: kill everything, stop the loop, resolve any pending Promise, remove the elements and styles.
  - **Test:** With 12 names, 5 spins of about 10.8 s each. The ball races, drops with "No more bets", clacks off a deflector and over frets, then rides in a pocket while the rotor coasts. That pocket shows the winner-screen name. Sounds follow the ball. About 60fps. With 100 names, all pockets relabel together at the start. Sound off mid-spin silences it at once.
  - _Requirements: 2.1–2.10, 3.1–3.4, 4.1–4.5_

- [ ] 5. Integration and polish
  - [ ] 5.1 Switch between all 4 modes several times, with a draw in each. No leftover elements, styles, sounds or running animations.
  - [ ] 5.2 Remove winner with duplicates (`A, A, B, C`): one A is removed and the waiting wheel redraws.
  - [ ] 5.3 Fullscreen and resize during a spin: the wheel stays sharp and the ball still lands in the winner's pocket.
  - [ ] 5.4 Layout at 1920x1080, 1366x768, 768px and 360px. Label contrast on red and black. The call never overlaps the wheel.
  - [ ] 5.5 Confirm `core/picker.js` is unchanged since the first commit.
  - **Test:** Everything above works without a reload. Then commit and push.
  - _Requirements: 4.6, 5.2–5.5_
