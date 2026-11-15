# Requirements: Roulette Mode

## Introduction

This spec adds the fourth reveal mode, **Roulette**. A roulette wheel spins one way while a ball races around the outer track the other way. The ball slows, drops off the track, rattles over the pocket dividers and settles in the winner's pocket.

Roulette follows the mode interface in `structure.md`: `mount`, `play`, `destroy`, and the optional `preview`. It reuses the fair pick in `core/picker.js`, the shared winner screen, history, removal, fullscreen and the stadium night theme. `core/picker.js` does not change.

## Glossary

- **Rotor**: the spinning inner wheel with the pockets.
- **Pocket**: one slot in the rotor, labeled with one name entry.
- **Fret**: the raised divider between two pockets. The ball clatters over these.
- **Ball track**: the outer rim the ball races around before it drops.
- **Deflectors**: small studs on the bowl between the track and the rotor that knock the ball around as it falls.
- **Spin**: one draw, from Draw until the ball rests in a pocket.

## Assumptions (confirmed)

- **D1. Movement:** the rotor turns clockwise and the ball runs counter-clockwise, like a real table.
- **D2. Drawing:** the rotor and pockets are drawn once onto a Canvas and spun with a CSS `transform`, as in Wheel. The ball is a separate element moved with `transform` only. GSAP drives everything, at 60fps.
- **D3. Timing:** a spin lasts about 10 seconds, in three phases:
  - about 6 s of the ball racing and slowing on the track;
  - about 2 s of dropping, hitting deflectors and clattering over frets;
  - about 1.5 s of settling into the pocket while the rotor keeps turning slowly with the ball in it.
- **D4. Scripted, not simulated:** the bounces are a scripted animation that always ends in the already-chosen winner's pocket. No physics simulation decides anything.
- **D5. Sounds:** `core/sound.js` gets three more generated sounds:
  - `roll`: a looping rolling whirr whose speed follows the ball;
  - `clack`: a sharp hit for deflectors and frets;
  - `drop`: a soft final "clunk" as the ball settles.
- **D6. Duplicates:** with a fixed set of pockets (Q1), a name can appear in more than one pocket. The ball always lands in the one pocket chosen for the winner. Which pocket that is around the rotor is random, for looks only.
- **D7. Waiting state:** `preview(names)` shows the wheel with the current names and the ball resting on the track.

## Decisions

- **Q1: Option B, a classic roulette look with a fixed set of pockets.** The rotor always has **36 pockets**. That's a classic 37-pocket wheel without its green zero (see Q2), because red and black can only alternate all the way round with an even number. One pocket holds the winner. The others show other names from the list:
  - every name at most once when there are enough names;
  - names spread evenly, repeated as needed, when there are fewer than 36.
  The wheel is a sample, not everyone's real share. The fairness comes from the picker, as in every mode.
- **Q2: Option B, classic red and black.** Two new theme tokens, `--roulette-red` and `--roulette-black`, with gold frets and trim. There is no green zero pocket.
- **Q3: Option A, croupier calls on screen.** "Place your bets" while waiting, and "No more bets" when the ball leaves the track. They appear above the wheel and never cover it.
---

## Requirement 1: Wheel and waiting state

**User story:** As an audience member, I want to see a real-looking roulette wheel with the names on it, so that I know who is in the draw.

### Acceptance criteria

1. WHEN Roulette mode is mounted, THE SYSTEM SHALL draw a roulette wheel in the center of the stage: an outer bowl with the ball track and deflectors, and an inner rotor with pockets and frets.
2. WHEN `preview(names)` is called, THE SYSTEM SHALL draw 36 pockets labeled with names from that list: each name at most once if there are 36 or more names, otherwise every name spread evenly around the rotor.
3. THE SYSTEM SHALL NOT put the same name in two neighboring pockets, whenever the list has at least two different names.
4. THE SYSTEM SHALL label each pocket with its name, along the radius, with an ellipsis if it doesn't fit.
5. IF the wheel is too small to show the names at a readable size (for example on a phone), THEN THE SYSTEM SHALL hide the labels.
6. THE SYSTEM SHALL color the pockets red and black, alternating all the way round, with gold frets and trim.
7. IF there are fewer than 2 names, THEN THE SYSTEM SHALL show the rotor with blank pockets.
8. WHILE waiting, THE SYSTEM SHALL show the ball resting on the ball track and the call "Place your bets" above the wheel.
9. THE SYSTEM SHALL draw the wheel sharply on high-resolution screens and redraw it when the stage changes size.
10. THE SYSTEM SHALL use only theme tokens from `src/styles/theme.css` for colors and fonts.

