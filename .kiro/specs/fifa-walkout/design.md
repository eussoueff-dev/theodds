# Design: Walkout Mode
## Overview
Walkout is a new file, `src/modes/walkout.js`, that follows the standard single-winner mode interface: `mount`, `preview`, `play` and `destroy`. The tunnel and the card are ordinary page elements placed in 3D with CSS transforms and animated by GSAP. The sparks use canvas-confetti on a canvas inside the stage. Only `transform` and `opacity` are animated.
| File | Change |
|---|---|
| `src/modes/walkout.js` | New. The mode, its pure helpers and its styles. |
| `src/modes/walkout.test.js` | New. Unit tests for the helpers. |
| `src/core/sound.js` | Four new generated sounds: `tunnel`, `boom`, `hit` and `roar`, and a small `stop(name)` method. The existing sounds and methods don't change. |
| `src/main.js` | One `MODES` line: `walkout: { label: 'Walkout', ... }`. |
| `core/picker.js` | **No change.** |
| Mode interface | **No change.** |
## Draw flow (unchanged)
```
names -> pickWinner (fair, decided here) -> walkout.play(names, winner) -> showWinner -> history / remove
```
## Elements
```
.walk                                fills the mode container; grid: scene (1fr) / caption (auto)
├── .walk__scene                     position: relative; overflow: hidden; perspective: 600px
│   ├── .walk__stadium               out in the stadium: floodlights, shown after flare 1
│   ├── .walk__tunnel                preserve-3d; MOVES toward the viewer (translateZ)
│   │   ├── .walk__wall × 4          left, right, ceiling, floor
│   │   └── .walk__mouth             the bright opening at the far end
│   ├── .walk__rays                  canvas: light rays, painted once, rotated and faded
│   ├── .walk__sparks                canvas for canvas-confetti (no worker)
│   ├── .walk__flash                 full-scene white-gold flash (opacity only)
│   ├── .walk__clues                 the clue rows, written in one at a time during play
│   └── .walk__card                  the rating card, centered
│       └── .walk__inner             preserve-3d; rotates on the Y axis for the turn
│           ├── .walk__back          gold back with The Odds ring and wordmark
│           └── .walk__face          rating, position, crest, name slot, stats
└── .walk__caption                   "48 players in the squad"
```
## The tunnel
*(Changed in Task 3: four long walls instead of eight separate frames. Walls give a real corridor with lamps rushing past, using fewer elements.)*
- **Walls:** four planes hang from `.walk__tunnel`: left and right walls (`rotateY(90deg)`), ceiling and floor (`rotateX(-90deg)`). Each is `--depth` long and runs away from the viewer, starting at the edge of the scene.
  - Side walls: dark navy, darker at the top and bottom, with a lamp strip every `--lamp` pixels (`--depth / 9`) and the stadium light spilling in at the far end.
  - Ceiling: a line of lamps down the middle. Floor: dark, with a faint shine under each lamp.
  - All of it is static gradients, painted once.
