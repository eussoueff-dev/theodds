// Wheel mode: a classic prize wheel drawn on a Canvas.
//
// The wheel face is drawn once per list (or size) and spun with a CSS
// transform, slowing into a long, dramatic crawl. A tick plays each time
// a peg passes the pointer at the top.
//
// FAIRNESS: this mode never chooses anyone. It receives the winner that
// core/picker.js has already chosen and works out the rotation that puts
// that segment under the pointer. Math.random() is only used for looks:
// which copy of a duplicate name to stop on, and where inside the segment.
//
// SEVERAL WINNERS: with N winners the wheel has N pointers around the rim
// and spins once. When Draw is pressed, the whole wheel is reordered at once
// so that the (already chosen) winners sit under the pointers; then one
// rotation lines all of them up together. See pointerSegments().
//
// Mode interface (see structure.md):
//   mount(container)
//   preview(names, { winners })    optional: show the waiting wheel (with N pointers)
//   play(names, winner, options) -> Promise, one winner
//   maxWinners()                   optional: the most winners at once
//   playRound(names, winners, options) -> Promise, all winners in one spin
//   destroy()
//
// Angles: degrees, clockwise, measured from 12 o'clock (where the pointer is).
// This matches CSS rotate(), so the wheel's rotation can be used directly.

import { gsap } from 'gsap';
import { MAX_ROUND } from '../core/round.js';

// ---------- Settings ----------

export const MIN_TURNS = 5; // every spin goes round at least this many times
export const SPIN_SECONDS = 9;
export const CRAWL_SECONDS = 2; // the slow "will it, won't it" part at the end

// Reduced motion: a short, calm spin.
const REDUCED_SECONDS = 3;
const REDUCED_TURNS = 2;

const HOLD_SECONDS = 0.6; // pause on the highlighted winner before the winner screen
const MIN_KICK_GAP_MS = 40; // the flapper is kicked at most this often, so it doesn't jitter

// The pointer stops in the middle 70% of the winner's segment, never within
// 15% of either peg, so it is always clearly inside.
export const SEGMENT_MARGIN = 0.15;

// Labels smaller than this can't be read on a projector, so they are hidden.
export const MIN_LABEL_PX = 14;

// The crawl curve stays between these powers (see crawlPower).
const MIN_POWER = 2.5;
const MAX_POWER = 6;

// ---------- Pure helpers (no DOM, unit tested in wheel.test.js) ----------

// Size of one segment in degrees.
export function segmentAngle(n) {
  return 360 / n;
}

// Bring any angle into the range [0, 360).
export function normalizeAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

// Which segment is under the pointer when the wheel is turned to `rotation`.
// Turning the wheel clockwise moves earlier segments past the pointer, so the
// wheel angle under the pointer is the rotation backwards.
export function segmentIndexAt(rotation, n) {
  const underPointer = normalizeAngle(-rotation);
  // Math.min guards against floating-point rounding right at 360.
  return Math.min(n - 1, Math.floor(underPointer / segmentAngle(n)));
}

// Choose which segment to stop on. Segment i shows names[i].
// If the winner's name appears more than once, pick one of its segments at
// random. This is only for looks: the copies are identical, and the picker
// has already decided the result.
export function pickSegment(names, winner, random = Math.random) {
  const matches = [];
  names.forEach((name, i) => {
    if (name === winner) matches.push(i);
  });
  if (matches.length === 0) {
    throw new Error(`The winner "${winner}" is not on the wheel.`);
  }
  return matches[Math.floor(random() * matches.length)];
}

// A random spot inside a segment, as a fraction of its width (0.15 to 0.85).
export function randomOffset(random = Math.random) {
  return SEGMENT_MARGIN + random() * (1 - 2 * SEGMENT_MARGIN);
}

// The rotation to stop at, so that the pointer rests `offset` of the way
// through segment k. It is the first such rotation at least MIN_TURNS full
// turns past `start`, so each spin goes round between 5 and 6 times and
// always clockwise from where the wheel already is.
export function stopRotation(start, k, n, offset, minTurns = MIN_TURNS) {
  const target = (k + offset) * segmentAngle(n); // wheel angle to bring under the pointer
  const wanted = normalizeAngle(-target); // the rotation (mod 360) that does that
  const earliest = start + minTurns * 360;
  const extra = normalizeAngle(wanted - normalizeAngle(earliest));
  return earliest + extra;
}

