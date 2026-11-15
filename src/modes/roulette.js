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
import { normalizeAngle } from './wheel.js';

// ---------- Settings ----------

export const POCKETS = 36; // a classic 37-pocket wheel without the green zero
export const POCKET_ANGLE = 360 / POCKETS; // 10 degrees

// Ball distance from the center, as a fraction of the wheel's radius.
export const TRACK_RADIUS = 0.86;
export const POCKET_RADIUS = 0.56;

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

  // Fix the join between the last and the first pocket if they match.
  const last = placed.length - 1;
  if (placed.length > 2 && placed[last] === placed[0]) {
    for (let j = 1; j < last - 1; j++) {
      const swapOk =
        placed[j] !== placed[0] && // new last differs from the first
        placed[j] !== placed[last - 1] && // and from its new left neighbor
        placed[last] !== placed[j - 1] && // the moved name differs from its new neighbors
        placed[last] !== placed[j + 1];
      if (swapOk) {
        [placed[j], placed[last]] = [placed[last], placed[j]];
        break;
      }
    }
  }
  return placed;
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
    { at: deflectorAt, value: 0.74 },
    { at: deflectorAt + 0.15, value: 0.79 },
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
    const ringBase = 0.79 - (0.79 - POCKET_RADIUS) * ((h + 1) / (hopCount + 1));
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
