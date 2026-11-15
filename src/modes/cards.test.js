// Unit tests for the pure helpers in modes/cards.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import {
  CARD_ASPECT,
  MAX_DECK_CARDS,
  PLACEHOLDER_CARDS,
  DEAL_START_WINDOW,
  gridLayout,
  randomSlot,
  deckCount,
  cardsLabel,
  riffleOrder,
  dealDelay,
} from './cards.js';

const COUNTS = [2, 7, 12, 40, 300, 500];
const AREAS = [
  [1500, 700], // projector stage
  [1000, 480], // laptop stage
  [300, 420], // phone stage
];

// The total size of a grid layout, in pixels.
function gridSize({ cols, rows, cardWidth, cardHeight, gap }) {
  return {
    width: cols * cardWidth + (cols - 1) * gap,
    height: rows * cardHeight + (rows - 1) * gap,
  };
}

describe('gridLayout', () => {
  it('fits every card inside the area', () => {
    for (const n of COUNTS) {
      for (const [width, height] of AREAS) {
        const layout = gridLayout(n, width, height);
        const size = gridSize(layout);
        expect(layout.cols * layout.rows).toBeGreaterThanOrEqual(n);
        expect(size.width).toBeLessThanOrEqual(width + 1e-6);
        expect(size.height).toBeLessThanOrEqual(height + 1e-6);
        expect(layout.cardWidth).toBeGreaterThan(0);
      }
    }
  });

  it('uses no more rows than needed', () => {
    for (const n of COUNTS) {
      const layout = gridLayout(n, 1500, 700);
      expect(layout.rows).toBe(Math.ceil(n / layout.cols));
    }
  });

  it('picks the biggest card that fits (no other column count does better)', () => {
    for (const n of COUNTS) {
      for (const [width, height] of AREAS) {
        const chosen = gridLayout(n, width, height);
        for (let cols = 1; cols <= n; cols++) {
          const rows = Math.ceil(n / cols);
          const byWidth = width / (cols + (cols - 1) * 0.12);
          const byHeight = height / (rows / CARD_ASPECT + (rows - 1) * 0.12);
          const other = Math.floor(Math.min(byWidth, byHeight, 220));
          expect(chosen.cardWidth).toBeGreaterThanOrEqual(other);
        }
      }
    }
  });

  it('keeps cards in playing-card proportions with a matching gap', () => {
    const layout = gridLayout(40, 1500, 700);
    expect(layout.cardWidth / layout.cardHeight).toBeCloseTo(CARD_ASPECT);
    expect(layout.gap).toBeCloseTo(layout.cardWidth * 0.12);
  });

  it('caps the size for tiny decks and lays them out in one row', () => {
    const layout = gridLayout(2, 1500, 700);
    expect(layout.cardWidth).toBe(220);
    expect(layout.rows).toBe(1);
  });

  it('still gives 500 entries a usable card on a projector', () => {
    expect(gridLayout(500, 1500, 700).cardWidth).toBeGreaterThanOrEqual(25);
  });

  it('returns an empty layout for no cards or no space', () => {
    expect(gridLayout(0, 1500, 700).cols).toBe(0);
    expect(gridLayout(10, 0, 700).cardWidth).toBe(0);
  });
});

describe('randomSlot', () => {
  it('always returns a slot from 0 to n - 1, and uses every slot', () => {
    const used = new Set();
    for (let run = 0; run < 5000; run++) {
      const slot = randomSlot(7);
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(slot).toBeLessThan(7);
      used.add(slot);
    }
    expect(used.size).toBe(7);
  });

  it('covers the first and last slot', () => {
    expect(randomSlot(7, () => 0)).toBe(0);
    expect(randomSlot(7, () => 0.999999)).toBe(6);
  });
});

describe('deckCount and cardsLabel', () => {
  it('shows the placeholder stack for fewer than 2 names', () => {
    expect(deckCount(0)).toBe(PLACEHOLDER_CARDS);
    expect(deckCount(1)).toBe(PLACEHOLDER_CARDS);
  });

  it('shows one stack card per entry, up to the maximum', () => {
    expect(deckCount(2)).toBe(2);
    expect(deckCount(20)).toBe(20);
    expect(deckCount(500)).toBe(MAX_DECK_CARDS);
  });

  it('labels the deck with the entry count', () => {
    expect(cardsLabel(0)).toBe('');
    expect(cardsLabel(1)).toBe('');
    expect(cardsLabel(2)).toBe('2 cards');
    expect(cardsLabel(42)).toBe('42 cards');
  });
});

describe('riffleOrder', () => {
  it('always returns every card exactly once', () => {
    for (const count of [1, 2, 3, 8, 13, 24]) {
      for (let run = 0; run < 500; run++) {
        const order = riffleOrder(count);
        expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
      }
    }
  });

  it('really mixes the stack (never leaves it unchanged for 8+ cards)', () => {
    for (const count of [8, 13, 24]) {
      const unchanged = Array.from({ length: count }, (_, i) => i);
      for (let run = 0; run < 1000; run++) {
        expect(riffleOrder(count)).not.toEqual(unchanged);
      }
    }
  });

  it('interleaves the two halves', () => {
    // With 24 cards the split is at 11, 12 or 13, so the lower half starts
    // with cards 0, 1, 2... and the upper half with cards 11 or higher.
    // The first 6 cards dropped must include cards from both halves.
    for (let run = 0; run < 200; run++) {
      const first = riffleOrder(24).slice(0, 6);
      expect(first.some((c) => c < 6)).toBe(true);
      expect(first.some((c) => c >= 11)).toBe(true);
    }
  });
});

describe('dealDelay', () => {
  it('starts every card within the deal window, for any deck size', () => {
    for (const n of [2, 12, 40, 300, 500, 2000]) {
      expect(dealDelay(n - 1, n)).toBeLessThanOrEqual(DEAL_START_WINDOW + 1e-9);
    }
  });

  it('deals in order, never going backwards', () => {
    for (const n of [12, 500]) {
      for (let i = 1; i < n; i++) {
        expect(dealDelay(i, n)).toBeGreaterThan(dealDelay(i - 1, n));
      }
    }
  });

  it('uses a steady 0.05 s rhythm for small decks', () => {
    expect(dealDelay(1, 12)).toBeCloseTo(0.05);
    expect(dealDelay(0, 12)).toBe(0);
  });
});
