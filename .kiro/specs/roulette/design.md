# Design: Roulette Mode

## Overview

Roulette is a new file, `src/modes/roulette.js`, that follows the mode interface: `mount`, `preview`, `play` and `destroy`.

- The **bowl** (rim, ball track, deflectors) and the **rotor** (36 pockets, frets, labels, hub) are each drawn once onto a canvas.
- The rotor canvas spins with a CSS `transform`.
- The **ball** is a separate small element on top. Its position is set each frame with `transform` only, from an angle and a distance from the center.
- GSAP drives everything.

| File | Change |
|---|---|
| `src/modes/roulette.js` | New. The mode, its pure helpers and its styles. |
| `src/modes/roulette.test.js` | New. Unit tests for the helpers. |
| `src/core/sound.js` | Three new generated sounds (`roll`, `clack`, `drop`) and simple loop control for `roll`. The existing sounds don't change. |
| `src/styles/theme.css` | Two new tokens: `--roulette-red: #b3122b`, `--roulette-black: #16181f`. |
| `src/main.js` | One `MODES` line. |
| `core/picker.js` | **No change.** |

Roulette imports Wheel's pure angle and label helpers (`segmentAngle`, `normalizeAngle`, `labelFontSize`, `fitLabel`) from `./wheel.js`, instead of copying them. They are plain functions; importing them does not mount the Wheel or add its styles.

## Draw flow (unchanged)

```
names -> pickWinner (fair, decided here) -> roulette.play(names, winner) -> showWinner -> history / remove
```

## Elements

```
.roulette                           grid: call (auto) / wheel area (1fr)
├── .roulette__call                 "Place your bets" / "No more bets" (display font, above the wheel)
└── .roulette__wheel                square, sized by JS
    ├── canvas.roulette__bowl       static: dark bowl, gold rim, ball track, 8 gold deflectors
    ├── .roulette__rotor            ROTATES (GSAP rotation)
    │   ├── canvas.roulette__face   36 pockets, gold frets, labels, gold hub with a turret
    │   └── canvas.roulette__shade  winner highlight; only its opacity animates
    └── .roulette__arm              ROTATES (ball angle), centered, no size
        └── .roulette__ball         moved outward (translateY) by the ball's distance from the center
```

The ball's screen position is: rotate `.roulette__arm` by angle θ, then move `.roulette__ball` up by ρ (its distance from the center). Both are transforms.

## Pockets: the 36-pocket sample (decision Q1)

```js
POCKETS = 36

buildPockets(names, winner, random)  // -> { pockets: string[36], winnerPocket: number }
```

- **36 or more names:** a random sample of 35 *other entries* (without repeats, by position in the list) plus the winner, in random pocket order.
- **Fewer than 36 names:** every name is used. The list is repeated as evenly as possible, so each name appears ⌊36/n⌋ or ⌈36/n⌉ times. One copy of the winner is chosen as the winner's pocket.
- **No two neighbors share a name**, including pocket 35 next to pocket 0, whenever there are at least 2 different names. The pockets are placed with a greedy pass and repaired by swaps if needed. This is tested for every list size from 2 to 40.
- **Placeholder** (fewer than 2 names): 36 blank pockets, with no winner.

### When the pockets are chosen (Requirements 4.4 and 4.5)

- **Fewer than 36 names:** `preview()` builds the waiting wheel, and `play()` uses those *same* pockets. It only picks which copy of the winner's name is the target. The wheel doesn't change when Draw is pressed.
- **36 or more names:** the waiting wheel shows a sample without any winner. When Draw is pressed, `play()` draws a fresh sample that includes the winner and relabels **all 36 pockets at once**, in a 0.25 s cross-fade while the rotor starts turning. No single pocket ever changes on its own, so the audience can't spot the winner early.

### Colors

`pocketColor(i) = i % 2 === 0 ? red : black`. With 36 pockets, colors alternate all the way round, including pocket 35 next to pocket 0. Frets, the rim and the hub are `--gold`.

## Angles and the ball's path

All angles are in degrees, clockwise from 12 o'clock, matching CSS `rotate()`.

- `r(t)`: rotor rotation (clockwise, positive).
- Pocket `i` covers rotor angles `[i × 10°, (i + 1) × 10°)`.
- `ψ(t)`: the ball's angle **relative to the rotor**.
- The ball's screen angle is `θ(t) = r(t) + ψ(t)`, and it sits in pocket `floor(normalize(ψ) / 10)`.

Working in the rotor's frame makes the capture smooth.

### Rotor

`r` goes from its current angle to `+3 turns` over the spin, with `power2.out`, coming to rest at about 9.8 s.

### Ball relative to the rotor

```
target ψ_end  = (k + 0.5 + jitter) × 10°   jitter in [-0.2, 0.2] (looks only)
travel D      = relativeTravel(ψ_start, ψ_end, minTurns = 9)
                // the first D >= 9 turns with ψ_start - D ≡ ψ_end (mod 360)
ψ(t)          = ψ_start - D × ease(t / T_capture)
                // ball runs counter-clockwise relative to the rotor
ease          = power3.out                 // relative speed reaches 0 exactly at capture
T_capture     = 8.3 s
```

