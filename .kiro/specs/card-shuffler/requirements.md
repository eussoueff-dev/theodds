# Requirements: Card Shuffler Mode

## Introduction

This spec adds the third reveal mode, **Cards**. A deck of face-down cards is shuffled on stage, spread out, and then the winner's card is flipped to reveal the name.

Cards follows the mode interface in `structure.md`: `mount`, `play`, `destroy`, and the optional `preview`. It reuses the fair pick in `core/picker.js`, the shared winner screen, history, removal, fullscreen and the stadium night theme. `core/picker.js` does not change.

## Glossary

- **Deck**: the stack of face-down cards in the middle of the stage.
- **Card back**: the side the audience sees before the reveal. Every card back looks the same.
- **Card face**: the side with a name on it.
- **Shuffle**: the animation where cards are cut, mixed and restacked.
- **Spread**: the cards laid out face down so the audience can see each one.
- **Flip**: turning a card over to show its face.

## Assumptions (confirmed)

- **C1. The look:** the cards are DOM elements turned in 3D with CSS transforms (`rotateY` for the flip), animated by GSAP. Only `transform` and `opacity` change, so it stays at 60fps.
- **C2. Card design:**
  - The back is a stadium night pattern with a gold "The Odds" emblem in the middle, identical on every card.
  - The face shows the name in the display font, large, inside a gold border.
- **C3. Timing:** the reveal lasts about 9 seconds. That's about 3 s of shuffle, 1.5 s to spread, 2 s of build-up, and then the flip.
- **C4. New sounds:** `core/sound.js` gets two more generated sounds: a soft card "swish" for shuffling and spreading, and a sharper "snap" for the flip. This changes `core/sound.js` but not `core/picker.js`. The existing `tick` and `win` sounds don't change.
- **C5. The waiting deck:** before Draw, `preview(names)` shows a neat face-down deck with the number of entries under it, for example "42 cards".
- **C6. Duplicates:** a name listed twice can appear on more than one card, just as in the other modes.

## Decisions

- **Q1: every entry is included.** The spread always has one card per entry, however long the list. With many entries the cards get smaller.
- **Q2: Option A, automatic.** After the spread, the winner's card slides forward, glows and flips. The host does nothing during the draw.
- **Q3: Option A.** The other cards stay face down and fade away. Their names are never shown.
- **New: "Ask the dealer to shuffle."** The host can ask for extra shuffles (see Requirement 7). Confirmed reading: a **Shuffle** button on the stage, just above Draw, shuffles the waiting deck as many times as the host likes **before** Draw is pressed. It never picks anyone, and the winner is still chosen only when Draw is pressed.
---

## Requirement 1: Deck and waiting state

**User story:** As an audience member, I want to see a real-looking deck before the draw, so that I know a card reveal is coming.

### Acceptance criteria

1. WHEN Cards mode is mounted, THE SYSTEM SHALL show a face-down deck in the center of the stage.
2. WHEN `preview(names)` is called, THE SYSTEM SHALL show the number of entries under the deck, for example "42 cards".
3. IF there are fewer than 2 names, THEN THE SYSTEM SHALL show the deck with no count.
4. THE SYSTEM SHALL draw every card back the same way, so that no card can be told apart before it is flipped.
5. THE SYSTEM SHALL draw the deck and cards with theme tokens from `src/styles/theme.css` only.

## Requirement 2: Shuffle

**User story:** As an audience member, I want to watch the deck being shuffled, so that the result feels mixed and unpredictable.

### Acceptance criteria

1. WHEN the draw starts, THE SYSTEM SHALL shuffle the deck on stage for about 3 seconds using a GSAP timeline.
2. THE SYSTEM SHALL make the shuffle look like real card handling, with cuts and mixes that move cards between halves of the deck, not only a single spin.
3. WHILE the deck is shuffling, THE SYSTEM SHALL play a soft card sound in time with the card movements.
4. THE SYSTEM SHALL animate the shuffle with `transform` and `opacity` only, at a steady 60fps on a typical laptop driving a 1080p projector.

## Requirement 3: Spread

**User story:** As an audience member, I want the cards laid out face down, so that the tension builds before the reveal.

### Acceptance criteria