- **Mouth:** a rectangle at the far end (`translateZ(-depth)`) with a bright `--chalk` / `--gold-bright` / `--gold` glow: the floodlights at the end of the tunnel.
- **Sizes (ResizeObserver):** the camera distance `--p` is `0.8 × max(scene height, half the scene width)` and `--depth` is `5 × --p`, so the far end looks about a sixth of the size at any aspect. The walls are 4px wider and taller than the scene, so their front edges never show.
- **Rush:** the whole `.walk__tunnel` moves toward the viewer (`z` from 0 to `depth − 0.9 × p`), with a `power3.in` ease (slow at first, then faster and faster; `expo.in` barely moved for the first half). The distance is read from the current size on every frame, so a resize mid-rush still ends at the mouth.
- **Waiting pose:** the face-down card at 42% size, a little below the middle, so the light of the way out shines over its top. It bobs gently (`yPercent ±1`, 3 s), except with reduced motion.
- **Cost:** five boxes moved as one 3D layer. No canvas is redrawn.
## Flash effects
- **Flash:** `.walk__flash` is a radial gradient from white to `--gold-bright` to `--gold`. A flash is opacity 0 → 1 in 0.07 s and back to 0 in 0.45 s, the same as the winner screen.
- **Rays:** `.walk__rays` is painted once on mount (and on resize) with 18 thin gold wedges fading outward from the center. During a flare it fades in, rotates slowly (`rotation` +20°) and scales from 0.6 to 1.2, then fades out.
- **Sparks:** canvas-confetti with `useWorker: false` (see the Multi-pick notes on the worker crash), small circles in gold and white, high start speed, low gravity, a short life. Sparks are cosmetic, so `Math.random()` inside the library is fine.
- **Flash limit (W6):** the walkout has exactly two flashes: the tunnel flare and the name flare, more than 4 s apart. The winner screen adds a third flash about 1.9 s after the name flare (the 1.4 s hold plus the screen opening). Any one second contains at most 2 flashes. A unit test checks the timeline against the limit.
## Clues (decision Q1)
`nameClues(name)` builds up to three clues from the winner's name only:
| Clue | Shown as | Example for "Maria Lopez" |
|---|---|---|
| First letter | "Starts with" + the letter, in capitals | Starts with **M** |
| Letter count | the number + "letters", and "in 2 words" when there are several words | **10** letters in 2 words |
| Last letter | "Ends with" + the letter, in capitals | Ends with **Z** |
- **What counts as a letter:** any letter or digit in any script (`/[\p{L}\p{N}]/u`). Spaces, hyphens and dots are not counted. Words are runs of letters and digits split by spaces.
- **Skips (Requirement 5.3):**
  - no letters at all (for example "!!!"): no clues, the card comes straight after the flare;
  - 3 letters or fewer: no last-letter clue, since the three clues together would spell out the whole name;
  - "1 letter" uses the singular.
- **Writing into the page:** each clue's text is set with `textContent` at the moment that clue appears. Before that, `.walk__clues` is empty.
- **Look:** each clue is one row, centered. The small part ("Starts with") is `--chalk` in Barlow; the big part ("M") is `--gold` in the display font with the theme glow. The big part is about 12% of the scene height, at least 40px. The rows stack, so all clues stay visible while the crowd guesses.
## The rating card (decision Q2)
- **Shape:** a shield, 2:3 (width:height), cut with a static `clip-path` polygon (flat top with clipped corners, pointed bottom). `clip-path` is never animated.
- **Size:** `cardSize(width, height)` returns the largest card that fits in 92% of the scene height and 80% of its width.
- **Back:** `--gold` to `--gold-bright` gradient with a darker gold inner border, the ring emblem used on the Cards back and "The Odds" in the display font.
- **Face:** `--stand` fill with a gold edge, every value in `--gold` on dark:
```
 99                      rating, display font, big
 LCK                     position (luck)
        ( ring crest )
 MARIA LOPEZ             the name slot, empty until the name reveal
 ─────────────────
 PAC 99      DRI 99
 SHO 99      DEF 99
 PAS 99      PHY 99
```
  The rating, position and stats are the same for every entry and are part of the card from mount, so they carry no information.
