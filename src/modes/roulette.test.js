// Unit tests for the pure helpers in modes/roulette.js. Run with: npm test
import { describe, it, expect } from 'vitest';
import {
  POCKETS,
  POCKET_ANGLE,
  TRACK_RADIUS,
  POCKET_RADIUS,
  DROP_AT,
  CAPTURE_AT,
  MIN_BALL_TURNS,
  buildPockets,
  pocketColor,
  pocketAt,
  targetAngle,
  relativeTravel,
  valueAt,
  ballPlan,
  pocketLabelSize,
  SMALL_LABEL_PX,
} from './roulette.js';
import { MIN_LABEL_PX } from './wheel.js';

// A list of n different names.
const people = (n) => Array.from({ length: n }, (_, i) => `Guest ${i + 1}`);

// How many pockets show each name.
function countNames(pockets) {
  const counts = new Map();
  for (const name of pockets) counts.set(name, (counts.get(name) || 0) + 1);
  return counts;
}

// True if any two neighboring pockets (including 35 next to 0) match.
function hasMatchingNeighbors(pockets) {
  return pockets.some((name, i) => name === pockets[(i + 1) % pockets.length]);
}

describe('buildPockets', () => {
  it('always makes 36 pockets, with the winner in winnerPocket', () => {
    for (const n of [2, 3, 7, 12, 35, 36, 37, 100, 500]) {
      const names = people(n);
      const winner = names[n - 1];
      const { pockets, winnerPocket } = buildPockets(names, winner);
      expect(pockets).toHaveLength(POCKETS);
      expect(pockets[winnerPocket]).toBe(winner);
    }
  });

  it('uses each entry at most once when there are 36 or more names', () => {
    for (const n of [36, 37, 100, 500]) {
      for (let run = 0; run < 50; run++) {
        const names = people(n);
        const { pockets } = buildPockets(names, names[run % n]);
        expect(new Set(pockets).size).toBe(POCKETS);
        for (const name of pockets) expect(names).toContain(name);
      }
    }
  });

  it('spreads a short list evenly: every name 36/n times, rounded up or down', () => {
    for (let n = 2; n < 36; n++) {
      const names = people(n);
      const counts = countNames(buildPockets(names, names[0]).pockets);
      expect(counts.size).toBe(n); // every name is on the wheel
      for (const copies of counts.values()) {
        expect(copies).toBeGreaterThanOrEqual(Math.floor(36 / n));
        expect(copies).toBeLessThanOrEqual(Math.ceil(36 / n));
      }
    }
  });

  it('never puts the same name in two neighboring pockets (2 to 40 names)', () => {
    for (let n = 2; n <= 40; n++) {
      for (let run = 0; run < 100; run++) {
        const names = people(n);
        const { pockets } = buildPockets(names, names[run % n]);
        expect(hasMatchingNeighbors(pockets)).toBe(false);
      }
    }
  });

  it('keeps duplicate names apart too, whenever that is possible', () => {
    // Lists where one name fills up to half the wheel (the tightest cases).
    const lists = [
      ['A', 'A', 'B', 'C'], // A fills exactly half: must alternate
      ['A', 'A', 'B'], // A would fill 24 of 36: impossible, but B must still be spread
      ['A', 'A', 'A', 'B', 'C', 'D'], // half again
      ['A', 'A', 'B', 'B', 'C'],
      ['Alex', 'Alex', 'Priya', 'Mei', 'Jo', 'Sam', 'Lena', 'Omar'],
    ];
    for (const names of lists) {
      for (let run = 0; run < 500; run++) {
        const { pockets } = buildPockets(names, names[run % names.length]);
        const copies = countNames(pockets);
        const possible = Math.max(...copies.values()) <= POCKETS / 2;
        if (possible) expect(hasMatchingNeighbors(pockets)).toBe(false);
        else expect(pockets.filter((n, i) => n === 'B' && pockets[(i + 1) % 36] === 'B')).toHaveLength(0);
      }
    }
  });

  it('alternates perfectly with only 2 names', () => {
    const { pockets } = buildPockets(['Alex', 'Priya'], 'Alex');
    expect(countNames(pockets).get('Alex')).toBe(18);
    expect(hasMatchingNeighbors(pockets)).toBe(false);
  });

  it('works when every entry is the same name', () => {
    const { pockets, winnerPocket } = buildPockets(['Alex', 'Alex', 'Alex'], 'Alex');
    expect(pockets.every((name) => name === 'Alex')).toBe(true);
    expect(pockets[winnerPocket]).toBe('Alex');
  });

  it('shows blank pockets (and no winner) for fewer than 2 names', () => {
    const { pockets, winnerPocket } = buildPockets(['Alex']);
    expect(pockets.every((name) => name === '')).toBe(true);
    expect(winnerPocket).toBe(-1);
  });

  it('builds a waiting wheel without a winner', () => {
    const { pockets, winnerPocket } = buildPockets(people(100));
    expect(pockets).toHaveLength(POCKETS);
    expect(winnerPocket).toBe(-1);
  });

  it('throws if the winner is not in the list', () => {
    expect(() => buildPockets(['Alex', 'Priya'], 'Mei')).toThrow(/not in the list/);
  });

  it('puts the winner in a different pocket from spin to spin', () => {
    const names = people(12);
    const spots = new Set();
    for (let run = 0; run < 500; run++) spots.add(buildPockets(names, names[0]).winnerPocket);
    expect(spots.size).toBeGreaterThan(20);
  });
});

