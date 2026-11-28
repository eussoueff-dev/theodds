// Unit tests for the pure helpers in modes/wheel.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import {
  MIN_TURNS,
  SEGMENT_MARGIN,
  MIN_LABEL_PX,
  CRAWL_SECONDS,
  SPIN_SECONDS,
  segmentAngle,
  normalizeAngle,
  segmentIndexAt,
  pickSegment,
  randomOffset,
  stopRotation,
  crawlDistance,
  crawlPower,
  crawlEase,
  segmentColor,
  labelFontSize,
  fitLabel,
  pointerSegments,
  arrangeForWinners,
} from './wheel.js';

const SIZES = [2, 3, 7, 12, 40, 100, 500, 1000];

// Where inside its segment the pointer rests, as a fraction (0 to 1).
function fractionInSegment(rotation, n) {
  const under = normalizeAngle(-rotation);
  const seg = segmentAngle(n);
  return (under - Math.floor(under / seg) * seg) / seg;
}

describe('normalizeAngle', () => {
  it('brings any angle into [0, 360)', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(725)).toBe(5);
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(-720)).toBe(0);
  });
});

describe('segmentIndexAt', () => {
  it('finds segment 0 under the pointer before the wheel turns', () => {
    expect(segmentIndexAt(0, 4)).toBe(0);
  });

  it('brings the last segment under the pointer when turned slightly clockwise', () => {
    // Turning clockwise moves segment 0 away to the right and the last one in from the left.
    expect(segmentIndexAt(10, 4)).toBe(3);
    expect(segmentIndexAt(100, 4)).toBe(2);
  });

  it('handles negative rotations and many full turns', () => {
    expect(segmentIndexAt(-100, 4)).toBe(1);
    expect(segmentIndexAt(360 * 7 + 10, 4)).toBe(3);
    expect(segmentIndexAt(-360 * 3 - 100, 4)).toBe(1);
  });

  it('always returns a valid index', () => {
    for (const n of SIZES) {
      for (let r = -1000; r < 1000; r += 0.37) {
        const i = segmentIndexAt(r, n);
        expect(i).toBeGreaterThanOrEqual(0);
        expect(i).toBeLessThan(n);
      }
    }
  });
});

describe('pickSegment', () => {
  it('returns the segment showing the winner', () => {
    const names = ['Alex', 'Priya', 'Mei'];
    expect(pickSegment(names, 'Priya')).toBe(1);
  });

  it('with duplicates, always picks a matching segment and uses each of them', () => {
    const names = ['A', 'B', 'A', 'C', 'A'];
    const used = new Set();
    for (let run = 0; run < 2000; run++) {
      const k = pickSegment(names, 'A');
      expect(names[k]).toBe('A');
      used.add(k);
    }
    expect([...used].sort()).toEqual([0, 2, 4]);
  });

  it('throws if the winner is not on the wheel', () => {
    expect(() => pickSegment(['Alex', 'Priya'], 'Mei')).toThrow(/not on the wheel/);
  });
});

describe('stopRotation', () => {
  it('always stops inside the chosen segment, away from its pegs', () => {
    for (const n of SIZES) {
      for (let run = 0; run < 2000; run++) {
        const k = Math.floor(Math.random() * n);
        const start = (Math.random() - 0.5) * 100000; // any earlier rotation
        const final = stopRotation(start, k, n, randomOffset());

        expect(segmentIndexAt(final, n)).toBe(k);
        const fraction = fractionInSegment(final, n);
        expect(fraction).toBeGreaterThanOrEqual(SEGMENT_MARGIN - 1e-9);
        expect(fraction).toBeLessThanOrEqual(1 - SEGMENT_MARGIN + 1e-9);
      }
    }
  });

  it('turns clockwise between 5 and 6 full times', () => {
    for (let run = 0; run < 5000; run++) {
      const n = SIZES[run % SIZES.length];
      const start = Math.random() * 3600;
      const final = stopRotation(start, run % n, n, randomOffset());
      const turns = (final - start) / 360;
      expect(turns).toBeGreaterThanOrEqual(MIN_TURNS);
      expect(turns).toBeLessThan(MIN_TURNS + 1);
    }
  });

  it('stops at many different spots, not always the same', () => {
    const spots = new Set();
    for (let run = 0; run < 2000; run++) {
      spots.add(Math.round(fractionInSegment(stopRotation(0, 3, 12, randomOffset()), 12) * 1000));
    }
    expect(spots.size).toBeGreaterThan(500);
  });

  it('covers the full allowed range from 15% to 85%', () => {
    expect(randomOffset(() => 0)).toBeCloseTo(0.15);
    expect(randomOffset(() => 0.999999)).toBeCloseTo(0.85);
  });
});

