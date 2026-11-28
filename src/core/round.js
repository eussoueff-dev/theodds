// Picking several winners in one draw (a "round"), for Wheel and Crate.
//
// FAIRNESS: every winner is chosen with pickWinner from core/picker.js,
// one after another, each time from the entries not picked yet. That is
// exactly the same as running N separate draws with "remove winner" on:
// at every step, each remaining entry has the same chance. All winners are
// decided here, before any animation starts. core/picker.js is not changed.

import { pickWinner } from './picker.js';

// The most winners one round can have.
export const MAX_ROUND = 10;

// How many winners a round can have with this many entries: at most
// MAX_ROUND, and always at least 2 entries left on the wheel for the last
// spin (so entries - 1). 0 if there are fewer than 2 entries.
export function roundLimit(entryCount) {
  return Math.max(0, Math.min(MAX_ROUND, entryCount - 1));
}

// Pick n different entries, one after another.
// Returns [{ name, index }] in pick order, where index is the entry's
// position in the ORIGINAL names list (so removal takes exactly that entry,
// even when a name is listed twice).
// n is kept between 1 and roundLimit(names.length).
// `pick` is pickWinner; tests can pass a fake to check what it is given.
export function pickRound(names, n, pick = pickWinner) {
  if (!Array.isArray(names) || names.length < 2) {
    throw new Error('Need at least 2 names to draw.');
  }
  const size = Math.min(Math.max(1, Math.floor(n) || 1), roundLimit(names.length));

  // Original positions of the entries still in the draw.
  let positions = names.map((_, i) => i);
  const winners = [];

  for (let k = 0; k < size; k++) {
    const remaining = positions.map((i) => names[i]);
    const { index } = pick(remaining); // fair pick among the entries left
    const original = positions[index];
    winners.push({ name: names[original], index: original });
    positions = positions.filter((_, j) => j !== index); // that entry can't win again this round
  }
  return winners;
}

// Keep the host's chosen number of winners inside the limits:
// at least 1, at most modeMax (what the mode can show at once), and at most
// roundLimit(entryCount). Always at least 1, so the control shows a number
// even with a short list.
export function clampWinners(n, entryCount, modeMax = MAX_ROUND) {
  const whole = Math.floor(Number(n)) || 1;
  const limit = Math.max(1, Math.min(modeMax, roundLimit(entryCount)));
  return Math.min(Math.max(1, whole), limit);
}

// "1 winner", "3 winners".
export function winnersLabel(n) {
  return n === 1 ? '1 winner' : `${n} winners`;
}