describe('pocketColor', () => {
  it('alternates red and black all the way round', () => {
    for (let i = 0; i < POCKETS; i++) {
      expect(pocketColor(i)).not.toBe(pocketColor((i + 1) % POCKETS));
    }
    expect(pocketColor(0)).toBe('red');
    expect(pocketColor(35)).toBe('black');
  });
});

describe('pocketAt and targetAngle', () => {
  it('finds the pocket from the angle, for any number of turns', () => {
    expect(pocketAt(5)).toBe(0);
    expect(pocketAt(355)).toBe(35);
    expect(pocketAt(-5)).toBe(35);
    expect(pocketAt(360 * 7 + 125)).toBe(12);
  });

  it('aims near the middle of the pocket, never near a fret', () => {
    for (let run = 0; run < 5000; run++) {
      const k = run % POCKETS;
      const angle = targetAngle(k);
      expect(pocketAt(angle)).toBe(k);
      const inPocket = (angle - k * POCKET_ANGLE) / POCKET_ANGLE;
      expect(inPocket).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(inPocket).toBeLessThanOrEqual(0.7 + 1e-9);
    }
  });
});

describe('relativeTravel', () => {
  it('ends exactly on the target, after 9 to 10 turns', () => {
    for (let run = 0; run < 5000; run++) {
      const start = (Math.random() - 0.5) * 100000;
      const target = Math.random() * 360;
      const travel = relativeTravel(start, target);
      const end = ((start - travel) % 360 + 360) % 360;
      expect(end).toBeCloseTo(target, 6);
      expect(travel / 360).toBeGreaterThanOrEqual(MIN_BALL_TURNS);
      expect(travel / 360).toBeLessThan(MIN_BALL_TURNS + 1);
    }
  });
});

describe('valueAt', () => {
  const keys = [
    { at: 0, value: 10 },
    { at: 1, value: 20 },
    { at: 3, value: 0 },
  ];

  it('hits every key exactly, and holds before the first and after the last', () => {
    expect(valueAt(keys, -1)).toBe(10);
    expect(valueAt(keys, 0)).toBe(10);
    expect(valueAt(keys, 1)).toBe(20);
    expect(valueAt(keys, 3)).toBe(0);
    expect(valueAt(keys, 9)).toBe(0);
  });

  it('eases smoothly between keys (halfway is the middle value)', () => {
    expect(valueAt(keys, 0.5)).toBeCloseTo(15);
    expect(valueAt(keys, 0.1)).toBeLessThan(11); // slow start
  });
});

