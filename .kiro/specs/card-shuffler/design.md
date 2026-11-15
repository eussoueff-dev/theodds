# Design: Card Shuffler Mode

## Overview

Cards is a new file, `src/modes/cards.js`, that follows the mode interface: `mount`, `preview`, `play` and `destroy`. It is built from ordinary page elements turned in 3D with CSS transforms and animated by GSAP. Only `transform` and `opacity` are animated.

| File | Change |
|---|---|
| `src/modes/cards.js` | New. The mode, its pure helpers, its styles and its Shuffle button. |
| `src/modes/cards.test.js` | New. Unit tests for the helpers. |
| `src/core/sound.js` | Two new generated sounds, `card` and `flip`, and a per-sound rate limit. `tick` and `win` don't change. A shared helper, `getSound()`, so the Shuffle button (which runs outside `play`) uses the same sound helper and the same on/off toggle as `main.js`. |
| `src/main.js` | One `MODES` line. |
| `core/picker.js` | **No change.** |

## Draw flow (unchanged)

```
names -> pickWinner (fair, decided here) -> cards.play(names, winner) -> showWinner -> history / remove
```

Shuffle button (waiting only):

```
host presses Shuffle -> cards.js plays a shuffle of the waiting deck -> nothing else happens
```

The Shuffle button never calls `core/picker.js`, never touches the name list and never stores anything.

## Elements

```
.cards                         fills the mode container; grid: table (1fr) / controls (auto)
├── .cards__table              position: relative; perspective for the 3D flip
│   ├── .cards__deck           centered stack of face-down cards (waiting state and shuffles)
│   │   └── .cards__card × up to 24
│   ├── .cards__spread         CSS grid of face-down cards, one per entry (only during a draw)
│   │   └── .cards__card × n
│   └── .cards__hero           the big card that lifts out and flips (only during a draw)
│       └── .cards__inner      rotates in 3D for the flip
│           ├── .cards__back
│           └── .cards__face   gets the winner's name only when the flip starts
└── .cards__controls
    ├── .cards__count          "42 cards"
    └── button.cards__shuffle  "Shuffle"
```

### Why a separate hero card

The spread can hold 500 small cards. Rather than scaling a tiny card up (which would blur its text), the winner's slot is replaced by a **hero card** built at its final, large size. It starts scaled down over the slot and grows to full size, so its text is sharp when the flip happens. The spread is a separate layer, so dimming and fading the other cards is a single opacity tween on `.cards__spread`, not 500 tweens.

### Why the spread is a CSS grid

The spread is a real CSS grid. Its column count and card size are CSS variables set from `gridLayout()`. The deal animates each card **from** the deck's position to its own grid slot, so when a card arrives its transform is zero (the "FLIP" technique). As a result:

- After the deal, a resize or fullscreen just reflows the grid. The cards stay in order and nothing has to be recalculated by hand.
- During the deal, a resize lets each card finish its flight to its new slot.

## Card design

All colors come from theme tokens.

- **Back:** `--stand` fill, a 2px `--gold` border inset by 6% of the card width, and a centered gold ring emblem drawn with a `radial-gradient`. The hero card's back also shows the "The Odds" wordmark in the display font. Every back is identical, so no card can be told apart.
- **Face:** `--night` fill with a gold border, and the name in `--gold` in the display font (900 weight) with the theme glow. The font size is 16% of the hero card's width, the name wraps to at most 3 lines, and anything longer ends in an ellipsis. The full name appears on the winner screen.
- **Shape:** aspect ratio 5:7 (width:height), with corners rounded to 6% of the width.
- **Cost:** small spread cards have only the back styling (no inner elements), so 500 cards stay cheap to draw.

## Pure helpers (exported, unit tested)

