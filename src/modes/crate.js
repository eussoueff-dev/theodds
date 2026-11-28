// Crate mode: a CS:GO-style case opening.
//
// A long strip of name tiles races past a gold center marker, slows down
// smoothly and stops with the winner's tile under the marker.
//
// FAIRNESS: this mode never chooses anyone. It receives the winner that
// core/picker.js has already chosen and builds the strip so that tile
// WINNER_SLOT holds that name. Math.random() is only used for looks:
// filler names, rarity colors and where inside the tile the marker lands.
//
// SEVERAL WINNERS: with N winners there are N strips, one above the other.
// They race together and stop one after another from top to bottom, each
// with its own (already chosen) winner under the marker.
//
// Mode interface (see structure.md):
//   mount(container)
//   preview(names, { winners })    optional: N rows of mystery tiles
//   play(names, winner, options) -> Promise, one winner
//   maxWinners()                   optional: the most winners at once
//   playRound(names, winners, options) -> Promise, all winners in one race
//   destroy()

import { gsap } from 'gsap';
import { MAX_ROUND } from '../core/round.js';

// ---------- Settings ----------

export const TILE_COUNT = 70;
export const WINNER_SLOT = 62; // leaves 8 tiles after the winner so the strip never runs out

const SPIN_SECONDS = 7;
const SPIN_SECONDS_REDUCED = 2.5;
// With several strips, each one stops this much later than the one above it.
const STOP_GAP_SECONDS = 0.4;
const STOP_GAP_SECONDS_REDUCED = 0.15;
const HOLD_SECONDS = 0.6; // pause on the winner tile before the winner screen

// The marker lands somewhere in the middle 76% of the winner tile,
// never in the outer 12% on either side (so it is clearly inside the tile).
const OFFSET_MIN = 0.12;
const OFFSET_RANGE = 0.76;

// Cosmetic rarity tiers, from common to rare. Weights add up to 100.
// Rarity has no effect on who wins.
export const RARITIES = [
  { id: 'blue', weight: 50 },
  { id: 'purple', weight: 28 },
  { id: 'pink', weight: 13 },
  { id: 'red', weight: 6 },
  { id: 'gold', weight: 3 },
];

// ---------- Pure helpers (no DOM, unit tested in crate.test.js) ----------

// Pick a rarity tier using the weights above.
export function randomRarity(random = Math.random) {
  let roll = random() * 100;
  for (const rarity of RARITIES) {
    roll -= rarity.weight;
    if (roll < 0) return rarity.id;
  }
  return RARITIES[0].id;
}

// Build the list of tiles for one spin: TILE_COUNT tiles of { name, rarity }.
// The winner goes in WINNER_SLOT. Every other tile gets a random name from the list.
// - The tiles right next to the winner always show a different name (when the list
//   has one), so the audience can't tell who won until the strip stops.
// - No two tiles side by side show the same name (when the list allows it).
//
// How: put the winner in its slot first, then fill outward in both directions.
// Each new tile avoids the name of the tile it sits next to. Because the first
// tiles placed are the winner's neighbors, they automatically avoid the winner.
export function buildStrip(names, winner, random = Math.random) {
  // A random name from the list that isn't `avoid`. If every name is `avoid`
  // (everyone has the same name), any name will do.
  const pickAvoiding = (avoid) => {
    const choices = names.filter((name) => name !== avoid);
    const from = choices.length > 0 ? choices : names;
    return from[Math.floor(random() * from.length)];
  };

  const strip = new Array(TILE_COUNT);
  strip[WINNER_SLOT] = winner;
  for (let i = WINNER_SLOT - 1; i >= 0; i--) strip[i] = pickAvoiding(strip[i + 1]); // going left
  for (let i = WINNER_SLOT + 1; i < TILE_COUNT; i++) strip[i] = pickAvoiding(strip[i - 1]); // going right

  return strip.map((name) => ({ name, rarity: randomRarity(random) }));
}

// A random spot inside the winner tile, as a fraction of the tile width (0.12 to 0.88).
export function randomOffset(random = Math.random) {
  return OFFSET_MIN + random() * OFFSET_RANGE;
}

// The strip's final x position so that the marker (in the middle of the viewport)
// sits `offset` of the way across the winner tile.
// geometry = { tileWidth, gap, viewportWidth } in pixels.
export function stopX(geometry, offset) {
  const { tileWidth, gap, viewportWidth } = geometry;
  const tileStart = WINNER_SLOT * (tileWidth + gap);
  return -(tileStart + offset * tileWidth - viewportWidth / 2);
}

