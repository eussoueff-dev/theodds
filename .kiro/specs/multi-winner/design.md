# Design: Several Winners in Wheel and Crate
## Overview
| File | Change |
|---|---|
| `index.html` | A winners control (`#winners-control`: −, "3 winners", +) next to Draw, hidden by default. |
| `src/styles/theme.css` | Styles for the control. Draw and the control sit side by side, and wrap on narrow screens. |
| `src/main.js` | Owns N. Shows the control for modes with `maxWinners()`. Draws with `playRound` when N ≥ 2, with `play` when N = 1. Multi-pick removed from `MODES`. |
| `src/core/round.js` | Gains `clampWinners(n, entryCount, modeMax)` and `winnersLabel(n)` (moved from Multi-pick). |
| `src/modes/wheel.js` | `maxWinners()`, `preview(names, { winners })` with N pointers, `playRound()`, pure helpers. `play()` is unchanged. |
| `src/modes/crate.js` | `maxWinners()`, `preview(names, { winners })` with N strips, `playRound()`, pure helpers. `play()` is unchanged. |
| `src/modes/multipick.js`, `multipick.test.js` | Deleted. |
| `.kiro/steering/structure.md` | Interface updated (decision Q5). |
| `core/picker.js` | **No change.** |
## Mode interface (decision Q5)
```js
// OPTIONAL, for modes that can show several winners at once (both or neither):
maxWinners()                         // the most winners this mode can show in one draw
playRound(names, winners, options)   // Promise; reveals all winners[0..N-1] in one animation
                                     // winners: [{ name, index }], index = position in names
preview(names, { winners })          // the second argument is new and optional: N for the waiting state
```
- `roundSize()` is removed. `main.js` decides N.
- With N = 1, `main.js` always uses `play()`, so single draws look exactly as before.
- `winners` are decided by `pickRound` before `playRound` is called, and must be revealed exactly.
## The winners control (main.js)
- `chosenWinners` is the host's choice (starts at 1). The number in use is `clampWinners(chosenWinners, names.length, mode.maxWinners())`, so a short list lowers it and the choice comes back when the list grows.
- Visible only while the current mode has `maxWinners()`. Otherwise every draw has 1 winner.
- − is disabled at 1 and + at the limit. Both are disabled during a draw (in `setDrawing`).
- Changing N calls `refreshPreview()`, which passes `{ winners }` to `preview`, so the pointers or strips change straight away.
- Buttons: `aria-label` "Fewer winners" / "More winners", 44px, gold focus ring. The label is `aria-live="polite"`.
- Layout: `.stage__actions` holds a row with the control on the left of Draw. Below 600px the row wraps, the control above Draw.
## Wheel with several pointers (decision Q2)
**Where the pointers go.** Pointer j (0 to N−1) sits at the start of segment `s_j = round(j × n / N)`, at angle `s_j × 360 / n`. Pointer 0 stays at 12 o'clock. The spacing is as even as the segments allow: with many names it is exactly even; with few names it moves by at most half a segment. The positions depend only on n and N, never on the winners, so they are shown in the waiting state.

**Why this lines up.** Every pointer is a whole number of segments from pointer 0. So when the wheel rests at a rotation where pointer 0 is `offset` through some segment, every other pointer is `offset` through its own segment too. One rotation puts a winner under every pointer, and all pointers pass pegs at the same moment (one tick, every flapper kicks).

**At Draw (N ≥ 2):**
1. `arrangeForWinners(names, winners, n)` builds the wheel order for this draw: winner j at segment `s_j`, the other entries shuffled into the remaining segments (looks only). Entries are tracked by index, so duplicates work.
2. The new face is painted on a second canvas (`.wheel__next`) and cross-faded in over 0.35 s, all at once. No segment changes on its own.
3. The spin: `stopRotation(start, 0, n, offset)` (pointer 0 on segment 0, where winner 0 is), 9 s, the same crawl ease and minimum turns as the single spin. Reduced motion: 3 s, 2 turns, `power2.out`, no cross-fade animation (instant swap).
4. The highlight: `paintWheelShade` accepts a list of segments and dims everything else, outlining all winners.
5. Hold 0.6 s, then resolve. `main.js` shows `showWinners`. After the screen closes, `preview()` paints the list in its normal order again.

**Pointer elements.** Each pointer is a `.wheel__arm` (fills the wheel, `rotate(angle)`, set once, never animated) holding the existing `.wheel__pointer` and flapper. With N = 1 there is one arm at 0°, so the single wheel looks the same.