## Requirement 2: The spin

**User story:** As an audience member, I want to watch the ball race, drop and rattle into a pocket, so that the reveal feels tense and real.

### Acceptance criteria

1. WHEN the draw starts, THE SYSTEM SHALL spin the rotor clockwise and launch the ball counter-clockwise around the ball track.
2. WHILE the ball is on the track, THE SYSTEM SHALL slow it down smoothly, with no sudden jumps in speed.
3. WHEN the ball has slowed enough, THE SYSTEM SHALL make it leave the track and fall toward the rotor, hitting at least one deflector on the way.
4. WHILE the ball crosses the pockets, THE SYSTEM SHALL make it bounce over two to four frets before it settles.
5. WHEN the ball settles, THE SYSTEM SHALL have it resting in the winner's pocket, and SHALL keep it there while the rotor slows to a stop.
6. WHEN the ball leaves the track, THE SYSTEM SHALL show the call "No more bets" above the wheel, and SHALL hide it when the ball settles.
7. THE SYSTEM SHALL make the bounces and the final pocket look different from spin to spin, using `Math.random()` only for looks, while always ending in the winner's pocket.
8. THE SYSTEM SHALL animate with `transform` and `opacity` only, at a steady 60fps on a typical laptop driving a 1080p projector.
9. WHEN the rotor has stopped, THE SYSTEM SHALL briefly highlight the winning pocket and then resolve the `play` Promise.
10. WHILE the OS asks for reduced motion, THE SYSTEM SHALL use a short, calm version of about 3 seconds: the ball glides into the pocket with no bounces.

## Requirement 3: Sound

**User story:** As an audience member, I want to hear the ball roll and clatter, so that the spin feels physical.

### Acceptance criteria

1. WHILE the ball is on the track, THE SYSTEM SHALL play a rolling sound whose speed follows the ball's speed.
2. WHEN the ball hits a deflector or a fret, THE SYSTEM SHALL play a clack sound.
3. WHEN the ball settles in the pocket, THE SYSTEM SHALL stop the rolling sound and play a drop sound.
4. WHILE sound is off, THE SYSTEM SHALL play no sounds. Turning sound off during a spin SHALL stop the rolling sound at once.
5. THE SYSTEM SHALL add the new sounds to `core/sound.js` without changing how `tick`, `win`, `card` and `flip` sound.

## Requirement 4: Fairness

**User story:** As a host, I want Roulette to be exactly as fair as the other modes, so that the audience can trust the result.

### Acceptance criteria

1. THE SYSTEM SHALL use the winner chosen by `core/picker.js` before the spin starts. The animation SHALL only reveal that winner.
2. THE SYSTEM SHALL NOT let the ball's path, the bounces or any simulation decide the winner.
3. THE SYSTEM SHALL always put the winner's name in at least one pocket, and SHALL land the ball in that pocket (see D6).
4. WHEN the draw starts with 36 or more names, THE SYSTEM SHALL relabel all 36 pockets at once with a fresh sample that includes the winner. A single pocket SHALL never change on its own, because that would give the winner away before the spin.
5. WHEN the draw starts with fewer than 36 names, THE SYSTEM SHALL keep the waiting wheel's pockets exactly as they are (every name is already on it).
6. THE SYSTEM SHALL NOT require any change to `core/picker.js`.

## Requirement 5: Integration and display

**User story:** As a host, I want to switch to Roulette and run draws exactly as I do with the other modes.

### Acceptance criteria

1. THE SYSTEM SHALL list Roulette in the mode switcher by adding one entry to `MODES` in `main.js`.
2. WHEN the host switches between modes, THE SYSTEM SHALL destroy the old mode and mount the new one with no leftover elements, styles, listeners, sounds or animations.
3. WHEN the spin ends, THE SYSTEM SHALL show the shared winner screen, add the winner to history and apply "remove winner" exactly as in the other modes.
4. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars and on mobile screens down to 360px wide, including when the stage is resized or goes fullscreen during a spin.
5. THE SYSTEM SHALL show the croupier calls in the display font, without covering the wheel's center or the winning pocket.