- **Name fit (W8):** `fitCardName(el)` starts at 14% of the card width. If the name fits on one line at 8% or more, it stays on one line. Otherwise it wraps between words onto at most two lines and shrinks until both fit the slot. Words break in the middle only as a last resort (`overflow-wrap: anywhere`).
## Sounds (core/sound.js)
Generated in code like the other sounds, no audio files:
| Name | Sound | Length | Use |
|---|---|---|---|
| `tunnel` | Filtered noise like a distant crowd that swells, ending in a rising whoosh | 2.6 s | The tunnel rush |
| `boom` | Low sine that drops in pitch, plus a noise burst | 0.9 s | Each flare |
| `hit` | Short low thud with a click on top | 0.15 s | Each clue landing |
| `roar` | Louder crowd noise with a fast swell and a slow fade | 1.8 s | The name reveal |
The card turn reuses `flip`. The tunnel swell is built into the `tunnel` sound, so no new loop or volume API is needed.
- **`stop(name)`** (new, added in Task 1): stops every playing copy of one sound. `destroy()` uses it for `tunnel` and `roar`, so switching modes mid-walkout leaves no sound behind. It is an addition to the sound helper only; the mode interface is unchanged.
- `hit` gets a 60 ms rate limit like `tick` and `card`.
- Generating all eleven sounds takes about 0.2 s once when the page loads.
## Waiting state: mount and preview
- **`mount(container)`** builds the elements, adds the styles (a `<style>` tag with id `walkout-mode-styles`), paints the rays, starts the `ResizeObserver` on `.walk__scene` and shows the waiting state.
- **Waiting look (W2):** the tunnel at its start position, the mouth glowing at the far end, and the card face down in front, floating gently (a slow 3 s up-and-down loop on `y`, killed during play). The caption reads `squadLabel(n)`.
- **`preview(names)`** updates the caption. It also resets the scene if a previous walkout left anything behind: tunnel back to the start, clues emptied, the name slot emptied, card face down. It never picks or stores a winner.
## The walkout: play(names, winner, { sound, reducedMotion })
`walkoutPlan(clueCount, reducedMotion)` returns the start time and length of each beat. The main timeline (three clues):
```
0.00 s  check that `winner` is in `names` (throws if not); stop the float
0.00 s  the card sinks and fades out (0.4 s); `tunnel` sound
0.00 s  rush: the tunnel moves toward the viewer, power3.in      (2.4 s)
2.40 s  flare 1: flash, rays, sparks, `boom`                        (0.6 s)
3.00 s  clue 1 is written in and slams in (scale 1.4 → 1, opacity), `hit`, hold (1.2 s)
4.20 s  clue 2                                                       (1.2 s)
5.40 s  clue 3                                                       (1.2 s)
6.60 s  the clues fade and move up; the card rises in face down    (0.5 s)
7.10 s  turn: .walk__inner rotates 0 → 180° on Y, `flip`            (0.7 s)
7.80 s  name: written into the name slot and fitted, then slams in (scale 1.3 → 1);
        flare 2 (rays and sparks, flash), `boom` and `roar`         (0.5 s)
8.30 s  hold                                                         (1.4 s)
9.70 s  resolve -> main.js shows the shared winner screen
```
- With fewer clues, every beat after the clues moves earlier by 1.2 s per missing clue (about 6.1 s with no clues).
- **Reduced motion (W7)**, about 5 s with three clues:
  - no rush: the tunnel stays still and the mouth brightens over 0.4 s;
  - no flashes, rays or sparks;
  - each clue fades in (0.3 s) and holds 0.6 s;
  - the card fades in face down, then the back fades into the face (0.4 s), with no 3D turn;
  - the name fades in (0.3 s), then a 1 s hold.
- **Fairness details:**
  - `play` never chooses anyone. It only reads `winner`.
  - The winner's name is written into the page when the name reveal starts, and each clue when it appears. Before that, a search of the page finds no clue and no name.
  - `Math.random()` is used only by the spark library.
## Pure helpers (exported, unit tested)
```js
nameClues(name)                        // -> [{ label, value }], 0 to 3 clues (see Clues)
squadLabel(n)                          // -> "48 players in the squad", "" when n < 2
cardSize(width, height)                // -> { width, height } at 2:3, inside 80% x 92%
walkoutPlan(clueCount, reducedMotion)  // -> { rush, flare, clues: [...], rise, turn, name, hold, total, flashes: [times] }
maxFlashesPerSecond(times)             // -> the most flashes inside any 1 s window
```
## destroy()
1. Kill the walkout timeline, the float loop and any running ray or clue tweens, and stop the `tunnel` and `roar` sounds.
2. Reset the spark canvas (`fire.reset()`).
3. Resolve any pending `play` Promise.
4. Disconnect the `ResizeObserver`.
5. Remove the elements and the style tag, and reset the module state.
## Error handling
| Case | Behavior |
|---|---|
| `preview` with 0–1 names | Waiting look with no caption. Draw is disabled by `main.js`. |
| `winner` not in `names` | Throws inside `play`. `runDraw` catches and logs it. This can't happen through the UI. |
| Name with no letters | No clues (see Clues); the reveal still runs. |
| Very long name | `fitCardName` wraps and shrinks it on the card; the winner screen shows it in full. |
| Resize or fullscreen during a walkout | The CSS variables are recalculated, the rays are repainted, and the card and clues stay centered. The timeline keeps running. |
## Testing strategy
**Unit tests (`src/modes/walkout.test.js`):**
- `nameClues`:
  - "Maria Lopez" gives M, "10 letters in 2 words", Z;
  - one-word names, names with hyphens and dots, accented letters ("Émile" starts with "É"), non-Latin scripts, digits;
  - "Al" and "Bob" have no last-letter clue; "A" gives "1 letter"; "!!!" gives no clues;
  - leading and trailing spaces are ignored.
