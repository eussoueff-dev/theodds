// Multi-pick mode: one press of Draw runs a round. The wheel spins once per
// winner, a banner shows each winner, and that winner's segment comes off
// the wheel before the next spin.
//
// FAIRNESS: this mode never chooses anyone. main.js picks every winner of
// the round with core/round.js (which uses pickWinner) before the first
// spin, and passes them here in order. Each spin is planned to stop on the
// exact entry it was given. Math.random() only picks where inside that
// segment the pointer comes to rest.
//
// Mode interface (see structure.md):
//   mount(container), preview(names), destroy()
//   roundSize()                        how many winners the next draw should have
//   playRound(names, winners, options) -> Promise, reveals winners in order
//   play() is not used: main.js calls playRound for this mode.

import { gsap } from 'gsap';
import {
  paintWheelFace,
  paintWheelShade,
  segmentIndexAt,
  randomOffset,
  stopRotation,
  crawlDistance,
  crawlPower,
  crawlEase,
  normalizeAngle,
} from './wheel.js';
import { roundLimit } from '../core/round.js';

// ---------- Settings ----------

export const DEFAULT_WINNERS = 3;
const MIN_KICK_GAP_MS = 40; // the flapper is kicked at most this often

// ---------- Pure helpers (no DOM, unit tested in multipick.test.js) ----------

// The most winners a round can have with this many entries (1 to 10, and
// always at least 2 entries left for the last spin). At least 1, so the
// control always shows a number.
export function maxWinners(entryCount) {
  return Math.max(1, roundLimit(entryCount));
}

// Keep a chosen number of winners inside the limits.
export function clampWinners(n, entryCount) {
  const whole = Math.floor(Number(n)) || 1;
  return Math.min(Math.max(1, whole), maxWinners(entryCount));
}

// "1 winner", "3 winners".
export function winnersLabel(n) {
  return n === 1 ? '1 winner' : `${n} winners`;
}

// How spin number pickIndex (0 = first) of a round is played.
// The first spin is the long dramatic one; later spins are shorter.
//   seconds:    length of the spin
//   minTurns:   full turns at least
//   crawlShare: the part of the spin that is the slow crawl at the end
export function spinPlan(pickIndex, reducedMotion = false) {
  if (reducedMotion) return { seconds: 3, minTurns: 2, crawlShare: null };
  if (pickIndex === 0) return { seconds: 9, minTurns: 5, crawlShare: 2 / 9 };
  return { seconds: 5, minTurns: 3, crawlShare: 1.2 / 5 };
}

// The wheel's entries without the one at original position `index`.
// Entries are { name, index }, so a name listed twice is two separate entries.
export function removeEntry(entries, index) {
  return entries.filter((entry) => entry.index !== index);
}

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'multipick-mode-styles';

