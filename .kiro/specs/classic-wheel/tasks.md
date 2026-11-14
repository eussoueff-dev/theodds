# Tasks: Classic Wheel Mode

Work one task at a time. Finish and test each task before starting the next. Each task ends with a "Test" list for the host to check.

- [x] 1. Optional `preview(names)` in the mode interface
  - [x] 1.1 Update `.kiro/steering/structure.md` with the optional `preview(names)` method and its rule (it only changes the drawing, never picks a winner).
  - [x] 1.2 In `main.js`, call `currentMode.preview?.(names)` from `updateNames()` while no draw is running, and right after `mount` in `switchMode()`.
  - [x] 1.3 Add `--stand-2` to `theme.css`.
  - **Test:** `npm test` still passes all 54 tests. Crate works exactly as before: run 2 draws with remove winner on.
  - _Requirements: 5.4, 5.7, 4.4_

- [x] 2. Wheel's pure helpers, with unit tests
  - [x] 2.1 `segmentIndexAt(rotation, n)` and `pickSegment(names, winner, random)`.
  - [x] 2.2 `stopRotation(start, k, n, offset)` and `randomOffset(random)` (15–85%).
  - [x] 2.3 `crawlPower(distance, crawl)` and the `crawlDistance(n)` rule.
  - [x] 2.4 `segmentColor(i, n)` and `labelFontSize(n, radius)`.
  - [x] 2.5 `src/modes/wheel.test.js` covering every case in the design's testing strategy.
  - **Test:** `npm test` passes the new wheel tests and all the old ones.
  - _Requirements: 1.4, 1.5, 2.3, 2.4, 2.5, 4.1–4.3_

- [x] 3. Drawing the wheel (`mount`, `preview`, sizing)
  - [x] 3.1 `mount(container)`: elements, styles, `ResizeObserver` sizing, and waiting for the font once.
  - [x] 3.2 `drawFace()`: segments, dividers, labels with ellipsis, the rule for hiding labels, rim, pegs (and the dotted ring above 360), hub, and the placeholder wheel. Sharp at `devicePixelRatio` up to 2.
  - [x] 3.3 `preview(names)`: redraw the face for the new list and clear the shade.
  - [x] 3.4 Pointer and flapper styles, plus the static glow halo.
  - [x] 3.5 Add Wheel to `MODES` in `main.js`, with a `play()` stub that resolves straight away so the app doesn't break.
  - **Test:** Switch to Wheel. With 0–1 names you see the placeholder wheel. Paste 12 names and the wheel updates as you type. 40 names have readable labels. 200 names show segments with labels hidden and small pegs. Resize the window and the wheel stays sharp and round.
  - _Requirements: 1.1–1.9, 5.1, 5.4_

- [x] 4. Spin, ticks, flapper and highlight (`play`, `destroy`)
  - [x] 4.1 `play()`: pick the segment, work out the stop rotation and crawl power, and run the GSAP rotation tween on `.wheel__disc`.
  - [x] 4.2 Ticks and flapper kicks on each segment change (flapper kicks limited to one every 40 ms).
  - [x] 4.3 Winner highlight: draw the shade, fade it in, hold, then resolve.
  - [x] 4.4 Reduced motion: 3 s, `power2.out`, a minimum of 2 turns, a small flapper tilt.
  - [x] 4.5 `destroy()`: kill all tweens, resolve the pending Promise, disconnect the observer, remove the elements and styles.
  - **Test:** Run 5 draws with about 12 names. Each spin is about 9 s with a slow crawl at the end, and the pointer always rests inside the winner's segment, away from the pegs. The winner screen shows that name. Ticks and the flapper match each peg, and the flapper still moves with sound off. Performance shows about 60fps.
  - _Requirements: 2.1–2.9, 3.1–3.4, 4.1–4.3_

- [ ] 5. Integration and polish
  - [ ] 5.1 Switch Crate → Wheel → Crate several times. No leftover elements, styles or running tweens.
  - [ ] 5.2 Duplicates and removal: with `A, A, B, C` and remove winner on, one A is removed and the waiting wheel redraws with 3 segments.
  - [ ] 5.3 Fullscreen and resize during a spin: the wheel stays sharp and stops on the winner.
  - [ ] 5.4 Layout at 1920x1080, 1366x768, 768px and 360px. Contrast of the labels on all three segment colors.
  - [ ] 5.5 Run-through: 200 names, 5 draws with remove winner on, at about 60fps, with no console errors.
  - **Test:** Everything above works without a reload, and `core/picker.js` is unchanged.
  - _Requirements: 4.4, 5.2, 5.3, 5.5, 5.6_
