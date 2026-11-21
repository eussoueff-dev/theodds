// Roulette mode: the rotor spins clockwise while a ball races the other way
// around the track, slows, drops, clatters over the frets and settles in
// the winner's pocket.
//
// FAIRNESS: this mode never chooses anyone. It receives the winner that
// core/picker.js has already chosen, makes sure that name is in a pocket,
// and plans the ball's path so it always ends in that pocket. The bounces
// are scripted, not simulated. Math.random() is only used for looks: which
// other names fill the pockets, their order, and the bounces.
//
// Mode interface (see structure.md):
//   mount(container)
//   preview(names)                 optional: show the waiting wheel for this list
//   play(names, winner, options) -> Promise, resolves when the reveal ends
//   destroy()
//
// Angles: degrees, clockwise from 12 o'clock, like CSS rotate().
// The rotor is turned to r. The ball's angle *relative to the rotor* is psi,
// so on screen the ball is at r + psi, and it is in pocket floor(psi / 10).

// Pure angle helpers shared with Wheel (plain functions; importing them does
// not mount the Wheel or add its styles).
import { gsap } from 'gsap';
import { normalizeAngle, fitLabel, MIN_LABEL_PX } from './wheel.js';

// ---------- Settings ----------

export const POCKETS = 36; // a classic 37-pocket wheel without the green zero
export const POCKET_ANGLE = 360 / POCKETS; // 10 degrees

// The wheel's layout, as fractions of its radius (outside to inside):
//   1.00-0.94  gold rim          0.94-0.80  ball track      0.80-0.74  bowl, deflectors at 0.77
//   0.74-0.45  name band         0.45-0.33  pockets (the ball rests here)   0.33-0  cone and hub
export const RIM_INNER = 0.94;
export const TRACK_INNER = 0.8;
export const DEFLECTOR_RING = 0.77;
export const ROTOR_OUTER = 0.74;
export const NAME_INNER = 0.45;
export const POCKET_INNER = 0.33;

// Ball distance from the center, as a fraction of the wheel's radius.
export const TRACK_RADIUS = 0.87;
export const POCKET_RADIUS = 0.39;

// Timing of the spin, in seconds.
export const DROP_AT = 6.0; // the ball leaves the track ("No more bets")
export const CAPTURE_AT = 8.3; // the ball settles in its pocket
export const MIN_BALL_TURNS = 9; // turns of the ball relative to the rotor

// Where in its pocket the ball rests: near the middle, never on a fret.
const POCKET_JITTER = 0.2; // up to 20% of a pocket either side of the middle

// ---------- Pure helpers (no DOM, unit tested in roulette.test.js) ----------

// A random whole number from 0 to n - 1 (looks only).
const randomIndex = (n, random) => Math.floor(random() * n);

