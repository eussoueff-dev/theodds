// Unit tests for the pure helpers in modes/walkout.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import {
  nameClues,
  squadLabel,
  cardSize,
  walkoutPlan,
  maxFlashesPerSecond,
  CARD_ASPECT,
  FLASH_LIMIT,
} from './walkout.js';

// The clues as plain strings, for easy reading: "Starts with|M|".
const clueText = (name) => nameClues(name).map(({ lead, value, tail }) => `${lead}|${value}|${tail}`);

describe('nameClues', () => {
  it('gives the first letter, the letter count and the last letter', () => {
    expect(clueText('Maria Lopez')).toEqual(['Starts with|M|', '|10|letters in 2 words', 'Ends with|Z|']);
  });

  it('leaves out "in N words" for one-word names', () => {
    expect(clueText('Ronaldo')).toEqual(['Starts with|R|', '|7|letters', 'Ends with|O|']);
  });

  it('does not count spaces, hyphens, dots or apostrophes', () => {
    expect(clueText('Jean-Luc O. Brien')[1]).toBe('|13|letters in 3 words');
    expect(clueText("D'Angelo")).toEqual(['Starts with|D|', '|7|letters', 'Ends with|O|']);
    expect(clueText('J.R. Smith')).toEqual(['Starts with|J|', '|7|letters in 2 words', 'Ends with|H|']);
  });

  it('ignores spaces at the start and end', () => {
    expect(clueText('   ana  ')).toEqual(['Starts with|A|', '|3|letters']);
  });

  it('handles accented letters, whether typed as one or two characters', () => {
    expect(clueText('Émile')).toEqual(['Starts with|É|', '|5|letters', 'Ends with|E|']);
    const decomposed = 'E\u0301mile'; // E plus a separate accent mark
    expect(clueText(decomposed)).toEqual(['Starts with|É|', '|5|letters', 'Ends with|E|']);
  });

  it('handles other scripts and digits', () => {
    // Olga in Cyrillic: starts with O and ends with A (Cyrillic capitals).
    expect(clueText('\u041E\u043B\u044C\u0433\u0430')).toEqual(['Starts with|\u041E|', '|5|letters', 'Ends with|\u0410|']);
    expect(clueText('李小龍')).toEqual(['Starts with|李|', '|3|letters']);
    expect(clueText('Team 42')).toEqual(['Starts with|T|', '|6|letters in 2 words', 'Ends with|2|']);
  });

  it('counts a letter with a mark on it as one letter', () => {
    // a + a combining underline (no single character exists for it), then b and c.
    expect(nameClues('a\u0332bc')[1].value).toBe('3');
  });

  it('never spells out a short name: no last letter for 3 letters or fewer', () => {
    expect(clueText('Bob')).toEqual(['Starts with|B|', '|3|letters']);
    expect(clueText('Al')).toEqual(['Starts with|A|', '|2|letters']);
    expect(clueText('Theo')).toHaveLength(3);
  });

  it('uses the singular for one letter', () => {
    expect(clueText('x')).toEqual(['Starts with|X|', '|1|letter']);
  });

  it('gives no clues for a name with no letters', () => {
    expect(nameClues('!!!')).toEqual([]);
    expect(nameClues('🎉 🎉')).toEqual([]);
    expect(nameClues('   ')).toEqual([]);
  });

  it('does not count words that have no letters', () => {
    expect(clueText('Ana 🎉 Silva')[1]).toBe('|8|letters in 2 words');
  });
});

describe('squadLabel', () => {
  it('shows the entry count once there are 2 or more', () => {
    expect(squadLabel(0)).toBe('');
    expect(squadLabel(1)).toBe('');
    expect(squadLabel(2)).toBe('2 players in the squad');
    expect(squadLabel(48)).toBe('48 players in the squad');
  });
});

