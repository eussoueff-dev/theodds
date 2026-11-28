// Unit tests for core/round.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import { MAX_ROUND, roundLimit, pickRound, clampWinners, winnersLabel } from './round.js';

const people = (n) => Array.from({ length: n }, (_, i) => `Guest ${i + 1}`);

describe('roundLimit', () => {
  it('leaves at least 2 entries for the last spin, and never goes above 10', () => {
    expect(roundLimit(0)).toBe(0);
    expect(roundLimit(1)).toBe(0);
    expect(roundLimit(2)).toBe(1);
    expect(roundLimit(5)).toBe(4);
    expect(roundLimit(11)).toBe(10);
    expect(roundLimit(500)).toBe(MAX_ROUND);
  });
});

describe('pickRound', () => {
  it('picks n different entries, in order, with their original positions', () => {
    for (let run = 0; run < 500; run++) {
      const names = people(12);
      const winners = pickRound(names, 5);
      expect(winners).toHaveLength(5);
      expect(new Set(winners.map((w) => w.index)).size).toBe(5); // all different entries
      for (const { name, index } of winners) expect(names[index]).toBe(name);
    }
  });

  it('keeps n within the limits', () => {
    expect(pickRound(people(3), 7)).toHaveLength(2); // only 3 - 1 allowed
    expect(pickRound(people(50), 25)).toHaveLength(10); // never more than 10
    expect(pickRound(people(5), 0)).toHaveLength(1); // at least 1
    expect(pickRound(people(5), -3)).toHaveLength(1);
  });

  it('gives each pick only the entries not picked yet', () => {
    const names = ['A', 'B', 'C', 'D'];
    const seen = [];
    // A fake picker that always takes the first entry it is offered.
    const takeFirst = (list) => {
      seen.push([...list]);
      return { index: 0, name: list[0] };
    };
    const winners = pickRound(names, 3, takeFirst);
    expect(seen).toEqual([
      ['A', 'B', 'C', 'D'],
      ['B', 'C', 'D'],
      ['C', 'D'],
    ]);
    expect(winners).toEqual([
      { name: 'A', index: 0 },
      { name: 'B', index: 1 },
      { name: 'C', index: 2 },
    ]);
  });

  it('maps positions back to the original list correctly', () => {
    const names = ['A', 'B', 'C', 'D', 'E'];
    // Always take the LAST entry offered: E (4), then D (3), then C (2).
    const takeLast = (list) => ({ index: list.length - 1, name: list[list.length - 1] });
    expect(pickRound(names, 3, takeLast).map((w) => w.index)).toEqual([4, 3, 2]);
  });

  it('treats a name listed twice as two entries (it can win twice)', () => {
    const names = ['Alex', 'Alex', 'Priya'];
    let both = 0;
    for (let run = 0; run < 3000; run++) {
      const winners = pickRound(names, 2);
      expect(new Set(winners.map((w) => w.index)).size).toBe(2);
      if (winners.every((w) => w.name === 'Alex')) both++;
    }
    // Chance of picking both Alex entries: 2/3 * 1/2 = 1/3.
    expect(both / 3000).toBeGreaterThan(0.29);
    expect(both / 3000).toBeLessThan(0.38);
  });

  it('throws for fewer than 2 names', () => {
    expect(() => pickRound(['Alex'], 1)).toThrow(/at least 2/);
    expect(() => pickRound([], 1)).toThrow(/at least 2/);
  });

  it('is fair: every entry is equally likely to be in the round, and to be picked first', () => {
    const names = people(6);
    const rounds = 60000;
    const inRound = new Array(6).fill(0);
    const first = new Array(6).fill(0);
    for (let run = 0; run < rounds; run++) {
      const winners = pickRound(names, 2);
      first[winners[0].index]++;
      for (const { index } of winners) inRound[index]++;
    }
    // Each entry is in 2 of 6 rounds (1/3) and first in 1 of 6.
    for (const count of inRound) expect(Math.abs(count / rounds - 1 / 3)).toBeLessThan(0.01);
    for (const count of first) expect(Math.abs(count / rounds - 1 / 6)).toBeLessThan(0.01);
  });
});

describe('clampWinners', () => {
  it('keeps the host choice between 1 and the limits', () => {
    expect(clampWinners(3, 20)).toBe(3);
    expect(clampWinners(0, 20)).toBe(1);
    expect(clampWinners(-4, 20)).toBe(1);
    expect(clampWinners(4.7, 20)).toBe(4);
    expect(clampWinners('x', 20)).toBe(1);
    expect(clampWinners(12, 20)).toBe(MAX_ROUND);
  });

  it('leaves at least one entry undrawn', () => {
    expect(clampWinners(5, 3)).toBe(2);
    expect(clampWinners(5, 2)).toBe(1);
  });

  it('shows 1 with fewer than 2 names', () => {
    expect(clampWinners(5, 1)).toBe(1);
    expect(clampWinners(5, 0)).toBe(1);
  });

  it('respects what the mode can show', () => {
    expect(clampWinners(8, 50, 5)).toBe(5);
    expect(clampWinners(8, 50, 1)).toBe(1);
  });
});

describe('winnersLabel', () => {
  it('says winner or winners', () => {
    expect(winnersLabel(1)).toBe('1 winner');
    expect(winnersLabel(3)).toBe('3 winners');
  });
});