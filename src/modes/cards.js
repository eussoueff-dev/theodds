// Cards mode: a deck of face-down cards is shuffled, spread out with one card
// per entry, and the winner's card lifts out and flips over.
//
// FAIRNESS: this mode never chooses anyone. It receives the winner that
// core/picker.js has already chosen. The spread cards are identical and
// nameless; the winner's name is only written into the page when the flip
// starts. Math.random() is only used for looks: the shuffle order, small
// tilts, and which slot the winning card lifts out of.
//
// Mode interface (see structure.md):
//   mount(container)
//   preview(names)                 optional: show the waiting deck for this list
//   play(names, winner, options) -> Promise, resolves when the reveal ends
//   destroy()

// ---------- Settings ----------

export const CARD_ASPECT = 5 / 7; // width : height, like a playing card
export const MAX_DECK_CARDS = 24; // the waiting stack never shows more than this
export const PLACEHOLDER_CARDS = 12; // stack size before there is a real list
export const DEAL_START_WINDOW = 1.2; // seconds: every card has started moving by then
const MAX_DEAL_STAGGER = 0.05; // seconds between cards, for small decks

// ---------- Pure helpers (no DOM, unit tested in cards.test.js) ----------

// Lay out n cards in a grid that fills an area of width x height pixels,
// with the biggest cards that fit. Tries every column count and keeps the best.
//
// For c columns and r = ceil(n / c) rows, with gap = gapRatio * cardWidth:
//   width:  c * w + (c - 1) * gap <= width    ->  w <= width / (c + (c - 1) * gapRatio)
//   height: r * h + (r - 1) * gap <= height   ->  w <= height / (r / aspect + (r - 1) * gapRatio)
// (h = w / aspect is the card height.)
export function gridLayout(n, width, height, options = {}) {
  const { aspect = CARD_ASPECT, gapRatio = 0.12, maxCardWidth = 220 } = options;
  if (n < 1 || width <= 0 || height <= 0) {
    return { cols: 0, rows: 0, cardWidth: 0, cardHeight: 0, gap: 0 };
  }

  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const byWidth = width / (cols + (cols - 1) * gapRatio);
    const byHeight = height / (rows / aspect + (rows - 1) * gapRatio);
    const cardWidth = Math.min(byWidth, byHeight, maxCardWidth);
    // ">=" so that on a tie (for example when the size cap is reached),
    // the layout with more columns and fewer rows wins.
    if (!best || cardWidth >= best.cardWidth) best = { cols, rows, cardWidth };
  }

  // Whole pixels, rounded down, so the grid never spills over the area.
  const cardWidth = Math.floor(best.cardWidth);
  return {
    cols: best.cols,
    rows: best.rows,
    cardWidth,
    cardHeight: cardWidth / aspect,
    gap: cardWidth * gapRatio,
  };
}

// Which grid slot the winning card lifts out of. Only for looks: every
// spread card is identical and nameless.
export function randomSlot(n, random = Math.random) {
  return Math.floor(random() * n);
}

// How many cards to show in the waiting stack.
export function deckCount(n) {
  return n < 2 ? PLACEHOLDER_CARDS : Math.min(n, MAX_DECK_CARDS);
}

// The text under the waiting deck.
export function cardsLabel(n) {
  return n < 2 ? '' : `${n} cards`;
}

// The new order of a stack of `count` cards after one riffle shuffle.
// Cards are numbered from the bottom of the stack (0) to the top.
// The stack is split near the middle into two halves; then cards drop from
// alternating halves, one or two at a time, like a real riffle.
// Returns the card numbers in their new order, bottom first.
export function riffleOrder(count, random = Math.random) {
  if (count < 2) return Array.from({ length: count }, (_, i) => i);

  // Split near the middle, give or take one card.
  const nudge = Math.floor(random() * 3) - 1; // -1, 0 or 1
  const split = Math.min(count - 1, Math.max(1, Math.floor(count / 2) + nudge));
  const halves = [
    Array.from({ length: split }, (_, i) => i),
    Array.from({ length: count - split }, (_, i) => split + i),
  ];

  const order = [];
  let side = random() < 0.5 ? 0 : 1;
  while (halves[0].length || halves[1].length) {
    if (halves[side].length === 0) side = 1 - side; // one half is empty: take the rest
    const chunk = random() < 0.7 ? 1 : 2; // mostly one card, sometimes two
    order.push(...halves[side].splice(0, chunk));
    side = 1 - side;
  }
  return order;
}

// When card i (of n) starts flying to its slot, in seconds.
// Small decks deal one card every 0.05 s; big decks speed up so that every
// card has started within DEAL_START_WINDOW.
export function dealDelay(i, n) {
  const stagger = n > 1 ? Math.min(MAX_DEAL_STAGGER, DEAL_START_WINDOW / (n - 1)) : 0;
  return i * stagger;
}