// Shuffle a copy of a list (looks only).
function shuffled(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Arrange a bag of names around the circle so that no two neighbors match
// (including the last pocket next to the first), whenever that is possible.
// Greedy: always place one of the names with the most copies left that is
// different from the pocket before it; then fix the join between the last
// and first pocket with a swap if needed.
function arrangeAround(bag, random) {
  const counts = new Map();
  for (const name of bag) counts.set(name, (counts.get(name) || 0) + 1);

  const placed = [];
  for (let i = 0; i < bag.length; i++) {
    const previous = placed[i - 1];
    const first = placed[0];
    const isLast = i === bag.length - 1;

    let choices = [...counts.keys()].filter((name) => counts.get(name) > 0 && name !== previous);
    if (isLast && choices.some((name) => name !== first)) choices = choices.filter((name) => name !== first);
    if (choices.length === 0) choices = [...counts.keys()].filter((name) => counts.get(name) > 0); // impossible to avoid

    const most = Math.max(...choices.map((name) => counts.get(name)));
    const best = choices.filter((name) => counts.get(name) === most);
    const pick = best[randomIndex(best.length, random)];
    placed.push(pick);
    counts.set(pick, counts.get(pick) - 1);
  }

  // The greedy pass gives a natural, well-mixed wheel and almost always
  // works. When it doesn't (tight cases, like one name filling half the
  // wheel), use the interleave method, which always works when it can.
  if (!hasMatchingNeighbors(placed)) return placed;
  const interleaved = interleaveAround(bag, random);
  return hasMatchingNeighbors(interleaved) ? placed : interleaved;
}

// True if any two neighbors around the circle (including last and first) match.
function hasMatchingNeighbors(circle) {
  return circle.length > 1 && circle.some((name, i) => name === circle[(i + 1) % circle.length]);
}

// The interleave method: put the names with the most copies first, fill
// every other pocket with them (0, 2, 4...), then the gaps (1, 3, 5...).
// No two neighbors can match as long as no name fills more than half the
// pockets. Then turn the whole circle by a random amount (looks only).
function interleaveAround(bag, random) {
  const counts = new Map();
  for (const name of bag) counts.set(name, (counts.get(name) || 0) + 1);
  const groups = shuffled([...counts.keys()], random).sort((a, b) => counts.get(b) - counts.get(a));
  const ordered = groups.flatMap((name) => new Array(counts.get(name)).fill(name));

  const slots = [];
  for (let i = 0; i < bag.length; i += 2) slots.push(i);
  for (let i = 1; i < bag.length; i += 2) slots.push(i);

  const circle = new Array(bag.length);
  ordered.forEach((name, n) => (circle[slots[n]] = name));
  const turn = randomIndex(bag.length, random);
  return circle.map((_, i) => circle[(i + turn) % circle.length]);
}

// Fill the 36 pockets with names from the list.
// - 36 or more names: a random sample, each entry at most once.
// - Fewer: every name, repeated as evenly as possible.
// - If a winner is given, its name is always in, and winnerPocket is one
//   pocket showing it (chosen at random among them, looks only).
// - Fewer than 2 names: blank pockets (the waiting placeholder).
// Returns { pockets: string[36], winnerPocket: number (-1 if no winner) }.
export function buildPockets(names, winner = null, random = Math.random) {
  if (names.length < 2) return { pockets: new Array(POCKETS).fill(''), winnerPocket: -1 };

  const winnerIndexes = names.map((name, i) => (name === winner ? i : -1)).filter((i) => i >= 0);
  if (winner !== null && winnerIndexes.length === 0) {
    throw new Error(`The winner "${winner}" is not in the list.`);
  }

  let bag;
  if (names.length >= POCKETS) {
    // A sample of entries (by position, so each entry is used at most once).
    let indexes = names.map((_, i) => i);
    let chosen = [];
    if (winner !== null) {
      const winnerIndex = winnerIndexes[randomIndex(winnerIndexes.length, random)];
      chosen.push(winnerIndex);
      indexes = indexes.filter((i) => i !== winnerIndex);
    }
    chosen = chosen.concat(shuffled(indexes, random).slice(0, POCKETS - chosen.length));
    bag = chosen.map((i) => names[i]);
  } else {
    // Every entry, repeated as evenly as possible: some entries get one more copy.
    const base = Math.floor(POCKETS / names.length);
    const extra = POCKETS % names.length;
    const getsExtra = new Set(shuffled(names.map((_, i) => i), random).slice(0, extra));
    bag = [];
    names.forEach((name, i) => {
      const copies = base + (getsExtra.has(i) ? 1 : 0);
      for (let c = 0; c < copies; c++) bag.push(name);
    });
  }

  const pockets = arrangeAround(bag, random);
  let winnerPocket = -1;
  if (winner !== null) {
    const matching = pockets.map((name, i) => (name === winner ? i : -1)).filter((i) => i >= 0);
    winnerPocket = matching[randomIndex(matching.length, random)];
  }
  return { pockets, winnerPocket };
}

// Red for even pockets, black for odd. With 36 pockets this alternates all
// the way round, including pocket 35 next to pocket 0.
export function pocketColor(i) {
  return i % 2 === 0 ? 'red' : 'black';
}

// Which pocket the ball is in, from its angle relative to the rotor.
export function pocketAt(psi) {
  return Math.min(POCKETS - 1, Math.floor(normalizeAngle(psi) / POCKET_ANGLE));
}

// Where in pocket k the ball comes to rest: near the middle, a little to
// either side (looks only), never close to a fret.
export function targetAngle(k, random = Math.random) {
  const jitter = (random() * 2 - 1) * POCKET_JITTER;
  return (k + 0.5 + jitter) * POCKET_ANGLE;
}

// How far the ball travels counter-clockwise relative to the rotor, so that
// it ends exactly at `target`: at least minTurns turns, less than one more.
//   start - D = target (mod 360)   ->   D = start - target (mod 360), plus whole turns
export function relativeTravel(start, target, minTurns = MIN_BALL_TURNS) {
  return minTurns * 360 + normalizeAngle(start - target);
}

// The value of a list of keyframes [{ at, value }] at time t, easing
// smoothly (slow in, slow out) between neighbors. Before the first key it
// holds the first value; after the last, the last value.
export function valueAt(keys, t) {
  if (t <= keys[0].at) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (t <= b.at) {
      const p = b.at === a.at ? 1 : (t - a.at) / (b.at - a.at);
      const smooth = p * p * (3 - 2 * p);
      return a.value + (b.value - a.value) * smooth;
    }
  }
  return keys[keys.length - 1].value;
}

