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

/* The spread: one face-down card per entry, in a grid that fills the table.
   Column count and card size come from gridLayout() (set by JS). */
.cards__spread {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: repeat(var(--cols, 1), var(--card-w, 60px));
  grid-auto-rows: calc(var(--card-w, 60px) / ${CARD_ASPECT});
  gap: var(--gap, 6px);
  justify-content: center;
  align-content: center;
}

.cards__spread .cards__card {
  position: relative;
  inset: auto;
}

/* Spread cards (and the big card's back, so it matches the slot it came
   from) are kept cheap to draw, because there can be hundreds:
   no shadow and no pinstripes. */
.cards__card--plain {
  box-shadow: none;
  background:
    radial-gradient(circle closest-side, transparent 0 46%, var(--gold) 47% 53%, transparent 54%),
    radial-gradient(circle closest-side, var(--gold) 0 12%, transparent 13%),
    var(--stand);
  background-size: 52% 52%, 52% 52%, auto;
  background-position: center;
  background-repeat: no-repeat;
}

/* Normal spreads: each card flies on its own, on the graphics card
   (will-change) instead of being repainted every frame. */
.cards__spread:not(.cards__spread--big) .cards__card {
  will-change: transform;
}

/* Big spreads: the whole grid moves as one layer (see addBigDeal), which
   is far cheaper than hundreds of separate cards. */
.cards__spread--big {
  will-change: transform, opacity;
}

/* Big decks (over 100 entries) have small cards, where the emblem is too
   small to see. A plain navy back with a gold edge is far cheaper to draw
   hundreds of times. Every card still looks exactly the same. */
.cards__spread--big .cards__card {
  background: var(--stand);
  border-color: rgba(255, 197, 49, 0.7);
}

.cards__spread--big .cards__card::before {
  display: none;
}

/* The big card that lifts out of the spread and flips. Centered with
   margins, so GSAP owns its transform. Its size comes from --hero-w. */
.cards__hero {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 2;
  width: var(--hero-w, 260px);
  height: calc(var(--hero-w, 260px) / ${CARD_ASPECT});
  margin-left: calc(var(--hero-w, 260px) / -2);
  margin-top: calc(var(--hero-w, 260px) / ${-2 * CARD_ASPECT});
  transform-style: preserve-3d;
}

/* The glow around the big card. Only its opacity is animated. */
.cards__hero-glow {
  position: absolute;
  inset: 0;
  border-radius: 6% / 4.3%;
  box-shadow: 0 0 32px var(--gold-glow), 0 0 90px rgba(255, 197, 49, 0.3);
  opacity: 0;
  pointer-events: none;
}

/* The part that turns over. */
.cards__inner {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
}

/* The face, on the other side of the card. It stays empty until the flip starts. */
.cards__face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 12%;
  border: 3px solid var(--gold);
  border-radius: 6% / 4.3%;
  background:
    radial-gradient(ellipse at 50% 40%, rgba(255, 197, 49, 0.16), transparent 70%),
    var(--night);
  backface-visibility: hidden;
  transform: rotateY(180deg);
}

.cards__name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: calc(var(--hero-w, 260px) * 0.16);
  line-height: 1;
  text-align: center;
  color: var(--gold);
  text-shadow: 0 0 18px var(--gold-glow);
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

// Size everything to the table: the deck, the big card, and (during a draw)
// the spread grid. A resize or fullscreen just changes these numbers; the
// grid reflows and the big card stays centered.
function resize(entries) {
  const { width, height } = entries[0].contentRect;
  if (width <= 0 || height <= 0) return;
  // Narrow (phone) tables give the deck and the big card more of their width.
  const narrow = width < 600;
  const deckWidth = Math.floor(Math.min(height * 0.6 * CARD_ASPECT, width * (narrow ? 0.45 : 0.3), 240));
  const heroWidth = Math.floor(Math.min(height * 0.7 * CARD_ASPECT, width * (narrow ? 0.6 : 0.42), 340));
  table.style.setProperty('--deck-w', `${deckWidth}px`);
  table.style.setProperty('--hero-w', `${heroWidth}px`);
  if (spread) layoutSpread();
}

