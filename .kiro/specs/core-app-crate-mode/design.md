# Design: Core App + Crate Mode

## Overview

The app is a single page with two parts:

- **Host panel**: name box, CSV upload, name count, "remove winner" toggle and winner history.
- **Stage**: the active mode, the draw button and the shared winner screen. The stage is what the audience watches.

All fairness logic lives in `src/core/picker.js`, which is pure JavaScript with no DOM access, so it can be unit tested. Modes only animate. `src/main.js` connects the two.

## Draw flow

```
 Host presses Draw
        |
        v
 names = parseNames(nameBox.value)            core/picker.js
        |
        v
 { index, name } = pickWinner(names)          core/picker.js  (crypto + rejection sampling)
        |                                     winner is now FIXED
        v
 lock UI (draw button, mode switcher)         main.js
        |
        v
 await mode.play(names, name, options)        modes/crate.js  (animation only)
        |
        v
 await showWinner(name, ...)                  core/winner.js  (flash, sound, confetti, big name)
        |                                     resolves when the host dismisses it
        v
 history.add(name)                            core/picker.js
 if removeWinner: names = removeAt(names, index), write back to name box
        |
        v
 unlock UI
```

The winner is decided in step 2. Nothing after that step can change it.

## Files and responsibilities

```
index.html             page shell: header, host panel, stage
src/main.js            mode registry, UI state, draw flow, toggles, fullscreen
src/core/picker.js     parseNames, parseCsv, secureRandomInt, pickWinner, removeAt, createHistory
src/core/picker.test.js  unit tests (Vitest)
src/core/sound.js      createSound(): tick and win sounds, on/off
src/core/winner.js     showWinner(): flash, win sound, confetti, big name, dismiss
src/modes/crate.js     Crate mode (mount / play / destroy) + pure geometry helpers
src/modes/crate.test.js  unit tests for the geometry helpers
src/styles/theme.css   theme tokens and shared layout styles
```

The two `*.test.js` files sit next to the code they test. This is a small addition to the folder list in `structure.md`; no other new folders are needed.

## core/picker.js

Pure functions only. No DOM, no animation, no imports from modes.

```js
parseNames(text)                  // -> string[]  one per line, trimmed, empty lines dropped, \r\n or \n
parseCsv(text)                    // -> string[]  first column of each row, double quotes handled
secureRandomInt(max, fillRandom)  // -> integer in [0, max)  fillRandom defaults to crypto.getRandomValues
pickWinner(names)                 // -> { index, name }  throws if names.length < 2
removeAt(names, index)            // -> new array without that one entry
createHistory()                   // -> { add(name), list(), clear() }  newest first, with draw number
```

### Rejection sampling

```
range = 2^32
limit = range - (range % max)      // the largest multiple of max that fits in 32 bits
repeat:
    x = one random Uint32 from crypto.getRandomValues
until x < limit
return x % max
```

Values at or above `limit` are thrown away. This removes modulo bias: every result in `[0, max)` comes from the same number of possible `x` values. `fillRandom` can be swapped out in tests to feed known values and check that the rejected ones are skipped.

### Why removal uses an index

`pickWinner` returns the index as well as the name. `removeAt(names, index)` removes exactly the picked entry, so when a name appears twice only one copy is removed (Requirement 5.3, assumption A1).

### History

`createHistory()` keeps a list in memory: `{ drawNumber, name }`, newest first. Draw numbers count up from 1 and do not reset when names are removed. It is cleared on page reload (assumption A3).

## Mode interface and registry

Each mode file exports `mount(container)`, `play(names, winner, options)` and `destroy()`, as set in `structure.md`.

`options` passed by `main.js`:

| Key | Type | Meaning |
|---|---|---|
| `sound` | sound helper from `createSound()` | Modes call `options.sound.play('tick')`. The helper already knows whether sound is on. |
| `reducedMotion` | boolean | `true` when the OS asks for reduced motion. Modes use a shorter, calmer reveal. |

