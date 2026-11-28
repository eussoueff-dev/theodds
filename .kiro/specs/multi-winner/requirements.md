# Requirements: Several Winners in Wheel and Crate (replaces Multi-pick)
## Introduction
The separate Multi-pick mode goes away. Instead, the host sets how many winners a draw should have with a control next to the Draw button, and Wheel and Crate reveal **all of them at once** in a single animation:
- **Wheel:** one spin with several pointers. When the wheel stops, every pointer sits on a winner.
- **Crate:** several strips race at the same time, one per winner.

With 1 winner, both modes work exactly as they do today. The shared summary screen (`showWinners`), the fair round pick (`core/round.js`) and the "Remove winner after pick" behaviour from the Multi-pick spec are kept. `core/picker.js` does not change.
## Glossary
- **Draw size (N):** how many winners one press of Draw produces.
- **Pointer:** a marker on the wheel's rim. With N winners the wheel has N pointers.
- **Strip:** one row of name tiles in Crate. With N winners there are N strips.
## Assumptions (accepted)
- **M1. Fair picks:** all N winners are chosen before the animation starts, one after another from the entries not yet picked, with `pickRound` in `core/round.js` (which uses `pickWinner`). Nobody can win twice in one draw. A name listed twice is two entries and can win twice, as today.
- **M2. One summary:** after the animation, the shared winner screen lists all N winners together (`showWinners`), as Multi-pick does now. With N = 1 it is the normal single winner screen.
- **M3. History and removal:** each winner gets their own line and draw number in the winners list. If "Remove winner after pick" is on, all N winners leave the list when the screen closes.
- **M4. Limits:** N is from 1 to 10 (Q4), and never more than the number of entries minus 1.
- **M5. Other modes:** Cards, Roulette and Walkout stay single-winner for now. While one of them is chosen, the control is hidden and draws have 1 winner.
- **M6. Remembered choice:** N is kept when switching between Wheel and Crate, and lowered automatically if the list gets too short (as Multi-pick does with `chosenWinners`).
- **M7. Removing Multi-pick:** `src/modes/multipick.js`, its tests and its line in `MODES` are deleted. Its spec folder stays as history, marked as replaced by this spec. The shared wheel drawing (`paintWheelFace`, `paintWheelShade`) stays in `wheel.js`.
- **M8. Reduced motion:** the same short, calm versions as the single draw, with all winners shown together.
## Decisions
- **Q1: Wheel and Crate.** Several winners is an option inside Wheel and Crate; the other modes stay single-winner.
- **Q2: Option A.** Evenly spaced pointers. With several winners, every segment is reordered at once when Draw is pressed, so that the winners sit under the pointers.
- **Q3: Option A.** All strips race together and stop one after another, about 0.4 s apart, top to bottom.
- **Q4: Option A.** Up to 10 winners in both modes.
- **Q5: Yes.** `main.js` owns N. `roundSize()` is removed; modes say how many they can show with the optional `maxWinners()`, and reveal them with `playRound()`.
- The host leaves the detailed design to me.
---
## Requirement 1: Choosing the draw size
**User story:** As a host, I want to set how many winners one draw gives, right next to the Draw button, so that I can hand out several prizes in one go.
### Acceptance criteria
1. WHILE Wheel or Crate is chosen, THE SYSTEM SHALL show a winners control next to Draw ("1 winner", "3 winners") with − and + buttons.
2. THE SYSTEM SHALL keep N within the limits in M4, and lower it when the list gets too short.
3. WHILE a mode without several-winner support is chosen, THE SYSTEM SHALL hide the control and draw 1 winner.
4. WHILE a draw is running, THE SYSTEM SHALL disable the control along with the name box, mode switcher and Draw.
5. THE control SHALL have the labels "Fewer winners" and "More winners", the gold focus ring and a 44px minimum size.
## Requirement 2: Fair picks
**User story:** As an audience member, I want every winner in a draw to be picked as fairly as a single winner.
### Acceptance criteria
1. WHEN Draw is pressed, THE SYSTEM SHALL choose all N winners with `pickRound` before any animation starts (M1).
2. THE SYSTEM SHALL never pick the same entry twice in one draw.
3. THE SYSTEM SHALL NOT let the animation, the segment shuffle or the pointer positions decide any winner.
4. THE SYSTEM SHALL NOT require any change to `core/picker.js`.
## Requirement 3: Wheel with several winners
**User story:** As an audience member, I want one big spin that lands on all the winners together.
### Acceptance criteria
1. WHEN Draw is pressed with N winners, THE SYSTEM SHALL show N pointers on the rim (evenly spaced, Q2) and spin the wheel once, with the usual crawl, ticks and flapper on every pointer.
2. WHEN the wheel stops, THE SYSTEM SHALL have a winner's segment under every pointer and highlight all N segments.
3. THE SYSTEM SHALL reorder all segments at the same moment when Draw is pressed, never one segment on its own.
4. WITH N = 1, THE SYSTEM SHALL look and behave exactly as the current Wheel.
## Requirement 4: Crate with several winners
**User story:** As an audience member, I want to watch several strips race at once, each landing on a winner.
### Acceptance criteria
1. WHEN Draw is pressed with N winners, THE SYSTEM SHALL show N strips, one above the other, that start racing together.
2. THE SYSTEM SHALL stop each strip with a different winner under the marker, one after another, about 0.4 s apart (Q3).
3. THE SYSTEM SHALL size the strips so that names stay readable on a 1080p projector at the maximum N.
4. WITH N = 1, THE SYSTEM SHALL look and behave exactly as the current Crate.
## Requirement 5: After the draw
**User story:** As a host, I want one clear list of everyone who won.
### Acceptance criteria
1. WHEN the animation ends, THE SYSTEM SHALL show the summary screen with all N winners (M2).
2. THE SYSTEM SHALL add every winner to the history and handle removal as in M3.
## Requirement 6: Integration
**User story:** As a host, I want the app to stay simple and safe to switch.
### Acceptance criteria
1. THE SYSTEM SHALL remove Multi-pick from the mode switcher (M7).
2. THE SYSTEM SHALL keep Cards, Roulette and Walkout working exactly as before.
3. WHEN the host switches modes, THE SYSTEM SHALL leave no elements, styles, sounds or animations behind.
4. THE SYSTEM SHALL animate with `transform` and `opacity` only at about 60fps, and lay out correctly at 1920x1080, 1366x768, 768px and 360px.
5. THE SYSTEM SHALL use only theme tokens for colors and fonts.
