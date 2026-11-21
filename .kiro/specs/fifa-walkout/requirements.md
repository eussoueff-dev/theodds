# Requirements: Walkout Mode
## Introduction
This spec adds the sixth reveal mode, **Walkout**, inspired by the football video game pack opening: the winner "walks out" like a star player. The reveal has four beats:
1. **Tunnel intro:** the view rushes down a dark players' tunnel toward the stadium lights.
2. **Flash effects:** the lights flare gold and white as the walkout begins.
3. **Clues:** hints about the winner appear one at a time while the crowd guesses (see Q1).
4. **Rating card and name reveal:** a gold player card turns around and the winner's name lands on it.

It reuses the fair pick in `core/picker.js`, history, removal, sound, fullscreen, the shared winner screen and the stadium night theme. It uses the standard single-winner interface (`mount`, `preview`, `play`, `destroy`), so `core/picker.js` and the mode interface do not change.
## Glossary
- **Walkout**: the whole reveal sequence, from tunnel to name.
- **Rating card**: the gold player card that shows the winner's name, a big rating number and a short row of stats.
- **Clue**: a short hint about the winner's name shown before the name itself.
- **Flare**: the bright burst of light at the end of the tunnel.
## Assumptions (accepted)
- **W1. Name in the switcher:** the mode is called "Walkout", not "FIFA", so the app uses no game or brand names, logos or real club badges. The look is inspired by the genre and drawn from scratch in the stadium night theme.
- **W2. Waiting state:** before the draw, the stage shows the dark tunnel mouth with a face-down card and the number of entries ("48 players in the squad"). No name is shown.
- **W3. After the card:** when the name reveal ends, `play` resolves and the shared winner screen appears, as in every other mode.
- **W4. Drawing:** the tunnel is layers moved with CSS 3D `transform` and `opacity`. The light rays and sparks are drawn on a Canvas. Nothing is redrawn per frame except the spark canvas.
- **W5. Sounds:** generated in code like the other modes: a low crowd murmur in the tunnel, a whoosh as we rush out, a boom on the flare, a crowd roar on the name.
- **W6. Safe flashes:** never more than 3 flashes in any one second (the WCAG photosensitivity limit), and no full-screen red flashes.
- **W7. Reduced motion:** no tunnel rush and no flashes. The clues and the card fade in, about 5 seconds in total.
- **W8. Long names:** the name on the card shrinks to fit, and wraps onto two lines between words if needed.
## Decisions
- **Q1: Option A.** Three clues built from the winner's name: the first letter, the number of letters, then the last letter.
- **Q2: Option A.** The same card for everyone: rating 99, position "LCK" (luck) and every stat at 99.
- **Q3: Option A.** About 10 seconds from Draw to the end of the name reveal: a short tunnel and quick clues.
---
## Requirement 1: Waiting state
**User story:** As a host, I want the stage to look ready for a walkout before the draw, so that the audience knows what's coming.
### Acceptance criteria
1. WHEN `preview(names)` is called, THE SYSTEM SHALL show the tunnel mouth, a face-down rating card and the number of entries (W2).
2. THE SYSTEM SHALL NOT show, guess or store any winner in the waiting state.
3. IF there are fewer than 2 entries, THEN THE SYSTEM SHALL disable Draw as in every mode.
## Requirement 2: Fair reveal
**User story:** As an audience member, I want to trust that the walkout only shows a result that was already decided fairly.
### Acceptance criteria
1. THE SYSTEM SHALL use the winner chosen by `pickWinner` in `core/picker.js` before `play` is called.
2. THE SYSTEM SHALL reveal exactly that winner. The clues SHALL describe that winner's name only.
3. THE SYSTEM SHALL NOT use `Math.random()` for anything except cosmetic effects such as spark positions.
4. THE SYSTEM SHALL write the winner's name into the page only when its reveal starts (as with Cards), so it can't be seen early in the page.
5. THE SYSTEM SHALL NOT require any change to `core/picker.js` or to the mode interface.
## Requirement 3: Tunnel intro
**User story:** As an audience member, I want to feel like I'm walking out of the tunnel into the stadium, so that the reveal feels like a big moment.
### Acceptance criteria
1. WHEN Draw is pressed, THE SYSTEM SHALL move the view down a dark tunnel toward a bright opening, with light strips rushing past.
2. WHILE in the tunnel, THE SYSTEM SHALL play a low crowd sound that grows louder.
3. THE SYSTEM SHALL animate with `transform` and `opacity` only, at a steady 60fps on a typical laptop driving a 1080p projector.
## Requirement 4: Flash effects
**User story:** As an audience member, I want a burst of light when the walkout begins, so that I know something special is coming.
### Acceptance criteria
1. WHEN the tunnel reaches the opening, THE SYSTEM SHALL play a gold and white flare with light rays and sparks, and a boom sound.
2. THE SYSTEM SHALL keep within the flash limit in W6.
3. THE SYSTEM SHALL use only theme tokens for the flare colors.
## Requirement 5: Clues
**User story:** As an audience member, I want hints before the name, so that I can guess along with the room.
### Acceptance criteria
1. WHEN the flare ends, THE SYSTEM SHALL show the clues one at a time, each large enough to read from the back of the room, with a short hit sound.
2. THE SYSTEM SHALL build every clue from the winner's name only (Q1), never from other entries.
3. IF a clue can't be built (for example a one-letter name), THEN THE SYSTEM SHALL skip it.
## Requirement 6: Rating card and name reveal
**User story:** As a host, I want the winner's name to land on a big gold card, so that the room cheers and the winner knows it's them.
### Acceptance criteria
1. WHEN the clues end, THE SYSTEM SHALL turn the rating card face up, showing the rating, position and stats (Q2), then bring in the winner's name with a final flare and a crowd roar.
2. THE SYSTEM SHALL fit the name on the card as in W8, readable from the back of a room on a 1080p projector.
3. WHEN the name reveal ends, THE SYSTEM SHALL resolve `play` so the shared winner screen appears (W3).
4. WHILE the OS asks for reduced motion, THE SYSTEM SHALL use the short version in W7.
5. THE SYSTEM SHALL take about 10 seconds from Draw to the end of the name reveal (Q3).
## Requirement 7: Integration and display
**User story:** As a host, I want Walkout to behave like the other modes, so that switching modes is safe.
### Acceptance criteria
1. THE SYSTEM SHALL list Walkout in the mode switcher by adding one entry to `MODES` in `main.js`.
2. THE SYSTEM SHALL keep the other five modes working exactly as before.
3. WHILE a walkout is running, THE SYSTEM SHALL lock the name box, the mode switcher and Draw, as in every mode.
4. WHEN the host switches modes, THE SYSTEM SHALL destroy the mode with no leftover elements, styles, sounds or animations.
5. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars and on mobile screens down to 360px wide, including when the stage is resized or goes fullscreen during a walkout.
6. THE SYSTEM SHALL use only theme tokens from `src/styles/theme.css` for colors and fonts.
