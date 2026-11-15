// Cards mode: a deck of face-down cards is shuffled, spread out with one card
// per entry, and the winner's card lifts out and flips over.
//
// The Shuffle button ("ask the dealer to shuffle") only plays an animation of
// the waiting deck. It never calls the picker or touches the name list.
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

import { gsap } from 'gsap';
import { getSound } from '../core/sound.js';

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

// Where to split a stack of `count` cards for a riffle: near the middle,
// give or take one card. Cards below the split form the lower half.
export function riffleSplit(count, random = Math.random) {
  const nudge = Math.floor(random() * 3) - 1; // -1, 0 or 1
  return Math.min(count - 1, Math.max(1, Math.floor(count / 2) + nudge));
}

// The new order of a stack of `count` cards after one riffle shuffle.
// Cards are numbered from the bottom of the stack (0) to the top.
// The stack is split into two halves (at `split`); then cards drop from
// alternating halves, one or two at a time, like a real riffle.
// Returns the card numbers in their new order, bottom first.
export function riffleOrder(count, random = Math.random, split = riffleSplit(count, random)) {
  if (count < 2) return Array.from({ length: count }, (_, i) => i);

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

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'cards-mode-styles';

const CSS = `
/* The whole mode: the table on top, the count and Shuffle button below. */
.cards {
  align-self: stretch;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  min-height: 0;
}

/* Where the deck, the spread and the big card live. */
.cards__table {
  position: relative;
  min-height: 0;
  perspective: 1400px;
}

/* The waiting deck, centered. Its size comes from --deck-w (set by JS).
   Centered with margins, not transforms, so GSAP can own the transforms. */
.cards__deck {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--deck-w, 160px);
  height: calc(var(--deck-w, 160px) / ${CARD_ASPECT});
  margin-left: calc(var(--deck-w, 160px) / -2);
  margin-top: calc(var(--deck-w, 160px) / ${-2 * CARD_ASPECT});
}

/* A soft gold pool of light under the deck. Static. */
.cards__deck::before {
  content: '';
  position: absolute;
  inset: 20% -45% -12%;
  /* closest-side: the light fades out fully inside this box, with no hard edge. */
  background: radial-gradient(ellipse closest-side at 50% 60%, rgba(255, 197, 49, 0.2), transparent);
  pointer-events: none;
}

/* One card back. Every back is identical, so no card can be told apart.
   Navy with faint gold pinstripes, a thin gold frame and a gold ring emblem. */
.cards__card {
  position: absolute;
  inset: 0;
  border: 1px solid var(--stand-edge);
  border-radius: 6% / 4.3%;
  background:
    radial-gradient(circle closest-side, transparent 0 46%, var(--gold) 47% 53%, transparent 54%),
    radial-gradient(circle closest-side, var(--gold) 0 12%, transparent 13%),
    repeating-linear-gradient(45deg, rgba(255, 197, 49, 0.07) 0 2px, transparent 2px 9px),
    var(--stand);
  background-size: 52% 52%, 52% 52%, auto, auto;
  background-position: center, center, 0 0, 0 0;
  background-repeat: no-repeat, no-repeat, repeat, no-repeat;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.55);
  backface-visibility: hidden;
}

/* The thin gold frame inside the edge of each card back. */
.cards__card::before {
  content: '';
  position: absolute;
  inset: 7% 9%;
  border: 1.5px solid var(--gold);
  border-radius: 4% / 3%;
  opacity: 0.85;
}

/* Count and Shuffle button. */
.cards__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  min-height: 3rem;
}

.cards__count {
  min-width: 7ch;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: var(--step-2);
  color: var(--chalk);
  text-align: right;
}

.cards__count:empty {
  display: none;
}

/* "Ask the dealer to shuffle": a gold outline button, quieter than Draw. */
.cards__shuffle {
  padding: var(--space-2) var(--space-5);
  background: transparent;
  border: 2px solid var(--gold);
  border-radius: var(--radius-large);
  color: var(--gold);
  font-family: var(--font-display);
  font-weight: 900;
  font-size: var(--step-2);
  line-height: 1.1;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition: opacity 200ms ease-out;
}

.cards__shuffle:hover {
  background: rgba(255, 197, 49, 0.1);
}

.cards__shuffle:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .cards__shuffle {
    transition: none;
  }
}
`;

function addStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

function removeStyles() {
  document.getElementById(STYLE_ID)?.remove();
}

// ---------- State ----------

let root = null; // the .cards element
let table = null; // where the deck, spread and hero live
let deck = null; // the waiting stack
let countEl = null; // "42 cards"
let shuffleButton = null;
let resizeObserver = null;

let deckNames = []; // the list the deck stands for (empty = placeholder)
let shuffleTimeline = null; // the running shuffle, if any
let shuffling = false;
let playing = false; // true during a draw

// ---------- Waiting deck ----------

// How high card number i sits in a neat stack (bottom card is 0).
const STACK_STEP = 0.9;
const stackY = (i) => -i * STACK_STEP;

// A small natural-looking tilt for a card in the stack. The top card is
// straight. Math.random only affects looks.
const stackTilt = (i, count) => (i === count - 1 ? 0 : (Math.random() - 0.5) * 3);

// The deck's cards, bottom first. The page order is the stacking order:
// later cards are drawn on top.
const deckCards = () => [...deck.children];

// Rebuild the stack with the right number of cards.
function buildDeck(n) {
  const cards = [];
  const count = deckCount(n);
  for (let i = 0; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'cards__card';
    gsap.set(card, { x: 0, y: stackY(i), rotation: stackTilt(i, count) });
    cards.push(card);
  }
  deck.replaceChildren(...cards);
}

// Put every card straight back into a neat stack, at once.
function squareUpNow() {
  const cards = deckCards();
  cards.forEach((card, i) => gsap.set(card, { x: 0, y: stackY(i), rotation: stackTilt(i, cards.length) }));
}

// ---------- Shuffle ----------

// One riffle (about 1 s): split the stack into two halves that slide apart,
// then drop cards back into the middle from alternating halves, then square up.
// Each card goes on top of the pile as it lands, so the halves really interleave.
function addRiffle(timeline, sound) {
  const cards = deckCards();
  const count = cards.length;
  if (count < 2) return;

  const width = cards[0].offsetWidth;
  const split = riffleSplit(count);
  const order = riffleOrder(count, Math.random, split);
  const dropStagger = 0.5 / count;

  // Split: the lower half to the left, the upper half to the right.
  const start = timeline.duration();
  cards.forEach((card, i) => {
    const left = i < split;
    timeline.to(
      card,
      { x: (left ? -0.62 : 0.62) * width, rotation: left ? -7 : 7, duration: 0.25, ease: 'power2.out' },
      start
    );
  });
  timeline.call(() => sound?.play('card'), null, start);

  // Drop: in riffle order, each card slides into the middle onto the pile.
  const dropStart = start + 0.28;
  order.forEach((cardNumber, position) => {
    const card = cards[cardNumber];
    const at = dropStart + position * dropStagger;
    timeline.call(
      () => {
        deck.appendChild(card); // now on top of everything dropped so far
        if (position % 3 === 0) sound?.play('card');
      },
      null,
      at
    );
    timeline.to(
      card,
      { x: 0, y: stackY(position), rotation: stackTilt(position, count), duration: 0.14, ease: 'power1.in' },
      at
    );
  });

  // Square up: a quick tap of the deck to straighten it.
  const squareAt = dropStart + 0.5 + 0.14;
  timeline.to(cards, { y: (i) => stackY(order.indexOf(i)) - 3, duration: 0.07, ease: 'power1.out' }, squareAt);
  timeline.to(cards, { y: (i) => stackY(order.indexOf(i)), duration: 0.08, ease: 'power1.in' }, squareAt + 0.07);
}

// One cut (about 0.6 s): the top half lifts off to the side, drops behind
// the bottom half, and slides back in underneath it.
function addCut(timeline, sound) {
  const cards = deckCards();
  const count = cards.length;
  if (count < 2) return;

  const width = cards[0].offsetWidth;
  const cutAt = Math.max(1, Math.round(count * (0.4 + Math.random() * 0.2)));
  const top = cards.slice(cutAt);
  const bottom = cards.slice(0, cutAt);
  const newOrder = [...top, ...bottom]; // the top half ends up underneath

  const start = timeline.duration() + 0.05;
  timeline.call(() => sound?.play('card'), null, start);
  timeline.to(top, { x: 0.7 * width, y: '-=14', rotation: 4, duration: 0.22, ease: 'power2.out' }, start);

  // Behind the bottom half: move those cards to the start of the page order.
  timeline.call(() => deck.prepend(...top), null, start + 0.24);
  timeline.call(() => sound?.play('card'), null, start + 0.26);
  timeline.to(
    newOrder,
    {
      x: 0,
      y: (i) => stackY(i),
      rotation: (i) => stackTilt(i, count),
      duration: 0.28,
      ease: 'power2.inOut',
    },
    start + 0.26
  );
}

// Reduced motion: one gentle squeeze and settle (about 0.5 s), no reordering.
function addSettle(timeline, sound) {
  const cards = deckCards();
  timeline.call(() => sound?.play('card'), null, 0);
  timeline.to(cards, { y: 0, duration: 0.2, ease: 'power1.out' }, 0);
  timeline.to(cards, { y: (i) => stackY(i), duration: 0.3, ease: 'power1.inOut' }, 0.2);
}

const STEPS = { riffle: addRiffle, cut: addCut, settle: addSettle };

let currentRun = null; // the shuffle that is running now (a stopped one sees it changed)
let finishStep = null; // ends the step that is playing right now (used by stopShuffle)

// Play a shuffle made of steps, for example ['riffle', 'cut', 'riffle'].
// Each step is built when it starts, because it works on the order the
// previous step left behind. Resolves when the shuffle ends or is stopped.
async function runShuffle(steps, { sound, reducedMotion }) {
  stopShuffle();
  shuffling = true;
  const run = {}; // identifies this shuffle, so a stopped one can tell
  currentRun = run;

  for (const name of reducedMotion ? ['settle'] : steps) {
    if (currentRun !== run) return; // stopped
    await new Promise((resolve) => {
      finishStep = resolve;
      shuffleTimeline = gsap.timeline({ onComplete: resolve });
      STEPS[name](shuffleTimeline, sound);
      shuffleTimeline.to({}, { duration: 0.01 }); // never empty, so it always completes
    });
  }

  if (currentRun === run) {
    currentRun = null;
    shuffleTimeline = null;
    finishStep = null;
    shuffling = false;
  }
}

// Stop a running shuffle straight away and leave a neat stack.
function stopShuffle() {
  if (!shuffling) return;
  currentRun = null;
  shuffleTimeline?.kill();
  shuffleTimeline = null;
  finishStep?.(); // let the stopped shuffle finish its loop
  finishStep = null;
  shuffling = false;
  squareUpNow();
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// "Ask the dealer to shuffle." Only an animation: no winner is chosen or changed.
function onShuffleClick() {
  if (shuffling || playing) return; // presses during a shuffle or a draw are ignored
  runShuffle(['riffle', 'cut'], { sound: getSound(), reducedMotion: prefersReducedMotion() });
}

// Size the deck to the table: never taller than about half the table.
function resize(entries) {
  const { width, height } = entries[0].contentRect;
  if (width <= 0 || height <= 0) return;
  const deckWidth = Math.floor(Math.min(height * 0.6 * CARD_ASPECT, width * 0.3, 240));
  table.style.setProperty('--deck-w', `${deckWidth}px`);
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();

  root = document.createElement('div');
  root.className = 'cards';
  root.innerHTML = `
    <div class="cards__table">
      <div class="cards__deck" aria-hidden="true"></div>
    </div>
    <div class="cards__controls">
      <p class="cards__count" aria-live="polite"></p>
      <button class="cards__shuffle" type="button">Shuffle</button>
    </div>
  `;
  table = root.querySelector('.cards__table');
  deck = root.querySelector('.cards__deck');
  countEl = root.querySelector('.cards__count');
  shuffleButton = root.querySelector('.cards__shuffle');

  deckNames = [];
  buildDeck(0);
  container.replaceChildren(root);
  shuffleButton.addEventListener('click', onShuffleClick);

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(table);
}

// Show the waiting deck for this list. Never picks or stores a winner.
// main.js calls this again after the winner screen closes, which is also
// when the Shuffle button comes back.
export function preview(names) {
  stopShuffle();
  setPlaying(false);
  deckNames = names.length >= 2 ? [...names] : [];
  buildDeck(deckNames.length);
  countEl.textContent = cardsLabel(deckNames.length);
}

// The Shuffle button is locked from the start of a draw until the next
// preview() (after the winner screen closes).
function setPlaying(on) {
  playing = on;
  if (shuffleButton) shuffleButton.disabled = on;
}

// TEMPORARY (spec 3, Tasks 3–4): no reveal yet. Stops any shuffle, locks the
// Shuffle button and ends straight away, so the app keeps working.
// Task 5 replaces this with the real draw.
export function play() {
  stopShuffle();
  setPlaying(true);
  return Promise.resolve();
}

export function destroy() {
  stopShuffle();
  resizeObserver?.disconnect();
  resizeObserver = null;
  root?.remove();
  root = null;
  table = null;
  deck = null;
  countEl = null;
  shuffleButton = null;
  deckNames = [];
  removeStyles();
}