const CSS = `
/* The whole mode: counter on top, wheel in the middle, the winners control below. */
.multi {
  align-self: stretch;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: var(--space-2);
  width: 100%;
  height: 100%;
  min-height: 0;
}

/* "3 winners this round" / "Winner 2 of 5". Fixed height, so nothing jumps. */
.multi__counter {
  min-height: 1.2em;
  margin: 0;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: var(--step-2);
  line-height: 1.2;
  text-align: center;
  color: var(--gold);
  text-shadow: 0 0 18px var(--gold-glow);
}

.multi__area {
  position: relative;
  min-height: 0;
}

/* The wheel square. Positioned absolutely, so its own size can never push
   the area bigger (the area is measured to size the wheel). */
.multi__wheel {
  position: absolute;
  inset: 0;
  margin: auto;
}

/* A soft gold halo behind the wheel. Static. */
.multi__glow {
  position: absolute;
  inset: -7%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 197, 49, 0.2) 52%, transparent 70%);
  pointer-events: none;
}

/* The part that spins. Only its transform changes. */
.multi__disc {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  will-change: transform;
}

.multi__face,
.multi__next,
.multi__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.multi__next,
.multi__shade {
  opacity: 0;
}

/* The fixed pointer at 12 o'clock, the same as Wheel's. */
.multi__pointer {
  position: absolute;
  top: -3%;
  left: 50%;
  z-index: 2;
  width: 9%;
  height: 12%;
  transform: translateX(-50%);
  filter: drop-shadow(0 0 6px var(--gold-glow)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.6));
  pointer-events: none;
}

.multi__flapper {
  width: 100%;
  height: 100%;
  background: var(--gold);
  clip-path: polygon(0 0, 100% 0, 100% 22%, 50% 100%, 0 22%);
  transform-origin: 50% 8%;
}

.multi__pointer::after {
  content: '';
  position: absolute;
  top: 3%;
  left: 50%;
  width: 28%;
  aspect-ratio: 1;
  transform: translateX(-50%);
  border-radius: 50%;
  background: var(--night);
  border: 2px solid var(--gold);
}

/* The banner after each spin, over the lower part of the wheel.
   Only its opacity and transform are animated. */
.multi__banner {
  position: absolute;
  left: 5%;
  right: 5%;
  bottom: 9%;
  z-index: 3;
  display: grid;
  justify-items: center;
  gap: 0.1em;
  padding: 0.35em 0.6em 0.45em;
  border: 2px solid var(--gold);
  border-radius: var(--radius-large);
  background: rgba(6, 9, 20, 0.92);
  box-shadow: 0 0 30px var(--gold-glow);
  font-family: var(--font-display);
  font-size: max(16px, calc(var(--wheel, 600px) * 0.038));
  text-align: center;
  opacity: 0;
  pointer-events: none;
}

.multi__banner-label {
  font-weight: 700;
  color: var(--chalk);
}

.multi__banner-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 900;
  font-size: 2.3em;
  line-height: 1.05;
  color: var(--gold);
  text-shadow: 0 0 18px var(--gold-glow);
}

/* The number of winners: [-] 3 [+]. */
.multi__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  min-height: 3rem;
}

.multi__step {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  border: 2px solid var(--gold);
  border-radius: 50%;
  background: transparent;
  color: var(--gold);
  font-family: var(--font-display);
  font-weight: 900;
  font-size: var(--step-2);
  line-height: 1;
  cursor: pointer;
}

.multi__step:hover {
  background: rgba(255, 197, 49, 0.1);
}

.multi__step:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.multi__count {
  min-width: 2ch;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: var(--step-3);
  line-height: 1;
  text-align: center;
  color: var(--chalk);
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

let root = null;
let area = null;
let wheel = null;
let disc = null;
let faceCanvas = null; // the wheel as it is now
let nextCanvas = null; // the wheel without the last winner, faded in during a removal
let shadeCanvas = null; // the winner highlight
let flapper = null;
let banner = null;
let bannerLabel = null;
let bannerName = null;
let counterEl = null;
let countEl = null;
let minusButton = null;
let plusButton = null;
let resizeObserver = null;

let entries = []; // what is on the wheel now: [{ name, index }]
let nextEntries = null; // what nextCanvas shows during a removal
let entryCount = 0; // how many entries the last preview had (for the limits)
let chosenWinners = DEFAULT_WINNERS; // what the host picked with - and +
let winnersPerRound = DEFAULT_WINNERS; // what the next round will use: the choice, capped by the list
let wheelSize = 0;
let rotation = 0; // degrees, kept between spins
let shaded = null; // { n, k } of the highlight on screen, or null
let playing = false;
let lastKickAt = 0;

let roundToken = null; // identifies the running round; destroy() clears it
let finishRound = null; // resolves the current playRound() Promise
const pendingWaits = new Set(); // resolvers of animations being waited on
const runningAnimations = new Set(); // the round's spins and timelines, so destroy() can stop them

// ---------- Drawing ----------

const namesOf = (list) => (list.length >= 2 ? list.map((entry) => entry.name) : []);

function drawFace() {
  if (faceCanvas && wheelSize > 0) paintWheelFace(faceCanvas, wheelSize, namesOf(entries));
}

function drawNext() {
  if (nextCanvas && wheelSize > 0 && nextEntries) paintWheelFace(nextCanvas, wheelSize, namesOf(nextEntries));
}

function drawShade() {
  if (shadeCanvas && wheelSize > 0 && shaded) paintWheelShade(shadeCanvas, wheelSize, shaded.n, shaded.k);
}

function clearShade() {
  shaded = null;
  if (!shadeCanvas) return;
  gsap.killTweensOf(shadeCanvas);
  gsap.set(shadeCanvas, { opacity: 0 });
}

// Fit the wheel into its area as a square, and redraw everything at that size.
// Rotation is an angle, so a resize (even mid-spin) never moves where it stops.
function resize(resizeEntries) {
  const box = resizeEntries[0].contentRect;
  const size = Math.floor(Math.min(box.width, box.height) * 0.94);
  if (size <= 0 || size === wheelSize) return;
  wheelSize = size;
  wheel.style.width = `${size}px`;
  wheel.style.height = `${size}px`;
  wheel.style.setProperty('--wheel', `${size}px`);
  drawFace();
  drawNext();
  drawShade();
}

// ---------- The winners control ----------

function updateControls() {
  const max = maxWinners(entryCount);
  // A shorter list lowers the number; a longer one brings the host's choice back.
  winnersPerRound = clampWinners(chosenWinners, entryCount);
  countEl.textContent = String(winnersPerRound);
  countEl.setAttribute('aria-label', winnersLabel(winnersPerRound));
  minusButton.disabled = playing || winnersPerRound <= 1;
  plusButton.disabled = playing || winnersPerRound >= max;
  if (!playing) counterEl.textContent = `${winnersLabel(winnersPerRound)} this round`;
}

function change(by) {
  if (playing) return;
  chosenWinners = clampWinners(winnersPerRound + by, entryCount);
  updateControls();
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();

  root = document.createElement('div');
  root.className = 'multi';
  root.innerHTML = `
    <p class="multi__counter" aria-live="polite"></p>
    <div class="multi__area">
      <div class="multi__wheel">
        <div class="multi__glow" aria-hidden="true"></div>
        <div class="multi__disc" aria-hidden="true">
          <canvas class="multi__face"></canvas>
          <canvas class="multi__next"></canvas>
          <canvas class="multi__shade"></canvas>
        </div>
        <div class="multi__pointer" aria-hidden="true"><div class="multi__flapper"></div></div>
        <div class="multi__banner" aria-live="polite">
          <span class="multi__banner-label"></span>
          <span class="multi__banner-name"></span>
        </div>
      </div>
    </div>
    <div class="multi__controls">
      <button class="multi__step" type="button" aria-label="Fewer winners">&minus;</button>
      <span class="multi__count"></span>
      <button class="multi__step" type="button" aria-label="More winners">+</button>
    </div>
  `;
  area = root.querySelector('.multi__area');
  wheel = root.querySelector('.multi__wheel');
  disc = root.querySelector('.multi__disc');
  faceCanvas = root.querySelector('.multi__face');
  nextCanvas = root.querySelector('.multi__next');
  shadeCanvas = root.querySelector('.multi__shade');
  flapper = root.querySelector('.multi__flapper');
  banner = root.querySelector('.multi__banner');
  bannerLabel = root.querySelector('.multi__banner-label');
  bannerName = root.querySelector('.multi__banner-name');
  counterEl = root.querySelector('.multi__counter');
  countEl = root.querySelector('.multi__count');
  [minusButton, plusButton] = root.querySelectorAll('.multi__step');
  minusButton.addEventListener('click', () => change(-1));
  plusButton.addEventListener('click', () => change(+1));

  entries = [];
  nextEntries = null;
  entryCount = 0;
  wheelSize = 0;
  playing = false;
  gsap.set(disc, { rotation });
  container.replaceChildren(root);
  updateControls();

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(area);

  // Labels use the display font. Redraw once it has loaded.
  document.fonts.load('700 20px "Big Shoulders Display"').then(() => {
    drawFace();
    drawNext();
  });
}

// Show the waiting wheel for this list, and keep the number of winners
// inside the new limits. Never picks or stores a winner.
export function preview(names) {
  if (!root) return;
  playing = false;
  entries = names.map((name, index) => ({ name, index }));
  entryCount = names.length;
  nextEntries = null;
  gsap.killTweensOf([banner, nextCanvas, faceCanvas]);
  gsap.set(banner, { opacity: 0 });
  gsap.set(nextCanvas, { opacity: 0 });
  gsap.set(faceCanvas, { opacity: 1 });
  clearShade();
  if (names.length < 2) {
    rotation = 0; // the "?" placeholder sits upright
    gsap.set(disc, { rotation: 0 });
  }
  drawFace();
  updateControls();
}

export function roundSize() {
  return winnersPerRound;
}

// Not used for this mode (main.js calls playRound), but kept so the mode
// still has the full basic interface.
export function play() {
  return Promise.resolve();
}

// ---------- The round ----------

// Wait for an animation to finish. If the mode is destroyed meanwhile, the
// wait ends straight away, so the round loop can stop.
function waitFor(animation) {
  return new Promise((resolve) => {
    const done = () => {
      pendingWaits.delete(done);
      runningAnimations.delete(animation);
      resolve();
    };
    pendingWaits.add(done);
    runningAnimations.add(animation);
    animation.eventCallback('onComplete', done);
  });
}

// A peg hit the flapper: swing its tip sideways and let it spring back.
function kickFlapper(reducedMotion) {
  const now = performance.now();
  if (now - lastKickAt < MIN_KICK_GAP_MS) return;
  lastKickAt = now;
  gsap.fromTo(
    flapper,
    { rotation: reducedMotion ? -6 : -22 },
    {
      rotation: 0,
      duration: reducedMotion ? 0.2 : 0.35,
      ease: reducedMotion ? 'power1.out' : 'elastic.out(1, 0.35)',
      overwrite: true,
    }
  );
}

// One spin: stop with entry `winnerIndex` (original position) under the pointer.
// Returns the segment number it stopped on.
async function spin(pickIndex, winnerIndex, { sound, reducedMotion }) {
  const n = entries.length;
  const k = entries.findIndex((entry) => entry.index === winnerIndex);
  const plan = spinPlan(pickIndex, reducedMotion);
  const start = rotation;
  const final = stopRotation(start, k, n, randomOffset(), plan.minTurns);
  const ease = reducedMotion
    ? 'power2.out'
    : crawlEase(crawlPower(final - start, crawlDistance(n), plan.crawlShare));

  let lastSegment = segmentIndexAt(start, n);
  gsap.set(disc, { rotation: start });
  await waitFor(
    gsap.to(disc, {
      rotation: final,
      duration: plan.seconds,
      ease,
      onUpdate: () => {
        rotation = gsap.getProperty(disc, 'rotation');
        const current = segmentIndexAt(rotation, n);
        if (current !== lastSegment) {
          lastSegment = current;
          if (sound) sound.play('tick');
          kickFlapper(reducedMotion);
        }
      },
    })
  );
  rotation = normalizeAngle(final);
  if (disc) gsap.set(disc, { rotation });
  return k;
}

// Light up the winner's segment and show the banner, then hide the banner.
async function showPick(pickIndex, total, name, k, reducedMotion) {
  shaded = { n: entries.length, k };
  drawShade();
  bannerLabel.textContent = `Winner ${pickIndex + 1} of ${total}`;
  bannerName.textContent = name; // textContent, so a name can't inject HTML
  bannerName.title = name;

  const calm = reducedMotion;
  const tl = gsap.timeline();
  tl.fromTo(shadeCanvas, { opacity: 0 }, { opacity: 1, duration: calm ? 0.15 : 0.35 }, 0);
  if (calm) {
    tl.fromTo(banner, { opacity: 0 }, { opacity: 1, duration: 0.15 }, 0.1);
    tl.to(banner, { opacity: 0, duration: 0.15 }, 1.05);
  } else {
    tl.fromTo(banner, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)' }, 0.2);
    tl.to(banner, { opacity: 0, duration: 0.3 }, 2.0);
  }
  await waitFor(tl);
}

// Take the winner's segment off: the wheel without it fades in over the old one.
async function removePick(winnerIndex, reducedMotion) {
  nextEntries = removeEntry(entries, winnerIndex);
  drawNext();
  const fade = reducedMotion ? 0.3 : 0.6;
  const tl = gsap.timeline();
  tl.fromTo(nextCanvas, { opacity: 0 }, { opacity: 1, duration: fade }, 0);
  tl.to(faceCanvas, { opacity: 0, duration: fade }, 0);
  tl.to(shadeCanvas, { opacity: 0, duration: fade * 0.6 }, 0);
  await waitFor(tl);

  // The new wheel becomes the current one. Both canvases now show the same
  // picture, so switching them over can't be seen.
  entries = nextEntries;
  nextEntries = null;
  shaded = null;
  drawFace();
  if (faceCanvas) {
    gsap.set(faceCanvas, { opacity: 1 });
    gsap.set(nextCanvas, { opacity: 0 });
  }
}

// Reveal the (already chosen) winners in order: spin, banner, remove, repeat.
export function playRound(names, winners, { sound, reducedMotion = false } = {}) {
  for (const { name, index } of winners) {
    if (names[index] !== name) {
      return Promise.reject(new Error(`The winner "${name}" is not on the wheel.`));
    }
  }
  if (!root) return Promise.resolve();

  const token = {};
  roundToken = token;
  playing = true;
  updateControls();

  // Start from the full list, exactly as the round was picked from.
  entries = names.map((name, index) => ({ name, index }));
  nextEntries = null;
  clearShade();
  drawFace();

  return new Promise((resolve) => {
    finishRound = resolve;
    (async () => {
      for (let i = 0; i < winners.length; i++) {
        if (roundToken !== token) return;
        counterEl.textContent = `Winner ${i + 1} of ${winners.length}`;

        const k = await spin(i, winners[i].index, { sound, reducedMotion });
        if (roundToken !== token) return;

        await showPick(i, winners.length, winners[i].name, k, reducedMotion);
        if (roundToken !== token) return;

        if (i < winners.length - 1) {
          await removePick(winners[i].index, reducedMotion);
          if (roundToken !== token) return;
        }
      }
      endRound();
    })();
  });
}

function endRound() {
  roundToken = null;
  const resolve = finishRound;
  finishRound = null;
  if (resolve) resolve();
}

export function destroy() {
  roundToken = null;
  for (const animation of runningAnimations) animation.kill();
  runningAnimations.clear();
  if (root) gsap.killTweensOf([disc, flapper, banner, faceCanvas, nextCanvas, shadeCanvas]);
  for (const done of [...pendingWaits]) done(); // let the round loop see it should stop
  endRound(); // never leave main.js waiting
  resizeObserver?.disconnect();
  resizeObserver = null;
  root?.remove();
  root = area = wheel = disc = faceCanvas = nextCanvas = shadeCanvas = null;
  flapper = banner = bannerLabel = bannerName = counterEl = countEl = minusButton = plusButton = null;
  entries = [];
  nextEntries = null;
  entryCount = 0;
  chosenWinners = DEFAULT_WINNERS;
  winnersPerRound = DEFAULT_WINNERS;
  wheelSize = 0;
  rotation = 0;
  shaded = null;
  playing = false;
  removeStyles();
}
