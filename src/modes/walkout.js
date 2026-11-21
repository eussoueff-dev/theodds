// Walkout mode: like a star player walking out in a football game.
// The view rushes down a dark players' tunnel, the stadium lights flare,
// clues about the winner's name appear one at a time, then a gold rating
// card turns over and the winner's name lands on it.
//
// FAIRNESS: this mode never chooses anyone. It receives the winner that
// core/picker.js has already chosen. The clues are built from that name
// only. Each clue, and the name itself, is written into the page only when
// it appears. The card's rating and stats are the same for everyone.
// Math.random() is only used by the spark effect (looks only).
//
// Mode interface (see structure.md):
//   mount(container)
//   preview(names)                 optional: show the waiting tunnel for this list
//   play(names, winner, options) -> Promise, resolves when the reveal ends
//   destroy()

// ---------- Settings ----------

export const CARD_ASPECT = 2 / 3; // width : height of the rating card
export const CLUE_SECONDS = 1.2; // each clue's moment in the normal walkout
export const CALM_CLUE_SECONDS = 0.9; // the same with reduced motion
export const FLASH_LIMIT = 3; // never more flashes than this in any one second (WCAG 2.3.1)

// ---------- Pure helpers (no DOM, unit tested in walkout.test.js) ----------

// Split text into what a reader sees as single characters, so an accented
// letter or a letter with a vowel sign counts as one.
function characters(text) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  }
  return [...text];
}

// A letter or digit, in any script. Spaces, hyphens, dots and emoji are not.
const isLetter = (character) => /[\p{L}\p{N}]/u.test(character);

// Up to three clues about the winner's name, built from the name only:
//   1. "Starts with M"
//   2. "10 letters in 2 words" (or "7 letters", or "1 letter")
//   3. "Ends with Z"           (only for names with more than 3 letters,
//                               so the clues never spell out a whole name)
// Each clue is { lead, value, tail }: small text, big text, small text.
// A name with no letters at all gets no clues.
export function nameClues(name) {
  const text = String(name).normalize('NFC').trim();
  const letters = characters(text).filter(isLetter);
  if (letters.length === 0) return [];

  const words = text.split(/\s+/).filter((word) => characters(word).some(isLetter)).length;
  const count = letters.length;
  const clues = [
    { lead: 'Starts with', value: letters[0].toLocaleUpperCase(), tail: '' },
    {
      lead: '',
      value: String(count),
      tail: (count === 1 ? 'letter' : 'letters') + (words > 1 ? ` in ${words} words` : ''),
    },
  ];
  if (count > 3) clues.push({ lead: 'Ends with', value: letters[count - 1].toLocaleUpperCase(), tail: '' });
  return clues;
}

// The caption under the waiting tunnel.
export function squadLabel(n) {
  return n < 2 ? '' : `${n} players in the squad`;
}

// The biggest rating card (2:3) that fits in 92% of the height and 80% of
// the width of the scene. Whole pixels, rounded down.
export function cardSize(width, height) {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const cardHeight = Math.min(height * 0.92, (width * 0.8) / CARD_ASPECT);
  const cardWidth = Math.floor(cardHeight * CARD_ASPECT);
  return { width: cardWidth, height: Math.floor(cardWidth / CARD_ASPECT) };
}

// When each beat of the walkout starts and how long it lasts, in seconds.
// Each beat is { at, duration }. `clues` has one beat per clue.
// `flashes` lists the moments a bright flash starts (none with reduced motion).
//
// Normal (about 9.7 s with 3 clues):
//   rush 2.4, flare 0.6, clues 1.2 each, rise 0.5, turn 0.7, name 0.5, hold 1.4
// Reduced motion (about 5.2 s with 3 clues), no rush and no flashes:
//   light 0.4, clues 0.9 each, rise 0.4, turn 0.4, name 0.3, hold 1.0
export function walkoutPlan(clueCount, reducedMotion = false) {
  const lengths = reducedMotion
    ? { rush: 0.4, flare: 0, clue: CALM_CLUE_SECONDS, rise: 0.4, turn: 0.4, name: 0.3, hold: 1.0 }
    : { rush: 2.4, flare: 0.6, clue: CLUE_SECONDS, rise: 0.5, turn: 0.7, name: 0.5, hold: 1.4 };

  let time = 0;
  const next = (duration) => {
    const beat = { at: round(time), duration };
    time += duration;
    return beat;
  };

  const rush = next(lengths.rush);
  const flare = next(lengths.flare);
  const clues = Array.from({ length: clueCount }, () => next(lengths.clue));
  const rise = next(lengths.rise);
  const turn = next(lengths.turn);
  const name = next(lengths.name);
  const hold = next(lengths.hold);
  const flashes = reducedMotion ? [] : [flare.at, name.at];

  return { rush, flare, clues, rise, turn, name, hold, total: round(time), flashes };
}

// The most flashes that start inside any one-second window.
export function maxFlashesPerSecond(times) {
  const sorted = [...times].sort((a, b) => a - b);
  let most = 0;
  sorted.forEach((start, i) => {
    let count = 0;
    for (let j = i; j < sorted.length && sorted[j] < start + 1; j++) count++;
    most = Math.max(most, count);
  });
  return most;
}

// Round to milliseconds, so sums like 0.1 + 0.2 compare cleanly.
function round(seconds) {
  return Math.round(seconds * 1000) / 1000;
}
