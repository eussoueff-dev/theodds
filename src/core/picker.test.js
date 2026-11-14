// Unit tests for core/picker.js. Run with: npm test
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseNames,
  parseCsv,
  secureRandomInt,
  pickWinner,
  removeAt,
  createHistory,
} from './picker.js';

// A fake random source that hands out the given numbers in order.
// It also counts how many times it was asked.
function fakeRandom(values) {
  let next = 0;
  const fill = (array) => {
    array[0] = values[next];
    next++;
    return array;
  };
  fill.calls = () => next;
  return fill;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseNames', () => {
  it('reads one name per line', () => {
    expect(parseNames('Alex\nPriya\nMei')).toEqual(['Alex', 'Priya', 'Mei']);
  });

  it('trims spaces and tabs around each name', () => {
    expect(parseNames('  Alex  \n\tPriya\t')).toEqual(['Alex', 'Priya']);
  });

  it('keeps spaces inside a name', () => {
    expect(parseNames('Priya  Raman')).toEqual(['Priya  Raman']);
  });

  it('ignores empty lines and lines with only spaces', () => {
    expect(parseNames('\nAlex\n\n   \n\t\nPriya\n\n')).toEqual(['Alex', 'Priya']);
  });

  it('handles Windows, Unix and old Mac line endings', () => {
    expect(parseNames('Alex\r\nPriya\nMei\rJo')).toEqual(['Alex', 'Priya', 'Mei', 'Jo']);
  });

  it('keeps duplicate names as separate entries', () => {
    expect(parseNames('Alex\nAlex\nPriya')).toEqual(['Alex', 'Alex', 'Priya']);
  });

  it('returns an empty list for empty or non-text input', () => {
    expect(parseNames('')).toEqual([]);
    expect(parseNames('   \n  ')).toEqual([]);
    expect(parseNames(undefined)).toEqual([]);
  });
});

describe('parseCsv', () => {
  it('reads only the first column', () => {
    expect(parseCsv('Alex,alex@x.com,Team A\nPriya,priya@x.com,Team B')).toEqual(['Alex', 'Priya']);
  });

  it('keeps commas inside quoted cells', () => {
    expect(parseCsv('"Raman, Priya",x\n"Lee, Marcus"')).toEqual(['Raman, Priya', 'Lee, Marcus']);
  });

  it('turns "" inside quotes into one quote character', () => {
    expect(parseCsv('"Alex ""Ace"" Kim",1')).toEqual(['Alex "Ace" Kim']);
  });

  it('treats a quote in the middle of a cell as a normal character', () => {
    expect(parseCsv('Alex,27" monitor\nPriya,mouse')).toEqual(['Alex', 'Priya']);
    expect(parseCsv('Big "Mo" Jones,1')).toEqual(['Big "Mo" Jones']);
  });

  it('ignores commas and line breaks inside quoted cells of other columns', () => {
    expect(parseCsv('Alex,"note, with comma\nand a line break"\nPriya,ok')).toEqual(['Alex', 'Priya']);
  });

  it('squashes a line break inside a quoted first cell into a space', () => {
    expect(parseCsv('"Priya\nRaman",1')).toEqual(['Priya Raman']);
  });

  it('trims spaces and drops empty rows and empty first cells', () => {
    expect(parseCsv('  Alex  ,1\n\n,2\n   ,3\nPriya')).toEqual(['Alex', 'Priya']);
  });

  it('handles \\r\\n line endings and a missing final line break', () => {
    expect(parseCsv('Alex,1\r\nPriya,2\r\nMei,3')).toEqual(['Alex', 'Priya', 'Mei']);
  });

  it('drops the Excel byte order mark', () => {
    expect(parseCsv('\uFEFFAlex\nPriya')).toEqual(['Alex', 'Priya']);
  });

  it('treats the first row as a name (no header detection)', () => {
    expect(parseCsv('Name,Email\nAlex,a@x.com')).toEqual(['Name', 'Alex']);
  });

  it('returns an empty list for an empty file', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('\n\n,,\n')).toEqual([]);
  });
});

describe('secureRandomInt', () => {
  it('always returns a whole number in [0, max)', () => {
    for (const max of [1, 2, 3, 7, 10, 1000]) {
      for (let i = 0; i < 2000; i++) {
        const n = secureRandomInt(max);
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(max);
      }
    }
  });

  it('rejects values in the uneven top slice and draws again (max = 3)', () => {
    // 2^32 % 3 = 1, so the limit is 2^32 - 1 and only 4294967295 is rejected.
    const fill = fakeRandom([4294967295, 7]);
    expect(secureRandomInt(3, fill)).toBe(7 % 3);
    expect(fill.calls()).toBe(2);
  });

  it('rejects every value at or above the limit (max = 6)', () => {
    // 2^32 % 6 = 4, so the limit is 4294967292. The top 4 values are rejected.
    const fill = fakeRandom([4294967292, 4294967293, 4294967294, 4294967295, 4294967291]);
    expect(secureRandomInt(6, fill)).toBe(4294967291 % 6);
    expect(fill.calls()).toBe(5);
  });

  it('accepts the value just below the limit on the first try', () => {
    const fill = fakeRandom([4294967291]);
    secureRandomInt(6, fill);
    expect(fill.calls()).toBe(1);
  });

  it('never rejects when max is a power of two', () => {
    const fill = fakeRandom([4294967295]);
    expect(secureRandomInt(8, fill)).toBe(7);
    expect(fill.calls()).toBe(1);
  });

  it('throws for an invalid max', () => {
    for (const bad of [0, -1, 1.5, NaN, 2 ** 32 + 1, '3']) {
      expect(() => secureRandomInt(bad)).toThrow(RangeError);
    }
  });

  it('gives up with an error if the random source is broken', () => {
    const alwaysRejected = (array) => {
      array[0] = 4294967295;
      return array;
    };
    expect(() => secureRandomInt(3, alwaysRejected)).toThrow(/broken/);
  });
});