// Set the spread's grid from gridLayout(): the biggest cards that fit.
function layoutSpread() {
  const layout = gridLayout(spread.children.length, table.clientWidth, table.clientHeight);
  spread.style.setProperty('--cols', String(layout.cols));
  spread.style.setProperty('--card-w', `${layout.cardWidth}px`);
  spread.style.setProperty('--gap', `${layout.gap}px`);
}

// ---------- The draw ----------

// Invisible to the eye, but not "hidden" to the browser, so it still gets
// drawn ahead of time. Used for the spread and the big card before they appear.
// (0.01, not smaller: the browser skips drawing anything below 1/255.)
const HIDDEN_BUT_DRAWN = 0.01;

// Above this many entries the spread cards use the plain back (see CSS).
const BIG_DECK = 100;

// Wait for the next frame to be drawn.
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

let spread = null; // the grid of face-down cards (only during a draw)
let hero = null; // the big card (only during a draw)
let revealTimeline = null; // deal, lift, build-up, flip
let finishPlay = null; // resolves the current play() Promise
let playToken = null; // identifies the current draw; destroy() clears it

// Where an element sits on the table, from layout only (ignoring any
// transform it has right now). The deck, the spread and the hero all use
// the table as their box, so these numbers can be compared directly.
function layoutCenter(element) {
  return {
    x: element.offsetLeft + element.offsetWidth / 2,
    y: element.offsetTop + element.offsetHeight / 2,
    width: element.offsetWidth,
  };
}

// Lay out n identical, nameless, face-down cards in the grid.
function buildSpread(n) {
  spread = document.createElement('div');
  spread.className = n > BIG_DECK ? 'cards__spread cards__spread--big' : 'cards__spread';
  spread.setAttribute('aria-hidden', 'true');
  const cards = [];
  for (let i = 0; i < n; i++) {
    const card = document.createElement('div');
    card.className = 'cards__card cards__card--plain';
    cards.push(card);
  }
  spread.replaceChildren(...cards);
  table.appendChild(spread);
  layoutSpread();
  return cards;
}

// Build the big card. Its face is empty: the name is only added when the flip starts.
function buildHero() {
  hero = document.createElement('div');
  hero.className = 'cards__hero';
  hero.setAttribute('aria-hidden', 'true');
  hero.innerHTML = `
    <div class="cards__hero-glow"></div>
    <div class="cards__inner">
      <div class="cards__card cards__card--plain cards__back"></div>
      <div class="cards__face"><span class="cards__name"></span></div>
    </div>
  `;
  table.appendChild(hero);
  // Hidden until it lifts out of the spread. Kept at an invisible 0.001
  // opacity rather than fully hidden, so the browser draws it once now
  // (while the stage is still) instead of at the moment it appears.
  gsap.set(hero, { opacity: HIDDEN_BUT_DRAWN });
  return {
    glow: hero.querySelector('.cards__hero-glow'),
    inner: hero.querySelector('.cards__inner'),
    back: hero.querySelector('.cards__back'),
    face: hero.querySelector('.cards__face'),
    name: hero.querySelector('.cards__name'),
  };
}

// Deal: every card flies from the deck to its own grid slot. Each card is
// animated *from* the deck, so once it lands its transform is zero and the
// grid alone decides where it is.
function addDeal(timeline, cards, sound) {
  const n = cards.length;

  // At the moment the deal starts, stack every card on the deck. Positions
  // are measured then (not earlier), so a resize or fullscreen during the
  // shuffle can't make the cards fly from the wrong place.
  timeline.set(
    cards,
    {
      x: (i, card) => layoutCenter(deck).x - layoutCenter(card).x,
      y: (i, card) => layoutCenter(deck).y - layoutCenter(card).y,
      rotation: () => (Math.random() - 0.5) * 24, // a natural toss; looks only
      scale: (i, card) => deck.offsetWidth / (card.offsetWidth || 1),
    },
    0
  );
  timeline.set(spread, { opacity: 1 }, 0); // built nearly invisible at the start of the draw
  timeline.to(deck, { opacity: 0, duration: 0.25 }, 0);

  cards.forEach((card, i) => {
    timeline.to(
      card,
      {
        x: 0,
        y: 0,
        rotation: 0,
        scale: 1,
        duration: 0.35,
        ease: 'power2.out',
        onStart: () => sound?.play('card'), // rate-limited in core/sound.js
      },
      dealDelay(i, n)
    );
  });
}

