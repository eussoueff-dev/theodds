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

import { gsap } from 'gsap';
import confetti from 'canvas-confetti';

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

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'walkout-mode-styles';

// The card's shield shape: flat top with clipped corners, pointed bottom.
const SHIELD = 'polygon(9% 0, 91% 0, 100% 6%, 100% 83%, 50% 100%, 0 83%, 0 6%)';

const CSS = `
/* The whole mode: the scene on top, the caption below. */
.walk {
  align-self: stretch;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: var(--space-3);
  width: 100%;
  height: 100%;
  min-height: 0;
}

/* Everything the audience watches. The sizes below come from the scene
   size (set by JS): --sw x --sh is the scene, --p the camera distance,
   --depth the tunnel length, --card-w x --card-h the rating card. */
.walk__scene {
  position: relative;
  min-height: 0;
  overflow: hidden;
  border-radius: var(--radius-large);
  background: var(--night);
  perspective: var(--p, 700px);
  perspective-origin: 50% 50%;
}

/* ----- The tunnel: four walls and the bright opening at the far end ----- */

/* A point in the middle of the scene that the walls hang from. It moves
   toward the viewer during the rush (GSAP sets its z). */
.walk__tunnel {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  transform-style: preserve-3d;
  will-change: transform;
}

.walk__wall,
.walk__mouth {
  position: absolute;
  backface-visibility: visible;
}

/* Side walls: --depth long, scene high, turned 90 degrees to run away from
   the viewer. Dark concrete, a lamp every --lamp pixels, and the light from
   the stadium spilling in at the far end. */
.walk__wall--left,
.walk__wall--right {
  top: calc(var(--th) / -2);
  width: var(--depth);
  height: var(--th);
  transform-origin: 0 50%;
  transform: rotateY(90deg);
  background:
    linear-gradient(to bottom, color-mix(in srgb, var(--night) 70%, transparent), transparent 22%, transparent 70%, color-mix(in srgb, var(--night) 85%, transparent)),
    repeating-linear-gradient(to right, transparent 0 calc(var(--lamp) - 34px), var(--floodlight) calc(var(--lamp) - 34px) calc(var(--lamp) - 30px), color-mix(in srgb, var(--gold-bright) 55%, transparent) calc(var(--lamp) - 30px) calc(var(--lamp) - 18px), var(--floodlight) calc(var(--lamp) - 18px) calc(var(--lamp) - 14px), transparent calc(var(--lamp) - 14px) var(--lamp)),
    linear-gradient(to right, transparent 55%, color-mix(in srgb, var(--gold-bright) 30%, transparent)),
    linear-gradient(to bottom, var(--stand), var(--night));
}
.walk__wall--left {
  left: calc(var(--tw) / -2);
}
.walk__wall--right {
  left: calc(var(--tw) / 2);
}

/* Ceiling and floor: scene wide, --depth long, tipped 90 degrees. */
.walk__wall--top,
.walk__wall--bottom {
  left: calc(var(--tw) / -2);
  width: var(--tw);
  height: var(--depth);
  transform-origin: 50% 0;
  transform: rotateX(-90deg);
}
.walk__wall--top {
  top: calc(var(--th) / -2);
  /* A strip of lamps down the middle of the ceiling. */
  background:
    linear-gradient(to right, var(--night), transparent 25%, transparent 75%, var(--night)),
    repeating-linear-gradient(to bottom, transparent 0 calc(var(--lamp) - 60px), var(--gold-bright) calc(var(--lamp) - 60px) var(--lamp)) 50% 0 / 6% 100% no-repeat,
    linear-gradient(to bottom, transparent 55%, color-mix(in srgb, var(--gold-bright) 25%, transparent)),
    var(--stand);
}
.walk__wall--bottom {
  top: calc(var(--th) / 2);
  /* A dark floor with a faint shine from each lamp. */
  background:
    repeating-linear-gradient(to bottom, transparent 0 calc(var(--lamp) - 90px), var(--floodlight) calc(var(--lamp) - 90px) var(--lamp)) 50% 0 / 40% 100% no-repeat,
    linear-gradient(to bottom, transparent 50%, color-mix(in srgb, var(--gold) 30%, transparent)),
    var(--night);
}

/* The way out, at the far end: the stadium floodlights. */
.walk__mouth {
  left: calc(var(--tw) / -2);
  top: calc(var(--th) / -2);
  width: var(--tw);
  height: var(--th);
  transform: translateZ(calc(var(--depth) * -1));
  background:
    radial-gradient(ellipse 60% 55% at 50% 45%, var(--chalk), var(--gold-bright) 35%, var(--gold) 65%, color-mix(in srgb, var(--gold) 55%, var(--night)));
}

/* ----- Out in the stadium (after the first flare) ----- */
.walk__stadium {
  position: absolute;
  inset: 0;
  opacity: 0;
  background:
    radial-gradient(circle at 12% 6%, var(--chalk) 0 0.6%, color-mix(in srgb, var(--gold-bright) 45%, transparent) 2.5%, transparent 22%),
    radial-gradient(circle at 88% 6%, var(--chalk) 0 0.6%, color-mix(in srgb, var(--gold-bright) 45%, transparent) 2.5%, transparent 22%),
    radial-gradient(ellipse 70% 50% at 50% 50%, color-mix(in srgb, var(--gold) 16%, transparent), transparent 70%),
    radial-gradient(ellipse 120% 40% at 50% 115%, color-mix(in srgb, var(--gold) 14%, transparent), transparent 70%),
    var(--night);
}

/* Light rays behind the card and the flares, painted once on a canvas. */
.walk__rays {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--ray-size);
  height: var(--ray-size);
  margin-left: calc(var(--ray-size) / -2);
  margin-top: calc(var(--ray-size) / -2);
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
}

/* ----- The clues ----- */
.walk__clues {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(var(--clue) * 0.18);
  padding: 0 5%;
  pointer-events: none;
  /* A soft dark pool behind the clues, so the rays never cut through the text. */
  background: radial-gradient(ellipse 45% 40% at 50% 50%, color-mix(in srgb, var(--night) 80%, transparent), transparent);
}
.walk__clue {
  display: flex;
  align-items: baseline;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0 0.22em;
  font-size: var(--clue);
  line-height: 1;
  text-align: center;
}
.walk__clue-small {
  font-family: var(--font-text);
  font-weight: 600;
  font-size: 0.42em;
  color: var(--chalk);
}
.walk__clue-big {
  font-family: var(--font-display);
  font-weight: 900;
  color: var(--gold);
  text-shadow: 0 0 24px var(--gold-glow);
}

/* ----- The rating card ----- */

/* Its own camera, so the card turns with a natural, gentle perspective. */
.walk__card-stage {
  position: absolute;
  inset: 0;
  z-index: 4;
  perspective: calc(var(--card-h) * 2.6);
  pointer-events: none;
}

/* Centered with margins, so GSAP owns its transform. */
.walk__card {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--card-w);
  height: var(--card-h);
  margin-left: calc(var(--card-w) / -2);
  margin-top: calc(var(--card-h) / -2);
  transform-style: preserve-3d;
  will-change: transform, opacity;
}

/* A soft gold glow behind the card (a clipped shape can't have a shadow). */
.walk__card-glow {
  position: absolute;
  inset: -12% -22%;
  background: radial-gradient(ellipse closest-side, var(--gold-glow), transparent);
  opacity: 0.55;
}

/* The part that turns over. */
.walk__inner {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
}

.walk__back,
.walk__face {
  position: absolute;
  inset: 0;
  clip-path: ${SHIELD};
  backface-visibility: hidden;
}

/* The back: polished gold, a dark inner outline, the ring and the wordmark. */
.walk__back {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 4%;
  background: linear-gradient(155deg, var(--gold-bright), var(--gold) 45%, color-mix(in srgb, var(--gold) 70%, var(--night)));
}
.walk__back::before {
  content: '';
  position: absolute;
  inset: 3.5%;
  clip-path: ${SHIELD};
  background: color-mix(in srgb, var(--gold) 45%, var(--night));
}
.walk__back::after {
  content: '';
  position: absolute;
  inset: 4.6%;
  clip-path: ${SHIELD};
  background: linear-gradient(155deg, var(--gold-bright), var(--gold) 50%, color-mix(in srgb, var(--gold) 80%, var(--night)));
}
.walk__ring {
  position: relative;
  z-index: 1;
  width: calc(var(--card-w) * 0.4);
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle closest-side, var(--night) 0 18%, transparent 19% 44%, var(--night) 45% 57%, transparent 58%);
}
.walk__wordmark {
  position: relative;
  z-index: 1;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: calc(var(--card-w) * 0.12);
  line-height: 1;
  color: var(--night);
}

/* The face: a gold edge around dark navy, the same for every entry. */
.walk__face {
  transform: rotateY(180deg);
  background: linear-gradient(155deg, var(--gold-bright), var(--gold) 50%, color-mix(in srgb, var(--gold) 70%, var(--night)));
  color: var(--gold);
  font-family: var(--font-display);
}
.walk__face::before {
  content: '';
  position: absolute;
  inset: 2.2%;
  clip-path: ${SHIELD};
  background:
    radial-gradient(ellipse 80% 45% at 50% 18%, color-mix(in srgb, var(--gold) 22%, transparent), transparent),
    repeating-linear-gradient(120deg, color-mix(in srgb, var(--gold) 6%, transparent) 0 2px, transparent 2px 14px),
    var(--stand);
}
.walk__face > * {
  position: absolute;
  z-index: 1;
}
.walk__rating {
  left: 13%;
  top: 8%;
  font-weight: 900;
  font-size: calc(var(--card-w) * 0.25);
  line-height: 0.9;
}
.walk__position {
  left: 13%;
  top: 30%;
  width: calc(var(--card-w) * 0.17);
  text-align: center;
  font-weight: 700;
  font-size: calc(var(--card-w) * 0.085);
  line-height: 1;
  color: var(--chalk);
}
.walk__crest {
  right: 13%;
  top: 10%;
  width: calc(var(--card-w) * 0.36);
  aspect-ratio: 1;
  border-radius: 50%;
  background:
    radial-gradient(circle closest-side, var(--gold) 0 18%, transparent 19% 44%, var(--gold) 45% 57%, transparent 58%);
  opacity: 0.9;
}
/* The name slot. It stays empty until the name reveal. */
.walk__name {
  left: 8%;
  right: 8%;
  top: 47%;
  height: 17%;
  display: grid;
  place-items: center;
  font-weight: 900;
  line-height: 1;
  text-align: center;
  text-shadow: 0 0 18px var(--gold-glow);
  overflow-wrap: normal;
}
.walk__name--wrap {
  overflow-wrap: anywhere;
}
.walk__rule {
  left: 18%;
  right: 18%;
  top: 66%;
  height: 2px;
  background: var(--gold);
  opacity: 0.6;
}
.walk__stats {
  left: 18%;
  right: 18%;
  top: 69%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 12%;
  row-gap: calc(var(--card-w) * 0.012);
  margin: 0;
  font-size: calc(var(--card-w) * 0.068);
  line-height: 1.1;
}
.walk__stat {
  display: flex;
  gap: 0.35em;
}
.walk__stat dt {
  order: 2;
  font-weight: 600;
  color: var(--chalk);
}
.walk__stat dd {
  margin: 0;
  font-weight: 900;
}

/* ----- Effects on top ----- */
.walk__sparks {
  position: absolute;
  inset: 0;
  z-index: 5;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.walk__flash {
  position: absolute;
  inset: 0;
  z-index: 6;
  opacity: 0;
  pointer-events: none;
  background: radial-gradient(circle at 50% 50%, var(--chalk), var(--gold-bright) 45%, var(--gold));
  will-change: opacity;
}

/* ----- The caption ----- */
.walk__caption {
  min-height: 3rem;
  display: grid;
  place-items: center;
  margin: 0;
  font-family: var(--font-display);
  font-weight: 700;
  font-size: var(--step-2);
  line-height: 1.1;
  color: var(--chalk);
  text-align: center;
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

// The six stats on the card. Everyone gets 99 in everything (decision Q2):
// it shows the crowd that every entry had the same chance.
const STATS = ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'];

// ---------- State ----------

let root = null; // the .walk element
let scene = null;
let el = {}; // the parts of the scene, by name
let resizeObserver = null;
let floatTween = null; // the waiting card's gentle float
let playing = false; // true during a walkout
let timeline = null; // the running walkout
let finishPlay = null; // resolves the Promise returned by play()
let activeSound = null; // the sound helper of the running walkout, to stop long sounds
let fire = null; // canvas-confetti on the spark canvas
const rush = { progress: 0 }; // 0 at the start of the tunnel, 1 at the way out
let size = { sw: 0, sh: 0, p: 700, depth: 3500, card: { width: 0, height: 0 } };

// ---------- Sizing ----------

// Work out every size from the scene size and hand them to the CSS.
function resize() {
  if (!scene) return;
  const sw = scene.clientWidth;
  const sh = scene.clientHeight;
  if (!sw || !sh) return;

  const p = Math.round(Math.max(sh, sw * 0.5) * 0.8); // camera distance
  const depth = p * 5; // tunnel length: the far end looks about 1/6 size
  const card = cardSize(sw, sh);
  const raySize = Math.ceil(Math.hypot(sw, sh) * 1.1);
  size = { sw, sh, p, depth, card, raySize };

  const vars = {
    '--sw': `${sw}px`,
    '--sh': `${sh}px`,
    '--tw': `${sw + 4}px`, // a little wider than the scene, so its front edge never shows
    '--th': `${sh + 4}px`,
    '--p': `${p}px`,
    '--depth': `${depth}px`,
    '--lamp': `${Math.round(depth / 9)}px`,
    '--card-w': `${card.width}px`,
    '--card-h': `${card.height}px`,
    '--ray-size': `${raySize}px`,
    '--clue': `${Math.round(Math.max(40, Math.min(sh * 0.12, sw * 0.1)))}px`,
  };
  for (const [name, value] of Object.entries(vars)) scene.style.setProperty(name, value);
  paintRays();
}

// Thin gold rays fading out from the middle. Painted once per size, then
// only turned, scaled and faded.
function paintRays() {
  const canvas = el.rays;
  const { raySize } = size;
  if (!canvas || !raySize) return;
  canvas.width = raySize;
  canvas.height = raySize;
  const context = canvas.getContext('2d');
  const tokens = getComputedStyle(document.documentElement);
  const bright = tokens.getPropertyValue('--gold-bright').trim() || '#ffe08a';
  const middle = raySize / 2;

  const light = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  light.addColorStop(0, bright);
  light.addColorStop(1, 'transparent');
  context.fillStyle = light;

  const rays = 18;
  const halfWidth = (Math.PI / 180) * 2.2; // each ray is about 4.4 degrees wide
  context.globalAlpha = 0.55;
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2;
    context.beginPath();
    context.moveTo(middle, middle);
    context.arc(middle, middle, middle, angle - halfWidth, angle + halfWidth);
    context.closePath();
    context.fill();
  }
}

// ---------- Waiting state ----------

// The card waiting in front of the tunnel: small, face down and low enough
// that the light of the way out shines over its top.
function waitingPose() {
  return { x: 0, y: size.sh * 0.14, scale: 0.42, opacity: 1 };
}

function startFloat() {
  floatTween?.kill();
  if (!el.card) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;
  // A slow, gentle bob. yPercent, so it adds to the waiting pose's y.
  floatTween = gsap.fromTo(el.card, { yPercent: -1 }, { yPercent: 1, duration: 3, ease: 'sine.inOut', yoyo: true, repeat: -1 });
}

// Put every part of the scene back where it starts, with no names in it.
function resetScene() {
  gsap.killTweensOf([el.tunnel, el.stadium, el.rays, el.flash, el.card, el.glow, el.inner, el.name, el.clues, el.back, el.face, rush]);
  rush.progress = 0;
  gsap.set(el.tunnel, { z: 0, opacity: 1 });
  gsap.set(el.clues, { opacity: 1, y: 0 });
  gsap.set(el.glow, { opacity: 0.55 });
  gsap.set(el.name, { opacity: 1, scale: 1 });
  gsap.set([el.stadium, el.rays, el.flash], { opacity: 0 });
  gsap.set(el.card, { ...waitingPose(), yPercent: 0, rotation: 0 });
  gsap.set(el.inner, { rotationY: 0 });
  gsap.set([el.back, el.face], { opacity: 1 });
  el.clues.replaceChildren();
  el.name.textContent = '';
  startFloat();
}

// ---------- Building the elements ----------

function buildScene() {
  root = document.createElement('div');
  root.className = 'walk';
  root.innerHTML = `
    <div class="walk__scene" aria-hidden="true">
      <div class="walk__stadium"></div>
      <div class="walk__tunnel">
        <div class="walk__wall walk__wall--left"></div>
        <div class="walk__wall walk__wall--right"></div>
        <div class="walk__wall walk__wall--top"></div>
        <div class="walk__wall walk__wall--bottom"></div>
        <div class="walk__mouth"></div>
      </div>
      <canvas class="walk__rays"></canvas>
      <div class="walk__clues"></div>
      <div class="walk__card-stage">
        <div class="walk__card">
          <div class="walk__card-glow"></div>
          <div class="walk__inner">
            <div class="walk__back">
              <div class="walk__ring"></div>
              <div class="walk__wordmark">The Odds</div>
            </div>
            <div class="walk__face">
              <div class="walk__rating">99</div>
              <div class="walk__position">LCK</div>
              <div class="walk__crest"></div>
              <div class="walk__name"></div>
              <div class="walk__rule"></div>
              <dl class="walk__stats"></dl>
            </div>
          </div>
        </div>
      </div>
      <canvas class="walk__sparks"></canvas>
      <div class="walk__flash"></div>
    </div>
    <p class="walk__caption" aria-live="polite"></p>
  `;

  const pick = (selector) => root.querySelector(selector);
  scene = pick('.walk__scene');
  el = {
    stadium: pick('.walk__stadium'),
    tunnel: pick('.walk__tunnel'),
    rays: pick('.walk__rays'),
    clues: pick('.walk__clues'),
    card: pick('.walk__card'),
    glow: pick('.walk__card-glow'),
    inner: pick('.walk__inner'),
    back: pick('.walk__back'),
    face: pick('.walk__face'),
    name: pick('.walk__name'),
    sparks: pick('.walk__sparks'),
    flash: pick('.walk__flash'),
    caption: pick('.walk__caption'),
  };

  // The stats: "99 PAC" and so on, the same on every card.
  pick('.walk__stats').replaceChildren(
    ...STATS.map((label) => {
      const stat = document.createElement('div');
      stat.className = 'walk__stat';
      const term = document.createElement('dt');
      term.textContent = label;
      const value = document.createElement('dd');
      value.textContent = '99';
      stat.append(term, value);
      return stat;
    })
  );
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();
  buildScene();
  container.replaceChildren(root);
  resize();
  resetScene();

  resizeObserver = new ResizeObserver(() => {
    resize();
    if (!playing) gsap.set(el.card, waitingPose());
    // A name already on the card (fullscreen during the hold) is fitted again.
    if (el.name.textContent) fitCardName();
  });
  resizeObserver.observe(scene);

  // Sparks on a canvas inside the scene. No worker (see core/winner.js).
  fire = confetti.create(el.sparks, { resize: true, useWorker: false });
}

// Show the waiting tunnel for this list. Never picks or stores a winner.
export function preview(names) {
  if (!root) return; // not mounted (for example just destroyed)
  if (!playing) resetScene();
  el.caption.textContent = squadLabel(names.length);
}

// The walkout: tunnel, flare, clues, the card turning over, the name.
// `winner` was chosen by core/picker.js before this was called.
export function play(names, winner, { sound, reducedMotion = false } = {}) {
  if (!names.includes(winner)) {
    return Promise.reject(new Error(`The winner "${winner}" is not in the squad.`));
  }
  if (!root) return Promise.resolve();

  stopWalkout();
  resetScene();
  floatTween?.kill();
  floatTween = null;
  playing = true;
  activeSound = sound || null;

  return new Promise((resolve) => {
    finishPlay = resolve;
    const clues = nameClues(winner);
    const plan = walkoutPlan(clues.length, reducedMotion);
    timeline = gsap.timeline({ onComplete: endPlay });
    if (reducedMotion) addCalmWalkout(timeline, plan, clues, winner, sound);
    else addWalkout(timeline, plan, clues, winner, sound);
  });
}

export function destroy() {
  stopWalkout();
  // Never leave main.js waiting on a play() that can no longer finish.
  endPlay();
  floatTween?.kill();
  floatTween = null;
  fire?.reset();
  fire = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  root?.remove();
  root = null;
  scene = null;
  el = {};
  removeStyles();
}

// ---------- The walkout ----------

// How far the tunnel moves toward the viewer: until the way out is close.
const rushDistance = () => size.depth - size.p * 0.9;

// Move the tunnel to where the rush has got to. Read from the current size
// every frame, so a resize mid-rush still ends at the way out.
function placeTunnel() {
  gsap.set(el.tunnel, { z: rush.progress * rushDistance() });
}

function addWalkout(tl, plan, clues, winner, sound) {
  const { sh } = size;

  // 1. The card slips away into the dark, and we walk down the tunnel,
  //    slowly at first, then faster and faster.
  tl.call(() => sound?.play('tunnel'), null, 0);
  tl.to(el.card, { y: `+=${sh * 0.2}`, scale: 0.3, opacity: 0, duration: 0.4, ease: 'power2.in' }, 0);
  tl.to(rush, { progress: 1, duration: plan.rush.duration, ease: 'power3.in', onUpdate: placeTunnel }, 0);

  // 2. Out into the light: flare 1. At the brightest moment the tunnel is
  //    swapped for the stadium behind the flash.
  addFlare(tl, plan.flare.at, sound, 0.5);
  tl.set(el.tunnel, { opacity: 0 }, plan.flare.at + 0.07);
  tl.set(el.stadium, { opacity: 1 }, plan.flare.at + 0.07);
  // The rays keep turning slowly until the end.
  tl.to(el.rays, { rotation: '+=40', duration: plan.total - plan.flare.at, ease: 'none' }, plan.flare.at);

  // 3. The clues, one at a time.
  const rows = buildClueRows(clues.length);
  clues.forEach((clue, i) => {
    const { at } = plan.clues[i];
    tl.call(() => writeClue(rows[i], clue), null, at);
    tl.fromTo(rows[i], { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: 0.22, ease: 'power3.in' }, at);
    tl.call(() => sound?.play('hit'), null, at + 0.2);
  });

  // 4. The clues lift away and the card rises in, face down, then turns over.
  tl.to(el.clues, { opacity: 0, y: -sh * 0.08, duration: 0.4, ease: 'power2.in' }, plan.rise.at);
  tl.fromTo(
    el.card,
    { x: 0, y: sh * 0.3, yPercent: 0, scale: 0.7, opacity: 0 },
    // immediateRender: false, so the card isn't hidden before it has slipped away.
    { y: 0, scale: 1, opacity: 1, duration: plan.rise.duration, ease: 'power3.out', immediateRender: false },
    plan.rise.at
  );
  tl.to(el.inner, { rotationY: 180, duration: plan.turn.duration, ease: 'power2.inOut' }, plan.turn.at);
  tl.call(() => sound?.play('flip'), null, plan.turn.at + plan.turn.duration - 0.05);

  // 5. The name lands, with flare 2 and the crowd roaring.
  addName(tl, plan.name.at, winner, { from: 1.35, ease: 'back.out(2)' });
  addFlare(tl, plan.name.at, sound, 0.5);
  tl.call(() => sound?.play('roar'), null, plan.name.at);
  tl.to(el.glow, { opacity: 1, duration: 0.4 }, plan.name.at);

  // 6. Hold, so everyone can read it.
  tl.to({}, { duration: plan.hold.duration }, plan.hold.at);
}

// Reduced motion: no rush, no flashes, no rays or sparks. Calm fades only.
function addCalmWalkout(tl, plan, clues, winner, sound) {
  tl.to(el.card, { opacity: 0, duration: 0.3 }, 0);
  tl.to(el.tunnel, { opacity: 0, duration: plan.rush.duration }, 0);
  tl.to(el.stadium, { opacity: 1, duration: plan.rush.duration }, 0);

  const rows = buildClueRows(clues.length);
  clues.forEach((clue, i) => {
    const { at } = plan.clues[i];
    tl.call(() => writeClue(rows[i], clue), null, at);
    tl.fromTo(rows[i], { opacity: 0 }, { opacity: 1, duration: 0.3 }, at);
    tl.call(() => sound?.play('hit'), null, at);
  });

  tl.to(el.clues, { opacity: 0, duration: 0.3 }, plan.rise.at);
  tl.fromTo(
    el.card,
    { x: 0, y: 0, yPercent: 0, scale: 1, opacity: 0 },
    { opacity: 1, duration: plan.rise.duration, immediateRender: false },
    plan.rise.at
  );
  // The back fades into the face, with no 3D turn.
  tl.to(el.card, { opacity: 0, duration: plan.turn.duration / 2 }, plan.turn.at);
  tl.set(el.inner, { rotationY: 180 }, plan.turn.at + plan.turn.duration / 2);
  tl.to(el.card, { opacity: 1, duration: plan.turn.duration / 2 }, plan.turn.at + plan.turn.duration / 2);
  tl.call(() => sound?.play('flip'), null, plan.turn.at + plan.turn.duration);

  addName(tl, plan.name.at, winner, { from: 1, ease: 'none' });
  tl.call(() => sound?.play('roar'), null, plan.name.at);
  tl.to({}, { duration: plan.hold.duration }, plan.hold.at);
}

// A flare: a flash, rays bursting out, sparks and a boom.
// originY: where the sparks start, as a share of the scene height.
function addFlare(tl, at, sound, originY) {
  tl.call(() => sound?.play('boom'), null, at);
  tl.fromTo(el.flash, { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'power1.in', immediateRender: false }, at);
  tl.to(el.flash, { opacity: 0, duration: 0.45, ease: 'power2.out' }, at + 0.07);
  tl.fromTo(el.rays, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1.1, duration: 0.35, ease: 'power2.out', immediateRender: false }, at);
  tl.to(el.rays, { opacity: 0.4, scale: 1, duration: 0.9, ease: 'power1.out' }, at + 0.35);
  tl.call(() => fireSparks(originY), null, at + 0.05);
}

// Write the winner's name in at `at` (not before), fit it, and bring it in.
function addName(tl, at, winner, { from, ease }) {
  tl.call(
    () => {
      el.name.textContent = winner; // textContent, so a name can't inject HTML
      fitCardName();
    },
    null,
    at
  );
  tl.fromTo(el.name, { opacity: 0, scale: from }, { opacity: 1, scale: 1, duration: 0.35, ease }, at);
}

// One empty, hidden row per clue. They are filled in only as they appear.
function buildClueRows(count) {
  const rows = Array.from({ length: count }, () => {
    const row = document.createElement('p');
    row.className = 'walk__clue';
    row.style.opacity = '0';
    return row;
  });
  el.clues.replaceChildren(...rows);
  return rows;
}

function writeClue(row, { lead, value, tail }) {
  const parts = [];
  if (lead) parts.push(textSpan('walk__clue-small', lead));
  parts.push(textSpan('walk__clue-big', value));
  if (tail) parts.push(textSpan('walk__clue-small', tail));
  row.replaceChildren(...parts);
}

function textSpan(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}

// Make the name as big as it can be inside its slot on the card:
// 1. On one line, if that keeps it at least 8% of the card width.
// 2. Otherwise wrapped between words onto two lines, shrunk until it fits.
// Words are only broken in the middle as a last resort.
function fitCardName() {
  const nameEl = el.name;
  const cardWidth = size.card.width;
  const slotWidth = nameEl.clientWidth;
  const slotHeight = nameEl.clientHeight;
  const start = cardWidth * 0.14;

  nameEl.classList.remove('walk__name--wrap');
  nameEl.style.whiteSpace = 'nowrap';
  nameEl.style.fontSize = `${start}px`;
  const oneLine = start * Math.min(1, slotWidth / nameEl.scrollWidth);
  if (oneLine >= cardWidth * 0.08) {
    nameEl.style.fontSize = `${Math.floor(oneLine)}px`;
    return;
  }

  nameEl.style.whiteSpace = 'normal';
  let fontSize = start;
  const fits = () => nameEl.scrollWidth <= slotWidth && nameEl.scrollHeight <= slotHeight;
  for (let i = 0; i < 40 && !fits(); i++) {
    fontSize *= 0.94;
    nameEl.style.fontSize = `${fontSize}px`;
  }
  if (!fits()) nameEl.classList.add('walk__name--wrap'); // a single very long word
  nameEl.style.fontSize = `${Math.floor(fontSize)}px`;
}

// Gold and white sparks bursting out. Looks only: Math.random() inside
// canvas-confetti decides where each spark flies.
function fireSparks(originY) {
  if (!fire) return;
  const tokens = getComputedStyle(document.documentElement);
  const colors = ['--gold', '--gold-bright', '--chalk'].map((name) => tokens.getPropertyValue(name).trim()).filter(Boolean);
  const burst = { spread: 360, gravity: 0.55, decay: 0.9, ticks: 150, shapes: ['circle'], colors, origin: { x: 0.5, y: originY } };
  fire({ ...burst, particleCount: 90, startVelocity: 42, scalar: 0.8 });
  fire({ ...burst, particleCount: 60, startVelocity: 24, scalar: 0.55 });
}

function stopWalkout() {
  timeline?.kill();
  timeline = null;
  activeSound?.stop?.('tunnel');
  activeSound?.stop?.('roar');
  activeSound = null;
}

function endPlay() {
  timeline = null;
  activeSound = null;
  playing = false;
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
}