// How far (in degrees) the wheel moves during the final crawl:
// less than one segment, and never more than 10 degrees.
export function crawlDistance(n) {
  return Math.min(0.8 * segmentAngle(n), 10);
}

// The power p for the slow-down curve  progress(t) = 1 - (1 - t)^p.
//
// With this curve, the part of the distance still left at the start of the
// crawl is (crawlShare)^p. We choose p so that this equals the crawl distance:
//   (crawlShare)^p = crawl / distance   =>   p = ln(crawl / distance) / ln(crawlShare)
// A bigger p means a faster start and a longer, slower crawl.
export function crawlPower(distance, crawl, crawlShare = CRAWL_SECONDS / SPIN_SECONDS) {
  const p = Math.log(crawl / distance) / Math.log(crawlShare);
  return Math.min(MAX_POWER, Math.max(MIN_POWER, p));
}

// The ease function GSAP uses for the spin.
export function crawlEase(power) {
  return (t) => 1 - Math.pow(1 - t, power);
}

// Which of the three segment colors to use (0 = gold, 1 = navy, 2 = light navy).
// Neighbors always differ, including the last segment next to the first.
export function segmentColor(i, n) {
  if (n % 3 === 1 && i === n - 1) return 1; // would match segment 0 otherwise
  return i % 3;
}

// Font size (CSS px) for segment labels on a wheel of this radius,
// or null when the segments are too thin to show readable text.
// Labels sit around 62% of the radius, so that is where the space is measured.
// The biggest size is 9% of the radius, but never below 16 px, so small
// (phone) wheels can still show labels for short lists.
export function labelFontSize(n, radius) {
  const arcAtLabel = (2 * Math.PI * 0.62 * radius) / n;
  const largest = Math.max(0.09 * radius, MIN_LABEL_PX + 2);
  const size = Math.min(0.75 * arcAtLabel, largest);
  return size >= MIN_LABEL_PX ? Math.floor(size) : null;
}

// Shorten text with "…" until measure(text) fits in maxWidth.
// measure is a function that returns the drawn width of a string
// (on the canvas this is ctx.measureText(s).width).
export function fitLabel(text, maxWidth, measure) {
  if (measure(text) <= maxWidth) return text;

  // Binary search for the longest start of the text that still fits with "…".
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(text.slice(0, mid).trimEnd() + '…') <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? text.slice(0, low).trimEnd() + '…' : '';
}

// Where the pointers go when a draw has `count` winners on an n-segment wheel.
// Pointer j sits at the start of segment s_j = round(j * n / count), so the
// pointers are as evenly spaced as the segments allow, and pointer 0 stays
// at 12 o'clock. Because every pointer is a whole number of segments from
// pointer 0, they all cross pegs at the same moment, and a wheel position
// that puts pointer 0 inside a segment puts every pointer inside one too.
// The positions depend only on n and count, never on who wins.
export function pointerSegments(n, count) {
  const slots = [];
  for (let j = 0; j < count; j++) slots.push(Math.round((j * n) / count) % n);
  return slots;
}

// The wheel order for a draw with several winners: winner j goes in segment
// pointerSegments(n, N)[j], and every other entry is shuffled into the
// segments left (looks only; the winners are already chosen).
// winners: [{ name, index }], index = position in names. Entries are tracked
// by position, so a name listed twice stays two segments.
export function arrangeForWinners(names, winners, random = Math.random) {
  const n = names.length;
  const slots = pointerSegments(n, winners.length);
  const order = new Array(n);
  const used = new Set();

  winners.forEach(({ name, index }, j) => {
    if (names[index] !== name || used.has(index)) {
      throw new Error(`The winner "${name}" is not on the wheel.`);
    }
    used.add(index);
    order[slots[j]] = name;
  });

  // Everyone else, in a random order (Fisher-Yates).
  const rest = names.map((_, i) => i).filter((i) => !used.has(i));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  let next = 0;
  for (let s = 0; s < n; s++) {
    if (order[s] === undefined) order[s] = names[rest[next++]];
  }
  return order;
}

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'wheel-mode-styles';