describe('pickWinner', () => {
  it('returns a matching index and name', () => {
    const names = ['Alex', 'Priya', 'Mei'];
    for (let i = 0; i < 500; i++) {
      const { index, name } = pickWinner(names);
      expect(names[index]).toBe(name);
    }
  });

  it('throws when there are fewer than 2 names', () => {
    expect(() => pickWinner([])).toThrow(/at least 2/);
    expect(() => pickWinner(['Alex'])).toThrow(/at least 2/);
    expect(() => pickWinner(undefined)).toThrow(/at least 2/);
  });

  it('uses crypto.getRandomValues and never Math.random', () => {
    const cryptoSpy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const mathSpy = vi.spyOn(Math, 'random');

    pickWinner(['Alex', 'Priya', 'Mei']);

    expect(cryptoSpy).toHaveBeenCalled();
    expect(mathSpy).not.toHaveBeenCalled();
  });

  it('can pick the first and the last name', () => {
    const names = ['First', 'Middle', 'Last'];
    expect(pickWinner(names, fakeRandom([0])).name).toBe('First');
    expect(pickWinner(names, fakeRandom([2])).name).toBe('Last');
  });

  it('is fair: every name wins about equally often', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F'];
    const draws = 120000;
    const expected = draws / names.length; // 20,000 each
    const counts = new Array(names.length).fill(0);

    for (let i = 0; i < draws; i++) {
      counts[pickWinner(names).index]++;
    }

    // Each name is within 3% of its expected share.
    // (3% is 600 wins, more than 4.5 standard deviations, so a fair picker
    // practically never fails this.)
    for (const count of counts) {
      expect(Math.abs(count - expected) / expected).toBeLessThan(0.03);
    }

    // Chi-square test with 5 degrees of freedom. 20.52 is the cut-off for
    // p = 0.001, so a fair picker fails this about once in 1000 runs.
    const chiSquare = counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);
    expect(chiSquare).toBeLessThan(20.52);
  });

  it('gives a name listed twice about twice the chance', () => {
    const names = ['Alex', 'Alex', 'Priya'];
    const draws = 60000;
    let alexWins = 0;
    for (let i = 0; i < draws; i++) {
      if (pickWinner(names).name === 'Alex') alexWins++;
    }
    expect(alexWins / draws).toBeGreaterThan(0.65);
    expect(alexWins / draws).toBeLessThan(0.68);
  });
});

describe('removeAt', () => {
  it('removes exactly the entry at the given position', () => {
    expect(removeAt(['Alex', 'Priya', 'Mei'], 1)).toEqual(['Alex', 'Mei']);
  });

  it('removes only one copy of a duplicate name', () => {
    expect(removeAt(['A', 'A', 'B', 'C'], 0)).toEqual(['A', 'B', 'C']);
    expect(removeAt(['A', 'B', 'A'], 2)).toEqual(['A', 'B']);
  });

  it('does not change the original list', () => {
    const names = ['Alex', 'Priya'];
    removeAt(names, 0);
    expect(names).toEqual(['Alex', 'Priya']);
  });

  it('works together with pickWinner', () => {
    const names = ['A', 'A', 'B', 'C'];
    const { index } = pickWinner(names);
    const left = removeAt(names, index);
    expect(left).toHaveLength(3);
  });

  it('throws for a position that does not exist', () => {
    expect(() => removeAt(['Alex'], 1)).toThrow(RangeError);
    expect(() => removeAt(['Alex'], -1)).toThrow(RangeError);
    expect(() => removeAt(['Alex'], 0.5)).toThrow(RangeError);
  });
});

describe('createHistory', () => {
  it('starts empty', () => {
    expect(createHistory().list()).toEqual([]);
  });

  it('lists winners newest first with draw numbers counting up', () => {
    const history = createHistory();
    history.add('Ana');
    history.add('Marcus');
    const entry = history.add('Priya');

    expect(entry).toEqual({ drawNumber: 3, name: 'Priya' });
    expect(history.list()).toEqual([
      { drawNumber: 3, name: 'Priya' },
      { drawNumber: 2, name: 'Marcus' },
      { drawNumber: 1, name: 'Ana' },
    ]);
  });

  it('keeps the same name each time it wins', () => {
    const history = createHistory();
    history.add('Alex');
    history.add('Alex');
    expect(history.list().map((e) => e.drawNumber)).toEqual([2, 1]);
  });

  it('returns copies, so callers cannot change the history by accident', () => {
    const history = createHistory();
    history.add('Alex');
    history.list()[0].name = 'Changed';
    expect(history.list()[0].name).toBe('Alex');
  });

  it('clear() empties the list and restarts numbering', () => {
    const history = createHistory();
    history.add('Alex');
    history.clear();
    expect(history.list()).toEqual([]);
    expect(history.add('Priya').drawNumber).toBe(1);
  });
});
