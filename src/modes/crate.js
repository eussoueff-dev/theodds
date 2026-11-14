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
// Mode interface (see structure.md):
//   mount(container)
//   play(names, winner, options) -> Promise, resolves when the reveal ends
//   destroy()

import { gsap } from 'gsap';

// ---------- Settings ----------

export const TILE_COUNT = 70;
export const WINNER_SLOT = 62; // leaves 8 tiles after the winner so the strip never runs out

const SPIN_SECONDS = 7;
const SPIN_SECONDS_REDUCED = 2.5;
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
let strip = null; // the moving row of tiles
let tween = null; // the running GSAP animation
let finishPlay = null; // resolves the current play() Promise
let spinning = false; // true while the strip is moving
let stopOffset = null; // where in the winner tile the marker landed (null before the first draw)
let resizeObserver = null;

// When the stage changes size (fullscreen, window resize, phone rotation),
// the tile sizes change too. Move the stopped strip so the marker is still on
// the same spot of the winner tile. While spinning, the next draw re-measures anyway.
function keepWinnerUnderMarker() {
  if (spinning || stopOffset === null || !strip) return;
  gsap.set(strip, { x: stopX(measure(), stopOffset) });
}

// Fill the strip with tiles. Names are set with textContent so they can't inject HTML.
function renderTiles(tiles, idle = false) {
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

function measure() {
  const firstTile = strip.firstElementChild;
  return {
    tileWidth: firstTile.getBoundingClientRect().width,
    gap: parseFloat(getComputedStyle(strip).columnGap) || 0,
    viewportWidth: strip.parentElement.clientWidth,
  };
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();

  root = document.createElement('div');
  root.className = 'crate';
  root.innerHTML = `
    <div class="crate__viewport">
      <div class="crate__strip"></div>
    </div>
    <div class="crate__marker" aria-hidden="true"></div>
  `;
  strip = root.querySelector('.crate__strip');

  // Mystery tiles until the first draw.
  renderTiles(Array.from({ length: 12 }, () => ({ name: '?' })), true);
  stopOffset = null;

  container.replaceChildren(root);

  resizeObserver = new ResizeObserver(keepWinnerUnderMarker);
  resizeObserver.observe(root);
}

export function play(names, winner, { sound, reducedMotion = false } = {}) {
  return new Promise((resolve) => {
    finishPlay = resolve;

    // Build a fresh strip with the decided winner in WINNER_SLOT, and start at the left.
    renderTiles(buildStrip(names, winner));
    gsap.set(strip, { x: 0 });

    const geometry = measure();
    stopOffset = randomOffset();
    const finalX = stopX(geometry, stopOffset);
    let lastTile = tileIndexAt(0, geometry);

    spinning = true;
    tween = gsap.to(strip, {
      x: finalX,
      duration: reducedMotion ? SPIN_SECONDS_REDUCED : SPIN_SECONDS,
      ease: 'power4.out', // fast start, long smooth slowdown

      // One tick each time a new tile reaches the marker.
      onUpdate: () => {
        const tile = tileIndexAt(gsap.getProperty(strip, 'x'), geometry);
        if (tile !== lastTile) {
          lastTile = tile;
          if (sound) sound.play('tick');
        }
      },

      onComplete: () => {
        spinning = false;
        keepWinnerUnderMarker(); // in case the stage was resized during the spin
        highlightWinner(reducedMotion);
      },
    });
  });
}

// After the stop: dim the other tiles, light up the winner, hold, then finish.
function highlightWinner(reducedMotion) {
  const tiles = [...strip.children];
  const winnerTile = tiles[WINNER_SLOT];
  const glow = document.createElement('div');
  glow.className = 'crate__tile-glow';
  winnerTile.appendChild(glow);

  const others = tiles.filter((tile) => tile !== winnerTile);
  const fade = reducedMotion ? 0.15 : 0.35;

  tween = gsap
    .timeline({ onComplete: endPlay })
    .to(others, { opacity: 0.3, duration: fade }, 0)
    .to(glow, { opacity: 1, duration: fade }, 0)
    .to({}, { duration: HOLD_SECONDS }); // a short pause so the moment lands
}

function endPlay() {
  tween = null;
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
}

export function destroy() {
  if (tween) tween.kill();
  spinning = false;
  stopOffset = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  // Never leave main.js waiting on a play() that can no longer finish.
  endPlay();
  root?.remove();
  root = null;
  strip = null;
  removeStyles();
}
