---
inclusion: always
---

# Tech

## Stack

- Vite + vanilla JavaScript + ES modules. No framework. No backend.
- Unit tests: Vitest (`npm test`).

## Animation and media

- **GSAP** for timelines and easing.
- **Canvas** and **PixiJS** for the wheel, roulette and particle effects.
- **canvas-confetti** for celebration.
- **Howler.js** for sound.
- Animate with `transform` and `opacity` only. Target 60fps.

## UI

- Use the `frontend-design` skill for all UI work.
- Visual theme "stadium night": dark background, neon gold accent, glow, big bold display font (no default system fonts). The same theme is used in every mode.
- Theme values live as CSS custom properties in `src/styles/theme.css`. Modes use these tokens instead of hard-coded colors.

## Code style

- Code comments in plain English.
- Keep code simple. Prefer small, readable functions over clever ones.

## FAIRNESS RULE (never break)

- The winner is chosen **before** any animation starts.
- The pick uses `crypto.getRandomValues` with rejection sampling, so there is no modulo bias.
- Modes only reveal a winner that is already decided. Animation never decides the result.
- Never use `Math.random()` to choose a winner. `Math.random()` may only be used for cosmetic effects that do not affect the result.
