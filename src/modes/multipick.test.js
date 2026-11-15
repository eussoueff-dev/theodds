// Unit tests for the pure helpers in modes/multipick.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import { maxWinners, clampWinners, winnersLabel, spinPlan, removeEntry, DEFAULT_WINNERS } from './multipick.js';
import { crawlPower, crawlDistance, stopRotation, randomOffset, segmentIndexAt } from './wheel.js';

describe('maxWinners and clampWinners', () => {
  it('allows 1 to 10 winners, and always leaves 2 entries for the last spin', () => {
    expect(maxWinners(0)).toBe(1);
    expect(maxWinners(2)).toBe(1);
    expect(maxWinners(3)).toBe(2);
    expect(maxWinners(11)).toBe(10);
    expect(maxWinners(400)).toBe(10);
  });

  it('keeps a chosen number inside the limits', () => {
    expect(clampWinners(DEFAULT_WINNERS, 3)).toBe(2);
    expect(clampWinners(0, 20)).toBe(1);
    expect(clampWinners(-5, 20)).toBe(1);
    expect(clampWinners(12, 20)).toBe(10);
    expect(clampWinners(4.7, 20)).toBe(4);
    expect(clampWinners(5, 20)).toBe(5);
  });
});

describe('winnersLabel', () => {
  it('says winner or winners', () => {
    expect(winnersLabel(1)).toBe('1 winner');
    expect(winnersLabel(3)).toBe('3 winners');
  });
});

describe('spinPlan', () => {
  it('makes the first spin 9 s and later spins 5 s', () => {
    expect(spinPlan(0).seconds).toBe(9);
    expect(spinPlan(1).seconds).toBe(5);
    expect(spinPlan(9).seconds).toBe(5);
  });

  it('uses short, calm spins with reduced motion', () => {
    expect(spinPlan(0, true).seconds).toBe(3);
    expect(spinPlan(4, true).seconds).toBe(3);
  });

  it('keeps the crawl under one segment on the short spins too', () => {
    for (const n of [3, 12, 40, 200]) {
      for (let run = 0; run < 200; run++) {
        const plan = spinPlan(1);
        const final = stopRotation(0, run % n, n, randomOffset(), plan.minTurns);
        const p = crawlPower(final, crawlDistance(n), plan.crawlShare);
        const lastPart = Math.pow(plan.crawlShare, p) * final; // degrees moved in the crawl
        expect(lastPart).toBeLessThan(360 / n);
        // And the stop still lands on the chosen segment.
        expect(segmentIndexAt(final, n)).toBe(run % n);
      }
    }
  });
});

describe('removeEntry', () => {
  it('takes off exactly one entry, by its original position', () => {
    const entries = ['A', 'A', 'B', 'C'].map((name, index) => ({ name, index }));
    expect(removeEntry(entries, 1).map((e) => e.index)).toEqual([0, 2, 3]);
    expect(removeEntry(entries, 0).map((e) => e.name)).toEqual(['A', 'B', 'C']);
  });

  it('keeps working as the wheel shrinks', () => {
    let entries = ['A', 'B', 'C', 'D', 'E'].map((name, index) => ({ name, index }));
    entries = removeEntry(entries, 3);
    entries = removeEntry(entries, 0);
    expect(entries.map((e) => e.name)).toEqual(['B', 'C', 'E']);
    expect(entries.map((e) => e.index)).toEqual([1, 2, 4]);
  });
});
