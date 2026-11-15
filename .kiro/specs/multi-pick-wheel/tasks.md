# Tasks: Multi-pick Wheel Mode

Work one task at a time. Finish and test each task before starting the next. Each task ends with a "Test" list for the host, then a commit and push to GitHub (`origin/master`).

- [x] 1. Round plumbing
  - [x] 1.1 `src/core/round.js` with `pickRound`, and `src/core/round.test.js`, including the fairness check.
  - [x] 1.2 `showWinners()` in `core/winner.js`. The shared overlay, flash, confetti and dismiss code is split out of `showWinner`, which must look and behave exactly as before.
  - [x] 1.3 The round flow in `main.js`: pick, lock, `playRound`, history, `showWinners`, remove winners if the toggle is on, unlock.
  - [x] 1.4 Update `structure.md` with `roundSize`, `playRound` and `core/round.js`.
  - [x] 1.5 A stub `multipick.js` (N fixed at 3, `playRound` resolves straight away) and its `MODES` line, so the flow can be tested end to end.
  - **Test:** `npm test` passes. In Multi-pick (stub), Draw shows a winner screen listing 3 different winners, and the winners list gets 3 numbered lines. With remove winner on, the 3 leave the name list. Crate, Wheel, Cards and Roulette are unchanged, and their single winner screen looks the same as before.
  - _Requirements: 2.1–2.5, 4.1–4.4, 5.1, 5.2_

- [x] 2. Share the wheel drawing
  - [x] 2.1 Move Wheel's face drawing into an exported `paintWheelFace(canvas, size, names)`. Wheel's `drawFace()` calls it. (Also shared: `paintWheelShade(canvas, size, n, k)` for the winner highlight.)
  - **Test:** All Wheel tests pass. Wheel mode looks the same with 0, 12, 40 and 200 names, and a Wheel draw works as before.
  - _Requirements: 5.2_

- [x] 3. Multi-pick waiting state
  - [x] 3.1 Pure helpers (`maxWinners`, `clampWinners`, `winnersLabel`, `spinPlan`, `removeEntry`) and `src/modes/multipick.test.js`.
  - [x] 3.2 `mount`, `preview` and styles: the counter, the wheel (via `paintWheelFace`), the pointer, the flapper and the glow, plus `ResizeObserver` sizing.
  - [x] 3.3 The N control on the stage: − and + with their limits, the label, `roundSize()`.
  - **Test:** Switch to Multi-pick. You see "3 winners this round", the wheel with every name, and the − 3 winners + control. With 3 names the maximum is 2; with 2 names it's 1, with both buttons limited. N never goes above 10. Removing names lowers N automatically. The wheel stays sharp when resized.
  - _Requirements: 1.1–1.5, 5.6_

- [ ] 4. The round (`playRound`, `destroy`)
  - [ ] 4.1 Spins: the first one 9 s, later ones 5 s, with the crawl, ticks and flapper, each stopping on its pick.
  - [ ] 4.2 Highlight, the "Winner i of N" banner and the counter.
  - [ ] 4.3 Removal: paint the next wheel, cross-fade, swap, keeping the rotation.
  - [ ] 4.4 Reduced motion: 3 s spins, a 1.2 s banner, a quick fade.
  - [ ] 4.5 `destroy()`: kill everything, resolve any pending Promise, remove the elements and styles.
  - **Test:** With 12 names and N = 3, Draw runs three spins (about 28 s). Each stops on a different name, each shows its banner, and each winner's segment leaves before the next spin. The summary lists the same 3 names in the same order as the winners list. About 60fps. N = 10 with 40 names also works.
  - _Requirements: 3.1–3.7, 2.2–2.4_

- [ ] 5. Integration and polish
  - [ ] 5.1 Switch between all 5 modes several times, with a draw in each. No leftover elements, styles, sounds or running animations.
  - [ ] 5.2 Remove winner on and off. Duplicates: with `A, A, B, C` and N = 2, the round can pick both A entries, and removal takes exactly the picked entries.
  - [ ] 5.3 Fullscreen and resize during a round.
  - [ ] 5.4 Layout at 1920x1080, 1366x768, 768px and 360px, including the summary screen with 10 winners. Contrast.
  - [ ] 5.5 Confirm `core/picker.js` is unchanged since the first commit.
  - **Test:** Everything above works without a reload. Then commit and push.
  - _Requirements: 5.3–5.6, 2.5_
