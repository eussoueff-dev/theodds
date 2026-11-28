// Unit tests for the pure helpers in modes/crate.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import {
  TILE_COUNT,
  WINNER_SLOT,
  RARITIES,
  buildStrip,
  randomOffset,
  stopX,
  tileIndexAt,
  randomRarity, stripDuration, rowTileHeight } from './crate.js';

// Typical sizes: desktop projector and a small phone.
const GEOMETRIES = [
  { tileWidth: 230, gap: 11, viewportWidth: 1496 },
  { tileWidth: 124, gap: 6, viewportWidth: 312 },
];

describe('buildStrip', () => {
  const names = ['Alex', 'Priya', 'Mei', 'Jo', 'Sam'];

  it('makes TILE_COUNT tiles with the winner in WINNER_SLOT', () => {
    for (const winner of names) {
      const tiles = buildStrip(names, winner);
      expect(tiles).toHaveLength(TILE_COUNT);
      expect(tiles[WINNER_SLOT].name).toBe(winner);
    }
  });

  it('only uses names from the list', () => {
    const tiles = buildStrip(names, 'Mei');
    for (const tile of tiles) expect(names).toContain(tile.name);
  });

  it('never puts the winner right next to its own tile when there is another name', () => {
    for (let run = 0; run < 2000; run++) {
      const tiles = buildStrip(['Alex', 'Priya'], 'Alex');
      expect(tiles[WINNER_SLOT - 1].name).toBe('Priya');
      expect(tiles[WINNER_SLOT + 1].name).toBe('Priya');
    }
  });

  it('never shows the same name on two tiles side by side when there are 2+ different names', () => {
    for (const list of [names, ['Alex', 'Priya'], ['Alex', 'Alex', 'Priya']]) {
      for (let run = 0; run < 500; run++) {
        const tiles = buildStrip(list, list[run % list.length]);
        for (let i = 1; i < tiles.length; i++) {
          expect(tiles[i].name).not.toBe(tiles[i - 1].name);
        }
      }
    }
  });

  it('works when every entry is the same name', () => {
    const tiles = buildStrip(['Alex', 'Alex'], 'Alex');
    expect(tiles.every((tile) => tile.name === 'Alex')).toBe(true);
  });

  it('gives every tile a known rarity', () => {
    const ids = RARITIES.map((r) => r.id);
    for (const tile of buildStrip(names, 'Jo')) expect(ids).toContain(tile.rarity);
  });

  it('does not change who wins, whatever the random source returns', () => {
    for (const fixed of [0, 0.5, 0.999999]) {
      const tiles = buildStrip(names, 'Sam', () => fixed);
      expect(tiles[WINNER_SLOT].name).toBe('Sam');
    }
  });
});

describe('stopX and randomOffset', () => {
  it('always stops with the marker inside the winner tile, away from its edges', () => {
    for (const geometry of GEOMETRIES) {
      const { tileWidth, gap, viewportWidth } = geometry;
      const tileStart = WINNER_SLOT * (tileWidth + gap);

      for (let run = 0; run < 10000; run++) {
        const x = stopX(geometry, randomOffset());
        const markerOnStrip = viewportWidth / 2 - x;
        const fraction = (markerOnStrip - tileStart) / tileWidth;

        expect(fraction).toBeGreaterThanOrEqual(0.12);
        expect(fraction).toBeLessThanOrEqual(0.88);
        expect(tileIndexAt(x, geometry)).toBe(WINNER_SLOT);
      }
    }
  });

  it('lands in a different spot each time, not always the exact center', () => {
    const geometry = GEOMETRIES[0];
    const spots = new Set();
    for (let run = 0; run < 10000; run++) {
      spots.add(Math.round(stopX(geometry, randomOffset()) * 10));
    }
    // 10,000 stops spread over about 175 px: nearly every 0.1 px step is used.
    expect(spots.size).toBeGreaterThan(1000);
  });

  it('covers the full allowed range from 12% to 88%', () => {
    expect(randomOffset(() => 0)).toBeCloseTo(0.12);
    expect(randomOffset(() => 0.999999)).toBeCloseTo(0.88);
  });

  it('moves the strip left (negative x)', () => {
    for (const geometry of GEOMETRIES) {
      expect(stopX(geometry, 0.5)).toBeLessThan(0);
    }
  });
});

describe('tileIndexAt', () => {
  it('counts tiles passing the marker one by one', () => {
    const geometry = GEOMETRIES[0];
    const step = geometry.tileWidth + geometry.gap;
    const start = tileIndexAt(0, geometry);
    expect(tileIndexAt(-step, geometry)).toBe(start + 1);
    expect(tileIndexAt(-step * 10, geometry)).toBe(start + 10);
  });
});

describe('randomRarity', () => {
  it('maps the random roll onto the weighted tiers', () => {
    expect(randomRarity(() => 0)).toBe('blue');
    expect(randomRarity(() => 0.49)).toBe('blue');
    expect(randomRarity(() => 0.5)).toBe('purple');
    expect(randomRarity(() => 0.95)).toBe('red');
    expect(randomRarity(() => 0.99)).toBe('gold');
  });
});

describe('stripDuration', () => {
  it('keeps the single strip at 7 s (2.5 s with reduced motion)', () => {
    expect(stripDuration(0)).toBe(7);
    expect(stripDuration(0, true)).toBe(2.5);
  });

  it('stops the strips top to bottom, 0.4 s apart', () => {
    for (let j = 1; j < 10; j++) {
      expect(stripDuration(j) - stripDuration(j - 1)).toBeCloseTo(0.4, 9);
      expect(stripDuration(j, true) - stripDuration(j - 1, true)).toBeCloseTo(0.15, 9);
    }
    expect(stripDuration(9)).toBeCloseTo(10.6, 9);
  });
});

describe('rowTileHeight', () => {
  it('fits every row, with padding and gaps, inside 92% of the height', () => {
    for (const height of [300, 500, 700, 900]) {
      for (let rows = 2; rows <= 10; rows++) {
        const h = rowTileHeight(height, rows);
        const used = rows * h * 1.12 + (rows - 1) * h * 0.06;
        if (h > 24) expect(used).toBeLessThanOrEqual(height * 0.92 + 1);
      }
    }
  });

  it('stays between 24px and 140px', () => {
    expect(rowTileHeight(2000, 2)).toBe(140);
    expect(rowTileHeight(100, 10)).toBe(24);
  });

  it('gives 10 strips readable tiles on a 1080p stage', () => {
    // The stage area for the mode is about 800px tall on a 1080p projector.
    const h = rowTileHeight(800, 10);
    expect(h * 0.38).toBeGreaterThanOrEqual(20); // name size
  });

  it('keeps 10 strips readable on a 1366x768 laptop', () => {
    expect(rowTileHeight(480, 10) * 0.38).toBeGreaterThanOrEqual(13);
  });

  it('returns 0 for nothing to show', () => {
    expect(rowTileHeight(0, 3)).toBe(0);
    expect(rowTileHeight(500, 0)).toBe(0);
  });
});