Because the relative speed goes to zero at capture, the ball smoothly "catches" the rotor with no jump. From then on it simply rides in the pocket while the rotor coasts to a stop. On screen, the ball first races counter-clockwise (the rotor turns slowly clockwise underneath), slows, and then moves *with* the rotor.

### Wobble (the clatter)

Between the drop and capture, a small extra wobble in ψ is added and then dies away. It has 2 to 4 back-and-forth hops of ±(4–7)°, each one smaller than the last, and is exactly 0 at capture. Each hop counts as a fret hit and plays a `clack`.

### Distance from the center (ρ)

Distances are fractions of the wheel's radius, so a resize never moves the ball off its path.

| Time | ρ | What happens |
|---|---|---|
| 0 – 6.0 s | 0.86 (track) | racing on the track |
| 6.0 s | starts falling | `"No more bets"` appears, and the roll sound starts to fade |
| about 6.4 s | 0.86 → 0.74, then a bounce out to 0.79 | **deflector hit** (`clack`) |
| 6.6 – 8.3 s | 0.79 → 0.56 (pocket ring), with 2–4 small hops over frets | fret hits (`clack` each), the wobble above |
| 8.3 s | 0.56 | **capture**: `drop` sound, roll sound stops, `"No more bets"` fades |
| 8.3 – 9.8 s | 0.56 | rides with the rotor while it slows |
| 9.8 s | | highlight the pocket (0.35 s), hold 0.6 s, resolve (about 10.8 s total) |

`ballPlan(random)` returns these keyframes (read at any moment with `valueAt(keys, t)`, which eases smoothly between them), with the deflector time, the number of hops and their sizes chosen with `Math.random()`. It is a pure function, and the tests check that it always ends at the pocket ring at capture time with zero wobble.

### Reduced motion (about 3 s)

The rotor turns 1 turn (`power2.out`, 2.4 s). ψ glides to its target with `power2.out` and minimum 2 turns. ρ moves smoothly from the track to the pocket ring, with no deflector, no wobble and no clacks. The `drop` sound plays, the call is shown without animation, and the highlight is 0.15 s. Total is about 3 s.

## Drawing

### Bowl (drawn once per size)
- a dark `--stand` bowl;
- a 2-ring gold rim;
- a `--stand-2` ball track ring between 0.80 and 0.92 of the radius, with a soft inner shadow;
- 8 gold diamond deflectors at about 0.76 of the radius.

### Rotor face (drawn once per list or size)
- 36 wedges between 0.40 and 0.70 of the radius, alternating `--roulette-red` and `--roulette-black`;
- gold fret lines on every edge;
- a gold ring at 0.70 and at 0.40;
- an inner cone in `--stand-2` with gold spokes;
- a gold hub with a small turret.

### Labels
- Drawn along each pocket's center line, in `--chalk`, using Wheel's `labelFontSize` and `fitLabel`.
- Hidden when the size would be below 14px, as on phones.
- White on red is 6.3:1 and white on black is 16:1.

### Ball
A 3.2%-of-diameter circle with a `radial-gradient` highlight (white to `--chalk` to soft grey) and a small drop shadow. It is static CSS; only its transform changes.

### Sharp drawing and resize
- Each canvas is drawn at the CSS size times `devicePixelRatio`, capped at 2.
- A `ResizeObserver` sets the wheel to `min(width, height) × 0.94` and redraws the bowl, face and shade.
- The ball uses fractions of the radius, so it stays on its path through a resize, even mid-spin.

## Croupier calls (decision Q3)

`.roulette__call` is a row above the wheel, in the display font (900 weight, `--step-3`), `--gold` with the theme glow. It is centered.

- **Waiting:** "Place your bets".
- **When Draw is pressed:** fades out over 0.3 s.
- **At the drop (6.0 s):** "No more bets" fades in.
- **At capture:** fades out.
- **After the winner screen closes:** `preview()` brings back "Place your bets".

Only its opacity animates. The call row has a fixed height, so the wheel never jumps.

## Sounds (core/sound.js)

| Name | Sound | Use |
|---|---|---|
| `roll` | 1.2 s seamless loop of filtered noise with a gentle low hum, like a ball rolling on wood | the ball on the track |
| `clack` | 25 ms bright click with a hollow knock | deflector and fret hits (rate-limited to one every 40 ms) |
| `drop` | 120 ms soft low thud with a short rattle | the ball settling |

Loop control, added to the sound helper:

```js
sound.startLoop('roll')        // starts a looping copy (does nothing while sound is off)
sound.setLoopRate('roll', r)   // playback speed: 0.6 (slow) to 1.6 (fast)
sound.setLoopVolume('roll', v)
sound.stopLoop('roll')
```

- `setEnabled(false)` already stops everything (`Howler.stop()`), and from then on loop calls do nothing.
- Roulette sets the rate from the ball's relative speed in `onUpdate`, at most 20 times per second.

## Highlight

