# Design: Multi-pick Wheel Mode

## Overview

Multi-pick is a new mode file, `src/modes/multipick.js`. It looks and sounds like Wheel. One press of Draw runs a whole **round** of N spins, and each spin's winner is taken off the wheel before the next spin.

| File | Change |
|---|---|
| `src/core/round.js` | **New core file.** `pickRound(names, n, pick)` picks N different entries fairly, using `pickWinner` from `core/picker.js`, one after another. It has unit tests. |
| `src/core/round.test.js` | New. Tests for `pickRound`. |
| `src/core/winner.js` | New `showWinners(stage, entries, options)`, a list version of the winner screen. `showWinner` doesn't change. |
| `src/main.js` | A round flow next to the existing single draw, used when the mode has `playRound`. One `MODES` line. |
| `src/modes/wheel.js` | Its face-drawing code is moved into an exported `paintWheelFace(canvas, size, names)`, so Multi-pick draws exactly the same wheel. Wheel's behavior doesn't change. |
| `src/modes/multipick.js` | New. The mode: the N control, the counter, spins, banner, removal and its styles. |
| `src/modes/multipick.test.js` | New. Tests for the mode's pure helpers. |
| `.kiro/steering/structure.md` | The two new optional methods and the new `core/round.js` file. |
| `core/picker.js` | **No change.** |

## Mode interface additions (structure.md)

```js
// Existing
mount(container)
play(names, winner, options) -> Promise
destroy()
preview(names)                          // optional

// New, optional: for modes with several winners per draw
roundSize()                             // -> how many winners the next draw should have
playRound(names, winners, options)      // -> Promise; reveals winners[0..N-1] in order
```

- A mode that has `playRound` must also have `roundSize`.
- `winners` is the ordered list of entries `main.js` has already picked. Each one is `{ name, index }`, where `index` is the entry's position in `names`. The mode only reveals them, in that order.
- Modes without these methods (Crate, Wheel, Cards, Roulette) are untouched. `main.js` uses the round flow only when `currentMode.playRound` exists.

## Fair picks: core/round.js

```js
// Pick n different entries, one after another, each with pickWinner from the
// entries not yet picked. Returns [{ name, index }] where index is the
// position in the ORIGINAL list.
export function pickRound(names, n, pick = pickWinner) { ... }
```

- It keeps a list of the remaining entries' original positions. At each step it calls `pick(remainingNames)`, maps the chosen position back to the original list, and removes that entry.
- Each pick is uniform over the entries still left, which is the same as N separate draws with "remove winner" on.
- `n` is clamped to `1 … names.length - 1`, so at least 2 entries are always left on the wheel for the last spin.
- `core/picker.js` doesn't change. `round.js` only calls `pickWinner`, through the `pick` parameter, so tests can pass in a fake.

## Draw flow for a round (main.js)

```
Draw pressed, mode has playRound:
  n        = clamp(currentMode.roundSize(), 1, min(10, names.length - 1))
  winners  = pickRound(drawNames, n)                    // FAIRNESS: all decided now, before any animation
  lock UI (as for a single draw)
  await currentMode.playRound(drawNames, winners, { sound, reducedMotion })
  entries  = winners.map(w => history.add(w.name))      // each gets its own draw number, in pick order
  render history
  await showWinners(stage, entries, { sound, reducedMotion })
  if removeToggle: remove every winners[i].index from drawNames (highest first), write back to the name box
  unlock UI   -> refreshPreview() shows the waiting wheel for the (possibly shorter) list
```

The single-winner flow stays exactly as it is.

## The winner screen list version (core/winner.js)

```js
showWinners(stageEl, entries, { sound, reducedMotion }) -> Promise   // entries: [{ drawNumber, name }]
```