const CSS = `
/* The wheel's size is set by JS (see resize), always a square. */
.wheel {
  position: relative;
  justify-self: center;
}

/* A soft gold halo behind the wheel. Static, never animated. */
.wheel__glow {
  position: absolute;
  inset: -7%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 197, 49, 0.2) 52%, transparent 70%);
  pointer-events: none;
}

/* The part that spins. Only its transform changes. */
.wheel__disc {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  will-change: transform;
}

.wheel__face,
.wheel__next,
.wheel__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.wheel__next,
.wheel__shade {
  opacity: 0;
}

/* One arm per pointer: fills the wheel and is turned (once, never animated)
   so its pointer sits at the right place on the rim. */
.wheel__arm {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

/* The fixed pointer at 12 o'clock. The glow is on this wrapper,
   because clip-path on the flapper would cut a glow off. */
.wheel__pointer {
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

/* The flapper: a gold arrow pointing into the wheel. It pivots at the top,
   so a kick from a peg swings its tip sideways. */
.wheel__flapper {
  width: 100%;
  height: 100%;
  background: var(--gold);
  clip-path: polygon(0 0, 100% 0, 100% 22%, 50% 100%, 0 22%);
  transform-origin: 50% 8%;
}

/* The pin the flapper hangs from. */
.wheel__pointer::after {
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

let container = null; // the stage box the wheel lives in
let root = null; // the .wheel element
let disc = null; // the spinning part
let faceCanvas = null; // segments, labels, rim, pegs, hub
let nextCanvas = null; // the reordered wheel, faded in at the start of a several-winner draw
let shadeCanvas = null; // dark mask used to highlight the winner(s)
let armsBox = null; // holds one arm per pointer
let flappers = []; // the pointers' moving flappers
let pointerCount = 1; // how many pointers are on the rim
let resizeObserver = null;

let wheelNames = []; // the names on the wheel right now (empty = placeholder)
let wheelSize = 0; // the wheel's width and height in CSS pixels

let rotation = 0; // where the wheel is turned to, in degrees (kept between spins)
let highlighted = null; // the highlighted winner segment(s), or null
let spinTween = null; // the running spin
let swapTween = null; // the cross-fade to the reordered wheel
let flapperTween = null; // the flapper's spring-back
let highlightTimeline = null; // the winner highlight and hold
let finishPlay = null; // resolves the current play() Promise
let lastKickAt = 0;

// Before the first list arrives (or with fewer than 2 names): blank segments.
const PLACEHOLDER_SEGMENTS = 12;

// ---------- Drawing ----------

// Read a theme token, for example cssToken('--gold') -> '#ffc531'.
function cssToken(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Convert our angle (degrees clockwise from 12 o'clock) to a canvas angle
// (radians clockwise from 3 o'clock).
function toCanvas(angle) {
  return ((angle - 90) * Math.PI) / 180;
}

// Give a canvas the right pixel size for the screen, so it stays sharp.
// Returns a 2D context where 1 unit = 1 CSS pixel.
function prepareCanvas(canvas, size) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * ratio);
  canvas.height = Math.round(size * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  return ctx;
}

// Draw the whole wheel face once. Called when the list or the size changes,
// never during the spin (the spin only rotates the finished picture).
function drawFace() {
  if (!faceCanvas || wheelSize <= 0) return;
  paintWheelFace(faceCanvas, wheelSize, wheelNames);
}

// Paint a wheel face for this list onto a canvas of `size` CSS pixels:
// segments, dividers, labels, rim, pegs and hub (or the "?" placeholder
// for fewer than 2 names).
export function paintWheelFace(canvas, size, wheelNames) {
  const ctx = prepareCanvas(canvas, size);
  const center = size / 2;
  const radius = size / 2;
  const rimWidth = Math.max(6, radius * 0.06);
  const faceRadius = radius - rimWidth;

  const isPlaceholder = wheelNames.length < 2;
  const n = isPlaceholder ? PLACEHOLDER_SEGMENTS : wheelNames.length;
  const segment = segmentAngle(n);

  const colors = [cssToken('--gold'), cssToken('--stand'), cssToken('--stand-2')];
  const textColors = [cssToken('--night'), cssToken('--chalk'), cssToken('--chalk')];
  const night = cssToken('--night');
  const gold = cssToken('--gold');
  const font = cssToken('--font-display');

  // 1. Segments.
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.arc(center, center, faceRadius, toCanvas(i * segment), toCanvas((i + 1) * segment));
    ctx.closePath();
    ctx.fillStyle = colors[segmentColor(i, n)];
    ctx.fill();
  }

  // 2. Thin dark dividers between segments (skipped when segments are hair-thin).
  const arcAtRim = (2 * Math.PI * faceRadius) / n;
  if (arcAtRim >= 3) {
    ctx.strokeStyle = night;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = toCanvas(i * segment);
      ctx.moveTo(center, center);
      ctx.lineTo(center + Math.cos(a) * faceRadius, center + Math.sin(a) * faceRadius);
    }
    ctx.stroke();
  }

  // 3. Labels, along each segment's center line, ending just inside the rim.
  const fontSize = isPlaceholder ? null : labelFontSize(n, faceRadius);
  if (fontSize) {
    ctx.font = `700 ${fontSize}px ${font}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelEnd = faceRadius * 0.9;
    const labelSpace = faceRadius * (0.9 - 0.28);
    const measure = (text) => ctx.measureText(text).width;

    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(center, center);
      ctx.rotate(toCanvas((i + 0.5) * segment));
      ctx.fillStyle = textColors[segmentColor(i, n)];
      ctx.fillText(fitLabel(wheelNames[i], labelSpace, measure), labelEnd, 0);
      ctx.restore();
    }
  }

  // 4. The rim: a dark ring with a thin gold inner edge.
  ctx.beginPath();
  ctx.arc(center, center, radius - rimWidth / 2, 0, Math.PI * 2);
  ctx.strokeStyle = cssToken('--stand-edge');
  ctx.lineWidth = rimWidth;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(center, center, faceRadius, 0, Math.PI * 2);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 5. Pegs on the rim at every segment edge. They shrink as segments get thinner.
  const pegRing = radius - rimWidth / 2;
  if (n > 360) {
    // Too many to draw one by one: a dotted gold ring instead.
    ctx.beginPath();
    ctx.arc(center, center, pegRing, 0, Math.PI * 2);
    ctx.setLineDash([1.5, 2.5]);
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(1.5, rimWidth * 0.25);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const pegArc = (2 * Math.PI * pegRing) / n;
    const pegRadius = Math.min(Math.max(1.5, pegArc * 0.3), radius * 0.022);
    ctx.fillStyle = gold;
    ctx.strokeStyle = night;
    ctx.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const a = toCanvas(i * segment);
      ctx.beginPath();
      ctx.arc(center + Math.cos(a) * pegRing, center + Math.sin(a) * pegRing, pegRadius, 0, Math.PI * 2);
      ctx.fill();
      if (pegRadius > 2) ctx.stroke();
    }
  }

  // 6. The hub in the middle.
  const hubRadius = radius * 0.12;
  ctx.beginPath();
  ctx.arc(center, center, hubRadius, 0, Math.PI * 2);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.02);
  ctx.strokeStyle = night;
  ctx.stroke();

  if (isPlaceholder) {
    ctx.fillStyle = night;
    ctx.font = `900 ${Math.round(hubRadius * 1.3)}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', center, center + hubRadius * 0.06);
  }
}

// Draw the highlight for segment k (or a list of segments): the rest of the
// wheel dimmed, the winners' wedges left bright with a gold outline.
// It sits inside the spinning disc, so it lines up with the face.
function drawShade(k) {
  if (!shadeCanvas || wheelSize <= 0) return;
  highlighted = k;
  paintWheelShade(shadeCanvas, wheelSize, wheelNames.length, k);
}

// Paint the winner highlight for segment k (a number, or a list of segment
// numbers) of an n-segment wheel onto a canvas of `size` CSS pixels.
export function paintWheelShade(canvas, size, n, k) {
  const ctx = prepareCanvas(canvas, size);
  const center = size / 2;
  const radius = size / 2;
  const faceRadius = radius - Math.max(6, radius * 0.06);
  const segment = segmentAngle(n);
  const segments = Array.isArray(k) ? k : [k];

  // All the winners' wedges as one path.
  const wedge = () => {
    ctx.beginPath();
    for (const s of segments) {
      ctx.moveTo(center, center);
      ctx.arc(center, center, faceRadius, toCanvas(s * segment), toCanvas((s + 1) * segment));
      ctx.closePath();
    }
  };

  // Dim the whole face...
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = cssToken('--night');
  ctx.beginPath();
  ctx.arc(center, center, faceRadius, 0, Math.PI * 2);
  ctx.fill();

  // ...then cut the winners' wedges back out of the dimming.
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  wedge();
  ctx.fill();

  // Gold outline around each winner's wedge.
  ctx.globalCompositeOperation = 'source-over';
  wedge();
  ctx.strokeStyle = cssToken('--gold');
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// Remove the winner highlight (used before showing a new list or spin).
function clearShade() {
  highlighted = null;
  if (!shadeCanvas) return;
  gsap.killTweensOf(shadeCanvas);
  shadeCanvas.style.opacity = '0';
  shadeCanvas.getContext('2d').clearRect(0, 0, shadeCanvas.width, shadeCanvas.height);
}

// Make the wheel a square that fits the stage box, and redraw it at that size.
function resize(entries) {
  const box = entries[0].contentRect;
  const size = Math.floor(Math.min(box.width, box.height) * 0.94);
  if (size <= 0 || size === wheelSize) return;

  wheelSize = size;
  root.style.width = `${size}px`;
  root.style.height = `${size}px`;
  // Redraw at the new size. The rotation is an angle, so a resize (even
  // mid-spin) never moves where the wheel will stop.
  drawFace();
  if (highlighted !== null) drawShade(highlighted);
}

// ---------- Spin ----------

// A peg hit the flapper: swing its tip sideways and let it spring back.
// The wheel turns clockwise, so the rim at the top moves right and pushes
// the tip right (a negative rotation around the flapper's top pin).
function kickFlapper(reducedMotion) {
  const now = performance.now();
  if (now - lastKickAt < MIN_KICK_GAP_MS) return;
  lastKickAt = now;

  // Every pointer is a whole number of segments from the first, so they all
  // meet a peg at the same moment and kick together.
  flapperTween = gsap.fromTo(
    flappers,
    { rotation: reducedMotion ? -6 : -22 },
    {
      rotation: 0,
      duration: reducedMotion ? 0.2 : 0.35,
      ease: reducedMotion ? 'power1.out' : 'elastic.out(1, 0.35)',
      overwrite: true,
    }
  );
}

// Put `count` pointers on the rim, as evenly spaced as the segments allow.
function buildPointers(count) {
  if (!armsBox) return;
  const n = wheelNames.length >= 2 ? wheelNames.length : PLACEHOLDER_SEGMENTS;
  pointerCount = Math.max(1, Math.min(count, n - 1, MAX_ROUND));
  const angles = pointerSegments(n, pointerCount).map((s) => s * segmentAngle(n));
  flapperTween?.kill();
  armsBox.replaceChildren(
    ...angles.map((angle) => {
      const arm = document.createElement('div');
      arm.className = 'wheel__arm';
      if (angle) arm.style.transform = `rotate(${angle}deg)`;
      arm.innerHTML = '<div class="wheel__pointer"><div class="wheel__flapper"></div></div>';
      return arm;
    })
  );
  flappers = [...armsBox.querySelectorAll('.wheel__flapper')];
}

// Spin so that pointer 0 ends inside segment k, then highlight `highlight`
// (segment k, or every winner's segment with several pointers).
function spinTo(k, highlight, { sound, reducedMotion }) {
  const n = wheelNames.length;

  // Where to stop: inside segment k, 5–6 turns on from where the wheel is now.
  const start = rotation;
  const turns = reducedMotion ? REDUCED_TURNS : MIN_TURNS;
  const final = stopRotation(start, k, n, randomOffset(), turns);

  // The slow-down curve, tuned so the last 2 seconds are a crawl.
  const ease = reducedMotion ? 'power2.out' : crawlEase(crawlPower(final - start, crawlDistance(n)));

  let lastSegment = segmentIndexAt(start, n);
  gsap.set(disc, { rotation: start });

  spinTween = gsap.to(disc, {
    rotation: final,
    duration: reducedMotion ? REDUCED_SECONDS : SPIN_SECONDS,
    ease,

    // Each time a new segment reaches the pointer, a peg has just passed it.
    onUpdate: () => {
      rotation = gsap.getProperty(disc, 'rotation');
      const current = segmentIndexAt(rotation, n);
      if (current !== lastSegment) {
        lastSegment = current;
        if (sound) sound.play('tick'); // core/sound.js limits how fast ticks repeat
        kickFlapper(reducedMotion); // the flapper moves even with sound off
      }
    },

    onComplete: () => {
      // Keep the number small for the next spin. Same angle, so nothing moves.
      rotation = normalizeAngle(final);
      gsap.set(disc, { rotation });
      highlightWinner(highlight, reducedMotion);
    },
  });
}

// After the stop: fade in the highlight, hold for a moment, then finish.
function highlightWinner(k, reducedMotion) {
  drawShade(k);
  highlightTimeline = gsap
    .timeline({ onComplete: endPlay })
    .fromTo(shadeCanvas, { opacity: 0 }, { opacity: 1, duration: reducedMotion ? 0.15 : 0.35 })
    .to({}, { duration: HOLD_SECONDS });
}

function endPlay() {
  spinTween = null;
  highlightTimeline = null;
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
}

// ---------- Mode interface ----------

export function mount(target) {
  addStyles();
  container = target;

  root = document.createElement('div');
  root.className = 'wheel';
  root.innerHTML = `
    <div class="wheel__glow" aria-hidden="true"></div>
    <div class="wheel__disc">
      <canvas class="wheel__face" aria-hidden="true"></canvas>
      <canvas class="wheel__next" aria-hidden="true"></canvas>
      <canvas class="wheel__shade" aria-hidden="true"></canvas>
    </div>
    <div class="wheel__arms" aria-hidden="true"></div>
  `;
  disc = root.querySelector('.wheel__disc');
  faceCanvas = root.querySelector('.wheel__face');
  nextCanvas = root.querySelector('.wheel__next');
  shadeCanvas = root.querySelector('.wheel__shade');
  armsBox = root.querySelector('.wheel__arms');

  wheelNames = [];
  wheelSize = 0;
  buildPointers(1);
  container.replaceChildren(root);

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  // Labels use the display font. Redraw once it has loaded, so they never
  // show up in a fallback font.
  document.fonts.load(`700 20px ${cssToken('--font-display')}`).then(() => drawFace());
}

// Show the waiting wheel for this list, with one pointer per winner of the
// next draw. Never picks or stores a winner.
export function preview(names, { winners = 1 } = {}) {
  swapTween?.kill();
  swapTween = null;
  if (nextCanvas) nextCanvas.style.opacity = '0';
  wheelNames = names.length >= 2 ? [...names] : [];
  clearShade();
  // The placeholder never spins, so turn it upright (its "?" would be tilted).
  if (wheelNames.length === 0 && disc) {
    rotation = 0;
    gsap.set(disc, { rotation: 0 });
  }
  buildPointers(winners);
  drawFace();
}

// Spin the wheel and stop with the (already chosen) winner under the pointer.
export function play(names, winner, { sound, reducedMotion = false } = {}) {
  return new Promise((resolve) => {
    finishPlay = resolve;

    // Show exactly this list with one pointer, and clear any old highlight.
    preview(names);

    // Which segment to stop on. Throws if the winner isn't on the wheel,
    // which rejects this Promise; main.js catches and logs it.
    const k = pickSegment(wheelNames, winner);
    spinTo(k, k, { sound, reducedMotion });
  });
}

// The most winners one spin can show.
export function maxWinners() {
  return MAX_ROUND;
}

// Several winners in one spin: reorder the whole wheel at once so winner j
// sits under pointer j, then spin once and highlight them all.
export function playRound(names, winners, { sound, reducedMotion = false } = {}) {
  return new Promise((resolve) => {
    finishPlay = resolve;
    preview(names, { winners: winners.length });

    // Throws if a winner isn't in the list, which rejects this Promise.
    const order = arrangeForWinners(wheelNames, winners);
    const slots = pointerSegments(order.length, winners.length);

    // Show the new order: paint it on the second canvas and fade it in over
    // the old face, all at once. Then it becomes the face.
    paintWheelFace(nextCanvas, wheelSize, order);
    const useNewFace = () => {
      wheelNames = order;
      drawFace();
      nextCanvas.style.opacity = '0';
      swapTween = null;
      spinTo(0, slots, { sound, reducedMotion });
    };
    if (reducedMotion) useNewFace();
    else swapTween = gsap.fromTo(nextCanvas, { opacity: 0 }, { opacity: 1, duration: 0.35, onComplete: useNewFace });
  });
}
export function destroy() {
  swapTween?.kill();
  swapTween = null;
  spinTween?.kill();
  flapperTween?.kill();
  highlightTimeline?.kill();
  if (shadeCanvas) gsap.killTweensOf(shadeCanvas);
  // Never leave main.js waiting on a play() that can no longer finish.
  endPlay();
  flapperTween = null;
  rotation = 0;
  highlighted = null;
  lastKickAt = 0;

  resizeObserver?.disconnect();
  resizeObserver = null;
  root?.remove();
  root = null;
  disc = null;
  faceCanvas = null;
  nextCanvas = null;
  shadeCanvas = null;
  armsBox = null;
  flappers = [];
  pointerCount = 1;
  container = null;
  wheelNames = [];
  wheelSize = 0;
  removeStyles();
}