describe('cardSize', () => {
  const scenes = [
    [1560, 990],
    [1000, 690],
    [750, 690],
    [340, 500],
  ];

  it.each(scenes)('keeps a 2:3 card inside 80%% x 92%% of %i x %i', (width, height) => {
    const card = cardSize(width, height);
    expect(card.width).toBeGreaterThan(0);
    expect(card.width).toBeLessThanOrEqual(width * 0.8);
    expect(card.height).toBeLessThanOrEqual(height * 0.92);
    expect(Math.abs(card.width / card.height - CARD_ASPECT)).toBeLessThan(0.01);
    expect(Number.isInteger(card.width) && Number.isInteger(card.height)).toBe(true);
  });

  it('uses the whole height when the scene is wide, and the width when it is narrow', () => {
    expect(cardSize(1560, 990).height).toBeGreaterThanOrEqual(Math.floor(990 * 0.92) - 2);
    expect(cardSize(340, 500).width).toBeGreaterThanOrEqual(Math.floor(340 * 0.8) - 1);
  });

  it('returns nothing for an empty scene', () => {
    expect(cardSize(0, 500)).toEqual({ width: 0, height: 0 });
  });
});

describe('walkoutPlan', () => {
  // Every beat, in the order they happen.
  const beats = (plan) => [plan.rush, plan.flare, ...plan.clues, plan.rise, plan.turn, plan.name, plan.hold];

  it('takes about 10 s with three clues (decision Q3)', () => {
    const plan = walkoutPlan(3);
    expect(plan.total).toBeGreaterThanOrEqual(9);
    expect(plan.total).toBeLessThanOrEqual(10.5);
  });

  it('takes about 5 s with reduced motion', () => {
    const plan = walkoutPlan(3, true);
    expect(plan.total).toBeGreaterThanOrEqual(4.5);
    expect(plan.total).toBeLessThanOrEqual(5.5);
  });

  it.each([
    [0, false],
    [2, false],
    [3, false],
    [0, true],
    [3, true],
  ])('puts the beats in order with no overlap (%i clues, reduced motion %s)', (clueCount, reduced) => {
    const plan = walkoutPlan(clueCount, reduced);
    const list = beats(plan);
    expect(plan.clues).toHaveLength(clueCount);
    expect(list[0].at).toBe(0);
    for (let i = 1; i < list.length; i++) {
      expect(list[i].at).toBeCloseTo(list[i - 1].at + list[i - 1].duration, 6);
    }
    const last = list[list.length - 1];
    expect(plan.total).toBeCloseTo(last.at + last.duration, 6);
  });

  it('gets shorter by one clue moment for each missing clue', () => {
    expect(walkoutPlan(3).total - walkoutPlan(2).total).toBeCloseTo(1.2, 6);
    expect(walkoutPlan(3).total - walkoutPlan(0).total).toBeCloseTo(3.6, 6);
    expect(walkoutPlan(3, true).total - walkoutPlan(1, true).total).toBeCloseTo(1.8, 6);
  });

  it('flashes at the tunnel flare and at the name, and never with reduced motion', () => {
    const plan = walkoutPlan(3);
    expect(plan.flashes).toEqual([plan.flare.at, plan.name.at]);
    expect(walkoutPlan(3, true).flashes).toEqual([]);
  });
});

describe('maxFlashesPerSecond', () => {
  it('counts the flashes inside the busiest one-second window', () => {
    expect(maxFlashesPerSecond([])).toBe(0);
    expect(maxFlashesPerSecond([0])).toBe(1);
    expect(maxFlashesPerSecond([0, 0.5, 0.9, 1.0])).toBe(3);
    expect(maxFlashesPerSecond([2, 0, 0.99])).toBe(2);
  });

  it.each([0, 1, 2, 3])('keeps the walkout and the winner screen within the limit (%i clues)', (clueCount) => {
    const plan = walkoutPlan(clueCount);
    // The winner screen flashes as it opens, right when the walkout ends.
    const winnerScreen = plan.total;
    expect(maxFlashesPerSecond([...plan.flashes, winnerScreen])).toBeLessThanOrEqual(FLASH_LIMIT);
    // And the walkout's own flashes are far apart.
    expect(plan.flashes[1] - plan.flashes[0]).toBeGreaterThan(1);
  });
});