- It is the same screen as `showWinner`: flash, win sound, confetti on a canvas inside the stage, and dismissing with Next draw, Enter or Escape after 0.7 s.
- The content is a title, "The winners", and a numbered list of names, each with its draw number in gold.
  - 1 to 5 winners: one column, names large (sized to fit, like the single winner).
  - 6 to 10 winners: two columns, unless one column gives bigger text (narrow screens such as a 768px tablet or a 360px phone).
  - **Sizing (`fitWinnerList`):** every row is measured once at 100px. The font size is the smallest of: the height limit (60% of the stage over the rows), the width limit (the widest row in each column plus the column gap must fit the content box), and a cap of 110px for one column or 64px for two.
  - Names are cut off with an ellipsis only below 16px (the full name stays in the tooltip). This never happens on a 1080p projector.
- **Confetti runs without a worker** (`useWorker: false`). canvas-confetti shares one worker between all canvases. A resize while a canvas measures 0x0 (for example, one just removed) makes that worker call `getBoundingClientRect` on an `OffscreenCanvas` and crash. A few hundred particles on the main thread still run at 60fps.
- The names come in one after another, 0.12 s apart (only opacity and transform), or all at once with reduced motion.
- The shared parts (building the overlay, flash, confetti, dismiss) are split out of `showWinner` into internal helpers, so both functions use the same code. `showWinner` looks and behaves exactly as before.

## The wheel drawing (shared with Wheel)

`wheel.js` today has an internal `drawFace()`. Its body moves into an exported function:

```js
export function paintWheelFace(canvas, size, names)   // segments, dividers, labels, rim, pegs, hub, placeholder
```

The winner highlight is shared the same way, as `paintWheelShade(canvas, size, n, k)` (n segments, highlight segment k).

Wheel's own `drawFace()` becomes a one-line call to it. The look, label rules, peg rules and placeholder are unchanged, and Wheel's tests still pass. Multi-pick calls the same function, so both wheels look identical.

The pure helpers used are `segmentIndexAt`, `pickSegment`, `randomOffset`, `stopRotation`, `crawlDistance`, `crawlPower`, `crawlEase` and `segmentAngle`.

## Multi-pick elements

```
.multi                               grid: counter (auto) / wheel area (1fr) / controls (auto)
├── .multi__counter                  "3 winners this round" (waiting) / "Winner 2 of 5" (during a round)
├── .multi__area
│   └── .multi__wheel                square, sized by JS
│       ├── .multi__glow             static halo
│       ├── .multi__disc             ROTATES
│       │   ├── canvas.multi__face   current wheel (paintWheelFace)
│       │   ├── canvas.multi__next   the next wheel, faded in during a removal
│       │   └── canvas.multi__shade  winner highlight
│       ├── .multi__pointer > .multi__flapper
│       └── .multi__banner           "Winner 2 of 5" + name, shown after each spin
└── .multi__controls                 [−]  3 winners  [+]
```

The styles copy Wheel's pointer, flapper, glow and disc rules under the `.multi` prefix, and add the counter, banner and controls. Theme tokens only.

## The N control (decision Q2)

- `roundSize()` returns the current N.
- **Limits:** `maxWinners(entryCount) = clamp(entryCount - 1, 1, 10)`. The `−` button is disabled at 1 and `+` at the maximum.
- **Default** N is 3, lowered to the maximum if needed.
- The host's choice (`chosenWinners`) is stored apart from the value in use (`winnersPerRound`). When a short list lowers N and the list grows again, N goes back to the host's choice.
- `preview(names)` re-checks the limit every time the list changes, lowers N if needed and updates the label ("1 winner" / "N winners").
- During a round the buttons are disabled. They come back in the next `preview()`.
- The buttons have the labels "Fewer winners" and "More winners", the gold focus ring and a 44px minimum size.

## A round: playRound(names, winners, { sound, reducedMotion })

For each pick `i` (0 to N−1):

1. **Counter:** "Winner i+1 of N".
2. **Spin:** like Wheel's `play`:
   - the stop segment is `pickSegment(current, winners[i].name)`, with the stop rotation from `stopRotation` (minimum 5 turns for the first spin, 3 for later ones);
   - it uses the crawl ease;
   - the duration is 9 s for the first spin and 5 s for later ones. The crawl share is 2/9 for the first and 1.2/5 for the rest, passed to `crawlPower(distance, crawl, share)`;
   - ticks and flapper kicks on every segment change, as in Wheel.
   - **Reduced motion:** 3 s, 2 turns, `power2.out`, a small flapper tilt.