**Pure helpers (tested):**
```js
pointerSegments(n, count)                    // [s_0..s_count-1], s_0 = 0, all different
arrangeForWinners(names, winners, n, random) // names in wheel order for this draw
```
## Crate with several strips (decision Q3)
- **Waiting state:** N rows of mystery tiles, one marker line running through all rows.
- **Size:** with N ≥ 2 the rows share the stage height. `rowTileHeight(height, rows)` gives each tile's height (6% padding, 6% gaps, 24–140px). Tiles are wide and short (width = 2.3 × height) with the name on one line at 38% of the tile height. *(Changed in Task 4: the first version, 1.7 × height with two-line names at 27%, gave 9.5px names for 10 strips on a 1366x768 laptop.)* With N = 1 the CSS sizes from the single Crate are used unchanged.
- **At Draw:** each strip j gets its own `buildStrip(names, winners[j].name)` and its own random stop offset. All strips start together.
- **Stops (Q3):** strip j lasts `stripDuration(j)` = 7 s + 0.4 s × j (reduced motion: 2.5 s + 0.15 s × j), so they stop top to bottom. As each strip stops, its winner tile lights up, the rest of that row dims, and the `hit` sound plays.
- **Ticks:** one tick whenever any strip's tile under the marker changes; the sound helper's rate limit keeps it from buzzing.
- **Resize:** every stopped strip is moved back so the marker stays on its winner tile.
- **Pure helpers (tested):** `stripDuration(j, reducedMotion)`, `rowTileHeight(height, rows)`.
## Removing Multi-pick (M7)
- `multipick.js` and its tests are deleted; its line in `MODES` goes.
- `round.js` keeps `pickRound`, `roundLimit` and `MAX_ROUND`, and gains `clampWinners` and `winnersLabel` with their tests.
- `showWinners` in `core/winner.js` is unchanged.
- The Multi-pick spec folder gets a note at the top: replaced by this spec.
## Error handling
| Case | Behavior |
|---|---|
| Fewer than 2 names | Control shows "1 winner" with both buttons disabled; Draw disabled as before. |
| N larger than the list allows | Lowered to entries − 1 (M4); the host's choice comes back when the list grows. |
| Switching to Cards, Roulette or Walkout | Control hidden, draws have 1 winner. Switching back restores the choice. |
| Winner not in the list | `playRound` rejects; `runRound` logs it. Can't happen through the UI. |
| Mode destroyed mid-draw | All tweens killed and the pending Promise resolved, as in every mode. |
## Testing strategy
- `round.test.js`: `clampWinners` (limits, mode max, short lists, decimals), `winnersLabel`.
- `wheel.test.js`: `pointerSegments` (s_0 = 0, distinct, in order, near-even spacing, n = N+1 up to 500); `arrangeForWinners` (every entry exactly once, winner j at `s_j`, duplicates); one rotation puts every winner under its pointer for many n and N.
- `crate.test.js`: `stripDuration` order and spacing; `rowTileHeight` fits the rows.
- Browser: control limits and visibility; N = 1 unchanged in both modes; N = 3 and 10 draws match the summary screen; duplicates and removal; reduced motion; resize and fullscreen mid-draw; layouts at 1920x1080, 1366x768, 768 and 360; mode switching leaves nothing behind; `core/picker.js` unchanged.
## Notes from Tasks 2–4
- **Wheel:** 3 winners on 12 names stop at 9.6 s and the winner screen opens at 10.4 s, at 60 fps (worst frame 17 ms). The highlight was checked under every pointer, including after the stage was resized mid-spin (6 pointers). 10 pointers fit on a 12-name wheel. With 1 winner the wheel has one pointer at 12 o'clock and spins as before (10.0 s).
- **Crate:** 5 strips stop at 7.0, 7.4, 7.8, 8.2 and 8.6 s; 10 strips finish at 10.6 s and the screen opens at 11.7 s. The tile under the marker matched the summary screen every time, including after a resize. One 50 ms frame at the start of a 5-strip race (350 tiles are built at once). With 1 winner the tiles are 230 × 189 px at 1920x1080, as before.
- **Name size with 10 strips:** 1920x1080: 14.6px before the Task 4 change, 23.2px after; 1366x768: 15.2px; 768 wide: 14.4px; 360 wide: 10.3px (phones only). Long names end in "…" on the tile; the summary screen shows them in full.
- **Control:** kept across Wheel and Crate (3 → 3 after Cards, Roulette and Walkout draws); hidden in the other modes, which still draw 1 winner; lowered to 2 for a 3-name list and back to 3 when the list grows; locked during a draw. It sits left of Draw and wraps above it on narrow screens.
- **Duplicates and removal:** `A, A, B, C` with 3 winners picked both A entries in some rounds, and removal left exactly the one entry that didn't win. With removal off, the list stayed unchanged.
- **Mode switching** leaves one mode root, one mode style tag and no running animations.