`main.js` keeps a small registry:

```js
// One line per mode. The label shows in the mode switcher.
const MODES = {
  crate: { label: 'Crate', load: () => import('./modes/crate.js') },
};
```

### Adding a new mode

1. Create `src/modes/<name>.js` with `mount`, `play` and `destroy`.
2. Add one line to `MODES` in `main.js`.

That is all. The mode receives the names and the already-chosen winner, so `core/picker.js` never changes. The winner screen, sound, history and removal are shared and need no changes either.

## Crate mode (src/modes/crate.js)

### Layout

```
          gold center marker
                 |
 +------+------+-|----+------+------+
 | Sam  | Priya| Alex | Jo   | Mei  |   <- strip (one long row of tiles)
 +------+------+-|----+------+------+
                 |
   viewport: overflow hidden, edges fade to the background
```

- Each tile is a fixed-width box with the name, a dark fill and a colored rarity bar plus border.
- Rarity tiers use the CS:GO colors: blue `#4B69FF`, purple `#8847FF`, pink `#D32CE6`, red `#EB4B4B`, gold `#FFD700`. They are weighted so that blue is common and gold is rare. Rarity is cosmetic (assumption A5) and is picked with `Math.random()`, which the steering rules allow for looks.
- Long names are cut off with an ellipsis inside the tile. The winner screen shows the full name.

### Building the strip

```
TILE_COUNT  = 70
WINNER_SLOT = 62          // leaves 8 tiles to the right of the winner so the strip doesn't end at the marker
```

- Slot 62 holds the winner.
- The other slots are filled outward from the winner, left and right. Each tile gets a random name that differs from the tile next to it. This is cosmetic, so `Math.random()` is fine.
- As a result, no two adjacent tiles show the same name, and slots 61 and 63 always differ from the winner whenever the list has another distinct name. This keeps the result hidden until the strip stops (Requirement 3.5).
- After the stop, the other tiles dim to 30% opacity, the winner tile gets a gold glow, and the strip holds for 0.6 s before `play` resolves.
- Crate's CSS lives inside `crate.js` as a string. It is added to `<head>` on `mount` and removed on `destroy`, so each mode stays one file. It uses only theme tokens (the rarity colors are tokens in `theme.css`).

### Stop position

```
tileStep   = tileWidth + gap
offset     = tileWidth * (0.12 + Math.random() * 0.76)    // somewhere in the middle 76% of the tile
finalX     = -(WINNER_SLOT * tileStep + offset - viewportWidth / 2)
```

The strip starts at `x = 0` and moves to `finalX`. The marker always lands inside the winner tile, never on a gap or a neighbor, but not always in the exact center (Requirement 3.4). `buildStrip` and `stopX` are exported pure functions so the unit tests can check this for many random runs.

### Animation

```js
gsap.to(strip, {
  x: finalX,
  duration: 7,              // 2.5 when reducedMotion is true
  ease: 'power4.out',       // fast start, long smooth slowdown
  onUpdate: checkTick,
  onComplete: resolve,
});
```