1. WHEN the shuffle ends, THE SYSTEM SHALL deal the cards face down into a spread with exactly one card per entry, laid out in rows that fill the stage.
2. THE SYSTEM SHALL size the cards so that all of them fit on screen at once, from 2 entries (two large cards) up to at least 500 entries (small cards).
3. THE SYSTEM SHALL place the winner's card at a random position in the spread, chosen with `Math.random()` (this only affects looks).
4. THE SYSTEM SHALL fit the spread on screen without overlapping the Draw or Shuffle buttons, at 1920x1080 and on mobile screens down to 360px wide.
5. WHILE the cards are dealt, THE SYSTEM SHALL play a card sound in time with the dealing, limited so that large decks don't turn into a buzz.
6. THE SYSTEM SHALL keep the deal at a steady 60fps for up to 300 entries, and SHALL still complete correctly (possibly less smoothly) for larger lists.

## Requirement 4: Reveal

**User story:** As an audience member, I want a dramatic moment before the winning card turns over, so that the reveal lands.

### Acceptance criteria

1. WHEN the spread is complete, THE SYSTEM SHALL build up to the reveal for about 2 seconds: the winner's card lifts out of the spread, moves to the center, grows and glows, while the other cards dim.
2. WHEN the winner's card flips, THE SYSTEM SHALL turn it over in 3D and show the winner's name on its face.
3. THE SYSTEM SHALL show the name on the card face in the display font, cut off with an ellipsis if it doesn't fit (the winner screen shows the full name).
4. WHEN the flip finishes, THE SYSTEM SHALL play the flip sound, hold briefly, and then resolve the `play` Promise so that the shared winner screen appears.
5. WHEN the winner's card is revealed, THE SYSTEM SHALL fade the other cards away face down, without ever showing their names.

## Requirement 5: Fairness

**User story:** As a host, I want Cards to be exactly as fair as the other modes, so that the audience can trust the result.

### Acceptance criteria

1. THE SYSTEM SHALL use the winner chosen by `core/picker.js` before the animation starts. The card animation SHALL only reveal that winner.
2. THE SYSTEM SHALL NOT let the shuffle, the spread order or any host action decide the winner.
3. THE SYSTEM SHALL keep card backs identical, and SHALL NOT put the winner's name in the page until the flip starts. Other cards never get a name at all. This way, the winner can't be spotted early by inspecting the page.
4. THE SYSTEM SHALL NOT let the Shuffle button (Requirement 7) choose, change or hint at the winner.
5. THE SYSTEM SHALL NOT require any change to `core/picker.js`.

## Requirement 6: Integration and display

**User story:** As a host, I want to switch to Cards and run draws exactly as I do with Crate and Wheel.

### Acceptance criteria

1. THE SYSTEM SHALL list Cards in the mode switcher by adding one entry to `MODES` in `main.js`.
2. WHEN the host switches between modes, THE SYSTEM SHALL destroy the old mode and mount the new one with no leftover elements, styles, listeners or animations.
3. WHEN the reveal ends, THE SYSTEM SHALL show the shared winner screen, add the winner to history and apply "remove winner" exactly as in the other modes.
4. WHILE the OS asks for reduced motion, THE SYSTEM SHALL skip the shuffle, show the spread straight away, and use a short fade instead of the 3D flip, for a total of about 3 seconds.
5. THE SYSTEM SHALL lay out correctly at 1920x1080 with no scrollbars and on mobile screens down to 360px wide, including when the stage is resized or goes fullscreen.

## Requirement 7: Ask the dealer to shuffle

**User story:** As a host, I want to ask the dealer for extra shuffles before the draw, so that the crowd can shout "shuffle!" and feel part of the show.

### Acceptance criteria

1. WHILE Cards mode is waiting (no draw running), THE SYSTEM SHALL show a **Shuffle** button on the stage, just above the Draw button.
2. WHEN the host presses Shuffle, THE SYSTEM SHALL play a shuffle of the waiting deck, about 2 seconds long, with the card sound.
3. THE SYSTEM SHALL allow Shuffle to be pressed any number of times. A press during a running shuffle SHALL be ignored.
4. WHEN the host presses Draw during a Shuffle, THE SYSTEM SHALL stop that shuffle and start the draw straight away.
5. WHILE a draw is running, THE SYSTEM SHALL hide or disable the Shuffle button.
6. THE SYSTEM SHALL NOT choose, store or change any winner when Shuffle is pressed. The winner is still chosen by `core/picker.js` only when Draw is pressed.
7. THE SYSTEM SHALL build the Shuffle button inside the Cards mode itself, so that other modes and the mode interface don't change. It SHALL be removed by `destroy()`.
8. WHILE the OS asks for reduced motion, THE SYSTEM SHALL make Shuffle a short, calm animation of about 0.5 seconds.