- `squadLabel`: 0, 1, 2 and 48.
- `cardSize`: always 2:3 and inside the limits, for 1560×990, 1000×690, 750×690 and 340×500.
- `walkoutPlan`:
  - the total is about 10 s with three clues (between 9 and 10.5 s) and about 5 s with reduced motion;
  - beats never overlap and are in order;
  - fewer clues make it shorter by 1.2 s each;
  - reduced motion has no flashes.
- `maxFlashesPerSecond`: the walkout flashes plus a winner-screen flash 1.9 s after the last one stay at 3 or fewer.
- All earlier tests still pass.
**Browser checks (per task):**
- the waiting look and caption at 2, 48 and 0 names;
- the full walkout: timing about 10 s, the card name matches the winner screen, clues match the name;
- no clue or name in the page before it appears;
- about 60fps during the rush and the flares;
- reduced motion;
- switching between all six modes;
- duplicates with "remove winner";
- fullscreen and resize during a walkout;
- layouts at 1920x1080, 1366x768, 768px and 360px, and contrast;
- `core/picker.js` unchanged (`git diff` against the first commit).
## Notes from Tasks 4 and 5
- **Measured:** with 12 names at 1920x1080 the winner screen opens 9.7 s after Draw, at 59–60 fps. The only slow frame (83 ms) is on the very first walkout after a page load; later walkouts have none. With reduced motion it takes 5.2 s, with no flash, rays, sparks or tunnel movement.
- **Stadium swap:** at the brightest moment of flare 1 (0.07 s in), the tunnel is hidden and `.walk__stadium` (two floodlights and a warm haze) is shown behind the flash.
- **Rays:** after each flare they settle at 40% opacity and keep turning slowly (+40 degrees) until the end, behind the clues and the card.
- **Clues:** the small words are 0.42 of the clue size, with a soft dark pool behind the clue area so the rays never cut through the text.
- **Card rise:** its tween uses `immediateRender: false`, so building the timeline doesn't hide the waiting card before it has slipped away.
- **Long names:** a 46-letter name wraps onto two lines at 29px on a 389px card and fits its slot. The winner screen shows it in full.
- **Destroy mid-walkout:** removes every element and the style tag, stops the `tunnel` and `roar` sounds, and resolves `play`.
## Notes from Task 6
- **Mode switching:** nine draws across all six modes (Walkout four times) left one mode root, one mode style tag and no running animations. Leaving Walkout stops its card float.
- **Duplicates:** with `A, A, B, C` and remove winner on, an A win removed exactly one A and the caption went from 4 to 3 players.
- **Fullscreen and resize:** the test browser refuses real fullscreen, so the stage was made to fill the window at 1.2 s (rush), 4.5 s (clues) and 7.3 s (card turn). Each time the card ended centered and inside the scene, and the name fit. A resize while the name is on the card now fits the name again.
- **Layouts:** no scrollbars at 1920x1080; no sideways scrolling at 768 and 360 wide. Clues stay inside the scene at every size (the clue size is at least 40px). On a 360px phone, a 46-letter name shrinks to 13px on the card; the winner screen shows it in full.
- **Contrast:** gold on the card's navy 11.1:1, white on navy 16.1:1, dark text on the gold back 12.6:1, gold on night 12.6:1, white on night 18.2:1.