describe('the dramatic crawl', () => {
  it('moves less than one segment in the last 2 seconds, for any list size', () => {
    const share = CRAWL_SECONDS / SPIN_SECONDS;
    for (const n of SIZES) {
      for (let run = 0; run < 500; run++) {
        const final = stopRotation(0, run % n, n, randomOffset());
        const p = crawlPower(final, crawlDistance(n));
        const movedInCrawl = Math.pow(share, p) * final; // distance still left at t = 7/9
        expect(movedInCrawl).toBeLessThan(segmentAngle(n));
        expect(p).toBeGreaterThanOrEqual(2.5);
        expect(p).toBeLessThanOrEqual(6);
      }
    }
  });

  it('keeps the crawl visible: at least half the planned crawl distance (for normal lists)', () => {
    const share = CRAWL_SECONDS / SPIN_SECONDS;
    for (const n of [2, 12, 40, 100]) {
      const final = stopRotation(0, 0, n, 0.5);
      const crawl = crawlDistance(n);
      const moved = Math.pow(share, crawlPower(final, crawl)) * final;
      expect(moved).toBeGreaterThan(crawl * 0.5);
    }
  });

  it('crawl distance is under one segment and at most 10 degrees', () => {
    for (const n of SIZES) {
      expect(crawlDistance(n)).toBeLessThan(segmentAngle(n));
      expect(crawlDistance(n)).toBeLessThanOrEqual(10);
    }
  });

  it('the ease starts at 0, ends at 1 and never goes backwards', () => {
    const ease = crawlEase(3.7);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let previous = 0;
    for (let t = 0.001; t <= 1; t += 0.001) {
      const value = ease(t);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe('segmentColor', () => {
  it('never gives two neighbors the same color, including last and first', () => {
    for (let n = 2; n <= 50; n++) {
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        expect(segmentColor(i, n)).not.toBe(segmentColor(next, n));
      }
    }
  });

  it('only uses colors 0, 1 and 2', () => {
    for (let n = 2; n <= 50; n++) {
      for (let i = 0; i < n; i++) expect([0, 1, 2]).toContain(segmentColor(i, n));
    }
  });
});

describe('labelFontSize', () => {
  it('shows readable labels for 40 names on a projector-sized wheel', () => {
    const size = labelFontSize(40, 350);
    expect(size).toBeGreaterThanOrEqual(MIN_LABEL_PX);
  });

  it('hides labels when segments are too thin', () => {
    expect(labelFontSize(200, 350)).toBeNull();
    expect(labelFontSize(60, 140)).toBeNull(); // phone-sized wheel
  });

  it('never grows larger than 9% of the radius on big wheels', () => {
    expect(labelFontSize(2, 350)).toBeLessThanOrEqual(0.09 * 350);
  });

  it('still shows labels for short lists on a phone-sized wheel', () => {
    expect(labelFontSize(20, 140)).toBeGreaterThanOrEqual(MIN_LABEL_PX);
    expect(labelFontSize(2, 140)).toBe(16);
  });

  it('gets smaller as the list grows', () => {
    expect(labelFontSize(20, 350)).toBeGreaterThan(labelFontSize(60, 350));
  });
});

describe('fitLabel', () => {
  // Pretend every character is 10 px wide.
  const measure = (text) => text.length * 10;

  it('keeps a name that fits', () => {
    expect(fitLabel('Alex', 100, measure)).toBe('Alex');
  });

  it('shortens a long name with … so it fits', () => {
    const label = fitLabel('Alexandria Konstantinopoulou', 100, measure);
    expect(label.endsWith('…')).toBe(true);
    expect(measure(label)).toBeLessThanOrEqual(100);
    expect(label).toBe('Alexandria…'.slice(0, 9) + '…'); // 9 letters + … = 100 px
  });

  it('does not leave a space before the …', () => {
    expect(fitLabel('Ana Souza Lima', 50, measure)).toBe('Ana…');
  });

  it('returns an empty label when not even one letter fits', () => {
    expect(fitLabel('Alex', 15, measure)).toBe('');
  });
});

// A seeded random function, so the tests are repeatable.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe('pointerSegments', () => {
  it('starts at 12 o\'clock and gives one segment per pointer', () => {
    expect(pointerSegments(12, 1)).toEqual([0]);
    expect(pointerSegments(12, 3)).toEqual([0, 4, 8]);
    expect(pointerSegments(10, 4)).toEqual([0, 3, 5, 8]);
  });

  it('is in order, all different and close to evenly spaced, for many sizes', () => {
    for (let count = 1; count <= 10; count++) {
      for (let n = count + 1; n <= 500; n += n < 40 ? 1 : 37) {
        const slots = pointerSegments(n, count);
        expect(slots).toHaveLength(count);
        expect(slots[0]).toBe(0);
        for (let j = 1; j < count; j++) {
          expect(slots[j]).toBeGreaterThan(slots[j - 1]);
          // Never more than half a segment from perfectly even.
          expect(Math.abs(slots[j] - (j * n) / count)).toBeLessThanOrEqual(0.5);
        }
        expect(slots[count - 1]).toBeLessThan(n);
      }
    }
  });
});

describe('arrangeForWinners', () => {
  const names = ['Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gus', 'Hana', 'Ivo', 'Jo'];

  it('puts winner j under pointer j and keeps every entry exactly once', () => {
    const winners = [
      { name: 'Eve', index: 4 },
      { name: 'Ana', index: 0 },
      { name: 'Jo', index: 9 },
    ];
    const order = arrangeForWinners(names, winners, seeded(7));
    const slots = pointerSegments(names.length, 3);
    winners.forEach((w, j) => expect(order[slots[j]]).toBe(w.name));
    expect([...order].sort()).toEqual([...names].sort());
  });

  it('keeps duplicate names as separate entries', () => {
    const list = ['A', 'A', 'B', 'C'];
    const order = arrangeForWinners(list, [{ name: 'A', index: 0 }, { name: 'A', index: 1 }], seeded(3));
    const slots = pointerSegments(4, 2);
    expect(order[slots[0]]).toBe('A');
    expect(order[slots[1]]).toBe('A');
    expect([...order].sort()).toEqual(['A', 'A', 'B', 'C']);
  });

  it('rejects a winner that is not in the list', () => {
    expect(() => arrangeForWinners(names, [{ name: 'Zed', index: 2 }])).toThrow();
    expect(() => arrangeForWinners(names, [{ name: 'Ana', index: 0 }, { name: 'Ana', index: 0 }])).toThrow();
  });

  it('shuffles the others differently from draw to draw', () => {
    const winners = [{ name: 'Ana', index: 0 }, { name: 'Bob', index: 1 }];
    const a = arrangeForWinners(names, winners, seeded(1)).join();
    const b = arrangeForWinners(names, winners, seeded(99)).join();
    expect(a).not.toBe(b);
  });
});

describe('one spin, several winners', () => {
  it('lines up every winner under its pointer when the wheel stops', () => {
    const random = seeded(42);
    for (let count = 2; count <= 10; count++) {
      for (const n of [count + 1, count + 2, 12, 37, 100, 499]) {
        if (n <= count) continue;
        const list = Array.from({ length: n }, (_, i) => `P${i}`);
        // Any distinct winners (the real ones come from pickRound).
        const winners = Array.from({ length: count }, (_, j) => {
          const index = (j * 7 + 3) % n;
          return { name: list[index], index };
        }).filter((w, i, all) => all.findIndex((x) => x.index === w.index) === i);
        if (winners.length !== count) continue;

        const order = arrangeForWinners(list, winners, random);
        const slots = pointerSegments(n, count);
        const start = random() * 720;
        const final = stopRotation(start, 0, n, randomOffset(random));
        slots.forEach((slot, j) => {
          // Pointer j sits slot segments clockwise from 12 o'clock, so the
          // wheel under it is the same as the wheel under 12 o'clock when
          // the wheel is turned that much less.
          const angle = slot * segmentAngle(n);
          const under = segmentIndexAt(final - angle, n);
          expect(under).toBe(slot);
          expect(order[under]).toBe(winners[j].name);
        });
      }
    }
  });
});