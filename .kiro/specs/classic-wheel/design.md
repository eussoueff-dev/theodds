# Design: Classic Wheel Mode

## Overview

Wheel is a new file, `src/modes/wheel.js`, that follows the mode interface. It draws the wheel face once onto a `<canvas>` and spins that canvas with a CSS `transform` driven by GSAP. Nothing is redrawn per frame, which keeps the spin at 60fps and follows the "transform and opacity only" rule.

Changes outside the new file are small:

| File | Change |
|---|---|
| `src/modes/wheel.js` | New. The mode, its pure helpers and its styles. |
| `src/modes/wheel.test.js` | New. Unit tests for the helpers. |
| `src/main.js` | Adds one `MODES` line. Calls the optional `preview(names)` after mount and when names change. |
| `src/styles/theme.css` | One new token, `--stand-2`, for the third segment color. |
| `.kiro/steering/structure.md` | Documents the optional `preview(names)` method (decision Q2). |
| `core/picker.js` | **No change.** |

## Draw flow (unchanged)

```
names -> pickWinner (fair, decided here) -> wheel.play(names, winner) -> showWinner -> history / remove
```

The new part is `preview`:

```
name box changes ──> updateNames() ──> currentMode.preview?.(names)   (only while no draw is running)
mode mounted     ──> switchMode()  ──> currentMode.preview?.(names)
```

## Mode interface update (structure.md)

```js
mount(container)
play(names, winner, options) -> Promise   // resolves when the reveal ends
destroy()
preview(names)                            // OPTIONAL: show the waiting state for this list
```

- `preview` must only change what is drawn. It never picks or stores a winner.
- `main.js` uses optional chaining (`currentMode.preview?.(names)`), so Crate keeps working without it.
- After "remove winner", `updateNames()` runs and calls `preview` with the shorter list. The waiting wheel updates as soon as the winner screen closes.

## Elements

```
.wheel                         sized square by JS (see Sizing)
├── .wheel__glow               static soft gold halo behind the wheel
├── .wheel__disc               ROTATES (GSAP rotation = CSS transform)
│   ├── canvas.wheel__face     segments, labels, rim, pegs, hub: drawn once per list or size
│   └── canvas.wheel__shade    dark mask with the winner's wedge cut out; only opacity animates
└── .wheel__pointer            FIXED at 12 o'clock
    └── .wheel__flapper        gold flapper; rotates on each peg, then springs back
```

The face and the shade are both inside the rotating disc, so the shade stays lined up with the winner's segment.

## Geometry and angles

All angles are in degrees, measured clockwise from 12 o'clock. This matches CSS `rotate()`.

```
n          = number of entries
segment    = 360 / n                      // size of each segment
segment i  covers wheel angles [i * segment, (i + 1) * segment)
```

The wheel's CSS rotation is `r`. The wheel angle under the pointer is:

```
under(r) = ((-r) mod 360 + 360) mod 360
segmentIndexAt(r, n) = floor(under(r) / segment)
```

### Stop position

```
offset   = 0.15 + random * 0.70             // middle 70% of the segment, away from both pegs
target   = (k + offset) * segment           // wheel angle that must end under the pointer
start    = current rotation (kept from the previous spin, so the wheel never jumps)
finalR   = the first rotation >= start + 5 * 360 where under(finalR) == target
```

`k` is the winner's segment. If the winner's name appears more than once, `k` is one of the matching segments chosen with `Math.random()` (cosmetic, assumption B6). Each extra spin therefore adds between 5 and 6 full turns.

These are exported pure functions (`segmentIndexAt`, `stopRotation`, `pickSegment`), so the unit tests can check over thousands of random runs that the stop is always inside segment `k`, at least 15% away from both of its pegs.

## The dramatic stop (assumption B3)

One smooth ease curve with no joins, so there is never a sudden change in speed:

```
progress(t) = 1 - (1 - t) ^ p        // t from 0 to 1 over the spin
```

This is a "slow down at a steady rate" curve. A higher `p` means a faster start and a longer crawl. `p` is chosen per spin so that the last 2 seconds of a 9-second spin cover a set **crawl distance**:

```
distance  = finalR - start                         // about 1800–2160 degrees
crawl     = min(0.8 * segment, 10)                 // under one segment, never more than 10 degrees
remaining fraction at t = 7/9 is (2/9) ^ p, so:
p = ln(crawl / distance) / ln(2 / 9)               // then kept between 2.5 and 6
```

Example with 40 names: segment is 9°, crawl is 7.2°, distance is about 2000°, so `p` is about 3.7. The wheel starts at about 2.3 turns per second and creeps the last 7° over the final 2 seconds, usually passing at most one more peg.

`crawlPower(distance, crawl)` is a pure, tested function. The test checks that the last 2 seconds always move less than one segment.

**Reduced motion:** 3 seconds, a minimum of 2 turns, a plain `power2.out` ease, and no flapper bounce (the flapper just tilts slightly).

## Ticks and the flapper

`onUpdate` reads the current rotation, works out `segmentIndexAt`, and when the index changes (a peg has passed the pointer):

1. `options.sound.play('tick')`. The 25 ms rate limit in `core/sound.js` already stops a buzz at top speed.
2. The flapper is kicked: `gsap.fromTo(flapper, { rotation: 22 }, { rotation: 0, duration: 0.35, ease: 'elastic.out(1, 0.35)', overwrite: true })`. The kick is skipped if the last kick was under 40 ms ago, so the flapper doesn't jitter at top speed.

The flapper still moves when sound is off (Requirement 3.4).

## Drawing the face (Canvas 2D)