The shade canvas sits inside the rotor, like Wheel's. It dims all pockets to 65% dark except the winner's, which gets a 3px gold outline. Its opacity goes 0 to 1 over 0.35 s, then a 0.6 s hold, then `play` resolves.

## destroy()

1. Kill the spin timeline and every tween it owns.
2. Stop the `roll` loop.
3. Resolve any pending `play` Promise.
4. Disconnect the `ResizeObserver`.
5. Remove the elements and the style tag.
6. Reset the module state.

## Error handling

| Case | Behavior |
|---|---|
| `preview` with 0–1 names | Blank pockets, "Place your bets", ball on the track. Draw is disabled by `main.js`. |
| `winner` not in `names` | Throws inside `play`. `runDraw` catches and logs it. |
| Sound turned off mid-spin | `Howler.stop()` silences the loop. Later `setLoopRate` calls do nothing. |
| Resize or fullscreen mid-spin | The canvases redraw at the new size. Angles and radius fractions are unchanged, so the ball stays on its path and still lands in the winner's pocket. |

## Testing strategy

**Unit tests (`src/modes/roulette.test.js`):**
- `buildPockets`:
  - always 36 pockets, with the winner at `winnerPocket`;
  - for n ≥ 36, no name repeats;
  - for n < 36, every name appears ⌊36/n⌋ or ⌈36/n⌉ times;
  - no neighbors match (including 35 next to 0) for n from 2 to 40, over many runs;
  - with every entry the same name, all 36 pockets show that name;
  - throws if the winner isn't in the list.
- `pocketColor`: alternates, and pocket 35 and pocket 0 differ.
- `relativeTravel`: ends exactly at the target angle (mod 360), and is between 9 and 10 turns.
- `ballPlan`:
  - ρ ends at the pocket ring at capture and starts on the track;
  - the wobble is 0 at capture;
  - there are 2–4 fret hits and at least one deflector hit;
  - every hit time is between the drop and capture.
- Capture check: for 10,000 random spins, the pocket under the ball at capture is the winner's pocket.
- All earlier tests still pass.

**Browser checks (per task):**
- the waiting wheel, the call and the ball;
- 5 spins at 1080p: the ball rests in the pocket with the winner's name, at about 60fps, with the roll, clack and drop sounds;
- with 36 or more names, the relabel happens all at once;
- reduced motion;
- sound off mid-spin;
- switching between all 4 modes;
- remove winner with duplicates;
- fullscreen and resize mid-spin;
- layouts at 1920x1080, 1366x768, 768px and 360px, and label contrast;
- `core/picker.js` unchanged.

## Changes made while building (Task 3)

- **Layout split like a real wheel.** Names run along the radius and need room, so the rotor has an outer **name band** (0.45–0.74 of the radius) and an inner **pocket area** (0.33–0.45, a little darker) where the ball rests, at 0.39. The ball never covers a name.
  - The track is 0.80–0.94, with the ball at 0.87. Deflectors sit at 0.77, and the ball bounces back out to 0.80 after hitting one.
  - These constants live in `roulette.js` and the tests use them.
- **Label size** comes from its own `pocketLabelSize(radius)`: `min(0.62 × pocket width in the middle of the name band, 0.055 × radius)`, hidden below 14px. That gives about 17px on a 1080p projector (wheel about 620px); on phones the names are hidden.
- **A steady waiting wheel.** `preview()` only rebuilds the pockets when it must, so the wheel doesn't reshuffle on every keystroke:
  - Below 36 names, it rebuilds when the list changes.
  - At 36 or more, it keeps the shown sample as long as every name in it is still on the list (adding late arrivals doesn't change it).
- **Sizing fix.** The wheel square is positioned absolutely inside its area, so its own size can never push the area bigger. Without this, a phone-sized screen hit a `ResizeObserver` feedback loop.
- **Duplicate names kept apart (Task 5).** With a list like `A, A, B, C`, A fills exactly half the wheel. The greedy pass then left A next to A in about half of the wheels. When the greedy pass fails, `buildPockets` now uses an interleave method instead: the names with the most copies fill every other pocket, then the gaps, then the circle is turned by a random amount. This always succeeds when no name fills more than half the wheel. A unit test covers the tight cases.
- **Labels by screen size.** Names show on the 1080p projector (wheel about 620px). On smaller stages (1366x768 laptops at about 385px, tablets at about 460px, phones) they are below the 14px minimum and hidden. The red and black pockets, the highlight and the winner screen still show the result.
## Change after the Walkout spec: smaller labels on smaller stages
Approved by the host: pocket names may go down to 11px (`SMALL_LABEL_PX`) instead of being hidden below 14px.
- Big wheels are unchanged: `min(0.62 × pocket width, 0.055 × radius)`, about 17px on a 1080p projector.
- When that is below 14px, the label is 11px, as long as 11px is at most 60% of the pocket width. So names now show on 1366x768 laptops (wheel 385px) and tablets (about 460px), and are still hidden on phones (below a wheel of about 355px).
- Long names end in "…" sooner at 11px. The winner screen always shows the full name.
- Wheel's own `MIN_LABEL_PX` (14) does not change.