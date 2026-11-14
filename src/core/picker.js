// The fair core of The Odds.
//
// Everything here is plain JavaScript with no DOM and no animation,
// so it can be unit tested and every mode can share it.
//
// FAIRNESS RULE: the winner is chosen here, before any animation starts,
// with crypto.getRandomValues and rejection sampling. Modes only reveal
// the winner they are given. Never use Math.random() to pick a winner.

// ---------- Name parsing ----------

// Turn pasted text into a list of names:
// one name per line, spaces trimmed, empty lines dropped.
// Works with Windows (\r\n), Unix (\n) and old Mac (\r) line endings.
// Duplicate names are kept, so a name listed twice gets two chances.
export function parseNames(text) {
  if (typeof text !== 'string') return [];

  return text
    .split(/\r\n|\n|\r/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

// Read the first column of a CSV file as names.
// - Cells may be wrapped in double quotes. Commas inside quotes stay part of the name.
// - Two double quotes inside a quoted cell ("") mean one literal quote.
// - Empty rows and rows with an empty first cell are dropped.
// - The first row is treated as a name like any other (no header detection).
export function parseCsv(text) {
  if (typeof text !== 'string') return [];

  // Excel often adds an invisible "byte order mark" at the start. Drop it.
  const source = text.replace(/^\uFEFF/, '');

  const names = [];
  let firstCell = ''; // text of the first column on the current row
  let column = 0; // which column we are in on the current row
  let inQuotes = false; // are we inside a "quoted cell"?
  let atCellStart = true; // nothing but spaces seen yet in this cell?

  // Called at the end of every row: keep the first cell if it has text.
  function endRow() {
    // A quoted cell can contain line breaks. Squash all whitespace to single
    // spaces so every name fits on one line in the name box.
    const name = firstCell.replace(/\s+/g, ' ').trim();
    if (name !== '') names.push(name);
    firstCell = '';
    column = 0;
    atCellStart = true;
  }

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        // "" inside quotes is an escaped quote character.
        if (column === 0) firstCell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else if (column === 0) {
        firstCell += char;
      }
      continue;
    }

    if (char === '"' && atCellStart) {
      // A quote at the start of a cell opens a quoted cell.
      // A quote anywhere else (like 27" monitor) is just a character.
      inQuotes = true;
      atCellStart = false;
    } else if (char === ',') {
      column++;
      atCellStart = true;
    } else if (char === '\n' || char === '\r') {
      // Treat \r\n as one line break.
      if (char === '\r' && source[i + 1] === '\n') i++;
      endRow();
    } else {
      if (char !== ' ' && char !== '\t') atCellStart = false;
      if (column === 0) firstCell += char;
    }
  }

  // The last row may not end with a line break.
  endRow();
  return names;
}

// ---------- Secure random pick ----------

// crypto.getRandomValues gives us 32-bit numbers: 0 to 2^32 - 1.
const RANGE = 2 ** 32;

// Safety net: rejection almost never repeats (each try is rejected with
// probability below 50%, usually far below), so 1000 rejections in a row
// means the random source is broken.
const MAX_ATTEMPTS = 1000;

// The default random source: the browser's (or Node's) secure generator.
function cryptoFill(array) {
  return globalThis.crypto.getRandomValues(array);
}

// Return a fair random whole number from 0 up to (but not including) max.
//
// Why not just "random % max"? 2^32 usually does not divide evenly by max,
// so the low results would come up slightly more often (modulo bias).
// Instead we only accept numbers below the largest multiple of max that
// fits in 32 bits, and draw again if we get one above it. Every result
// then has exactly the same number of ways to happen.
//
// fillRandom can be swapped out in tests to feed known numbers.
export function secureRandomInt(max, fillRandom = cryptoFill) {
  if (!Number.isInteger(max) || max < 1 || max > RANGE) {
    throw new RangeError(`max must be a whole number from 1 to 2^32, got ${max}`);
  }

  const limit = RANGE - (RANGE % max); // largest multiple of max that fits
  const buffer = new Uint32Array(1);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    fillRandom(buffer);
    const value = buffer[0];
    if (value < limit) return value % max;
    // value is in the uneven top slice: throw it away and draw again.
  }

  throw new Error('Random source keeps returning rejected values. It may be broken.');
}

// Choose the winner. Call this BEFORE starting any reveal animation.
// Returns the winner's position in the list as well as the name, so that
// "remove winner" removes exactly this entry even if the name is listed twice.
export function pickWinner(names, fillRandom = cryptoFill) {
  if (!Array.isArray(names) || names.length < 2) {
    throw new Error('Need at least 2 names to draw.');
  }

  const index = secureRandomInt(names.length, fillRandom);
  return { index, name: names[index] };
}

// ---------- Remove winner ----------

// Return a new list without the entry at index. The original list is not changed.
export function removeAt(names, index) {
  if (!Array.isArray(names) || !Number.isInteger(index) || index < 0 || index >= names.length) {
    throw new RangeError(`No name at position ${index}`);
  }

  return [...names.slice(0, index), ...names.slice(index + 1)];
}

// ---------- History ----------

// Keep a list of winners in memory, newest first.
// Draw numbers count up from 1 for the whole session.
export function createHistory() {
  let entries = [];
  let nextDrawNumber = 1;

  return {
    // Record a winner. Returns the new entry: { drawNumber, name }.
    add(name) {
      const entry = { drawNumber: nextDrawNumber, name };
      nextDrawNumber++;
      entries.unshift(entry);
      return { ...entry };
    },

    // A copy of all entries, newest first.
    list() {
      return entries.map((entry) => ({ ...entry }));
    },

    // Forget all winners and start counting from 1 again.
    clear() {
      entries = [];
      nextDrawNumber = 1;
    },
  };
}