- Only `transform` is animated (GSAP's `x`). The strip has `will-change: transform`.
- **Ticks:** `checkTick` works out which tile is under the marker from the current `x`. When the tile index changes, it plays one tick. At top speed this is at most one tick per frame.
- **Resize:** tile size comes from CSS. The geometry is measured at the start of `play`, so a resize between draws is handled. A resize during a draw is ignored until the next draw.
- **destroy():** kills the GSAP tween, removes the strip and resolves any pending `play` Promise, so `main.js` never hangs.

## core/sound.js

```js
const sound = createSound();
sound.play('tick');      // short click
sound.play('win');       // bright chord
sound.setEnabled(false); // mute everything
sound.isEnabled();
```

- Sounds are made in code, not loaded from files: `sound.js` generates short WAV clips when the page loads and passes them to Howler as data URIs. There are no asset files to manage and no licensing questions. Real sound files can replace them later without changing the API.
- The tick Howl uses a pool of several voices so rapid ticks overlap cleanly. It is rate-limited to one tick every 25 ms so ticks don't blur together at top speed.
- Sound is on by default (assumption A4). Howler unlocks audio on the first click.

## core/winner.js

```js
await showWinner(stageEl, name, { sound, drawNumber, reducedMotion });
```

The returned Promise resolves when the host dismisses the screen.

1. **Flash**: a full-stage white-gold layer. GSAP takes its opacity 0 to 1 to 0 in about 0.35 s. Skipped when `reducedMotion` is true.
2. **Win sound**: `sound.play('win')`.
3. **Confetti**: `confetti.create(canvas)` on a canvas *inside the stage*. The default canvas-confetti canvas is attached to `<body>`, which would be hidden when only the stage is fullscreen. The colors are gold plus white.
4. **Name**: the winner's name in the display font, gold with a glow. A fit-to-width step lowers the font size until the name fits on one line, down to a minimum, then wraps. The name scales in from 0.8 to 1 with opacity, so only transform and opacity are animated.
5. **Dismiss**: a "Next draw" button, the Enter key, or the Escape key.

## main.js

- Holds UI state: `isDrawing`, the current mode module, `removeWinner`, and the history.
- The name box is the source of truth. `names = parseNames(nameBox.value)` runs on every `input` event, which updates the count and the draw button.
- **CSV upload**: `file.text()` and then `parseCsv`. The names replace the name box contents (Requirement 1.7). On error, a message appears under the upload button and the name box is unchanged. Errors cover: unreadable file, no names found, binary files such as `.xlsx` (detected by zero bytes), and files over 5 MB.
- **Draw button**: disabled when `names.length < 2` (with the helper text "Add at least 2 names") or while `isDrawing` is true.
- **Mode switcher**: a `<select>` built from `MODES`. On change it calls `destroy()` on the old mode, then `load()` and `mount()` on the new one. It is disabled while drawing.
- **Remove winner after pick**: when on, after the winner screen closes the app calls `removeAt`, writes the remaining names back to the box (one per line) and updates the count.
- **Fullscreen**: calls `stage.requestFullscreen()` on the **stage**, not the whole page. On the projector the audience then sees only the reveal and the draw button, not the host panel or the name list. The button label switches between "Fullscreen" and "Exit fullscreen". Because the header is hidden in stage fullscreen, a small "Exit fullscreen" button appears in the stage's top-right corner (for touch screens with no Esc key). If `document.fullscreenEnabled` is false (iPhone Safari), the button is hidden.
- **Resizing**: Crate watches its own size with a `ResizeObserver`. When the stage changes size after a stop (entering or leaving fullscreen, rotating a phone), it moves the strip so the marker stays on the same spot of the winner tile. If the size changes during a spin, the strip snaps to the correct position when it stops.
- **Keyboard**: Space or Enter on the focused Draw button starts a draw. This is standard button behavior, so it also works in fullscreen.

## Visual design: stadium night

### Tokens (theme.css)

| Token | Value | Use |
|---|---|---|
| `--night` | `#060914` | page background (deep blue-black, like a night sky over floodlights) |
| `--stand` | `#101831` | panels, tiles |
| `--stand-edge` | `#24305A` | panel borders, dividers |
| `--gold` | `#FFC531` | accent: marker, draw button, winner name |
| `--gold-glow` | `rgba(255, 197, 49, 0.45)` | glow (box-shadow / text-shadow) |
| `--chalk` | `#F3F5FA` | main text (about 18:1 on `--night`) |
| `--haze` | `#8C97B8` | secondary text (about 6.6:1 on `--night`, passes AA) |
| `--danger` | `#FF6B6B` | error text |

### Type

- **Display: Big Shoulders Display** (700 and 900). This is a condensed, tall face drawn from Chicago signage. It looks like stadium scoreboards and fits long names into wide tiles. It is used for the wordmark, tile names, the Draw button and the winner name.
- **Text: Barlow** (500 and 700). This is a plain, slightly rounded sans with a sports broadcast feel, used for the host panel, labels and history.
- Both are self-hosted with `@fontsource/big-shoulders-display` and `@fontsource/barlow` (bundled by Vite). Venue Wi-Fi is often unreliable, so the app doesn't load fonts from Google Fonts at show time. This adds two npm packages in Task 1.
- Labels use sentence case.

### Layout

Desktop and projector (1920x1080):

```
+------------------------------------------------------------------------+
| The Odds                         Mode [Crate v]    Sound   Fullscreen  |
+----------------+-------------------------------------------------------+
| Names     42   |                                                       |
| +------------+ |                          |                            |
| | Alex       | |   +------+------+------+-|----+------+------+------+  |
| | Priya      | |   | ...  | ...  | ...  | ...  | ...  | ...  | ...  |  |
| | ...        | |   +------+------+------+-|----+------+------+------+  |
| +------------+ |                          |                            |
| Upload CSV     |                                                       |
|                |                     [  Draw  ]                        |
| [x] Remove     |                                                       |
|     winner     |                                                       |
| History        |                                                       |
|  3  Alex       |                                                       |
|  2  Mei        |                                                       |
+----------------+-------------------------------------------------------+
  host panel 360px          stage (fullscreen target)
```

Mobile (360px and up): the header shrinks, the stage sits on top with smaller tiles (about 3 visible), and the Draw button goes under the strip. The host panel stacks below and the page scrolls.

### The memorable thing

The boldness goes into one place: the stage. Two soft, static floodlight beams fall from the top corners of the stage (CSS gradients, no motion). They light the strip, the gold center marker glows, and the strip's edges fade into the night. Everything else stays quiet: flat panels, thin `--stand-edge` borders, no shadows on the host panel. The winner reveal is the only big orchestrated motion.

### Quality floor

- Visible focus ring in `--gold` on every control.
- `prefers-reduced-motion`: a shorter strip spin, no flash, and confetti reduced to one small burst.
- No scrollbars at 1920x1080 (Requirement 6.1).

## Error handling

| Case | Behavior |
|---|---|
| Fewer than 2 names | Draw button disabled, helper text "Add at least 2 names". `pickWinner` also throws as a safety net. |
| CSV read fails or is empty | Error text under the upload button, name box unchanged. |
| Audio blocked by browser | Howler unlocks on first click. If it still fails, the draw continues silently. |
| Fullscreen not supported | Fullscreen button hidden. |
| Mode switched or destroyed mid-draw | Not possible: the switcher is locked during a draw. As a fallback, `destroy()` resolves the pending `play` Promise. |
| Remove winner leaves fewer than 2 names | Normal rule applies: the Draw button disables and shows the helper text. |

## Testing strategy

**Unit tests (Vitest, `npm test`):**

- `parseNames`: trimming, empty lines, spaces-only lines, `\r\n`, duplicates kept.
- `parseCsv`: first column only, quoted cells with commas, empty rows, `\r\n`.
- `secureRandomInt`: with a fake `fillRandom` that returns values above `limit` first, it skips them and returns the first valid one. The output is always in range.
- Fairness: run 120,000 picks over 6 names and check that each name gets within ±3% of the expected count (a chi-square check).
- `pickWinner` throws for 0 or 1 names.
- `removeAt` removes exactly one entry and does not change the input array.
- `createHistory`: newest first, draw numbers count up.
- Crate `stopX`: over 10,000 random runs, the marker always falls inside the winner tile and never in exactly the same spot.
- Crate `buildStrip`: the winner is at `WINNER_SLOT`, and its neighbors differ from the winner when possible.

**Manual checks** (listed per task in `tasks.md`): visuals, sound, 60fps in the DevTools Performance panel, 1920x1080 and 360px layouts, fullscreen.