```js
gridLayout(n, width, height, { aspect = 5 / 7, gapRatio = 0.12, maxCardWidth = 220 })
  // -> { cols, rows, cardWidth, cardHeight, gap }
  // Tries every column count and keeps the one with the largest card that fits:
  //   cardWidth = min(widthLimit, heightLimit * aspect, maxCardWidth)
  //   widthLimit  = (width  - gap * (cols - 1)) / cols
  //   heightLimit = (height - gap * (rows - 1)) / rows
  // with gap = gapRatio * cardWidth (solved directly).

randomSlot(n, random = Math.random)   // -> 0..n-1, where the winner's card sits (looks only)
deckCount(n)                           // -> min(n, 24) cards shown in the stack; 12 for the placeholder
cardsLabel(n)                          // -> "42 cards", or "" when n < 2
riffleOrder(count, random)             // -> a new order for the stack after a riffle (a permutation)
dealDelay(i, n)                        // -> start time of card i; the whole deal starts within 1.2 s
```

## Sounds (core/sound.js)

Two more clips are generated in code, the same way as `tick` and `win`:

| Name | Sound | Length | Use |
|---|---|---|---|
| `card` | Filtered noise "swish" with a fast attack and soft tail | 120 ms | Each riffle step, cut and dealt card |
| `flip` | Sharp click plus a low thump | 80 ms | The moment the hero card lands face up |

The rate limit becomes per sound: `tick` keeps 25 ms, and `card` gets 30 ms, so dealing 500 cards produces a fast rattle, not a buzz. `play()`, `setEnabled()` and `isEnabled()` keep the same API.

## Waiting state: mount and preview

- **`mount(container)`** builds the elements, adds the styles, starts a `ResizeObserver` on `.cards__table`, and shows the placeholder deck (12 cards, no count).
- **`preview(names)`** rebuilds the deck stack with `deckCount(n)` cards and sets the count text from `cardsLabel(n)`. It also stops any running shuffle and removes any spread or hero left from the last draw. It never picks or stores a winner.
- **The stack:** each card is offset by `-i × 0.6px` vertically and `±1.5°` of random rotation, which gives the deck visible thickness.
- **Sizing (ResizeObserver):** sets `--deck-w` (about `min(height × 0.5 × 5/7, 200px)`), `--hero-w` (about `min(height × 0.62 × 5/7, width × 0.42)`), and, during a draw, the grid variables from `gridLayout()`.

## Shuffle (shared by the Shuffle button and the draw)

`shuffleTimeline(cuts, reducedMotion)` builds a GSAP timeline from steps:

1. **Riffle (about 1 s):**
   - The stack splits into two halves that slide apart (`x: ±0.6 × card width`, `rotation: ∓8°`).
   - The cards then drop back into the middle one at a time, alternating sides in `riffleOrder` with a 0.02 s stagger. Each card's stacking order is set as it lands, so the halves visibly interleave. Stacking order is set instantly, never animated.
   - A `card` sound plays on every few cards.
   - The deck squares up.
2. **Cut (about 0.6 s):** the top half lifts and slides out, the bottom half rises, and the top half goes back under it. A `card` sound plays.

| Use | Steps | Time |
|---|---|---|
| Shuffle button | riffle, cut | about 2 s |
| Draw | riffle, cut, riffle | about 3 s |
| Reduced motion | one gentle squeeze-and-settle, no draw shuffle | about 0.5 s |

### Shuffle button rules

- A press while a shuffle is running is ignored (`shuffling` flag).
- Pressing Draw during a shuffle: `play()` kills the shuffle timeline, snaps the stack back to its neat state and starts the draw.
- The button is disabled and faded out while a draw is running (`playing` flag). It comes back when `preview()` runs after the winner screen closes.
- It is a real `<button>`, so keyboard users can reach it, and it has the gold focus ring.

## The draw: play(names, winner, { sound, reducedMotion })

```
0.0 s   lock the Shuffle button; check that `winner` is in `names` (throws if not)
0.0 s   shuffle: riffle, cut, riffle                                  (about 3.0 s)
3.0 s   deal: build the spread grid with n cards, each animated from the deck
        position (with a small random tilt) to its slot; the stack fades out    (about 1.5 s)
4.9 s   pause                                                          (0.4 s)
5.3 s   lift: the slot at randomSlot(n) is hidden, and the hero card grows from
        that slot to the center; the spread dims to 35% opacity        (0.8 s)
6.1 s   build-up: the hero floats (scale 1 to 1.04 and back) and its glow pulses,
        then a short shake                                             (1.2 s)
7.3 s   flip: the winner's name is written into .cards__face, then .cards__inner
        rotates 0 to 180 degrees on the Y axis; the spread fades out   (0.8 s)
8.1 s   `flip` sound; hold                                              (0.6 s)
8.7 s   resolve -> main.js shows the shared winner screen
```

