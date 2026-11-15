# Requirements: Multi-pick Wheel Mode

## Introduction

This spec adds the fifth reveal mode, **Multi-pick**. The host chooses how many winners a round should have (N), presses Draw once, and the wheel spins N times. After each spin, the winner's segment is taken off the wheel before the next spin, so nobody can be picked twice in the same round.

It looks and sounds like the classic Wheel (segments, pegs, flapper, ticks, the dramatic crawl). It reuses the fair pick in `core/picker.js`, history, removal, fullscreen and the stadium night theme. `core/picker.js` does not change.

This is the first mode with more than one winner per draw. Today the draw flow in `main.js` and the mode interface assume one winner. The open questions below decide how that changes.

## Glossary

- **Round**: one press of Draw in Multi-pick mode, producing N winners.
- **Pick**: one spin within a round, producing one winner.
- **N**: the number of winners in a round, set by the host.
- **Remaining list**: the entries still on the wheel during a round (the full list minus the entries already picked in this round).

## Assumptions (please confirm or correct)

- **E1. Same look as Wheel:** gold and navy segments, pegs, a flapper with ticks, the slow crawl at the end. Every entry has its own segment, matching your Wheel decision, and labels hide when segments are too thin.
- **E2. Taking the winner off:** after each pick, the winner's segment glows, then shrinks away. The other segments close the gap smoothly before the next spin starts.
- **E3. How many winners:** N can be from 1 to 10, and never more than the number of entries minus 1, so the last spin still has at least 2 segments.
- **E4. Fair picks, one after another:** each winner is chosen with `pickWinner` from the remaining list, so all N winners are different entries and every remaining entry has the same chance at each pick. This is the same as drawing N times with "remove winner" on. `core/picker.js` does not change.
- **E5. Duplicate names:** removal takes off the *entry* that won, exactly like "remove winner" today. A name listed twice keeps its second entry, so it could win twice in one round.
- **E6. History:** every winner in the round gets their own line in the winners list, with their own draw number.
- **E7. Reduced motion:** each spin is about 3 seconds with no flapper bounce, and the segment removal is a simple fade.

## Open questions (need your decision)

- **Q1. How does the round pass N winners to the mode?** The mode interface's `play(names, winner, options)` takes one winner.
  - **Option A: a new optional method, `playRound(names, winners, options)`.** `main.js` picks all N winners first, one after another, then hands the mode the ordered list. The mode plans the whole round itself: spins, removals and pauses. This changes the mode interface in `structure.md`, but only adds an optional method; the other modes don't change.
  - **Option B: no interface change.** `main.js` runs a loop: pick one winner, call the normal `play()`, take that entry off, and repeat N times. The interface stays the same, but the draw flow in `main.js` gets more complex, and the mode can't plan across picks (for example, shortening later spins).

- **Q2. Where does the host set N?**
  - **Option A: in the host panel,** a small "Winners per draw" number box that only shows in Multi-pick mode. The audience doesn't see it.
  - **Option B: on the stage,** inside the mode, like the Cards Shuffle button. For example "Pick 3" with − and + buttons above Draw, so the audience sees how many winners are coming.

- **Q3. How are the winners shown?**
  - **Option A: a short banner after each pick, then one summary.** A banner with the name shows on the stage for about 2 seconds, then the next spin starts by itself. At the end, the shared winner screen shows all N names together. The winner screen in `core/winner.js` gains a list version.
  - **Option B: the full winner screen after every pick.** The host presses "Next draw" each time. Then the round continues.
  - **Option C: only one summary at the end.** No pause between picks.

- **Q4. After the round, are the winners taken off the name list?**
  - **Option A: follow the existing "Remove winner after pick" toggle.** If it's on, all N winners leave the list. If it's off, the list is unchanged (no repeats only *within* the round).
  - **Option B: always remove them.**

- **Q5. How long is each spin?**
  - **Option A: every spin the full 9 seconds.**
  - **Option B: the first spin 9 seconds, later spins about 5 seconds,** so a round of 10 doesn't drag.

