# Requirements: Classic Wheel Mode

## Introduction

This spec adds the second reveal mode, **Wheel**: a classic prize wheel drawn on a Canvas. It spins fast, slows into a long, dramatic stop, and ticks each time a peg passes the pointer.

Wheel follows the mode interface in `structure.md` (`mount`, `play`, `destroy`). It reuses everything from spec 1: the fair pick in `core/picker.js`, the sound helper, the shared winner screen, history, removal, fullscreen and the stadium night theme. `core/picker.js` does not change.

## Glossary

- **Wheel**: a circle split into segments, one per name entry.
- **Segment**: one slice of the wheel showing one name.
- **Peg**: a small stud on the rim at the edge between two segments.
- **Pointer**: the fixed marker at the top of the wheel that shows which segment wins. It has a flapper that is knocked aside by each peg.
- **Spin**: one turn of the wheel from Draw until it stops.

## Assumptions (confirmed)

- **B1. One segment per entry.** If "Alex" is listed twice, Alex gets two segments, matching the two chances given by the picker.
- **B2. The pointer is at the top (12 o'clock) and the wheel spins clockwise.**
- **B3. The spin lasts about 9 seconds.** It turns at least 5 full times, then slows so that during the last 2 seconds it moves less than one segment. This creates the "will it, won't it" crawl at the end.
- **B4. The stop point is random inside the winner's segment**, never on a peg or exactly in the middle, like Crate.
- **B5. The wheel only appears when Wheel is selected in the mode switcher.** Crate stays the default mode.
- **B6. Duplicate names:** `play(names, winner, options)` receives the winner's *name*, not its position in the list. When a name is listed twice, the wheel stops on one of that name's segments, chosen at random for looks. Both segments look identical, and "remove winner" still removes exactly the entry the picker chose.

## Decisions

- **Q1: Option A, always show every entry.** The wheel always has one segment per entry, however long the list. When segments get too thin for readable text, labels are hidden and pegs are drawn smaller. The wheel stays an honest picture of everyone's share.
- **Q2: Option B, add an optional `preview(names)` method to the mode interface.** `main.js` calls it whenever the name list changes and no draw is running, and right after a mode is mounted. Modes that don't need it (like Crate) don't define it. `structure.md` is updated to match.
---

## Requirement 1: Wheel display

**User story:** As an audience member, I want to see a big, clear wheel with every name on it, so that I know who is in the draw.

### Acceptance criteria

1. WHEN Wheel mode is mounted, THE SYSTEM SHALL draw a circular wheel on a Canvas in the center of the stage.
2. THE SYSTEM SHALL draw one segment per name entry, all of equal size, for any number of entries.
3. THE SYSTEM SHALL draw each name inside its segment, along the radius, cut off with an ellipsis if it doesn't fit.
4. IF the segments are too thin to show a name at a readable size, THEN THE SYSTEM SHALL hide all segment labels and draw smaller pegs.
5. THE SYSTEM SHALL give neighboring segments different colors from the stadium night theme, so that segment edges are clearly visible.
6. THE SYSTEM SHALL draw a peg on the rim at every segment edge.
7. THE SYSTEM SHALL draw a fixed pointer at the top of the wheel that does not rotate with it.
8. WHILE no draw is running, THE SYSTEM SHALL show the waiting wheel with the current name list, or a blank placeholder wheel if there are fewer than 2 names.
9. THE SYSTEM SHALL draw the wheel sharply on high-resolution screens and redraw it when the stage changes size (for example fullscreen or phone rotation).

## Requirement 2: Spin and dramatic stop

**User story:** As an audience member, I want the wheel to spin fast and then crawl slowly to a stop, so that the tension builds before the result.

### Acceptance criteria

1. WHEN the draw starts, THE SYSTEM SHALL spin the wheel clockwise using a GSAP timeline.
2. WHILE the wheel spins, THE SYSTEM SHALL slow it down smoothly from fast to stopped, with no sudden jumps in speed.
3. WHEN the wheel stops, THE SYSTEM SHALL have the winner's segment under the pointer.
4. THE SYSTEM SHALL randomize the stop point inside the winner's segment so that it does not always land in the exact middle, while always staying inside that segment and away from its pegs.
5. THE SYSTEM SHALL make the final part of the spin slow enough that the audience can follow each remaining segment as it passes the pointer (see B3).
6. THE SYSTEM SHALL rotate the wheel with `transform` only. The wheel image is drawn once per draw, not on every frame.
7. THE SYSTEM SHALL run the spin at a steady 60fps on a typical laptop driving a 1080p projector.
8. WHEN the wheel has stopped, THE SYSTEM SHALL briefly highlight the winning segment and then resolve the `play` Promise.
9. WHILE the OS asks for reduced motion, THE SYSTEM SHALL use a shorter, calmer spin of about 3 seconds.

## Requirement 3: Pegs and tick sound

**User story:** As an audience member, I want to hear and see each peg hit the pointer, so that the slowdown feels physical.

### Acceptance criteria

1. WHILE the wheel spins, THE SYSTEM SHALL play a tick sound each time a peg passes the pointer.
2. WHILE the wheel spins, THE SYSTEM SHALL knock the pointer's flapper aside on each peg and let it spring back, using `transform` only.
3. WHILE the wheel is spinning fast, THE SYSTEM SHALL limit the ticks so they don't blur into a buzz, using the existing tick rate limit in `core/sound.js`.
4. WHILE sound is off, THE SYSTEM SHALL play no tick sounds, but the flapper SHALL still move.

## Requirement 4: Fairness

**User story:** As a host, I want the wheel to be exactly as fair as Crate, so that switching modes never changes anyone's odds.

### Acceptance criteria

1. THE SYSTEM SHALL use the winner chosen by `core/picker.js` before the spin starts. The wheel SHALL only reveal that winner.
2. THE SYSTEM SHALL NOT use the wheel's physics, animation or stop position to choose the winner.
3. WHEN a name appears more than once, THE SYSTEM SHALL stop on a segment showing the winner's name (see B6).
4. THE SYSTEM SHALL NOT require any change to `core/picker.js`.

## Requirement 5: Integration

**User story:** As a host, I want to switch to Wheel and run draws exactly as I do with Crate.

### Acceptance criteria

1. THE SYSTEM SHALL list Wheel in the mode switcher by adding one entry to `MODES` in `main.js`.
2. WHEN the host switches between Crate and Wheel, THE SYSTEM SHALL destroy the old mode and mount the new one with no leftover elements, styles, listeners or animations.
3. WHEN the wheel stops, THE SYSTEM SHALL show the shared winner screen, add the winner to history and apply "remove winner" exactly as in Crate.
4. WHEN the host edits the name list while no draw is running, THE SYSTEM SHALL update the waiting wheel to show the new names.
5. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars and on mobile screens down to 360px wide.
6. THE SYSTEM SHALL use only theme tokens from `src/styles/theme.css` for colors and fonts.
7. WHERE a mode defines the optional `preview(names)` method, THE SYSTEM SHALL call it right after mounting the mode and whenever the name list changes while no draw is running. Modes without `preview` (Crate) SHALL keep working unchanged.