// Plan the ball's drop: when it hits a deflector, how many frets it hops
// over, and how big each hop is. Different every spin (looks only), but it
// always starts on the track, ends at the pocket ring at CAPTURE_AT, and
// ends with zero wobble, so it lands exactly where relativeTravel aims.
//
// Returns:
//   radius:  keyframes for the distance from the center (fraction of radius)
//   wobble:  keyframes for the extra back-and-forth angle (degrees)
//   hits:    times (seconds) of every deflector and fret hit, for the clack sound
export function ballPlan(random = Math.random) {
  const between = (low, high) => low + random() * (high - low);

  // Off the track, down onto a deflector, bounced back out a little.
  const deflectorAt = between(DROP_AT + 0.3, DROP_AT + 0.5);
  const radius = [
    { at: 0, value: TRACK_RADIUS },
    { at: DROP_AT, value: TRACK_RADIUS },
    { at: deflectorAt, value: DEFLECTOR_RING },
    { at: deflectorAt + 0.15, value: DEFLECTOR_RING + 0.03 },
  ];
  const wobble = [{ at: deflectorAt + 0.15, value: 0 }];
  const hits = [deflectorAt];

  // Hops over the frets, each one smaller, spread over the time left.
  const hopCount = 2 + randomIndex(3, random); // 2, 3 or 4
  const hopStart = deflectorAt + 0.35;
  const hopEnd = CAPTURE_AT - 0.25;
  const gap = (hopEnd - hopStart) / hopCount;
  let direction = random() < 0.5 ? 1 : -1;

  for (let h = 0; h < hopCount; h++) {
    const at = hopStart + gap * h + between(0, gap * 0.4);
    const fade = 1 - h / hopCount; // later hops are smaller
    const top = DEFLECTOR_RING + 0.03;
    const ringBase = top - (top - POCKET_RADIUS) * ((h + 1) / (hopCount + 1));
    radius.push({ at: at - 0.08, value: ringBase });
    radius.push({ at, value: ringBase + 0.035 * fade }); // up over the fret
    wobble.push({ at, value: direction * between(4, 7) * fade });
    hits.push(at);
    direction = -direction;
  }

  radius.push({ at: CAPTURE_AT, value: POCKET_RADIUS });
  wobble.push({ at: CAPTURE_AT, value: 0 });
  return { radius, wobble, hits };
}

// The smallest pocket label on smaller stages (laptops and tablets), below
// Wheel's usual MIN_LABEL_PX. Smaller than this, the names are hidden.
export const SMALL_LABEL_PX = 11;

// Font size (CSS px) for the names on a wheel of this radius, or null when
// it would be too small to read (for example on a phone).
// Names run along the radius in the name band, so the size is limited by the
// width of a pocket in the middle of the band.
//   Big wheels (1080p projector): 5.5% of the radius, at least MIN_LABEL_PX.
//   Smaller wheels (1366x768 laptops, tablets): SMALL_LABEL_PX, as long as
//   that still leaves room around the text inside the pocket.
export function pocketLabelSize(radius) {
  const middle = ((ROTOR_OUTER + NAME_INNER) / 2) * radius;
  const pocketWidth = (2 * Math.PI * middle) / POCKETS;
  const size = Math.min(0.62 * pocketWidth, 0.055 * radius);
  if (size >= MIN_LABEL_PX) return Math.floor(size);
  const small = Math.min(0.6 * pocketWidth, Math.max(size, SMALL_LABEL_PX));
  return small >= SMALL_LABEL_PX ? Math.floor(small) : null;
}

// ---------- Styles (added on mount, removed on destroy) ----------

const STYLE_ID = 'roulette-mode-styles';