// Deal for big decks (over BIG_DECK entries): moving hundreds of cards one
// by one stutters on ordinary laptops, so the whole spread bursts out of the
// deck as one layer instead, with a rattle of card sounds. Same length.
function addBigDeal(timeline, sound) {
  // Grow the grid out of the deck: scaling around the deck's center starts
  // the whole spread on top of the deck. Measured when the deal starts.
  const deckOrigin = () => `${layoutCenter(deck).x}px ${layoutCenter(deck).y}px`;

  timeline.to(deck, { opacity: 0, duration: 0.3 }, 0);
  timeline.fromTo(
    spread,
    { opacity: 0, scale: 0.12, transformOrigin: deckOrigin },
    { opacity: 1, scale: 1, duration: 1.45, ease: 'power3.out', immediateRender: false },
    0
  );
  for (let i = 0; i < 14; i++) timeline.call(() => sound?.play('card'), null, i * 0.08);
}

// Lift, build-up and flip: the winner's card grows out of a random slot to
// the center, floats and glows, shakes, then turns over to show the name.
function addReveal(timeline, cards, winner, sound) {
  const slotCard = cards[randomSlot(cards.length)]; // where it lifts from; looks only
  const parts = buildHero();

  // Lift (0.8 s): the slot empties and the big card appears over it, then grows.
  // The start position is measured when the lift begins (not now), so a
  // resize or fullscreen during the shuffle or deal can't put it in the wrong place.
  const lift = timeline.duration() + 0.4; // after a short pause
  timeline.set(slotCard, { opacity: 0 }, lift);
  timeline.set(hero, { opacity: 1 }, lift);
  timeline.fromTo(
    hero,
    {
      x: () => layoutCenter(slotCard).x - layoutCenter(hero).x,
      y: () => layoutCenter(slotCard).y - layoutCenter(hero).y,
      scale: () => slotCard.offsetWidth / hero.offsetWidth,
    },
    { x: 0, y: 0, scale: 1, duration: 0.8, ease: 'power3.inOut', immediateRender: false },
    lift
  );
  timeline.to(spread, { opacity: 0.35, duration: 0.8 }, lift);
  timeline.call(() => sound?.play('card'), null, lift);

  // Build-up (1.9 s): two slow breaths of float and glow, then a short shake.
  const build = lift + 0.8;
  timeline.to(hero, { scale: 1.04, duration: 0.4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, build);
  timeline.to(parts.glow, { opacity: 1, duration: 0.4, ease: 'sine.inOut', yoyo: true, repeat: 3 }, build);
  timeline.to(hero, { rotation: 2.5, duration: 0.05, ease: 'none', yoyo: true, repeat: 5 }, build + 1.6);
  timeline.set(hero, { rotation: 0 }, build + 1.9);

  // Flip (0.8 s). The name goes into the page only now.
  const flip = build + 1.9;
  timeline.call(() => (parts.name.textContent = winner), null, flip);
  timeline.to(parts.glow, { opacity: 1, duration: 0.3 }, flip);
  timeline.to(parts.inner, { rotationY: 180, duration: 0.8, ease: 'power2.inOut' }, flip);
  timeline.to(spread, { opacity: 0, duration: 0.6 }, flip); // the other cards fade away face down
  timeline.call(() => sound?.play('flip'), null, flip + 0.8);

  // Hold (0.6 s) before the winner screen.
  timeline.to({}, { duration: 0.6 }, flip + 0.8);
}

// Reduced motion (about 3 s): no shuffle and no 3D turn. The spread fades
// in, the big card fades in at the center, then its back fades into its face.
function addCalmReveal(timeline, cards, winner, sound) {
  const parts = buildHero();
  gsap.set(parts.face, { rotationY: 0, opacity: 0 }); // shown by fading, not turning

  timeline.to(deck, { opacity: 0, duration: 0.3 }, 0);
  timeline.fromTo(spread, { opacity: HIDDEN_BUT_DRAWN }, { opacity: 1, duration: 0.3 }, 0);
  timeline.call(() => sound?.play('card'), null, 0);
  timeline.fromTo(hero, { opacity: HIDDEN_BUT_DRAWN }, { opacity: 1, duration: 0.3 }, 0.4);
  timeline.to(spread, { opacity: 0.35, duration: 0.3 }, 0.4);
  timeline.to(parts.glow, { opacity: 1, duration: 0.3 }, 0.4);

  const reveal = 0.4 + 0.3 + 1.0;
  timeline.call(() => (parts.name.textContent = winner), null, reveal);
  timeline.to(parts.face, { opacity: 1, duration: 0.4 }, reveal);
  timeline.to(parts.back, { opacity: 0, duration: 0.4 }, reveal);
  timeline.to(spread, { opacity: 0, duration: 0.4 }, reveal);
  timeline.call(() => sound?.play('flip'), null, reveal + 0.4);
  timeline.to({}, { duration: 0.6 }, reveal + 0.4);
}

// Remove anything left from the last draw and show the deck again.
function clearDraw() {
  revealTimeline?.kill();
  revealTimeline = null;
  spread?.remove();
  spread = null;
  hero?.remove();
  hero = null;
  if (deck) gsap.set(deck, { opacity: 1 });
}

function endPlay() {
  revealTimeline = null;
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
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
  if (!root) return; // not mounted (for example just destroyed): nothing to show
  stopShuffle();
  clearDraw();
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

// The draw: shuffle, deal one card per entry, lift the winner's card out,
// build up, and flip it to show the (already chosen) winner.
export function play(names, winner, { sound, reducedMotion = false } = {}) {
  if (!names.includes(winner)) {
    return Promise.reject(new Error(`The winner "${winner}" is not in the deck.`));
  }

  // A Shuffle press in progress gives way to the draw straight away.
  stopShuffle();
  clearDraw();
  setPlaying(true);
  const token = {};
  playToken = token;

  return new Promise((resolve) => {
    finishPlay = resolve;

    // Build the spread now, hidden, while the stage is still. With hundreds
    // of cards this takes a moment, and doing it here keeps it from causing
    // a hitch in the middle of the animation. The reveal is prepared paused.
    const cards = buildSpread(names.length);
    gsap.set(spread, { opacity: HIDDEN_BUT_DRAWN });
    revealTimeline = gsap.timeline({ paused: true, onComplete: endPlay });
    if (reducedMotion) {
      addCalmReveal(revealTimeline, cards, winner, sound);
    } else {
      if (names.length > BIG_DECK) addBigDeal(revealTimeline, sound);
      else addDeal(revealTimeline, cards, sound);
      addReveal(revealTimeline, cards, winner, sound);
    }

    (async () => {
      // Let the browser finish drawing the new spread before anything moves.
      await nextFrame();
      await nextFrame();
      if (playToken !== token) return;

      // 1. Shuffle on stage (skipped with reduced motion).
      if (!reducedMotion) await runShuffle(['riffle', 'cut', 'riffle'], { sound, reducedMotion });
      if (playToken !== token) return; // destroyed or replaced meanwhile

      // 2–5. Deal, lift, build-up, flip, hold.
      revealTimeline.play();
    })();
  });
}

export function destroy() {
  playToken = null;
  stopShuffle();
  clearDraw();
  // Never leave main.js waiting on a play() that can no longer finish.
  endPlay();
  playing = false;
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