describe('ballPlan', () => {
  it('starts on the track and ends at the pocket ring at capture', () => {
    for (let run = 0; run < 1000; run++) {
      const plan = ballPlan();
      expect(valueAt(plan.radius, 0)).toBe(TRACK_RADIUS);
      expect(valueAt(plan.radius, DROP_AT)).toBe(TRACK_RADIUS); // still on the track until the drop
      expect(valueAt(plan.radius, CAPTURE_AT)).toBe(POCKET_RADIUS);
      expect(valueAt(plan.radius, CAPTURE_AT + 2)).toBe(POCKET_RADIUS);
    }
  });

  it('has no wobble left at capture or after', () => {
    for (let run = 0; run < 1000; run++) {
      const plan = ballPlan();
      expect(valueAt(plan.wobble, CAPTURE_AT)).toBe(0);
      expect(valueAt(plan.wobble, CAPTURE_AT + 2)).toBe(0);
    }
  });

  it('hits one deflector and 2 to 4 frets, all between the drop and capture', () => {
    for (let run = 0; run < 1000; run++) {
      const { hits } = ballPlan();
      expect(hits.length).toBeGreaterThanOrEqual(3);
      expect(hits.length).toBeLessThanOrEqual(5);
      for (const at of hits) {
        expect(at).toBeGreaterThan(DROP_AT);
        expect(at).toBeLessThan(CAPTURE_AT);
      }
    }
  });

  it('keeps every keyframe in time order and the ball between the rotor and the rim', () => {
    for (let run = 0; run < 1000; run++) {
      const plan = ballPlan();
      for (const keys of [plan.radius, plan.wobble]) {
        for (let i = 1; i < keys.length; i++) expect(keys[i].at).toBeGreaterThanOrEqual(keys[i - 1].at);
      }
      for (const { value } of plan.radius) {
        expect(value).toBeGreaterThanOrEqual(POCKET_RADIUS);
        expect(value).toBeLessThanOrEqual(TRACK_RADIUS);
      }
    }
  });

  it('varies from spin to spin', () => {
    const counts = new Set();
    for (let run = 0; run < 200; run++) counts.add(ballPlan().hits.length);
    expect(counts.size).toBe(3); // 2, 3 and 4 fret hops all happen
  });
});

describe('capture: the ball always lands in the winner\'s pocket', () => {
  it('for 10,000 random spins', () => {
    for (let run = 0; run < 10000; run++) {
      const names = people(2 + (run % 60));
      const winner = names[Math.floor(Math.random() * names.length)];
      const { pockets, winnerPocket } = buildPockets(names, winner);

      // The same steps play() uses: aim, travel, and the planned wobble.
      const start = Math.random() * 720 - 360; // where the ball is relative to the rotor now
      const target = targetAngle(winnerPocket);
      const travel = relativeTravel(start, target);
      const plan = ballPlan();
      const psiAtCapture = start - travel + valueAt(plan.wobble, CAPTURE_AT);

      expect(pockets[pocketAt(psiAtCapture)]).toBe(winner);
      expect(pocketAt(psiAtCapture)).toBe(winnerPocket);
    }
  });
});

describe('pocketLabelSize', () => {
  it('keeps the big projector size unchanged', () => {
    expect(pocketLabelSize(310)).toBe(17); // a wheel about 620px wide
    expect(pocketLabelSize(260)).toBeGreaterThanOrEqual(MIN_LABEL_PX);
  });

  it('shows 11px names on laptop and tablet wheels instead of hiding them', () => {
    expect(pocketLabelSize(192.5)).toBe(SMALL_LABEL_PX); // 1366x768, wheel 385px
    expect(pocketLabelSize(230)).toBeGreaterThanOrEqual(SMALL_LABEL_PX); // tablet, wheel 460px
  });

  it('never gets smaller than 11px, and hides names on phone-size wheels', () => {
    expect(pocketLabelSize(140)).toBeNull();
    for (let radius = 100; radius <= 400; radius += 5) {
      const size = pocketLabelSize(radius);
      if (size !== null) expect(size).toBeGreaterThanOrEqual(SMALL_LABEL_PX);
    }
  });

  it('never grows as the wheel shrinks', () => {
    let previous = Infinity;
    for (let radius = 400; radius >= 100; radius -= 5) {
      const size = pocketLabelSize(radius) ?? 0;
      expect(size).toBeLessThanOrEqual(previous);
      previous = size;
    }
  });
});