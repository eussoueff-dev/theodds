# Tasks: Card Shuffler Mode

Work one task at a time. Finish and test each task before starting the next. Each task ends with a "Test" list for the host, then a commit and push to GitHub (`origin/master`).

- [x] 1. New card sounds in `core/sound.js`
  - [x] 1.1 Generate the `card` swish and the `flip` snap, the same way as `tick` and `win`.
  - [x] 1.2 Make the rate limit per sound (`tick` 25 ms, `card` 30 ms).
  - **Test:** All existing tests pass. Crate and Wheel sound the same as before. In the console, `sound.play('card')` and `sound.play('flip')` both play. (A temporary console hook is added for this and removed in Task 3.)
  - _Requirements: 2.3, 3.5, 4.4_

- [x] 2. Pure helpers, with unit tests
  - [x] 2.1 `gridLayout(n, width, height, options)`.
  - [x] 2.2 `randomSlot`, `deckCount`, `cardsLabel`.
  - [x] 2.3 `riffleOrder` and `dealDelay`.
  - [x] 2.4 `src/modes/cards.test.js` covering every case in the design's testing strategy.
  - **Test:** `npm test` passes the new Cards tests and all the old ones.
  - _Requirements: 3.1–3.3, 3.6, 1.2_

- [ ] 3. Waiting deck (`mount`, `preview`, styles, sizing)
  - [ ] 3.1 Elements and styles: card back, deck stack, count, Shuffle button. Theme tokens only.
  - [ ] 3.2 `preview(names)`: rebuild the stack and the count.
  - [ ] 3.3 `ResizeObserver` sizing for the deck, hero and grid variables.
  - [ ] 3.4 Add Cards to `MODES`, with a `play()` stub that resolves straight away. Remove the Task 1 console hook.
  - **Test:** Switch to Cards. You see a neat face-down deck. With 0–1 names there is no count. Type names and "N cards" updates. Resizing keeps the deck centered and in proportion. Crate and Wheel still work.
  - _Requirements: 1.1–1.5, 6.1, 7.1_

- [ ] 4. Shuffle (button and shared timeline)
  - [ ] 4.1 `shuffleTimeline(cuts)` with riffle and cut steps, and card sounds.
  - [ ] 4.2 Shuffle button behavior: presses during a shuffle are ignored, and it is disabled during a draw.
  - [ ] 4.3 Reduced-motion shuffle (about 0.5 s).
  - **Test:** Press Shuffle. The deck splits, riffles together with interleaving cards, cuts and squares up in about 2 s, with swish sounds. Press it repeatedly: extra presses mid-shuffle are ignored. No winner appears, the history doesn't change and the list doesn't change. Performance shows about 60fps.
  - _Requirements: 2.1–2.4, 7.1–7.3, 7.6–7.8_

- [ ] 5. The draw (`play`, `destroy`)
  - [ ] 5.1 Draw timeline: shuffle, then deal into the grid, pause, lift the hero from a random slot, build-up, flip with the name written in at flip start, fade the others, hold, resolve.
  - [ ] 5.2 Draw during a running Shuffle stops it and starts the draw.
  - [ ] 5.3 Reduced-motion draw (about 3 s, crossfade instead of the 3D flip).
  - [ ] 5.4 `destroy()`: kill all timelines, resolve any pending Promise, disconnect the observer, remove the elements and styles.
  - **Test:** With 12 names, Draw runs about 9 s. The card face shows the same name as the winner screen. Before the flip, searching the page (DevTools Elements, Ctrl+F) finds no name inside the cards. Other cards fade away face down. Sounds play in time. About 60fps.
  - _Requirements: 3.1–3.5, 4.1–4.5, 5.1–5.4, 6.4, 7.4, 7.5_

- [ ] 6. Integration and polish
  - [ ] 6.1 Switch Crate, Wheel and Cards several times, with a draw in each. No leftover elements, styles or running animations.
  - [ ] 6.2 Duplicates and removal: with `A, A, B, C` and remove winner on, one A is removed and the deck count updates.
  - [ ] 6.3 Fullscreen and resize during a draw: the grid reflows, the hero stays centered and the reveal finishes correctly.
  - [ ] 6.4 Layout at 1920x1080, 1366x768, 768px and 360px. Contrast of the card face and back.
  - [ ] 6.5 Size runs: 2, 40, 300 and 500 entries. About 60fps up to 300, and 500 completes correctly.
  - [ ] 6.6 Confirm `core/picker.js` is unchanged since the last commit.
  - **Test:** Everything above works without a reload. Then commit and push.
  - _Requirements: 3.2, 3.4, 3.6, 5.5, 6.2, 6.3, 6.5_