3. **Highlight:** the shade fades in over 0.35 s (same as Wheel).
4. **Banner** (decision Q3), about 2 s: "Winner i+1 of N" small and the name large in gold (font size `max(16px, wheel size × 0.038)`), over the lower part of the wheel. It scales from 0.9 to 1 and fades in, holds, then fades out. With reduced motion: 1.2 s, opacity only.
5. **Remove the winner's segment** (skipped after the last pick):
   - take the entry `winners[i].index` off the current list;
   - paint the *new* wheel onto `.multi__next`;
   - cross-fade from the old face to the new one over 0.6 s (opacity only), while the shade fades away;
   - swap the canvases, so `.multi__face` holds the new wheel.
   - The new wheel's rotation is kept, so it doesn't jump.

**Why a cross-fade:** shrinking a segment smoothly would mean redrawing the canvas every frame, which breaks the "transform and opacity only" rule. The cross-fade keeps to the rule and stays at 60fps with hundreds of segments.

After the last banner, `playRound` resolves, and `main.js` shows `showWinners`.

**Timing:** N = 3 takes about 9 + 2.6 + 0.6 + 5 + 2.6 + 0.6 + 5 + 2.6 ≈ 28 s. N = 10 takes about 85 s.

## Pure helpers in multipick.js (tested)

```js
maxWinners(entryCount)                 // 1..10, and <= entryCount - 1
clampWinners(n, entryCount)            // keeps n inside the limits
winnersLabel(n)                        // "1 winner" / "3 winners"
spinPlan(pickIndex, reducedMotion)     // { seconds, minTurns, crawlShare } for spin i
removeEntry(list, index)               // the current wheel list without one entry (by position)
```

The current wheel list tracks positions in the original `names`, so `winners[i].index` can be found on the shrinking wheel even with duplicate names.

## destroy()

1. Kill the spin, banner, removal and highlight timelines (all tracked in one `runningAnimations` set).
2. Resolve any pending `playRound` Promise.
3. Disconnect the `ResizeObserver` and remove the elements and styles.
4. Reset N to its default.

## Error handling

| Case | Behavior |
|---|---|
| Fewer than 2 entries | Draw disabled. The N control shows "1 winner" with both buttons disabled. |
| N too high after the list shrinks | Lowered in `preview()` and the label updated. |
| `winners` contains a name not on the wheel | Throws inside `playRound`. `runDraw` catches and logs it. This can't happen through the UI. |
| Resize or fullscreen mid-round | The face, next and shade canvases redraw at the new size. Rotation is unchanged, so the stop point is unchanged. |
| Switching modes | Not possible during a round (the switcher is locked). `destroy()` cleans up regardless. |

## Testing strategy

**Unit tests:**
- `core/round.test.js`:
  - always N different entries;
  - `index` points at the right entry in the original list;
  - duplicates: a name listed twice can appear twice;
  - N is clamped to entries − 1;
  - each pick is passed only the remaining entries (with a fake `pick`);
  - **fairness:** over 60,000 rounds of 2 from 6 entries, each entry is in the round about equally often (within 3%), and each is the first pick about equally often.
- `multipick.test.js`: `maxWinners`, `clampWinners`, `winnersLabel`, `spinPlan` (9 s for the first spin, 5 s after, 3 s with reduced motion), and `removeEntry` with duplicates.
- All existing tests still pass. Wheel's tests confirm the drawing move changed nothing.

**Browser checks (per task):**
- the round flow with a stub mode;
- Wheel looks and behaves the same after the drawing move;
- the N control limits;
- a full round of 3 and of 10, where each spin stops on its pick and the banner, the removal and the summary match the history;
- remove winner on and off;
- duplicates;
- reduced motion;
- switching between all 5 modes;
- fullscreen and resize mid-round;
- the four layouts;
- `core/picker.js` unchanged.
