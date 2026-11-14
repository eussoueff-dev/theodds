# Tasks: Core App + Crate Mode

Work one task at a time. Finish and test each task before starting the next. Each task ends with a "Test" list for the host to check.

- [x] 1. Project setup check, theme and app shell
  - [x] 1.1 Check that `npm run dev`, `npm run build` and `npm test` all run.
  - [x] 1.2 Install `@fontsource/big-shoulders-display` and `@fontsource/barlow` and import them in `main.js`.
  - [x] 1.3 Write `src/styles/theme.css`: color, font, glow and spacing tokens from the design, base page styles and the focus ring.
  - [x] 1.4 Build the app shell in `index.html`: header (wordmark, mode select, sound and fullscreen buttons), host panel and stage with floodlight beams and the Draw button. Use static placeholder content.
  - [x] 1.5 Add the responsive layout: two columns at 1920x1080 with no scrollbars, stacked at 360px.
  - **Test:** The page shows the stadium night shell with the right fonts at 1920x1080 and at 360px wide. There is no scrollbar on desktop, and Tab shows a gold focus ring.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 2. `core/picker.js` with unit tests
  - [x] 2.1 `parseNames(text)`.
  - [x] 2.2 `parseCsv(text)`.
  - [x] 2.3 `secureRandomInt(max, fillRandom)` with rejection sampling.
  - [x] 2.4 `pickWinner(names)` returning `{ index, name }`. It throws when there are fewer than 2 names.
  - [x] 2.5 `removeAt(names, index)` and `createHistory()`.
  - [x] 2.6 `src/core/picker.test.js` covering parsing, rejection, a fairness distribution check, the fewer-than-2 error, removal and history.
  - **Test:** `npm test` passes all picker tests.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.4, 2.6, 5.3, 5.11_

- [x] 3. Name input UI and CSV upload
  - [x] 3.1 Wire the name box to `parseNames` on every input. Show the live count.
  - [x] 3.2 Disable the Draw button and show "Add at least 2 names" when there are fewer than 2 names.
  - [x] 3.3 CSV upload with `file.text()` and `parseCsv`. Replace the name box contents with the loaded names.
  - [x] 3.4 Show an error message for an unreadable or empty file and keep the names unchanged.
  - **Test:** Paste names with blank lines and extra spaces, and check the count. With 1 name the Draw button is disabled. Upload a CSV with quoted names and a few columns, and only the first column loads. Upload an empty file and an error shows.
  - _Requirements: 1.1–1.10_

- [x] 4. `core/sound.js` and `core/winner.js`
  - [x] 4.1 `createSound()`: generate the tick and win WAV clips in code, play them through Howler, add on/off, and rate-limit ticks.
  - [x] 4.2 `showWinner(stageEl, name, options)`: flash, win sound, confetti on a canvas inside the stage, big fitted name, and dismiss with the button, Enter or Escape.
  - [x] 4.3 Add a temporary "test winner" hook in `main.js` so the winner screen can be checked before Crate exists. Remove it in Task 5.
  - **Test:** Trigger the test winner. The screen flashes, the chord plays, confetti falls on the stage and the name is large. A very long name still fits. Next draw closes the screen. With sound off, nothing plays.
  - _Requirements: 3.7, 4.1–4.6, 5.5_

- [x] 5. `modes/crate.js`
  - [x] 5.1 Pure helpers `buildStrip(names, winner)` and `stopX(geometry, offset)` with unit tests in `src/modes/crate.test.js`.
  - [x] 5.2 `mount(container)`: the viewport, the strip of tiles with rarity borders, the gold center marker and edge fades.
  - [x] 5.3 `play(names, winner, options)`: a GSAP `power4.out` tween on `x`, a tick per tile, a shorter spin when `reducedMotion` is true, and the Promise resolves on stop.
  - [x] 5.4 `destroy()`: kill the tween, remove elements and resolve any pending Promise.
  - [x] 5.5 Wire the full draw flow in `main.js`: pick, lock the UI, `play`, `showWinner`, add to history, unlock. Remove the Task 4 test hook.
  - **Test:** `npm test` passes the crate tests. Run 5 draws. Each time the strip slows smoothly and stops on the name that the winner screen shows, and the marker lands at different spots inside the tile. Ticks slow down with the strip. The DevTools Performance panel shows about 60fps during the spin.
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 3.1–3.11_

- [x] 6. Mode switcher, history, fullscreen and toggles
  - [x] 6.1 Mode `<select>` built from the `MODES` registry. Switching calls destroy, then load and mount. It is disabled during a draw.
  - [x] 6.2 Winner history list in the host panel: newest first, with draw numbers.
  - [x] 6.3 "Remove winner after pick" toggle: removes one entry with `removeAt` after the winner screen closes and updates the name box and count.
  - [x] 6.4 Sound toggle connected to `sound.setEnabled`. (Done early in Task 4, needed for its test.)
  - [x] 6.5 Fullscreen button on the stage. The label follows the fullscreen state, and the button is hidden when fullscreen is not supported.
  - **Test:** With remove winner on and a list of "A, A, B, C", draw until A wins once. Only one A is removed. History shows each winner with its number. In fullscreen, only the stage shows, and confetti and the winner screen are visible. Esc exits fullscreen. The mode switcher and Draw button are greyed out during a spin.
  - _Requirements: 5.1–5.11_

- [x] 7. Polish and responsive check
  - [x] 7.1 Check the layout at 1920x1080, 1366x768, 768px and 360px. Fix any overflow.
  - [x] 7.2 Check contrast of all text against the AA (4.5:1) target.
  - [x] 7.3 Check reduced-motion behavior.
  - [x] 7.4 Do a full event run-through: 40 names, 10 draws in a row with remove winner on, ending with fewer than 2 names.
  - **Test:** The run-through works without a reload, and the Draw button disables when 1 name is left. The layout looks right at every size listed. The OS reduced-motion setting gives a short spin with no flash.
  - _Requirements: 6.1–6.5, 1.10_
