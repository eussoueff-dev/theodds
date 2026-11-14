# Requirements: Core App + Crate Mode

## Introduction

This spec covers the core of The Odds: name input, the secure winner pick, the shared winner reveal, the host controls, and the first reveal mode, **Crate** (CS:GO case-opening style). Later modes reuse everything here through the mode interface in `structure.md`.

## Glossary

- **Host**: the person who enters names and runs the draw.
- **Name list**: the current list of eligible names.
- **Draw**: one press of the draw button, from pick to the end of the winner reveal.
- **Mode**: a reveal animation that follows the `mount / play / destroy` interface.
- **Strip**: the horizontal row of name tiles in Crate mode.
- **Center marker**: the fixed line in the middle of the Crate viewport that shows where the strip stops.
- **Rarity border**: a colored tile border based on CS:GO-style rarity tiers (for example blue, purple, pink, red, gold).

## Assumptions (please confirm or correct)

- **A1. Duplicate names** are kept as separate entries. If "Alex" appears twice, Alex has two chances. The UI shows the count including duplicates.
- **A2. CSV header**: the first row is treated as a name like any other. No header detection.
- **A3. History and names live in memory only.** Reloading the page clears them.
- **A4. Sound is on by default.** Browsers block audio until the first click, so sound starts after the host's first interaction.
- **A5. Rarity colors are cosmetic.** Rarity does not change anyone's odds. The winner tile gets a random rarity like any other tile.

---

## Requirement 1: Name input

**User story:** As a host, I want to paste or upload names, so that I can set up a draw in seconds.

### Acceptance criteria

1. WHEN the host pastes or types text into the name box, THE SYSTEM SHALL parse one name per line.
2. WHEN the system parses names, THE SYSTEM SHALL trim leading and trailing spaces from each name.
3. WHEN the system parses names, THE SYSTEM SHALL ignore empty lines and lines that contain only spaces.
4. WHEN the system parses names, THE SYSTEM SHALL accept both Windows (`\r\n`) and Unix (`\n`) line endings.
5. WHEN the host uploads a CSV file, THE SYSTEM SHALL load the first column of each row as a name.
6. WHEN a CSV cell is wrapped in double quotes, THE SYSTEM SHALL remove the quotes and keep commas inside the quotes as part of the name.
7. WHEN a CSV is loaded, THE SYSTEM SHALL put the loaded names into the name box so the host can review and edit them.
8. IF the uploaded file cannot be read, THEN THE SYSTEM SHALL show a clear error message and keep the current name list unchanged.
9. THE SYSTEM SHALL show the live name count, updated on every change to the name list.
10. IF the name list has fewer than 2 names, THEN THE SYSTEM SHALL disable the draw button and show why it is disabled.

## Requirement 2: Secure pick

**User story:** As a host, I want the draw to be provably fair, so that the audience trusts the result.

### Acceptance criteria

1. WHEN a draw starts, THE SYSTEM SHALL choose the winner with `crypto.getRandomValues` using rejection sampling, so every name has exactly equal probability.
2. THE SYSTEM SHALL choose the winner before any reveal animation starts.
3. THE SYSTEM SHALL pass the decided winner into the active mode's `play(names, winner, options)` call.
4. THE SYSTEM SHALL NOT use `Math.random()` or any animation result to choose the winner.
5. WHILE a draw is running, THE SYSTEM SHALL disable the draw button so a second draw cannot start.
6. IF the name list has fewer than 2 names, THEN THE SYSTEM SHALL refuse to pick and report an error.

## Requirement 3: Crate mode

**User story:** As an audience member, I want to watch a case-opening strip spin and slow down, so that the reveal feels tense and exciting.

### Acceptance criteria

1. WHEN the draw starts, THE SYSTEM SHALL scroll a horizontal strip of name tiles fast from right to left.
2. WHILE the strip moves, THE SYSTEM SHALL slow it down smoothly using a GSAP easing curve.
3. WHEN the strip stops, THE SYSTEM SHALL have the winner's tile under the center marker.
4. THE SYSTEM SHALL randomize the stop position inside the winner tile, so the marker does not always land in the exact center of the tile, while always staying inside the winner tile.
5. THE SYSTEM SHALL build the strip so that the tiles near the winner include other names, so the result is not obvious before the stop.
6. THE SYSTEM SHALL give each tile a colored rarity border.
7. WHILE the strip moves, THE SYSTEM SHALL play a tick sound each time a tile passes the center marker.
8. WHILE the strip moves, THE SYSTEM SHALL animate the strip with `transform` only.
9. THE SYSTEM SHALL run the strip at a steady 60fps on a typical laptop driving a 1080p projector.
10. WHEN the strip has stopped, THE SYSTEM SHALL resolve the `play` Promise.
11. WHEN Crate mode is destroyed, THE SYSTEM SHALL stop its animations and sounds and remove its elements.

## Requirement 4: Winner reveal

**User story:** As an audience member, I want a big celebratory moment when the winner is shown, so that the result lands with impact.

### Acceptance criteria

1. WHEN the reveal animation ends, THE SYSTEM SHALL flash the screen.
2. WHEN the reveal animation ends, THE SYSTEM SHALL play a win sound.
3. WHEN the reveal animation ends, THE SYSTEM SHALL show confetti.
4. WHEN the reveal animation ends, THE SYSTEM SHALL display the winner's name in large text that fits on screen, including long names.
5. THE SYSTEM SHALL use the same winner screen for every mode.
6. WHEN the host dismisses the winner screen, THE SYSTEM SHALL return to the draw view, ready for the next draw.

## Requirement 5: Controls

**User story:** As a host, I want simple controls for running several draws in a row, so that I can run the event smoothly.

### Acceptance criteria

1. THE SYSTEM SHALL provide a "remove winner after pick" toggle.
2. WHEN "remove winner after pick" is on, THE SYSTEM SHALL remove the winner from the name list after the reveal ends.
3. WHEN the system removes a winner and that name appears more than once, THE SYSTEM SHALL remove only one entry.
4. THE SYSTEM SHALL provide a sound toggle.
5. WHILE sound is off, THE SYSTEM SHALL play no sounds.
6. THE SYSTEM SHALL provide a fullscreen button.
7. WHEN the host presses the fullscreen button, THE SYSTEM SHALL enter or exit browser fullscreen.
8. THE SYSTEM SHALL provide a mode switcher that lists the available modes. In this spec, Crate is the only mode.
9. WHEN the host switches mode, THE SYSTEM SHALL destroy the old mode and mount the new one.
10. WHILE a draw is running, THE SYSTEM SHALL disable the mode switcher.
11. THE SYSTEM SHALL show a winner history list, newest first, with the draw number for each winner.

## Requirement 6: Display

**User story:** As a host, I want the app to look good on a projector and on my phone, so that I can run it anywhere.

### Acceptance criteria

1. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars in the draw view.
2. THE SYSTEM SHALL lay out correctly on mobile screens down to 360px wide.
3. THE SYSTEM SHALL use the "stadium night" theme: dark background, neon gold accent, glow and a bold display font.
4. THE SYSTEM SHALL keep text contrast at WCAG AA (4.5:1) or better against its background.
5. THE SYSTEM SHALL use shared theme tokens from `src/styles/theme.css` for colors, fonts and glow.