Canvas 2D is enough because the face is drawn once per list or size. PixiJS (listed in `tech.md` for wheels) would add a WebGL renderer and about 500 KB for no visible gain here. It stays available for later modes that need per-frame particles.

- **Sharp output**: canvas pixel size = CSS size × `devicePixelRatio`, with the ratio capped at 2 to keep memory reasonable on 4K screens.
- **Segments**: filled wedges. Colors cycle through three theme tokens: `--gold`, `--stand`, `--stand-2`.
  - `segmentColor(i, n)` makes sure neighbors differ, including the last segment next to the first. When `n % 3 == 1`, the last segment takes the middle color instead.
  - With 2 segments it uses gold and stand.
- **Thin dividers**: a 1px `--night` line along each segment edge.
- **Labels**: drawn along the segment's center line, right-aligned just inside the rim, in the display font.
  - Text is `--night` on gold segments and `--chalk` on navy segments. Both are above 12:1 contrast.
  - Font size = `min(0.75 × arc length at 62% radius, max(0.09 × radius, 16))`, where arc length at 62% radius = `2π × 0.62 × radius / n`. The 16 px floor on the cap lets small phone wheels still show labels for short lists.
  - **If that is below 14 CSS px, all labels are hidden** (decision Q1). On a 1080p stage (radius about 350 px) labels show up to about 70 names, at up to 31 px. On a 360px phone (radius about 140 px) they show up to about 30.
  - Names that are too long for the label length (from 28% to 90% of the radius) are shortened with an ellipsis, measured with `measureText`.
- **Rim and pegs**: a `--stand-edge` ring with a gold peg at every segment edge.
  - Peg radius = `clamp(1.5 px, 0.3 × arc length at the rim, 0.022 × radius)`, so pegs shrink as segments get thinner.
  - Above 360 entries, the pegs would touch, so they are drawn as one thin gold dotted ring instead. Ticks still follow segment edges.
- **Hub**: a gold disc with a `--night` ring in the center.
- **Placeholder** (fewer than 2 names): 12 equal blank segments in the three colors, no labels, with a "?" on the hub.
- The wheel font is loaded through `@fontsource`. Before the first draw, `document.fonts.load('700 20px "Big Shoulders Display"')` is awaited once, so labels never draw in a fallback font.

## Winner highlight

When the spin ends:

1. The shade canvas is drawn: a 65%-opacity `--night` circle with the winner's wedge cut out, and a 4px gold outline around that wedge.
2. GSAP takes the shade's opacity from 0 to 1 over 0.35 s (0.15 s with reduced motion).
3. A short 0.6 s hold, then `play` resolves and the shared winner screen takes over.

The shade is cleared at the start of the next `preview` or `play`.

## Sizing and resize

- A `ResizeObserver` on the mode container sets the wheel's CSS size to `min(width, height) × 0.94`, as a whole number of pixels.
- On every size change, the face (and the shade, if showing) is redrawn at the new pixel size. Rotation is an angle, so a resize, even mid-spin, never moves the stop point. This is simpler than Crate.
- On a 1080p projector the stage area is about 1500×750, so the wheel is about 700 px across. On a 360px phone it is about 300 px.

## Styles

Wheel's CSS lives in `wheel.js` as a string. It is added on `mount` and removed on `destroy`, the same as Crate. It uses only theme tokens:

- **Pointer**: a gold downward triangle with `--glow`, overlapping the rim at the top. The flapper pivots at its top center (`transform-origin: 50% 0`).
- **Glow halo**: a static radial gradient behind the disc. It is never animated.
- **Disc**: `will-change: transform` and `border-radius: 50%`.

## destroy()

1. Kill the spin tween, the flapper tween and the highlight timeline.
2. Resolve any pending `play` Promise, so `main.js` never hangs.
3. Disconnect the `ResizeObserver`.
4. Remove the elements and the style tag.
5. Reset the module state (rotation, current list).

## Error handling

| Case | Behavior |
|---|---|
| `preview([])` or one name | Placeholder wheel. Draw is disabled by `main.js` as before. |
| `play` called with a winner that is not in `names` | A safety net only, since `main.js` always passes a name from the list. Throws, and the error is caught and logged by `runDraw`. |
| Very large lists (1000+) | Still one segment per entry. Labels hidden, dotted peg ring. A single face draw is under 50 ms. |
| Resize during the spin | The face is redrawn at the new size. Rotation is unchanged. |

## Testing strategy

**Unit tests (`src/modes/wheel.test.js`):**

- `segmentIndexAt`: known rotations map to the right segment, including negative values and values over 360.
- `stopRotation`: over 10,000 random runs and several values of `n` (2, 3, 7, 40, 500), the final rotation puts segment `k` under the pointer at 15–85% of its width. It is at least 5 turns past the start and less than 6.
- `pickSegment`: returns a segment whose name is the winner. With duplicates, it uses each matching segment over many runs.
- `crawlPower`: for `n` from 2 to 1000, the last 2 of 9 seconds move less than one segment, and `p` stays between 2.5 and 6.
- `segmentColor`: neighboring segments always differ, including last next to first, for `n` from 2 to 50.
- `labelFontSize`: returns a size of at least 14 px for 40 names at a 350 px radius, and `null` (labels hidden) for 200 names at that radius. It never returns more than `0.09 × radius`.
- The existing picker and Crate tests must still pass, and `core/picker.js` must have no changes (`git diff` empty for that file, if git is set up).

**Manual and browser checks (per task in `tasks.md`):** 60fps during the spin, the crawl at the end, the flapper, ticks, the highlight, switching between Crate and Wheel, the 200-name wheel, fullscreen and resize, and layouts at 1920x1080, 1366x768, 768px and 360px.