// Which tile is under the marker when the strip is at position x.
// Used to play one tick each time a new tile reaches the marker.
export function tileIndexAt(x, geometry) {
  const { tileWidth, gap, viewportWidth } = geometry;
  return Math.floor((viewportWidth / 2 - x) / (tileWidth + gap));
}

// How long strip j (0 = top) races, in seconds. The strips start together
// and stop one after another, top to bottom.
export function stripDuration(j, reducedMotion = false) {
  return reducedMotion
    ? SPIN_SECONDS_REDUCED + j * STOP_GAP_SECONDS_REDUCED
    : SPIN_SECONDS + j * STOP_GAP_SECONDS;
}

// Tile height (px) when `rows` strips share `height` pixels of stage.
// Each row is the tile plus 6% padding above and below, with a 6% gap
// between rows, all inside 92% of the height. Never taller than 140px (so
// two or three strips don't get huge) and never below 24px.
export function rowTileHeight(height, rows) {
  if (rows < 1 || height <= 0) return 0;
  const fit = (height * 0.92) / (rows * 1.12 + (rows - 1) * 0.06);
  return Math.floor(Math.max(24, Math.min(140, fit)));
}

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'crate-mode-styles';

const CSS = `
.crate {
  --tile-w: clamp(124px, 12vw, 250px);
  --tile-h: calc(var(--tile-w) * 0.82);
  --tile-gap: clamp(6px, 0.6vw, 12px);
  position: relative;
  width: 100%;
}

/* The strips, one above the other (just one for a single winner). */
.crate__rows {
  display: grid;
  gap: calc(var(--tile-h) * 0.06);
}

/* Several strips: wide, short tiles sized from the stage height (JS sets
   --tile-h), with the name on one line, so up to 10 strips fit and the
   names stay as big as possible. */
.crate--multi {
  --tile-w: calc(var(--tile-h) * 2.3);
}
.crate--multi .crate__viewport {
  padding: calc(var(--tile-h) * 0.06) 0;
}
.crate--multi .crate__tile {
  padding: 0 0.4em 0.12em;
  font-size: calc(var(--tile-h) * 0.38);
}
.crate--multi .crate__name {
  display: block;
  max-width: 100%;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* The window the strip moves through. Edges fade into the night. */
.crate__viewport {
  position: relative;
  overflow: hidden;
  padding: clamp(10px, 1.4vw, 22px) 0;
  border-block: 1px solid var(--stand-edge);
  background: rgba(16, 24, 49, 0.55);
  -webkit-mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent);
  mask-image: linear-gradient(to right, transparent, #000 14%, #000 86%, transparent);
}

.crate__strip {
  display: flex;
  gap: var(--tile-gap);
  width: max-content;
  will-change: transform;
}

.crate__tile {
  position: relative;
  flex: 0 0 var(--tile-w);
  height: var(--tile-h);
  display: grid;
  place-items: center;
  padding: 0.5em 0.6em 0.9em;
  border: 2px solid var(--rarity);
  border-radius: var(--radius-small);
  /* Dark tile, lit from below by its rarity color. */
  background:
    linear-gradient(to top, color-mix(in srgb, var(--rarity) 38%, transparent), transparent 70%),
    var(--stand);
  font-family: var(--font-display);
  font-weight: 700;
  font-size: calc(var(--tile-w) * 0.14);
  line-height: 1.05;
  text-align: center;
  color: var(--chalk);
  overflow: hidden;
}

/* The rarity bar along the bottom edge. */
.crate__tile::after {
  content: '';
  position: absolute;
  inset: auto 0 0 0;
  height: 7%;
  background: var(--rarity);
}

/* Long names get up to two lines, then an ellipsis. */
.crate__name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.crate__tile--blue   { --rarity: var(--rarity-blue); }
.crate__tile--purple { --rarity: var(--rarity-purple); }
.crate__tile--pink   { --rarity: var(--rarity-pink); }
.crate__tile--red    { --rarity: var(--rarity-red); }
.crate__tile--gold   { --rarity: var(--rarity-gold); }

/* Before the first draw: blank mystery tiles. */
.crate__tile--idle {
  --rarity: var(--stand-edge);
  color: var(--haze);
}

/* A glow layer on the winner tile. Only its opacity is animated. */
.crate__tile-glow {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 3px var(--gold), 0 0 28px var(--gold-glow);
  opacity: 0;
  pointer-events: none;
}

/* The gold center marker: a thin glowing line with a notch at each end. */
.crate__marker {
  position: absolute;
  top: -14px;
  bottom: -14px;
  left: 50%;
  width: 4px;
  margin-left: -2px;
  z-index: 2;
  background: var(--gold);
  border-radius: 2px;
  box-shadow: 0 0 12px var(--gold-glow), 0 0 30px var(--gold-glow);
  pointer-events: none;
}

.crate__marker::before,
.crate__marker::after {
  content: '';
  position: absolute;
  left: 50%;
  margin-left: -11px;
  border: 11px solid transparent;
}

.crate__marker::before {
  top: 0;
  border-top-color: var(--gold);
}

.crate__marker::after {
  bottom: 0;
  border-bottom-color: var(--gold);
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

// ---------- DOM ----------

let root = null; // the .crate element
let rowsBox = null; // holds the strips
let strips = []; // the moving rows of tiles (one per winner)
let stopOffsets = []; // where in each winner tile the marker landed (null = not stopped yet)
let tweens = new Set(); // the running GSAP animations
let finishPlay = null; // resolves the current play() / playRound() Promise
let spinning = 0; // how many strips are still moving
let rowCount = 1; // how many strips are shown
let resizeObserver = null;

// One strip (row) of tiles. Names are set with textContent so they can't inject HTML.
function makeStrip() {
  const viewport = document.createElement('div');
  viewport.className = 'crate__viewport';
  const strip = document.createElement('div');
  strip.className = 'crate__strip';
  viewport.appendChild(strip);
  return viewport;
}

function renderTiles(strip, tiles, idle = false) {
  strip.replaceChildren(
    ...tiles.map(({ name, rarity }) => {
      const tile = document.createElement('div');
      tile.className = idle ? 'crate__tile crate__tile--idle' : `crate__tile crate__tile--${rarity}`;
      const label = document.createElement('span');
      label.className = 'crate__name';
      label.textContent = name;
      tile.appendChild(label);
      return tile;
    })
  );
}

const mysteryTiles = () => Array.from({ length: 12 }, () => ({ name: '?' }));

// Show `count` rows of mystery tiles (the waiting state).
function buildRows(count) {
  rowCount = count;
  rowsBox.replaceChildren(...Array.from({ length: count }, makeStrip));
  strips = [...rowsBox.querySelectorAll('.crate__strip')];
  strips.forEach((strip) => renderTiles(strip, mysteryTiles(), true));
  stopOffsets = strips.map(() => null);
  root.classList.toggle('crate--multi', count > 1);
  sizeRows();
}

// With several strips, size the tiles so every row fits on the stage.
// A single strip keeps the CSS sizes, exactly as before.
function sizeRows() {
  if (!root) return;
  if (rowCount < 2) {
    root.style.removeProperty('--tile-h');
    return;
  }
  const available = root.parentElement?.clientHeight || window.innerHeight * 0.6;
  root.style.setProperty('--tile-h', `${rowTileHeight(available, rowCount)}px`);
}

function measure() {
  const strip = strips[0];
  return {
    tileWidth: strip.firstElementChild.getBoundingClientRect().width,
    gap: parseFloat(getComputedStyle(strip).columnGap) || 0,
    viewportWidth: strip.parentElement.clientWidth,
  };
}

// When the stage changes size (fullscreen, window resize, phone rotation),
// the tile sizes change too. Move every stopped strip so the marker is still
// on the same spot of its winner tile. Moving strips re-measure at the end.
function keepWinnersUnderMarker() {
  sizeRows();
  if (!strips.length) return;
  const geometry = measure();
  strips.forEach((strip, j) => {
    if (stopOffsets[j] !== null && !tweens.has(strip)) gsap.set(strip, { x: stopX(geometry, stopOffsets[j]) });
  });
}

// ---------- The race ----------

// Race one strip per winner. Strip j stops after stripDuration(j), with
// winners[j] under the marker. `single` keeps the one-winner draw exactly as
// it always was (no extra sound when it lands).
function race(winnerNames, names, { sound, reducedMotion, single }) {
  if (rowCount !== winnerNames.length) buildRows(winnerNames.length);
  strips.forEach((strip, j) => {
    renderTiles(strip, buildStrip(names, winnerNames[j]));
    gsap.set(strip, { x: 0 });
  });

  const geometry = measure();
  const lastTiles = strips.map(() => tileIndexAt(0, geometry));
  stopOffsets = strips.map(() => null);
  spinning = strips.length;

  strips.forEach((strip, j) => {
    const offset = randomOffset();
    const tween = gsap.to(strip, {
      x: stopX(geometry, offset),
      duration: stripDuration(j, reducedMotion),
      ease: 'power4.out', // fast start, long smooth slowdown

      // One tick each time a new tile reaches the marker (on any strip;
      // the sound helper keeps the ticks from blurring into a buzz).
      onUpdate: () => {
        const tile = tileIndexAt(gsap.getProperty(strip, 'x'), geometry);
        if (tile !== lastTiles[j]) {
          lastTiles[j] = tile;
          if (sound) sound.play('tick');
        }
      },

      onComplete: () => {
        tweens.delete(tween);
        tweens.delete(strip);
        stopOffsets[j] = offset;
        spinning -= 1;
        keepWinnersUnderMarker(); // in case the stage was resized during the race
        if (!single && sound) sound.play('hit');
        lightUp(strip, reducedMotion, spinning === 0);
      },
    });
    tweens.add(tween);
    tweens.add(strip); // marks the strip as moving, for keepWinnersUnderMarker
  });
}

// A strip has stopped: dim its other tiles and light up its winner. After the
// last strip, hold for a moment, then finish.
function lightUp(strip, reducedMotion, isLast) {
  const tiles = [...strip.children];
  const winnerTile = tiles[WINNER_SLOT];
  const glow = document.createElement('div');
  glow.className = 'crate__tile-glow';
  winnerTile.appendChild(glow);

  const others = tiles.filter((tile) => tile !== winnerTile);
  const fade = reducedMotion ? 0.15 : 0.35;

  const timeline = gsap.timeline({
    onComplete: () => {
      tweens.delete(timeline);
      if (isLast) endPlay();
    },
  });
  timeline.to(others, { opacity: 0.3, duration: fade }, 0).to(glow, { opacity: 1, duration: fade }, 0);
  if (isLast) timeline.to({}, { duration: HOLD_SECONDS }); // a short pause so the moment lands
  tweens.add(timeline);
}

function endPlay() {
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
}

function stopAll() {
  for (const item of tweens) if (typeof item.kill === 'function') item.kill();
  tweens = new Set();
  spinning = 0;
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();

  root = document.createElement('div');
  root.className = 'crate';
  root.innerHTML = `
    <div class="crate__rows"></div>
    <div class="crate__marker" aria-hidden="true"></div>
  `;
  rowsBox = root.querySelector('.crate__rows');
  container.replaceChildren(root);

  // Mystery tiles until the first draw.
  buildRows(1);

  resizeObserver = new ResizeObserver(keepWinnersUnderMarker);
  resizeObserver.observe(root);
  resizeObserver.observe(container);
}

// Show one row per winner of the next draw. Rows are only rebuilt when the
// number changes, so after a single draw the stopped strip stays, as before.
export function preview(names, { winners = 1 } = {}) {
  if (!root || spinning > 0) return;
  const count = Math.max(1, Math.min(winners, MAX_ROUND));
  if (count !== rowCount) buildRows(count);
}

export function play(names, winner, { sound, reducedMotion = false } = {}) {
  return new Promise((resolve) => {
    stopAll();
    finishPlay = resolve;
    race([winner], names, { sound, reducedMotion, single: true });
  });
}

// The most strips one draw can race.
export function maxWinners() {
  return MAX_ROUND;
}

// Several winners in one race: one strip per winner, stopping top to bottom.
export function playRound(names, winners, { sound, reducedMotion = false } = {}) {
  return new Promise((resolve, reject) => {
    const missing = winners.find(({ name, index }) => names[index] !== name);
    if (missing) {
      reject(new Error(`The winner "${missing.name}" is not in the list.`));
      return;
    }
    stopAll();
    finishPlay = resolve;
    race(
      winners.map((w) => w.name),
      names,
      { sound, reducedMotion, single: false }
    );
  });
}

export function destroy() {
  stopAll();
  stopOffsets = [];
  resizeObserver?.disconnect();
  resizeObserver = null;
  // Never leave main.js waiting on a play() that can no longer finish.
  endPlay();
  root?.remove();
  root = null;
  rowsBox = null;
  strips = [];
  rowCount = 1;
  removeStyles();
}