**Reduced motion** (about 3 s total):
- no shuffle;
- the spread fades in, in place (0.3 s);
- the hero fades in at the center (0.3 s);
- a 1 s pause;
- the back fades into the face, with no 3D turn (0.4 s);
- a 0.6 s hold.

**Fairness details:**
- `play` never chooses anyone. `randomSlot` only decides *where* the hero lifts from, and every spread card is identical and nameless.
- The winner's name is written into the page (`textContent`) at the moment the flip starts, not before. Before that, a search of the page finds no names inside the mode.
- Other cards never get names, and they fade away face down (decision Q3).

## destroy()

1. Kill the shuffle, deal and reveal timelines.
2. Resolve any pending `play` Promise.
3. Disconnect the `ResizeObserver`.
4. Remove the elements (including the Shuffle button) and the style tag.
5. Reset the module state.

## Error handling

| Case | Behavior |
|---|---|
| `preview` with 0–1 names | Placeholder deck with no count. Shuffle still works; it's just for fun. Draw is disabled by `main.js`. |
| `winner` not in `names` | Throws inside `play`. `runDraw` catches and logs it. This can't happen through the UI. |
| 500+ entries | The deal still runs, with the per-card delay shrinking so it starts within 1.2 s. The card sound is rate-limited. Small cards have no inner elements. |
| Resize during the draw | CSS variables are recalculated, the grid reflows and the hero stays centered (see "Why the spread is a CSS grid"). |
| Shuffle pressed during a draw | The button is disabled. |

## Testing strategy

**Unit tests (`src/modes/cards.test.js`):**

- `gridLayout`:
  - for `n` = 2, 7, 40, 300 and 500 and stage sizes of 1500×700, 1000×480 and 300×420, all cards fit inside the area, the column and row counts hold at least `n`, and the gap is correct;
  - no other column count gives a larger card;
  - 2 cards are capped at `maxCardWidth`.
- `randomSlot`: always 0 to n−1, and every slot is used over many runs.
- `riffleOrder`: always a permutation (every card exactly once), and it actually changes the order.
- `dealDelay`: the last card starts by 1.2 s for any `n`, and delays never decrease.
- `cardsLabel` and `deckCount`: the expected values.
- All earlier tests (picker, Crate, Wheel) still pass.

**Browser checks (per task):**
- the waiting deck and count, and the Shuffle button (repeat presses, Draw during a shuffle);
- the full draw at 2, 12, 40, 300 and 500 entries, with the winner's name matching the winner screen and about 60fps up to 300;
- no names in the page before the flip;
- reduced motion;
- switching between all three modes;
- duplicates with "remove winner";
- fullscreen and resize mid-draw;
- layouts at 1920x1080, 1366x768, 768px and 360px;
- `core/picker.js` unchanged (`git diff` against the last commit).

## Performance notes (added during Task 5)

Measured on the test laptop (Intel UHD 620) at 1080p:

- **Pre-built spread:** the spread and the hero card are built at the moment Draw is pressed, while the stage is still, at an invisible 1% opacity, so the browser draws them once ahead of time. The reveal timeline is prepared paused and starts when the shuffle ends. This removed a 150–600 ms hitch that happened when they first appeared mid-animation.
- **Normal decks (up to 100 entries):** each card flies on its own and is kept on the graphics card (`will-change: transform`). The cards have no shadow and no pinstripes.
- **Big decks (over 100 entries):** flying hundreds of cards one by one dropped to 40–50fps. Instead, the whole spread grows out of the deck as one layer, with a rattle of 14 card sounds, in the same 1.45 s. Big spreads use a plain navy back with a gold edge, which is cheaper to draw. Every card still looks the same.
- **Results:** 60fps average for 12, 40, 300 and 500 entries. The only slow frames are one at the instant Draw is pressed and one when the spread first shows.
- **Build-up:** lengthened to 1.9 s (two float-and-glow breaths, then the shake), so the whole draw is about 8.2–8.9 s.