const CSS = `
/* The whole mode: the croupier's call on top, the wheel below. */
.roulette {
  align-self: stretch;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: var(--space-2);
  width: 100%;
  height: 100%;
  min-height: 0;
}

/* "Place your bets" / "No more bets". A fixed height, so the wheel never jumps
   when the text changes. Only its opacity is animated. */
.roulette__call {
  min-height: 1.15em;
  margin: 0;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: var(--step-3);
  line-height: 1.15;
  text-align: center;
  color: var(--gold);
  text-shadow: 0 0 22px var(--gold-glow);
}

/* The area the wheel is fitted into. */
.roulette__area {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 0;
}

/* The wheel's size is set by JS, always a square. It is placed absolutely
   (centered with auto margins) so its size can never push the area bigger:
   the area is measured to size the wheel, and must not depend on it. */
.roulette__wheel {
  position: absolute;
  inset: 0;
  margin: auto;
}

.roulette__bowl,
.roulette__face,
.roulette__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

/* The spinning rotor. Only its transform changes. */
.roulette__rotor {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  will-change: transform;
}

.roulette__shade {
  opacity: 0;
}

/* The ball hangs off an "arm" at the center: rotating the arm sets the
   ball's angle, and moving the ball out along it sets its distance. */
.roulette__arm {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  z-index: 2;
  will-change: transform;
}

.roulette__ball {
  position: absolute;
  width: var(--ball, 20px);
  height: var(--ball, 20px);
  left: calc(var(--ball, 20px) / -2);
  top: calc(var(--ball, 20px) / -2);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #ffffff 0 18%, var(--chalk) 40%, #9aa3bd 100%);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.7);
  will-change: transform;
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

let root = null; // the .roulette element
let area = null; // the box the wheel is fitted into
let wheel = null; // the square wheel
let bowlCanvas = null; // rim, track, deflectors (never moves)
let rotor = null; // the spinning part
let faceCanvas = null; // pockets, names, frets, hub
let shadeCanvas = null; // winner highlight (Task 4)
let arm = null; // sets the ball's angle
let ball = null; // the ball
let callEl = null; // the croupier's call
let resizeObserver = null;

let pockets = new Array(POCKETS).fill(''); // the 36 names on the rotor right now
let wheelSize = 0; // CSS pixels
let rotorAngle = 0; // where the rotor is turned to (kept between spins)
let ballAngle = -30; // the ball's angle on screen, while waiting
let ballRadius = TRACK_RADIUS; // the ball's distance from the center (fraction)

// ---------- Drawing ----------

// Read a theme token, for example cssToken('--gold') -> '#ffc531'.
function cssToken(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Our angle (degrees clockwise from 12 o'clock) as a canvas angle (radians from 3 o'clock).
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

// A filled ring between two radii.
function ring(ctx, center, outer, inner, fill) {
  ctx.beginPath();
  ctx.arc(center, center, outer, 0, Math.PI * 2);
  ctx.arc(center, center, inner, 0, Math.PI * 2, true);
  ctx.fillStyle = fill;
  ctx.fill();
}

// A thin circle line.
function circleLine(ctx, center, radius, color, width) {
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

// The parts that never move: the gold rim, the ball track and the bowl with
// its 8 diamond deflectors. Drawn once per size.
function drawBowl() {
  if (!bowlCanvas || wheelSize <= 0) return;
  const size = wheelSize;
  const ctx = prepareCanvas(bowlCanvas, size);
  const c = size / 2;
  const R = size / 2;
  const gold = cssToken('--gold');

  // Rim: dark with two gold edges.
  ring(ctx, c, R, R * RIM_INNER, cssToken('--stand'));
  circleLine(ctx, c, R - 1.5, gold, 3);
  circleLine(ctx, c, R * RIM_INNER, gold, 2);

  // Ball track: a lighter ring with a soft shadow along its inner edge.
  ring(ctx, c, R * RIM_INNER, R * TRACK_INNER, cssToken('--stand-2'));
  const shadow = ctx.createRadialGradient(c, c, R * TRACK_INNER, c, c, R * (TRACK_INNER + 0.05));
  shadow.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ring(ctx, c, R * (TRACK_INNER + 0.05), R * TRACK_INNER, shadow);

  // Bowl slope between the track and the rotor.
  ring(ctx, c, R * TRACK_INNER, R * ROTOR_OUTER, cssToken('--stand'));

  // 8 gold diamond deflectors.
  ctx.fillStyle = gold;
  for (let i = 0; i < 8; i++) {
    const a = toCanvas(i * 45 + 22.5);
    const x = c + Math.cos(a) * R * DEFLECTOR_RING;
    const y = c + Math.sin(a) * R * DEFLECTOR_RING;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    const long = R * 0.03;
    const wide = R * 0.012;
    ctx.beginPath();
    ctx.moveTo(-wide, 0);
    ctx.lineTo(0, -long);
    ctx.lineTo(wide, 0);
    ctx.lineTo(0, long);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// The rotor: 36 red and black pockets with names, gold frets, the cone and
// the hub. Drawn once per list or size (the spin only rotates the picture).
function drawFace() {
  if (!faceCanvas || wheelSize <= 0) return;
  const size = wheelSize;
  const ctx = prepareCanvas(faceCanvas, size);
  const c = size / 2;
  const R = size / 2;
  const gold = cssToken('--gold');
  const night = cssToken('--night');
  const colors = { red: cssToken('--roulette-red'), black: cssToken('--roulette-black') };

  // Pockets: red and black wedges from the cone out to the rotor's edge.
  for (let i = 0; i < POCKETS; i++) {
    ctx.beginPath();
    ctx.arc(c, c, R * ROTOR_OUTER, toCanvas(i * POCKET_ANGLE), toCanvas((i + 1) * POCKET_ANGLE));
    ctx.arc(c, c, R * POCKET_INNER, toCanvas((i + 1) * POCKET_ANGLE), toCanvas(i * POCKET_ANGLE), true);
    ctx.closePath();
    ctx.fillStyle = colors[pocketColor(i)];
    ctx.fill();
  }

  // The inner pocket area is a little darker, so it reads as the place the ball sits.
  ring(ctx, c, R * NAME_INNER, R * POCKET_INNER, 'rgba(0, 0, 0, 0.35)');

  // Gold frets between pockets, and gold rings at the edges of each band.
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(1, R * 0.006);
  ctx.beginPath();
  for (let i = 0; i < POCKETS; i++) {
    const a = toCanvas(i * POCKET_ANGLE);
    ctx.moveTo(c + Math.cos(a) * R * POCKET_INNER, c + Math.sin(a) * R * POCKET_INNER);
    ctx.lineTo(c + Math.cos(a) * R * ROTOR_OUTER, c + Math.sin(a) * R * ROTOR_OUTER);
  }
  ctx.stroke();
  circleLine(ctx, c, R * ROTOR_OUTER, gold, Math.max(2, R * 0.01));
  circleLine(ctx, c, R * NAME_INNER, gold, Math.max(1.5, R * 0.006));
  circleLine(ctx, c, R * POCKET_INNER, gold, Math.max(2, R * 0.008));

  // Names, along each pocket's center line in the name band.
  const fontSize = pocketLabelSize(R);
  if (fontSize && pockets.some((name) => name !== '')) {
    ctx.font = `700 ${fontSize}px ${cssToken('--font-display')}`;
    ctx.fillStyle = cssToken('--chalk');
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const end = R * (ROTOR_OUTER - 0.02);
    const room = R * (ROTOR_OUTER - NAME_INNER - 0.03);
    const measure = (text) => ctx.measureText(text).width;
    for (let i = 0; i < POCKETS; i++) {
      if (!pockets[i]) continue;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(toCanvas((i + 0.5) * POCKET_ANGLE));
      ctx.fillText(fitLabel(pockets[i], room, measure), end, 0);
      ctx.restore();
    }
  }

  // The cone: dark navy with 8 gold spokes, then the gold hub with a turret.
  ring(ctx, c, R * POCKET_INNER, R * 0.12, cssToken('--stand-2'));
  ctx.strokeStyle = gold;
  ctx.lineWidth = Math.max(1.5, R * 0.008);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = toCanvas(i * 45);
    ctx.moveTo(c + Math.cos(a) * R * 0.12, c + Math.sin(a) * R * 0.12);
    ctx.lineTo(c + Math.cos(a) * R * (POCKET_INNER - 0.02), c + Math.sin(a) * R * (POCKET_INNER - 0.02));
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c, c, R * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, R * 0.05, 0, Math.PI * 2);
  ctx.fillStyle = night;
  ctx.fill();
  circleLine(ctx, c, R * 0.05, gold, Math.max(1.5, R * 0.006));
}

// ---------- Keeping the waiting wheel steady ----------
// The waiting wheel is rebuilt only when it has to be, so it doesn't
// reshuffle on every keystroke while the host is typing names.

let previewNames = []; // the list the waiting wheel was last built for

function sameList(a, b) {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

// With 36 or more names the wheel shows a sample. Keep it as long as every
// name in it is still on the list (counting duplicates).
function sampleStillValid(names) {
  if (pockets.every((name) => name === '')) return false;
  const left = new Map();
  for (const name of names) left.set(name, (left.get(name) || 0) + 1);
  for (const name of pockets) {
    if (!left.get(name)) return false;
    left.set(name, left.get(name) - 1);
  }
  return true;
}

// Put the ball at an angle (degrees on screen) and a distance (fraction of radius).
function placeBall(angle, radius) {
  ballAngle = angle;
  ballRadius = radius;
  if (!arm) return;
  gsap.set(arm, { rotation: angle });
  gsap.set(ball, { y: -radius * (wheelSize / 2) });
}

// Fit the wheel into its area as a square, and redraw everything at that size.
function resize(entries) {
  const box = entries[0].contentRect;
  const size = Math.floor(Math.min(box.width, box.height) * 0.96);
  if (size <= 0 || size === wheelSize) return;

  wheelSize = size;
  wheel.style.width = `${size}px`;
  wheel.style.height = `${size}px`;
  wheel.style.setProperty('--ball', `${Math.max(8, Math.round(size * 0.034))}px`);
  drawBowl();
  drawFace();
  if (highlighted !== null) drawShade(highlighted);
  placeBall(ballAngle, ballRadius); // the ball keeps its place at the new size
}

// ---------- Mode interface ----------

export function mount(container) {
  addStyles();

  root = document.createElement('div');
  root.className = 'roulette';
  root.innerHTML = `
    <p class="roulette__call" aria-live="polite"></p>
    <div class="roulette__area">
      <div class="roulette__wheel" aria-hidden="true">
        <canvas class="roulette__bowl"></canvas>
        <div class="roulette__rotor">
          <canvas class="roulette__face"></canvas>
          <canvas class="roulette__shade"></canvas>
        </div>
        <div class="roulette__arm"><div class="roulette__ball"></div></div>
      </div>
    </div>
  `;
  area = root.querySelector('.roulette__area');
  wheel = root.querySelector('.roulette__wheel');
  bowlCanvas = root.querySelector('.roulette__bowl');
  rotor = root.querySelector('.roulette__rotor');
  faceCanvas = root.querySelector('.roulette__face');
  shadeCanvas = root.querySelector('.roulette__shade');
  arm = root.querySelector('.roulette__arm');
  ball = root.querySelector('.roulette__ball');
  callEl = root.querySelector('.roulette__call');

  pockets = new Array(POCKETS).fill('');
  previewNames = [];
  wheelSize = 0;
  gsap.set(rotor, { rotation: rotorAngle });
  container.replaceChildren(root);

  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(area);

  // Names use the display font. Redraw once it has loaded.
  document.fonts.load(`700 20px ${cssToken('--font-display')}`).then(() => drawFace());
}

// Show the waiting wheel for this list: names in the pockets, the ball
// resting on the track, and "Place your bets". Never picks or stores a winner.
export function preview(names) {
  if (!root) return;
  if (!sameList(names, previewNames) && !(names.length >= POCKETS && sampleStillValid(names))) {
    pockets = buildPockets(names).pockets;
  }
  previewNames = [...names];
  clearShade();
  drawFace();

  // After a spin, the croupier takes the ball out of the pocket and puts it
  // back on the track (a short glide, unless it is already there).
  if (ballRadius < TRACK_RADIUS - 0.001) {
    const glide = { rho: ballRadius };
    gsap.to(glide, {
      rho: TRACK_RADIUS,
      duration: 0.6,
      ease: 'power2.inOut',
      onUpdate: () => placeBall(ballAngle, glide.rho),
    });
  } else {
    placeBall(ballAngle, TRACK_RADIUS);
  }

  callEl.textContent = 'Place your bets';
  gsap.to(callEl, { opacity: 1, duration: 0.3 });
}

// ---------- The spin ----------

const ROTOR_TURNS = 3; // the rotor turns this far clockwise during a spin
const ROTOR_STOP_AT = 9.8; // seconds: the rotor comes to rest
const HOLD_SECONDS = 0.6; // pause on the highlighted pocket before the winner screen

// Reduced motion: short and calm.
const CALM = { rotorTurns: 1, rotorStopAt: 2.4, captureAt: 2.2, ballTurns: 2 };

const rotorEase = gsap.parseEase('power2.out');
const ballEase = gsap.parseEase('power3.out'); // relative speed reaches 0 exactly at capture

let spinTimeline = null; // the running spin (and its highlight)
let finishPlay = null; // resolves the current play() Promise
let spinSound = null; // the sound helper of the current spin (to stop the roll loop)
let highlighted = null; // pocket shown in the highlight, or null

// Draw the highlight for pocket k: every other pocket dimmed, pocket k left
// bright with a gold outline. It sits inside the rotor, so it turns with it.
function drawShade(k) {
  if (!shadeCanvas || wheelSize <= 0) return;
  highlighted = k;
  const size = wheelSize;
  const ctx = prepareCanvas(shadeCanvas, size);
  const c = size / 2;
  const R = size / 2;
  const wedge = () => {
    ctx.beginPath();
    ctx.arc(c, c, R * ROTOR_OUTER, toCanvas(k * POCKET_ANGLE), toCanvas((k + 1) * POCKET_ANGLE));
    ctx.arc(c, c, R * POCKET_INNER, toCanvas((k + 1) * POCKET_ANGLE), toCanvas(k * POCKET_ANGLE), true);
    ctx.closePath();
  };

  ctx.globalAlpha = 0.65;
  ring(ctx, c, R * ROTOR_OUTER, R * POCKET_INNER, cssToken('--night'));
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  wedge();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  wedge();
  ctx.strokeStyle = cssToken('--gold');
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function clearShade() {
  highlighted = null;
  if (!shadeCanvas) return;
  gsap.killTweensOf(shadeCanvas);
  shadeCanvas.style.opacity = '0';
  shadeCanvas.getContext('2d').clearRect(0, 0, shadeCanvas.width, shadeCanvas.height);
}

// Relabel all 36 pockets at once (36+ names): the old names fade out over
// the new ones, so no single pocket ever changes on its own.
function crossfadeFace() {
  const old = document.createElement('canvas');
  old.className = 'roulette__face';
  old.width = faceCanvas.width;
  old.height = faceCanvas.height;
  old.getContext('2d').drawImage(faceCanvas, 0, 0);
  rotor.insertBefore(old, shadeCanvas);
  drawFace();
  gsap.to(old, { opacity: 0, duration: 0.25, onComplete: () => old.remove() });
}

// Show a croupier call: fade it in, or (with no text) fade it out.
function call(timeline, at, text, calm) {
  if (text) timeline.call(() => (callEl.textContent = text), null, at);
  timeline.to(callEl, { opacity: text ? 1 : 0, duration: calm ? 0 : 0.3 }, at);
}

function endPlay() {
  spinTimeline = null;
  const resolve = finishPlay;
  finishPlay = null;
  if (resolve) resolve();
}

// Spin the rotor, race the ball, drop it, and land it in the (already
// chosen) winner's pocket.
export function play(names, winner, { sound, reducedMotion = false } = {}) {
  if (!names.includes(winner)) {
    return Promise.reject(new Error(`The winner "${winner}" is not on the wheel.`));
  }
  stopSpin();
  clearShade();
  spinSound = sound;

  // 1. Make sure the winner's name is in a pocket, and pick that pocket.
  let k;
  const keepWaitingWheel = names.length < POCKETS && sameList(names, previewNames) && pockets.includes(winner);
  if (keepWaitingWheel) {
    // Every name is already on the wheel: change nothing, just choose which
    // copy of the winner's name the ball lands in (looks only).
    const matching = pockets.map((name, i) => (name === winner ? i : -1)).filter((i) => i >= 0);
    k = matching[Math.floor(Math.random() * matching.length)];
  } else {
    // 36+ names (or a list the wheel wasn't built for): a fresh set of
    // pockets that includes the winner, shown all at once.
    ({ pockets, winnerPocket: k } = buildPockets(names, winner));
    if (faceCanvas && wheelSize > 0 && !reducedMotion) crossfadeFace();
    else drawFace();
  }
  previewNames = [...names];

  // 2. Plan the motion.
  const calm = reducedMotion;
  const rotorStopAt = calm ? CALM.rotorStopAt : ROTOR_STOP_AT;
  const captureAt = calm ? CALM.captureAt : CAPTURE_AT;
  const rotorStart = rotorAngle;
  const rotorTravel = (calm ? CALM.rotorTurns : ROTOR_TURNS) * 360;
  const psiStart = ballAngle - rotorStart; // the ball's angle relative to the rotor, now
  const target = targetAngle(k);
  const ballTravel = relativeTravel(psiStart, target, calm ? CALM.ballTurns : MIN_BALL_TURNS);
  const plan = calm
    ? {
        radius: [
          { at: 0, value: TRACK_RADIUS },
          { at: captureAt, value: POCKET_RADIUS },
        ],
        wobble: [{ at: 0, value: 0 }],
        hits: [],
      }
    : ballPlan();

  // 3. One time value drives everything; each frame works out where the
  //    rotor and the ball are from it.
  const clock = { t: 0 };
  let lastT = 0;
  let lastPsi = psiStart;
  let lastRateAt = 0;

  const frame = () => {
    const t = clock.t;
    const r = rotorStart + rotorTravel * rotorEase(Math.min(1, t / rotorStopAt));
    const psi = psiStart - ballTravel * ballEase(Math.min(1, t / captureAt)) + valueAt(plan.wobble, t);
    const rho = valueAt(plan.radius, t);

    rotorAngle = r;
    gsap.set(rotor, { rotation: r });
    placeBall(r + psi, rho);

    // The roll sound follows the ball's speed relative to the rotor,
    // and fades as the ball drops off the track.
    if (t - lastRateAt > 0.05 && t < captureAt) {
      const speed = Math.abs(psi - lastPsi) / Math.max(0.001, t - lastT); // degrees per second
      sound?.setLoopRate('roll', 0.6 + Math.min(1, speed / 1200));
      sound?.setLoopVolume('roll', t < DROP_AT ? 0.5 : 0.5 * Math.max(0, 1 - (t - DROP_AT) / (captureAt - DROP_AT)));
      lastRateAt = t;
    }
    lastT = t;
    lastPsi = psi;
  };

  return new Promise((resolve) => {
    finishPlay = resolve;
    const tl = gsap.timeline({ onComplete: endPlay });
    spinTimeline = tl;

    tl.to(clock, { t: rotorStopAt, duration: rotorStopAt, ease: 'none', onUpdate: frame }, 0);

    // Sounds.
    if (!calm) tl.call(() => sound?.startLoop('roll'), null, 0);
    for (const at of plan.hits) tl.call(() => sound?.play('clack'), null, at);
    tl.call(
      () => {
        sound?.stopLoop('roll');
        sound?.play('drop');
      },
      null,
      captureAt
    );

    // Croupier calls.
    call(tl, 0, '', calm); // "Place your bets" fades away as the spin starts
    call(tl, calm ? 0.6 : DROP_AT, 'No more bets', calm);
    call(tl, captureAt, '', calm);

    // Highlight the winner's pocket once the rotor stops, hold, then finish.
    tl.call(() => drawShade(k), null, rotorStopAt);
    tl.fromTo(shadeCanvas, { opacity: 0 }, { opacity: 1, duration: calm ? 0.15 : 0.35 }, rotorStopAt);
    tl.to({}, { duration: HOLD_SECONDS });

    // Remember where everything stopped, for the next spin.
    tl.call(() => {
      rotorAngle = normalizeAngle(rotorStart + rotorTravel);
      ballAngle = normalizeAngle(rotorAngle + target);
    });
  });
}

// A copy of the 36 pocket names, in rotor order (for tests and checks only).
export function pocketNames() {
  return [...pockets];
}

// Stop a running spin straight away (used by destroy and before a new spin).
function stopSpin() {
  spinTimeline?.kill();
  spinTimeline = null;
  spinSound?.stopLoop('roll');
  if (callEl) gsap.killTweensOf(callEl);
  endPlay(); // never leave main.js waiting on a play() that can no longer finish
}

export function destroy() {
  stopSpin();
  clearShade();
  spinSound = null;
  resizeObserver?.disconnect();
  resizeObserver = null;
  root?.remove();
  root = area = wheel = bowlCanvas = rotor = faceCanvas = shadeCanvas = arm = ball = callEl = null;
  pockets = new Array(POCKETS).fill('');
  previewNames = [];
  wheelSize = 0;
  rotorAngle = 0;
  ballRadius = TRACK_RADIUS;
  removeStyles();
}