---

## Requirement 1: Setting up a round

**User story:** As a host, I want to choose how many winners to draw in one go, so that I can give out several prizes quickly.

### Acceptance criteria

1. WHILE Multi-pick mode is active, THE SYSTEM SHALL let the host set N. *(Where depends on Q2.)*
2. THE SYSTEM SHALL keep N between 1 and 10, and no higher than the number of entries minus 1.
3. IF the list changes so that N is too high, THEN THE SYSTEM SHALL lower N to the new maximum and show the new value.
4. IF there are fewer than 2 entries, THEN THE SYSTEM SHALL disable Draw as in every mode.
5. WHEN `preview(names)` is called, THE SYSTEM SHALL show the waiting wheel with every entry and how many winners the next round will pick.

## Requirement 2: Fair picks

**User story:** As a host, I want every winner in the round to be picked as fairly as a single draw, so that the audience trusts all of them.

### Acceptance criteria

1. WHEN a round starts, THE SYSTEM SHALL choose each winner with `pickWinner` from `core/picker.js`, from the entries not yet picked in this round.
2. THE SYSTEM SHALL decide each winner before the spin that reveals it starts. *(Under Q1 Option A, all N are decided before the first spin.)*
3. THE SYSTEM SHALL never pick the same entry twice in one round (see E5 for duplicate names).
4. THE SYSTEM SHALL NOT let the spin, the removal animation or anything else decide a winner.
5. THE SYSTEM SHALL NOT require any change to `core/picker.js`.

## Requirement 3: The spins

**User story:** As an audience member, I want each pick to be a proper wheel spin with the crawl and ticks, so that every winner gets their moment.

### Acceptance criteria

1. WHEN each pick starts, THE SYSTEM SHALL spin the wheel clockwise and slow it into a crawl that stops with that pick's winner under the pointer, the same way as Wheel mode. *(Length depends on Q5.)*
2. WHILE the wheel spins, THE SYSTEM SHALL tick and knock the flapper on each peg.
3. WHEN a spin stops, THE SYSTEM SHALL highlight the winner's segment and show the winner. *(How depends on Q3.)*
4. WHEN a pick has been shown, THE SYSTEM SHALL take that winner's segment off the wheel with an animation, and SHALL spin the next pick on the remaining entries only.
5. THE SYSTEM SHALL show a round counter on the stage, for example "Winner 2 of 5".
6. THE SYSTEM SHALL animate with `transform` and `opacity` only, at a steady 60fps on a typical laptop driving a 1080p projector.
7. WHILE the OS asks for reduced motion, THE SYSTEM SHALL use the short version in E7.

## Requirement 4: After the round

**User story:** As a host, I want a clear record of everyone who won, so that I can hand out the prizes.

### Acceptance criteria

1. WHEN the last pick is shown, THE SYSTEM SHALL show all N winners of the round together. *(How depends on Q3.)*
2. THE SYSTEM SHALL add each winner to the winners list with its own draw number, in the order they were picked.
3. WHEN the round ends, THE SYSTEM SHALL update the name list. *(Depends on Q4.)*
4. WHEN the round ends, THE SYSTEM SHALL show the waiting wheel for the (possibly shorter) list.

## Requirement 5: Integration and display

**User story:** As a host, I want Multi-pick to behave like the other modes, so that switching modes is safe.

### Acceptance criteria

1. THE SYSTEM SHALL list Multi-pick in the mode switcher by adding one entry to `MODES` in `main.js`.
2. THE SYSTEM SHALL keep the other four modes working exactly as before, with a single winner per draw.
3. WHILE a round is running, THE SYSTEM SHALL lock the name box, the mode switcher, Draw and the N control.
4. WHEN the host switches modes, THE SYSTEM SHALL destroy the old mode with no leftover elements, styles, sounds or animations.
5. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars and on mobile screens down to 360px wide, including when the stage is resized or goes fullscreen during a round.
6. THE SYSTEM SHALL use only theme tokens from `src/styles/theme.css` for colors and fonts.
